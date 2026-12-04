/**
 * Cadena de traducción en nube (modo 'nube', equipos modestos): Google gtx
 * público → Azure F0 vía el Worker (clave en el servidor) → MyMemory 5k/día.
 * Nada del daemon: 0 torch, 0 modelos. Si todo falla lanza error (ok:false);
 * jamás devuelve identidad y jamás se cachea el original.
 */
import type { MotorTraduccion } from '@keryx/core'

export interface ConfigNube {
  motor: MotorTraduccion
  workerUrl: string
}

let config: ConfigNube = { motor: 'neural', workerUrl: '' }

export function configurarNube(parcial: Partial<ConfigNube>): void {
  config = { ...config, ...parcial }
  if (config.workerUrl) config.workerUrl = config.workerUrl.replace(/\/+$/, '')
}

export function modoNube(): boolean {
  return config.motor === 'nube'
}

/** Uso en pruebas: limpia el enfriamiento de 429 y la cola de throttle. */
export function reiniciarNube(): void {
  googleEnFrioHasta = 0
  enVuelo = 0
  espera.length = 0
}

const CONCURRENCIA = 2
const ESPERA_GOOGLE_MS = 120
const TIEMPO_MS = 15_000
const FRIO_MS = 15_000
let googleEnFrioHasta = 0
/** Racha de 429: el enfriamiento se duplica (15→30→60→120 s) y se reinicia
 * al primer 200 — el app se auto-regula y Google deja de marcar la IP. */
let golpesGoogle = 0

let enVuelo = 0
const espera: Array<() => void> = []

/** Ante 429 espera el enfriamiento COMPLETO (máx esperaMax) y reintenta
 * Google una vez: durante el cooldown Azure/MyMemory suelen estar muertos,
 * así que rendirse mostraría originales con TRA en vez de la traducción. */
async function googleConReintento(source: string, target: string, text: string, esperaMax: number): Promise<string> {
  try {
    return await semaforo(() => googleBruto(source, target, text))
  } catch (error) {
    const mensaje = error instanceof Error ? error.message : String(error)
    if (!/429|frio/.test(mensaje)) throw error
    const restante = Math.min(googleEnFrioHasta - Date.now(), esperaMax)
    if (restante > 0) await esperar(restante)
    return semaforo(() => googleBruto(source, target, text))
  }
}

/** Semáforo: hasta CONCURRENCIA peticiones a Google en paralelo con
 * espaciamiento corto. Los LOTES (1 llamada por capítulo) son la forma
 * real de evitar el 429: pocas peticiones, no parrillidas de versos. */
async function semaforo<T>(tarea: () => Promise<T>): Promise<T> {
  if (enVuelo >= CONCURRENCIA) {
    await new Promise<void>((ok) => espera.push(ok))
  }
  enVuelo++
  try {
    await esperar(ESPERA_GOOGLE_MS)
    return await tarea()
  } finally {
    enVuelo--
    espera.shift()?.()
  }
}

function esperar(ms: number): Promise<void> {
  return new Promise((ok) => setTimeout(ok, ms))
}

/** Cabeceras de navegador: el fetch de undici en el main viaja SIN User-Agent
 * y Google lo estrangula con 429 persistentes (el renderer/Chromium y el
 * CLI con UA pasan siempre — verificado en vivo). Con UA de Chrome el main
 * es tratado como navegador y el 429 desaparece. */
const CABECERAS_NAVEGADOR: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  Accept: '*/*',
  'Accept-Language': 'es,en;q=0.9'
}

type PilaFetch = (url: string, init?: RequestInit) => Promise<Response>
let pilaChromium: PilaFetch | null = null
let pilaCargada: Promise<PilaFetch | null> | null = null

/** net.fetch (pila Chromium del main, disponible en Electron): el fetch de
 * undici viaja sin User-Agent y Google lo estrangula con 429 persistentes,
 * mientras que la pila de Chromium pasa siempre — verificado en vivo.
 * Fuera de Electron (pruebas) el módulo resuelve a la ruta del ejecutable
 * (string, sin net) y cae al fetch global. */
