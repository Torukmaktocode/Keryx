import { contextBridge, ipcRenderer } from 'electron'
import { IPC } from '@keryx/core/channels'
import type { KeryxApi } from '@keryx/core/api'

const invoke = <T>(channel: string, ...args: unknown[]): Promise<T> =>
  ipcRenderer.invoke(channel, ...args) as Promise<T>

const api: KeryxApi = {
  devocionales: {
    load: () => invoke(IPC.devocionalesLoad)
  },
  app: {
    version: () => invoke(IPC.appVersion),
    platform: () => invoke(IPC.appPlatform),
    engine: () => invoke(IPC.appEngine)
  },
  window: {
    setFullscreen: (value) => invoke(IPC.windowSetFullscreen, { value }),
    isFullscreen: () => invoke(IPC.windowIsFullscreen),
    toggleFullscreen: () => invoke(IPC.windowToggleFullscreen),
    setZoom: (value) => invoke(IPC.windowSetZoom, { value })
  },
  modules: {
    list: () => invoke(IPC.modulesList),
    remote: (repository) => invoke(IPC.modulesRemote, repository),
    refresh: () => invoke(IPC.modulesRefresh),
    install: (input) => invoke(IPC.modulesInstall, input),
    uninstall: (name) => invoke(IPC.modulesUninstall, { name }),
    repositories: () => invoke(IPC.modulesRepositories),
    syncRepositories: () => invoke(IPC.modulesSyncRepos)
  },
  bible: {
    books: (module) => invoke(IPC.bibleBooks, module),
    chapter: (req) => invoke(IPC.bibleChapter, req),
    verse: (req) => invoke(IPC.bibleVerse, req),
    commentaryVerses: (req) => invoke(IPC.bibleCommentaryVerses, req),
    commentaryCoverage: (req) => invoke(IPC.bibleCommentaryCoverage, req),
    search: (req) => invoke(IPC.bibleSearch, req),
    searchCount: (req) => invoke(IPC.bibleSearchCount, req),
    suggest: (req) => invoke(IPC.bibleSuggest, req),
    checkSpelling: (req) => invoke(IPC.bibleCheckSpelling, req),
    compare: (req) => invoke(IPC.bibleCompare, req),
    strongsOccurrences: (req) => invoke(IPC.bibleStrongsOccurrences, req)
  },
  dict: {
    lookup: (req) => invoke(IPC.dictLookup, req),
    entries: (req) => invoke(IPC.dictEntries, req),
    strongs: (key) => invoke(IPC.dictStrongs, key),
    coverage: (req) => invoke(IPC.dictCoverage, req),
    lookupLemma: (req) => invoke(IPC.dictLemma, req)
  },
  coalicion: {
    buscar: (req) => invoke(IPC.coalicionBuscar, req)
  },
  lexis: {
    search: (req) => invoke(IPC.lexisSearch, req),
    collocations: (req) => invoke(IPC.lexisCollocations, req),
    tokens: (req) => invoke(IPC.lexisTokens, req)
  },
  documents: {
    list: () => invoke(IPC.documentsList),
    get: (id) => invoke(IPC.documentsGet, { id }),
    create: (input) => invoke(IPC.documentsCreate, input),
    save: (input) => invoke(IPC.documentsSave, input),
    remove: (id) => invoke(IPC.documentsRemove, { id })
  },
  settings: {
    get: () => invoke(IPC.settingsGet),
    set: (patch) => invoke(IPC.settingsSet, patch)
  },
  presentations: {
    save: (input) => invoke(IPC.presentationsSave, input)
  },
  translate: {
    status: () => invoke(IPC.translateStatus),
    translate: (req) => invoke(IPC.translateRequest, req),
    batch: (req) => invoke(IPC.translateBatch, req),
    install: (req) => invoke(IPC.translateInstall, req),
    verso: (req) => invoke(IPC.versoBatch, req),
    lenguas: () => invoke(IPC.translateLenguas),
    glosario: (req) => invoke(IPC.translateGlosario, req),
    modelos: () => invoke(IPC.modelosEstado),
    idiomasGtx: () => invoke(IPC.idiomasGtx)
  },
  ai: {
    chat: (req) => invoke(IPC.aiChat, req),
    status: () => invoke(IPC.aiStatus)
  },
  licencia: {
    estado: () => invoke(IPC.licenciaEstado),
    login: (args) => invoke(IPC.licenciaLogin, args),
    salir: () => invoke(IPC.licenciaSalir),
    checkout: () => invoke(IPC.licenciaCheckout),
    refrescar: () => invoke(IPC.licenciaRefrescar)
  },
  comunidad: {
    publicar: (args) => invoke(IPC.comunidadPublicar, args),
    lista: (args) => invoke(IPC.comunidadLista, args),
    obtener: (args) => invoke(IPC.comunidadObtener, args),
    like: (args) => invoke(IPC.comunidadLike, args),
    comentar: (args) => invoke(IPC.comunidadComentar, args),
    comentarios: (args) => invoke(IPC.comunidadComentarios, args),
    seguir: (args) => invoke(IPC.comunidadSeguir, args),
    seguidores: (args) => invoke(IPC.comunidadSeguidores, args)
  },
  oracion: {
    publicar: (args) => invoke(IPC.oracionPublicar, args),
    lista: (args) => invoke(IPC.oracionLista, args),
    llamita: (args) => invoke(IPC.oracionLlamita, args),
    responder: (args) => invoke(IPC.oracionResponder, args),
    comentar: (args) => invoke(IPC.oracionComentar, args),
    comentarios: (args) => invoke(IPC.oracionComentarios, args)
  },
  atlas: {
    todo: (req) => invoke(IPC.atlasTodo, req ?? {}),
    buscar: (req) => invoke(IPC.atlasSearch, req),
    lugar: (req) => invoke(IPC.atlasPlace, req),
    pasaje: (req) => invoke(IPC.atlasPasaje, req),
    cercanos: (req) => invoke(IPC.atlasCercanos, req),
    region: (req) => invoke(IPC.atlasRegion, req)
  }
}

if (process.contextIsolated) {
  contextBridge.exposeInMainWorld('keryx', api)
} else {
  ;(window as unknown as { keryx: KeryxApi }).keryx = api
}
