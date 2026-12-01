/**
 * Parser morfologico (0 tokens): convierte codigos Robinson griegos y codigos
 * e-Sword hebreos a etiquetas en espanol, tolerando ambos formatos
 * (con guiones `V-AAI-3S` y empaquetados `VAAI3S`). Lo usan el indice de
 * busqueda Lexis (main) y la ficha de morfologia (renderer).
 */

export interface MorfologiaParseada {
  /** Parte de la oracion en espanol ('' si no se logra clasificar). */
  pos: string
  /** Rasgos en espanol (tiempo, voz, modo, caso, numero, genero…). */
  rasgos: string[]
  /** Codigo original normalizado (sin guiones). */
  crudo: string
  idioma: 'griego' | 'hebreo'
}

const FOLD = (v: string): string =>
  v.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

/* --------------------------------- griego --------------------------------- */

const TIEMPO: Record<string, string> = {
  P: 'presente',
  I: 'imperfecto',
  F: 'futuro',
  A: 'aoristo',
  X: 'perfecto',
  Y: 'pluscuamperfecto'
}

const VOZ: Record<string, string> = { A: 'activo', M: 'medio', P: 'pasivo' }

const MODO: Record<string, string> = {
  I: 'indicativo',
  M: 'imperativo',
  D: 'imperativo',
  S: 'subjuntivo',
  O: 'optativo',
  N: 'infinitivo',
  P: 'participio'
}

const CASO: Record<string, string> = {
  N: 'nominativo',
  V: 'vocativo',
  G: 'genitivo',
  D: 'dativo',
  A: 'acusativo'
}

const NUMERO: Record<string, string> = { S: 'singular', P: 'plural', D: 'dual' }
const GENERO: Record<string, string> = { M: 'masculino', F: 'femenino', N: 'neutro' }
const PERSONA: Record<string, string> = { '1': '1.ª persona', '2': '2.ª persona', '3': '3.ª persona' }
const GRADO: Record<string, string> = { C: 'comparativo', S: 'superlativo' }

function parseRobinsonGriego(crudo: string): MorfologiaParseada {
  const normalizado = crudo.replace(/-/g, '').trim()
  const rasgos: string[] = []
  let pos = ''
  let resto = normalizado

  // variantes con palabra completa primero (CONJ, ADV, PREP)
  if (normalizado.startsWith('CONJ')) {
    pos = 'conjuncion'
    resto = normalizado.slice(4)
  } else if (normalizado.startsWith('ADV')) {
    pos = 'adverbio'
    resto = normalizado.slice(3)
  } else if (normalizado.startsWith('PREP')) {
    pos = 'preposicion'
    resto = normalizado.slice(4)
  } else if (/^RP/.test(normalizado)) {
    pos = 'pronombre'
    resto = normalizado.slice(2)
  } else if (/^P[123]/.test(normalizado)) {
    pos = 'pronombre'
    resto = normalizado.slice(1)
  } else {
    const inicial = normalizado[0] ?? ''
    resto = normalizado.slice(1)
    switch (inicial) {
      case 'N':
        pos = 'sustantivo'
        break
      case 'X':
        pos = 'sustantivo propio'
        break
      case 'V':
        pos = 'verbo'
        break
      case 'A':
      case 'J':
        pos = 'adjetivo'
        break
      case 'B':
        pos = 'adverbio'
        break
      case 'C':
        pos = 'conjuncion'
        break
      case 'T':
        pos = 'articulo'
        break
      case 'D':
        pos = 'articulo'
        break
      case 'P':
        pos = 'preposicion'
        break
      case 'R':
        pos = 'pronombre'
        break
      case 'I':
      case 'S':
        pos = 'particula'
        break
      default:
        pos = ''
    }
  }

  if (pos === 'verbo' && resto) {
    const tiempo = TIEMPO[resto[0]] ?? ''
    const voz = VOZ[resto[1]] ?? ''
    const modo = MODO[resto[2]] ?? ''
    if (tiempo) rasgos.push(tiempo)
    if (voz) rasgos.push(voz)
    if (modo) rasgos.push(modo)
    const cola = resto.slice(3)
    for (const char of cola) {
      rasgos.push(PERSONA[char] ?? NUMERO[char] ?? CASO[char] ?? GENERO[char] ?? GRADO[char] ?? '')
    }
  } else {
    for (const char of resto) {
      rasgos.push(
        CASO[char] ?? NUMERO[char] ?? GENERO[char] ?? GRADO[char] ?? PERSONA[char] ?? ''
      )
    }
  }
  const limpios = rasgos.filter(Boolean)
  return { pos, rasgos: limpios, crudo: normalizado, idioma: 'griego' }
}

/* --------------------------------- hebreo --------------------------------- */

