"""Convierte un libro de bosquejos en .odt a un modulo e-Sword .refi (GenBook).

Pensado para libros con esta estructura (p. ej. "1000 bosquejos para
predicadores" de Samuel Vila):

- Un parrafo de titulo por bosquejo (estilo P5).
- Un parrafo con la referencia biblica (estilo P18), opcional.
- Parrafos de cuerpo (P20, P23, P24, P30, P32, P34...).
- Encabezados de seccion/tema (estilo P8).

Genera una fila ``Reference`` por bosquejo, mas dos indices:
``INDICE POR TEMA`` e ``INDICE DE TITULOS`` (el asistente los ignora como
bosquejo y los usa como mapa).

Uso:
    python scripts/odt_bosquejos_to_refi.py --input "1000 bosquejos ... .odt" \
        --title "1000 Bosquejos para Predicadores - Samuel Vila"
"""
from __future__ import annotations

import argparse
import html
import json
import re
import sqlite3
import sys
import unicodedata
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_OUT = ROOT / "biblioteca" / "LIBROS" / "LIBROS"

T = "{urn:oasis:names:tc:opendocument:xmlns:text:1.0}"


def node_text(el: ET.Element) -> str:
    """Texto del parrafo conservando espacios en line-break y text:s."""
    parts: list[str] = []

    def walk(node: ET.Element) -> None:
        if node.text:
            parts.append(node.text)
        for child in node:
            tag = child.tag.rsplit("}", 1)[-1]
            if tag in ("line-break", "soft-page-break"):
                parts.append(" ")
            elif tag == "tab":
                parts.append(" ")
            elif tag == "s":
                try:
                    parts.append(" " * max(1, int(child.get(T + "c", "1"))))
                except ValueError:
                    parts.append(" ")
            else:
                walk(child)
            if child.tail:
                parts.append(child.tail)

    walk(el)
    return re.sub(r"\s+", " ", "".join(parts)).strip()


def read_paragraphs(path: Path) -> list[tuple[str, str]]:
    with zipfile.ZipFile(path) as z:
        root = ET.fromstring(z.read("content.xml"))
    out: list[tuple[str, str]] = []
    for p in root.iter(T + "p"):
        out.append((p.get(T + "style-name") or "", node_text(p)))
    return out


def norm(text: str) -> str:
    return unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode().lower().strip()


def is_index(text: str) -> bool:
    return bool(re.search(r"\b(indice|índice)\b", text, re.I))


def parse_front_index(paras: list[tuple[str, str]]) -> tuple[list[str], list[tuple[str, str]]]:
    start = next((i for i, (s, t) in enumerate(paras) if s == "P8" and is_index(t)), None)
    end = None
    if start is not None:
        end = next((i for i, (s, t) in enumerate(paras[start:], start) if s == "P8" and norm(t) == "prologo"), None)
    if start is None or end is None:
        return [], []
    majors: list[str] = []
    subs: list[tuple[str, str]] = []
    current = ""
    for style, text in paras[start:end]:
        if style == "P11" and text:
            current = text
            majors.append(text)
        elif style == "P14" and text and not is_index(text):
            subs.append((current, text))
    return majors, subs


def stats_of(paras: list[tuple[str, str]]) -> dict[str, str]:
    styles: dict[str, int] = {}
    for s, _ in paras:
        styles[s] = styles.get(s, 0) + 1
    return {k: str(v) for k, v in styles.items()}


def parse_outlines(paras: list[tuple[str, str]], subs: list[tuple[str, str]]) -> list[dict]:
    # Secciones reales del contenido (P8) en orden; se mapean a categoria mayor
    # con el indice delantero (mismo orden del indice).
    section_names = [
        text for style, text in paras if style == "P8" and text and not is_index(text) and norm(text) != "prologo"
    ]
    major_by_section: dict[str, str] = {}
    for (major, sub), section in zip(subs, section_names):
        major_by_section.setdefault(section, major)

    outlines: list[dict] = []
    current: dict | None = None
    section = ""
    started = False

    def flush() -> None:
        nonlocal current
        if current and current["body"]:
            outlines.append(current)
        current = None

    for style, text in paras:
        if not text:
            continue
        if (style in ("P28", "P29") and is_index(text)) or (style == "P8" and norm(text) == "indices"):
            break
        if style == "P8":
            section = text
            continue
        if style == "P5":
            flush()
            started = True
            current = {
                "title": text,
                "section": section,
                "major": major_by_section.get(section, ""),
                "ref": "",
                "body": [],
            }
            continue
        if not started or current is None:
            continue
        if style == "P18" and not current["ref"] and not current["body"]:
            current["ref"] = text
        else:
            current["body"].append(text)
    flush()
    return outlines


def esc(text: str) -> str:
    return html.escape(text, quote=False)


def build_content(outline: dict) -> str:
    parts = [f'<p style="font-weight:bold;font-size:14pt;">{esc(outline["title"])}</p>']
    if outline["ref"]:
        parts.append(f'<p style="font-style:italic;">{esc(outline["ref"])}</p>')
    for line in outline["body"]:
        heading = bool(
            re.match(r"^(?:[IVXLC]{1,6}\.|CONCLUSI[OÓ]N:|INTRODUCCI[OÓ]N:)", line, re.I)
        )
        style = ' style="font-weight:bold;"' if heading else ""
        parts.append(f"<p{style}>{esc(line)}</p>")
    return "\n".join(parts)


def chapter_name(outline: dict) -> str:
    section = outline["section"]
    name = f'{outline["title"]} — {section}' if section else outline["title"]
    return name[:100]


REF_RE = re.compile(
    r"\b((?:[1-3]\s*)?[A-ZÁÉÍÓÚÑÜ][A-Za-zÁÉÍÓÚÑÜáéíóúñü]{1,14}\.?)\s*(\d{1,3})\s*:\s*(\d{1,3})"
)


