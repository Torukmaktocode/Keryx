import type {
  AiChatRequest,
  AiChatResult,
  AiStatus,
  AppSettings,
  BookInfo,
  Document,
  DocumentMeta,
  ModuleCoverage,
  Repository,
  Result,
  SearchOptions,
  SearchResult,
  StrongsEntry,
  SwordModule,
  Verse
} from './types'
import type { EstadoActual, LicenciaError } from './licencia'
import type { SermónComunidadCompleto, SermónComunidadResumen, OraciónResumen, ComentarioComunidad } from './types'
import type {
  AtlasCercanosInput,
  AtlasPasajeInput,
  AtlasPlaceInput,
  AtlasRegionInput,
  AtlasSearchInput,
  AtlasTodoInput,
  CoalicionItem,
  CoalicionRequest,
  GlosarioPar,
  GlosarioRequest,
  LexisCollocationsInput,
  LexisSearchInput,
  LexisTokensInput,
  LenguaEstado,
  PresentationSaveInput,
  TranslateBatchInput,
  TranslatePairInput,
  TranslateRequestInput,
  VersoBatchInput
} from './schemas'
import type { AtlasResultado, LugarDetalle } from './atlas-indice'
import type { LexisSearchResult, LexisVersoTokens } from './types'

export interface EngineInfo {
  kind: 'native' | 'local' | 'demo'
  native: boolean
}

export interface CompareColumn {
  module: string
  verses: Verse[]
}

export interface PresentationSaveResult {
  saved: boolean
  path: string
}

/** Devocionales diarios ya traducidos (en/es/pt) y empaquetados con la app. */
export type DevTexto = Record<string, string | null>
export type DevLista = Record<string, string[]>
export interface DevSeccion {
  versiculo: DevTexto
  ref: DevTexto | null
  cuerpo: DevLista
}
export interface DevCttDia {
  titulo: DevTexto
  plan: DevTexto | null
  cuerpo: DevLista
}
export interface DevLibro {
  titulo: DevTexto
  autor: DevTexto
  dias: Record<string, Record<string, unknown>>
}
export interface DevocionalesData {
  generado: string
  idiomas: string[]
  libros: { mye: DevLibro; ctt: DevLibro }
}

export interface TranslateStatusResult {
  available: boolean
  pairs: string[]
}

export interface EstadoModelosTraductor {
  estado: 'completo' | 'descargando' | 'pendiente' | 'error'
  archivo: string
  descargado: number
  total: number
  error?: string
}

