import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { join } from 'node:path'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import {
  IPC,
  aiChatSchema,
  chapterRequestSchema,
  coalicionRequestSchema,
  coverageRequestSchema,
  dictCoverageSchema,
  compareRequestSchema,
  dictLookupSchema,
  dictEntriesSchema,
  dictLemmaSchema,
  strongsOccurrencesSchema,
  lexisSearchSchema,
  lexisCollocationsSchema,
  lexisTokensSchema,
  documentCreateSchema,
  documentIdSchema,
  documentSaveSchema,
  fullscreenSchema,
  installModuleSchema,
  licenciaLoginSchema,
  comunidadPublicarSchema,
  comunidadObtenerSchema,
  comunidadLikeSchema,
  comunidadComentarSchema,
  comunidadSeguirSchema,
  oracionPublicarSchema,
  oracionLlamitaSchema,
  oracionResponderSchema,
  oracionComentarSchema,
  oracionComentariosSchema,
  presentationSaveSchema,
  searchRequestSchema,
  settingsPatchSchema,
  suggestSchema,
  checkSpellingSchema,
  uninstallModuleSchema,
  verseRequestSchema,
  zoomSchema,
  type CompareColumn,
  type EngineInfo,
  type Result
} from '@keryx/core'
import { SwordService } from '@keryx/sword'
import { JsonStore } from '@keryx/db'
import { aiChat, aiStatus } from './ai'
import { registerTraductorIpc, precalentarPar, sincronizarDesde, hayMotorLocal } from './traductor'
import { buscarCoalicion } from './coalicion'
import { CHECKOUT_URL } from '@keryx/core/licencia'
import { licencia } from './licencia-puente'
import { comunidadPublicar, comunidadLista, comunidadObtener } from './comunidad'
import { comunidadLike, comunidadComentar, comunidadComentarios, comunidadSeguir, comunidadSeguidores } from './comunidad'
import { oracionPublicar, oracionLista, oracionLlamita, oracionResponder, oracionComentar, oracionComentarios } from './oracion'
import { registrarAtlasIpc } from './atlas'

type Handler = (args: unknown[]) => Promise<unknown> | unknown

let cacheDevocionales: unknown

function rutaDevocionales(): string {
  const candidatos = [
    ...(app.isPackaged
      ? []
      : [
          join(process.cwd(), 'devocionales', 'devocionales.json'),
          join(app.getAppPath(), 'devocionales', 'devocionales.json'),
          join(app.getAppPath(), '..', '..', 'apps', 'desktop', 'devocionales', 'devocionales.json')
        ]),
    join(process.resourcesPath, 'devocionales', 'devocionales.json')
  ]
  for (const candidato of candidatos) {
    if (existsSync(candidato)) return candidato
  }
  return candidatos[candidatos.length - 1]
}

function register(channel: string, handler: Handler): void {
  ipcMain.handle(channel, async (_event, ...args: unknown[]): Promise<Result<unknown>> => {
    try {
      const data = await handler(args)
      return { ok: true, data }
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error)
      }
    }
  })
}

