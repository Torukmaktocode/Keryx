/* Motor SVG del Keryx Atlas (modo compatible): para equipos sin WebGL
 * (Macs Intel antiguos, Windows viejos). Misma geometría Natural Earth y
 * misma proyección Mercator que la versión previa, con etiquetas de tamaño
 * fijo (nunca crecen con el zoom) y resaltado de búsqueda/pasajes. */

import { useEffect, useMemo, useRef, useState } from 'react'
import type { LugarDetalle } from '@keryx/core'
import type { LugarClasico } from '@keryx/core/atlas-clasicos'
import { ATLAS_TIERRA, ATLAS_LAGOS, ATLAS_RIOS } from '@keryx/core/atlas-base'
import type { CapasAtlas, EstiloMapa } from './estilosMapa'

const ZMIN = 2
const ZMAX = 13

const mercY = (lat: number): number => {
  const r = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180
  return Math.log(Math.tan(Math.PI / 4 + r / 2))
}

const aEscala = (zoom: number): number =>
  Math.min(
    (256 * Math.pow(2, ZMAX)) / 360,
    Math.max((256 * Math.pow(2, ZMIN)) / 360, (256 * Math.pow(2, zoom)) / 360)
  )

export interface PropsMotorSvg {
  lugares: LugarDetalle[]
  seleccionId: string | null
  resaltados: Set<string>
  estilo: EstiloMapa
  capas: CapasAtlas
  vistaInicial: { lon: number; lat: number; zoom: number }
  centroDeseado: { lon: number; lat: number; zoom: number } | null
  ajusteDeseado: { w: number; s: number; e: number; n: number } | null
  onSeleccion: (lugar: LugarDetalle | null) => void
  onVista: (lon: number, lat: number, zoom: number) => void
  onSinRed: (sinRed: boolean) => void
  clasicos: LugarClasico[] | null
  onSeleccionClasico: (c: LugarClasico) => void
}

interface VistaSvg {
  lon: number
  lat: number
  escala: number
}

