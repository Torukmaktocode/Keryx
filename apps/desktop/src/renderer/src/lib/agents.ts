/**
 * Sub-agentes deterministas (0 tokens): minan y ANCLAN la evidencia de los
 * modulos reales de la biblioteca en un dosier compacto y citado.
 *
 * La IA no participa aqui: cada entrada trae [Modulo - entrada] verificable,
 * con recorte de tamano y presupuesto global. El "cerebro" (IA o el composer
 * local) solo REDACTA por encima del dosier.
 */
import { bookName, CANONICAL_BOOKS, textoLimpio, type CoalicionItem, type ModuleCoverage, type SwordModule } from '@keryx/core'
import { api } from './api'
import { parseReference } from './reference'
import { moduleLabel } from './modules'
import { safe, stripTags } from './assistant'
export type AgentMode =
  | 'verse'
  | 'chapter'
  | 'topic'
  | 'word'
  | 'concept'
  | 'hermeneutica'
  | 'crearsermon'
  | 'crearestudio'
  | 'creardevocional'

export interface AgentCitation {
  module: string
  entry: string
  kind:
    | 'texto'
    | 'comentario'
    | 'bosquejo'
    | 'strongs'
    | 'tema'
    | 'historico'
    | 'ilustracion'
    | 'referencia'
    | 'teologico'
    | 'cultural'
    | 'cristologico'
    | 'filosofico'
    | 'aplicacion'
    | 'idiomas'
    | 'morfologia'
    | 'critico'
    | 'sistematica'
    | 'historia'
    | 'caso'
    | 'cita'
    | 'figura'
    | 'geografia'
    | 'consenso'
    | 'sintaxis'
    | 'nombres'
    | 'coalicion'
}

export interface DossierSection {
  kind: AgentCitation['kind']
  title: string
  entries: string[]
}

export interface Dossier {
  query: string
  section: string | null
  sections: DossierSection[]
  citations: AgentCitation[]
  chars: number
}

export const ENTRY_MAX_CHARS = 620
export const SECTION_MAX_ENTRIES = 3
export const DOSSIER_BUDGET = 16000

/** Ganchos de datos inyectables (api en produccion, fake en tests). */
export interface AgentHook {
  modules: SwordModule[]
  locale: string
  priorityModules: string[]
  selectedModule: string
  chapter: (module: string, book: string, ch: number) => Promise<{ verse: number; text: string; heading?: string }[]>
  verse: (module: string, book: string, ch: number, v: number) => Promise<{ verse: number; text: string } | null>
  coverage: (book: string, ch: number) => Promise<ModuleCoverage[]>
  lookup: (module: string, key: string) => Promise<string | null>
  strongs: (key: string) => Promise<{ key: string; language: string; definition: string } | null>
  search: (query: string, modules: string[], limit: number) => Promise<Array<{ module: string; book: string; chapter: number; verse: number; text: string }>>
  coalicion?: (consulta: string, limite?: number) => Promise<CoalicionItem[]>
}

/* ------------------------------------------------------------------ utils */

const SPECIAL_RE: Record<AgentCitation['kind'], RegExp | null> = {
  texto: null,
  comentario: null,
  bosquejo: /bosquejo|sermones|predic/i,
  strongs: null,
  tema: /nave|concordancia tem.?atica|tematico/i,
  historico: /geogra|enciclop|tabern.culo de israel|usos y costumbre|manners|historic/i,
  ilustracion: /an.cdot|ilustracion|figuras|citas/i,
  referencia: /lambert|paralelos|concordancias|analogias/i,
  teologico: /diccionario de teologi|teologico|teologia|eclesiologi|sacramentum/i,
  cultural: /usos y costumbre|arqueolog|perspicacia/i,
  cristologico: /jes.s de nazaret|cristologi|vida de jes/i,
  filosofico: /diccionario de filosofi/i,
  aplicacion: /pastoral|evangelizaci|catequis|doctrina social|evangelismo/i,
  idiomas: /tuggy|lexico griego/i,
  morfologia: /morfologico robinson|morphological analysis/i,
  critico: /metzger|aparato critico|interlineal|cevallos|codigo textual|codigo real|hebraico|gratn/i,
  sistematica: /teologia sistematica|dogmatica|teologia biblica sistematica/i,
  historia: /\bhistoria del cristianismo\b|josefo|martires|eusebio/i,
  caso: /donde hallarlo|nave|tematico|thompson/i,
  cita: /citas morales|frases y principio|principio - rafael/i,
  figura: /parabola|figura|lenguaje popular/i,
  geografia: /geograf|martens|tidwel|usos y costumbre|arqueolog/i,
  consenso: /teologia sistematica|dogmatica|teologia biblica sistematica/i,
  sintaxis: /sintaxis exegetica|ayuda para el estudio|aprendamos griego/i,
  nombres: /nombres biblicos|hitchcock|21 nombres|enlow/i,
  coalicion: null
}

/** Orden interna de especialistas: preferimos los de contenido mas extenso. */
const SPECIAL_ORDER: Partial<Record<AgentCitation['kind'], (name: string) => number>> = {
  teologico: (name) =>
    /ferguson/i.test(name) ? 0 : /enciclopedico/i.test(name) ? 1 : 2,
  filosofico: (name) => (/brugger/i.test(name) ? 0 : /herder|rosental/i.test(name) ? 1 : 2),
  cultural: (name) => (/usos y costumbre/i.test(name) ? 0 : 1),
  cristologico: (name) => (/nazaret/i.test(name) ? 0 : 1),
  cita: (name) => (/citas morales/i.test(name) ? 0 : 1),
  figura: (name) => (/lenguaje popular/i.test(name) ? 0 : 1),
  consenso: (name) =>
    name.length - name.replace(/hodge|grudem|macarthur|chafer|bavinck/i, '').length > 0 ? 0 : 1,
  sintaxis: (name) => (/sintaxis/i.test(name) ? 0 : 1)
}

function shortName(name: string): string {
  return name.length > 34 ? `${name.slice(0, 32)}…` : name
}

/** Comentarios de referencia pesada: se priorizan en el dosier. */
const COMMENT_RANK = /calvino|macarthur|matthew henry|keil|delitzsch|robertson|barclay|guzik|macdonald|walton|keener|wiersbe|jamieson|scofield|spurgeon|trenchard|metzger/i

function trimEntry(text: string, max = ENTRY_MAX_CHARS): string {
  // tuberia unica: textoLimpio garantiza entidades decodificadas y 0 mojibake
  const plain = textoLimpio(text)
  if (plain.length <= max) return plain
  return `${corteNatural(plain, max)}.`
}

/** Corte por FRASE COMPLETA dentro del maximo: nunca a mitad de oración.
 *  Reserva: si ninguna frase cabe en el 40% del maximo, corta al último espacio. */
function corteNatural(plain: string, max: number): string {
  const cut = plain.slice(0, max)
  const frase = cut.match(/^[\s\S]*[.!?;…»](?=\s|$)/)
  if (frase && frase[0].trim().length >= max * 0.25) return frase[0].trim()
  const lastSpace = cut.lastIndexOf(' ')
  return cut.slice(0, lastSpace > max * 0.6 ? lastSpace : max)
}

/** Recorte que CENTRA la frase del tema: ancla en la clave y recorta por
 *  fronteras de oración (los snippets de busqueda empiezan a mitad de palabra). */