def referencias(outline: dict, maxlen: int = 600) -> str:
    """Referencia principal + todas las citas biblicas del cuerpo (para el indice)."""
    texto = " ".join([outline.get("ref", "")] + outline.get("body", []))
    refs: list[str] = []
    for match in REF_RE.finditer(texto):
        refs.append(f"{match.group(1)} {match.group(2)}:{match.group(3)}")
    unicas = list(dict.fromkeys(refs))
    return "; ".join(unicas)[:maxlen]


def build_index_by_theme(outlines: list[dict], majors: list[str], subs: list[tuple[str, str]]) -> str:
    counts: dict[str, int] = {}
    by_section: dict[str, list[str]] = {}
    for outline in outlines:
        counts[outline["section"]] = counts.get(outline["section"], 0) + 1
        by_section.setdefault(outline["section"], []).append(outline["title"])

    parts = ['<p style="font-weight:bold;font-size:16pt;">INDICE POR TEMA</p>']
    if majors:
        parts.append('<p style="font-weight:bold;">Categorias generales</p><ul>')
        for major in majors:
            parts.append(f"<li><b>{esc(major)}</b><ul>")
            for owner, sub in subs:
                if owner == major:
                    n = counts.get(sub, 0)
                    parts.append(f"<li>{esc(sub)} ({n} bosquejos)</li>")
            parts.append("</ul></li>")
        parts.append("</ul>")
    parts.append('<p style="font-weight:bold;">Secciones con bosquejos</p><ul>')
    for section, number in counts.items():
        parts.append(f"<li>{esc(section)}: {number} bosquejos</li>")
    parts.append("</ul>")
    return "\n".join(parts)


def build_index_by_title(outlines: list[dict]) -> str:
    parts = ['<p style="font-weight:bold;font-size:16pt;">INDICE DE TITULOS</p>']
    section = None
    for outline in outlines:
        if outline["section"] != section:
            if section is not None:
                parts.append("</ul>")
            section = outline["section"]
            parts.append(f'<p style="font-weight:bold;">{esc(section)}</p><ul>')
        parts.append(f"<li>{esc(outline['title'])}</li>")
    if section is not None:
        parts.append("</ul>")
    return "\n".join(parts)


def safe_filename(name: str, maxlen: int = 120) -> str:
    name = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "", name).strip().strip(".")
    return (name or "Libro")[:maxlen]


def write_refi(out_path: Path, title: str, abbr: str, info: str, rows: list[tuple[str, str]]) -> None:
    if out_path.exists():
        out_path.unlink()
    con = sqlite3.connect(str(out_path))
    cur = con.cursor()
    cur.execute(
        "CREATE TABLE Details (Title NVARCHAR(255), Abbreviation NVARCHAR(50), "
        "Information TEXT, Version INT)"
    )
    cur.execute("INSERT INTO Details VALUES (?, ?, ?, 4)", (title[:255], abbr[:50], info))
    cur.execute("CREATE TABLE Reference (Chapter NVARCHAR(100), Content TEXT)")
    cur.execute("CREATE INDEX idx_ref_chapter ON Reference (Chapter)")
    cur.executemany("INSERT INTO Reference (Chapter, Content) VALUES (?, ?)", rows)
    con.commit()
    con.close()


def main() -> int:
    ap = argparse.ArgumentParser(description="Convierte un .odt de bosquejos a .refi e-Sword")
    ap.add_argument("--input", required=True, help="ruta del .odt")
    ap.add_argument("--title", default="", help="titulo del modulo")
    ap.add_argument("--abbr", default="", help="abreviatura")
    ap.add_argument("--out", default="", help=f"salida .refi (por defecto {DEFAULT_OUT})")
    args = ap.parse_args()

    source = Path(args.input)
    if not source.exists():
        print(f"No existe: {source}", file=sys.stderr)
        return 2
    if source.suffix.lower() != ".odt":
        print("Solo .odt", file=sys.stderr)
        return 2

    paras = read_paragraphs(source)
    majors, subs = parse_front_index(paras)
    outlines = parse_outlines(paras, subs)
    if not outlines:
        print("No se encontraron bosquejos (parrafos P5 con cuerpo).", file=sys.stderr)
        return 1

    title = (args.title or source.stem).strip()
    abbr = (args.abbr or "1000BOSQ").strip()[:50]
    info = (
        "<p>1000 bosquejos para predicadores, compilados por Samuel Vila. "
        "Convertido desde ODT para Keryx.</p>"
    )
    indice_asistente = json.dumps(
        [
            {
                "t": o["title"],
                "s": o["section"],
                "m": o["major"],
                "r": referencias(o),
                "c": chapter_name(o),
            }
            for o in outlines
        ],
        ensure_ascii=False,
        separators=(",", ":"),
    )
    rows: list[tuple[str, str]] = [
        ("INDICE POR TEMA", build_index_by_theme(outlines, majors, subs)),
        ("INDICE DE TITULOS", build_index_by_title(outlines)),
        ("INDICE ASISTENTE", indice_asistente),
    ]
    rows.extend((chapter_name(o), build_content(o)) for o in outlines)

    out_dir = Path(args.out) if args.out else DEFAULT_OUT
    if out_dir.suffix.lower() == ".refi":
        out_path = out_dir
    else:
        out_path = out_dir / f"{safe_filename(title)}.refi"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    write_refi(out_path, title, abbr, info, rows)

    print(f"OK  {out_path}")
    print(f"    {len(outlines)} bosquejos · {len(rows)} entradas · {out_path.stat().st_size/1024/1024:.2f} MB")
    print(f"    secciones: {len({o['section'] for o in outlines})} · categorias: {len(majors)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
