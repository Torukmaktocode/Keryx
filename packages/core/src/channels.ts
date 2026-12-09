export const IPC = {
  appVersion: 'app:version',
  appPlatform: 'app:platform',
  appEngine: 'app:engine',

  windowSetFullscreen: 'window:set-fullscreen',
  windowIsFullscreen: 'window:is-fullscreen',
  windowToggleFullscreen: 'window:toggle-fullscreen',
  windowSetZoom: 'window:set-zoom',

  modulesList: 'modules:list',
  modulesRemote: 'modules:remote',
  modulesRefresh: 'modules:refresh',
  modulesInstall: 'modules:install',
  modulesUninstall: 'modules:uninstall',
  modulesRepositories: 'modules:repositories',
  modulesSyncRepos: 'modules:sync-repos',

  bibleBooks: 'bible:books',
  bibleChapter: 'bible:chapter',
  bibleVerse: 'bible:verse',
  bibleCommentaryVerses: 'bible:commentary-verses',
  bibleCommentaryCoverage: 'bible:commentary-coverage',
  bibleSearch: 'bible:search',
  bibleSearchCount: 'bible:search-count',
  bibleSuggest: 'bible:suggest',
  bibleCheckSpelling: 'bible:check-spelling',
  bibleCompare: 'bible:compare',

  dictLookup: 'dict:lookup',
  dictEntries: 'dict:entries',
  dictStrongs: 'dict:strongs',
  dictCoverage: 'dict:coverage',
  dictLemma: 'dict:lemma',
  coalicionBuscar: 'coalicion:buscar',
  bibleStrongsOccurrences: 'bible:strongs-occurrences',

  lexisSearch: 'lexis:search',
  lexisCollocations: 'lexis:collocations',
  lexisTokens: 'lexis:tokens',

  atlasTodo: 'atlas:todo',
  atlasSearch: 'atlas:search',
  atlasPlace: 'atlas:place',
  atlasPasaje: 'atlas:pasaje',
  atlasCercanos: 'atlas:cercanos',
  atlasRegion: 'atlas:region',

  documentsList: 'documents:list',
  documentsGet: 'documents:get',
  documentsSave: 'documents:save',
  documentsCreate: 'documents:create',
  documentsRemove: 'documents:remove',

  settingsGet: 'settings:get',
  settingsSet: 'settings:set',

  presentationsSave: 'presentations:save',

  devocionalesLoad: 'devocionales:load',

  translateStatus: 'translate:status',
  translateRequest: 'translate:translate',
  translateBatch: 'translate:batch',
  translateInstall: 'translate:install',
  versoBatch: 'translate:verso-batch',
  translateLenguas: 'translate:lenguas',
  translateGlosario: 'translate:glosario',
  modelosEstado: 'translate:modelos-estado',
  idiomasGtx: 'translate:idiomas-gtx',

  aiChat: 'ai:chat',
  aiStatus: 'ai:status',

  licenciaEstado: 'licencia:estado',
  licenciaLogin: 'licencia:login',
  licenciaSalir: 'licencia:salir',
  licenciaCheckout: 'licencia:checkout',
  licenciaRefrescar: 'licencia:refrescar',

  comunidadPublicar: 'comunidad:publicar',
  comunidadLista: 'comunidad:lista',
  comunidadObtener: 'comunidad:obtener',
  comunidadLike: 'comunidad:like',
  comunidadComentar: 'comunidad:comentar',
  comunidadComentarios: 'comunidad:comentarios',
  comunidadSeguir: 'comunidad:seguir',
  comunidadSeguidores: 'comunidad:seguidores',

  oracionPublicar: 'oracion:publicar',
  oracionLista: 'oracion:lista',
  oracionLlamita: 'oracion:llamita',
  oracionResponder: 'oracion:responder',
  oracionComentar: 'oracion:comentar',
  oracionComentarios: 'oracion:comentarios'
} as const

export type IpcChannel = (typeof IPC)[keyof typeof IPC]
