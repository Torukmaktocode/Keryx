"""Construye devocionales.json (en/es/pt) a partir de los .odt usando el
motor de traduccion local del usuario (TRADUCTOR Y CONVERSOR DE LIBROS).

Uso:
  python scripts/devocionales/construir.py            # traduce todo
  python scripts/devocionales/construir.py --limit 20 # prueba rapida
  python scripts/devocionales/construir.py --solo es  # solo un idioma
"""
import argparse
import json
import os
import re
import sys
import time
import zipfile
import xml.etree.ElementTree as ET

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.abspath(os.path.join(AQUI, "..", ".."))
TRADUCTOR = os.path.join(
    os.path.expanduser("~"),
    "Documents", "PROYECTOS DE CODIGO", "TRADUCTOR Y CONVERSOR DE LIBROS",
)
SALIDA = os.path.join(RAIZ, "apps", "desktop", "devocionales", "devocionales.json")
CACHE = os.path.join(AQUI, ".cache")

MESES = {
    "january": 1, "february": 2, "march": 3, "april": 4, "may": 5, "june": 6,
    "july": 7, "august": 8, "september": 9, "october": 10, "november": 11,
    "december": 12,
}

LIBROS = [
    ("mye", "Morning and Evening.odt"),
    ("ctt", "Connect the Testaments A One-Year Daily Devotional with Bible Reading Plan.odt"),
]

P_TAG = "{urn:oasis:names:tc:opendocument:xmlns:text:1.0}p"


def parrafos(path):
    with zipfile.ZipFile(path) as z:
        root = ET.fromstring(z.read("content.xml"))
    out = []
    for p in root.iter(P_TAG):
        t = re.sub(r"\s+", " ", "".join(p.itertext())).strip()
        if t:
            out.append(t)
    return out


def limpiar_me(t):
    t = t.replace("Go To Evening Reading", " ").replace("Go To Morning Reading", " ")
    return re.sub(r"\s+", " ", t).strip()


RE_ME = re.compile(r"\b(Morning|Evening),\s*([A-Z][a-z]+)\s+(\d{1,2})\b")
RE_CTT = re.compile(r"^([A-Z][a-z]+)\s+(\d{1,2}):\s*(.+)$")
RE_AUTOR = re.compile(r"^[A-Z][A-Z.\s]{2,}$")


class Recolector:
    """Acumula textos unicos a traducir y los indexa."""

    def __init__(self):
        self.textos = []
        self._mapa = {}

    def add(self, texto):
        if not texto:
            return None
        if texto in self._mapa:
            return self._mapa[texto]
        i = len(self.textos)
        self._mapa[texto] = i
        self.textos.append(texto)
        return i


def construir_mye(paras, rec):
    dias = {}
    seccion = None
    actual = None
    vistos = set()
    for raw in paras:
        t = limpiar_me(raw)
        if not t:
            continue
        m = RE_ME.search(t)
        if m and t.startswith(("Morning", "Evening")) or (m and len(t) < 40):
            nombre, mes, dia = m.group(1), m.group(2).lower(), int(m.group(3))
            if mes not in MESES:
                continue
            key = "%02d-%02d" % (MESES[mes], dia)
            seccion = "morning" if nombre == "Morning" else "evening"
            d = dias.setdefault(key, {})
            actual = d.setdefault(seccion, {"partes": []})
            vistos.add(key)
            continue
        if actual is None:
            continue
        if t in ("Morning and Evening", "Daily Readings", "Today's Reading",
                 "Charles H. Spurgeon"):
            continue
        actual["partes"].append(rec.add(t))

    out = {}
    for key, secciones in dias.items():
        entrada = {}
        for sec, data in secciones.items():
            partes = [p for p in data["partes"] if p is not None]
            if not partes:
                continue
            versa = partes[0]
            ref = partes[1] if len(partes) > 1 else None
            cuerpo = partes[2:] if len(partes) > 2 else []
            entrada[sec] = {"versiculo": versa, "ref": ref, "cuerpo": cuerpo}
        if entrada:
            out[key] = entrada
    return out


def construir_ctt(paras, rec):
    dias = {}
    actual = None
    for raw in paras:
        t = re.sub(r"\s+", " ", raw).strip()
        m = RE_CTT.match(t)
        if m and m.group(1).lower() in MESES:
            mes, dia, titulo = m.group(1).lower(), int(m.group(2)), m.group(3).strip()
            key = "%02d-%02d" % (MESES[mes], dia)
            actual = dias.setdefault(key, {"titulo": rec.add(titulo), "plan": None, "cuerpo": []})
            actual["_pendiente_plan"] = True
            continue
        if actual is None:
            continue
        if actual.get("_pendiente_plan"):
            actual["plan"] = rec.add(t)
            actual.pop("_pendiente_plan", None)
            continue
        if RE_AUTOR.match(t) and len(t) < 40:
            continue
        actual["cuerpo"].append(rec.add(t))
    for d in dias.values():
        d.pop("_pendiente_plan", None)
    return dias


def cargar_cache(lang):
    ruta = os.path.join(CACHE, lang + ".json")
    if os.path.exists(ruta):
        with open(ruta, "r", encoding="utf-8") as f:
            return json.load(f)
    return {}


