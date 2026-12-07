import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactNode
} from 'react'

import { useI18n, type TranslationKey } from '@keryx/i18n'
import {
  STUDY_TEMPLATES,
  bookName,
  CANONICAL_BOOKS,
  type ModuleCoverage,
  type SearchResult,
  type StudyLayout,
  type StudyPaneKind,
  type SwordModule,
  type Verse
} from '@keryx/core'
import { api } from '../lib/api'
import { languageRank } from '../lib/languages'
import { parseReference } from '../lib/reference'
import { useAppStore } from '../store/appStore'
import { HermeneuticPanel } from '../components/HermeneuticPanel'
import { PaneShell } from '../components/PaneShell'
import { PaneSplitter } from '../components/PaneSplitter'
import { CommentaryAccordion } from '../components/CommentaryAccordion'
import { ExegesisCard } from '../components/ExegesisCard'
import { TextoTraducido } from '../components/TextoTraducido'
import { TituloTraducido } from '../components/TituloTraducido'
import { plainText, precalentarOtrosIdiomas, traducirLoteMulti } from '../lib/traductor'
import { conPrioridadIdioma, idiomaModulo } from '../lib/modules'
import { PassageGuide } from '../components/PassageGuide'
import { applyTemplate, normalizedWidths, resizePanes, resetPanePair, PANE_LABELS } from '../lib/studyLayout'
import { extractStrongs, wordUnderClick } from '../lib/palabraClic'

const PANE_KINDS: StudyPaneKind[] = ['bible', 'commentary', 'dictionary', 'book']

const stripTags = (value: string): string => value.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

/** Distancia de edicion (Levenshtein) para tolerar variantes de ortografia
 * entre la Biblia y los diccionarios (Abrahao/Abraao, Christo/Cristo). */
function levEdicion(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 99
  const prev = new Array(b.length + 1)
  for (let j = 0; j <= b.length; j++) prev[j] = j
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]
    prev[0] = i
    for (let j = 1; j <= b.length; j++) {
      const temp = prev[j]
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1))
      diag = temp
    }
  }
  return prev[b.length]
}

/** Modulo efectivo: preferencia del layout si existe; si no, el primero disponible. */
function effective(list: { name: string }[], wanted: string | undefined): string {
  if (wanted && list.some((m) => m.name === wanted)) return wanted
  return list[0]?.name ?? ''
}

/* ============================== Contenido: Libros ================================= */

function BookBody({ module: name }: { module: string }) {
  const initial = useRef('')
  const { t } = useI18n()
  const modules = useAppStore((s) => s.modules)
  const moduleLang = (moduleName: string): string | undefined =>
    modules.find((m) => m.name === moduleName)?.lang
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SearchResult[]>([])
  const [text, setText] = useState<string | null>(null)
  const [current, setCurrent] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    initial.current = name
    setResults([])
    setText(null)
    setCurrent('')
  }, [name])

  const run = async (): Promise<void> => {
    if (!name || !query.trim()) return
    setBusy(true)
    try {
      setResults(await api.bible.search({ query: query.trim(), modules: [name], limit: 40 }))
    } catch {
      setResults([])
    } finally {
      setBusy(false)
    }
  }

    const open = async (topic: string): Promise<void> => {
      setCurrent(topic)
      api.dict
        .lookup({ module: name, key: topic })
        .then((entry) => {
          setText(entry)
          // precarga del bloque en el daemon por lote: respuesta instantanea
          // del hook por cache en vez de llamada individual tras el timeout
          if (entry) {
            void traducirLoteMulti(
              [{ texto: entry, lang: moduleLang(name) }],
              useAppStore.getState().settings.translateLocale,
              { silencioso: true }
            )
          }
        })
        .catch(() => setText(null))
    }

  return (
    <div className="pane-book">
      <div style={{ display: 'flex', gap: 8 }}>
        <input
          className="input"
          style={{ flex: 1 }}
          placeholder={t('study.bookSearch')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void run()}
        />
        <button className="btn" onClick={() => void run()} disabled={busy}>
          {t('common.search')}
        </button>
      </div>
      {text !== null ? (
        <div className="article-view">
          <div className="pane-ref" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <button
              className="btn small ghost"
              onClick={() => {
                setText(null)
                setCurrent('')
              }}
            >
              ← {t('common.back')}
            </button>
            <span>{current}</span>
          </div>
          <div className="scripture" style={{ fontSize: 16 }}>
            <TextoTraducido html={text} plain={plainText(text)} lang={moduleLang(name)} />
          </div>
        </div>
      ) : results.length > 0 ? (
        <div className="list" style={{ marginTop: 12 }}>
          {results.map((item) => (
            <button key={`${item.book}-${item.chapter}`} className="list-item" onClick={() => void open(item.book)}>
              <div className="meta">
                <strong>{item.book}</strong>
                <small>{stripTags(item.text)}</small>
              </div>
            </button>
          ))}
        </div>
      ) : (
        !busy && <p className="empty">{t('study.bookHint')}</p>
      )}
    </div>
  )
}

