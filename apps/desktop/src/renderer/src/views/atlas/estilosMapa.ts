/* Estilos de mapa y utilidades GeoJSON del Keryx Atlas (motor MapLibre).
 * Los estilos raster usan proveedores con uso atribuido (Esri, OpenTopoMap);
 * el minimalista usa el estilo vectorial público de OpenFreeMap (CC0).
 * Sin internet, el mapa cae a la capa Natural Earth 50m embebida. */

import type { StyleSpecification, LayerSpecification } from 'maplibre-gl'
import type { Feature, FeatureCollection, LineString, Polygon } from 'geojson'
import type { LugarDetalle } from '@keryx/core'

export type EstiloMapa = 'clasico' | 'relieve' | 'satelite' | 'minimalista'

export interface CapasAtlas {
  etiquetas: boolean
  probables: boolean
  clasicos: boolean
}

export const ATRIBUCION_ATLAS =
  'Lugares: OpenBible.info (CC BY) + datos curados · Mapa: © Esri / © OpenStreetMap contributors © CARTO'

const teselas = (url: string): string[] => [url]

export function estiloClasico(): StyleSpecification {
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      terreno: {
        type: 'raster',
        tiles: teselas(
          'https://server.arcgisonline.com/ArcGIS/rest/services/World_Shaded_Relief/MapServer/tile/{z}/{y}/{x}'
        ),
        tileSize: 256,
        maxzoom: 13,
        attribution: ATRIBUCION_ATLAS
      }
    },
    layers: [
      { id: 'fondo', type: 'background', paint: { 'background-color': '#f0e7d3' } },
      { id: 'terreno', type: 'raster', source: 'terreno', paint: { 'raster-opacity': 0.85 } }
    ]
  }
}

export function estiloRelieve(): StyleSpecification {
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      relieve: {
        type: 'raster',
        tiles: teselas(
          'https://server.arcgisonline.com/ArcGIS/rest/services/Elevation/World_Hillshade/MapServer/tile/{z}/{y}/{x}'
        ),
        tileSize: 256,
        maxzoom: 16,
        attribution: ATRIBUCION_ATLAS
      }
    },
    layers: [
      { id: 'fondo', type: 'background', paint: { 'background-color': '#e8e2d2' } },
      { id: 'relieve', type: 'raster', source: 'relieve' }
    ]
  }
}

export function estiloSatelite(): StyleSpecification {
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      satelite: {
        type: 'raster',
        tiles: teselas(
          'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
        ),
        tileSize: 256,
        maxzoom: 17,
        attribution: ATRIBUCION_ATLAS
      }
    },
    layers: [
      { id: 'fondo', type: 'background', paint: { 'background-color': '#20242a' } },
      { id: 'satelite', type: 'raster', source: 'satelite' }
    ]
  }
}

export function estiloMinimalista(): StyleSpecification {
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      claro: {
        type: 'raster',
        tiles: teselas(
          'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}'
        ),
        tileSize: 256,
        maxzoom: 16,
        attribution: ATRIBUCION_ATLAS
      }
    },
    layers: [
      { id: 'fondo', type: 'background', paint: { 'background-color': '#f5f4f0' } },
      { id: 'claro', type: 'raster', source: 'claro', paint: { 'raster-opacity': 0.95 } }
    ]
  }
}

/** Estilo de emergencia sin red: Natural Earth 50m embebida en el bundle. */
export async function estiloLocalGeo(): Promise<StyleSpecification> {
  const { ATLAS_TIERRA, ATLAS_LAGOS, ATLAS_RIOS } = await import('@keryx/core/atlas-base')
  const poligono = (anillos: number[][][]): FeatureCollection =>
    ({
      type: 'FeatureCollection',
      features: anillos.map((anillo) => ({
        type: 'Feature',
        properties: {},
        geometry: { type: 'Polygon', coordinates: [anillo] } as Polygon
      })) as Feature[]
    }) as FeatureCollection
  const tierra = poligono(ATLAS_TIERRA)
  const lagos = poligono(ATLAS_LAGOS)
  const rios = ({
    type: 'FeatureCollection',
    features: ATLAS_RIOS.map((anillo) => ({
      type: 'Feature',
      properties: {},
      geometry: { type: 'LineString', coordinates: anillo } as LineString
    })) as Feature[]
  }) as FeatureCollection
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      tierra: { type: 'geojson', data: tierra },
      lagos: { type: 'geojson', data: lagos },
      rios: { type: 'geojson', data: rios }
    },
    layers: [
      { id: 'fondo', type: 'background', paint: { 'background-color': '#d7e4ec' } },
      {
        id: 'tierra',
        type: 'fill',
        source: 'tierra',
        paint: { 'fill-color': '#f4edda', 'fill-outline-color': '#d8cdb0' }
      },
      {
        id: 'lagos',
        type: 'fill',
        source: 'lagos',
        paint: { 'fill-color': '#d7e4ec', 'fill-outline-color': '#b6cdd9' }
      },
      {
        id: 'rios',
        type: 'line',
        source: 'rios',
        paint: { 'line-color': '#b6cdd9', 'line-width': 1.1 }
      }
    ]
  }
}