export async function registerIpc(
  dataPath?: string,
  eswordPath?: string,
  bibliotecaPath?: string
): Promise<JsonStore | undefined> {
  const storePath = join(app.getPath('userData'), 'keryx-store.json')
  // La app es para pastores hispanohablantes: SIEMPRE arranca en español.
  // (El locale del sistema la empujaba al inglés — decisión del pastor 2026-12-02.)
  const primerArranque = !existsSync(storePath)
  const store = new JsonStore(storePath)
  if (primerArranque) {
    // Build liviano (Mac, Keryx Lite de Windows) no trae motor neural: el
    // motor por defecto es nube (Google gtx). La Keryx completa de Windows
    // sigue arrancando con el daemon local.
    const motor = !hayMotorLocal() || process.platform === 'darwin' ? 'nube' : 'neural'
    store.setSettings({ uiLocale: 'es', translateLocale: 'es', translateMotor: motor })
    store.flush()
  } else if (!existsSync(join(app.getPath('userData'), 'default-es.hecho'))) {
    /* Migración única: instalações ya abiertas en inglés vuelven a español
     * una sola vez; después la elección del usuario manda. */
    store.setSettings({ uiLocale: 'es', translateLocale: 'es' })
    store.flush()
    try {
      writeFileSync(join(app.getPath('userData'), 'default-es.hecho'), 'ok')
    } catch {
      // sin escritura: se reintentará al próximo arranque
    }
  }
  if (!hayMotorLocal() && store.getSettings().translateMotor === 'neural') {
    /* Build liviano con ajuste viejo "neural": la verdad es que solo puede
     * ir por nube — el toggle ya no existe y el precalentado se apaga. */
    store.setSettings({ translateMotor: 'nube' })
    store.flush()
  }
  const sword = await SwordService.create(dataPath, eswordPath, bibliotecaPath)

  const currentWindow = (): BrowserWindow | null =>
    BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0] ?? null

  registrarAtlasIpc(register, app.getPath('userData'))

  register(IPC.appVersion, () => app.getVersion())
  register(IPC.devocionalesLoad, () => {
    if (!cacheDevocionales) {
      cacheDevocionales = JSON.parse(readFileSync(rutaDevocionales(), 'utf-8'))
    }
    return cacheDevocionales
  })
  register(IPC.appPlatform, () => process.platform)
  register(
    IPC.appEngine,
    (): EngineInfo => ({ kind: sword.providerKind, native: sword.usingNative })
  )

  register(IPC.windowSetFullscreen, (args) => {
    const { value } = fullscreenSchema.parse(args[0] ?? {})
    const window = currentWindow()
    if (!window) return false
    window.setFullScreen(Boolean(value))
    return window.isFullScreen()
  })
  register(IPC.windowIsFullscreen, () => currentWindow()?.isFullScreen() ?? false)
  register(IPC.windowToggleFullscreen, () => {
    const window = currentWindow()
    if (!window) return false
    window.setFullScreen(!window.isFullScreen())
    return window.isFullScreen()
  })
  register(IPC.windowSetZoom, (args) => {
    const { value } = zoomSchema.parse(args[0] ?? {})
    const window = currentWindow()
    if (!window) return 1
    const zoom = value ?? 1
    window.webContents.setZoomFactor(zoom)
    return zoom
  })

  register(IPC.modulesList, () => sword.listLocalModules())
  register(IPC.modulesRefresh, () => sword.listLocalModules())
  register(IPC.modulesRemote, (args) => sword.listRemoteModules(args[0] as string | undefined))
  register(IPC.modulesRepositories, () => sword.repositories())
  register(IPC.modulesSyncRepos, () => sword.repositories())
  register(IPC.modulesInstall, async (args) => {
    const input = installModuleSchema.parse(args[0])
    await sword.installModule(input.name, input.repository)
    return null
  })
  register(IPC.modulesUninstall, async (args) => {
    const input = uninstallModuleSchema.parse(args[0])
    await sword.uninstallModule(input.name)
    return null
  })

  register(IPC.bibleBooks, (args) => sword.getBooks(args[0] as string | undefined))
  register(IPC.bibleChapter, (args) => {
    const req = chapterRequestSchema.parse(args[0])
    return sword.getChapter(req.module, req.book, req.chapter)
  })
  register(IPC.bibleVerse, (args) => {
    const req = verseRequestSchema.parse(args[0])
    return sword.getVerse(req.module, req.book, req.chapter, req.verse)
  })
  register(IPC.bibleCommentaryVerses, (args) => {
    const req = chapterRequestSchema.parse(args[0])
    return sword.commentaryVerses(req.module, req.book, req.chapter)
  })
  register(IPC.bibleCommentaryCoverage, (args) => {
    const req = coverageRequestSchema.parse(args[0])
    return sword.commentaryCoverage(req.book, req.chapter)
  })
  register(IPC.bibleSearch, (args) => {
    const req = searchRequestSchema.parse(args[0])
    return sword.search(req)
  })
  register(IPC.bibleSearchCount, (args) => {
    const req = searchRequestSchema.parse(args[0])
    return sword.searchCount(req)
  })
  register(IPC.bibleSuggest, (args) => {
    const req = suggestSchema.parse(args[0])
    return sword.suggest(req.query, req.module, req.limit)
  })
  register(IPC.bibleCheckSpelling, (args) => {
    const req = checkSpellingSchema.parse(args[0])
    return sword.checkSpelling(req.module, req.words, req.limit)
  })
  register(IPC.bibleCompare, async (args) => {
    const req = compareRequestSchema.parse(args[0])
    const columns: CompareColumn[] = []
    for (const module of req.modules) {
      const verses = await sword.getChapter(module, req.book, req.chapter)
      columns.push({ module, verses })
    }
    return columns
  })

  register(IPC.dictLookup, (args) => {
    const req = dictLookupSchema.parse(args[0])
    return sword.lookupDict(req.module, req.key)
  })
  register(IPC.dictEntries, (args) => {
    const req = dictEntriesSchema.parse(args[0])
    return sword.dictEntries(req.module, req.prefix ?? '')
  })
  register(IPC.dictStrongs, (args) => sword.strongs(String(args[0])))
  register(IPC.dictLemma, (args) => {
    const req = dictLemmaSchema.parse(args[0])
    return sword.lookupLemma(req.module, req.lemma)
  })
  register(IPC.bibleStrongsOccurrences, (args) => {
    const req = strongsOccurrencesSchema.parse(args[0])
    return sword.strongsOccurrences(req.code, req.limit)
  })
  register(IPC.dictCoverage, (args) => {
    const req = dictCoverageSchema.parse(args[0])
    return sword.dictCoverage(req.term)
  })
  register(IPC.lexisSearch, (args) => {
    const req = lexisSearchSchema.parse(args[0])
    return sword.lexisSearch(req)
  })
  register(IPC.lexisCollocations, (args) => {
    const req = lexisCollocationsSchema.parse(args[0])
    return sword.lexisCollocations(req)
  })
  register(IPC.lexisTokens, (args) => {
    const req = lexisTokensSchema.parse(args[0])
    return sword.lexisTokens(req)
  })
  register(IPC.coalicionBuscar, (args) => {
    const req = coalicionRequestSchema.parse(args[0])
    return buscarCoalicion(req)
  })

  register(IPC.documentsList, () => store.listDocuments())
  register(IPC.documentsGet, (args) => {
    const { id } = documentIdSchema.parse(args[0])
    return store.getDocument(id)
  })
  register(IPC.documentsCreate, (args) => {
    const input = documentCreateSchema.parse(args[0])
    return store.createDocument(input)
  })
  register(IPC.documentsSave, (args) => {
    const input = documentSaveSchema.parse(args[0])
    return store.saveDocument(input.id, input.content, input.title)
  })
  register(IPC.documentsRemove, (args) => {
    const { id } = documentIdSchema.parse(args[0])
    store.removeDocument(id)
    return null
  })

  register(IPC.settingsGet, () => store.getSettings())
  register(IPC.settingsSet, (args) => {
    const patch = settingsPatchSchema.parse(args[0])
    const anterior = store.getSettings().translateLocale
    const settings = store.setSettings(patch)
    sincronizarDesde(settings)
    if (patch.translateLocale && patch.translateLocale !== anterior) {
      void precalentarPar(patch.translateLocale)
    }
    return settings
  })

  register(IPC.presentationsSave, async (args) => {
    const input = presentationSaveSchema.parse(args[0])
    const window = currentWindow()
    if (!window) return { saved: false, path: '' }
    const options: Electron.SaveDialogOptions = {
      title: 'Guardar presentación',
      defaultPath: `${input.name.replace(/[\\/:*?"<>|]/g, ' ')}.pptx`,
      filters: [{ name: 'PowerPoint', extensions: ['pptx'] }]
    }
    const chosen = await dialog.showSaveDialog(window, options)
    if (chosen.canceled || !chosen.filePath) return { saved: false, path: '' }
    const payload = input.base64.replace(/^data:[^;]+;base64,/, '')
    await writeFile(chosen.filePath, Buffer.from(payload, 'base64'))
    return { saved: true, path: chosen.filePath }
  })

  register(IPC.aiChat, (args) => {
    const req = aiChatSchema.parse(args[0])
    return aiChat(store.getSettings(), req)
  })
  register(IPC.aiStatus, () => aiStatus(store.getSettings()))

  licencia.iniciarCron()
  register(IPC.licenciaEstado, () => licencia.refrescarSiToca())
  register(IPC.licenciaRefrescar, () => licencia.refrescarSiToca())
  register(IPC.licenciaLogin, (args) => {
    const { email, password } = licenciaLoginSchema.parse(args[0])
    return licencia.iniciar(email, password)
  })
  register(IPC.licenciaSalir, () => {
    licencia.salir()
    return null
  })
  register(IPC.licenciaCheckout, () => {
    if (CHECKOUT_URL) void shell.openExternal(CHECKOUT_URL)
    return null
  })

  register(IPC.comunidadPublicar, (args) => {
    const entrada = comunidadPublicarSchema.parse(args[0])
    return comunidadPublicar(entrada)
  })
  register(IPC.comunidadLista, () => comunidadLista())
  register(IPC.comunidadObtener, (args) => {
    const { id } = comunidadObtenerSchema.parse(args[0])
    return comunidadObtener(id)
  })
  register(IPC.comunidadLike, (args) => {
    const { id } = comunidadLikeSchema.parse(args[0])
    return comunidadLike(id)
  })
  register(IPC.comunidadComentar, (args) => {
    const { id, nombre, texto } = comunidadComentarSchema.parse(args[0])
    return comunidadComentar(id, nombre, texto)
  })
  register(IPC.comunidadComentarios, (args) => {
    const { id } = comunidadLikeSchema.parse(args[0])
    return comunidadComentarios(id)
  })
  register(IPC.comunidadSeguir, (args) => {
    const { autor } = comunidadSeguirSchema.parse(args[0])
    return comunidadSeguir(autor)
  })
  register(IPC.comunidadSeguidores, (args) => {
    const { autor } = comunidadSeguirSchema.parse(args[0])
    return comunidadSeguidores(autor)
  })

  register(IPC.oracionPublicar, (args) => {
    const entrada = oracionPublicarSchema.parse(args[0])
    return oracionPublicar(entrada)
  })
  register(IPC.oracionLista, (args) => {
    const { categoria, modo } = (args?.[0] ?? {}) as { categoria?: string; modo?: string }
    return oracionLista({ categoria, modo })
  })
  register(IPC.oracionLlamita, (args) => {
    const { id } = oracionLlamitaSchema.parse(args[0])
    return oracionLlamita(id)
  })
  register(IPC.oracionResponder, (args) => {
    const { id, respuesta } = oracionResponderSchema.parse(args[0])
    return oracionResponder(id, respuesta)
  })
  register(IPC.oracionComentar, (args) => {
    const { id, nombre, texto } = oracionComentarSchema.parse(args[0])
    return oracionComentar(id, texto, nombre)
  })
  register(IPC.oracionComentarios, (args) => {
    const { id } = oracionComentariosSchema.parse(args[0])
    return oracionComentarios(id)
  })

  registerTraductorIpc(register, () => store.getSettings().translateLocale, () => store.getSettings())

  return store
}