def guardar_cache(lang, datos):
    os.makedirs(CACHE, exist_ok=True)
    ruta = os.path.join(CACHE, lang + ".json")
    tmp = ruta + ".tmp"
    payload = json.dumps(datos, ensure_ascii=False)
    for intento in range(8):
        try:
            with open(tmp, "w", encoding="utf-8") as f:
                f.write(payload)
            os.replace(tmp, ruta)
            return
        except PermissionError:
            time.sleep(0.4 * (intento + 1))
    with open(ruta, "w", encoding="utf-8") as f:
        f.write(payload)
    try:
        os.remove(tmp)
    except OSError:
        pass


def _sospechoso(fuente, trad):
    """Detecta traducciones truncadas (textos largos que quedaron cortos)."""
    if not isinstance(trad, str) or not trad.strip():
        return True
    lf, lt = len(fuente), len(trad)
    if lf >= 800 and lt < 0.6 * lf:
        return True
    return lf >= 400 and lt < 0.45 * lf


def traducir(textos, lang, limit=None):
    if lang == "en":
        return list(textos)
    if TRADUCTOR not in sys.path:
        sys.path.insert(0, TRADUCTOR)
    from traductor.neural import MotorNeural

    cache = cargar_cache(lang)
    pendientes = [
        (i, t)
        for i, t in enumerate(textos)
        if str(i) not in cache or _sospechoso(t, cache.get(str(i)))
    ]
    if limit:
        pendientes = pendientes[:limit]
    if pendientes:
        motor = MotorNeural("en", lang)
        t0 = time.time()
        total = len(pendientes)
        lote = 40
        for inicio in range(0, total, lote):
            trozo = pendientes[inicio:inicio + lote]
            textos_lote = [t for _, t in trozo]
            salida = motor.lote(textos_lote)
            for (i, _), trad in zip(trozo, salida):
                cache[str(i)] = trad
            guardar_cache(lang, cache)
            hechos = inicio + len(trozo)
            tasa = hechos / max(time.time() - t0, 0.001)
            print("[%s] %d/%d  %.1f par/s  restante ~%d s" % (
                lang, hechos, total, tasa, (total - hechos) / max(tasa, 0.001)),
                flush=True)
    return [cache.get(str(i), textos[i]) for i in range(len(textos))]


def ensamblar(mapa, units, langs):
    def tx(idx):
        if idx is None:
            return None
        return {lg: units[lg][idx] for lg in ["en"] + langs}

    def tx_list(idxs):
        return {lg: [units[lg][i] for i in idxs] for lg in ["en"] + langs}

    libros = {}
    for clave, estructura in mapa.items():
        titulo, autor, dias = estructura
        dias_out = {}
        for key, val in dias.items():
            if clave == "mye":
                e = {}
                for sec, data in val.items():
                    e[sec] = {
                        "versiculo": tx(data["versiculo"]),
                        "ref": tx(data["ref"]),
                        "cuerpo": tx_list(data["cuerpo"]),
                    }
                dias_out[key] = e
            else:
                dias_out[key] = {
                    "titulo": tx(val["titulo"]),
                    "plan": tx(val["plan"]),
                    "cuerpo": tx_list(val["cuerpo"]),
                }
        libros[clave] = {
            "titulo": tx(titulo),
            "autor": tx(autor),
            "dias": dias_out,
        }
    return libros


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=None)
    ap.add_argument("--solo", default=None, choices=["es", "pt"])
    args = ap.parse_args()

    langs = ["es", "pt"]
    if args.solo:
        langs = [args.solo]

    rec = Recolector()
    mapa = {}
    for clave, nombre in LIBROS:
        ruta = os.path.join(RAIZ, nombre)
        if not os.path.exists(ruta):
            print("FALTA:", ruta, file=sys.stderr)
            sys.exit(2)
        paras = parrafos(ruta)
        if clave == "mye":
            dias = construir_mye(paras, rec)
            titulo = rec.add("Morning and Evening")
            autor = rec.add("Charles H. Spurgeon")
        else:
            dias = construir_ctt(paras, rec)
            titulo = rec.add("Connect the Testaments")
            autor = rec.add("John D. Barry y Rebecca Van Noord")
        mapa[clave] = (titulo, autor, dias)
        print("[parse] %s: %d dias, %d parrafos" % (clave, len(dias), len(paras)), flush=True)

    units = {"en": rec.textos}
    for lg in langs:
        print("Traduciendo %d textos a %s..." % (len(rec.textos), lg), flush=True)
        units[lg] = traducir(rec.textos, lg, args.limit)

    libro_out = ensamblar(mapa, units, langs)
    data = {
        "generado": time.strftime("%Y-%m-%d"),
        "idiomas": ["en"] + langs,
        "libros": libro_out,
    }
    os.makedirs(os.path.dirname(SALIDA), exist_ok=True)
    with open(SALIDA, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    total = sum(len(x["dias"]) for x in libro_out.values())
    print("OK -> %s  (%d dias, %.1f MB)" % (
        SALIDA, total, os.path.getsize(SALIDA) / 1e6), flush=True)


if __name__ == "__main__":
    main()
