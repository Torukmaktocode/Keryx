"""Convierte libros (HTML/Word/TXT exportados desde Logos u otra fuente) a modulos
e-Sword de tipo Libro (``.refi``) que Keryx escanea en biblioteca/LIBROS.

Modo individual:
    python scripts/libro_to_refi.py --input export/mi_libro --title "Mi Libro"

Modo lote (una subcarpeta por libro):
    python scripts/libro_to_refi.py --batch export
    # export/Biblioteca de Bodleian/*.html -> biblioteca/LIBROS/LIBROS/Biblioteca de Bodleian.refi

El modulo generado usa el mismo esquema que los .refi ya presentes en Keryx:

    Details   (Title NVARCHAR(255), Abbreviation NVARCHAR(50), Information TEXT, Version INT)
    Reference (Chapter NVARCHAR(100), Content TEXT)

Formatos de entrada: .html/.htm/.xhtml (recomendado), .docx y .txt.
"""
from __future__ import annotations

import argparse
import csv
import html as htmlmod
import re
import sqlite3
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_OUT = ROOT / "biblioteca" / "LIBROS" / "LIBROS"

ALLOWED_SUFFIXES = {".html", ".htm", ".xhtml", ".txt", ".docx"}
HEADINGS = ("h1", "h2", "h3", "h4")


def read_text(path: Path) -> str:
    data = path.read_bytes()
    for enc in ("utf-8-sig", "utf-8", "cp1252", "latin-1"):
        try:
            return data.decode(enc)
        except UnicodeDecodeError:
            continue
    return data.decode("utf-8", "replace")


def strip_tags(fragment: str) -> str:
    text = re.sub(r"(?is)<[^>]+>", " ", fragment)
    text = htmlmod.unescape(text)
    return re.sub(r"\s+", " ", text).strip()


def text_len(fragment: str) -> int:
    return len(strip_tags(fragment))


def load_html(path: Path) -> str:
    from bs4 import BeautifulSoup

    soup = BeautifulSoup(read_text(path), "lxml")
    for bad in soup(["script", "style", "noscript"]):
        bad.decompose()
    body = soup.body or soup
    return "".join(str(node) for node in body.contents)


def load_docx(path: Path) -> str:
    import docx

    document = docx.Document(str(path))
    parts: list[str] = []
    for para in document.paragraphs:
        text = para.text.strip()
        if not text:
            continue
        style = (para.style.name or "").lower()
        if style.startswith("heading"):
            level = next((ch for ch in style if ch.isdigit()), "2")
            level = min(max(int(level), 1), 4)
            parts.append(f"<h{level}>{htmlmod.escape(text)}</h{level}>")
        else:
            parts.append(f"<p>{htmlmod.escape(text)}</p>")
    return "\n".join(parts)


def load_txt(path: Path) -> str:
    text = read_text(path)
    heading_re = re.compile(r"^(cap[ií]tulo|capitulo|chapter|secci[oó]n)\b", re.I)
    parts: list[str] = []
    buffer: list[str] = []

    def flush() -> None:
        if buffer:
            chunk = " ".join(buffer).strip()
            if chunk:
                parts.append(f"<p>{htmlmod.escape(chunk)}</p>")
            buffer.clear()

    for raw in text.splitlines():
        line = raw.strip()
        if not line:
            flush()
            continue
        if heading_re.match(line) and len(line) < 120:
            flush()
            parts.append(f"<h2>{htmlmod.escape(line)}</h2>")
            continue
        buffer.append(line)
    flush()
    return "\n".join(parts)


def load_path(path: Path) -> str:
    suffix = path.suffix.lower()
    if suffix == ".docx":
        return load_docx(path)
    if suffix in {".html", ".htm", ".xhtml"}:
        return load_html(path)
    return load_txt(path)


def collect_inputs(target: Path) -> list[Path]:
    if target.is_dir():
        return [p for p in sorted(target.iterdir()) if p.is_file() and p.suffix.lower() in ALLOWED_SUFFIXES]
    return [target]


def clean_body(body_html: str) -> str:
    body_html = re.sub(r"(?is)<script.*?</script>", " ", body_html)
    body_html = re.sub(r"(?is)<style.*?</style>", " ", body_html)
    body_html = re.sub(r"(?is)<noscript.*?</noscript>", " ", body_html)
    body_html = re.sub(r"(?is)<!--.*?-->", " ", body_html)
    body_html = re.sub(r"(?is)<img\b[^>]*>", " ", body_html)
    body_html = re.sub(r"(?is)<(nav|footer)\b.*?</\1>", " ", body_html)
    return body_html


