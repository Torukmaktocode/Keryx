import { create } from 'zustand'
import {
  DEFAULT_SETTINGS,
  type AppSettings,
  type CustomTemplate,
  type EngineInfo,
  type StudyLayout,
  type SwordModule
} from '@keryx/core'
import { api } from '../lib/api'
import { annotateProfiles } from '../lib/modules'
import type { SermonDocument } from '../lib/sermonEngine'
import type { StudyTarget } from '../components/CitationPanel'

function preferirBibliaBase(modulos: SwordModule[]): SwordModule | undefined {
  const biblias = modulos.filter((m) => m.category === 'Bible')
  // Lectura humana: español limpia > español con Strong > inglesas.
  // (El dosier mantiene su propia jerarquía — Strong primero — para extraer
  // claves G/H del verso; el Lector sirve para leer sin ruido de markup.)
  const puntaje = (m: SwordModule): number =>
    ((m.lang || '').toLowerCase().startsWith('es') ? 0 : 4) +
    (/strong/i.test(m.name) ? 2 : 0)
  return [...biblias].sort((a, b) => puntaje(a) - puntaje(b) || a.name.localeCompare(b.name))[0]
}

export type View =
  | 'home'
  | 'reader'
  | 'study'
  | 'search'
  | 'lexis'
  | 'atlas'
  | 'library'
  | 'write'
  | 'templates'
  | 'assistant'
  | 'inspiration'
  | 'oracion'
  | 'modules'
  | 'presentaciones'
  | 'settings'

interface AppState {
  view: View
  ready: boolean
  error: string | null
  engine: EngineInfo | null
  settings: AppSettings
  modules: SwordModule[]
  selectedModule: string
  activeDocumentId: string | null
  toast: string | null
  fullscreen: boolean
  sidebarHidden: boolean
  version: string
  navBook: string
  navChapter: number
  navVerse: number | null
  /** Historial de navegación del Lector (atrás/adelante, solo libro+capítulo). */
  navBack: Array<{ book: string; chapter: number }>
  navForward: Array<{ book: string; chapter: number }>
  /** AST del sermón listo para presentación (vía «Enviar a presentación»). */
  presentationDoc: SermonDocument | null
  /** Cita anclada pendiente de abrir en Estudio (módulo + entrada). */
  studyTarget: StudyTarget | null
  openStudyTarget: (target: StudyTarget) => void
  clearStudyTarget: () => void
  setView: (view: View) => void
  setSelectedModule: (name: string) => void
  setActiveDocumentId: (id: string | null) => void
  notify: (message: string | null) => void
  setFullscreen: (value: boolean) => void
  toggleFullscreen: () => Promise<void>
  setSidebarHidden: (value: boolean) => void
  toggleSidebar: () => Promise<void>
  setNav: (book: string, chapter: number, verse?: number) => void
  navGoBack: () => void
  navGoForward: () => void
  bootstrap: () => Promise<void>
  refreshModules: () => Promise<void>
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>
  /** Parchea settings.study (layout del modo Estudio) sin reemplazar el array entero. */
  updateStudy: (patch: Partial<StudyLayout>) => Promise<void>
  saveCustomTemplate: (template: CustomTemplate) => Promise<void>
  removeCustomTemplate: (id: string) => Promise<void>
  togglePriority: (name: string) => Promise<void>
  sendToWriting: (block: string, title?: string) => Promise<void>
  sendToPresentation: (doc: SermonDocument) => void
}

