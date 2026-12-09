// @vitest-environment jsdom
import { describe, expect, it, vi, beforeAll } from 'vitest'
import { runCreator, composeSermonSkeleton, assembleSermon, locatePassageByTokens, queryTokensOf, codeCritic } from './creator'
import type { AssistantContext } from './assistant'
import type { AppSettings, SwordModule } from '@keryx/core'

const state = { chat: vi.fn<(req: unknown) => Promise<{ text: string; role: string }>>() }

vi.mock('./api', () => ({
  api: {
    bible: {
      chapter: vi.fn(async () => [{ verse: 16, text: 'amor y unigenito' }]),
      verse: vi.fn(async () => ({ verse: 16, text: 'Comentario anclado del verso.' })),
      commentaryCoverage: vi.fn(async () => [{ module: 'Comentario Real', hits: 3 }]),
      search: vi.fn(async () => []),
      strongsOccurrences: vi.fn(async () => []),
      books: vi.fn(async () => []),
      compare: vi.fn(async () => [])
    },
    dict: {
      lookup: vi.fn(async () => null),
      strongs: vi.fn(async () => null),
      coverage: vi.fn(async () => []),
      lookupLemma: vi.fn(async () => null)
    },
    coalicion: {
      buscar: vi.fn(async () => [])
    },
    ai: {
      chat: (req: unknown) => state.chat(req)
    }
  }
}))

const modules: SwordModule[] = [
  { name: 'Reina Valera 1960 con Strong', description: '', category: 'Bible', lang: 'es', driver: '', encoding: '', version: '', installed: true, source: 'local' },
  { name: 'Comentario Real', description: '', category: 'Commentary', lang: 'es', driver: '', encoding: '', version: '', installed: true, source: 'local' }
]

beforeAll(() => {
  state.chat.mockReset()
})

function mkCtx(overrides: { deepSermon?: boolean; aiEnabled?: boolean }): AssistantContext {
  const settings = {
    priorityModules: [],
    aiEnabled: overrides.aiEnabled ?? true,
    deepSermon: overrides.deepSermon ?? false,
    locale: 'es'
  } as unknown as AppSettings
  return { modules, locale: 'es', settings } as unknown as AssistantContext
}

describe('localizador por texto (puntaje multi-palabra)', () => {
  it('la frase real gana sobre palabras sueltas', async () => {
    const search = async (query: string) => {
      if (query === 'hablar') {
        return [{ module: 'RV60', book: 'Gen', chapter: 11, verse: 6, text: '…nada les impedira que hayan concebido hablar…' }]
      }
      return [{ module: 'RV60', book: 'Mark', chapter: 5, verse: 41, text: 'Tomando la mano de la niña, le dijo: Talita, cumi; que traducido es: Niña, a ti te digo, levantate.' }]
    }
    const hint = await locatePassageByTokens(
      queryTokensOf('hablar sobre tomó la mano de la niña y le dijo talita cumi'),
      'RV60',
      search
    )
    expect(hint?.book).toBe('Mark')
    expect(hint?.chapter).toBe(5)
    expect(hint?.verse).toBe(41)
  })

  it('sin tokens utiles no explota', async () => {
    expect(await locatePassageByTokens([], 'RV60', async () => [])).toBeUndefined()
  })
})

