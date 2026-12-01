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
  type LexisVerso
} from '@keryx/core'
import { api } from '../lib/api'
import { useAppStore } from '../store/appStore'
import { Icon } from '../components/Icon'
import { ExegesisCard } from '../components/ExegesisCard'
import { downloadDocument } from '../lib/exportDoc'
import { parseInterlinearNA, parseInterlinearBHS, interlinearVacio, etiquetasDeMorfologia } from '../lib/lexisParsers'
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
  html
    .replace(/<num\b[^>]*>[\s\S]*?<\/num>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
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

export function LexisView() {
  const { t } = useI18n()
  const modules = useAppStore((s) => s.modules)
  const navBook = useAppStore((s) => s.navBook)
  const navChapter = useAppStore((s) => s.navChapter)
  const setNav = useAppStore((s) => s.setNav)
  const setView = useAppStore((s) => s.setView)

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
    () => modules.find((m) => m.category === 'Bible' && RE_STRONG_BIBLIA.test(m.name))?.name ?? '',
    [modules]
  )
  const interlinealActivo = esNT ? interlinealNT : bhsModule

  const [tab, setTab] = useState<LexisTab>('visor')

  /* ===================== Visor interlineal ===================== */
  const [tokensPorVerso, setTokensPorVerso] = useState<Map<number, TokenInterlinear[]>>(new Map())
  const [textoPorVerso, setTextoPorVerso] = useState<Map<number, string>>(new Map())
  const [cargandoVersos, setCargandoVersos] = useState(false)
  const [ficha, setFicha] = useState<Ficha | null>(null)
  const [strongDef, setStrongDef] = useState<string | null>(null)

  const cargarCapitulo = useCallback(async (): Promise<void> => {
    setCargandoVersos(true)
    setTokensPorVerso(new Map())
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
  }, [esNT, interlinealActivo, baseModule, navBook, navChapter])

  useEffect(() => {
    if (tab === 'visor') void cargarCapitulo()
  }, [tab, cargarCapitulo])

  const abrirFicha = (token: TokenInterlinear, verse: number, tokenIndex: number): void => {
    setFicha({ token, book: navBook, chapter: navChapter, verse, tokenIndex })
    const strong = token.strongs[0]
    if (strong) {
      setStrongDef(null)
      api.dict
        .strongs(strong)
        .then((entry) => setStrongDef(entry?.definition ?? null))
        .catch(() => setStrongDef(null))
    } else {
      setStrongDef(null)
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
          } catch {
            // capítulo sin interlineal: la columna original queda vacía
          }
        }
        setOrigCargando(false)
      }
      setOriginales(mapa)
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
                            <sup className="verse-num">{verse}</sup> {textoEs}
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
                    <p>{strongDef}</p>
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
                                    prev.map((x) =>
                                      x.id === c.id
                                        ? { ...x, rasgos: x.rasgos.includes(op) ? x.rasgos.filter((r) => r !== op) : [...x.rasgos, op] }
                                        : x
                                    )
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
                        <div className="lexis-col-es">{v.partes.map((p) => p.text).join(' ')}</div>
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
