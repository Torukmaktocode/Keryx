/* Constructor del índice del Keryx Atlas: fusiona OpenBible (atlas-datos),
 * el suplemento curado (atlas-extra) y los metadatos ES (atlas-es) en una
 * lista única de LugarDetalle lista para SQLite, búsqueda y GeoJSON.
 * Sin red aquí: todo se construye en el main al arrancar. */

import { ATLAS_LUGARES, type LugarAtlas } from './atlas-datos'
import { ATLAS_EXTRA, type LugarExtra } from './atlas-extra'
import { ATLAS_ES, type MetaEs } from './atlas-es'

export type LugarTipo =
  | 'city'
  | 'town'
  | 'village'
  | 'mountain'
  | 'river'
  | 'sea'
  | 'lake'
  | 'valley'
  | 'desert'
  | 'region'
  | 'kingdom'
  | 'empire'
  | 'camp'
  | 'other'

export type Certeza = 'confirmada' | 'aceptada' | 'probable' | 'discutida' | 'aproximada'

export type Periodo =
  | 'patriarcal'
  | 'exodo'
  | 'jueces'
  | 'monarquia'
  | 'dividido'
  | 'asirio'
  | 'babilonico'
  | 'persa'
  | 'helenistico'
  | 'macabeo'
  | 'romano'
  | 'jesus'
  | 'apostolico'
  | 'multi'

export type TestamentoAtlas = 'ot' | 'nt' | 'ambos'

export interface RefParsed {
  libro: string
  capitulo: number
  versiculo: number
}

export interface LugarDetalle {
  id: string
  nombre: string
  nombreEs: string
  alias: string[]
  tipo: LugarTipo
  lat: number
  lon: number
  testamento: TestamentoAtlas
  /** Refs crudas en formato OpenBible ("2 Kgs 5:12"). */
  refs: string[]
  /** Refs parseadas a código canónico e-Sword. */
  refsParsed: RefParsed[]
  probable: boolean
  certeza: Certeza
  region: string
  periodo: Periodo
  desc: string
  fuente: string
}

/** Fila ligera para sugerencias y listados. */
export interface AtlasResultado {
  id: string
  nombre: string
  nombreEs: string
  tipo: LugarTipo
  region: string
  refPrincipal: string
  testamento: TestamentoAtlas
  probable: boolean
  /** Nº de pasajes que mencionan el lugar (para jerarquía). */
  peso: number
}

export const FUENTE_OPENBIBLE = 'OpenBible.info Bible Geocoding (CC BY 4.0)'
export const FUENTE_CURADO = 'Geografía bíblica estándar (curado para Keryx)'

export function normaliza(texto: string): string {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
}

const CODIGOS: Record<string, string> = {
  gen: 'Gen', exod: 'Exod', lev: 'Lev', num: 'Num', deut: 'Deut',
  josh: 'Josh', judg: 'Judg', ruth: 'Ruth', ezra: 'Ezra', neh: 'Neh',
  esth: 'Esth', job: 'Job', ps: 'Ps', sng: 'Song', song: 'Song',
  prov: 'Prov', eccl: 'Eccl', isa: 'Isa', jer: 'Jer', lam: 'Lam',
  ezek: 'Ezek', dan: 'Dan', hos: 'Hos', joel: 'Joel', amos: 'Amos',
  obad: 'Obad', jonah: 'Jonah', mic: 'Mic', nah: 'Nah', hab: 'Hab',
  zeph: 'Zeph', hag: 'Hag', zech: 'Zech', mal: 'Mal',
  matt: 'Matt', mark: 'Mark', luke: 'Luke', john: 'John', acts: 'Acts',
  rom: 'Rom', gal: 'Gal', eph: 'Eph', phil: 'Phil', col: 'Col',
  titus: 'Titus', phlm: 'Phlm', heb: 'Heb', jas: 'Jas', jude: 'Jude',
  rev: 'Rev'
}

const CON_ORDINAL: Record<string, string> = {
  sam: 'Sam', kgs: 'Kgs', chr: 'Chr', cor: 'Cor', thess: 'Thess',
  tim: 'Tim', pet: 'Pet', john: 'John'
}