export const useAppStore = create<AppState>((set, get) => ({
  view: 'home',
  ready: false,
  error: null,
  engine: null,
  settings: DEFAULT_SETTINGS,
  modules: [],
  selectedModule: '',
  activeDocumentId: null,
  toast: null,
  fullscreen: false,
  sidebarHidden: false,
  version: '0.1.0',
  navBook: 'John',
  navChapter: 3,
  navVerse: null,
  navBack: [],
  navForward: [],
  presentationDoc: null,
  studyTarget: null,

  openStudyTarget: (target) => {
    set({ studyTarget: target, view: 'study' })
  },

  clearStudyTarget: () => set({ studyTarget: null }),

  setView: (view) => set({ view }),
  setSelectedModule: (selectedModule) => set({ selectedModule }),
  setActiveDocumentId: (activeDocumentId) => set({ activeDocumentId }),
  notify: (toast) => set({ toast }),
  setNav: (navBook, navChapter, navVerse) => {
    const { navBook: prevBook, navChapter: prevChapter, navBack } = get()
    const cambio = navBook !== prevBook || navChapter !== prevChapter
    const nuevaPila = cambio
      ? [...navBack.slice(-49), { book: prevBook, chapter: prevChapter }]
      : navBack
    set({ navBook, navChapter, navVerse: navVerse ?? null, navBack: nuevaPila, navForward: cambio ? [] : get().navForward })
    if (cambio) {
      void api.settings.set({ lastRead: { book: navBook, chapter: navChapter } }).catch(() => undefined)
    }
  },

  navGoBack: () => {
    const { navBack, navForward, navBook, navChapter } = get()
    const previo = navBack.at(-1)
    if (!previo) return
    set({
      navBook: previo.book,
      navChapter: previo.chapter,
      navVerse: null,
      navBack: navBack.slice(0, -1),
      navForward: [...navForward.slice(-49), { book: navBook, chapter: navChapter }]
    })
  },

  navGoForward: () => {
    const { navBack, navForward, navBook, navChapter } = get()
    const siguiente = navForward.at(-1)
    if (!siguiente) return
    set({
      navBook: siguiente.book,
      navChapter: siguiente.chapter,
      navVerse: null,
      navForward: navForward.slice(0, -1),
      navBack: [...navBack.slice(-49), { book: navBook, chapter: navChapter }]
    })
  },
  setFullscreen: (fullscreen) => set({ fullscreen }),

  toggleFullscreen: async () => {
    try {
      const value = await api.window.toggleFullscreen()
      set({ fullscreen: value })
    } catch {
      // ignorar: entorno sin control de ventana
    }
  },

  toggleSidebar: async () => {
    const next = !get().sidebarHidden
    set({ sidebarHidden: next })
    try {
      const settings = await api.settings.set({ sidebarHidden: next })
      set({ settings })
    } catch {
      // persistencia opcional
    }
  },

  setSidebarHidden: (value) => set({ sidebarHidden: value }),

  bootstrap: async () => {
    try {
      const [engine, settings, modules, version] = await Promise.all([
        api.engine(),
        api.settings.get(),
        api.modules.list(),
        api.version().catch(() => '0.1.0')
      ])
      const annotated = annotateProfiles(modules)
      const bibliaBase = preferirBibliaBase(annotated)
      const ultima = settings.lastRead
      set({
        engine,
        settings,
        modules: annotated,
        selectedModule: get().selectedModule || bibliaBase?.name || modules[0]?.name || '',
        sidebarHidden: settings.sidebarHidden ?? false,
        navBook: ultima?.book && annotated.some((m) => m.category === 'Bible') ? ultima.book : get().navBook,
        navChapter: ultima?.chapter && ultima.chapter > 0 ? ultima.chapter : get().navChapter,
        version,
        ready: true
      })
    } catch (error) {
      set({
        error: error instanceof Error ? error.message : String(error),
        ready: true
      })
    }
  },

  refreshModules: async () => {
    const modules = annotateProfiles(await api.modules.list())
    set({ modules })
  },

  updateSettings: async (patch) => {
    const settings = await api.settings.set(patch)
    set({ settings })
  },

  updateStudy: async (patch) => {
    const settings = await api.settings.set({ study: { ...get().settings.study, ...patch } })
    set({ settings })
  },

  saveCustomTemplate: async (template) => {
    const current = get().settings.templates?.custom ?? []
    const next = [...current.filter((item) => item.id !== template.id), template]
    const settings = await api.settings.set({ templates: { custom: next } })
    set({ settings })
  },

  removeCustomTemplate: async (id) => {
    const current = get().settings.templates?.custom ?? []
    const next = current.filter((item) => item.id !== id)
    const settings = await api.settings.set({ templates: { custom: next } })
    set({ settings })
  },

  togglePriority: async (name) => {
    const current = get().settings.priorityModules
    const next = current.includes(name)
      ? current.filter((item) => item !== name)
      : [...current, name]
    const settings = await api.settings.set({ priorityModules: next })
    set({ settings })
  },

  sendToWriting: async (block, title = 'Estudio') => {
    const id = get().activeDocumentId
    if (id) {
      const doc = await api.documents.get(id)
      if (doc) {
        await api.documents.save({ id, content: `${doc.content}\n\n${block}` })
        set({ view: 'write' })
        get().notify('Enviado al editor')
        return
      }
    }
    const doc = await api.documents.create({ title, kind: 'study', content: block })
    set({ activeDocumentId: doc.id, view: 'write' })
    get().notify('Enviado al editor')
  },

  sendToPresentation: (doc) => {
    set({ presentationDoc: doc, view: 'presentaciones' })
    get().notify('Enviado a presentación')
  }
}))
