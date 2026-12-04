/**
 * LexisIndex: indice invertido de palabras (glosa ES + Strong# + morfologia)
 * sobre la Biblia con Strong de la biblioteca (todo el canon: AT hebreo + NT
 * griego). Se construye UNA vez y se queda en memoria del main process.
 *
 * Semantica de busqueda estilo parabible (term-search.js):
 * - Cada termino exige que UNA MISMA palabra cumpla TODOS sus atributos
 *   (strong + glosa + rasgos) — interseccion dentro del token.
 * - Los terminos se intersecan en el mismo verso (co-ocurrencia).
 * - `invertir` excluye los versos que contengan una palabra que cumpla.
 * - Rango: todo / AT / NT / libro canonico.
 * - Resultado: verso limpio con las palabras que cumplen marcadas hot
 *   (el resto del verso queda como contexto lukewarm).
 */
import { DatabaseSync } from 'node:sqlite'
import {
  CANONICAL_BOOKS,
  type LexisSearchInput,
  type LexisSearchResult,
  type LexisTokenPos,
  type LexisVerso,
  type LexisVersoTokens
} from '@keryx/core'
import { cumpleRasgo, esCodigoMorfologia } from '@keryx/core'

interface TokenIndice {
  gloss: string
  strongs: string[]
  morfologia: string[]
  /** inicio/fin del gloss dentro del texto limpio del verso. */
  ini: number
  fin: number
}

interface VersoIndice {
  b: number
  c: number
  v: number
  texto: string
  toks: TokenIndice[]
}

const DECODIFICAR: Record<string, string> = {
  laquo: '«', raquo: '»', nbsp: ' ', amp: '&', quot: '"', apos: "'", hellip: '…', mdash: '—', ndash: '–',
  iexcl: '¡', iquest: '¿', aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ'
}

function limpiarTexto(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_m, n) => {
      const code = Number(n)
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ' '
    })
    .replace(/&([a-zA-Z]+);/g, (_m, n) => DECODIFICAR[n.toLowerCase()] ?? '')
    .replace(/\s+/g, ' ')
    .trim()
}

function fold(v: string): string {
  return v.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
}

/** Limpia la glosa de basura tipica del texto strong (puntos de nota, guias). */
function limpiarGlosa(cruda: string): string {
  return limpiarTexto(cruda)
    .replace(/^[«»*"•·\s]+|[«»*"•·\s]+$/g, '')
    .replace(/[,.;:!¡¿?]+$/, '')
    .trim()
}

export class LexisIndex {
  private versos: VersoIndice[] | null = null
  /** mapa 'b:c:v' → indice en versos, para colocaciones rapido. */
  private clave = new Map<string, number>()

  constructor(private readonly strongBible: () => { path: string; bookTable: string } | null) {}

  private asegurar(): VersoIndice[] {
    if (this.versos) return this.versos
    this.versos = []
    const biblia = this.strongBible()
    if (!biblia) return this.versos
    try {
      const db = new DatabaseSync(biblia.path, { readOnly: true })
      const rows = db
        .prepare(`SELECT Book AS b, Chapter AS c, Verse AS v, Scripture AS t FROM ${biblia.bookTable} WHERE Scripture LIKE '%<num>%' ORDER BY Book, Chapter, Verse`)
        .all() as Array<{ b: number; c: number; v: number; t: string }>
      for (const row of rows) {
        try {
        const crudo = String(row.t ?? '')
        const toks: TokenIndice[] = []
        let textoLimpio = ''
        // La glosa de cada token es TODO el texto limpio entre el </num> anterior
        // y este <num> (el verso e-Sword alinea palabra a palabra).
        const patron = /<num>\s*([^<]+)<\/num>/gi
        let m = patron.exec(crudo)
        let cursor = 0
        while (m) {
          const previo = crudo.slice(cursor, m.index)
          const limpio = limpiarTexto(previo)
          if (limpio) {
            if (textoLimpio) textoLimpio += ' '
            const cleanStart = textoLimpio.length
            textoLimpio += limpio
            const glosa = limpiarGlosa(limpio)
            if (glosa) {
              const strongs: string[] = []
              const morfologia: string[] = []
              for (const token of (m[1] ?? '').split(/\s+/)) {
                if (/^[GH]\d{1,5}$/i.test(token)) strongs.push(token.toUpperCase())
                else if (esCodigoMorfologia(token)) morfologia.push(token)
              }
              if (strongs.length || morfologia.length) {
                const localIni = limpio.lastIndexOf(glosa)
                const ini = cleanStart + (localIni >= 0 ? localIni : 0)
                toks.push({ gloss: glosa, strongs, morfologia, ini, fin: ini + glosa.length })
              }
            }
          }
          cursor = m.index + m[0].length
          m = patron.exec(crudo)
        }
        const cola = limpiarTexto(crudo.slice(cursor))
        if (cola) textoLimpio += (textoLimpio ? ' ' : '') + cola
        if (toks.length) {
          this.clave.set(`${row.b}:${row.c}:${row.v}`, this.versos.length)
          this.versos.push({ b: row.b, c: row.c, v: row.v, texto: textoLimpio.trim(), toks })
        }
        } catch {
          // verso malformado: se salta, el indice sigue
        }
      }
      db.close()
    } catch {
      this.versos = []
    }
    return this.versos
  }

  private rango(input: LexisSearchInput): [number, number] {
    if (input.libro) {
      const index = CANONICAL_BOOKS.findIndex((b) => b.code === input.libro)
      if (index >= 0) return [index + 1, index + 1]
    }
    if (input.alcance === 'AT') return [1, 39]
    if (input.alcance === 'NT') return [40, 66]
    return [1, 66]
  }