/** "2 Kgs 5:12" | "Sng 4:8" | "Josh 15:44" → { libro: '2Kgs', ... } */
export function parseRefCode(ref: string): RefParsed | null {
  const m = /^([123]? ?)?([A-Za-z]+) (\d+):(\d+)$/.exec(ref.trim())
  if (!m) return null
  const token = normaliza(m[2])
  let libro: string | undefined
  if (m[1]) {
    const base = CON_ORDINAL[token]
    if (!base) return null
    libro = `${m[1].trim()}${base}`
  } else {
    libro = CODIGOS[token]
  }
  if (!libro) return null
  const capitulo = Number.parseInt(m[3], 10)
  const versiculo = Number.parseInt(m[4], 10)
  if (!Number.isFinite(capitulo) || !Number.isFinite(versiculo)) return null
  return { libro, capitulo, versiculo }
}

const tipoPorNombre = (nombre: string): LugarTipo => {
  const n = normaliza(nombre)
  if (/\bsea\b/.test(n)) return 'sea'
  if (/\b(lake)\b/.test(n)) return 'lake'
  if (/\b(river|brook|wadi)\b/.test(n)) return 'river'
  if (/\bmount\b/.test(n)) return 'mountain'
  if (/\b(valley)\b/.test(n)) return 'valley'
  if (/\b(desert|wilderness)\b/.test(n)) return 'desert'
  if (/\b(pool|spring|fountain|well)\b/.test(n)) return 'other'
  if (/\b(region|province)\b/.test(n)) return 'region'
  return 'city'
}

const baseNombre = (nombre: string): string => nombre.replace(/ \d+$/, '')

const metaDe = (nombre: string): MetaEs | undefined =>
  ATLAS_ES[nombre] ?? ATLAS_ES[baseNombre(nombre)]

const detalleDeExtra = (e: LugarExtra): LugarDetalle => {
  const refsParsed = e.refs.map(parseRefCode).filter((r): r is RefParsed => r !== null)
  return {
    id: e.nombre.replace(/\s+/g, '_'),
    nombre: e.nombre,
    nombreEs: ATLAS_ES[e.nombre]?.es ?? e.es,
    alias: ATLAS_ES[e.nombre]?.alias ?? e.alias,
    tipo: e.tipo,
    lat: e.lat,
    lon: e.lon,
    testamento: e.testamento,
    refs: e.refs,
    refsParsed,
    probable: e.probable,
    certeza: e.discutida ? 'discutida' : 'aceptada',
    region: e.region,
    periodo: e.periodo as Periodo,
    desc: e.desc,
    fuente: FUENTE_CURADO
  }
}

const detalleDeOpenBible = (l: LugarAtlas, i: number): LugarDetalle => {
  const meta = metaDe(l.nombre)
  const refsParsed = l.refs.map(parseRefCode).filter((r): r is RefParsed => r !== null)
  return {
    id: `${l.nombre.replace(/\s+/g, '_')}${i}`,
    nombre: l.nombre,
    nombreEs: meta?.es ?? baseNombre(l.nombre),
    alias: meta?.alias ?? [],
    tipo: meta?.tipo ?? tipoPorNombre(l.nombre),
    lat: l.lat,
    lon: l.lon,
    testamento: l.testamento,
    refs: l.refs,
    refsParsed,
    probable: l.probable,
    certeza: l.probable ? 'aproximada' : 'aceptada',
    region: meta?.region ?? '',
    periodo: (meta?.periodo ?? 'multi') as Periodo,
    desc: meta?.desc ?? '',
    fuente: FUENTE_OPENBIBLE
  }
}

export function construyeLugares(): LugarDetalle[] {
  const extras = ATLAS_EXTRA.map(detalleDeExtra)
  const usados = new Set(extras.map((e) => e.nombre))
  const base = ATLAS_LUGARES.filter((l) => !usados.has(l.nombre)).map(detalleDeOpenBible)
  return [...extras, ...base]
}

export function aResultado(l: LugarDetalle): AtlasResultado {
  return {
    id: l.id,
    nombre: l.nombre,
    nombreEs: l.nombreEs,
    tipo: l.tipo,
    region: l.region,
    refPrincipal: l.refs[0] ?? '',
    testamento: l.testamento,
    probable: l.probable,
    peso: l.refs.length
  }
}

export function distanciaKm(
  lon1: number,
  lat1: number,
  lon2: number,
  lat2: number
): number {
  const R = 6371
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLon = ((lon2 - lon1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2)
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}
