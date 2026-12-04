/**
 * Tuberia de texto unica del sistema: TODO texto minado (dosier, Lexis,
 * fichas, exports) pasa por textoLimpio antes de viajar a la UI, al editor
 * o a un archivo. Decodifica entidades HTML (Latin-1, griego, puntuacion),
 * elimina etiquetas y normaliza caracteres reemplazados (U+FFFD).
 *
 * Regla: las vistas JAMAS limpian texto; solo consumen textoLimpio.
 */
const ENTIDADES: Record<string, string> = {
  nbsp: ' ', laquo: '«', raquo: '»', ldquo: '“', rdquo: '”',
  lsquo: '‘', rsquo: '’', hellip: '…', mdash: '—', ndash: '–',
  bull: '•', middot: '·', deg: '°', sect: '§', para: '¶',
  iexcl: '¡', iquest: '¿', apos: "'", quot: '"', copy: '©', reg: '®'
}

for (const [nombre, code] of [
  ['aacute', 225], ['eacute', 233], ['iacute', 237], ['oacute', 243], ['uacute', 250],
  ['ntilde', 241], ['agrave', 224], ['egrave', 232], ['igrave', 236], ['ograve', 242],
  ['ugrave', 249], ['acirc', 226], ['ecirc', 234], ['icirc', 238], ['ocirc', 244],
  ['ucirc', 251], ['atilde', 227], ['otilde', 245], ['auml', 228], ['euml', 235],
  ['iuml', 239], ['ouml', 246], ['uuml', 252], ['szlig', 223], ['ccedil', 231],
  ['aring', 229], ['aelig', 230], ['oslash', 248], ['eth', 240], ['thorn', 254],
  ['yuml', 255], ['oelig', 339], ['scaron', 353], ['zcaron', 382]
] as Array<[string, number]>) {
  const letra = String.fromCharCode(code)
  const nombreMayus = nombre.replace(/^\w/, (inicial: string) => inicial.toUpperCase())
  ENTIDADES[nombre] = letra
  if (code <= 255) ENTIDADES[nombreMayus] = String.fromCharCode(code - 32)
}
for (const [nombre, letra] of [
  ['oelig', 'Œ'], ['scaron', 'Š'], ['zcaron', 'Ž']
] as Array<[string, string]>) {
  ENTIDADES[nombre.replace(/^\w/, (inicial: string) => inicial.toUpperCase())] = letra
}
for (const [nombre, letra] of [
  ['alpha', 'α'], ['beta', 'β'], ['gamma', 'γ'], ['delta', 'δ'], ['epsilon', 'ε'],
  ['zeta', 'ζ'], ['eta', 'η'], ['theta', 'θ'], ['iota', 'ι'], ['kappa', 'κ'],
  ['lambda', 'λ'], ['mu', 'μ'], ['nu', 'ν'], ['xi', 'ξ'], ['omicron', 'ο'],
  ['pi', 'π'], ['rho', 'ρ'], ['sigma', 'σ'], ['sigmaf', 'ς'], ['tau', 'τ'],
  ['upsilon', 'υ'], ['phi', 'φ'], ['chi', 'χ'], ['psi', 'ψ'], ['omega', 'ω']
] as Array<[string, string]>) {
  ENTIDADES[nombre] = letra
  ENTIDADES[nombre.replace(/^\w/, (inicial: string) => inicial.toUpperCase())] = letra.toUpperCase()
}

const EXTRAER_ENTIDAD = /&#x([0-9a-fA-F]+);|&#(\d+);|&([a-zA-Z]+);/g

function decodificarEntidades(texto: string): string {
  return texto.replace(EXTRAER_ENTIDAD, (match, hex: string, dec: string, nombre: string) => {
    if (hex) {
      const code = parseInt(hex, 16)
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match
    }
    if (dec) {
      const code = Number(dec)
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match
    }
    if (nombre === 'amp') return '&'
    const letra = ENTIDADES[nombre] ?? ENTIDADES[nombre.toLowerCase()]
    return letra ?? match
  })
}

/** Limpieza canonica: etiquetas fuera, entidades decodificadas, mojibake
 *  reemplazado por el separador probable y espacios colapsados. */
export function textoLimpio(value: string): string {
  return decodificarEntidades(
    value.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
  )
    .replace(/\uFFFD+/g, '·')
    .replace(/\s+/g, ' ')
    .trim()
}