function recorteFrase(texto: string, claves: string[], max = 320): string {
  const plain = textoLimpio(texto).replace(/^[.·…\s]+/, '')
  const limpio = normalizaClave(plain)
  let centro = -1
  for (const w of claves) {
    const i = limpio.search(new RegExp(`\\b${w}\\b`))
    if (i >= 0 && (centro < 0 || i < centro)) centro = i
  }
  let inicio = 0
  if (centro > 0) {
    const previo = plain.lastIndexOf('. ', Math.min(centro, plain.length - 1))
    if (previo > 0 && centro - previo < 220) inicio = previo + 2
  }
  if (inicio === 0) {
    const early = plain.slice(0, Math.floor(max * 0.6)).lastIndexOf('. ')
    if (early > 0 && (centro < 0 || centro > early)) inicio = early + 2
    else if (/^[^A-ZÁÉÍÓÚÑ¿¡"«(0-9]/.test(plain)) {
      const esp = plain.indexOf(' ')
      if (esp > 0 && esp < 20) inicio = esp + 1
    }
  }
  return trimEntry(plain.slice(inicio, inicio + max + 80), max)
}

/** Clave de comparación: sin acentos y en minúsculas (1:1 en longitud). */
function normalizaClave(v: string): string {
  return v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

/** Título de locus limpio: sin guiones/puntos basura ni letra suelta pegada al número ("o1." -> "1."). */
function tituloLocus(book: string): string {
  const t = book.replace(/\s+/g, ' ').trim()
  return t.replace(/^[\s.·—–-]+/, '').replace(/^[a-z](?=\s*\d)/i, '')
}

/** Puntúa un capítulo de GenBook para el consenso: título del capítulo al tema (100) + máxima mención de UNA clave en el cuerpo (máx 6). */
function puntuaLocus(titulo: string, cuerpo: string, claves: string[]): number {
  const setTitulo = new Set(
    normalizaClave(titulo)
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 3)
  )
  const enTitulo = claves.some((w) => setTitulo.has(w)) ? 100 : 0
  const limpio = normalizaClave(cuerpo)
  const menciones = claves.reduce(
    (n, w) => Math.max(n, (limpio.match(new RegExp(`\\b${w}\\b`, 'g')) ?? []).length),
    0
  )
  return enTitulo + Math.min(menciones, 30)
}

/** Vocal-flexible para matchear acentos: creacion -> c[r]? no, clase por vocal. */
const FLEX: Record<string, string> = { a: '[aá]', e: '[eé]', i: '[ií]', o: '[oó]', u: '[uúü]', n: '[nñ]' }
const flexiona = (v: string): string =>
  normalizaClave(v).replace(/[aeioun]/g, (c) => FLEX[c] ?? c)

/** Palabras demasiado comunes para acreditar un locus doctrinal por cuerpo. */
const CLAVES_GENERICAS = new Set([
  'cosas', 'manera', 'palabra', 'palabras', 'todas', 'todos', 'segun', 'tambien', 'entonces', 'hombre', 'casa', 'dias', 'pueblo'
])

/** Palabras presentes en todo capítulo de teología: solo valen si están en el TÍTULO del locus. */
const CLAVES_UNIVERSALES = new Set(['dios', 'cristo', 'jesus', 'senor', 'espiritu', 'teologia', 'escritura'])

/** Puente verso→locus: el verbo/adjetivo del verso al sustantivo del capítulo doctrinal. */
const PUENTE_LOCI: Record<string, string> = {
  creo: 'creacion',
  crio: 'creacion',
  creado: 'creacion',
  creador: 'creacion',
  creada: 'creacion',
  amado: 'amor',
  amados: 'amor',
  amadas: 'amor',
  amante: 'amor',
  salvador: 'salvacion',
  salvo: 'salvacion',
  salvos: 'salvacion',
  juzgado: 'juicio',
  juzga: 'juicio',
  juez: 'juicio',
  murio: 'muerte',
  muerto: 'muerte',
  muertos: 'muerte',
  resucito: 'resurreccion',
  justificado: 'justificacion',
  justifica: 'justificacion',
  santo: 'santidad',
  santos: 'santidad',
  pecados: 'pecado',
  pecadores: 'pecado'
}

/** Recorta del cuerpo la cabecera que repite el título del capítulo (tolera acentos, números y puntuación). */
function cuerpoDesdeTitulo(plain: string, titulo: string): string {
  const palabras = normalizaClave(titulo)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 0)
  if (!palabras.length) return plain
  const partes = palabras.map((w) => (/^\d+$/.test(w) ? '\\d{0,3}' : flexiona(w)))
  const prefijo = partes[0] === '\\d{0,3}' ? '(?:\\d{0,3}[^a-zA-Z0-9]{1,6})?' : ''
  const cola = partes[0] === '\\d{0,3}' ? partes.slice(1) : partes
  if (!cola.length) return plain
  const nuc = prefijo + cola.join('[^a-zA-Z0-9]{1,6}')
  const patron = new RegExp(`^(?:${nuc})[\\s.:·—–-]{0,4}(?:\\d{1,3}[\\s.:·—–-]{0,4})?`, 'i')
  let cuerpo = plain
  for (let i = 0; i < 3; i++) {
    const m = cuerpo.match(patron)
    if (!m || !m[0].length) break
    const siguiente = cuerpo.slice(m[0].length)
    if (!siguiente.length) break
    cuerpo = siguiente
  }
  return cuerpo
}

/** ¿El módulo está en inglés? Los clásicos EN llevan "(EN)" o lang 'en'. */
function moduloEn(mod: SwordModule): boolean {
  return /^en/i.test(mod.lang) || /\(EN\)/i.test(mod.name)
}

