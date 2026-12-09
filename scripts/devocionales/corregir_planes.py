"""Repara el plan de lectura de Connect the Testaments reconstruyendolo desde
el ingles: conserva numeros, guiones y colones del original y sustituye solo
el nombre del libro por el traducido (diccionario ES/PT aprendido de los
mismos datos). Asi se arreglan tambien los planes donde el motor cambio la
segmentacion (p. ej. unio dos libros con " e ").

Uso: python scripts/devocionales/corregir_planes.py
"""
import json
import os
import re
import shutil

RUTA = r"C:\Users\goddi\Documents\PROYECTOS DE CODIGO\Keryx\apps\desktop\devocionales\devocionales.json"

RE_EN = re.compile(r"^((?:\d+\s+)?[A-Za-z][A-Za-z. ]*?)\s+(\d.*)$")
RE_TR = re.compile(r"^((?:\d+\s+)?[^\d]+?)\s*\d")


def segmentos(plan):
    return [s.strip() for s in re.split(r"[;,]", plan) if s.strip()]


def aprender(ctt):
    es, pt = {}, {}
    for entrada in ctt.values():
        plan = entrada.get("plan")
        if not plan or not plan.get("en"):
            continue
        en = plan["en"]
        en_segs = segmentos(en)
        for lang, dic in (("es", es), ("pt", pt)):
            tr = plan.get(lang)
            if not tr:
                continue
            tr_segs = segmentos(tr)
            if len(en_segs) != len(tr_segs):
                continue
            for a, b in zip(en_segs, tr_segs):
                ma = RE_EN.match(a)
                mb = RE_TR.match(b)
                if not ma or not mb:
                    continue
                nombre_en = ma.group(1).strip()
                nombre_tr = mb.group(1).strip()
                dic.setdefault(nombre_en, {})
                dic[nombre_en][nombre_tr] = dic[nombre_en].get(nombre_tr, 0) + 1
    comun = lambda d: {k: max(v, key=v.get) for k, v in d.items()}
    return comun(es), comun(pt)


def reconstruir(plan_en, dic):
    partes = re.split(r"([;,])", plan_en)
    salida = []
    for parte in partes:
        if parte in (";", ","):
            salida.append(parte + " ")
            continue
        seg = parte.strip()
        if not seg:
            continue
        m = RE_EN.match(seg)
        if m:
            nombre = m.group(1).strip()
            ref = m.group(2).strip()
            salida.append(f"{dic.get(nombre, nombre)} {ref}")
        else:
            salida.append(seg)
    return "".join(salida).strip()


def main():
    with open(RUTA, encoding="utf-8") as f:
        d = json.load(f)
    if not os.path.exists(RUTA + ".bak"):
        shutil.copyfile(RUTA, RUTA + ".bak")
    ctt = d["libros"]["ctt"]["dias"]
    dic_es, dic_pt = aprender(ctt)
    print(f"nombres aprendidos: es={len(dic_es)} pt={len(dic_pt)}")
    cambios = 0
    for entrada in ctt.values():
        plan = entrada.get("plan")
        if not plan or not plan.get("en"):
            continue
        for lang, dic in (("es", dic_es), ("pt", dic_pt)):
            actual = plan.get(lang)
            if not actual:
                continue
            nuevo = reconstruir(plan["en"], dic)
            if nuevo != actual:
                plan[lang] = nuevo
                cambios += 1
    with open(RUTA, "w", encoding="utf-8") as f:
        json.dump(d, f, ensure_ascii=False, separators=(",", ":"))
    print(f"planes reescritos: {cambios}")


if __name__ == "__main__":
    main()
