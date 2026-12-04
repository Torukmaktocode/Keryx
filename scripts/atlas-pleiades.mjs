/**
 * Keryx Atlas — capa clasica desde Pleiades (CC BY 3.0): lugares del mundo
 * antiguo (griego/romano/oriental) con punto representativo y epocas.
 * Filtra al recuadro del mapa y genera packages/core/src/atlas-clasicos.ts.
 *
 * Uso: node scripts/atlas-pleiades.mjs
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = resolve(HERE, '..')
const FUENTE = join(REPO, 'esword', 'atlas', 'pleiades-places-latest.csv')
const SALIDA = join(REPO, 'packages', 'core', 'src', 'atlas-clasicos.ts')

import { join } from 'node:path'
if (!existsSync(FUENTE)) throw new Error('falta pleiades-places-latest.csv (descargar de atlantides.org/downloads/pleiades/dumps/)')

const csv = readFileSync(FUENTE, 'utf8')
const parsea = (l) => {
  const c = []
  let cur = ''
  let en = false
  for (let i = 0; i < l.length; i++) {
    const ch = l[i]
    if (en) {
      if (ch === '"') {
        if (l[i + 1] === '"') { cur += '"'; i++ } else en = false
      } else cur += ch
    } else {
      if (ch === '"') en = true
      else if (ch === ',') { c.push(cur); cur = '' }
      else cur += ch
    }
  }
  c.push(cur)
  return c
}

const lineas = csv.split(/\r?\n/).filter(Boolean)
const lugares = []
const vistas = new Set()
for (const l of lineas.slice(1)) {
  const c = parsea(l)
  const lat = Number.parseFloat(c[18])
  const lon = Number.parseFloat(c[19])
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue
  if (lon < 22 || lon > 58 || lat < 22 || lat > 47) continue
  const titulo = (c[23] ?? '').trim()
  if (!titulo || vistas.has(titulo.toLowerCase())) continue
  vistas.add(titulo.toLowerCase())
  const epocas = (c[21] ?? '').trim()
  const minDate = Number.parseInt(c[15], 10)
  const maxDate = Number.parseInt(c[14], 10)
  lugares.push({
    nombre: titulo,
    lat: Math.round(lat * 10000) / 10000,
    lon: Math.round(lon * 10000) / 10000,
    epocas,
    desde: Number.isFinite(minDate) ? minDate : null,
    hasta: Number.isFinite(maxDate) ? maxDate : null
  })
}
lugares.sort((a, b) => a.nombre.localeCompare(b.nombre))
console.log('lugares clasicos:', lugares.length)

const cabecera = [
  '/* Keryx Atlas — capa clasica: lugares del mundo antiguo de Pleiades',
  ' * (CC BY 3.0, https://pleiades.stoa.org). epocas y fechas aproximadas. */',
  '',
  'export interface LugarClasico {',
  '  nombre: string',
  '  lat: number',
  '  lon: number',
  '  epocas: string',
  '  desde: number | null',
  '  hasta: number | null',
  '}',
  '',
  'export const ATLAS_CLASICOS: LugarClasico[] = ['
].join('\n')
const cuerpo = lugares
  .map((l) => `  { nombre: ${JSON.stringify(l.nombre)}, lat: ${l.lat}, lon: ${l.lon}, epocas: ${JSON.stringify(l.epocas)}, desde: ${l.desde ?? 'null'}, hasta: ${l.hasta ?? 'null'} }`)
  .join(',\n')
writeFileSync(SALIDA, `${cabecera}\n${cuerpo}\n]\n`, 'utf8')
console.log('atlas-clasicos.ts listo')
