/* IPC del Atlas Bíblico: SQLite en userData + búsqueda en memoria. */

import { join } from 'node:path'
import {
  IPC,
  atlasTodoSchema,
  atlasSearchSchema,
  atlasPlaceSchema,
  atlasPasajeSchema,
  atlasCercanosSchema,
  atlasRegionSchema
} from '@keryx/core'
import { AtlasStore } from '@keryx/db'

type Handler = (args: unknown[]) => Promise<unknown> | unknown

export function registrarAtlasIpc(
  register: (channel: string, handler: Handler) => void,
  userDataPath: string
): void {
  let store: AtlasStore | null = null
  const db = (): AtlasStore => {
    if (!store) store = new AtlasStore(join(userDataPath, 'atlas.db'))
    return store
  }

  register(IPC.atlasTodo, ([entrada]) => {
    const req = atlasTodoSchema.parse(entrada)
    return db().todo(req)
  })
  register(IPC.atlasSearch, ([entrada]) => {
    const req = atlasSearchSchema.parse(entrada)
    return db().buscar(req)
  })
  register(IPC.atlasPlace, ([entrada]) => {
    const req = atlasPlaceSchema.parse(entrada)
    return db().lugar(req.id)
  })
  register(IPC.atlasPasaje, ([entrada]) => {
    const req = atlasPasajeSchema.parse(entrada)
    return db().pasaje(req.libro, req.capitulo)
  })
  register(IPC.atlasCercanos, ([entrada]) => {
    const req = atlasCercanosSchema.parse(entrada)
    let lon = req.lon
    let lat = req.lat
    if ((lon === undefined || lat === undefined) && req.id) {
      const base = db().lugar(req.id)
      if (!base) throw new Error('Lugar no encontrado')
      lon = base.lon
      lat = base.lat
    }
    if (lon === undefined || lat === undefined) throw new Error('Coordenadas requeridas')
    return db().cercanos(lon, lat, { km: req.km, limite: req.limite })
  })
  register(IPC.atlasRegion, ([entrada]) => {
    const req = atlasRegionSchema.parse(entrada)
    return db().porRegion(req.region)
  })
}
