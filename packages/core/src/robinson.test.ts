import { describe, expect, it } from 'vitest'
import { cumpleRasgo, etiquetasMorfologia, parseMorfologia } from '../src/robinson'

describe('parser Robinson griego', () => {
  it('parsea formato con guiones (Interlineal NA)', () => {
    const m = parseMorfologia('V-AAI-3S')
    expect(m.pos).toBe('verbo')
    expect(m.rasgos).toEqual(['aoristo', 'activo', 'indicativo', '3.ª persona', 'singular'])
  })

  it('parsea formato empaquetado (RV60 Strong)', () => {
    const m = parseMorfologia('VAAI3S')
    expect(m.pos).toBe('verbo')
    expect(m.rasgos).toEqual(['aoristo', 'activo', 'indicativo', '3.ª persona', 'singular'])
  })

  it('parsea sustantivo con caso/numero/genero', () => {
    const m = parseMorfologia('N-NSM')
    expect(m.pos).toBe('sustantivo')
    expect(m.rasgos).toEqual(['nominativo', 'singular', 'masculino'])
  })

  it('parsea articulo T y demostrativo del texto strong', () => {
    expect(parseMorfologia('T-NSM').pos).toBe('articulo')
    expect(parseMorfologia('DASM').pos).toBe('articulo')
    expect(parseMorfologia('DASM').rasgos).toEqual(['acusativo', 'singular', 'masculino'])
  })

  it('parsea pronombre reflexivo RP-GSM', () => {
    const m = parseMorfologia('RP-GSM')
    expect(m.pos).toBe('pronombre')
    expect(m.rasgos).toContain('genitivo')
  })

  it('conectores sin rasgos (C, CONJ, B)', () => {
    expect(parseMorfologia('C').pos).toBe('conjuncion')
    expect(parseMorfologia('CONJ').pos).toBe('conjuncion')
    expect(parseMorfologia('B').pos).toBe('adverbio')
  })

  it('participio con caso/genero/numero (VPAP-SNM)', () => {
    const m = parseMorfologia('VPAP-SNM')
    expect(m.pos).toBe('verbo')
    expect(m.rasgos).toEqual(['presente', 'activo', 'participio', 'singular', 'nominativo', 'masculino'])
  })
})

describe('parser hebreo e-Sword', () => {
  it('verbo perfecto VqAsSM3', () => {
    const m = parseMorfologia('VqAsSM3')
    expect(m.idioma).toBe('hebreo')
    expect(m.pos).toBe('verbo')
    expect(m.rasgos).toContain('perfecto')
    expect(m.rasgos).toContain('singular')
    expect(m.rasgos).toContain('masculino')
    expect(m.rasgos).toContain('3.ª persona')
  })

  it('sustantivo NPDSMN (propio)', () => {
    const m = parseMorfologia('NPDSMN')
    expect(m.idioma).toBe('hebreo')
    expect(m.pos).toBe('sustantivo')
  })

  it('sustantivo NCcSFC (comun, constructo, femenino)', () => {
    const m = parseMorfologia('NCcSFC')
    expect(m.idioma).toBe('hebreo')
    expect(m.rasgos).toContain('femenino')
    expect(m.rasgos).toContain('constructo')
  })
})

describe('cumpleRasgo (motor de busqueda Lexis)', () => {
  it('imperativo M del formato e-Sword: VPAM2P cumple', () => {
    expect(cumpleRasgo('VPAM2P', 'imperativo')).toBe(true)
    expect(cumpleRasgo('VPAM2P', 'presente')).toBe(true)
    expect(cumpleRasgo('VPAM2P', 'indicativo')).toBe(false)
  })

  it('aoristo subjuntivo medio: VAMS3S cumple', () => {
    expect(cumpleRasgo('VAMS3S', 'aoristo')).toBe(true)
    expect(cumpleRasgo('VAMS3S', 'subjuntivo')).toBe(true)
    expect(cumpleRasgo('VAMS3S', 'medio')).toBe(true)
    expect(cumpleRasgo('VAMS3S', 'imperativo')).toBe(false)
  })

  it('casa por genero y caso', () => {
    expect(cumpleRasgo('NASM', 'masculino')).toBe(true)
    expect(cumpleRasgo('NASM', 'acusativo')).toBe(true)
    expect(cumpleRasgo('NASM', 'femenino')).toBe(false)
  })

  it('acepta persona como digito', () => {
    expect(cumpleRasgo('VPPsSM3', '3')).toBe(true)
    expect(cumpleRasgo('VqAsSM3', '3')).toBe(true)
  })

  it('no confunde Strong con morfologia', () => {
    expect(parseMorfologia('G2443').pos).toBe('')
    expect(parseMorfologia('H430').pos).toBe('')
  })
})

describe('etiquetasMorfologia (ficha de la UI)', () => {
  it('devuelve pos + rasgos legibles', () => {
    expect(etiquetasMorfologia('VAAI3S')).toEqual([
      'verbo',
      'aoristo',
      'activo',
      'indicativo',
      '3.ª persona',
      'singular'
    ])
  })
})
