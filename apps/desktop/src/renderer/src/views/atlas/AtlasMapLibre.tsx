/* Motor cartográfico MapLibre del Keryx Atlas: estilos intercambiables,
 * clustering, etiquetas adaptativas y caída automática a la capa Natural
 * Earth cuando no hay red. Requiere WebGL; sin él, AtlasView usa el motor
 * SVG compatible. */

import { useEffect, useRef, useState } from 'react'
import {
  Map as MapaGL,
  GeoJSONSource,
  NavigationControl,
  setWorkerUrl,
  type MapLayerMouseEvent,
  type StyleSpecification
} from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
/* Vite no resuelve el worker interno de MapLibre: se fija explícito o los
 * GeoJSON (puntos, etiquetas, clustering) nunca se procesan. */
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
setWorkerUrl(workerUrl)
import type { FeatureCollection, Point } from 'geojson'
import type { LugarDetalle } from '@keryx/core'
import type { LugarClasico } from '@keryx/core/atlas-clasicos'
import {
  capasPuntos,
  estiloClasico,
  estiloLocalGeo,
  estiloMinimalista,
  estiloRelieve,
  estiloSatelite,
  lugaresAGeoJSON,
  type CapasAtlas,
  type EstiloMapa
} from './estilosMapa'

export interface PropsMotorMapa {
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


const estiloPor = (estilo: EstiloMapa): StyleSpecification => {
  if (estilo === 'relieve') return estiloRelieve()
  if (estilo === 'satelite') return estiloSatelite()
  if (estilo === 'minimalista') return estiloMinimalista()
  return estiloClasico()
}

const VACIO: FeatureCollection = { type: 'FeatureCollection', features: [] }

function refrescaResaltados(mm: MapaGL, props: PropsMotorMapa): void {
  const { resaltados, lugares: filas, seleccionId } = props
  const datos = filas.filter((l) => resaltados.has(l.id))
  const sel = filas.find((l) => l.id === seleccionId)
  const fuenteRes = mm.getSource('resaltados') as GeoJSONSource | undefined
  fuenteRes?.setData(datos.length ? lugaresAGeoJSON(datos) : VACIO)
  const fuenteSel = mm.getSource('seleccion') as GeoJSONSource | undefined
  fuenteSel?.setData(sel ? lugaresAGeoJSON([sel]) : VACIO)
}

function montaDatos(mm: MapaGL, props: PropsMotorMapa): void {
  if (!mm.isStyleLoaded()) {
    mm.once('idle', () => montaDatos(mm, props))
    return
  }
  const { lugares: filas, capas: capasActuales } = props
  const visibles = capasActuales.probables ? filas : filas.filter((l) => !l.probable)
  const fuente = mm.getSource('lugares') as GeoJSONSource | undefined
  if (fuente) {
    fuente.setData(lugaresAGeoJSON(visibles))
    refrescaResaltados(mm, props)
    aplicaCapas(mm, capasActuales)
    return
  }
  mm.addSource('lugares', {
    type: 'geojson',
    data: lugaresAGeoJSON(visibles),
    cluster: true,
    clusterMaxZoom: 9,
    clusterRadius: 30
  })
  mm.addSource('resaltados', { type: 'geojson', data: VACIO })
  mm.addSource('seleccion', { type: 'geojson', data: VACIO })
  for (const capa of capasPuntos()) mm.addLayer(capa)
  refrescaResaltados(mm, props)
}

function aplicaCapas(mm: MapaGL, capas: CapasAtlas): void {
  for (const id of ['pt-etiquetas-aguas', 'pt-etiquetas-mayor', 'pt-etiquetas-menor']) {
    if (mm.getLayer(id)) mm.setLayoutProperty(id, 'visibility', capas.etiquetas ? 'visible' : 'none')
  }
}

export function AtlasMapLibre(props: PropsMotorMapa) {
  const contenedor = useRef<HTMLDivElement>(null)
  const mapa = useRef<MapaGL | null>(null)
  const propsRef = useRef(props)
  propsRef.current = props
  const estiloAplicado = useRef(props.estilo)
  const [listo, setListo] = useState(false)

  /* Creación única del mapa con el estilo guardado. */
  useEffect(() => {
    const el = contenedor.current
    if (!el) return
    const { vistaInicial, onSinRed } = propsRef.current
    const m = new MapaGL({
      container: el,
      style: estiloPor(propsRef.current.estilo),
      center: [vistaInicial.lon, vistaInicial.lat],
      zoom: vistaInicial.zoom,
      attributionControl: { compact: true },
      maxZoom: 17,
      renderWorldCopies: false
    })
    mapa.current = m
    m.addControl(new NavigationControl({ showCompass: false }), 'bottom-right')

    let erroresRed = 0
    let caida = false
    const detectaCaida = (): void => {
      if (caida) return
      erroresRed += 1
      if (erroresRed >= 5) {
        caida = true
        void estiloLocalGeo().then((fallback) => {
          if (!mapa.current) return
          mapa.current.setStyle(fallback)
          onSinRed(true)
          montaDatos(mapa.current, propsRef.current)
        })
      }
    }
    m.on('error', (e) => {
      if (caida) return
      const fuente = (e as { sourceId?: string }).sourceId
      if (
        fuente === undefined ||
        !(fuente.startsWith('lugares') || fuente.startsWith('resaltados') || fuente.startsWith('seleccion'))
      ) {
        detectaCaida()
      }
    })

    let persistirTimer: number | undefined
    m.on('moveend', () => {
      const c = m.getCenter()
      window.clearTimeout(persistirTimer)
      persistirTimer = window.setTimeout(() => {
        propsRef.current.onVista(c.lng, c.lat, m.getZoom())
      }, 700)
    })

    m.on('click', 'pt-puntos', (e: MapLayerMouseEvent) => {
      const id = e.features?.[0]?.properties?.id as string | undefined
      if (!id) return
      const lugar = propsRef.current.lugares.find((l) => l.id === id)
      if (lugar) propsRef.current.onSeleccion(lugar)
      e.originalEvent.preventDefault()
    })
    m.on('click', 'pt-clusters', (e: MapLayerMouseEvent) => {
      const f = m.queryRenderedFeatures(e.point, { layers: ['pt-clusters'] })[0]
      if (!f) return
      const clusterId = (f.properties as { cluster_id?: number }).cluster_id
      const fuente = m.getSource('lugares') as GeoJSONSource | undefined
      if (fuente && clusterId !== undefined) {
        void fuente
          .getClusterExpansionZoom(clusterId)
          .then((z: number) => {
            const c = (f.geometry as Point).coordinates as [number, number]
            m.easeTo({ center: c, zoom: z })
          })
          .catch(() => undefined)
      }
    })
    m.on('click', 'clasicos-puntos', (e: MapLayerMouseEvent) => {
      const nombre = e.features?.[0]?.properties?.nombre as string | undefined
      if (!nombre) return
      const c = propsRef.current.clasicos?.find((x) => x.nombre === nombre)
      if (c) propsRef.current.onSeleccionClasico(c)
    })
    const cursorPuntero = (): void => {
      m.getCanvas().style.cursor = 'pointer'
    }
    const cursorLibre = (): void => {
      m.getCanvas().style.cursor = ''
    }
    m.on('mouseenter', 'pt-puntos', cursorPuntero)
    m.on('mouseleave', 'pt-puntos', cursorLibre)
    m.on('mouseenter', 'pt-clusters', cursorPuntero)
    m.on('mouseleave', 'pt-clusters', cursorLibre)
    m.on('mouseenter', 'clasicos-puntos', cursorPuntero)
    m.on('mouseleave', 'clasicos-puntos', cursorLibre)

    m.on('load', () => {
      setListo(true)
      montaDatos(m, propsRef.current)
    })

    return () => {
      window.clearTimeout(persistirTimer)
      m.remove()
      mapa.current = null
    }
  }, [])

  /* Cambio de estilo instantáneo (sin perder posición). Solo si de verdad
   * cambia; y las capas se re-aplican cuando el estilo NUEVO terminó de
   * cargar (isStyleLoaded), nunca a mitad de carga. */
  useEffect(() => {
    if (!listo || !mapa.current) return
    if (estiloAplicado.current === props.estilo) return
    estiloAplicado.current = props.estilo
    const mm = mapa.current
    mm.setStyle(estiloPor(props.estilo))
    const reaplica = (): void => {
      try {
        if (mm.isStyleLoaded()) {
          montaDatos(mm, propsRef.current)
          return
        }
      } catch {
        // estilo aún cargando: espera al siguiente idle
      }
      mm.once('idle', reaplica)
    }
    mm.once('styledata', reaplica)
  }, [props.estilo, listo])

  /* Datos nuevos (filtro testamento/confirmados) y capas de etiquetas. */
  useEffect(() => {
    if (!listo || !mapa.current) return
    montaDatos(mapa.current, props)
  }, [listo, props.lugares, props.capas])

  /* Resaltados y selección cambian por búsqueda/selección. */
  useEffect(() => {
    if (!listo || !mapa.current) return
    refrescaResaltados(mapa.current, props)
  }, [listo, props.resaltados, props.seleccionId])

  /* Vuelo suave al centro pedido (búsqueda, ficha, recentrar). */
  useEffect(() => {
    if (!listo || !mapa.current || !props.centroDeseado) return
    const { lon, lat, zoom } = props.centroDeseado
    mapa.current.flyTo({ center: [lon, lat], zoom, duration: 700, essential: true })
  }, [listo, props.centroDeseado])

  /* Encuadre de pasajes y regiones. */
  useEffect(() => {
    if (!listo || !mapa.current || !props.ajusteDeseado) return
    const { w, s, e, n } = props.ajusteDeseado
    mapa.current.fitBounds(
      [
        [w, s],
        [e, n]
      ],
      { padding: 60, maxZoom: 10, duration: 700, essential: true }
    )
  }, [listo, props.ajusteDeseado])

  /* Capa «Mundo clásico» (Pleiades): se añade/quita bajo demanda. */
  useEffect(() => {
    if (!listo || !mapa.current) return
    const mm = mapa.current
    const quita = (): void => {
      if (mm.getLayer('clasicos-puntos')) mm.removeLayer('clasicos-puntos')
      if (mm.getSource('clasicos')) mm.removeSource('clasicos')
    }
    if (!props.clasicos) {
      quita()
      return
    }
    const datos: FeatureCollection = {
      type: 'FeatureCollection',
      features: props.clasicos.map((c) => ({
        type: 'Feature',
        properties: { nombre: c.nombre },
        geometry: { type: 'Point', coordinates: [c.lon, c.lat] }
      }))
    }
    const fuente = mm.getSource('clasicos') as GeoJSONSource | undefined
    if (fuente) {
      fuente.setData(datos)
      return
    }
    mm.addSource('clasicos', { type: 'geojson', data: datos })
    mm.addLayer({
      id: 'clasicos-puntos',
      type: 'circle',
      source: 'clasicos',
      paint: {
        'circle-color': '#8a6bb5',
        'circle-radius': 4.5,
        'circle-stroke-width': 0.8,
        'circle-stroke-color': '#fff'
      }
    })
  }, [listo, props.clasicos])

  return <div ref={contenedor} style={{ width: '100%', height: '100%' }} />
}
