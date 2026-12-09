/**
 * Lexis: estudio de las lenguas originales (griego NT + hebreo AT), 0 tokens,
 * con los interlineales REALES de la biblioteca (Nestle-Aland + BHS) y el
 * motor de busqueda por rasgos (indice invertido LexisIndex en el main).
 *
 * Flujo estilo parabible, mejorado:
 * - Visor: DOS COLUMNAS en paralelo (original ⟷ español), palabra clicada
 *   abre popup con LEXEMA/TIPO/CASO/GÉNERO/NÚMERO/GLOSA + «Crear término».
 * - Búsqueda: resultados en paralelo — texto original con la palabra
 *   coincidente resaltada (hot) y sus otras ocurrencias (lukewarm).
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useI18n } from '@keryx/i18n'
import {
  CANONICAL_BOOKS,
  booksByTestament,
  cumpleRasgo,
  type LexisSearchInput,
  type LexisTokenPos,
  type LexisVerso
} from '@keryx/core'
import { api } from '../lib/api'
import { useAppStore } from '../store/appStore'
import { Icon } from '../components/Icon'
import { ExegesisCard } from '../components/ExegesisCard'
import { TextoTraducido } from '../components/TextoTraducido'
import { downloadDocument } from '../lib/exportDoc'
import { parseInterlinearNA, parseInterlinearBHS, interlinearVacio, etiquetasDeMorfologia, decodificarEntidades, moduloGriegoAcentuado, acentuarTokens } from '../lib/lexisParsers'
import { traducirLoteMulti } from '../lib/traductor'
import type { TokenInterlinear } from '../lib/lexisTipos'

type LexisTab = 'visor' | 'busqueda'
type TerminoInput = NonNullable<LexisSearchInput['terminos']>[number]

interface Ficha {
  token: TokenInterlinear
  book: string
  chapter: number
  verse: number
  /** indice del token dentro del verso (para resaltar la palabra seleccionada). */
  tokenIndex: number
}

interface Criterio {
  id: number
  strong: string
  texto: string
  rasgos: string[]
  invertir: boolean
}

const RASGOS_GRUPOS: { etiqueta: string; opciones: string[] }[] = [
  {
    etiqueta: 'Tipo',
    opciones: ['sustantivo', 'sustantivo propio', 'verbo', 'adjetivo', 'adverbio', 'preposicion', 'conjuncion', 'pronombre', 'articulo', 'particula', 'interjeccion']
  },
  {
    etiqueta: 'Tiempo',
    opciones: ['presente', 'imperfecto', 'futuro', 'aoristo', 'perfecto', 'pluscuamperfecto', 'consecutivo']
  },
  { etiqueta: 'Voz', opciones: ['activo', 'medio', 'pasivo'] },
  {
    etiqueta: 'Modo',
    opciones: ['indicativo', 'imperativo', 'subjuntivo', 'optativo', 'infinitivo', 'participio']
  },
  {
    etiqueta: 'Caso',
    opciones: ['nominativo', 'genitivo', 'dativo', 'acusativo', 'vocativo']
  },
  { etiqueta: 'Número', opciones: ['singular', 'plural', 'dual'] },
  { etiqueta: 'Género', opciones: ['masculino', 'femenino', 'neutro'] },
  { etiqueta: 'Persona', opciones: ['1.ª persona', '2.ª persona', '3.ª persona'] },
  { etiqueta: 'Estado', opciones: ['constructo', 'absoluto'] }
]

const RE_INTERLINEAL_NT = /interlineal.*nestle/i
const RE_BHS = /stuttgartensia|hebraica/i
const RE_STRONG_BIBLIA = /strong/i

const RASGOS_VALIDAS = new Set(RASGOS_GRUPOS.flatMap((g) => g.opciones))

const fold = (v: string): string =>
  v.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

const limpiarTextoBase = (html: string): string =>
  decodificarEntidades(
    html
      .replace(/<num\b[^>]*>[\s\S]*?<\/num>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/\s+/g, ' ')
    .trim()

/** ¿El token del interlineal cumple el término? TODOS los atributos del
 *  término deben cumplirse en la MISMA palabra (igual que el índice del main). */
function tokenCumple(token: TokenInterlinear, termino: TerminoInput): boolean {
  const algo = Boolean(termino.strong || termino.texto || termino.rasgos?.length)
  if (!algo) return false
  if (termino.strong && !token.strongs.includes(termino.strong.toUpperCase())) return false
  if (termino.texto && fold(token.gloss) !== fold(termino.texto)) return false
  if (termino.rasgos?.length) {
    const morf = token.morfologia[0] ?? ''
    if (!morf) return false
    if (!termino.rasgos.every((r) => cumpleRasgo(morf, r))) return false
  }
  return true
}

/** Marca en el texto ES la palabra equivalente a la glosa del token (solo
 *  guia visual: la glosa del interlineal puede no coincidir con la RV60). */
function partesGuiaES(textoEs: string, gloss: string): Array<{ text: string; guia: boolean }> {
  const objetivo = gloss.trim()
  if (!objetivo) return [{ text: textoEs, guia: false }]
  const patron = objetivo
    .split(/\s+/)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('[^\\p{L}\\p{N}]*')
  const m = new RegExp(patron, 'iu').exec(textoEs)
  if (m) {
    return [
      { text: textoEs.slice(0, m.index), guia: false },
      { text: m[0], guia: true },
      { text: textoEs.slice(m.index + m[0].length), guia: false }
    ]
  }
  // respaldo: alguna palabra de la glosa (>=3 letras, sin conectores)
  const conectores = new Set(['los', 'las', 'una', 'unos', 'unas', 'del', 'que', 'por', 'para', 'pero', 'como', 'son', 'fue'])
  const palabras = objetivo
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !conectores.has(fold(w)))
    .sort((a, b) => b.length - a.length)
  for (const palabra of palabras) {
    const patron = palabra.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const m = new RegExp(patron, 'iu').exec(textoEs)
    if (m) {
      return [
        { text: textoEs.slice(0, m.index), guia: false },
        { text: m[0], guia: true },
        { text: textoEs.slice(m.index + m[0].length), guia: false }
      ]
    }
  }
  return [{ text: textoEs, guia: false }]
}