describe('esqueleto + ensamble (codigo primero)', () => {
  it('el esqueleto trae texto, puntos, evidencia y marcadores de voz', async () => {
    const scaffold: Parameters<typeof composeSermonSkeleton>[2] = {
      section: 'Juan 3:16',
      chars: 1000,
      citations: [],
      query: 'Juan 3:16',
      sections: [
        { kind: 'texto', title: 'Juan 3', entries: ['16 Por que de tal manera amó Dios...'] },
        { kind: 'bosquejo', title: 'Bosquejo', entries: ['1. La fuente del amor', '2. La extensión del amor'] },
        { kind: 'comentario', title: 'Comentario', entries: ['[Comentario Real] Dios amó...'] }
      ]
    } as never
    const skeleton = composeSermonSkeleton('crearsermon', 'Juan 3:16', scaffold, { name: 'Predicador' } as never)
    expect(skeleton).toContain('## Gancho')
    expect(skeleton).toContain('[[GANCHO]]')
    expect(skeleton).toContain('## Gran idea')
    expect(skeleton).toContain('. La fuente del amor')
  })

  it('assembleSermon nunca deja marcadores y usa fallbacks deterministas', () => {
    const out = assembleSermon('X [[GANCHO]] Y [[PUENTE 1]] Z [[ORACION]] W', { bridges: [] }, 'Juan 3:16')
    expect(out).not.toContain('[[')
    expect(out.length).toBeGreaterThan(40)
  })

  it('modo pro: 1 llamada; el codigo arma el esqueleto y la IA solo pone la voz', async () => {
    state.chat = vi.fn(async () => ({
      text: `==GANCHO==\nMirad el asombro: lo que veremos hoy cambia la semana. ${'camina con el texto. '.repeat(20)}\n==INTRO==\nAbramos el pasaje con calma.\n==ORACION==\nSeñor, guíanos.`,
      role: 'assistant'
    })) as unknown as typeof state.chat
    const result = await runCreator(mkCtx({}), 'crearsermon', 'Juan 3:16', 'escudero')
    expect(state.chat).toHaveBeenCalledTimes(1)
    expect(result.aiUsed).toBe(true)
    expect(result.markdown).toContain('Mirad el asombro')
    expect(result.markdown).toContain('cambia la semana')
    expect(result.markdown).toContain('## Gran idea')
    expect(result.markdown).toContain('## Fuentes ancladas')
    expect(result.markdown).not.toContain('[[')
  })

  it('modo pro: redaccion completa con cierre y fuentes', async () => {
    state.chat = vi.fn(async () => ({
      text: '## Introducción\n«Primeramente» el texto.\n## Frase para meditar\nY para concluir.\n«Y para concluir…»\n«Y para concluir...»\n## Cierre del sermón\nBenedicción\n## Oración final\nSuya es la gloria.',
      role: 'assistant'
    })) as unknown as typeof state.chat
    const result = await runCreator(mkCtx({}), 'crearsermon', 'Marcos 5:41', 'escudero')
    expect(result.markdown).toContain('## Introducción')
    expect(result.markdown).toContain('«Primeramente')
    expect(result.markdown).toContain('## Frase para meditar')
    expect(result.markdown).toContain('Y para concluir')
    expect(result.markdown).toContain('«Y para concluir…»')
    expect(result.markdown).toContain('## Cierre del sermón')
    expect(result.markdown).toContain('Benedicción')
    expect(result.markdown).toContain('## Oración final')
  })

  it('IA apagada: esqueleto completo con fallbacks, hasta 0 llamadas', async () => {
    const chat = vi.fn(() => {
      throw new Error('no')
    })
    state.chat = chat as unknown as typeof state.chat
    const result = await runCreator(mkCtx({ aiEnabled: false }), 'crearsermon', 'Juan 3:16', 'escudero')
    expect(result.aiUsed).toBe(false)
    expect(chat).not.toHaveBeenCalled()
    expect(result.markdown).toContain('## El mensaje')
    expect(result.markdown).not.toContain('[[')
  })

  it('deepSermon on: 2 llamadas (borrador + final) y usa la final (modo calidad)', async () => {
    state.chat = vi.fn(async () => ({ text: 'FINAL\n\n## Sección', role: 'assistant' })) as unknown as typeof state.chat
    const result = await runCreator(mkCtx({ deepSermon: true }), 'crearsermon', 'Romanos 8:28', 'escudero')
    expect(state.chat).toHaveBeenCalledTimes(2)
    expect(result.aiUsed).toBe(true)
    expect(result.markdown).toContain('## Sección')
  })

  it('deepSermon: si la final falla, fallback local completo', async () => {
    let calls = 0
    state.chat = vi.fn(() => {
      calls += 1
      if (calls === 2) throw new Error('fallo de red')
      return Promise.resolve({ text: 'borrador', role: 'assistant' })
    }) as unknown as typeof state.chat
    const result = await runCreator(mkCtx({ deepSermon: true }), 'crearsermon', 'Juan 3:16', 'escudero')
    expect(calls).toBe(2)
    expect(result.aiUsed).toBe(false)
    expect(result.markdown).toContain('## ')
  })
})

describe('codeCritic (critico de codigo, 0 tokens)', () => {
  const dossier = {
    query: 'Juan 3',
    section: null,
    sections: [{ kind: 'strongs', title: 'Palabras', entries: ['**G4205**: amovalo (amovalo): el texto del modulo con G4205 anclado.'] }],
    citations: [],
    chars: 100
  } as unknown as Parameters<typeof codeCritic>[1]

  it('detecta Strong inventados (no anclados en el dosier)', () => {
    const verdict = codeCritic('## Texto\nG9999 es sospechoso y G4205 esta bien.', dossier)
    expect(verdict.severe.join(' ')).toContain('G9999')
    expect(verdict.severe.join(' ')).not.toContain('G4205')
  })

  it('no dispara severos cuando todo esta anclado', () => {
    const verdict = codeCritic('## Texto base\nG4205 ok.', dossier)
    expect(verdict.severe).toHaveLength(0)
  })
})