  private cumple(token: TokenIndice, termino: LexisSearchInput['terminos'][number]): boolean {
    if (termino.strong && !token.strongs.includes(termino.strong.toUpperCase())) return false
    if (termino.texto && fold(token.gloss) !== fold(termino.texto)) return false
    if (termino.rasgos?.length) {
      for (const rasgo of termino.rasgos) {
        if (!token.morfologia.some((m) => cumpleRasgo(m, rasgo))) return false
      }
    }
    return Boolean(termino.strong || termino.texto || termino.rasgos?.length)
  }

  search(input: LexisSearchInput): LexisSearchResult {
    const inicio = performance.now()
    const versos = this.asegurar()
    const [minB, maxB] = this.rango(input)
    const limite = Math.min(input.limite ?? 300, 1000)

    const positivos = input.terminos.filter((t) => !t.invertir)
    const negativos = input.terminos.filter((t) => t.invertir)

    if (!positivos.length) {
      return { total: 0, truncated: false, versos: [], ms: Math.round(performance.now() - inicio) }
    }

    // por termino: Map clave → tokens que cumplen (para highlight por verso)
    const porTermino: Array<Map<string, Array<TokenIndice>>> = []
    for (const termino of positivos) {
      const mapa = new Map<string, Array<TokenIndice>>()
      for (let i = 0; i < versos.length; i++) {
        const verso = versos[i]
        if (verso.b < minB || verso.b > maxB) continue
        const queCumplen = verso.toks.filter((t) => this.cumple(t, termino))
        if (queCumplen.length) mapa.set(String(i), queCumplen)
      }
      porTermino.push(mapa)
    }

    // interseccion de versos entre terminos positivos
    let claves = [...porTermino[0].keys()]
    for (let t = 1; t < porTermino.length; t++) {
      const other = porTermino[t]
      claves = claves.filter((k) => other.has(k))
    }

    // exclusiones (invertir): si CUALQUIER token cumple, el verso sale
    const salida: LexisVerso[] = []
    let total = 0
    for (const claveIdx of claves) {
      const i = Number(claveIdx)
      const verso = versos[i]
      if (negativos.length) {
        const excluido = negativos.some((neg) => verso.toks.some((t) => this.cumple(t, neg)))
        if (excluido) continue
      }
      total++
      if (salida.length < limite) {
        const hot = new Set<number>()
        for (const mapa of porTermino) {
          for (const t of mapa.get(claveIdx) ?? []) {
            hot.add(t.ini)
          }
        }
        const partes: LexisVerso['partes'] = []
        let cursor = 0
        const ordenados = [...hot].sort((a, b) => a - b)
        for (const ini of ordenados) {
          if (ini < cursor) continue
          const tok = verso.toks.find((t) => t.ini === ini)
          if (!tok) continue
          if (ini > cursor) partes.push({ text: verso.texto.slice(cursor, ini), hot: false })
          partes.push({ text: verso.texto.slice(tok.ini, tok.fin), hot: true })
          cursor = tok.fin
        }
        if (cursor < verso.texto.length) partes.push({ text: verso.texto.slice(cursor), hot: false })
        const glosas = verso.toks
          .filter((t) => hot.has(t.ini))
          .map((t) => ({ gloss: t.gloss, strongs: t.strongs, morfologia: t.morfologia }))
        salida.push({
          book: CANONICAL_BOOKS[verso.b - 1]?.code ?? String(verso.b),
          chapter: verso.c,
          verse: verso.v,
          partes,
          glosas
        })
      }
    }

    return { total, truncated: total > salida.length, versos: salida, ms: Math.round(performance.now() - inicio) }
  }

  /**
   * Tokens del capitulo con su posicion EXACTA dentro del texto limpio del
   * verso: para marcar en la columna ES la palabra cuyo Strong# coincide con
   * el token clicado del interlineal (guia visual del visor).
   */
  tokensDeCapitulo(book: string, chapter: number): LexisVersoTokens[] {
    const num = CANONICAL_BOOKS.findIndex((b) => b.code === book) + 1
    if (num <= 0) return []
    const versos = this.asegurar()
    const salida: LexisVersoTokens[] = []
    for (const verso of versos) {
      if (verso.b !== num || verso.c !== chapter) continue
      const toks: LexisTokenPos[] = verso.toks.map((t) => ({
        gloss: t.gloss,
        strongs: t.strongs,
        morfologia: t.morfologia,
        ini: t.ini,
        fin: t.fin
      }))
      salida.push({
        book: CANONICAL_BOOKS[verso.b - 1]?.code ?? String(verso.b),
        chapter: verso.c,
        verse: verso.v,
        toks
      })
    }
    return salida
  }

  /**
   * Colocaciones de un Strong#: tally de glosas ES de las palabras que
   * CONVIVEN en el mismo verso con el lema (excluyendo las del propio lema).
   * Estilo parabible (collocationSearch) pero de convivencia contextual.
   */
  collocations(strong: string, limite = 30): Array<{ gloss: string; count: number }> {
    const versos = this.asegurar()
    const objetivo = strong.toUpperCase()
    const tally = new Map<string, number>()
    for (const verso of versos) {
      const conLema = verso.toks.filter((t) => t.strongs.includes(objetivo))
      if (!conLema.length) continue
      const propias = new Set(conLema.map((t) => fold(t.gloss)))
      for (const tok of verso.toks) {
        if (propias.has(fold(tok.gloss))) continue
        const clave = tok.gloss
        tally.set(clave, (tally.get(clave) ?? 0) + 1)
      }
    }
    return [...tally.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, limite)
      .map(([gloss, count]) => ({ gloss, count }))
  }
}