function pilaElectron(): Promise<PilaFetch | null> {
  if (!pilaCargada) {
    pilaCargada = import('electron')
      .then((electron) => {
        const net = (electron as unknown as { net?: { fetch?: PilaFetch } }).net
        return net?.fetch ? net.fetch.bind(net) : null
      })
      .catch(() => null)
  }
  return pilaCargada
}

function pedir(url: string, init?: RequestInit): Promise<Response> {
  const via = (): Promise<PilaFetch | null> =>
    pilaChromium ? Promise.resolve(pilaChromium) : pilaElectron()
  return via().then((pila) => {
    if (pila && !pilaChromium) pilaChromium = pila
    return (pilaChromium ?? fetch)(url, {
      ...init,
      headers: { ...CABECERAS_NAVEGADOR, ...(init?.headers as Record<string, string>) },
      signal: AbortSignal.timeout(TIEMPO_MS) as unknown as AbortSignal
    })
  })
}

async function googleBruto(source: string, target: string, text: string): Promise<string> {
  if (Date.now() < googleEnFrioHasta) throw new Error('google en frio tras 429')
  const url =
    'https://translate.googleapis.com/translate_a/single?client=gtx&dt=t' +
    `&sl=${encodeURIComponent(source)}&tl=${encodeURIComponent(target)}` +
    `&q=${encodeURIComponent(text)}`
  const r = await pedir(url)
  if (r.status === 429) {
    golpesGoogle += 1
    const frio = FRIO_MS * Math.pow(2, golpesGoogle - 1)
    googleEnFrioHasta = Date.now() + frio
    throw new Error('google 429')
  }
  if (!r.ok) throw new Error(`google ${r.status}`)
  golpesGoogle = 0
  const datos = (await r.json()) as unknown
  if (!Array.isArray(datos) || !Array.isArray(datos[0])) throw new Error('google respuesta ilegible')
  const partes = (datos[0] as unknown[])
    .filter((seg): seg is [string, ...unknown[]] => Array.isArray(seg) && typeof seg[0] === 'string')
    .map((seg) => seg[0])
  if (!partes.length) throw new Error('google sin texto')
  return partes.join('')
}

async function google(source: string, target: string, text: string): Promise<string> {
  return googleConReintento(source, target, text, FRIO_MS + 1_000)
}

async function azure(source: string, target: string, text: string): Promise<string> {
  if (!config.workerUrl) throw new Error('sin worker azure')
  const r = await pedir(config.workerUrl + '/trad', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ source, target, text })
  })
  if (!r.ok) throw new Error(`worker ${r.status}`)
  const datos = (await r.json()) as { ok?: boolean; data?: { text?: string }; error?: string }
  if (!datos.ok || typeof datos.data?.text !== 'string') throw new Error(datos.error ?? 'worker sin texto')
  return datos.data.text
}

const MAX_MYMEMORY = 480

async function myMemory(source: string, target: string, text: string): Promise<string> {
  if (text.length > MAX_MYMEMORY) throw new Error('mymemory: texto largo')
  const url =
    'https://api.mymemory.translated.net/get?q=' + encodeURIComponent(text) +
    `&langpair=${encodeURIComponent(source)}|${encodeURIComponent(target)}`
  const r = await pedir(url)
  if (!r.ok) throw new Error(`mymemory ${r.status}`)
  const datos = (await r.json()) as {
    responseStatus?: number | string
    responseData?: { translatedText?: string }
  }
  const salida = datos.responseData?.translatedText
  if (Number(datos.responseStatus) !== 200 || typeof salida !== 'string') {
    throw new Error('mymemory sin resultado')
  }
  if (/MYMEMORY WARNING|QUERY LENGTH LIMIT|INVALID LANGUAGE PAIR/i.test(salida)) {
    throw new Error('mymemory sin cuota')
  }
  return salida
}

