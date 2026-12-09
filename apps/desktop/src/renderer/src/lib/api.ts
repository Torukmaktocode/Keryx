import type {
  AiChatRequest,
  AiChatResult,
  AiStatus,
  AppSettings,
  CoalicionItem,
  Document,
  DevocionalesData,
  LexisCollocationsInput,
  LexisSearchInput,
  LexisTokensInput,
  LexisVersoTokens,
  ModuleCoverage,
  Result,
  SearchOptions,
  Verse,
  CompareColumn,
  BookInfo,
  EngineInfo,
  Repository,
  StrongsEntry,
  SwordModule,
  DocumentMeta,
  LenguaEstado,
  GlosarioPar,
  EstadoModelosTraductor,
  SermónComunidadResumen,
  SermónComunidadCompleto,
  OraciónResumen,
  AtlasResultado,
  LugarDetalle
} from '@keryx/core'
import type { EstadoActual, LicenciaError } from '@keryx/core/licencia'

async function unwrap<T>(promise: Promise<Result<T>>): Promise<T> {
  const result = await promise
  if (!result.ok) {
    throw new Error(result.error ?? 'Error desconocido')
  }
  return result.data as T
}

const raw = window.keryx

const CODIGOS_BACKEND = new Set([
  'credenciales',
  'trial_agotado',
  'limite_dispositivos',
  'rate_limit',
  'sesion',
  'formato',
  'sin_acceso',
  'vencida'
])