def split_by_tag(body_html: str, tag: str) -> list[tuple[str, str]] | None:
    pattern = re.compile(rf"(?is)<{tag}\b[^>]*>(.*?)</{tag}>")
    matches = list(pattern.finditer(body_html))
    if len(matches) < 2:
        return None
    sections: list[tuple[str, str]] = []
    preamble = body_html[: matches[0].start()]
    if text_len(preamble) > 40:
        sections.append(("Introducción", preamble))
    for i, match in enumerate(matches):
        title = strip_tags(match.group(1))
        start = match.end()
        end = matches[i + 1].start() if i + 1 < len(matches) else len(body_html)
        content = body_html[start:end]
        if text_len(content) == 0:
            continue
        sections.append((title or f"Sección {i + 1}", content))
    return sections or None


def split_by_capitulo(body_html: str) -> list[tuple[str, str]] | None:
    marker = r"(?i:cap[ií]tulo|capitulo|chapter|secci[oó]n)\s+[\w\dIVXLCIVX\.\-]+"
    pattern = re.compile(rf"(?is)<(h\d|p|div)\b[^>]*>\s*({marker})[^<]*</\1>")
    matches = list(pattern.finditer(body_html))
    if len(matches) < 2:
        return None
    sections: list[tuple[str, str]] = []
    preamble = body_html[: matches[0].start()]
    if text_len(preamble) > 40:
        sections.append(("Introducción", preamble))
    for i, match in enumerate(matches):
        title = strip_tags(match.group(0))
        start = match.end()
        end = matches[i + 1].start() if i + 1 < len(matches) else len(body_html)
        sections.append((title or f"Sección {i + 1}", body_html[start:end]))
    return sections or None


def pick_heading_level(body_html: str) -> str | None:
    counts = {tag: len(re.findall(rf"(?is)<{tag}\b[^>]*>.*?</{tag}>", body_html)) for tag in HEADINGS}
    for tag in HEADINGS:
        if counts[tag] >= 2:
            return tag
    return None


def split_sections(body_html: str, split_by: str, title: str) -> list[tuple[str, str]]:
    body_html = clean_body(body_html)
    if split_by == "auto":
        level = pick_heading_level(body_html)
        sections = split_by_tag(body_html, level) if level else None
        if not sections:
            sections = split_by_capitulo(body_html)
        if not sections:
            sections = [(title, body_html)]
    elif split_by in HEADINGS:
        sections = split_by_tag(body_html, split_by) or [(title, body_html)]
    elif split_by == "capitulo":
        sections = split_by_capitulo(body_html) or [(title, body_html)]
    else:
        sections = [(title, body_html)]

    cleaned: list[tuple[str, str]] = []
    for chapter, content in sections:
        content = content.strip()
        if not content or text_len(content) == 0:
            continue
        cleaned.append((strip_tags(chapter)[:100] or title[:100], content))
    return cleaned or [(title[:100], body_html.strip())]


def make_abbr(title: str) -> str:
    words = re.findall(r"\w+", title)
    if len(words) >= 3:
        return "".join(word[0] for word in words[:6]).upper()[:50] or "LIBRO"
    return re.sub(r"\s+", "", title)[:12].upper() or "LIBRO"


def safe_filename(name: str, maxlen: int = 120) -> str:
    name = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "", name).strip().strip(".")
    return (name or "Libro")[:maxlen]


def build_refi(out_path: Path, title: str, abbr: str, info: str, sections: list[tuple[str, str]]) -> int:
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
    rows = [((chapter or "")[:100], content) for chapter, content in sections if content.strip()]
    cur.executemany("INSERT INTO Reference (Chapter, Content) VALUES (?, ?)", rows)
    con.commit()
    con.close()
    return len(rows)