export interface KeryxApi {
  devocionales: {
    load(): Promise<Result<DevocionalesData>>
  }
  app: {
    version(): Promise<Result<string>>
    platform(): Promise<Result<string>>
    engine(): Promise<Result<EngineInfo>>
  }
  window: {
    setFullscreen(value: boolean): Promise<Result<boolean>>
    isFullscreen(): Promise<Result<boolean>>
    toggleFullscreen(): Promise<Result<boolean>>
    setZoom(value: number): Promise<Result<number>>
  }
  modules: {
    list(): Promise<Result<SwordModule[]>>
    remote(repository?: string): Promise<Result<SwordModule[]>>
    refresh(): Promise<Result<SwordModule[]>>
    install(input: { name: string; repository?: string }): Promise<Result<null>>
    uninstall(name: string): Promise<Result<null>>
    repositories(): Promise<Result<Repository[]>>
    syncRepositories(): Promise<Result<Repository[]>>
  }
  bible: {
    books(module?: string): Promise<Result<BookInfo[]>>
    chapter(req: { module: string; book: string; chapter: number }): Promise<Result<Verse[]>>
    verse(req: {
      module: string
      book: string
      chapter: number
      verse: number
    }): Promise<Result<Verse | null>>
    commentaryVerses(req: { module: string; book: string; chapter: number }): Promise<Result<number[]>>
    commentaryCoverage(req: { book: string; chapter: number }): Promise<Result<ModuleCoverage[]>>
    search(req: SearchOptions): Promise<Result<SearchResult[]>>
    searchCount(req: SearchOptions): Promise<Result<number>>
    suggest(req: { query: string; module: string; limit?: number }): Promise<Result<Array<{ word: string; score: number }>>>
    checkSpelling(req: {
      module: string
      words: string[]
      limit?: number
    }): Promise<Result<Array<{ word: string; known: boolean; suggestions: string[] }>>>
    compare(req: {
      book: string
      chapter: number
      modules: string[]
    }): Promise<Result<CompareColumn[]>>
    strongsOccurrences(req: {
      code: string
      limit?: number
    }): Promise<Result<Array<{ book: string; chapter: number; verse: number; word: string; morphology: string }>>>
  }
  dict: {
    lookup(req: { module: string; key: string }): Promise<Result<string | null>>
    entries(req: { module: string; prefix?: string }): Promise<Result<Array<{ topic: string }>>>
    strongs(key: string): Promise<Result<StrongsEntry | null>>
    coverage(req: { term: string }): Promise<Result<ModuleCoverage[]>>
    lookupLemma(req: { module: string; lemma: string }): Promise<Result<{ topic: string; definition: string } | null>>
  }
  coalicion: {
    buscar(req: CoalicionRequest): Promise<Result<CoalicionItem[]>>
  }
  lexis: {
    search(req: LexisSearchInput): Promise<Result<LexisSearchResult>>
    collocations(req: LexisCollocationsInput): Promise<Result<Array<{ gloss: string; count: number }>>>
    tokens(req: LexisTokensInput): Promise<Result<LexisVersoTokens[]>>
  }
  documents: {
    list(): Promise<Result<DocumentMeta[]>>
    get(id: string): Promise<Result<Document | null>>
    create(input: {
      title: string
      kind: Document['kind']
      content?: string
    }): Promise<Result<Document>>
    save(input: { id: string; content: string; title?: string }): Promise<Result<Document>>
    remove(id: string): Promise<Result<null>>
  }
  settings: {
    get(): Promise<Result<AppSettings>>
    set(patch: Partial<AppSettings>): Promise<Result<AppSettings>>
  }
  presentations: {
    save(input: PresentationSaveInput): Promise<Result<PresentationSaveResult>>
  }
  translate: {
    status(): Promise<Result<TranslateStatusResult>>
    translate(req: TranslateRequestInput): Promise<Result<string>>
    batch(req: TranslateBatchInput): Promise<Result<string[]>>
    install(req: TranslatePairInput): Promise<Result<string[]>>
    verso(req: VersoBatchInput): Promise<Result<{
      versos: Record<string, string | null>
      meta: Record<string, Record<string, string>>
    }>>
    lenguas(): Promise<Result<LenguaEstado[]>>
    glosario(req: GlosarioRequest): Promise<Result<{ lang: string; pares: GlosarioPar[] }>>
    modelos(): Promise<Result<EstadoModelosTraductor>>
    idiomasGtx(): Promise<Result<Array<{ code: string; nombre: string }>>>
  }
  ai: {
    chat(req: AiChatRequest): Promise<Result<AiChatResult>>
    status(): Promise<Result<AiStatus>>
  }
  atlas: {
    todo(req: AtlasTodoInput): Promise<Result<LugarDetalle[]>>
    buscar(req: AtlasSearchInput): Promise<Result<AtlasResultado[]>>
    lugar(req: AtlasPlaceInput): Promise<Result<LugarDetalle | null>>
    pasaje(req: AtlasPasajeInput): Promise<Result<LugarDetalle[]>>
    cercanos(req: AtlasCercanosInput): Promise<Result<AtlasResultado[]>>
    region(req: AtlasRegionInput): Promise<Result<AtlasResultado[]>>
  }
  licencia: {
    estado(): Promise<Result<EstadoActual>>
    login(args: { email: string; password: string }): Promise<Result<EstadoActual | LicenciaError>>
    salir(): Promise<Result<null>>
    checkout(): Promise<Result<null>>
    refrescar(): Promise<Result<EstadoActual>>
  }
  comunidad: {
    publicar(args: {
      titulo: string
      nombre: string
      iglesia: string
      ciudad: string
      pais: string
      categoria?: string
      contexto: string
      minutos: number
      experiencia?: string
      texto: string
    }): Promise<Result<{ publicado: true } | LicenciaError>>
    lista(args?: { autor?: string }): Promise<Result<Array<SermónComunidadResumen & { email?: string }> | LicenciaError>>
    obtener(args: { id: string }): Promise<Result<SermónComunidadCompleto | LicenciaError>>
    like(args: { id: string }): Promise<Result<{ likes: number; yo_doy_like: boolean } | LicenciaError>>
    comentar(args: { id: string; nombre: string; texto: string }): Promise<Result<{ comentado: true } | LicenciaError>>
    comentarios(args: { id: string }): Promise<Result<Array<ComentarioComunidad> | LicenciaError>>
    seguir(args: { autor: string }): Promise<Result<{ seguidores: number; siguiendo: boolean } | LicenciaError>>
    seguidores(args: { autor: string }): Promise<Result<{ seguidores: number; yo_sigo: boolean } | LicenciaError>>
  }
  oracion: {
    publicar(args: { nombre: string; pais: string; peticion: string; categoria?: string }): Promise<Result<{ publicado: true } | LicenciaError>>
    lista(args?: { categoria?: string; modo?: string }): Promise<Result<OraciónResumen[] | LicenciaError>>
    llamita(args: { id: string }): Promise<Result<{ orando: number; yo_oro: boolean } | LicenciaError>>
    responder(args: { id: string; respuesta: string }): Promise<Result<{ respondida: true } | LicenciaError>>
    comentar(args: { id: string; nombre?: string; texto: string }): Promise<Result<{ comentado: true } | LicenciaError>>
    comentarios(args: { id: string }): Promise<Result<Array<{ nombre: string; texto: string; creado_at: string }> | LicenciaError>>
  }
}