export const api = {
  devocionales: {
    load: (): Promise<DevocionalesData> => unwrap(raw.devocionales.load())
  },
  engine: (): Promise<EngineInfo> => unwrap(raw.app.engine()),
  version: (): Promise<string> => unwrap(raw.app.version()),
  platform: (): Promise<string> => unwrap(raw.app.platform()),
  window: {
    setFullscreen: (value: boolean): Promise<boolean> => unwrap(raw.window.setFullscreen(value)),
    isFullscreen: (): Promise<boolean> => unwrap(raw.window.isFullscreen()),
    toggleFullscreen: (): Promise<boolean> => unwrap(raw.window.toggleFullscreen()),
    setZoom: (value: number): Promise<number> => unwrap(raw.window.setZoom(value))
  },
  modules: {
    list: (): Promise<SwordModule[]> => unwrap(raw.modules.list()),
    remote: (repository?: string): Promise<SwordModule[]> => unwrap(raw.modules.remote(repository)),
    install: (input: { name: string; repository?: string }): Promise<null> =>
      unwrap(raw.modules.install(input)),
    uninstall: (name: string): Promise<null> => unwrap(raw.modules.uninstall(name)),
    repositories: (): Promise<Repository[]> => unwrap(raw.modules.repositories())
  },
  bible: {
    books: (module?: string): Promise<BookInfo[]> => unwrap(raw.bible.books(module)),
    chapter: (req: { module: string; book: string; chapter: number }): Promise<Verse[]> =>
      unwrap(raw.bible.chapter(req)),
    verse: (req: {
      module: string
      book: string
      chapter: number
      verse: number
    }): Promise<Verse | null> => unwrap(raw.bible.verse(req)),
    commentaryVerses: (req: {
      module: string
      book: string
      chapter: number
    }): Promise<number[]> => unwrap(raw.bible.commentaryVerses(req)),
    commentaryCoverage: (req: { book: string; chapter: number }): Promise<ModuleCoverage[]> =>
      unwrap(raw.bible.commentaryCoverage(req)),
    search: (req: SearchOptions) => unwrap(raw.bible.search(req)),
    searchCount: (req: SearchOptions): Promise<number> => unwrap(raw.bible.searchCount(req)),
    suggest: (req: { query: string; module: string; limit?: number }): Promise<Array<{ word: string; score: number }>> =>
      unwrap(raw.bible.suggest(req)),
    checkSpelling: (
      req: { module: string; words: string[]; limit?: number }
    ): Promise<Array<{ word: string; known: boolean; suggestions: string[] }>> =>
      unwrap(raw.bible.checkSpelling(req)),
    compare: (req: {
      book: string
      chapter: number
      modules: string[]
    }): Promise<CompareColumn[]> => unwrap(raw.bible.compare(req)),
    strongsOccurrences: (req: { code: string; limit?: number }) =>
      unwrap<Array<{ book: string; chapter: number; verse: number; word: string; morphology: string }>>(
        raw.bible.strongsOccurrences(req)
      )
  },
  dict: {
    lookup: (req: { module: string; key: string }): Promise<string | null> =>
      unwrap(raw.dict.lookup(req)),
    entries: (req: { module: string; prefix?: string }): Promise<Array<{ topic: string }>> =>
      unwrap(raw.dict.entries(req)),
    strongs: (key: string): Promise<StrongsEntry | null> => unwrap(raw.dict.strongs(key)),
    coverage: (req: { term: string }): Promise<ModuleCoverage[]> => unwrap(raw.dict.coverage(req)),
    lookupLemma: (req: { module: string; lemma: string }) =>
      unwrap<{ topic: string; definition: string } | null>(raw.dict.lookupLemma(req))
  },
  coalicion: {
    buscar: (req: { consulta: string; limite?: number }): Promise<CoalicionItem[]> =>
      raw.coalicion ? unwrap(raw.coalicion.buscar(req)) : Promise.resolve([])
  },
  lexis: {
    search: (req: LexisSearchInput) =>
      raw.lexis ? unwrap(raw.lexis.search(req)) : Promise.resolve({ total: 0, truncated: false, versos: [], ms: 0 }),
    collocations: (req: LexisCollocationsInput): Promise<Array<{ gloss: string; count: number }>> =>
      raw.lexis ? unwrap(raw.lexis.collocations(req)) : Promise.resolve([]),
    tokens: (req: LexisTokensInput): Promise<LexisVersoTokens[]> =>
      raw.lexis?.tokens ? unwrap(raw.lexis.tokens(req)) : Promise.resolve([])
  },
  documents: {
    list: (): Promise<DocumentMeta[]> => unwrap(raw.documents.list()),
    get: (id: string): Promise<Document | null> => unwrap(raw.documents.get(id)),
    create: (input: {
      title: string
      kind: Document['kind']
      content?: string
    }): Promise<Document> => unwrap(raw.documents.create(input)),
    save: (input: { id: string; content: string; title?: string }): Promise<Document> =>
      unwrap(raw.documents.save(input)),
    remove: (id: string): Promise<null> => unwrap(raw.documents.remove(id))
  },
  settings: {
    get: (): Promise<AppSettings> => unwrap(raw.settings.get()),
    set: (patch: Partial<AppSettings>): Promise<AppSettings> => unwrap(raw.settings.set(patch))
  },
  presentations: {
    save: (input: { name: string; base64: string }): Promise<{ saved: boolean; path: string }> =>
      unwrap(raw.presentations.save(input))
  },
  translate: {
    status: (): Promise<{ available: boolean; pairs: string[] }> => unwrap(raw.translate.status()),
    translate: (req: { source: string; target: string; text: string }): Promise<string> =>
      unwrap(raw.translate.translate(req)),
    batch: (req: { source: string; target: string; items: string[] }): Promise<string[]> =>
      unwrap(raw.translate.batch(req)),
    install: (req: { source: string; target: string }): Promise<string[]> =>
      unwrap(raw.translate.install(req)),
    verso: (
      req: { items: Array<{ lang: string; code: string; cap: number; ver: number }> }
    ): Promise<{ versos: Record<string, string | null>; meta: Record<string, Record<string, string>> }> =>
      unwrap(raw.translate.verso(req)),
    lenguas: (): Promise<LenguaEstado[]> =>
      raw.translate.lenguas ? unwrap(raw.translate.lenguas()) : Promise.resolve([]),
    glosario: (req: { lang: string }): Promise<{ lang: string; pares: GlosarioPar[] }> =>
      raw.translate.glosario
        ? unwrap(raw.translate.glosario(req))
        : Promise.resolve({ lang: req.lang, pares: [] }),
    modelos: (): Promise<EstadoModelosTraductor> =>
      raw.translate.modelos
        ? unwrap(raw.translate.modelos())
        : Promise.resolve({ estado: 'pendiente', archivo: '', descargado: 0, total: 0 }),
    idiomasGtx: (): Promise<Array<{ code: string; nombre: string }>> =>
      raw.translate.idiomasGtx ? unwrap(raw.translate.idiomasGtx()) : Promise.resolve([])
  },
  ai: {
    chat: (req: AiChatRequest): Promise<AiChatResult> => unwrap(raw.ai.chat(req)),
    status: (): Promise<AiStatus> => unwrap(raw.ai.status())
  },
  licencia: {
    estado: (): Promise<EstadoActual> => unwrap(raw.licencia.estado()),    login: async (args: { email: string; password: string }): Promise<EstadoActual | LicenciaError> => {
      const rta: Result<EstadoActual | LicenciaError> = await raw.licencia.login(args)
      if (!rta.ok || !rta.data) return { error: rta.error ?? 'Error desconocido', codigo: 'red' }
      if ('error' in rta.data) {
        return { ...rta.data, codigo: rta.data.codigo && CODIGOS_BACKEND.has(rta.data.codigo) ? rta.data.codigo : 'red' }
      }
      return rta.data
    },
    salir: (): Promise<null> => unwrap(raw.licencia.salir()),
    checkout: (): Promise<null> => unwrap(raw.licencia.checkout()),
    refrescar: (): Promise<EstadoActual> => unwrap(raw.licencia.refrescar())
  },
  comunidad: {
    publicar: async (
      args: {
        titulo: string
        nombre: string
        iglesia: string
        ciudad: string
        pais: string
        contexto: string
        minutos: number
        experiencia?: string
        texto: string
      }
    ): Promise<{ publicado: true } | LicenciaError> => {
      const rta: Result<{ publicado: true } | LicenciaError> = await raw.comunidad.publicar(args)
      if (!rta.ok || !rta.data) return { error: rta.error ?? 'Error desconocido', codigo: 'red' }
      return rta.data
    },
    lista: async (args?: { autor?: string }): Promise<Array<SermónComunidadResumen & { email?: string }> | LicenciaError> => {
      const rta: Result<Array<SermónComunidadResumen & { email?: string }> | LicenciaError> = await raw.comunidad.lista(args)
      if (!rta.ok || !rta.data) return { error: rta.error ?? 'Error desconocido', codigo: 'red' }
      return rta.data
    },
    obtener: async (args: { id: string }): Promise<SermónComunidadCompleto | LicenciaError> => {
      const rta: Result<SermónComunidadCompleto | LicenciaError> = await raw.comunidad.obtener(args)
      if (!rta.ok || !rta.data) return { error: rta.error ?? 'Error desconocido', codigo: 'red' }
      return rta.data
    },
    like: async (args: { id: string }): Promise<{ likes: number; yo_doy_like: boolean } | LicenciaError> => {
      const rta: Result<{ likes: number; yo_doy_like: boolean } | LicenciaError> = await raw.comunidad.like(args)
      if (!rta.ok || !rta.data) return { error: rta.error ?? 'Error desconocido', codigo: 'red' }
      return rta.data
    },
    comentar: async (args: { id: string; nombre: string; texto: string }): Promise<{ comentado: true } | LicenciaError> => {
      const rta: Result<{ comentado: true } | LicenciaError> = await raw.comunidad.comentar(args)
      if (!rta.ok || !rta.data) return { error: rta.error ?? 'Error desconocido', codigo: 'red' }
      return rta.data
    },
    comentarios: async (args: { id: string }): Promise<Array<{ nombre: string; texto: string; creado_at: string }> | LicenciaError> => {
      const rta: Result<Array<{ nombre: string; texto: string; creado_at: string }> | LicenciaError> = await raw.comunidad.comentarios(args)
      if (!rta.ok || !rta.data) return { error: rta.error ?? 'Error desconocido', codigo: 'red' }
      return rta.data
    },
    seguir: async (args: { autor: string }): Promise<{ seguidores: number; siguiendo: boolean } | LicenciaError> => {
      const rta: Result<{ seguidores: number; siguiendo: boolean } | LicenciaError> = await raw.comunidad.seguir(args)
      if (!rta.ok || !rta.data) return { error: rta.error ?? 'Error desconocido', codigo: 'red' }
      return rta.data
    },
    seguidores: async (args: { autor: string }): Promise<{ seguidores: number; yo_sigo: boolean } | LicenciaError> => {
      const rta: Result<{ seguidores: number; yo_sigo: boolean } | LicenciaError> = await raw.comunidad.seguidores(args)
      if (!rta.ok || !rta.data) return { error: rta.error ?? 'Error desconocido', codigo: 'red' }
      return rta.data
    }
  },
  oracion: {
    publicar: async (args: { nombre: string; pais: string; peticion: string; categoria?: string }): Promise<{ publicado: true } | LicenciaError> => {
      const rta: Result<{ publicado: true } | LicenciaError> = await raw.oracion.publicar(args)
      if (!rta.ok || !rta.data) return { error: rta.error ?? 'Error desconocido', codigo: 'red' }
      return rta.data
    },
    lista: async (args?: { categoria?: string; modo?: string }): Promise<OraciónResumen[] | LicenciaError> => {
      const rta: Result<OraciónResumen[] | LicenciaError> = await raw.oracion.lista(args)
      if (!rta.ok || !rta.data) return { error: rta.error ?? 'Error desconocido', codigo: 'red' }
      return rta.data
    },
    llamita: async (args: { id: string }): Promise<{ orando: number; yo_oro: boolean } | LicenciaError> => {
      const rta: Result<{ orando: number; yo_oro: boolean } | LicenciaError> = await raw.oracion.llamita(args)
      if (!rta.ok || !rta.data) return { error: rta.error ?? 'Error desconocido', codigo: 'red' }
      return rta.data
    },
    responder: async (args: { id: string; respuesta: string }): Promise<{ respondida: true } | LicenciaError> => {
      const rta: Result<{ respondida: true } | LicenciaError> = await raw.oracion.responder(args)
      if (!rta.ok || !rta.data) return { error: rta.error ?? 'Error desconocido', codigo: 'red' }
      return rta.data
    },
    comentar: async (args: { id: string; nombre?: string; texto: string }): Promise<{ comentado: true } | LicenciaError> => {
      if (!raw.oracion.comentar) return { error: 'actualiza la app', codigo: 'red' }
      const rta: Result<{ comentado: true } | LicenciaError> = await raw.oracion.comentar(args)
      if (!rta.ok || !rta.data) return { error: rta.error ?? 'Error desconocido', codigo: 'red' }
      return rta.data
    },
    comentarios: async (args: { id: string }): Promise<Array<{ nombre: string; texto: string; creado_at: string }> | LicenciaError> => {
      if (!raw.oracion.comentarios) return { error: 'actualiza la app', codigo: 'red' }
      const rta: Result<Array<{ nombre: string; texto: string; creado_at: string }> | LicenciaError> = await raw.oracion.comentarios(args)
      if (!rta.ok || !rta.data) return { error: rta.error ?? 'Error desconocido', codigo: 'red' }
      return rta.data
    }
  },
  atlas: {
    todo: async (req?: { testamento?: 'all' | 'ot' | 'nt'; soloConfirmados?: boolean }): Promise<LugarDetalle[]> =>
      unwrap(raw.atlas.todo(req ?? {})),
    buscar: async (req: { q: string; testamento?: 'all' | 'ot' | 'nt'; limite?: number }): Promise<AtlasResultado[]> =>
      unwrap(raw.atlas.buscar(req)),
    lugar: async (id: string): Promise<LugarDetalle | null> => unwrap(raw.atlas.lugar({ id })),
    pasaje: async (libro: string, capitulo?: number): Promise<LugarDetalle[]> =>
      unwrap(raw.atlas.pasaje({ libro, capitulo })),
    cercanos: async (req: { id?: string; lon?: number; lat?: number; km?: number; limite?: number }): Promise<AtlasResultado[]> =>
      unwrap(raw.atlas.cercanos(req)),
    region: async (region: string): Promise<AtlasResultado[]> => unwrap(raw.atlas.region({ region }))
  }
}
