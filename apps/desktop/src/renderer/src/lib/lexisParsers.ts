/**
 * Parsers de los interlineales REALES de la biblioteca (0 tokens):
 * - Griego NT: "Interlineal Griego-Español Nestle-Aland" —
 *   `<grk>ουτως</grk> <num>G3779:ADV</num> <blu>Así</blu>` palabra a palabra.
 * - Hebreo AT: "Biblia Hebraica Stuttgartensia" — celdas `<td>` con
 *   `<H><heb>בְּ</heb>` + transliteración `<blu>` + glosa ES `<red>` +
 *   Strong `<num>H…</num>` + referencias BDB/TWOT.
 */
import { etiquetasMorfologia } from '@keryx/core'
import type { TokenInterlinear } from './lexisTipos'

const ENTIDADES: Record<string, string> = {
  laquo: '«', raquo: '»', nbsp: ' ', amp: '&', quot: '"', apos: "'", hellip: '…', mdash: '—', ndash: '–',
  iexcl: '¡', iquest: '¿', aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ'
}

export const decodificarEntidades = (texto: string): string =>
  texto
    .replace(/&#(\d+);/g, (_m, n) => {
      const code = Number(n)
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ' '
    })
    .replace(/&([a-zA-Z]+);/g, (_m, n) => ENTIDADES[n.toLowerCase()] ?? '')

const strongDe = (contenido: string): string => {
  const m = /([GH]\d{1,5})/.exec(contenido)
  return m ? m[1].toUpperCase() : ''
}

const morfDe = (contenido: string): string => {
  // formato NA: `G3779:ADV` o `G25:V-AAI-3S` — lo que sigue a los dos puntos
  const m = /:([A-Za-z][A-Za-z0-9-]*)/.exec(contenido)
  if (m) return m[1]
  const tokens = contenido.split(/\s+/).filter((t) => t && !/^[GH]\d{1,5}$/i.test(t))
  return tokens[0] ?? ''
}

export const etiquetasDeMorfologia = (crudo: string): string[] =>
  crudo ? etiquetasMorfologia(crudo) : []

/** Limpia la glosa del interlineal: viñetas, comillas y basura tipográfica. */
const limpiarGlosaNA = (glosa: string): string =>
  decodificarEntidades(glosa)
    .replace(/^[«»*"•·\s]+|[«»*"•·\s]+$/g, '')
    .trim()

/** Interlineal griego (NT): tripletes `<grk>…</grk> <num>G…:MORF</num> <blu>…</blu>`. */
export function parseInterlinearNA(html: string): TokenInterlinear[] {
  const tokens: TokenInterlinear[] = []
  const patron = /<grk>([^<]*)<\/grk>\s*(?:<num>([^<]*)<\/num>)?\s*(?:<blu>([^<]*)<\/blu>)?/gi
  let m = patron.exec(html)
  while (m) {
    const original = (m[1] ?? '').trim()
    const contenido = m[2] ?? ''
    const gloss = limpiarGlosaNA(m[3] ?? '')
    const strong = strongDe(contenido)
    const morf = morfDe(contenido)
    if (original || gloss) {
      tokens.push({ original, gloss, strongs: strong ? [strong] : [], morfologia: morf ? [morf] : [] })
    }
    m = patron.exec(html)
  }
  return tokens
}

/** Celda de palabra BHS: extrae heb/translit/glosa/strong/BDB/TWOT de un <td>. */
function parseCeldaBHS(td: string): TokenInterlinear | null {
  const heb = /<H>\s*<heb>([^<]+)<\/heb>/.exec(td) ?? /<heb>([^<]+)<\/heb>/.exec(td)
  const translit = /<blu>([^<]+)<\/blu>/.exec(td)
  const gloss = /<red>([^<]+)<\/red>/.exec(td)
  const strong = strongDe(/<num>([^<]*)<\/num>/.exec(td)?.[1] ?? '')
  const bdb = /<BDB>([^<]*)<bdb>/.exec(td)?.[1]
  const twot = /<TWOT>([^<]*)</.exec(td)?.[1]
  if (!heb && !gloss) return null
  return {
    original: (heb?.[1] ?? '').trim(),
    transliteracion: (translit?.[1] ?? '').trim(),
    gloss: decodificarEntidades(gloss?.[1] ?? '').trim(),
    strongs: strong && strong !== 'H0' ? [strong] : [],
    morfologia: [],
    refs: { bdb: bdb?.trim() || undefined, twot: twot?.trim() || undefined }
  }
}

/** Interlineal hebreo (AT): tabla de celdas `<td nowrap …>…</td>`. */
export function parseInterlinearBHS(html: string): TokenInterlinear[] {
  const tokens: TokenInterlinear[] = []
  const celdas = html.split(/<td\b[^>]*>/i).slice(1)
  for (const celda of celdas) {
    const fin = celda.toLowerCase().indexOf('</td>')
    const cuerpo = fin >= 0 ? celda.slice(0, fin) : celda
    const token = parseCeldaBHS(cuerpo)
    if (token && (token.original || token.gloss)) tokens.push(token)
  }
  return tokens
}

/** ¿El verso del interlineal trae tokens útiles? (para fallback a texto plano) */
export const interlinearVacio = (tokens: TokenInterlinear[]): boolean =>
  tokens.length === 0 || tokens.every((t) => !t.original)

const RE_PALABRA_GR = /[\u0370-\u03ff\u1f00-\u1fff]+/g

/** Orden de preferencia: solo textos VERIFICADOS con diacríticos (Byz y TR
 *  vienen monótonos en esta biblioteca — verificado en disco). */
const GRIEGO_ACENTUADO_ORDEN: RegExp[] = [/^sblgnt$/i, /whnu/i, /tisch/i, /nestle1904/i, /morphgnt/i]

/** Módulo griego NT con diacríticos (SBLGNT/WHNU/Tisch…) si la biblioteca lo trae. */
export const moduloGriegoAcentuado = (
  modulos: Array<{ name: string; category: string }>,
  esNT: boolean
): string => {
  if (!esNT) return ''
  const candidatos = modulos.filter(
    (m) => m.category === 'Bible' && !/interlineal/i.test(m.name)
  )
  for (const patron of GRIEGO_ACENTUADO_ORDEN) {
    const hit = candidatos.find((m) => patron.test(m.name))
    if (hit) return hit.name
  }
  return ''
}

const foldG = (v: string): string =>
  v.toLowerCase().replace(/ς/g, 'σ').normalize('NFD').replace(/[\u0300-\u036f]/g, '')

/** Restaura los diacríticos del griego: el interlineal de la biblioteca trae
 *  los tokens SIN acentos ni espíritus; se alinean en orden contra un módulo
 *  griego acentuado (mismo verso) y se sustituye la forma cuando hay match.
 *  Muta los tokens in situ; los que no casan quedan como estaban. */
export function acentuarTokens(tokens: TokenInterlinear[], texto: string): void {
  const palabras = decodificarEntidades(texto.replace(/<[^>]+>/g, ' ')).match(RE_PALABRA_GR) ?? []
  if (!palabras.length || !tokens.length) return
  const pliegues = palabras.map(foldG)
  let j = 0
  for (const tok of tokens) {
    const objetivo = foldG(tok.original || tok.gloss)
    if (!objetivo) continue
    const tope = Math.min(pliegues.length, j + 10)
    for (let k = j; k < tope; k++) {
      if (pliegues[k] === objetivo) {
        tok.original = palabras[k]
        j = k + 1
        break
      }
    }
  }
}