export function lugaresAGeoJSON(lugares: LugarDetalle[]): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: lugares.map((l) => ({
      type: 'Feature',
      properties: {
        id: l.id,
        nombreEs: l.nombreEs,
        nombre: l.nombre,
        tipo: l.tipo,
        certeza: l.certeza,
        peso: l.refs.length
      },
      geometry: { type: 'Point', coordinates: [l.lon, l.lat] }
    }))
  }
}

/** Capas de puntos + etiquetas compartidas por los estilos raster. */
export function capasPuntos(): LayerSpecification[] {
  return [
    {
      id: 'pt-clusters',
      type: 'circle',
      source: 'lugares',
      filter: ['has', 'point_count'],
      paint: {
        'circle-color': 'rgba(180, 83, 31, 0.82)',
        'circle-radius': [
          'step',
          ['get', 'point_count'],
          12,
          25,
          16,
          80,
          20
        ],
        'circle-stroke-width': 1.5,
        'circle-stroke-color': '#fff'
      }
    },
    {
      id: 'pt-clusters-texto',
      type: 'symbol',
      source: 'lugares',
      filter: ['has', 'point_count'],
      layout: {
        'text-field': ['get', 'point_count_abbreviated'],
        'text-size': 11,
        'text-font': ['Noto Sans Regular']
      },
      paint: { 'text-color': '#fff' }
    },
    {
      id: 'pt-puntos',
      type: 'circle',
      source: 'lugares',
      filter: ['!', ['has', 'point_count']],
      paint: {
        'circle-color': [
          'match',
          ['get', 'certeza'],
          'aproximada',
          '#c9a08a',
          'discutida',
          '#c9a08a',
          '#b4531f'
        ],
        'circle-radius': [
          'interpolate',
          ['linear'],
          ['zoom'],
          4,
          3.2,
          9,
          4.8,
          13,
          6.2
        ],
        'circle-stroke-width': 1,
        'circle-stroke-color': '#fff'
      }
    },
    {
      id: 'pt-resaltados',
      type: 'circle',
      source: 'resaltados',
      paint: {
        'circle-color': '#d4a017',
        'circle-radius': 6.5,
        'circle-stroke-width': 2,
        'circle-stroke-color': '#fff'
      }
    },
    {
      id: 'pt-seleccion',
      type: 'circle',
      source: 'seleccion',
      paint: {
        'circle-color': '#b4531f',
        'circle-radius': 7.5,
        'circle-stroke-width': 2.5,
        'circle-stroke-color': '#d4a017'
      }
    },
    {
      id: 'pt-etiquetas-aguas',
      type: 'symbol',
      source: 'lugares',
      minzoom: 4,
      filter: ['all', ['!', ['has', 'point_count']], ['match', ['get', 'tipo'], ['river', 'sea', 'lake'], true, false]],
      layout: {
        'text-field': ['get', 'nombreEs'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 5, 9, 9, 10.5, 13, 11.5],
        'text-font': ['Noto Sans Regular'],
        'text-offset': [0, -1.1],
        'text-anchor': 'bottom',
        'text-optional': true,
        'text-padding': 2,
        'text-allow-overlap': false,
        'text-letter-spacing': 0.05
      },
      paint: {
        'text-color': '#2f5d7c',
        'text-halo-color': '#ffffff',
        'text-halo-width': 1.6
      }
    },
    {
      id: 'pt-etiquetas-mayor',
      type: 'symbol',
      source: 'lugares',
      minzoom: 4.5,
      filter: [
        'all',
        ['!', ['has', 'point_count']],
        ['>=', ['get', 'peso'], 5],
        ['match', ['get', 'tipo'], ['river', 'sea', 'lake'], false, true]
      ],
      layout: {
        'text-field': ['get', 'nombreEs'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 5, 9, 9, 11, 13, 12.5],
        'text-font': ['Noto Sans Regular'],
        'text-offset': [0, -1.1],
        'text-anchor': 'bottom',
        'text-optional': true,
        'text-padding': 2,
        'text-allow-overlap': false
      },
      paint: {
        'text-color': '#2d1a0e',
        'text-halo-color': '#ffffff',
        'text-halo-width': 1.8
      }
    },
    {
      id: 'pt-etiquetas-menor',
      type: 'symbol',
      source: 'lugares',
      minzoom: 8,
      filter: [
        'all',
        ['!', ['has', 'point_count']],
        ['<', ['get', 'peso'], 5],
        ['match', ['get', 'tipo'], ['river', 'sea', 'lake'], false, true]
      ],
      layout: {
        'text-field': ['get', 'nombreEs'],
        'text-size': 10,
        'text-font': ['Noto Sans Regular'],
        'text-offset': [0, -1.1],
        'text-anchor': 'bottom',
        'text-optional': true,
        'text-padding': 2,
        'text-allow-overlap': false
      },
      paint: {
        'text-color': '#6b4a2f',
        'text-halo-color': '#ffffff',
        'text-halo-width': 1.2
      }
    }
  ]
}