def convert_one(target: Path, title: str, abbr: str, out_dir: Path, split_by: str, dry_run: bool) -> dict:
    inputs = collect_inputs(target)
    if not inputs:
        return {"ok": False, "target": str(target), "reason": "sin archivos validos"}
    body_html = "\n".join(load_path(path) for path in inputs)
    if text_len(body_html) == 0:
        return {"ok": False, "target": str(target), "reason": "contenido vacio"}
    resolved_title = title.strip()
    if not resolved_title:
        if target.is_dir():
            resolved_title = target.name
        else:
            heading = re.search(r"(?is)<h[1-4]\b[^>]*>(.*?)</h[1-4]>", body_html)
            resolved_title = (strip_tags(heading.group(1)) if heading else "") or inputs[0].stem
    resolved_abbr = abbr.strip() or make_abbr(resolved_title)
    sections = split_sections(body_html, split_by, resolved_title)
    result = {
        "ok": True,
        "target": str(target),
        "title": resolved_title,
        "abbr": resolved_abbr,
        "inputs": [p.name for p in inputs],
        "chapters": len(sections),
        "chars": sum(len(content) for _, content in sections),
        "out": "",
        "rows": 0,
    }
    if not dry_run:
        out_dir.mkdir(parents=True, exist_ok=True)
        out_path = out_dir / f"{safe_filename(resolved_title)}.refi"
        info = (
            f"Generado por libro_to_refi.py el {date.today().isoformat()} "
            f"desde {', '.join(p.name for p in inputs)}. Uso personal."
        )
        result["rows"] = build_refi(out_path, resolved_title, resolved_abbr, info, sections)
        result["out"] = str(out_path)
    return result


def print_result(result: dict) -> None:
    if not result.get("ok"):
        print(f"  SKIP {result.get('target')}: {result.get('reason')}")
        return
    print(f"  {result['title']}  [{result['chapters']} cap., {result['chars']:,} car., {result['rows']} filas]")
    if result.get("out"):
        print(f"      -> {result['out']}")


def main() -> int:
    parser = argparse.ArgumentParser(description="Convierte libros exportados a modulos e-Sword .refi para Keryx.")
    parser.add_argument("--input", default="", help="Archivo o carpeta con el/los export(s) de UN libro.")
    parser.add_argument("--batch", default="", help="Carpeta con una subcarpeta por libro (convierte todo).")
    parser.add_argument("--title", default="", help="Titulo del libro (si se omite, se deduce).")
    parser.add_argument("--abbr", default="", help="Abreviatura del modulo (si se omite, se deduce).")
    parser.add_argument("--out", default=str(DEFAULT_OUT), help="Carpeta de salida de los .refi.")
    parser.add_argument(
        "--split-by",
        default="auto",
        choices=["auto", "h1", "h2", "h3", "h4", "capitulo"],
        help="Como dividir el libro en capitulos.",
    )
    parser.add_argument("--dry-run", action="store_true", help="Muestra el resultado sin escribir archivos.")
    args = parser.parse_args()

    out_dir = Path(args.out).expanduser().resolve()

    if args.batch:
        root = Path(args.batch).expanduser().resolve()
        if not root.exists():
            print(f"ERROR: no existe la carpeta de lote: {root}", file=sys.stderr)
            return 2
        folders = [d for d in sorted(root.iterdir()) if d.is_dir()]
        if not folders:
            folders = [root]
        done: list[dict] = []
        print(f"Lote: {len(folders)} libro(s) en {root}")
        for folder in folders:
            result = convert_one(folder, "", "", out_dir, args.split_by, args.dry_run)
            print_result(result)
            if result.get("ok"):
                done.append(result)
        if not args.dry_run and done:
            manifest = root / "manifest.csv"
            with manifest.open("w", encoding="utf-8", newline="") as fh:
                writer = csv.writer(fh)
                writer.writerow(["title", "abbr", "chapters", "chars", "rows", "out", "inputs"])
                for result in done:
                    writer.writerow([
                        result["title"], result["abbr"], result["chapters"],
                        result["chars"], result["rows"], result["out"], ";".join(result["inputs"]),
                    ])
            print(f"\nManifiesto: {manifest}")
        print(f"Total convertidos: {len(done)}")
        return 0

    if not args.input:
        print("ERROR: indica --input <archivo|carpeta> o --batch <carpeta>", file=sys.stderr)
        return 2
    target = Path(args.input).expanduser().resolve()
    if not target.exists():
        print(f"ERROR: no existe la ruta: {target}", file=sys.stderr)
        return 2

    result = convert_one(target, args.title, args.abbr, out_dir, args.split_by, args.dry_run)
    if not result.get("ok"):
        print(f"ERROR: {result.get('reason')}", file=sys.stderr)
        return 2
    print(f"Entrada : {', '.join(result['inputs'])}")
    print(f"Titulo  : {result['title']}")
    print(f"Abrev.  : {result['abbr']}")
    print(f"Capitulos: {result['chapters']}  |  caracteres: {result['chars']:,}")
    if args.dry_run:
        print("\n[dry-run] no se escribio ningun archivo.")
    else:
        print(f"\nOK: {result['out']}  ({result['rows']} filas en Reference)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