export async function traducirNube(source: string, target: string, text: string): Promise<string> {
  const razones: string[] = []
  const proveedores: Array<[string, () => Promise<string>]> = [
    ['google', () => google(source, target, text)],
    ['azure', () => azure(source, target, text)],
    ['mymemory', () => myMemory(source, target, text)]
  ]
  for (const [nombre, pedirA] of proveedores) {
    try {
      const salida = await pedirA()
      if (salida.trim() && salida !== text) return salida
      razones.push(`${nombre}: identidad`)
    } catch (error) {
      razones.push(`${nombre}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  throw new Error(`traduccion en nube no disponible (${razones.join('; ')})`)
}

/** Lote cloud: los versos unidos por salto de línea en UNA llamada por grupo
 * (gtx conserva la alineación — verificado 3/3). Grupos de ~1.600 chars: una
 * URL de 24k chars (4 columnas × capítulo) hace que Google devuelva 429/4xx.
 * Si un grupo no cuadra, cae a ítem por ítem (Azure/MyMemory entran). */
const LOTE_GTX_CHARS = 1_600

/** Zonas internas: entradas largas de diccionarios/libros/comentarios (5-50k
 * chars) no caben en una URL de gtx. Se parten por FRASE COMPLETA a ~1.200
 * chars, cada zona viaja como ítem del lote y el resultado se reensambla por
 * orden: jamás se pierde ni duplica frase y las piezas fallidas quedan como
 * original (sin cache, reintentan en la próxima vista). */
export function partirEnZonas(texto: string, max = 1_200): string[] {
  if (texto.length <= max) return [texto]
  const zonas: string[] = []
  let restante = texto
  while (restante.length > max) {
    const corte = restante.slice(0, max)
    const frase = corte.match(/^[\s\S]*[.!?…»](?=\s|$)/)
    const pos =
      frase && frase[0].trim().length >= max * 0.3
        ? frase[0].length
        : Math.max(corte.lastIndexOf(' '), max * 0.3)
    zonas.push(restante.slice(0, pos).trim())
    restante = restante.slice(pos).trim()
  }
  if (restante) zonas.push(restante)
  return zonas
}

function alinear(items: string[], juntado: string): string[] | null {
  const lineas = juntado.split('\n').map((s) => s.trim())
  if (
    lineas.length === items.length &&
    lineas.every((l) => l.length > 0) &&
    !lineas.every((l, i) => l === items[i])
  ) {
    return lineas
  }
  return null
}

export async function traducirNubeLote(
  source: string,
  target: string,
  items: string[]
): Promise<string[]> {
  if (!items.length) return []
  // zonas internas: textos largos se parten por frase y se reensamblan por orden
  const piezas: Array<{ item: number; texto: string }> = []
  items.forEach((texto, item) => {
    for (const zona of partirEnZonas(texto)) piezas.push({ item, texto: zona })
  })
  const grupos: Array<{ textos: string[]; inicio: number }> = []
  let actual: string[] = []
  let largo = 0
  for (const pieza of piezas) {
    if (actual.length && largo + pieza.texto.length + 1 > LOTE_GTX_CHARS) {
      grupos.push({ textos: actual, inicio: 0 })
      actual = []
      largo = 0
    }
    actual.push(pieza.texto)
    largo += pieza.texto.length + 1
  }
  if (actual.length) grupos.push({ textos: actual, inicio: 0 })
  // recalcular inicios recorriendo en orden
  let cursor = 0
  for (const g of grupos) {
    g.inicio = cursor
    cursor += g.textos.length
  }
  const salidaPiezas: string[] = new Array(piezas.length)
  for (const g of grupos) {
    let lineas: string[] | null = null
    try {
      lineas = alinear(g.textos, await googleConReintento(source, target, g.textos.join('\n'), FRIO_MS + 1_000))
    } catch {
      lineas = null
    }
    if (lineas) {
      for (const [i] of g.textos.entries()) salidaPiezas[g.inicio + i] = lineas[i]
    } else {
      for (const [i, texto] of g.textos.entries()) {
        try {
          salidaPiezas[g.inicio + i] = await traducirNube(source, target, texto)
        } catch {
          salidaPiezas[g.inicio + i] = texto
        }
      }
    }
  }
  // reensamblado por ítem en el orden original de las zonas
  const salida: string[] = new Array(items.length)
  let desde = 0
  for (const [item, texto] of items.entries()) {
    const n = partirEnZonas(texto).length
    salida[item] = salidaPiezas
      .slice(desde, desde + n)
      .map((p, i) => p ?? piezas[desde + i].texto)
      .join(' ')
    desde += n
  }
  return salida
}
