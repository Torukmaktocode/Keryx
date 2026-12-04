/**
 * Base cartografica del Keryx Atlas desde Natural Earth (dominio publico):
 * tierra (costas reales), lagos (Galilea, Mar Muerto...) y rios (Jordan,
 * Eufrates, Nilo, Tigris). Recorta al recuadro del mapa y simplifica para
 * que el dataset pese poco. Genera packages/core/src/atlas-base.ts.
 *
 * Uso: node scripts/atlas-base.mjs
 */
import { writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = resolve(HERE, '..')
const SALIDA = join(REPO, 'packages', 'core', 'src', 'atlas-base.ts')
const carpeta = join(REPO, 'esword', 'atlas')

const FUENTES = [
  { clave: 'tierra', url: 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_land.geojson' },
  { clave: 'lagos', url: 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_lakes.geojson' },
  { clave: 'rios', url: 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_rivers_lake_centerlines.geojson' }
]

// recuadro del mapa: Levante + Grecia + Mesopotamia + Egipto + Anatolia
const BBOX = { lonMin: 12, lonMax: 55, latMin: 24, latMax: 45 }
const MAX_PUNTOS = 420

const bajar = (url, destino) => {
  if (existsSync(destino)) return
  mkdirSync(carpeta, { recursive: true })
  const r = spawnSync('powershell', ['-NoProfile', '-Command',
    `Invoke-WebRequest -Uri '${url}' -OutFile '${destino}' -UseBasicParsing`], { stdio: 'pipe' })
  if (r.status !== 0) throw new Error(`no se pudo bajar ${url}`)
}

const dentro = ([lon, lat]) =>
  lon >= BBOX.lonMin && lon <= BBOX.lonMax && lat >= BBOX.latMin && lat <= BBOX.latMax

/** Recorta un anillo al recuadro: conserva los puntos dentro y añade
 * cortes por las aristas del recuadro cuando entra/sale (suficiente para
 * render: el poligono puede quedar "abierto" y se cierra contra el borde). */
const recortar = (anillo) => {
  const dentro_ = anillo.filter(dentro)
  if (!dentro_.length) return null
  return dentro_
}

/** Simplifica: conserva puntos con distancia minima al anterior. */
const simplificar = (anillo, minDeg = 0.08) => {
  const salida = []
  for (const p of anillo) {
    const ultimo = salida[salida.length - 1]
    if (!ultimo || Math.abs(p[0] - ultimo[0]) + Math.abs(p[1] - ultimo[1]) >= minDeg) salida.push(p)
  }
  if (salida.length > MAX_PUNTOS) {
    const paso = Math.ceil(salida.length / MAX_PUNTOS)
    return salida.filter((_, i) => i % paso === 0)
  }
  return salida
}

const extraer = (datos, tipoGeometria) => {
  const anillos = []
  for (const feature of datos.features ?? []) {
    const g = feature.geometry
    if (!g) continue
    const piezas = tipoGeometria === 'poligono'
      ? g.type === 'Polygon' ? g.coordinates : g.type === 'MultiPolygon' ? g.coordinates.flat() : []
      : g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : []
    for (const anillo of piezas) {
      const recortado = recortar(anillo)
      if (!recortado || recortado.length < 4) continue
      const simple = simplificar(recortado)
      if (simple.length >= 4) anillos.push(simple.map(([lon, lat]) => [Math.round(lon * 100) / 100, Math.round(lat * 100) / 100]))
    }
  }
  return anillos
}

const series = {}
for (const { clave, url } of FUENTES) {
  const destino = join(carpeta, `${clave}-ne.geojson`)
  bajar(url, destino)
  const datos = JSON.parse(readFileSync(destino, 'utf8'))
  series[clave] = extraer(datos, clave === 'rios' ? 'linea' : 'poligono')
  console.log(clave, series[clave].length, 'formas dentro del recuadro')
}

const volcar = (nombre, anillos) =>
  `export const ${nombre}: number[][][] = ${JSON.stringify(anillos)}\n`

const archivo = [
  '/* Base cartografica del Keryx Atlas recortada de Natural Earth 50m',
  ' * (dominio publico): costas, lagos y rios dentro del recuadro del mapa. */',
  '',
  volcar('ATLAS_TIERRA', series.tierra),
  volcar('ATLAS_LAGOS', series.lagos),
  volcar('ATLAS_RIOS', series.rios)
].join('\n')
writeFileSync(SALIDA, archivo, 'utf8')
console.log('atlas-base.ts listo')