const TIEMPO_HEBREO: Record<string, string> = {
  q: 'perfecto',
  i: 'imperfecto',
  y: 'imperfecto',
  w: 'consecutivo',
  c: 'imperativo',
  h: 'cohortativo',
  v: 'cohortativo',
  p: 'participio',
  r: 'infinitivo',
  a: 'infinitivo',
  n: 'infinitivo'
}

const POS_HEBREO: Record<string, string> = {
  N: 'sustantivo',
  V: 'verbo',
  C: 'conjuncion',
  P: 'preposicion',
  R: 'pronombre',
  T: 'particula',
  D: 'adverbio',
  I: 'interjeccion',
  S: 'particula',
  A: 'adjetivo'
}

const NUM_H: Record<string, string> = { s: 'singular', p: 'plural', d: 'dual' }
const GEN_H: Record<string, string> = { m: 'masculino', f: 'femenino' }

function parseHebreo(crudo: string): MorfologiaParseada {
  const normalizado = crudo.replace(/-/g, '').trim()
  const pos = POS_HEBREO[normalizado[0] ?? ''] ?? ''
  const rasgos: string[] = []
  let cola = normalizado.slice(1)
  if (pos === 'verbo') {
    const tiempo = TIEMPO_HEBREO[normalizado[1] ?? ''] ?? ''
    if (tiempo) rasgos.push(tiempo)
    cola = normalizado.slice(2)
  }
  const visto = new Set<string>()
  for (const char of cola) {
    const lower = char.toLowerCase()
    let etiqueta = ''
    if (char !== lower) {
      // mayusculas: solo rasgos seguros (P/H/N/A/D inicial son marcas ambiguas)
      etiqueta =
        char === 'S'
          ? 'singular'
          : char === 'M'
            ? 'masculino'
            : char === 'F'
              ? 'femenino'
              : char === 'C'
                ? 'constructo'
                : char === 'D'
                  ? 'dual'
                  : ''
    } else {
      etiqueta =
        NUM_H[lower] ??
        GEN_H[lower] ??
        PERSONA[char] ??
        (lower === 'c' ? 'constructo' : lower === 'a' ? 'absoluto' : '')
    }
    if (etiqueta && !visto.has(etiqueta)) {
      rasgos.push(etiqueta)
      visto.add(etiqueta)
    }
  }
  return { pos, rasgos, crudo: normalizado, idioma: 'hebreo' }
}

/* ---------------------------------- API ----------------------------------- */

/** ¿El token es de morfologia (no Strong, no numero)? Solo letras/guiones. */
export function esCodigoMorfologia(token: string): boolean {
  return /^[A-Za-z][A-Za-z0-9-]*$/.test(token) && !/^[GH]\d{1,5}$/i.test(token)
}

function esHebreo(t: string): boolean {
  const sin = t.replace(/-/g, '')
  const inicial = sin[0] ?? ''
  const char2 = sin[1] ?? ''
  const tieneMinuscula = /[a-z]/.test(sin.slice(1))
  if (inicial === 'V') return /[qiywchvpran]/.test(char2) && /[a-z]/.test(char2)
  if (inicial === 'N' || inicial === 'A') {
    return tieneMinuscula || char2 !== '' && !'NVGDA'.includes(char2.toUpperCase())
  }
  if (inicial === 'P') return tieneMinuscula || sin.length > 1 && sin.length <= 2
  if (inicial === 'D' || inicial === 'T' || inicial === 'R' || inicial === 'S') return tieneMinuscula
  return false
}

export function parseMorfologia(crudo: string): MorfologiaParseada {
  const limpio = crudo.trim()
  if (!limpio || /^[GH]?\d+$/.test(limpio)) {
    return { pos: '', rasgos: [], crudo: limpio, idioma: 'griego' }
  }
  return esHebreo(limpio) ? parseHebreo(limpio) : parseRobinsonGriego(limpio)
}

/** ¿El token cumple el rasgo pedido? El rasgo viene en espanol (folded). */
export function cumpleRasgo(crudo: string, rasgo: string): boolean {
  const objetivo = FOLD(rasgo)
  if (!objetivo) return false
  const parseado = parseMorfologia(crudo)
  const labelSet = new Set([FOLD(parseado.pos), ...parseado.rasgos.map(FOLD)])
  if (labelSet.has(objetivo)) return true
  // persona: aceptar '1' / '2' / '3' ademas de '1.ª persona'
  if (/^[123]$/.test(objetivo)) {
    return parseado.rasgos.some((r) => FOLD(r).startsWith(objetivo))
  }
  return false
}

/** Etiquetas legibles del codigo, para la ficha: ['verbo', 'aoristo', 'activo', …]. */
export function etiquetasMorfologia(crudo: string): string[] {
  const parseado = parseMorfologia(crudo)
  return [parseado.pos, ...parseado.rasgos].filter(Boolean)
}
