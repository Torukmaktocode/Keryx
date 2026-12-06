import { describe, expect, it } from 'vitest'
import {
  construyeLugares,
  normaliza,
  parseRefCode,
  distanciaKm,
  aResultado,
  type LugarDetalle
} from './atlas-indice'
import { ATLAS_EXTRA } from './atlas-extra'
import { ATLAS_ES } from './atlas-es'

describe('parseRefCode', () => {
  it('parsea refs de OpenBible con ordinal', () => {
    expect(parseRefCode('2 Kgs 5:12')).toEqual({ libro: '2Kgs', capitulo: 5, versiculo: 12 })
    expect(parseRefCode('1 Chr 6:74')).toEqual({ libro: '1Chr', capitulo: 6, versiculo: 74 })
  })

  it('parsea refs sin ordinal y códigos cortos', () => {
    expect(parseRefCode('Josh 15:44')).toEqual({ libro: 'Josh', capitulo: 15, versiculo: 44 })
    expect(parseRefCode('Sng 4:8')).toEqual({ libro: 'Song', capitulo: 4, versiculo: 8 })
    expect(parseRefCode('Ps 60:1')).toEqual({ libro: 'Ps', capitulo: 60, versiculo: 1 })
  })

  it('rechaza tokens desconocidos', () => {
    expect(parseRefCode('Foo 1:2')).toBeNull()
    expect(parseRefCode('Josh 15')).toBeNull()
  })
})

describe('construyeLugares', () => {
  const lugares = construyeLugares()

  it('funde extras + OpenBible (más de 640 lugares)', () => {
    expect(lugares.length).toBeGreaterThan(640)
  })

  it('los extras aparecen con metadatos curados', () => {
    const jerico = lugares.find((l) => l.nombre === 'Jericho')
    expect(jerico?.nombreEs).toBe('Jericó')
    expect(jerico?.tipo).toBe('city')
    expect(jerico?.region).toBe('Valle del Jordán')
    expect(jerico?.fuente).toContain('curado')
  })

  it('los famosos ausentes de OpenBible existen (Jerusalén NT completo)', () => {
    for (const nombre of ['Jericho', 'Bethlehem', 'Nazareth', 'Sea of Galilee', 'Ephesus', 'Antioch', 'Corinth', 'Rome', 'Damascus', 'Babylon']) {
      expect(lugares.some((l) => l.nombre === nombre)).toBe(true)
    }
  })

  it('ids únicos', () => {
    const ids = new Set(lugares.map((l) => l.id))
    expect(ids.size).toBe(lugares.length)
  })

  it('sin coordenadas inventadas en OpenBible: los extras usan solo las declaradas', () => {
    expect(ATLAS_EXTRA.every((e) => e.lat !== 0 && e.lon !== 0)).toBe(true)
  })

  it('certeza derivada: aproximada solo si OpenBible la marca probable', () => {
    const probable = lugares.find((l) => l.id === 'Alush0')
    if (probable) {
      expect(probable.certeza).toBe('aproximada')
      expect(probable.probable).toBe(true)
    }
    const extra = lugares.find((l) => l.nombre === 'Jericho') as LugarDetalle
    expect(extra.certeza).toBe('aceptada')
  })

  it('discutidas marcadas (Emmaus, Ur, Bethsaida)', () => {
    for (const nombre of ['Emmaus', 'Ur', 'Bethsaida']) {
      expect(lugares.find((l) => l.nombre === nombre)?.certeza).toBe('discutida')
    }
  })

  it('metadatos ES cubren los famosos', () => {
    for (const k of ['Jerusalem', 'Jordan', 'Salt Sea', 'Mount Sinai', 'Nineveh']) {
      expect(ATLAS_ES[k]?.es).toBeTruthy()
    }
  })
})

describe('aResultado', () => {
  it('expone peso y ref principal', () => {
    const l = construyeLugares().find((x) => x.nombre === 'Jericho')!
    const r = aResultado(l)
    expect(r.nombreEs).toBe('Jericó')
    expect(r.peso).toBeGreaterThan(2)
    expect(r.refPrincipal).toBe(l.refs[0])
  })
})

describe('normaliza', () => {
  it('quita acentos y mayúsculas', () => {
    expect(normaliza('Jerusalén')).toBe('jerusalen')
    expect(normaliza('Éfeso')).toBe('efeso')
  })
})

describe('distanciaKm', () => {
  it('Jerusalén–Belén ~9 km', () => {
    const d = distanciaKm(35.2349, 31.7774, 35.2024, 31.7054)
    expect(d).toBeGreaterThan(5)
    expect(d).toBeLessThan(12)
  })
})