/* ================================== Vista ========================================= */

export function StudyView() {
  const { t, locale } = useI18n()
  const modules = useAppStore((s) => s.modules)
  const selectedModule = useAppStore((s) => s.selectedModule)
  const setSelectedModule = useAppStore((s) => s.setSelectedModule)
  const priorities = useAppStore((s) => s.settings.priorityModules)
  const showStrongs = useAppStore((s) => s.settings.showStrongs)
  const sendToWriting = useAppStore((s) => s.sendToWriting)
  const updateStudy = useAppStore((s) => s.updateStudy)
  const settings = useAppStore((s) => s.settings)
  const modulesByName = useMemo(() => new Map(modules.map((m) => [m.name, m])), [modules])

  const study = settings.study
  /** Idioma de origen para traducir un modulo: los de texto original (griego,
   * hebreo, interlineales) no se tocan. */
  const langPara = (name?: string | null): string => {
    const mod = modulesByName.get(name ?? '')
    if (!mod || mod.profile === 'original') return ''
    return mod.lang ?? ''
  }
  const rank = (name: string): number => (priorities.includes(name) ? 0 : 1)
  const sortBy = <T extends { name: string }>(list: T[]): T[] =>
    list.sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name))
  const sortBibles = <T extends { name: string; lang?: string }>(list: T[]): T[] =>
    list.sort(
      (a, b) =>
        rank(a.name) - rank(b.name) ||
        languageRank(a.lang ?? '') - languageRank(b.lang ?? '') ||
        a.name.localeCompare(b.name)
    )
  /* prioridad de idioma de plataforma: los módulos del idioma elegido
   * (biblias, comentarios, diccionarios nativos) arriba de todo */
  const prioridad = <T extends SwordModule>(list: T[]): T[] => conPrioridadIdioma(list, locale)

  const bibleModules = useMemo(
    () => prioridad(sortBibles(modules.filter((m) => m.category === 'Bible'))),
    [modules, priorities, locale]
  )
  const commentaryOptions = useMemo(
    () => prioridad(sortBy(modules.filter((m) => m.category === 'Commentary'))),
    [modules, priorities, locale]
  )
  const dictModules = useMemo(
    () => prioridad(sortBy(modules.filter((m) => m.category === 'Lexicon' || m.category === 'Dictionary'))),
    [modules, priorities, locale]
  )
  const bookModules = useMemo(
    () => prioridad(sortBy(modules.filter((m) => m.category === 'GenBook'))),
    [modules, priorities, locale]
  )

  /* idioma de plataforma: al cambiar, cada panel salta a un módulo EN ESE
   * idioma (nativo, sin traducción). Solo reacciona al cambio de idioma:
   * la elección manual del usuario en otro idioma se respeta. */
  const localeAnterior = useRef<string | null>(null)
  useEffect(() => {
    if (localeAnterior.current === locale) return
    localeAnterior.current = locale
    const cambia = (actual: string | undefined, lista: SwordModule[]): string | null => {
      const mod = actual ? modulesByName.get(actual) : undefined
      if (mod && idiomaModulo(mod) === locale) return null
      const nueva = lista.find((m) => idiomaModulo(m) === locale)
      return nueva && nueva.name !== actual ? nueva.name : null
    }
    const bible = cambia(study.modules.bible, bibleModules)
    const commentary = cambia(study.modules.commentary, commentaryOptions)
    const dictionary = cambia(study.modules.dictionary, dictModules)
    const book = cambia(study.modules.book, bookModules)
    if (bible || commentary || dictionary || book) {
      updateStudy({
        modules: {
          ...study.modules,
          ...(bible ? { bible } : {}),
          ...(commentary ? { commentary } : {}),
          ...(dictionary ? { dictionary } : {}),
          ...(book ? { book } : {})
        }
      })
    }
  })
  const optionsFor = (kind: StudyPaneKind): SwordModule[] =>
    kind === 'bible'
      ? bibleModules
      : kind === 'commentary'
        ? commentaryOptions
        : kind === 'dictionary'
          ? dictModules
          : bookModules

  const [verses, setVerses] = useState<Verse[]>([])
  const [selectedVerse, setSelectedVerse] = useState(1)
  const [versesLoading, setVersesLoading] = useState(true)
  const [bibleError, setBibleError] = useState(false)
  const [exegesis, setExegesis] = useState<{ code: string; word: string; definition: string | null } | null>(null)
  const translateLocale = useAppStore((s) => s.settings.translateLocale)

  const [tab, setTab] = useState<'panes' | 'hermeneutics' | 'guia'>('panes')
  const [dictKey, setDictKey] = useState('')
  const [dictResult, setDictResult] = useState<string | null>(null)
  const [dictLoading, setDictLoading] = useState(false)
  const [dictCercanas, setDictCercanas] = useState<string[]>([])
  const [refInput, setRefInput] = useState('')
  const [addOpen, setAddOpen] = useState(false)
  const [coverage, setCoverage] = useState<ModuleCoverage[]>([])
  const [dictCoverage, setDictCoverage] = useState<ModuleCoverage[]>([])

  const paneRef = useRef<HTMLDivElement>(null)
  const flexRef = useRef<HTMLDivElement>(null)
  const lastAutoKey = useRef('')
  const lastAutoSalto = useRef('')
  const commentaryReq = useRef(0)
  const lastDictKey = useRef('')
  const navBook = useAppStore((s) => s.navBook)
  const navChapter = useAppStore((s) => s.navChapter)
  const navVerse = useAppStore((s) => s.navVerse)
  const setNav = useAppStore((s) => s.setNav)
  const studyTarget = useAppStore((s) => s.studyTarget)
  const clearStudyTarget = useAppStore((s) => s.clearStudyTarget)
  const book = navBook
  const chapter = navChapter
  const currentBook = useMemo(
    () => CANONICAL_BOOKS.find((b) => b.code === book) ?? CANONICAL_BOOKS[0],
    [book]
  )
  // Precarga del capitulo por lote (1 llamada): la cache LRU responde al instante.
  useEffect(() => {
    if (!verses.length) return
    const items = verses.map((verse) => ({
      texto: verse.text,
      lang: modulesByName.get(study.modules.bible ?? '')?.lang,
      ref: { code: currentBook.code, cap: verse.chapter, ver: verse.verse }
    }))
    void traducirLoteMulti(items, translateLocale).then(() => {
      /* Precalentado de 6 idiomas solo con motor local: en nube quema la
       * cuota de gtx y provoca el 429 que deja columnas sin traducir. */
      if ((useAppStore.getState().settings.translateMotor ?? 'neural') !== 'nube') {
        precalentarOtrosIdiomas(items, translateLocale)
      }
    })
  }, [translateLocale, verses, modulesByName, study.modules.bible, currentBook.code])
  const bibleModule =
    study.modules.bible && bibleModules.some((m) => m.name === study.modules.bible)
      ? study.modules.bible
      : selectedModule && bibleModules.some((m) => m.name === selectedModule)
        ? selectedModule
        : (bibleModules[0]?.name ?? '')
  const commentaryModule = effective(commentaryOptions, study.modules.commentary)
  const dictModule = effective(dictModules, study.modules.dictionary)
  const bookModule = effective(bookModules, study.modules.book)

  // ---------- layout ----------
  const [containerWidth, setContainerWidth] = useState(1400)
  const [widths, setWidths] = useState<number[]>(study.widths)
  useEffect(() => setWidths(study.widths), [study.widths])

  const renderedWidths = useMemo(
    () => normalizedWidths({ ...study, widths }, containerWidth),
    [study, widths, containerWidth]
  )

  const observerRef = useRef<ResizeObserver | null>(null)
  // callback ref: al re-montar .study-flex (ej. volver desde Hermeneutica)
  // reconecta el observer y re-mide, evitando anchos desactualizados
  const setFlexNode = useCallback((node: HTMLDivElement | null): void => {
    observerRef.current?.disconnect()
    observerRef.current = null
    flexRef.current = node
    if (node) {
      setContainerWidth(node.clientWidth)
      observerRef.current = new ResizeObserver(() => setContainerWidth(node.clientWidth))
      observerRef.current.observe(node)
    }
  }, [])

  const patch = (next: Partial<StudyLayout>): void => void updateStudy(next)

  const changeTemplate = (id: string): void => {
    const next = applyTemplate(id as StudyLayout['template'], study)
    setWidths([])
    patch(next)
  }

  const onDrag = (leftIndex: number, dx: number): void => {
    const w = resizePanes(renderedWidths, leftIndex, renderedWidths[leftIndex] + dx)
    setWidths(w)
  }

  const onDragEnd = (): void => {
    patch({ widths, template: 'custom' })
  }

  const onResetSplit = (leftIndex: number): void => {
    const base = resetPanePair(widths, leftIndex)
    setWidths(base)
    patch({ widths: base, template: 'custom' })
  }

  const closePane = (kind: StudyPaneKind): void => {
    patch({
      panes: study.panes.filter((p) => p !== kind),
      closed: [...study.closed, kind],
      template: 'custom',
      widths: []
    })
    setWidths([])
  }
  const addPane = (kind: StudyPaneKind): void => {
    patch({
      panes: [...study.panes, kind],
      closed: study.closed.filter((p) => p !== kind),
      template: 'custom',
      widths: []
    })
    setWidths([])
    setAddOpen(false)
  }
  const changeKind = (index: number, kind: StudyPaneKind): void => {
    const nextPanes = [...study.panes]
    nextPanes[index] = kind
    patch({ panes: nextPanes, template: 'custom', widths: [], modules: { ...study.modules, [kind]: '' } })
    setWidths([])
  }
  const setPaneModule = (kind: StudyPaneKind, name: string): void => {
    patch({ modules: { ...study.modules, [kind]: name } })
    if (kind === 'bible') setSelectedModule(name)
  }
  const toggleSync = (kind: StudyPaneKind): void =>
    patch({ sync: { ...study.sync, [kind]: !study.sync[kind] } })

  // ---------- navegacion ----------
  const goChapter = (delta: number): void => {
    const index = CANONICAL_BOOKS.findIndex((b) => b.code === book)
    if (delta > 0) {
      if (chapter < currentBook.chapters) setNav(book, chapter + 1)
      else if (CANONICAL_BOOKS[index + 1]) setNav(CANONICAL_BOOKS[index + 1].code, 1)
    } else if (chapter > 1) setNav(book, chapter - 1)
    else if (CANONICAL_BOOKS[index - 1]) {
      const prev = CANONICAL_BOOKS[index - 1]
      setNav(prev.code, prev.chapters)
    }
    setSelectedVerse(1)
  }

  const jump = (): void => {
    const parsed = parseReference(refInput)
    if (!parsed) return
    setNav(parsed.book, parsed.chapter, parsed.verse)
    setRefInput('')
  }

  useEffect(() => {
    if (navVerse !== null) setSelectedVerse(navVerse)
    else setSelectedVerse(1)
  }, [navVerse])

  const loadChapter = useCallback((): void => {
    if (!bibleModule) return
    setVersesLoading(true)
    setBibleError(false)
    api.bible
      .chapter({ module: bibleModule, book, chapter })
      .then((list) => {
        setVerses(list)
        setVersesLoading(false)
      })
      .catch(() => {
        setVerses([])
        setVersesLoading(false)
        setBibleError(true)
      })
  }, [bibleModule, book, chapter])

  useEffect(loadChapter, [loadChapter])

  useEffect(() => {
    if (verses.length && !verses.some((v) => v.verse === selectedVerse)) {
      setSelectedVerse(verses[0].verse)
    }
  }, [verses, selectedVerse])

  // marcas e-Sword: comentarios que hablan del capitulo actual
  useEffect(() => {
    const req = ++commentaryReq.current
    api.bible
      .commentaryCoverage({ book, chapter })
      .then((list) => {
        if (req === commentaryReq.current) setCoverage(list)
      })
      .catch(() => {
        if (req === commentaryReq.current) setCoverage([])
      })
  }, [book, chapter])

  // diccionarios con el termino activo (palabra Strong o busqueda manual)
  useEffect(() => {
    const term = dictKey.trim() || extractStrongs(verses.find((v) => v.verse === selectedVerse)?.text ?? '')[0] || ''
    if (!term) {
      setDictCoverage([])
      return
    }
    api.dict
      .coverage({ term })
      .then(setDictCoverage)
      .catch(() => setDictCoverage([]))
  }, [dictKey, verses, selectedVerse, book, chapter])

  useEffect(() => {
    const el = paneRef.current?.querySelector('.verse.selected')
    el?.scrollIntoView({ block: 'nearest' })
  }, [selectedVerse, verses])

  useEffect(() => {
    const handler = (e: KeyboardEvent): void => {
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return
      if (e.key === 'Escape') {
        setExegesis(null)
        return
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setSelectedVerse((v) => Math.min(v + 1, verses.length ? verses[verses.length - 1].verse : v))
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setSelectedVerse((v) => Math.max(1, v - 1))
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        goChapter(1)
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        goChapter(-1)
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [verses, book, chapter])

  const lookup = async (term?: string): Promise<void> => {
    const key = (term ?? dictKey).trim()
    if (!dictModule || !key) return
    lastDictKey.current = key
    setDictKey(key)
    setDictLoading(true)
    try {
      let entry = await api.dict.lookup({ module: dictModule, key })
      // Clave Strong (G26/H430) sin entrada en el modulo activo del diccionario:
      // resuelve usando el/los modulos Strong de la biblioteca (igual que e-Sword).
      if (!entry && /^[GH]0?\d{1,5}(\w)?$/i.test(key.replace(/\s/g, ''))) {
        const strongs = await api.dict.strongs(key.replace(/\s/g, '').toUpperCase())
        if (strongs) entry = `<p><b>${strongs.key}</b> → ${strongs.definition}</p>`
      }
      setDictCercanas([])
      if (!entry) {
        // Sin entrada exacta: busca la mas parecida en el indice del propio
        // diccionario (sin acentos, por prefijo y por palabra) y ofrece las
        // demas como chips clicables — jamas un resultado vacio.
        const lista = await api.dict.entries({ module: dictModule }).catch(() => [])
        const q = key
          .toUpperCase()
          .normalize('NFD')
          .replace(/\p{Diacritic}/gu, '')
          .trim()
        const puntuar = (topic: string): { score: number; lev: number } => {
          const t = topic
            .toUpperCase()
            .normalize('NFD')
            .replace(/\p{Diacritic}/gu, '')
          if (t === q) return { score: 0, lev: 0 }
          if (t.startsWith(q)) return { score: 1, lev: 0 }
          if (t.split(/[^A-Z0-9]+/).some((w) => w.startsWith(q))) return { score: 2, lev: 0 }
          if (t.includes(q)) return { score: 3, lev: 0 }
          // Tolerancia a variantes de ortografia entre Biblias y diccionarios:
          // Almeida 1911 "Abrahão/Christo/Josaphat" vs moderno "Abraão/Cristo/Josafá".
          // Normalizacion arcaica (H muda, PH->F) + distancia de edicion pequena.
          const tolerancia = q.length >= 6 ? 2 : q.length >= 4 ? 1 : 0
          if (tolerancia > 0) {
            const arcaico = (s: string): string => s.replace(/PH/g, 'F').replace(/H/g, '')
            const ta = arcaico(t)
            const qa = arcaico(q)
            const d = levEdicion(ta, qa)
            if (d <= tolerancia) return { score: 4, lev: d }
            const palabra = ta
              .split(/[^A-Z0-9]+/)
              .filter((w) => w.length >= 4)
              .map((w) => levEdicion(w, qa))
              .sort((x, y) => x - y)[0]
            if (palabra !== undefined && palabra <= tolerancia) return { score: 5, lev: palabra }
          }
          return { score: -1, lev: 99 }
        }
        const parecidas = lista
          .map((e) => ({ topic: e.topic, ...puntuar(e.topic) }))
          .filter((e) => e.score >= 0)
          .sort((a, b) => a.score - b.score || a.lev - b.lev || a.topic.localeCompare(b.topic))
        if (parecidas.length) {
          entry = await api.dict.lookup({ module: dictModule, key: parecidas[0].topic })
          setDictCercanas(parecidas.slice(1, 9).map((e) => e.topic))
        }
      }
      // El termino puede no existir en el diccionario activo (p. ej. el
      // arqueologico no trae "David" ni "JESUS"): si otro diccionario de la
      // biblioteca lo cubre, salta una sola vez por termino — el efecto de
      // dictModule re-busca ahi y la entrada aparece sola.
      if (!entry) {
        const cobertura = await api.dict.coverage({ term: key }).catch(() => [])
        const otros = cobertura.filter((c) => c.module !== dictModule && c.hits > 0)
        if (otros.length && lastAutoSalto.current !== key) {
          lastAutoSalto.current = key
          setPaneModule('dictionary', otros[0].module)
          return
        }
      }
      setDictResult(entry ?? '')
      // precarga de la entrada en el daemon por lote: el hook del bloque
      // responde por cache sin timeout ni llamadas individuales en competencia
      if (entry) {
        void traducirLoteMulti(
          [{ texto: entry, lang: modulesByName.get(dictModule ?? '')?.lang }],
          translateLocale,
          { silencioso: true }
        )
      }
    } catch (error) {
      setDictResult(error instanceof Error ? error.message : t('common.error'))
    } finally {
      setDictLoading(false)
    }
  }

  // al cambiar el diccionario activo (chip de cobertura o selector), re-busca
  // el termino pendiente como hace e-Sword
  useEffect(() => {
    if (dictModule && lastDictKey.current) void lookup(lastDictKey.current)
  }, [dictModule])

  // busqueda automatica mientras se escribe (450 ms de pausa): Buscar queda
  // para el Enter manual; al escribir la entrada ya aparece sola
  useEffect(() => {
    if (!dictModule) return
    const key = dictKey.trim()
    if (!key || key === lastDictKey.current) return
    const id = setTimeout(() => {
      if (key !== lastDictKey.current) lastAutoSalto.current = ''
      if (key === dictKey.trim() && key !== lastDictKey.current) void lookup(key)
    }, 450)
    return () => clearTimeout(id)
  }, [dictKey, dictModule])

  // cita anclada desde Asistente/Presentaciones: módulo + entrada
  useEffect(() => {
    if (!studyTarget) return
    const target = studyTarget
    clearStudyTarget()
    const mods: Partial<typeof study.modules> = {}
    if (target.commentary && modulesByName.has(target.commentary)) mods.commentary = target.commentary
    if (target.dictionary && modulesByName.has(target.dictionary)) mods.dictionary = target.dictionary
    if (Object.keys(mods).length) updateStudy({ modules: { ...study.modules, ...mods } })
    if (target.book) setNav(target.book, target.chapter ?? 1, target.verse ?? 1)
    if (target.dictKey) {
      lastDictKey.current = target.dictKey
      setDictKey(target.dictKey)
      setDictResult(null)
      if (target.dictionary && modulesByName.has(target.dictionary)) {
        void lookup(target.dictKey)
      }
    }
  }, [studyTarget])

  const lookupSelection = (): void => {
    const selected = window.getSelection()?.toString().trim()
    if (!selected || selected.length > 40) return
        void lookup(selected.replace(/[.,;:!?¿¡"'“”‘’()[]]+$/g, ''))
  }

  /** Flash sutil sobre el elemento consultado: la palabra/Strong# responde al clic. */
  const pulse = (el: Element | null | undefined): void => {
    if (!el || !(el instanceof HTMLElement)) return
    el.classList.remove('pulse-word')
    void el.offsetWidth
    el.classList.add('pulse-word')
    window.setTimeout(() => el.classList.remove('pulse-word'), 900)
  }

  const openExegesis = (code: string, word: string): void => {
    setExegesis({ code, word, definition: null })
    api.dict
      .strongs(code)
      .then((entry) => setExegesis((prev) => (prev?.code === code ? { ...prev, definition: entry?.definition ?? null } : prev)))
      .catch(() => setExegesis((prev) => (prev?.code === code ? prev : null)))
  }

  const handleVerseClick = (event: ReactMouseEvent<HTMLDivElement>): void => {
    const target = event.target as HTMLElement
    const strongEl = target.closest('w[data-strong]')
    const strong = strongEl?.getAttribute('data-strong')
    if (strong) {
      pulse(strongEl)
      void lookup(strong)
      openExegesis(strong, strongEl?.textContent ?? '')
      return
    }
    // clic sobre una palabra del texto: la busca en el diccionario activo
    const word = wordUnderClick(event)
    if (word && word.length >= 2 && /[A-Za-zÀ-ɏ]/.test(word)) {
      pulse(target.closest('.verse')?.querySelector(`[data-word]`) ?? target)
      void lookup(word)
      setExegesis(null)
    }
    const verseEl = target.closest('.verse')
    const num = Number(verseEl?.querySelector('.verse-num')?.textContent)
    if (Number.isFinite(num) && num > 0) setSelectedVerse(num)
  }

  useEffect(() => {
    if (!dictModule) return
    const conf = modules.find((m) => m.name === dictModule)
    if (!conf || (conf.category !== 'Lexicon' && conf.category !== 'Dictionary')) return
    const verse = verses.find((v) => v.verse === selectedVerse)
    if (!verse) return
    const strongs = extractStrongs(verse.text)
    if (strongs.length === 0) return
    if (lastAutoKey.current === `${book}:${chapter}:${selectedVerse}:${dictModule}`) return
    lastAutoKey.current = `${book}:${chapter}:${selectedVerse}:${dictModule}`
    void lookup(strongs[0])
  }, [selectedVerse, verses, dictModule, modules, book, chapter])

  const sendPassage = async (): Promise<void> => {
    const verse = verses.find((v) => v.verse === selectedVerse)
    const plain = stripTags(verse?.text ?? '')
    const entry = commentaryModule
      ? await api.bible.verse({ module: commentaryModule, book, chapter, verse: selectedVerse }).catch(() => null)
      : null
    const commentaryText = entry?.text ? stripTags(entry.text) : ''
    const parts = [`## ${bookName(currentBook, locale)} ${chapter}:${selectedVerse}`, '', `> ${plain}`]
    if (commentaryText) {
      parts.push('', `**${t('study.commentary')} · ${commentaryModule}**`, '', commentaryText)
    }
    void sendToWriting(parts.join('\n'), `${bookName(currentBook, locale)} ${chapter}`)
  }

  const paneContent = (kind: StudyPaneKind): ReactNode => {
    if (kind === 'bible') {
      return (
        <div
          className={`pane-body scripture ${showStrongs ? 'show-strongs' : ''}`}
          style={{ fontSize: 17 }}
          ref={paneRef}
          onDoubleClick={lookupSelection}
          onClick={handleVerseClick}
          title={t('study.wordHint')}
        >
          {verses.length === 0 && versesLoading && (
            <div className="skeleton-verses" aria-hidden>
              {Array.from({ length: 6 }, (_, i) => (
                <div key={i} className={`skeleton-line w${i % 3}`} />
              ))}
            </div>
          )}
          {verses.map((verse) => (
            <div key={verse.verse}>
              {verse.heading && (
                <div className="verse-heading">
                  <TextoTraducido plain={verse.heading} lang={langPara(bibleModule)} />
                </div>
              )}
              <div className={`verse ${selectedVerse === verse.verse ? 'selected' : ''}`}>
                <span className="verse-num">{verse.verse}</span>
                <TextoTraducido
                  html={verse.text}
                  plain={plainText(verse.text)}
                  lang={langPara(bibleModule)}
                />
              </div>
            </div>
          ))}
          {verses.length === 0 && !versesLoading && !bibleError && (
            <p className="empty">{t('reader.noText', { module: bibleModule })}</p>
          )}
          {bibleError && !versesLoading && (
            <div className="pane-error" role="alert">
              <p>{t('study.loadError')}</p>
              <button className="btn small" onClick={loadChapter}>
                {t('common.retry')}
              </button>
            </div>
          )}
        </div>
      )
    }
    if (kind === 'commentary') {
      return (
        <div className="pane-body">
          <CommentaryAccordion
            module={commentaryModule}
            book={book}
            chapter={chapter}
            verse={selectedVerse}
            onSelectVerse={setSelectedVerse}
          />
        </div>
      )
    }
    if (kind === 'dictionary') {
      return (
        <div className="pane-body">
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              className="input"
              style={{ flex: 1 }}
              placeholder={t('study.strongsPlaceholder')}
              value={dictKey}
              onChange={(e) => setDictKey(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void lookup()}
            />
            <button className="btn" onClick={() => void lookup()} disabled={dictLoading}>
              {dictLoading ? t('study.searching') : t('common.search')}
            </button>
          </div>
          {exegesis && (
            <div className="bdag-flyout">
              <div className="bdag-flyout-head">
                <span className="bdag-flyout-title">
                  {exegesis.code} · {t('study.exegesis')}
                </span>
                <button
                  className="btn small ghost"
                  title={t('common.close')}
                  onClick={() => setExegesis(null)}
                >
                  ?
                </button>
              </div>
              <ExegesisCard
                code={exegesis.code}
                word={exegesis.word}
                definition={exegesis.definition}
                modules={modules}
                onOpenRef={(refBook, refChapter, refVerse) => {
                  void setNav(refBook, refChapter, refVerse)
                }}
                onSend={(md) => void sendToWriting(md, `Exégesis ${exegesis.code}`)}
              />
            </div>
          )}
          {dictLoading && (
            <div className="skeleton-verses" aria-hidden>
              {Array.from({ length: 5 }, (_, i) => (
                <div key={i} className={`skeleton-line w${i % 3}`} />
              ))}
            </div>
          )}
          {!dictLoading && dictResult && (
            <div className="scripture" style={{ fontSize: 16, marginTop: 12 }}>
              <TextoTraducido html={dictResult} plain={plainText(dictResult)} lang={modulesByName.get(dictModule ?? '')?.lang} />
            </div>
          )}
          {!dictLoading && dictCercanas.length > 0 && (
            <div className="coverage-row">
              <span className="coverage-label">{t('study.dictCercanas')}</span>
              <div className="coverage-chips">
                {dictCercanas.map((topic) => (
                  <button key={topic} className="coverage-chip dict" title={topic} onClick={() => void lookup(topic)}>
                    {topic}
                  </button>
                ))}
              </div>
            </div>
          )}
          {!dictLoading && !dictResult && dictKey.trim() && (
            <p className="empty">{t('study.dictNoExacto', { term: dictKey.trim() })}</p>
          )}
        </div>
      )
    }
    return (
      <div className="pane-body">
        {bookModule ? <BookBody module={bookModule} /> : <p className="empty">{t('study.noCommentary')}</p>}
      </div>
    )
  }

  const shortName = (name: string): string => name.length > 26 ? `${name.slice(0, 24)}…` : name

  const coverageStrip = (
    <div className="coverage-strip">
      {coverage.length > 0 && (
        <div className="coverage-row">
          <span className="coverage-label">
            {t('study.speakOf', { ref: `${bookName(currentBook, locale)} ${chapter}` })}
          </span>
          <div className="coverage-chips">
            {coverage.map((item) => (
              <button
                key={`${item.module}-${item.hits}`}
                className={`coverage-chip ${commentaryModule === item.module ? 'active' : ''}`}
                aria-pressed={commentaryModule === item.module}
                title={`${item.module} · ${item.hits} ${item.hits === 1 ? 'verso' : 'versos'}`}
                onClick={() => setPaneModule('commentary', item.module)}
              >
                <TituloTraducido text={shortName(item.module)} lang={modulesByName.get(item.module)?.lang} />
                {item.hits > 1 && <b>{item.hits}</b>}
              </button>
            ))}
          </div>
        </div>
      )}
      {dictCoverage.length > 0 && (
        <div className="coverage-row">
          <span className="coverage-label">
            {t('study.dictHave', { term: dictKey.trim() || 'Strong#' })}
          </span>
          <div className="coverage-chips">
            {dictCoverage.map((item) => (
              <button
                key={`${item.module}-${item.hits}`}
                className={`coverage-chip dict ${dictModule === item.module ? 'active' : ''}`}
                aria-pressed={dictModule === item.module}
                title={item.module}
                onClick={() => setPaneModule('dictionary', item.module)}
              >
                <TituloTraducido text={shortName(item.module)} lang={modulesByName.get(item.module)?.lang} />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )

  const refLabel = `${bookName(currentBook, locale)} ${chapter}:${selectedVerse}`

  return (
    <div className="view">
      <header className="view-header">
        <h1 className="view-title">{t('nav.study')}</h1>
        <select
          className="select"
          style={{ width: 140 }}
          value={study.template}
          title={t('study.template.title')}
          onChange={(e) => changeTemplate(e.target.value)}
        >
          {STUDY_TEMPLATES.map((spec) => (
            <option key={spec.id} value={spec.id}>
              {t(`study.template.${spec.id}` as TranslationKey)}
            </option>
          ))}
          {study.template === 'custom' && (
            <option value="custom">{t('study.template.custom')}</option>
          )}
        </select>
        <button
          className="btn small ghost"
          title={t('study.menu.add')}
          onClick={() => setAddOpen((v) => !v)}
        >
          +
        </button>
        {addOpen && (
          <div className="pane-menu-pop add-pop">
            {PANE_KINDS.filter((k) => !study.panes.includes(k)).map((k) => (
              <button key={k} className="pane-menu-item" onClick={() => addPane(k)}>
                {t(PANE_LABELS[k])}
              </button>
            ))}
          </div>
        )}
        <div className="spacer" />
        <input
          className="input"
          style={{ width: 180 }}
          placeholder={t('study.referencePlaceholder')}
          value={refInput}
          onChange={(e) => setRefInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && jump()}
        />
        <button className="btn small ghost" onClick={() => goChapter(-1)} title={t('study.prevChapter')}>
          ‹
        </button>
        <button className="btn small ghost" onClick={() => goChapter(1)} title={t('study.nextChapter')}>
          ›
        </button>
        <button className="btn primary small" onClick={() => void sendPassage()}>
          {t('study.sendToEditor')}
        </button>
        <div className="segmented">
          <button className={tab === 'panes' ? 'active' : ''} onClick={() => setTab('panes')}>
            {t('study.tab.panes')}
          </button>
          <button className={tab === 'guia' ? 'active' : ''} onClick={() => setTab('guia')}>
            {t('study.tab.guia')}
          </button>
          <button
            className={tab === 'hermeneutics' ? 'active' : ''}
            onClick={() => setTab('hermeneutics')}
          >
            {t('study.tab.hermeneutics')}
          </button>
        </div>
      </header>
      <div className="view-body">
        {tab === 'hermeneutics' ? (
          <HermeneuticPanel
            reference={`${bookName(currentBook, locale)} ${chapter}:${selectedVerse}`}
            book={book}
            chapter={chapter}
            verse={selectedVerse}
            coverage={coverage}
          />
        ) : tab === 'guia' ? (
          <PassageGuide
            book={book}
            chapter={chapter}
            verse={selectedVerse}
            bookLabel={bookName(currentBook, locale)}
          />
        ) : (
          <>
            {coverageStrip}
            <div className="study-flex" ref={setFlexNode}>
              {study.panes.map((kind, index) => (
                <div
                  key={`${kind}-${index}`}
                  className="pane-slot"
                  style={{ flex: `0 0 ${Math.round(renderedWidths[index] ?? 480)}px` }}
                >
                  <PaneShell
                    kind={kind}
                    modules={optionsFor(kind)}
                    moduleId={
                      kind === 'bible'
                        ? bibleModule
                        : kind === 'commentary'
                          ? commentaryModule
                          : kind === 'dictionary'
                            ? dictModule
                            : bookModule
                    }
                    sync={study.sync[kind] ?? true}
                    refLabel={refLabel}
                    onModuleChange={(name) => setPaneModule(kind, name)}
                    onToggleSync={() => toggleSync(kind)}
                    onChangeKind={(next) => changeKind(index, next)}
                    onClose={() => closePane(kind)}
                  >
                    {paneContent(kind)}
                  </PaneShell>
                  {index < study.panes.length - 1 && (
                    <PaneSplitter
                      onResize={(dx) => onDrag(index, dx)}
                      onEnd={onDragEnd}
                      onReset={() => onResetSplit(index)}
                    />
                  )}
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