export function AtlasMapSvg(props: PropsMotorSvg) {
  const svgRef = useRef<SVGSVGElement>(null)
  const arrastre = useRef<{ x: number; y: number; lon: number; lat: number; activo: boolean } | null>(null)
  const propsRef = useRef(props)
  propsRef.current = props
  const inicial: VistaSvg = useMemo(
    () => ({
      lon: props.vistaInicial.lon,
      lat: props.vistaInicial.lat,
      escala: aEscala(props.vistaInicial.zoom)
    }),
    []
  )
  const [vista, setVista] = useState<VistaSvg>(inicial)
  const relieveActivo = props.estilo === 'relieve'

  const zc = Math.min(ZMAX, Math.max(ZMIN, Math.log2((vista.escala * 360) / 256)))
  const mundoPx = 256 * Math.pow(2, zc)
  const proyecta = (lon: number, lat: number): [number, number] => [
    ((lon + 180) / 360 - (vista.lon + 180) / 360) * mundoPx + 400,
    (mercY(vista.lat) - mercY(lat)) * (mundoPx / (2 * Math.PI)) + 300
  ]

  /* Vuelo al centro pedido (búsqueda, ficha, recentrar). */
  useEffect(() => {
    if (!props.centroDeseado) return
    const { lon, lat, zoom } = props.centroDeseado
    setVista({ lon, lat, escala: aEscala(zoom) })
    props.onVista(lon, lat, zoom)
  }, [props.centroDeseado])

  /* Encuadre de pasajes y regiones. */
  useEffect(() => {
    if (!props.ajusteDeseado) return
    const { w, s, e, n } = props.ajusteDeseado
    const dlon = Math.max(0.5, e - w)
    const dlat = Math.max(0.5, n - s)
    const dlonMax = Math.max(dlon, dlat * 1.5)
    const zoom = Math.min(11, Math.max(3, Math.log2((900 * 360) / (256 * dlonMax)) - 0.6))
    setVista({ lon: (w + e) / 2, lat: (s + n) / 2, escala: aEscala(zoom) })
    props.onVista((w + e) / 2, (s + n) / 2, zoom)
  }, [props.ajusteDeseado])

  /* Teselas de relieve (igual que la versión previa). */
  const teselas = useMemo(() => {
    if (!relieveActivo) return []
    const z = Math.floor(zc)
    const escalaTesela = Math.pow(2, zc - z)
    const mundoZ = 256 * Math.pow(2, z)
    const cx = ((vista.lon + 180) / 360) * mundoZ
    const cy = ((1 - mercY(vista.lat) / Math.PI) / 2) * mundoZ
    const medioX = 400 / escalaTesela
    const medioY = 300 / escalaTesela
    const max = Math.pow(2, z)
    const salida: Array<{ key: string; href: string; x: number; y: number; w: number }> = []
    for (let tx = Math.floor((cx - medioX) / 256); tx <= Math.floor((cx + medioX) / 256); tx++) {
      for (let ty = Math.floor((cy - medioY) / 256); ty <= Math.floor((cy + medioY) / 256); ty++) {
        if (ty < 0 || ty >= max) continue
        const xNorm = ((tx % max) + max) % max
        salida.push({
          key: `t-${z}/${xNorm}/${ty}`,
          href: `https://server.arcgisonline.com/ArcGIS/rest/services/World_Shaded_Relief/MapServer/tile/${z}/${ty}/${xNorm}`,
          x: 400 + (tx * 256 - cx) * escalaTesela,
          y: 300 + (ty * 256 - cy) * escalaTesela,
          w: 256 * escalaTesela
        })
      }
    }
    return salida
  }, [relieveActivo, zc, vista])

  const visibles = useMemo(
    () => (props.capas.probables ? props.lugares : props.lugares.filter((l) => !l.probable)),
    [props.lugares, props.capas.probables]
  )

  /* Etiquetas anti-solape con tamaño FIJO (el bug del original). */
  const etiquetas = useMemo(() => {
    const colocadas: Array<{ lugar: LugarDetalle; x: number; y: number; tamano: number }> = []
    const ocupa: Array<{ x1: number; y1: number; x2: number; y2: number }> = []
    const choca = (x: number, y: number, w: number, h: number): boolean =>
      ocupa.some((r) => x - w < r.x2 && x + w > r.x1 && y - h < r.y2 && y + h > r.y1)
    const orden = [...visibles].sort((a, b) => b.refs.length - a.refs.length)
    for (const lugar of orden) {
      const [x, y] = proyecta(lugar.lon, lugar.lat)
      if (x < -20 || x > 820 || y < -20 || y > 620) continue
      const activo = props.seleccionId === lugar.id
      const resaltado = props.resaltados.has(lugar.id)
      const querer = activo || resaltado || vista.escala > 120 || lugar.refs.length >= 3
      if ((!querer && !activo) || !props.capas.etiquetas) continue
      const tamano = Math.min(13, Math.max(9, Math.round(zc * 0.9) + 4))
      const nombre = lugar.nombreEs
      const w = nombre.length * tamano * 0.55
      const h = tamano * 1.2
      if (activo || !choca(x, y - h, w, h)) {
        colocadas.push({ lugar, x, y, tamano })
        ocupa.push({ x1: x, y1: y - h, x2: x + w, y2: y + 6 })
      }
      if (colocadas.length > 80) break
    }
    return colocadas
  }, [visibles, vista, props.seleccionId, props.resaltados, props.capas.etiquetas])

  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const rueda = (e: WheelEvent): void => {
      e.preventDefault()
      const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1)
      if (Math.abs(delta) < 0.5) return
      const factor = Math.exp(-Math.max(-0.2, Math.min(0.2, delta * (e.ctrlKey ? 0.012 : 0.0022))))
      const rect = svg.getBoundingClientRect()
      const px = ((e.clientX - rect.left) / rect.width) * 800
      const py = ((e.clientY - rect.top) / rect.height) * 600
      setVista((v) => {
        const escalaNueva = Math.min((256 * Math.pow(2, ZMAX)) / 360, Math.max((256 * Math.pow(2, ZMIN)) / 360, v.escala * factor))
        if (escalaNueva === v.escala) return v
        const lonRaton = v.lon + (px - 400) / v.escala
        const myRaton = mercY(v.lat) - (py - 300) * ((2 * Math.PI) / (v.escala * 360))
        const myNueva = myRaton + (py - 300) * ((2 * Math.PI) / (escalaNueva * 360))
        const latCentro = (2 * Math.atan(Math.exp(myNueva)) - Math.PI / 2) * (180 / Math.PI)
        return { escala: escalaNueva, lon: lonRaton - (px - 400) / escalaNueva, lat: Math.max(-80, Math.min(80, latCentro)) }
      })
    }
    svg.addEventListener('wheel', rueda, { passive: false })
    return () => svg.removeEventListener('wheel', rueda)
  }, [])

  const guardaVista = (v: VistaSvg): void => {
    const z = Math.log2((v.escala * 360) / 256)
    propsRef.current.onVista(v.lon, v.lat, z)
  }

  return (
    <svg
      ref={svgRef}
      viewBox="0 0 800 600"
      style={{ width: '100%', height: '100%', background: '#d7e4ec', display: 'block', cursor: 'grab', touchAction: 'none' }}
      role="img"
      onPointerDown={(e) => {
        if (e.button !== 0) return
        ;(e.currentTarget as Element).setPointerCapture?.(e.pointerId)
        arrastre.current = { x: e.clientX, y: e.clientY, lon: vista.lon, lat: vista.lat, activo: false }
      }}
      onPointerMove={(e) => {
        const d = arrastre.current
        if (!d) return
        if (!d.activo) {
          if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) < 4) return
          d.activo = true
        }
        const svg = svgRef.current
        if (!svg) return
        const rect = svg.getBoundingClientRect()
        const dx = ((e.clientX - d.x) / rect.width) * 800
        const dy = ((e.clientY - d.y) / rect.height) * 600
        const myCentro = mercY(d.lat) + dy * ((2 * Math.PI) / (vista.escala * 360))
        const latCentro = (2 * Math.atan(Math.exp(myCentro)) - Math.PI / 2) * (180 / Math.PI)
        setVista((v) => ({ ...v, lon: d.lon - dx / v.escala, lat: Math.max(-80, Math.min(80, latCentro)) }))
      }}
      onPointerUp={() => {
        if (arrastre.current?.activo) guardaVista(vista)
        arrastre.current = null
      }}
      onPointerLeave={() => {
        arrastre.current = null
      }}
      onDoubleClick={(e) => {
        const rect = svgRef.current!.getBoundingClientRect()
        const px = ((e.clientX - rect.left) / rect.width) * 800
        const py = ((e.clientY - rect.top) / rect.height) * 600
        setVista((v) => {
          const escalaNueva = Math.min((256 * Math.pow(2, ZMAX)) / 360, v.escala * 1.9)
          const lonRaton = v.lon + (px - 400) / v.escala
          const myRaton = mercY(v.lat) - (py - 300) * ((2 * Math.PI) / (v.escala * 360))
          const myNueva = myRaton + (py - 300) * ((2 * Math.PI) / (escalaNueva * 360))
          const latCentro = (2 * Math.atan(Math.exp(myNueva)) - Math.PI / 2) * (180 / Math.PI)
          return { escala: escalaNueva, lon: lonRaton - (px - 400) / escalaNueva, lat: Math.max(-80, Math.min(80, latCentro)) }
        })
      }}
    >
      <g fill="#f4edda" stroke="#d8cdb0" strokeWidth="0.6">
        {ATLAS_TIERRA.map((anillo, i) => (
          <polygon key={i} points={camino(anillo, proyecta) + ' Z'} />
        ))}
      </g>
      <g fill="#d7e4ec" stroke="#b6cdd9" strokeWidth="0.5">
        {ATLAS_LAGOS.map((anillo, i) => (
          <polygon key={i} points={camino(anillo, proyecta) + ' Z'} />
        ))}
      </g>
      <g fill="none" stroke="#b6cdd9" strokeLinecap="round" strokeWidth="0.7">
        {ATLAS_RIOS.map((anillo, i) => (
          <path key={i} d={camino(anillo, proyecta)} />
        ))}
      </g>
      {relieveActivo && (
        <g>
          {teselas.map((t) => (
            <image key={t.key} href={t.href} x={t.x} y={t.y} width={t.w} height={t.w} preserveAspectRatio="xMidYMid slice" style={{ pointerEvents: 'none', opacity: 0.9 }} />
          ))}
        </g>
      )}
      {visibles.map((lugar) => {
        const [x, y] = proyecta(lugar.lon, lugar.lat)
        if (x < -20 || x > 820 || y < -20 || y > 620) return null
        const activo = props.seleccionId === lugar.id
        const resaltado = props.resaltados.has(lugar.id)
        const color = resaltado ? '#d4a017' : lugar.probable ? '#c9a08a' : '#b4531f'
        return (
          <g key={lugar.id} onClick={() => props.onSeleccion(lugar)} style={{ cursor: 'pointer' }}>
            <circle
              cx={x}
              cy={y}
              r={activo ? 7 : Math.max(2.8, Math.min(5, vista.escala * 0.01))}
              fill={color}
              stroke={activo ? '#d4a017' : '#fff'}
              strokeWidth={activo ? 2.5 : 0.6}
            />
          </g>
        )
      })}
      {props.clasicos?.map((c) => {
        const [x, y] = proyecta(c.lon, c.lat)
        if (x < -20 || x > 820 || y < -20 || y > 620) return null
        return (
          <g key={`c-${c.nombre}`} onClick={() => props.onSeleccionClasico(c)} style={{ cursor: 'pointer' }}>
            <rect
              x={x - 3}
              y={y - 3}
              width={6}
              height={6}
              fill="#8a6bb5"
              stroke="#fff"
              strokeWidth={0.9}
              transform={`rotate(45 ${x} ${y})`}
            />
          </g>
        )
      })}
      {etiquetas.map(({ lugar, x, y, tamano }) => (
        <text
          key={lugar.id}
          x={x + 6}
          y={y - 6}
          fontSize={tamano}
          fontWeight={props.seleccionId === lugar.id ? 700 : 600}
          fill="#3d2413"
          stroke="#fff"
          strokeWidth={2.4}
          paintOrder="stroke"
          style={{ pointerEvents: 'none' }}
        >
          {lugar.nombreEs}
        </text>
      ))}
    </svg>
  )
}

function camino(
  anillo: number[][],
  proyecta: (lon: number, lat: number) => [number, number]
): string {
  return anillo
    .map(([lon, lat], i) => {
      const [x, y] = proyecta(lon, lat)
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`
    })
    .join(' ')
}