/** Texto de verso para el dosier: sin etiquetas HTML ni marcas Strong/Robinson. */
function versePlano(html: string): string {
  return stripTags(
    html.replace(/<num\b[^>]*>[\s\S]*?<\/num>/gi, ' ')
  )
    .replace(/«\s+([^«»]*?)\s+»/g, '«$1»')
    .replace(/\s*\*\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function themeWords(query: string): string {
  const stop = new Set([
    'de', 'del', 'la', 'el', 'los', 'las', 'en', 'con', 'para', 'por', 'que',
    'esta', 'este', 'al', 'un', 'una', 'sobre', 'versiculo', 'capitulo', 'libro',
    'predicar', 'predica', 'predicacion', 'predicación', 'sermon', 'sermón', 'estudio',
    'devocional', 'mensaje', 'bosquejo', 'compartir', 'ensenar', 'enseñar', 'exhortar',
    'hablar', 'preparar', 'escribir'
  ])
  return query
    .trim()
    .toLowerCase()
    .replace(/[.,;:!?¡¿()[\]"]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 3 && !stop.has(w))
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ')
    .trim()
}

interface IndiceBosquejo {
  t: string
  s: string
  m: string
  r: string
  c: string
}

/** Lee el indice JSON que los libros de bosquejos traen como entrada
 * "INDICE ASISTENTE" (titulo, seccion, referencia, clave de capitulo). */
function parseIndiceAsistente(raw: string): IndiceBosquejo[] {
  try {
    const data = JSON.parse(raw) as unknown
    if (!Array.isArray(data)) return []
    return data
      .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
      .map((item) => ({
        t: String(item.t ?? ''),
        s: String(item.s ?? ''),
        m: String(item.m ?? ''),
        r: String(item.r ?? ''),
        c: String(item.c ?? '')
      }))
      .filter((item) => item.t && item.c)
  } catch {
    return []
  }
}

/** Variantes de tema para diccionarios generales (singular/plural). */
function topicVariants(theme: string): string[] {
  const t = theme.trim().toUpperCase()
  if (!t) return []
  const variants = [t]
  if (t.endsWith('S') && t.length > 3) variants.push(t.slice(0, -1))
  return [...new Set(variants)]
}

/** Resuelve un nombre de libro del texto (Génesis/Gn/Genesis) al canon. */
function resolverLibro(nombre: string): (typeof CANONICAL_BOOKS)[number] | null {
  const normaliza = (v: string): string =>
    v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const q = normaliza(nombre).replace(/\./g, '').trim()
  if (q.length < 3) return null
  return (
    CANONICAL_BOOKS.find((b) => normaliza(bookName(b, 'es')) === q) ??
    CANONICAL_BOOKS.find((b) => normaliza(b.name) === q) ??
    CANONICAL_BOOKS.find((b) => normaliza(bookName(b, 'es')).startsWith(q)) ??
    CANONICAL_BOOKS.find((b) => normaliza(b.name).startsWith(q)) ??
    CANONICAL_BOOKS.find((b) => {
      const alt = /^\d/.test(q) ? q : q
      return normaliza(b.code) === alt
    }) ??
    null
  )
}

/** Palabras distintivas del texto del versiculo para minar diccionarios generales. */
export function verseThemeWords(html: string): string[] {
  const stop = new Set([
    'porque', 'aquel', 'aquella', 'cuando', 'donde', 'nuestro', 'nuestra', 'tambien',
    'ustedes', 'ellos', 'ella', 'nosotros', 'hasta', 'desde', 'sobre', 'entre',
    'todos', 'toda', 'todo', 'otra', 'otro', 'esta', 'este', 'esas', 'esos',
    'pero', 'como', 'cual', 'cuales', 'para', 'sino', 'tiene', 'tienen', 'dijo'
  ])
    return [
      ...new Set(
        [...new Set(stripTags(html).toLowerCase().split(/[^\wáéíóúñü]+/))]
          .filter((w) => /^[a-záéíóúñü]{4,}$/.test(w) && !stop.has(w))
          // descarta códigos morfológicos/Strong que se cuelan como texto
          // (Nccdmnh, H3068...) y palabras sin vocal real
          .filter((w) => /[aeiouáéíóúü]/.test(w) && !/^[a-z]*\d+$/.test(w))
      )
    ]
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .sort((a, b) => b.length - a.length)
    .slice(0, 6)
}

/** Codigo morfologico compacto (VAAI3S) → candidatos Robinson (V-AAI-3S, VAAI3S). */
function morphCandidates(compact: string): string[] {
  const c = compact.trim().toUpperCase()
  if (!/^[A-Z]{2,10}\d{0,3}[A-Z]{0,3}$/.test(c)) return []
  const dashed =
    (c.startsWith('V') ? `V-${c.slice(1)}` : c)
      .replace(/(\d)([A-Z])/g, '$1-$2')
      .replace(/([A-Z])(\d)/g, '$1-$2')
  return [...new Set([dashed, c])]
}

/** Códigos morfológicos del markup e-Sword: <num>G25 VAAI3S</num>. */
function verseMorphCodes(html: string): string[] {
  return [
    ...new Set(
      [...html.matchAll(/<num>\s*[GH]\d{1,5}\s+([A-Z0-9]{2,8}(?:\s+[A-Z0-9-]{1,10})*)\s*<\/num>/gi)]
        .flatMap((m) => m[1].split(/\s+/))
        .filter((code) => /^[A-Z]{2,}/i.test(code))
    )
  ].slice(0, 6)
}

/** Grupos de fuentes del dosier para la UI (respuesta paso a paso). */
export type MineGroup =
  | 'bible'
  | 'commentary'
  | 'homiletics'
  | 'original'
  | 'dictionaries'
  | 'context'
  | 'geo'
  | 'theology'

/** Reporta en vivo el progreso de la mina: grupo tocado y fuentes ya completadas. */
export type MineProgressReporter = (group: MineGroup, done: number, total: number) => void

/** Ensambla el dosier con presupuesto global. `at` fuerza la referencia (Gu�a del Pasaje). */
export async function buildDossier(
  hook: AgentHook,
  mode: AgentMode,
  query: string,
  at?: { book: string; chapter: number; verse?: number },
  onProgress?: MineProgressReporter
): Promise<Dossier> {
  let parsed = at ?? parseReference(query)
  const sections: DossierSection[] = []
  const citations: AgentCitation[] = []
  let budget = DOSSIER_BUDGET

  const addSection = (
    kind: DossierSection['kind'],
    title: string,
    entries: Array<string>,
    extra = 0
  ): void => {
    if (!entries.length) return
    const chars = entries.join('\n').length + extra
    if (budget - chars < 400) return
    budget -= chars
    sections.push({ kind, title, entries })
  }

  const cite = (kind: AgentCitation['kind'], module: string, entry: string): void => {
    citations.push({ module, entry, kind })
  }

  // ---- 0) Consulta de TEMA sin pasaje: localizar el pasaje ANCLA en las
  // concordancias tematicas reales (Nave / Donde Hallarlo). Con el ancla,
  // TODA la mina posterior (comentarios, Strong, morfologia) trabaja sobre
  // un texto concreto en vez de quedarse en 9 citas genericas.
  const bible = pickBibleModule(hook)
  let verseHtml = ''
  if (!parsed && bible) {
    const temasConsulta = themeWords(query).split(/\s+/).filter(Boolean).slice(0, 2)
    const modsTema = hook.modules
      .filter((m) => m.category === 'Dictionary' && /donde hallarlo|nave|tematico|thompson/i.test(m.name))
      .sort((a, b) => Number(/donde hallarlo/i.test(b.name)) - Number(/donde hallarlo/i.test(a.name)))
      .slice(0, 2)
    const refs: Array<{ book: string; chapter: number; verse: number }> = []
    let textoNave = ''
    busqueda: for (const mod of modsTema) {
      for (const tema of temasConsulta.flatMap(topicVariants)) {
        const entry = await safe(hook.lookup(mod.name, tema), null)
        if (!entry) continue
        textoNave = textoLimpio(entry)
        if (textoNave.length < 80) continue
        for (const m of textoNave.matchAll(/([1-3]?\s?[A-ZÁÉÍÓÚÑ][\wá-úü.]{1,20})\s+(\d{1,3})[.:](\d{1,3})/g)) {
          const libro = resolverLibro(m[1])
          if (!libro) continue
          const num = Number(m[2])
          if (num < 1 || num > 150) continue
          refs.push({ book: libro.code, chapter: num, verse: Number(m[3]) })
          if (refs.length >= 4) break busqueda
        }
        if (refs.length) break busqueda
      }
    }
    if (refs.length) {
      parsed = { book: refs[0].book, chapter: refs[0].chapter, verse: refs[0].verse }
      const lineasAncla: string[] = []
      for (const ref of refs.slice(0, 3)) {
        const verses = await safe(hook.chapter(bible.name, ref.book, ref.chapter), [] as { verse: number; text: string }[])
        const v = verses.find((x) => x.verse === ref.verse)
        if (!v) continue
        const label = bookName(CANONICAL_BOOKS.find((b) => b.code === ref.book) ?? CANONICAL_BOOKS[0], hook.locale)
        lineasAncla.push(`**${label} ${ref.chapter}:${ref.verse}** ${trimEntry(versePlano(v.text), 300)}`)
        if (!verseHtml) verseHtml = v.text
      }
      if (lineasAncla.length) {
        addSection('texto', textoNave.slice(0, 60), lineasAncla, 40)
        cite('texto', bible.name, `${temasConsulta.join(' ')} → ${parsed.book} ${parsed.chapter}:${parsed.verse ?? ''}`)
      }
    }
  }

  // ---- 1) Texto base
  if (parsed && bible) {
    const showFullChapter = mode !== 'verse'
    const verses = await safe(
      hook.chapter(bible.name, parsed.book, parsed.chapter),
      [] as { verse: number; text: string; heading?: string }[]
    )
    if (verses.length) {
      const scoped = parsed.verse
        ? verses.filter((v) => v.verse === parsed.verse)
        : verses.slice(0, showFullChapter ? verses.length : Math.min(3, verses.length))
      const label = bookName(
        CANONICAL_BOOKS.find((b) => b.code === parsed.book) ?? CANONICAL_BOOKS[0],
        hook.locale
      )
      const lines: string[] = []
      for (const verse of scoped) {
        lines.push(`${verse.verse} ${trimEntry(versePlano(verse.text), 400)}`)
        if (!verseHtml) verseHtml = verse.text
      }
      addSection('texto', `${label} ${parsed.chapter}`, lines, label.length + 20)
      cite('texto', bible.name, `${label} ${parsed.chapter}`)
    }
  }

  // ---- 2-7) Agentes de mina EN PARALELO: cada uno produce {entries, cites}
  //           y el presupuesto se consume en orden canonico al ensamblar.
  // Claves Strong extraidas del verso (data-strong="G26" o <num>G25 VAAI3S</num>).
  const strongKeys = verseHtml
    ? [
        ...[...verseHtml.matchAll(/data-strong="([GH]\d{1,6})"/gi)].map((m) => m[1]),
        ...[...verseHtml.matchAll(/<num>\s*([GH]\d{1,6})\s/gi)].map((m) => m[1])
      ]
        .map((k) => k.toUpperCase())
        .slice(0, 8)
    : []

  interface Job {
    kind: AgentCitation['kind']
    title: string
    entries: string[]
    cites: AgentCitation[]
  }

  const commentJob = async (): Promise<Job> => {
    const job: Job = { kind: 'comentario', title: 'Comentario (por cobertura)', entries: [], cites: [] }
    if (!parsed) return job
    const coverage = await safe(hook.coverage(parsed.book, parsed.chapter), [] as ModuleCoverage[])
    const commentaryByCoverage = coverage
      .filter((c) =>
        hook.modules.some(
          (m) => m.name === c.module && m.category === 'Commentary' && !moduloEn(m)
        )
      )
      .sort((a, b) => {
        const rango = Number(COMMENT_RANK.test(b.module)) - Number(COMMENT_RANK.test(a.module))
        if (rango !== 0) return rango
        return b.hits - a.hits
      })
      .slice(0, 6)
    for (const item of commentaryByCoverage) {
      const comment = await safe(
        hook.verse(item.module, parsed.book, parsed.chapter, parsed.verse ?? 1),
        null
      )
      if (!comment?.text) continue
      job.entries.push(
        `[${shortName(item.module)} · ${refEntry(parsed.book, parsed.chapter, parsed.verse ?? 1)}] ${trimEntry(comment.text, 520)}`
      )
      job.cites.push({ kind: 'comentario', module: item.module, entry: refEntry(parsed.book, parsed.chapter, parsed.verse ?? 1) })
    }
    return job
  }

  const outlineJob = async (): Promise<Job> => {
    const job: Job = { kind: 'bosquejo', title: 'Bosquejo y sermones', entries: [], cites: [] }
    if (!parsed) return job
    // Comentarios con bosquejos + libros de bosquejos (.refi GenBook, p. ej.
    // "1000 bosquejos de sermones"): se usan como banco de angulos distintos.
    const outlineMods = hook.modules
      .filter((m) => SPECIAL_RE.bosquejo?.test(m.name) && (m.category === 'Commentary' || m.category === 'GenBook'))
      .slice(0, 8)
    if (!outlineMods.length) return job

    const esName = bookName(CANONICAL_BOOKS.find((b) => b.code === parsed.book) ?? CANONICAL_BOOKS[0], 'es')
    const refTema = parsed.verse ? `${parsed.chapter}:${parsed.verse}` : ''
    const palabrasTema = themeWords(query).split(/\s+/).filter(Boolean)
    const temas = [...new Set([esName, refTema, ...palabrasTema].filter(Boolean))].slice(0, 3)
    const refNorm = normalizaClave(refTema)
    const libroNorm = normalizaClave(esName)
    const palabrasNorm = palabrasTema.map(normalizaClave).filter((t) => t.length >= 3)
    // Alias del libro para reconocer "Mateo", "Mt.", "Mt", "1 Co", etc.
    const aliasLibro = new Set<string>([libroNorm])
    if (libroNorm.length >= 2) aliasLibro.add(libroNorm.slice(0, 2))
    const consonantes = libroNorm.replace(/[aeiou\s]/g, '')
    if (consonantes.length >= 2) aliasLibro.add(consonantes.slice(0, 3))
    const numeroLibro = libroNorm.match(/^(\d)\s*(.+)$/)
    if (numeroLibro) {
      const iniciales = numeroLibro[2].slice(0, 2)
      aliasLibro.add(`${numeroLibro[1]} ${iniciales}`)
      aliasLibro.add(`${numeroLibro[1]}${iniciales}`)
    }
    // Consulta tematica (sin referencia directa): manda el indice por tema del
    // libro de 1000 bosquejos. Consulta con pasaje: manda la referencia/libro.
    const consultaTematica = !parseReference(query)
    const skip = /^(contenido|portada|indice|datos|presentacion|introduccion|prologo|creditos)/i
    const modMap = new Map(outlineMods.map((m) => [m.name, m]))
    const candidates: Array<{ text: string; module: string; key: string; score: number }> = []

    // Prioridad: referencia exacta > libro > seccion tematica > palabras.
    const puntuarBosquejo = (titleRaw: string, sectionRaw: string, textRaw: string, refRaw = ''): number => {
      const title = normalizaClave(titleRaw)
      const section = normalizaClave(sectionRaw)
      const text = normalizaClave(textRaw)
      const refTexto = normalizaClave(refRaw)
      const limpio = (s: string): string => s.replace(/[.,;]/g, ' ').replace(/\s+/g, ' ')
      const refHit =
        !!refNorm &&
        [limpio(refTexto), limpio(title), limpio(text)].some((s) =>
          [...aliasLibro].some((alias) => alias.length >= 2 && s.includes(`${alias} ${refNorm}`))
        )
      let score = 0
      if (refHit) score += 220
      else if (refNorm && (refTexto.includes(refNorm) || text.includes(refNorm))) score += 40
      if (libroNorm && (title.includes(libroNorm) || refTexto.includes(libroNorm))) score += 80
      if (libroNorm && text.includes(libroNorm)) score += 20
      for (const tema of palabrasNorm) {
        if (section.includes(tema)) score += consultaTematica ? 200 : 100
        if (title.includes(tema)) score += 40
        if (text.includes(tema) || refTexto.includes(tema)) score += 10
      }
      return score
    }

    for (const mod of outlineMods) {
      if (mod.category === 'Commentary') {
        const outline = await safe(
          hook.verse(mod.name, parsed.book, parsed.chapter, parsed.verse ?? 1),
          null
        )
        if (outline?.text) {
          candidates.push({
            text: trimEntry(outline.text, 900),
            module: mod.name,
            key: refEntry(parsed.book, parsed.chapter, parsed.verse ?? 1),
            score: 120
          })
        }
        continue
      }

      const esMilBosquejos = /1000 bosquejos/i.test(mod.name)
      const bonus = consultaTematica && esMilBosquejos ? 30 : 0

      // 1) INDICE ASISTENTE del libro: una sola lectura del indice por tema y
      // titulos para elegir; no hace falta buscar las 1000 entradas.
      const indiceRaw = await safe(hook.lookup(mod.name, 'INDICE ASISTENTE'), null)
      const indice = indiceRaw ? parseIndiceAsistente(indiceRaw) : []
      if (indice.length) {
        const ranked = indice
          .map((entry) => ({
            ...entry,
            score: puntuarBosquejo(entry.t, entry.s, '', entry.r) + (entry.s ? bonus : 0)
          }))
          .sort((a, b) => b.score - a.score)
          .slice(0, 12)
        for (const item of ranked) {
          const full = await safe(hook.lookup(mod.name, item.c), null)
          if (!full) continue
          candidates.push({ text: full, module: mod.name, key: item.c, score: item.score })
        }
        continue
      }

      // 2) Fallback para libros sin indice: buscar por contenido.
      const vistos = new Map<string, { title: string; section: string; text: string }>()
      for (const tema of temas) {
        const found = await safe(hook.search(tema, [mod.name], 250), [])
        for (const hit of found.filter((r) => !skip.test(r.book))) {
          if (vistos.has(hit.book)) continue
          const [title, section = ''] = hit.book.split(/\s+[—–-]\s+/, 2)
          vistos.set(hit.book, { title, section, text: hit.text ?? '' })
        }
      }
      const ranked = [...vistos.entries()]
        .map(([key, value]) => ({
          key,
          ...value,
          score: puntuarBosquejo(value.title, value.section, value.text) + (value.section ? bonus : 0)
        }))
        .sort((a, b) => b.score - a.score)
        .slice(0, 12)
      for (const item of ranked) {
        const full = await safe(hook.lookup(mod.name, item.key), null)
        const text = (full ?? item.text ?? '').trim()
        if (!text) continue
        candidates.push({ text, module: mod.name, key: item.key, score: item.score })
      }
    }
    if (!candidates.length) return job

    const conEntrada = candidates.map((candidate) => {
      const mod = modMap.get(candidate.module)
      const label = mod ? shortName(moduleLabel(mod)) : candidate.module
      return {
        entry: `[${label} · ${candidate.key}] ${trimEntry(candidate.text, 900)}`,
        module: candidate.module,
        key: candidate.key,
        score: candidate.score
      }
    })

    // Preferir bosquejos con puntos numerados (estructura real de predicacion);
    // si no hay, se usan todos.
    const conPuntos = conEntrada.filter((c) =>
      /(^|\n)\s*(?:\d+[).]|[IVX]+\.)\s+.{8,90}/.test(c.entry)
    )
    const pool = (conPuntos.length >= 3 ? conPuntos : conEntrada).sort((a, b) => b.score - a.score)
    const top = pool.slice(0, Math.min(10, pool.length))

    // Rotacion por sesion SOLO entre los mas relevantes (a menos de 40 puntos
    // del mejor): el bosquejo base cambia sin perder el tema ni el contexto.
    const mejor = top[0]?.score ?? 0
    const candidatosBase = top.filter((candidate) => candidate.score >= Math.max(1, mejor - 40))
    const base = candidatosBase[Math.floor(Math.random() * Math.min(3, candidatosBase.length))]
    const elegidos = [base, ...top.filter((candidate) => candidate !== base)].slice(0, 4)
    for (const candidate of elegidos) {
      job.entries.push(candidate.entry)
      job.cites.push({ kind: 'bosquejo', module: candidate.module, entry: candidate.key })
    }
    return job
  }

  const strongsJob = async (): Promise<Job> => {
    const job: Job = { kind: 'strongs', title: 'Palabras originales', entries: [], cites: [] }
    // Preferencia: Diccionario Strong EN ESPANOL de la biblioteca — la
    // definicion del SWORD viene en ingles y rompe la voz del documento.
    const modEs = hook.modules.find(
      (m) =>
        (m.category === 'Dictionary' || m.category === 'Lexicon') &&
        /strong/i.test(m.name) &&
        /espa|espanol/i.test(m.name)
    )
    for (const key of [...new Set(strongKeys)]) {
      if (modEs) {
        const es = await safe(hook.lookup(modEs.name, key), null)
        if (es) {
          job.entries.push(`**${key}** ${trimEntry(es, 420)}`)
          job.cites.push({ kind: 'strongs', module: key, entry: key })
          continue
        }
      }
      const entry = await safe(hook.strongs(key), null)
      if (!entry) continue
      job.entries.push(`**${entry.key}** (${entry.language}) ${trimEntry(entry.definition, 420)}`)
      job.cites.push({ kind: 'strongs', module: entry.key, entry: key })
    }
    return job
  }

  // ---- 3b) Idiomas originales: lexico griego (Tuggy) keyeado por la palabra
  //          ESPANOLA del verso → palabras griegas reales que la traducen.
  const idiomasJob = async (): Promise<Job> => {
    const job: Job = { kind: 'idiomas', title: 'Palabras griegas del NT (Tuggy)', entries: [], cites: [] }
    const topics = (themeForCtx ? [themeForCtx] : []).concat(verseThemes).slice(0, 3)
    if (!topics.length) return job
    const mods = hook.modules.filter((m) => SPECIAL_RE.idiomas?.test(m.name)).slice(0, 1)
    for (const mod of mods) {
      for (const topic of topics.flatMap(topicVariants)) {
        const entry = await safe(hook.lookup(mod.name, topic), null)
        if (!entry) continue
        job.entries.push(
          `**${topic}** → ${trimEntry(entry, 520)}`
        )
        job.cites.push({ kind: 'idiomas', module: mod.name, entry: topic })
        break
      }
    }
    return job
  }

  // ---- 3c) Morfologia gramatical: codigos del verso explicados por Robinson.
  const morfologiaJob = async (): Promise<Job> => {
    const job: Job = { kind: 'morfologia', title: 'Morfologia (Robinson)', entries: [], cites: [] }
    const mods = hook.modules
      .filter((m) => SPECIAL_RE.morfologia?.test(m.name))
      .slice(0, 2)
    if (!mods.length) return job
    for (const compact of verseMorphCodes(verseHtml)) {
      for (const candidate of morphCandidates(compact)) {
        let entry: string | null = null
        for (const mod of mods) {
          entry = await safe(hook.lookup(mod.name, candidate), null)
          if (!entry) continue
          // la definicion Robinson ya trae Tiempo/Voz/Modo/Persona/Numero
          job.entries.push(
            `**${compact}** (${candidate}) ${trimEntry(entry.replace(/<[^>]+>/g, ' ').replace(/Funci[oó]n gramatical:?/i, ''), 320)}`
          )
          job.cites.push({ kind: 'morfologia', module: mod.name, entry: candidate })
          break
        }
        if (entry) break
      }
    }
    return job
  }

  // ---- 4) Temas (Nave y tematicos reales)
  const rawTheme = themeWords(query) || (parsed ? '' : query)
  const verseThemes = verseHtml ? verseThemeWords(verseHtml) : []
  const esBookName = parsed
    ? bookName(CANONICAL_BOOKS.find((b) => b.code === parsed.book) ?? CANONICAL_BOOKS[0], 'es').toLowerCase()
    : ''
  const themeForCtx =
    parsed && rawTheme && normalizaClave(esBookName).includes(normalizaClave(rawTheme))
      ? ''
      : rawTheme

  const themeJob = async (): Promise<Job> => {
    const job: Job = { kind: 'tema', title: `Temas (${rawTheme || '—'})`, entries: [], cites: [] }
    if (!rawTheme) return job
    const topicMods = hook.modules
      .filter((m) => SPECIAL_RE.tema?.test(m.name))
      .slice(0, 2)
    for (const mod of topicMods) {
      const entry = await safe(hook.lookup(mod.name, rawTheme), null)
      if (!entry) continue
      job.entries.push(`[${shortName(moduleLabel(mod))} · ${rawTheme}] ${trimEntry(entry, 520)}`)
      job.cites.push({ kind: 'tema', module: mod.name, entry: rawTheme })
    }
    return job
  }

  const geoJob = async (): Promise<Job> => {
    const job: Job = { kind: 'historico', title: 'Contexto historico y geografico', entries: [], cites: [] }
    if (!parsed) return job
    const esName = bookName(
      CANONICAL_BOOKS.find((b) => b.code === parsed.book) ?? CANONICAL_BOOKS[0],
      'es'
    )
    const geoMods = hook.modules
      .filter((m) => SPECIAL_RE.historico?.test(m.name))
      .slice(0, 2)
    for (const mod of geoMods) {
      const entry = await safe(hook.lookup(mod.name, esName), null)
      if (!entry) continue
      job.entries.push(`[${shortName(moduleLabel(mod))} · ${esName}] ${trimEntry(entry, 560)}`)
      job.cites.push({ kind: 'historico', module: mod.name, entry: esName })
    }
    return job
  }

  const contextJobs: Array<Promise<Job>> = (
    [
      { kind: 'teologico', title: 'Contexto teologico y sistematico' } as const,
      { kind: 'cultural', title: 'Contexto social y cultural' } as const,
      { kind: 'cristologico', title: 'Contexto cristologico' } as const,
      { kind: 'filosofico', title: 'Contexto filosofico' } as const,
      { kind: 'aplicacion', title: 'Puentes pastorales y aplicacion' } as const
    ] as Array<{ kind: AgentCitation['kind']; title: string }>
  ).map((agent) =>
    (async (): Promise<Job> => {
      const job: Job = { kind: agent.kind, title: agent.title, entries: [], cites: [] }
      if (!themeForCtx && !verseThemes.length) return job
      const order = SPECIAL_ORDER[agent.kind]
      const mods = hook.modules
        .filter(
          (m) =>
            SPECIAL_RE[agent.kind]?.test(m.name) &&
            (m.category === 'Dictionary' || m.category === 'Lexicon' || m.category === 'GenBook')
        )
        .sort(order ? (a, b) => order(a.name) - order(b.name) : undefined)
        .slice(0, 2)
      const topics = [
        ...topicVariants(themeForCtx),
        ...verseThemes.flatMap((w) => topicVariants(w.toUpperCase()))
      ].slice(0, 6)
      for (const mod of mods) {
        let entry: string | null = null
        let usedTopic = ''
        for (const topic of topics) {
          entry = await safe(hook.lookup(mod.name, topic), null)
          if (entry) {
            usedTopic = topic
            break
          }
        }
        if (!entry) continue
        job.entries.push(`[${shortName(moduleLabel(mod))} · ${usedTopic}] ${trimEntry(entry, 520)}`)
        job.cites.push({ kind: agent.kind, module: mod.name, entry: usedTopic })
        break
      }
      return job
    })()
  )

  // Walton-Keener (Contexto Cultural) es un COMENTARIO: se mina verso por verso
  // y alimenta el Contexto social/cultural con su entrada real del pasaje.
  const waltonJob = async (): Promise<Job> => {
    const job: Job = { kind: 'cultural', title: 'Contexto social y cultural (verso)', entries: [], cites: [] }
    if (!parsed) return job
    const walton = hook.modules.find(
      (m) => m.category === 'Commentary' && /walton|keener|contexto cultural/i.test(m.name)
    )
    if (!walton) return job
    const entry = await safe(
      hook.verse(walton.name, parsed.book, parsed.chapter, parsed.verse ?? 1),
      null
    )
    if (entry?.text) {
      job.entries.push(`[${shortName(walton.name)}] ${trimEntry(entry.text, 560)}`)
      job.cites.push({ kind: 'cultural', module: walton.name, entry: refEntry(parsed.book, parsed.chapter, parsed.verse ?? 1) })
    }
    return job
  }

  // Exegesis critica por verso: Metzger, aparato critico, interlineal Cevallos,
  // codigo textual... lo que tenga cobertura en este versiculo.
  const criticoJob = async (): Promise<Job> => {
    const job: Job = { kind: 'critico', title: 'Exegesis critica e interlineal', entries: [], cites: [] }
    if (!parsed) return job
    const critMods = hook.modules
      .filter((m) => m.category === 'Commentary' && SPECIAL_RE.critico?.test(m.name))
      .slice(0, 2)
    for (const mod of critMods) {
      const entry = await safe(
        hook.verse(mod.name, parsed.book, parsed.chapter, parsed.verse ?? 1),
        null
      )
      if (!entry?.text) continue
      job.entries.push(`[${shortName(mod.name)}] ${trimEntry(entry.text, 560)}`)
      job.cites.push({ kind: 'critico', module: mod.name, entry: refEntry(parsed.book, parsed.chapter, parsed.verse ?? 1) })
    }
    return job
  }

  // Teologias Sistematicas GENBOOK (Hodge, Grudem, MacArthur, Chafer...):
  // buscan el tema/letras del verso dentro del cuerpo del libro .refi.
  // Historia (Josefo/Gonzalez/Fox) se ancla mejor por el NOMBRE del libro biblico.
  const bookJobs = (
    kind: AgentCitation['kind'],
    modRe: RegExp,
    title: string,
    prefersBookName = false
  ): Promise<Job> =>
    (async (): Promise<Job> => {
      const job: Job = { kind, title, entries: [], cites: [] }
      const esName = parsed
        ? bookName(CANONICAL_BOOKS.find((b) => b.code === parsed.book) ?? CANONICAL_BOOKS[0], 'es')
        : ''
      const topicsForBook = (
        prefersBookName && esName ? [esName] : []
      )
        .concat((themeForCtx ? [themeForCtx] : []).concat(verseThemes))
        .slice(0, 2)
      if (!topicsForBook.length) return job
      const bookMods = hook.modules
        .filter((m) => m.category === 'GenBook' && modRe.test(m.name))
        .slice(0, 2)
      const skip = /^(contenido|portada|indice|datos)/i
      for (const mod of bookMods) {
        let done = false
        for (const topicWord of topicsForBook) {
          if (done) break
          const found = await safe(hook.search(topicWord, [mod.name], 4), [])
          const hit = found.find((r) => !skip.test(r.book))
          if (!hit) continue
          job.entries.push(`[${shortName(moduleLabel(mod))} · ${hit.book}] ${trimEntry(hit.text, 520)}`)
          job.cites.push({ kind, module: mod.name, entry: hit.book })
          done = true
        }
      }
      return job
    })()

  const sistematicaJob = (): Promise<Job> =>
    bookJobs('sistematica', SPECIAL_RE.sistematica ?? /teologia sistematica|dogmatica/i, 'Teologia sistematica')

  const historiaJob = (): Promise<Job> =>
    bookJobs(
      'historia',
      SPECIAL_RE.historia ?? /josefo|martires/i,
      'Historia y contexto cristiano',
      true
    )

  const illusJob = async (): Promise<Job> => {
    const job: Job = { kind: 'ilustracion', title: 'Ilustraciones', entries: [], cites: [] }
    const illusTopics = (rawTheme ? [rawTheme] : []).concat(verseThemes).slice(0, 3)
    if (!illusTopics.length) return job
    const illusMods = hook.modules
      .filter(
        (m) =>
          SPECIAL_RE.ilustracion?.test(m.name) &&
          (m.category === 'Dictionary' || m.category === 'Lexicon' || m.category === 'GenBook')
      )
      .slice(0, 2)
    for (const mod of illusMods) {
      let done = false
      for (const topicWord of illusTopics) {
        if (done) break
        const found = await safe(hook.search(topicWord, [mod.name], 3), [])
        const topic = found[0]?.book
        if (!topic) continue
        const entry = await safe(hook.lookup(mod.name, topic), null)
        if (!entry) continue
        job.entries.push(`[${shortName(moduleLabel(mod))} · ${topic}] ${trimEntry(entry, 480)}`)
        job.cites.push({ kind: 'ilustracion', module: mod.name, entry: topic })
        done = true
      }
    }
    return job
  }

  // Teologia sistemática GENERA #1 — Consenso doctrinal: fragmentos por autor.

  // Consenso doctrinal (Hodge/Grudem/MacArthur/Chafer/Bavinck): localiza el
  // locus (capitulo) cuyo TITULO trata el tema —o cuyo cuerpo lo desarrolla
  // con >=2 menciones—, lee el texto COMPLETO con lookup (nunca el snippet de
  // busqueda, que empieza a mitad de palabra) y ancla un recorte por frase
  // completa por autor; hasta 4 autores distintos.
  const consensoJob = async (): Promise<Job> => {
    const job: Job = { kind: 'consenso', title: 'Consenso doctrinal', entries: [], cites: [] }
    const base = (themeForCtx ? [themeForCtx] : []).concat(verseThemes)
    const puenteDe = (v: string): string[] => {
      const out: string[] = []
      for (const w of normalizaClave(v).split(/[^a-z0-9]+/)) {
        const p = PUENTE_LOCI[w]
        if (p) out.push(p)
      }
      return out
    }
    const topicsFor = [
      ...new Set([...base.flatMap(puenteDe), ...base])
    ].slice(0, 8)
    if (!topicsFor.length) return job
    const mods = hook.modules
      .filter((m) => (m.category === 'GenBook') && SPECIAL_RE.consenso?.test(m.name))
      .slice(0, 6)
    const seenAuthor = new Set<string>()
    const esFrontMateria = (book: string): boolean => {
      const n = normalizaClave(book)
      return (
        /^(contenido|portada|datos)/i.test(n) ||
        /(prologo|prefacio|introduccion|apendice|glosario|abreviatura|cronologia|indice de temas)/i.test(n)
      )
    }
    for (const mod of mods) {
      if (seenAuthor.size >= 4) break
      const author = shortName(moduleLabel(mod))
      if (seenAuthor.has(author)) continue
      // niveles: 3 = titulo del locus al tema (texto completo), 2 = capitulo
      // corto con desarrollo denso de la clave, 1 = fragmento del snippet
      // anclado a la frase de la clave (fallback para tomos gigantes).
      let mejor: { titulo: string; cuerpo: string; nivel: number; entry: string } | null = null
      let consultas = 0
      busqueda: for (const topicWord of topicsFor) {
        if (mejor && mejor.nivel >= 3) break
        if (consultas >= 10) break
        const claves = normalizaClave(topicWord)
          .split(/[^a-z0-9]+/)
          .filter((w) => w.length > 3 && !CLAVES_GENERICAS.has(w))
        if (!claves.length) continue
        const found = (await safe(hook.search(topicWord, [mod.name], 12), [])).filter(
          (r) => !esFrontMateria(r.book)
        )
        const tituloTrata = (book: string): boolean => {
          const set = new Set(
            normalizaClave(tituloLocus(book))
              .split(/[^a-z0-9]+/)
              .filter((w) => w.length > 3)
          )
          return claves.some((w) => set.has(w))
        }
        const ranked = [...found]
          .sort((a, b) => Number(tituloTrata(b.book)) - Number(tituloTrata(a.book)))
          .slice(0, 4)
        for (const hit of ranked) {
          if (mejor && mejor.nivel >= 3) break busqueda
          if (consultas >= 10) break busqueda
          consultas += 1
          const titulo = tituloLocus(hit.book)
          const enTitulo = tituloTrata(hit.book)
          const crudo = await safe(hook.lookup(mod.name, hit.book), null)
          if (!crudo) continue
          const plain = textoLimpio(crudo)
          if (plain.length < 160) continue
          const menciones = puntuaLocus(titulo, plain, claves)
          const soloUniversales = claves.every((w) => CLAVES_UNIVERSALES.has(w))
          const cuerpoOk = !soloUniversales && menciones >= 6
          if (enTitulo) {
            mejor = {
              titulo,
              cuerpo: cuerpoDesdeTitulo(plain, titulo),
              nivel: 3,
              entry: hit.book
            }
            break busqueda
          }
          if (cuerpoOk && plain.length <= 12000 && (!mejor || mejor.nivel < 2)) {
            mejor = {
              titulo,
              cuerpo: cuerpoDesdeTitulo(plain, titulo),
              nivel: 2,
              entry: hit.book
            }
            continue
          }
          if (!mejor || mejor.nivel < 1) {
            const fragmento = cuerpoDesdeTitulo(recorteFrase(hit.text, claves), titulo)
            if (fragmento.length >= 100) {
              mejor = { titulo, cuerpo: fragmento, nivel: 1, entry: hit.book }
            }
          }
        }
      }
      if (!mejor) continue
      seenAuthor.add(author)
      // los [[...]] son marcadores de nota de e-Sword: jamas deben llegar al render
      const cuerpo = trimEntry(mejor.cuerpo, 340)
        .replace(/\[\[[^\]]*\]\]/g, ' ')
        .replace(/\[\[[^\]]*$/, ' ')
        .replace(/\]\]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
      job.entries.push(`[${author} · ${mejor.titulo}] ${cuerpo}`)
      job.cites.push({ kind: 'consenso', module: mod.name, entry: mejor.entry })
    }
    return job
  }

  // Sintaxis exegetica (Hanna/Hale): por claves STRong y topics del verso.
  const sintaxisJob = async (): Promise<Job> => {
    const job: Job = { kind: 'sintaxis', title: 'Sintaxis y grammatica del NT', entries: [], cites: [] }
    const mods = hook.modules
      .filter((m) => m.category === 'GenBook' && SPECIAL_RE.sintaxis?.test(m.name))
      .slice(0, 2)
    if (!mods.length || !verseThemes.length) return job
    for (const mod of mods) {
      let done = false
      const queries = (themeForCtx ? [themeForCtx] : []).concat(verseThemes).slice(0, 2)
      for (const query of queries) {
        if (done) break
        const found = await safe(hook.search(query, [mod.name], 2), [])
        const hit = found.find((r) => !/^(contenido|portada|indice)/i.test(r.book))
        if (!hit) continue
        const plain = stripTags(hit.text)
        if (plain.length < 60) continue
        job.entries.push(`[${shortName(moduleLabel(mod))} · ${hit.book}] ${trimEntry(hit.text, 300)}`)
        job.cites.push({ kind: 'sintaxis', module: mod.name, entry: hit.book })
        done = true
      }
    }
    return job
  }

  // Nombres hebreos: Hitchcock/21 Nombres por topicos del verso (keys H*).
  const nombresJob = async (): Promise<Job> => {
    const job: Job = { kind: 'nombres', title: 'Nombres hebreos', entries: [], cites: [] }
    const topicsFor = (themeForCtx ? [themeForCtx] : []).concat(verseThemes).slice(0, 2)
    if (!topicsFor.length) return job
    const mods = hook.modules
      .filter((m) => m.category === 'Dictionary' && SPECIAL_RE.nombres?.test(m.name))
      .slice(0, 2)
    for (const mod of mods) {
      let done = false
      for (const topic of topicsFor.flatMap(topicVariants)) {
        if (done) break
        const entry = await safe(hook.lookup(mod.name, topic), null)
        if (!entry) continue
        const plain = stripTags(entry)
        if (plain.length < 80) continue
        job.entries.push(`[${shortName(moduleLabel(mod))} · ${topic}] ${trimEntry(entry, 400)}`)
        job.cites.push({ kind: 'nombres', module: mod.name, entry: topic })
        done = true
      }
    }
    return job
  }

  // Citas y frases sabias reales (Enciclopedia de Citas Morales de Vila,
  // Frases y Principio de Ruiz): citatorio por tema, con atribucion.
  const citaJob = async (): Promise<Job> => {
    const job: Job = { kind: 'cita', title: 'Citas y frases sabias', entries: [], cites: [] }
    if (!parsed) return job
    const esName = bookName(
      CANONICAL_BOOKS.find((b) => b.code === parsed.book) ?? CANONICAL_BOOKS[0],
      'es'
    )
    const topicsFor = ([esName] as string[]).concat(themeForCtx ? [themeForCtx] : []).concat(verseThemes).slice(0, 3)
    const mods = hook.modules
      .filter((m) => m.category === 'Dictionary' && SPECIAL_RE.cita?.test(m.name))
      .sort((a, b) => Number(/citas morales/i.test(b.name)) - Number(/citas morales/i.test(a.name)))
      .slice(0, 2)
    for (const mod of mods) {
      let done = false
      for (const topic of topicsFor.flatMap(topicVariants)) {
        if (done) break
        const entry = await safe(hook.lookup(mod.name, topic), null)
        if (!entry) continue
        const plain = stripTags(entry)
        if (plain.length < 80) continue
        job.entries.push(`[${shortName(moduleLabel(mod))} · ${topic}] ${trimEntry(entry, 520)}`)
        job.cites.push({ kind: 'cita', module: mod.name, entry: topic })
        done = true
      }
    }
    return job
  }

  // Parabolas y figuras del lenguaje: como predico Jesus (analogia).
  const figuraJob = async (): Promise<Job> => {
    const job: Job = { kind: 'figura', title: 'Parabolas y figuras del lenguaje', entries: [], cites: [] }
    const topicsFor = (themeForCtx ? [themeForCtx] : []).concat(verseThemes).slice(0, 3)
    if (!topicsFor.length) return job
    const mods = hook.modules
      .filter((m) => m.category === 'Dictionary' && SPECIAL_RE.figura?.test(m.name))
      .sort((a, b) => Number(/lenguaje popular/i.test(b.name)) - Number(/lenguaje popular/i.test(a.name)))
      .slice(0, 2)
    for (const mod of mods) {
      let done = false
      for (const topic of [...topicsFor.flatMap(topicVariants), 'PARABOLA'].slice(0, 5)) {
        if (done) break
        const entry = await safe(hook.lookup(mod.name, topic), null)
        if (!entry) continue
        const plain = stripTags(entry)
        if (plain.length < 80) continue
        job.entries.push(`[${shortName(moduleLabel(mod))} · ${topic}] ${trimEntry(entry, 480)}`)
        job.cites.push({ kind: 'figura', module: mod.name, entry: topic })
        done = true
      }
    }
    return job
  }

  // Geografia e historia de los Lugares nombrados EN el verso (Galilea, etc).
  const geoVerseJob = async (): Promise<Job> => {
    const job: Job = { kind: 'geografia', title: 'Geografia e historia del verso', entries: [], cites: [] }
    const topicsFor = (themeForCtx ? [themeForCtx] : []).concat(verseThemes).slice(0, 3)
    if (!topicsFor.length) return job
    const mods = hook.modules
      .filter((m) => m.category === 'Dictionary' && SPECIAL_RE.geografia?.test(m.name))
      .slice(0, 3)
    for (const mod of mods) {
      let done = false
      for (const topic of topicsFor.flatMap(topicVariants)) {
        if (done) break
        const entry = await safe(hook.lookup(mod.name, topic), null)
        if (!entry) continue
        const plain = stripTags(entry)
        if (plain.length < 80) continue
        job.entries.push(`[${shortName(moduleLabel(mod))} · ${topic}] ${trimEntry(entry, 500)}`)
        job.cites.push({ kind: 'geografia', module: mod.name, entry: topic })
        done = true
      }
    }
    return job
  }

  // Casos biblicos REALES para ilustrar a partir de Nave / Donde Hallarlo /
  // Thompson / concordancias tematicas: solo entradas con contenido real.
  const casoJob = async (): Promise<Job> => {
    const job: Job = { kind: 'caso', title: 'Casos biblicos reales', entries: [], cites: [] }
    if (!parsed) return job
    const esName = bookName(
      CANONICAL_BOOKS.find((b) => b.code === parsed.book) ?? CANONICAL_BOOKS[0],
      'es'
    )
    // El tema pedido por el usuario tiene PRIORIDAD: cambiando el tema cambia
    // el caso real (antes el nombre del libro/verso ganaba y pasajes que
    // mencionan Sodoma lo repetian para siempre).
    const topicsFor = (themeForCtx ? [themeForCtx] : [])
      .concat(parsed ? [esName] : [])
      .concat(verseThemes)
      .slice(0, 3)
    const mods = hook.modules
      .filter((m) => m.category === 'Dictionary' && /donde hallarlo|nave|tematico|thompson/i.test(m.name))
      .sort((a, b) => Number(/donde hallarlo/i.test(b.name)) - Number(/donde hallarlo/i.test(a.name)))
      .slice(0, 2)
    for (const mod of mods) {
      let done = false
      for (const topic of topicsFor.flatMap(topicVariants)) {
        if (done) break
        const entry = await safe(hook.lookup(mod.name, topic), null)
        if (!entry) continue
        const plain = stripTags(entry)
        if (plain.length < 120) continue
        job.entries.push(`[${shortName(moduleLabel(mod))} · ${topic}] ${trimEntry(entry, 520)}`)
        job.cites.push({ kind: 'caso', module: mod.name, entry: topic })
        done = true
      }
    }
    return job
  }

  // ---- 4b) Paralelos y analogias (Lambert): temas ↔ referencias cruzadas.
  // Red completa: hasta 3 módulos de referencias × 2 entradas por módulo,
  // sin corte al primer acierto (el mapa de cruzadas debe quedar poblado).
  const refsJob = async (): Promise<Job> => {
    const job: Job = { kind: 'referencia', title: 'Paralelos y referencias cruzadas (Lambert)', entries: [], cites: [] }
    const topicsForRefs = (themeForCtx ? [themeForCtx] : []).concat(verseThemes).slice(0, 4)
    if (!topicsForRefs.length) return job
    const refMods = hook.modules.filter((m) => SPECIAL_RE.referencia?.test(m.name)).slice(0, 3)
    for (const mod of refMods) {
      let found = 0
      for (const topic of topicsForRefs.flatMap(topicVariants)) {
        const entry = await safe(hook.lookup(mod.name, topic), null)
        if (!entry) continue
        job.entries.push(`[${shortName(moduleLabel(mod))} · ${topic}] ${trimEntry(entry, 480)}`)
        job.cites.push({ kind: 'referencia', module: mod.name, entry: topic })
        found += 1
        if (found >= 2) break
      }
    }
    return job
  }

  // ---- 4c) Pastores contemporaneos: articulos de Coalicion por el Evangelio
  //         (.JSONArray local minado por codigo; cita requiere tema coincidente).
  const coalicionJob = async (): Promise<Job> => {
    const job: Job = { kind: 'coalicion', title: 'Pastores de hoy (Coalición por el Evangelio)', entries: [], cites: [] }
    if (!hook.coalicion) return job
    const libro = parsed
      ? bookName(CANONICAL_BOOKS.find((b) => b.code === parsed.book) ?? CANONICAL_BOOKS[0], hook.locale)
      : ''
    const consulta = [libro, query].filter(Boolean).join(' ').trim()
    if (!consulta) return job
    const items = await safe(hook.coalicion(consulta, SECTION_MAX_ENTRIES), [] as CoalicionItem[])
    for (const item of items.slice(0, SECTION_MAX_ENTRIES)) {
      if (!item.titulo || !item.extracto) continue
      const entrada = item.titulo.length > 62 ? `${item.titulo.slice(0, 60)}…` : item.titulo
      const quien = (item.autores ?? []).filter(Boolean).slice(0, 2).join(', ')
      job.entries.push(
        `[Coalición · ${entrada}] ${trimEntry(item.extracto, 520)}${quien ? ` — ${quien}` : ''} (coalicionporelevangelio.org, ${item.fecha || 's.f.'})`
      )
      job.cites.push({ kind: 'coalicion', module: 'Coalición por el Evangelio', entry: entrada })
    }
    return job
  }

  // Tracking por grupo de fuente (para la UI de pasos en vivo).
  const mineJobs: Array<[MineGroup, () => Promise<Job>]> = [
    ['commentary', commentJob],
    ['homiletics', outlineJob],
    ['original', strongsJob],
    ['original', idiomasJob],
    ['original', morfologiaJob],
    ['dictionaries', themeJob],
    ['geo', geoJob],
    ['context', waltonJob],
    ['original', criticoJob],
    ['theology', sistematicaJob],
    ['theology', historiaJob],
    ['dictionaries', casoJob],
    ['dictionaries', citaJob],
    ['dictionaries', figuraJob],
    ['geo', geoVerseJob],
    ['bible', consensoJob],
    ['original', sintaxisJob],
    ['dictionaries', nombresJob],
    ['dictionaries', refsJob],
    ['homiletics', illusJob],
    ['homiletics', coalicionJob]
  ]
  const CONTEXT_BEFORE = 7
  const CONTEXT_GROUPS: MineGroup[] = ['theology', 'context', 'theology', 'context', 'homiletics']
  let mined = 0
  const mineTotal = mineJobs.length + contextJobs.length
  const track = (group: MineGroup, promise: Promise<Job>): Promise<Job> =>
    promise.then((job) => {
      mined += 1
      onProgress?.(group, mined, mineTotal)
      return job
    })
  // El orden canonico de ensamblado NO cambia: solo se envuelve cada promesa.
  const jobs = await Promise.all([
    ...mineJobs.slice(0, CONTEXT_BEFORE).map(([group, run]) => track(group, run())),
    ...contextJobs.map((promise, index) => track(CONTEXT_GROUPS[index] ?? 'context', promise)),
    ...mineJobs.slice(CONTEXT_BEFORE).map(([group, run]) => track(group, run()))
  ])

  // Ensamble canonico: el presupuesto se consume en orden fijo (determinista).
  for (const job of jobs) {
    citations.push(...job.cites)
    addSection(job.kind, job.title, job.entries)
  }

  // ---- Gap-analysis + segunda pasada dirigida (el motor inspecciona su
  //      propia cobertura): si faltan zonas criticas, reintenta con
  //      variantes de acentos y busqueda LIKE en diccionarios generales.
  const kinds = new Set(sections.map((s) => s.kind))
  const gaps: Array<{ kind: AgentCitation['kind']; title: string; moduleRe: RegExp; topics: string[] }> = []
  const retryTopics = [
    ...topicVariants(rawTheme),
    ...verseThemes.flatMap((w) => topicVariants(w.toUpperCase()))
  ]
  if (parsed && !kinds.has('historico')) {
    gaps.push({ kind: 'historico', title: 'Contexto historico y geografico (2a pasada)', moduleRe: /diccionario biblico|vila|holman|nelson|mundio hispano|rase/i, topics: retryTopics.slice(0, 3) })
  }
  if (!kinds.has('tema') && retryTopics.length) {
    gaps.push({ kind: 'tema', title: `Temas (${rawTheme || '—'}, 2a pasada)`, moduleRe: /diccionario biblico|vila|holman|nelson|enciclop/i, topics: retryTopics.slice(0, 2) })
  }
  if (!kinds.has('caso') && retryTopics.length) {
    gaps.push({ kind: 'caso', title: 'Casos biblicos reales (2a pasada)', moduleRe: /dificultades|haley|preceptos|didactico/i, topics: retryTopics.slice(0, 2) })
  }
  for (const gap of gaps) {
    const entries: string[] = []
    const mods = hook.modules
      .filter((m) => gap.moduleRe.test(m.name) && m.category === 'Dictionary')
      .slice(0, 2)
    for (const mod of mods) {
      let done = false
      for (const topic of gap.topics) {
        if (done) break
        const entry = await safe(hook.lookup(mod.name, topic), null)
        if (!entry) continue
        const plain = stripTags(entry)
        if (plain.length < 80) continue
        entries.push(`[${shortName(moduleLabel(mod))} · ${topic}] ${trimEntry(entry, 480)}`)
        cite(gap.kind, mod.name, topic)
        done = true
      }
    }
    addSection(gap.kind, gap.title, entries)
  }

  const dossier: Dossier = {
    query,
    section: parsed ? refEntry(parsed.book, parsed.chapter, parsed.verse) : null,
    sections,
    citations,
    chars: DOSSIER_BUDGET - budget
  }
  return dossier
}

function refEntry(book: string, chapter: number, verse?: number): string {
  return `${book} ${chapter}${verse ? `:${verse}` : ''}`
}

function pickBibleModule(hook: AgentHook): SwordModule | null {
  const bibles = hook.modules.filter((m) => m.category === 'Bible')
  const scored = bibles.sort((a, b) => {
    // 1º biblia del panel activo, 2º biblia con Strong# (markup explotable),
    // 3º español, luego alfabético.
    const selA = hook.selectedModule && a.name === hook.selectedModule ? 0 : 1
    const selB = hook.selectedModule && b.name === hook.selectedModule ? 0 : 1
    if (selA !== selB) return selA - selB
    const stA = /strong/i.test(a.name) ? 0 : 1
    const stB = /strong/i.test(b.name) ? 0 : 1
    if (stA !== stB) return stA - stB
    const es = (m: SwordModule): number => ((m.lang || '').toLowerCase().startsWith('es') ? 0 : 1)
    return es(a) - es(b) || a.name.localeCompare(b.name)
  })
  return scored[0] ?? null
}

/** Render Markdown del dosier (modos no creadores y vista de fuentes). */
export function renderDossier(dossier: Dossier): string {
  const lines: string[] = []
  if (dossier.section) lines.push(`**${dossier.section}**`, '')
  for (const section of dossier.sections) {
    lines.push(`## ${section.title}`, '')
    lines.push(...section.entries, '')
  }
  return lines.join('\n')
}

/** Serializa el dosier para el prompt del cerebro (IA). */
export function dossierForPrompt(dossier: Dossier): string {
  const parts: string[] = [dossier.section ? `PASAJE: ${dossier.section}` : '']
  for (const section of dossier.sections) {
    parts.push(`### ${section.title} [${section.entries.length} fuente(s)]`)
    parts.push(...section.entries, '')
  }
  return parts.join('\n').trim()
}

/* ----------------------------------------------------------- adaptador api */

export function apiHook(ctx: {
  modules: SwordModule[]
  locale: string
  priorityModules: string[]
  selectedModule: string
}): AgentHook {
  return {
    modules: ctx.modules,
    locale: ctx.locale,
    priorityModules: ctx.priorityModules,
    selectedModule: ctx.selectedModule,
    chapter: (module, book, ch) =>
      api.bible.chapter({ module, book, chapter: ch }).catch(() => []),
    verse: async (module, book, ch, v) =>
      (await api.bible.verse({ module, book, chapter: ch, verse: v }).catch(() => null)) ?? null,
    coverage: (book, ch) => api.bible.commentaryCoverage({ book, chapter: ch }).catch(() => []),
    lookup: (module, key) => api.dict.lookup({ module, key }).catch(() => null),
    strongs: async (key) => (await api.dict.strongs(key).catch(() => null)) ?? null,
    search: (query, modules, limit) => api.bible.search({ query, modules, limit }).catch(() => []),
    coalicion: (consulta, limite) =>
      (api.coalicion?.buscar({ consulta, limite }) ?? Promise.resolve([])).catch(() => [])
  }
}
