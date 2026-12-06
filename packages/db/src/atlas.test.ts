import { describe, expect, it, beforeAll, afterAll } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { AtlasStore } from './atlas'

describe('AtlasStore', () => {
  const dir = mkdtempSync(join(tmpdir(), 'keryx-atlas-'))
  const ruta = join(dir, 'atlas.db')
  const store = new AtlasStore(ruta)

  afterAll(() => {
    store.cerrar()
    rmSync(dir, { recursive: true, force: true })
  })

  it('carga todos los lugares (>640) con el volcado OpenBible + suplemento', () => {
    expect(store.todo().length).toBeGreaterThan(640)
  })

  it('resuelve un lugar por id', () => {
    const jerusalen = store.buscar({ q: 'jerusalen', limite: 3 })
    expect(jerusalen[0].nombreEs).toBe('Jerusalén')
    const det = store.lugar(jerusalen[0].id)
    expect(det?.nombre).toBe('Jerusalem')
    expect(det?.refsParsed.length).toBeGreaterThan(10)
  })

  it('busca por alias español (Mar Muerto ← Salt Sea)', () => {
    const res = store.buscar({ q: 'mar muerto', limite: 3 })
    expect(res.some((r) => r.nombreEs === 'Mar Muerto')).toBe(true)
  })

  it('busca por nombre alternativo (Babylon ← Babilonia)', () => {
    const res = store.buscar({ q: 'babilonia', limite: 5 })
    expect(res[0].nombre).toBe('Babylon')
  })

  it('búsqueda por referencia: Gen 12 trae lugares del capítulo', () => {
    const lgs = store.pasaje('Gen', 12)
    expect(lgs.some((l) => l.nombre === 'Shechem')).toBe(true)
    expect(lgs.some((l) => l.nombre === 'Bethel')).toBe(true)
  })

  it('Act 16 trae filipos', () => {
    const lgs = store.pasaje('Acts', 16)
    expect(lgs.some((l) => l.nombre === 'Philippi')).toBe(true)
  })

  it('cercanos excluye el propio lugar y encuentra Belén a ~9 km', () => {
    const jerusalen = store.buscar({ q: 'jerusalen', limite: 1 })
    const det = store.lugar(jerusalen[0].id)
    const cerca = store.cercanos(det!.lon, det!.lat, { km: 30, limite: 80 })
    expect(cerca.length).toBeGreaterThan(0)
    expect(cerca.every((c) => c.id !== det!.id)).toBe(true)
    expect(cerca.some((c) => c.nombreEs === 'Belén')).toBe(true)
  })

  it('porRegion agrupa por región documentada', () => {
    const galilea = store.porRegion('Galilea')
    expect(galilea.length).toBeGreaterThan(2)
  })

  it('la base persiste: segunda instancia no reconstruye', () => {
    const store2 = new AtlasStore(ruta)
    expect(store2.todo().length).toBe(store.todo().length)
    store2.cerrar()
  })

  beforeAll(() => {
    expect(ruta).toBeTruthy()
  })
})
