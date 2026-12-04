import { describe, expect, it } from 'vitest'
import { textoLimpio } from './texto'

describe('textoLimpio (tuberia unica de texto)', () => {
  it('decodifica entidades Latin-1, griegas y numericas', () => {
    expect(textoLimpio('&aacute;&ntilde;&Ccedil;')).toBe('áñÇ')
    expect(textoLimpio('&#x1F600;')).toBe('😀')
    expect(textoLimpio('&alpha;&omega;')).toBe('αω')
  })

  it('elimina etiquetas y colapsa espacios', () => {
    expect(textoLimpio('<p>  Hola   mundo </p>')).toBe('Hola mundo')
  })

  it('NUNCA deja mojibake (U+FFFD) ni entidades sin decodificar', () => {
    const sucio = '<p>tabern&aacute;culo \uFFFD\uFFFD Mateo 9:2</p>'
    const limpio = textoLimpio(sucio)
    expect(limpio).not.toMatch(/\uFFFD/)
    expect(limpio).not.toMatch(/&[a-zA-Z]+;/)
    expect(limpio).toBe('tabernáculo · Mateo 9:2')
  })

  it('preserva el ampersand literal', () => {
    expect(textoLimpio('Dios &amp; hombre')).toBe('Dios & hombre')
  })
})
