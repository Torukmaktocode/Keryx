/**
 * Atlas biblico: convierte places.txt de OpenBible.info (CC BY 4.0) en un
 * dataset TS para el Keryx Atlas. Alias resueltos en cadena; el prefijo ~
 * marca ubicacion probable (no confirmada por arqueologia).
 *
 * Formato real de places.txt (tab):
 *   Nombre \t KMZ? \t Lat|alias \t Lon \t Pasajes \t Nota
 *
 * Uso: node scripts/atlas-construir.mjs
 */
import { writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = resolve(HERE, '..')
const SALIDA = join(REPO, 'packages', 'core', 'src', 'atlas-datos.ts')
const ORIGEN = 'https://www.openbible.info/geo/data/places.txt'

const OT = new Set(['Gen','Exod','Lev','Num','Deut','Josh','Judg','Ruth','Sam','Kgs','Chr','Ezra','Neh','Esth','Job','Ps','Psa','Prov','Eccl','Song','Isa','Jer','Lam','Ezek','Dan','Hos','Joel','Amos','Obad','Jonah','Mic','Nah','Hab','Zeph','Hag','Zech','Mal'])
const NT = new Set(['Matt','Mark','Luke','John','Acts','Rom','Cor','Gal','Eph','Phil','Col','Thess','Tim','Titus','Phlm','Heb','Jas','Pet','Jude','Rev'])

const carpeta = join(REPO, 'esword', 'atlas')
const fuente = join(carpeta, 'places.txt')
if (!existsSync(fuente)) {
  mkdirSync(carpeta, { recursive: true })
  const r = spawnSync('powershell', ['-NoProfile', '-Command',
    `Invoke-WebRequest -Uri '${ORIGEN}' -OutFile '${fuente}' -UseBasicParsing`], { stdio: 'pipe' })
  if (r.status !== 0) throw new Error('no se pudo descargar places.txt')
}

const lineas = readFileSync(fuente, 'utf8').split(/\r?\n/).filter(Boolean)
const esCoord = (v) => /^~?-?\d+\.\d+$/.test(v.trim())

const crudos = []
for (const linea of lineas.slice(1)) {
  const c = linea.split('\t')
  crudos.push({
    nombre: (c[0] ?? '').trim(),
    alias: (c[1] ?? '').trim(),
    lat: (c[2] ?? '').trim(),
    lon: (c[3] ?? '').trim(),
    refs: (c[4] ?? '').trim(),
    nota: (c[5] ?? '').trim()
  })
}
const porNombre = new Map(crudos.map((c) => [c.nombre.toLowerCase(), c]))

const resolver = (c, vistos = new Set()) => {
  /* el alias vive en la columna Lat cuando no hay coordenadas (p. ej.
   * "Abarim → Mount Nebo") y puede traer el prefijo ~ de probable */
  const texto = !esCoord(c.lat) ? c.lat : c.alias
  if (!texto || vistos.has(c.nombre)) return null
  vistos.add(c.nombre)
  const destino = porNombre.get(texto.toLowerCase().replace(/^~/, ''))
  if (!destino || destino === c) return null
  if (esCoord(destino.lat) && esCoord(destino.lon)) return destino
  return resolver(destino, vistos)
}

const lugares = []
for (const c of crudos) {
  let lat = null
  let lon = null
  let probable = false
  if (esCoord(c.lat) && esCoord(c.lon)) {
    probable = c.lat.startsWith('~') || c.lon.startsWith('~')
    lat = Number.parseFloat(c.lat.replace('~', ''))
    lon = Number.parseFloat(c.lon.replace('~', ''))
  } else if (!esCoord(c.lat) && !esCoord(c.lon)) {
    const destino = resolver(c)
    if (!destino) continue
    probable = destino.lat.startsWith('~')
    lat = Number.parseFloat(destino.lat.replace('~', ''))
    lon = Number.parseFloat(destino.lon.replace('~', ''))
  } else continue
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue
  const refs = c.refs ? c.refs.split(',').map((r) => r.trim()).filter(Boolean) : []
  let testamento = 'ambos'
  if (refs.length) {
    const base = refs.map((r) => r.split(' ')[0].replace(/^\d+\s*/, '').trim())
    const esNT = base.some((l) => NT.has(l))
    const esOT = base.some((l) => OT.has(l))
    testamento = esNT && !esOT ? 'nt' : esOT && !esNT ? 'ot' : 'ambos'
  }
  lugares.push({
    nombre: c.nombre,
    lat: Math.round(lat * 10000) / 10000,
    lon: Math.round(lon * 10000) / 10000,
    probable,
    refs,
    nota: c.nota,
    testamento
  })
}

lugares.sort((a, b) => a.nombre.localeCompare(b.nombre))
const cabecera = [
  '/* Dataset del Keryx Atlas: lugares biblicos georreferenciados.',
  ' * Fuente: OpenBible.info Bible Geocoding — CC BY 4.0 (https://www.openbible.info/geo/).',
  ` * Lugares: ${lugares.length} (alias resueltos; probable = ubicacion no confirmada). */`,
  '',
  'export interface LugarAtlas {',
  '  nombre: string',
  '  lat: number',
  '  lon: number',
  '  probable: boolean',
  '  refs: string[]',
  '  nota: string',
  "  testamento: 'ot' | 'nt' | 'ambos'",
  '}',
  '',
  'export const ATLAS_LUGARES: LugarAtlas[] = ['
].join('\n')
const cuerpo = lugares
  .map((l) => {
    const refs = JSON.stringify(l.refs)
    const nota = l.nota ? JSON.stringify(l.nota) : "''"
    return `  { nombre: ${JSON.stringify(l.nombre)}, lat: ${l.lat}, lon: ${l.lon}, probable: ${l.probable}, refs: ${refs}, nota: ${nota}, testamento: '${l.testamento}' }`
  })
  .join(',\n')
writeFileSync(SALIDA, `${cabecera}\n${cuerpo}\n]\n`, 'utf8')
console.log(`atlas-datos.ts generado: ${lugares.length} lugares`)