/** Guia ES preferente: token del indice Strong con el mismo Strong# (posicion
 *  exacta); respaldo: heuristico por glosa. */
function partesGuiaDeVerso(
  textoEs: string,
  fichaToken: TokenInterlinear,
  indiceToken: number,
  tokensInterlineal: TokenInterlinear[],
  toksStrong: LexisTokenPos[] | undefined
): Array<{ text: string; guia: boolean }> {
  const strong = fichaToken.strongs[0]?.toUpperCase()
  if (strong && toksStrong?.length) {
    // Identidad de OCURRENCIA: si el verso repite el Strong (p. ej. καινὸν/
    // καινήν = G2537), la n-ésima aparición del interlineal corresponde a la
    // n-ésima del índice Strong — no a la primera que aparezca.
    const ordinal = tokensInterlineal
      .slice(0, indiceToken)
      .filter((t) => t.strongs[0]?.toUpperCase() === strong).length
    const candidatos = toksStrong.filter((t) => t.strongs.includes(strong))
    const elegido =
      candidatos[ordinal] ??
      candidatos.find((t) => fold(t.gloss) === fold(fichaToken.gloss)) ??
      candidatos[0]
    if (elegido && elegido.ini >= 0 && elegido.fin <= textoEs.length) {
      return [
        { text: textoEs.slice(0, elegido.ini), guia: false },
        { text: textoEs.slice(elegido.ini, elegido.fin), guia: true },
        { text: textoEs.slice(elegido.fin), guia: false }
      ]
    }
  }
  return partesGuiaES(textoEs, fichaToken.gloss)
}

