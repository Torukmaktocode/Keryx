import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { configurarNube, modoNube, partirEnZonas, reiniciarNube, traducirNube, traducirNubeLote } from './traductor-cloud'

const originalFetch = globalThis.fetch

function respuestaJson(datos: unknown, status = 200): Response {
  return new Response(JSON.stringify(datos), {
    status,
    headers: { 'Content-Type': 'application/json' }
  })
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  configurarNube({ motor: 'nube', workerUrl: '' })
  reiniciarNube()
  vi.stubGlobal('fetch', vi.fn())
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  globalThis.fetch = originalFetch
  configurarNube({ motor: 'neural', workerUrl: '' })
  reiniciarNube()
})

describe('cadena de traducción en nube (modo nube, equipos modestos)', () => {
  it('modoNube refleja el ajuste del Sidebar', () => {
    configurarNube({ motor: 'neural' })
    expect(modoNube()).toBe(false)
    configurarNube({ motor: 'nube' })
    expect(modoNube()).toBe(true)
  })

  it('google gtx primero: junta segmentos y no llama a los demás', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      respuestaJson([[['hola mundo', 'hello world', null, null, 10]]])
    )
    const salida = await traducirNube('en', 'es', 'hello world')
    expect(salida).toBe('hola mundo')
    expect(globalThis.fetch).toHaveBeenCalledTimes(1)
  })

  it('429 de google espera el enfriamiento y reintenta una vez', async () => {
    vi.useFakeTimers()
    vi.mocked(globalThis.fetch)
      .mockResolvedValueOnce(new Response('too many', { status: 429 }))
      .mockResolvedValueOnce(respuestaJson([[['hola', 'hello', null, null, 10]]]))
    const promesa = traducirNube('en', 'es', 'hello')
    await vi.advanceTimersByTimeAsync(1_000)
    await vi.advanceTimersByTimeAsync(25_000)
    expect(await promesa).toBe('hola')
    expect(globalThis.fetch).toHaveBeenCalledTimes(2)
    const urlSegunda = String(vi.mocked(globalThis.fetch).mock.calls[1][0])
    expect(urlSegunda).toContain('translate.googleapis.com')
  })

  it('si el reintento también falla cae a MyMemory', async () => {
    vi.useFakeTimers()
    vi.mocked(globalThis.fetch)
      .mockResolvedValueOnce(new Response('too many', { status: 429 }))
      .mockResolvedValueOnce(new Response('too many', { status: 429 }))
      .mockResolvedValueOnce(
        respuestaJson({ responseStatus: 200, responseData: { translatedText: 'hola' } })
      )
    const promesa = traducirNube('en', 'es', 'hello')
    await vi.advanceTimersByTimeAsync(1_000)
    await vi.advanceTimersByTimeAsync(25_000)
    expect(await promesa).toBe('hola')
    const urlTercera = String(vi.mocked(globalThis.fetch).mock.calls[2][0])
    expect(urlTercera).toContain('mymemory')
  })

  it('el worker azure entra cuando google falla y el ajuste lo trae', async () => {
    configurarNube({ motor: 'nube', workerUrl: 'https://keryx.example.workers.dev' })
    vi.mocked(globalThis.fetch)
      .mockResolvedValueOnce(new Response('error', { status: 500 }))
      .mockResolvedValueOnce(respuestaJson({ ok: true, data: { text: 'hola' } }))
    const salida = await traducirNube('en', 'es', 'hello')
    expect(salida).toBe('hola')
    const [url, init] = vi.mocked(globalThis.fetch).mock.calls[1]
    expect(String(url)).toContain('/trad')
    expect(String(url)).toContain('keryx.example.workers.dev')
    expect((init as RequestInit).method).toBe('POST')
  })

  it('respuesta idéntica al original cuenta como fallo: pasa al siguiente', async () => {
    vi.mocked(globalThis.fetch)
      .mockResolvedValueOnce(respuestaJson([[['hello', 'hello', null, null, 10]]]))
      .mockResolvedValueOnce(
        respuestaJson({ responseStatus: 200, responseData: { translatedText: 'hola' } })
      )
    const salida = await traducirNube('en', 'es', 'hello')
    expect(salida).toBe('hola')
  })

  it('MyMemory se salta textos largos y su cuota agotada es fallo', async () => {
    configurarNube({ motor: 'nube', workerUrl: 'https://keryx.example.workers.dev' })
    const largo = 'palabra '.repeat(200)
    vi.mocked(globalThis.fetch).mockResolvedValue(
      respuestaJson({ responseStatus: 200, responseData: { translatedText: 'algo' } })
    )
    await expect(traducirNube('en', 'es', largo)).rejects.toThrow(/no disponible/)
    expect(globalThis.fetch).toHaveBeenCalledTimes(2)

    vi.mocked(globalThis.fetch).mockReset()
    vi.mocked(globalThis.fetch)
      .mockResolvedValueOnce(new Response('error', { status: 500 }))
      .mockResolvedValueOnce(
        respuestaJson({
          responseStatus: 200,
          responseData: { translatedText: 'MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS FOR TODAY' }
        })
      )
    await expect(traducirNube('en', 'es', 'hello')).rejects.toThrow(/no disponible/)
  })

  it('si todo falla lanza error (ok:false), jamás identidad', async () => {
    configurarNube({ motor: 'nube', workerUrl: 'https://keryx.example.workers.dev' })
    vi.mocked(globalThis.fetch).mockRejectedValue(new Error('sin red'))
    await expect(traducirNube('en', 'es', 'hello')).rejects.toThrow(/no disponible/)
    expect(globalThis.fetch).toHaveBeenCalledTimes(3)
  })

  it('partirEnZonas corta por frase completa y reensambla sin perder contenido', () => {
    const frases = Array.from(
      { length: 40 },
      (_, i) => `Esta es la frase numero ${i} del diccionario, con contenido suficiente.`
    )
    const texto = frases.join(' ')
    const zonas = partirEnZonas(texto, 300)
    expect(zonas.length).toBeGreaterThan(1)
    for (const zona of zonas) {
      expect(zona.length).toBeLessThanOrEqual(320)
      expect(zona.length).toBeGreaterThan(90)
    }
    expect(zonas.join(' ')).toBe(texto)
  })

  it('entrada larga del diccionario viaja por zonas: URLs gtx chicas y reensamblado completo', async () => {
    const frases = Array.from(
      { length: 80 },
      (_, i) => `Frase de la entrada numero ${i} sobre la figura de Jesus.`
    )
    const texto = frases.join(' ')
    vi.mocked(globalThis.fetch).mockImplementation(async (input: unknown) => {
      const url = String(input)
      const crudo = url.split('&q=')[1] ?? ''
      const lineas = decodeURIComponent(crudo).split('\n')
      const segmentos = lineas.map((l, i) => [`${l} [trad]${i < lineas.length - 1 ? '\n' : ''}`])
      return respuestaJson([segmentos])
    })
    const salida = await traducirNubeLote('es', 'en', [texto])
    const llamadas = vi.mocked(globalThis.fetch).mock.calls
    expect(llamadas.length).toBeGreaterThan(1)
    for (const llamada of llamadas) {
      expect(String(llamada[0]).length).toBeLessThan(4_000)
    }
    expect(salida[0]).toContain('[trad]')
    // 1 marcador por zona reensamblada (cada zona viaja como una línea gtx)
    const esperadas = partirEnZonas(texto).length
    expect(esperadas).toBeGreaterThan(1)
    expect(salida[0].split(' [trad]').length - 1).toBe(esperadas)
    expect(salida[0]).not.toBe(texto)
  })
})