export function LexisView() {
  const { t, locale } = useI18n()
  const modules = useAppStore((s) => s.modules)
  const navBook = useAppStore((s) => s.navBook)
  const navChapter = useAppStore((s) => s.navChapter)
  const setNav = useAppStore((s) => s.setNav)
  const setView = useAppStore((s) => s.setView)
  const targetLexis = useAppStore((s) => s.settings.translateLocale)
  /* Regla Lexis: SOLO la columna española derecha traduce. El interlineal
   * (griego/hebreo, glosas, rasgos) es dato verificado y jamás se toca. */
  const traducirEs = targetLexis !== 'off' && targetLexis !== 'es'

  const currentBook = CANONICAL_BOOKS.find((b) => b.code === navBook) ?? CANONICAL_BOOKS[0]
  const esNT = currentBook.testament === 'NT'

  const interlinealNT = useMemo(
    () => modules.find((m) => m.category === 'Bible' && RE_INTERLINEAL_NT.test(m.name))?.name ?? '',
    [modules]
  )
  const bhsModule = useMemo(
    () => modules.find((m) => m.category === 'Bible' && RE_BHS.test(m.name))?.name ?? '',
    [modules]
  )
    const baseModule = useMemo(
    () => {
      /* la columna paralela sigue al idioma de PLATAFORMA: biblias nativas del
       * idioma elegido (con Strong si existe); RV60-Strong queda como respaldo */
      const candidatas = modules.filter((m) => m.category === 'Bible' && m.profile !== 'original')
      const delIdioma = candidatas.filter((m) => (m.lang || '').toLowerCase().split(/[-_]/)[0] === locale)
      const conStrong = delIdioma.find((m) => RE_STRONG_BIBLIA.test(m.name))
      return (conStrong ?? delIdioma[0] ?? candidatas.find((m) => RE_STRONG_BIBLIA.test(m.name)))?.name ?? ''
    },
    [modules, locale]
  )
  const interlinealActivo = esNT ? interlinealNT : bhsModule
  /** Griego acentuado (SBLGNT/WHNU/Tisch…) para restaurar diacríticos del visor. */
  const moduloAcentuado = useMemo(() => moduloGriegoAcentuado(modules, esNT), [modules, esNT])

  const [tab, setTab] = useState<LexisTab>('visor')

  /* ===================== Visor interlineal ===================== */
  const [tokensPorVerso, setTokensPorVerso] = useState<Map<number, TokenInterlinear[]>>(new Map())
  const [tokensStrongPorVerso, setTokensStrongPorVerso] = useState<Map<number, LexisTokenPos[]>>(new Map())
  const [textoPorVerso, setTextoPorVerso] = useState<Map<number, string>>(new Map())
  const [cargandoVersos, setCargandoVersos] = useState(false)

  /* La columna derecha traduce por LOTE (1 llamada para el capítulo): los
   * bloques TextoTraducido esperan el lote vía esperarLote en vez de
   * disparar 20 peticiones individuales que queman la cuota de gtx. */
    useEffect(() => {
    if (!traducirEs || textoPorVerso.size === 0) return
      /* el paralelo del visor es la biblia del idioma de plataforma: viaja
       * con SU idioma real — si ya es el idioma destino, el lote la salta */
      void traducirLoteMulti(
      [...textoPorVerso.entries()].map(([, texto]) => ({
        texto,
        lang: modules.find((m) => m.name === baseModule)?.lang ?? 'es'
      })),
        targetLexis
      )
  }, [textoPorVerso, targetLexis, traducirEs, baseModule, modules])

  const [ficha, setFicha] = useState<Ficha | null>(null)
  const [strongDef, setStrongDef] = useState<string | null>(null)
  const [strongDefHtml, setStrongDefHtml] = useState<string | null>(null)
  /** Diccionario Strong ES de la biblioteca: la ficha prefiere la definicion en espanol. */
  const dictStrongEs = useMemo(
    () =>
      modules.find(
        (m) =>
          (m.category === 'Dictionary' || m.category === 'Lexicon') &&
          /strong/i.test(m.name) &&
          /espa|espanol/i.test(m.name)
      )?.name ?? '',
    [modules]
  )
  const htmlTexto = (html: string): string =>
    decodificarEntidades(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()

  const cargarCapitulo = useCallback(async (): Promise<void> => {
    setCargandoVersos(true)
    setTokensPorVerso(new Map())
    setTokensStrongPorVerso(new Map())
    setTextoPorVerso(new Map())
    setFicha(null)
    try {
      if (interlinealActivo) {
        const capitulos = await api.bible.chapter({ module: interlinealActivo, book: navBook, chapter: navChapter })
        const mapa = new Map<number, TokenInterlinear[]>()
        for (const verso of capitulos) {
          const tokens = esNT ? parseInterlinearNA(verso.text) : parseInterlinearBHS(verso.text)
          if (!interlinearVacio(tokens)) mapa.set(verso.verse, tokens)
        }
        setTokensPorVerso(mapa)
      }
      if (baseModule) {
        const base = await api.bible.chapter({ module: baseModule, book: navBook, chapter: navChapter })
        setTextoPorVerso(new Map(base.map((v) => [v.verse, limpiarTextoBase(v.text)])))
      }
    } catch {
      setTokensPorVerso(new Map())
    } finally {
      setCargandoVersos(false)
    }
    // Guia ES (posiciones exactas del indice Strong): NUNCA rompe el visor;
    // si falla, la guia cae al heuristico por glosa.
    api.lexis
      .tokens({ book: navBook, chapter: navChapter })
      .then((fuertes) => {
        const mapaFuertes = new Map<number, LexisTokenPos[]>()
        for (const verso of fuertes) mapaFuertes.set(verso.verse, verso.toks)
        setTokensStrongPorVerso(mapaFuertes)
      })
      .catch(() => setTokensStrongPorVerso(new Map()))
    // Diacríticos griegos (no-fatal): el interlineal trae la forma SIN acentos
    // y se restaura contra un módulo griego acentuado de la biblioteca.
    if (interlinealActivo && moduloAcentuado) {
      try {
        const acentuados = await api.bible.chapter({ module: moduloAcentuado, book: navBook, chapter: navChapter })
        setTokensPorVerso((prev) => {
          const mapa = new Map(prev)
          for (const verso of acentuados) {
            const tokens = mapa.get(verso.verse)
            if (tokens) acentuarTokens(tokens, verso.text)
          }
          return mapa
        })
      } catch {
        // sin módulo acentuado legible: la forma queda como viene
      }
    }
  }, [esNT, interlinealActivo, baseModule, moduloAcentuado, navBook, navChapter])

  useEffect(() => {
    if (tab === 'visor') void cargarCapitulo()
  }, [tab, cargarCapitulo])

  const abrirFicha = (token: TokenInterlinear, verse: number, tokenIndex: number): void => {
    setFicha({ token, book: navBook, chapter: navChapter, verse, tokenIndex })
    const strong = token.strongs[0]
    setStrongDef(null)
    setStrongDefHtml(null)
    if (strong) {
      // Preferencia: Diccionario Strong ES de la biblioteca (definicion en
      // espanol); respaldo: Strong de SWORD (ingles).
      const pedirEs = dictStrongEs
        ? api.dict.lookup({ module: dictStrongEs, key: strong }).catch(() => null)
        : Promise.resolve(null)
      void pedirEs.then((html) => {
        if (html) {
          setStrongDefHtml(html)
          setStrongDef(htmlTexto(html))
          return
        }
        api.dict
          .strongs(strong)
          .then((entry) => setStrongDef(entry?.definition ?? null))
          .catch(() => setStrongDef(null))
      })
    }
  }

  const crearTerminoDe = (token: TokenInterlinear): void => {
    const etiquetas = etiquetasDeMorfologia(token.morfologia[0] ?? '')
    // SIN texto: la glosa del interlineal (NA/BHS) difiere de la glosa del
    // indice (RV60-Strong) — emparejarlas haria la busqueda siempre 0.
    setCriterios([
      {
        id: Date.now(),
        strong: token.strongs[0] ?? '',
        texto: '',
        rasgos: etiquetas.filter((e) => e && RASGOS_VALIDAS.has(e)),
        invertir: false
      }
    ])
    setEditando(null)
    setTab('busqueda')
  }

  /* ===================== Búsqueda por rasgos ===================== */
  const [criterios, setCriterios] = useState<Criterio[]>([{ id: 1, strong: '', texto: '', rasgos: [], invertir: false }])
  const [alcance, setAlcance] = useState<'todo' | 'AT' | 'NT'>('todo')
  const [libroFiltro, setLibroFiltro] = useState('')
  const [editando, setEditando] = useState<number | null>(null)
  const [resultados, setResultados] = useState<LexisVerso[] | null>(null)
  const [textoParalelo, setTextoParalelo] = useState<Map<string, string>>(new Map())
  const [total, setTotal] = useState(0)
  const [truncado, setTruncado] = useState(false)
  const [ms, setMs] = useState(0)
  const [buscando, setBuscando] = useState(false)
  const [colocaciones, setColocaciones] = useState<Array<{ gloss: string; count: number }> | null>(null)
  /** 'b:c:v' → tokens originales del interlineal para las columnas paralelas. */
  const [originales, setOriginales] = useState<Map<string, TokenInterlinear[]>>(new Map())
  const [origCargando, setOrigCargando] = useState(false)

  const terminosActivos = (): TerminoInput[] =>
    criterios
      .map((c) => ({
        strong: c.strong.trim().toUpperCase() || undefined,
        texto: c.texto.trim() || undefined,
        rasgos: c.rasgos.length ? c.rasgos : undefined,
        invertir: c.invertir || undefined
      }))
      .filter((c) => c.strong || c.texto || c.rasgos?.length)

  const run = async (): Promise<void> => {
    const terminos = terminosActivos()
    if (!terminos.length) return
    setBuscando(true)
    setColocaciones(null)
    setOriginales(new Map())
    try {
      const rta = await api.lexis.search({ terminos, alcance, libro: libroFiltro || undefined })
      setResultados(rta.versos)
      setTotal(rta.total)
      setTruncado(rta.truncated)
      setMs(rta.ms)
      // Trae el texto ORIGINAL de los versos resultado (por capítulo, con cache)
      const pares = new Set(rta.versos.map((v) => `${v.book}:${v.chapter}`))
      const mapa = new Map<string, TokenInterlinear[]>()
      if (interlinealActivo && pares.size) {
        setOrigCargando(true)
        const limite = [...pares].slice(0, 60)
        for (const par of limite) {
          const [book, cap] = par.split(':')
          try {
            const capitulos = await api.bible.chapter({ module: interlinealActivo, book, chapter: Number(cap) })
            for (const verso of capitulos) {
              const tokens = esNT ? parseInterlinearNA(verso.text) : parseInterlinearBHS(verso.text)
              if (!interlinearVacio(tokens)) mapa.set(`${book}:${cap}:${verso.verse}`, tokens)
            }
            if (esNT && moduloAcentuado) {
              try {
                const acentuados = await api.bible.chapter({ module: moduloAcentuado, book, chapter: Number(cap) })
                for (const verso of acentuados) {
                  const tokens = mapa.get(`${book}:${cap}:${verso.verse}`)
                  if (tokens) acentuarTokens(tokens, verso.text)
                }
              } catch {
                // sin acentos para este capitulo: la forma queda como viene
              }
            }
          } catch {
            // cap�tulo sin interlineal: la columna original queda vac�a
          }
        }
        setOrigCargando(false)
      }
      setOriginales(mapa)
      // paralelo en el idioma de PLATAFORMA: el texto del verso viene de la
      // biblia base del idioma elegido (no del ES fijado en el indice);
      // sin datos por verso, el render cae al texto del indice
      if (baseModule) {
        const paralelo = new Map<string, string>()
        for (const par of [...pares].slice(0, 60)) {
          const [book, cap] = par.split(':')
          try {
            const capitulos = await api.bible.chapter({ module: baseModule, book, chapter: Number(cap) })
            for (const verso of capitulos) {
              paralelo.set(`${book}:${cap}:${verso.verse}`, limpiarTextoBase(verso.text))
            }
          } catch {
            // capitulo sin texto nativo: la columna cae al texto del indice
          }
        }
        setTextoParalelo(paralelo)
      }
    } catch {
      setResultados([])
      setTotal(0)
    } finally {
      setBuscando(false)
    }
  }

  const runColocaciones = async (): Promise<void> => {
    const strong = criterios.find((c) => c.strong.trim())?.strong.trim().toUpperCase()
    if (!strong) return
    setColocaciones(null)
    try {
      setColocaciones(await api.lexis.collocations({ strong }))
    } catch {
      setColocaciones([])
    }
  }

  const exportar = (): void => {
    if (!resultados?.length) return
    const md = [
      `# Lexis — búsqueda en lenguas originales`,
      '',
      criteriosResumen(criterios, alcance, libroFiltro),
      `**${total} versos · ${ms} ms · índice local 0 tokens**`,
      '',
      ...resultados.map((v) => {
        const ref = `${v.book} ${v.chapter}:${v.verse}`
        const texto = v.partes.map((p) => (p.hot ? `**${p.text}**` : p.text)).join('')
        const glosas = v.glosas.map((g) => `${g.gloss} [${g.strongs.join(' ')} ${g.morfologia.join(' ')}]`).join(' · ')
        return `- **${ref}** ${texto}\n  - ${glosas}`
      })
    ].join('\n')
    downloadDocument('lexis-busqueda', md, 'doc')
  }

  const abrirEnEstudio = (verse: number): void => {
    setNav(navBook, navChapter, verse)
    setView('study')
  }

  const librosRango = alcance === 'todo' ? CANONICAL_BOOKS : booksByTestament(alcance === 'AT' ? 'OT' : 'NT')

  /** Fragmento ES que la guia esta marcando (transparencia en la ficha:
   *  la glosa del interlineal y la palabra RV60 pueden diferir). */
  const fragmentoGuia = (() => {
    if (!ficha) return null
    const textoEs = textoPorVerso.get(ficha.verse)
    const tokens = tokensPorVerso.get(ficha.verse) ?? []
    if (!textoEs || !tokens.length) return null
    const partes = partesGuiaDeVerso(textoEs, ficha.token, ficha.tokenIndex, tokens, tokensStrongPorVerso.get(ficha.verse))
    return partes.find((p) => p.guia)?.text ?? null
  })()

  /* Palabra: hot si cumple un término positivo; lukewarm si comparte Strong# con un hot. */
  const climaDeToken = (token: TokenInterlinear, verso: LexisVerso | null): 'hot' | 'lukewarm' | '' => {
    const terminos = terminosActivos().filter((x) => !x.invertir)
    if (!terminos.length) return ''
    const hot = terminos.some((term) => tokenCumple(token, term))
    if (hot) return 'hot'
    const strongsHot = new Set(
      (verso?.glosas ?? []).flatMap((g) => g.strongs)
    )
    if (token.strongs[0] && strongsHot.has(token.strongs[0])) return 'lukewarm'
    return ''
  }

  const originalDe = (verso: LexisVerso): TokenInterlinear[] =>
    originales.get(`${verso.book}:${verso.chapter}:${verso.verse}`) ?? []

  return (
    <div className="view lexis">
      <header className="view-header">
        <h1 className="view-title">
          Lexis · <span className="lexis-sub">{esNT ? t('lexis.griego') : t('lexis.hebreo')}</span>
        </h1>
        <div className="seg" role="tablist">
          <button className={`seg-btn ${tab === 'visor' ? 'active' : ''}`} role="tab" aria-selected={tab === 'visor'} onClick={() => setTab('visor')}>
            {t('lexis.tab.visor')}
          </button>
          <button className={`seg-btn ${tab === 'busqueda' ? 'active' : ''}`} role="tab" aria-selected={tab === 'busqueda'} onClick={() => setTab('busqueda')}>
            {t('lexis.tab.busqueda')}
          </button>
        </div>
        <div className="spacer" />
        <button className="btn small ghost" onClick={() => setNav(navBook, navChapter - 1 > 0 ? navChapter - 1 : navChapter)} title={t('study.prevChapter')}>
          ‹
        </button>
        <select className="select" style={{ width: 150 }} value={navBook} onChange={(e) => setNav(e.target.value, 1)}>
          <optgroup label={t('reader.testament.ot')}>
            {booksByTestament('OT').map((b) => (
              <option key={b.code} value={b.code}>
                {b.nameEs}
              </option>
            ))}
          </optgroup>
          <optgroup label={t('reader.testament.nt')}>
            {booksByTestament('NT').map((b) => (
              <option key={b.code} value={b.code}>
                {b.nameEs}
              </option>
            ))}
          </optgroup>
        </select>
        <select className="select" style={{ width: 84 }} value={navChapter} onChange={(e) => setNav(navBook, Number(e.target.value))}>
          {Array.from({ length: currentBook.chapters }, (_, i) => i + 1).map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <button className="btn small ghost" onClick={() => setNav(navBook, Math.min(navChapter + 1, currentBook.chapters))} title={t('study.nextChapter')}>
          ›
        </button>
      </header>

      <div className="view-body lexis-body">
        {tab === 'visor' ? (
          <div className="lexis-flex">
            <div className="lexis-versos">
              {cargandoVersos && (
                <div className="skeleton-verses" aria-hidden>
                  {Array.from({ length: 6 }, (_, i) => (
                    <div key={i} className={`skeleton-line w${i % 3}`} />
                  ))}
                </div>
              )}
              {!cargandoVersos &&
                [...textoPorVerso.entries()].map(([verse, textoEs]) => {
                  const tokens = tokensPorVerso.get(verse) ?? []
                  const hayOriginal = !interlinearVacio(tokens)
                  return (
                    <section className="lexis-verso" key={verse} data-verse-num={verse}>
                      {hayOriginal ? (
                        <div className="lexis-paralelo">
                          <div className={`lexis-col-orig ${esNT ? '' : 'rtl'}`} lang={esNT ? 'grc' : 'he'}>
                            <sup className="verse-num">{verse}</sup>{' '}
                            {tokens.map((tok, i) => (
                              <span
                                key={`${verse}-${i}`}
                                className={`lexis-w ${ficha?.verse === verse && ficha?.tokenIndex === i ? 'seleccionada' : ''}`}
                                role="button"
                                tabIndex={0}
                                title={`${tok.gloss} · ${tok.strongs.join(' ')} ${etiquetasDeMorfologia(tok.morfologia[0] ?? '').join(' · ')}`}
                                onClick={() => abrirFicha(tok, verse, i)}
                                onKeyDown={(e) => e.key === 'Enter' && abrirFicha(tok, verse, i)}
                              >
                                {tok.original || tok.gloss}{' '}
                              </span>
                            ))}
                          </div>
                          <div className="lexis-col-es">
                            <sup className="verse-num">{verse}</sup>{' '}
                            {traducirEs ? (
                              <TextoTraducido plain={textoEs} lang="es" />
                            ) : (
                              (ficha?.verse === verse
                                ? partesGuiaDeVerso(textoEs, ficha.token, ficha.tokenIndex, tokens, tokensStrongPorVerso.get(verse))
                                : [{ text: textoEs, guia: false }]
                              ).map((p, j) =>
                                p.guia ? <mark key={j} className="lexis-es-guia">{p.text}</mark> : p.text
                              )
                            )}
                          </div>
                        </div>
                      ) : (
                        <p className="lexis-texto-es">
                          <sup className="verse-num">{verse}</sup> {textoEs}
                        </p>
                      )}
                    </section>
                  )
                })}
              {!cargandoVersos && textoPorVerso.size === 0 && (
                <p className="empty">{t('lexis.sinModulo')}</p>
              )}
            </div>
            {ficha && (
              <aside className="lexis-ficha">
                <div className="lexis-ficha-head">
                  <span className="lexis-ficha-ref">
                    {ficha.book} {ficha.chapter}:{ficha.verse}
                  </span>
                  <button className="btn small ghost" onClick={() => setFicha(null)} title={t('common.close')}>
                    ✕
                  </button>
                </div>
                <div className="lexis-ficha-palabra" lang={esNT ? 'grc' : 'he'}>
                  {ficha.token.original || ficha.token.gloss}
                </div>
                {ficha.token.transliteracion && <div className="lexis-translit">{ficha.token.transliteracion}</div>}
                <dl className="lexis-campos">
                  <div className="lexis-campo">
                    <dt>{t('lexis.lexema')}</dt>
                    <dd lang={esNT ? 'grc' : 'he'}>{ficha.token.original || '—'}</dd>
                  </div>
                  <div className="lexis-campo">
                    <dt>{t('lexis.tipo')}</dt>
                    <dd>{etiquetasDeMorfologia(ficha.token.morfologia[0] ?? '')[0] || '—'}</dd>
                  </div>
                  <div className="lexis-campo">
                    <dt>{t('lexis.rasgosMorf')}</dt>
                    <dd>{etiquetasDeMorfologia(ficha.token.morfologia[0] ?? '').slice(1).join(', ') || '—'}</dd>
                  </div>
                  <div className="lexis-campo">
                    <dt>{t('lexis.glosa')}</dt>
                    <dd>{ficha.token.gloss || '—'}</dd>
                  </div>
                  {fragmentoGuia && (
                    <div className="lexis-campo">
                      <dt>{t('lexis.rv60')}</dt>
                      <dd>«{fragmentoGuia}»</dd>
                    </div>
                  )}
                  {ficha.token.strongs[0] && (
                    <div className="lexis-campo">
                      <dt>{t('lexis.strong')}</dt>
                      <dd className="lexis-strong-dd">{ficha.token.strongs[0]}</dd>
                    </div>
                  )}
                  {ficha.token.refs?.bdb && (
                    <div className="lexis-campo">
                      <dt>BDB</dt>
                      <dd>{ficha.token.refs.bdb}</dd>
                    </div>
                  )}
                  {ficha.token.refs?.twot && (
                    <div className="lexis-campo">
                      <dt>TWOT</dt>
                      <dd>{ficha.token.refs.twot}</dd>
                    </div>
                  )}
                </dl>
                <button className="btn primary small lexis-crear" onClick={() => crearTerminoDe(ficha.token)}>
                  <Icon name="search" size={12} /> {t('lexis.crearTermino')}
                </button>
                {strongDef && (
                  <div className="lexis-strong-def">
                    <h4>{t('lexis.strong')}</h4>
                    <TextoTraducido
                      html={strongDefHtml ?? undefined}
                      plain={strongDef}
                      lang="en"
                      className="lexis-strong-html"
                    />
                  </div>
                )}
                {ficha.token.strongs[0]?.startsWith('G') && strongDef && (
                  <ExegesisCard
                    code={ficha.token.strongs[0]}
                    word={ficha.token.original || ficha.token.gloss}
                    definition={strongDef}
                    modules={modules}
                  />
                )}
                <button className="btn small ghost lexis-estudio" onClick={() => abrirEnEstudio(ficha.verse)}>
                  <Icon name="study" size={13} /> {t('lexis.abrirEstudio')}
                </button>
              </aside>
            )}
          </div>
        ) : (
          <div className="lexis-busqueda">
            <div className="lexis-builder">
              {criterios.map((c, index) => (
                <div className={`lexis-criterio ${c.invertir ? 'invertido' : ''}`} key={c.id}>
                  <div className="lexis-criterio-head">
                    <span className="lexis-criterio-n">{c.invertir ? t('lexis.excluir') : `#${index + 1}`}</span>
                    <div className="spacer" />
                    {criterios.length > 1 && (
                      <button
                        className="btn small ghost"
                        onClick={() => setCriterios((prev) => prev.filter((x) => x.id !== c.id))}
                        title={t('lexis.quitar')}
                      >
                        ✕
                      </button>
                    )}
                  </div>
                  <div className="lexis-criterio-body">
                    <input
                      className="input"
                      style={{ width: 110 }}
                      placeholder={t('lexis.strongPlaceholder')}
                      value={c.strong}
                      onChange={(e) => setCriterios((prev) => prev.map((x) => (x.id === c.id ? { ...x, strong: e.target.value } : x)))}
                    />
                    <input
                      className="input"
                      style={{ flex: 1 }}
                      placeholder={t('lexis.palabraPlaceholder')}
                      value={c.texto}
                      onChange={(e) => setCriterios((prev) => prev.map((x) => (x.id === c.id ? { ...x, texto: e.target.value } : x)))}
                    />
                    <button
                      className={`btn small ${c.invertir ? 'primary' : 'ghost'}`}
                      aria-pressed={c.invertir}
                      onClick={() => setCriterios((prev) => prev.map((x) => (x.id === c.id ? { ...x, invertir: !x.invertir } : x)))}
                      title={t('lexis.excluirHint')}
                    >
                      {t('lexis.excluir')}
                    </button>
                  </div>
                  <button className="btn small ghost" onClick={() => setEditando(editando === c.id ? null : c.id)}>
                    <Icon name="plus" size={12} /> {t('lexis.rasgos')} {c.rasgos.length > 0 && <b>({c.rasgos.length})</b>}
                  </button>
                  {editando === c.id && (
                    <div className="lexis-rasgos-panel">
                      {RASGOS_GRUPOS.map((grupo) => (
                        <div className="lexis-rasgos-grupo" key={grupo.etiqueta}>
                          <label>{grupo.etiqueta}</label>
                          <div className="lexis-rasgos-chips">
                            {grupo.opciones.map((op) => (
                              <button
                                key={op}
                                className={`coverage-chip ${c.rasgos.includes(op) ? 'active' : ''}`}
                                aria-pressed={c.rasgos.includes(op)}
                                onClick={() =>
                                  setCriterios((prev) =>
                                    prev.map((x) => {
                                      if (x.id !== c.id) return x
                                      const otros = x.rasgos.filter((r) => !grupo.opciones.includes(r))
                                      return {
                                        ...x,
                                        rasgos: x.rasgos.includes(op) ? otros : [...otros, op]
                                      }
                                    })
                                  )
                                }
                              >
                                {op}
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  {c.rasgos.length > 0 && editando !== c.id && (
                    <div className="lexis-morf">
                      {c.rasgos.map((r, i) => (
                        <span className="lexis-rasgo" key={i}>
                          {r}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
              <button
                className="btn small ghost"
                onClick={() => setCriterios((prev) => [...prev, { id: Date.now(), strong: '', texto: '', rasgos: [], invertir: false }])}
                disabled={criterios.length >= 4}
              >
                <Icon name="plus" size={12} /> {t('lexis.agregarTermino')}
              </button>
            </div>

            <div className="lexis-alcance">
              <div className="seg">
                {(['todo', 'AT', 'NT'] as const).map((a) => (
                  <button
                    key={a}
                    className={`seg-btn ${alcance === a ? 'active' : ''}`}
                    onClick={() => {
                      setAlcance(a)
                      setLibroFiltro('')
                    }}
                  >
                    {a === 'todo' ? t('lexis.alcance.todo') : a === 'AT' ? t('lexis.alcance.at') : t('lexis.alcance.nt')}
                  </button>
                ))}
              </div>
              <select className="select" style={{ width: 140 }} value={libroFiltro} onChange={(e) => setLibroFiltro(e.target.value)}>
                <option value="">{t('lexis.todosLosLibros')}</option>
                {librosRango.map((b) => (
                  <option key={b.code} value={b.code}>
                    {b.nameEs}
                  </option>
                ))}
              </select>
              <button className="btn primary" onClick={() => void run()} disabled={buscando}>
                {buscando ? t('study.searching') : t('lexis.buscar')}
              </button>
              {criterios.some((c) => c.strong.trim()) && (
                <button className="btn small ghost" onClick={() => void runColocaciones()} title={t('lexis.colocacionesHint')}>
                  {t('lexis.colocaciones')}
                </button>
              )}
              {resultados?.length ? (
                <button className="btn small ghost" onClick={exportar}>
                  <Icon name="download" size={12} /> {t('lexis.exportar')}
                </button>
              ) : null}
            </div>

            {colocaciones && (
              <div className="lexis-colocaciones">
                <h4>{t('lexis.colocaciones')}</h4>
                <div className="coverage-chips">
                  {colocaciones.map((c) => (
                    <button
                      key={c.gloss}
                      className="coverage-chip dict"
                      onClick={() => setCriterios((prev) => prev.map((x, i) => (i === 0 ? { ...x, texto: c.gloss } : x)))}
                    >
                      {c.gloss} <b>{c.count}</b>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {buscando && (
              <div className="skeleton-verses" aria-hidden>
                {Array.from({ length: 5 }, (_, i) => (
                  <div key={i} className={`skeleton-line w${i % 3}`} />
                ))}
              </div>
            )}
            {!buscando && resultados !== null && (
              <div className="lexis-resultados">
                <p className="lexis-total">
                  <b className="lexis-total-n">{total}</b>{' '}{total === 1 ? t('lexis.unResultado') : t('lexis.nResultados')} · {ms} ms · 0 tokens{truncado ? ' · ' + t('lexis.truncado') : ''}
                </p>
                {resultados.length === 0 && <p className="empty">{t('lexis.sinResultados')}</p>}
                {resultados.map((v, i) => {
                  const tokens = originalDe(v)
                  const hayOriginal = !interlinearVacio(tokens)
                  const versoNT = CANONICAL_BOOKS.find((b) => b.code === v.book)?.testament === 'NT'
                  return (
                    <div className="lexis-resultado" key={`${v.book}-${v.chapter}-${v.verse}-${i}`}>
                      <button
                        className="lexis-resultado-ref"
                        onClick={() => {
                          setNav(v.book, v.chapter, v.verse)
                          setTab('visor')
                        }}
                        title={t('lexis.abrirVisor')}
                      >
                        {v.book} {v.chapter}:{v.verse}
                      </button>
                      <div className="lexis-res-grid">
                        <div className={`lexis-col-orig ${versoNT ? '' : 'rtl'}`} lang={versoNT ? 'grc' : 'he'}>
                          {origCargando && !hayOriginal ? (
                            <span className="lexis-orig-cargando">…</span>
                          ) : hayOriginal ? (
                            tokens.map((tok, j) => {
                              const clima = climaDeToken(tok, v)
                              return (
                                <span key={j} className={`lexis-w ${clima}`} lang={versoNT ? 'grc' : 'he'}>
                                  {tok.original || tok.gloss}{' '}
                                </span>
                              )
                            })
                          ) : (
                            <span className="lexis-orig-cargando">—</span>
                          )}
                        </div>
                        <div className="lexis-col-es">
                            {(() => {
                              const nativo = textoParalelo.get(`${v.book}:${v.chapter}:${v.verse}`)
                              if (nativo) return nativo
                              return v.partes.map((p, j) =>
                                p.hot ? <mark key={j} className="lexis-es-hot">{p.text}</mark> : p.text
                              )
                            })()}
                          </div>
                      </div>
                      <div className="lexis-resultado-glosas">
                        {v.glosas.map((g, j) => (
                          <span key={j}>
                            {g.gloss} <small>[{g.strongs.join(' ')} {g.morfologia.join(' ')}]</small>{' '}
                          </span>
                        ))}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function criteriosResumen(criterios: Criterio[], alcance: 'todo' | 'AT' | 'NT', libro: string): string {
  const partes = criterios.map((c) => {
    const bits: string[] = []
    if (c.strong) bits.push(c.strong.toUpperCase())
    if (c.texto) bits.push(`«${c.texto}»`)
    if (c.rasgos.length) bits.push(c.rasgos.join(' + '))
    return `${c.invertir ? 'NO ' : ''}${bits.join(' · ') || '—'}`
  })
  return `_Criterios: ${partes.join('  ∧  ')} · Alcance: ${alcance}${libro ? ` · ${libro}` : ''} (Lexis, índice local)_`
}
