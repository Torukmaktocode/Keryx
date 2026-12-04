/**
 * Guía del Pasaje: DOCUMENTO exegético profesional en orden de lectura
 * (Texto → Contexto → Exégesis → Estructura y Teología → Aplicación),
 * generado por sub-agentes de código sobre los módulos reales (0 tokens).
 * Añade dos fichas propias: "En otras traducciones" (nuances por expertPlan)
 * e "Interlineal del verso" (Strong + morfología + glosa + fragmento RV60
 * del índice Lexis). Cada dato citado [Módulo · entrada].
 */
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { useI18n, type TranslationKey } from '@keryx/i18n'
import { CANONICAL_BOOKS, type SwordModule, type Verse } from '@keryx/core'
import type { DossierSection } from '../lib/agents'
import { apiHook, buildDossier } from '../lib/agents'
import { expertPlan } from '../views/ReaderView'
import { moduleProfile, moduleShortLabel, moduleLabel } from '../lib/modules'
import { api } from '../lib/api'
import { parseInterlinearNA, parseInterlinearBHS, interlinearVacio } from '../lib/lexisParsers'
import type { TokenInterlinear } from '../lib/lexisTipos'
import { useAppStore } from '../store/appStore'
import { Icon } from './Icon'
import { TituloTraducido } from './TituloTraducido'
import { TextoTraducido } from './TextoTraducido'
import { downloadDocument } from '../lib/exportDoc'
import { ExegesisCard } from './ExegesisCard'

const KIND_TITLE_KEY: Record<DossierSection['kind'], string> = {
  texto: 'guide.texto',
  comentario: 'guide.comentario',
  bosquejo: 'guide.bosquejo',
  strongs: 'guide.strongs',
  tema: 'guide.tema',
  historico: 'guide.historico',
  ilustracion: 'guide.ilustracion',
  referencia: 'guide.referencia',
  teologico: 'guide.teologico',
  cultural: 'guide.cultural',
  cristologico: 'guide.cristologico',
  filosofico: 'guide.filosofico',
  aplicacion: 'guide.aplicacion',
  idiomas: 'guide.idiomas',
  morfologia: 'guide.morfologia',
  critico: 'guide.critico',
  sistematica: 'guide.sistematica',
  historia: 'guide.historia',
  caso: 'guide.caso',
  cita: 'guide.cita',
  figura: 'guide.figura',
  geografia: 'guide.geografia',
  consenso: 'guide.consenso',
  sintaxis: 'guide.sintaxis',
  nombres: 'guide.nombres',
  coalicion: 'guide.coalicion'
}

const PROFILE_KEYS: Record<string, TranslationKey> = {
  formal: 'reader.profile.formal',
  dinamica: 'reader.profile.dinamica',
  parafrasis: 'reader.profile.parafrasis',
  ampliada: 'reader.profile.ampliada',
  original: 'reader.profile.original'
}

/** Orden profesional de lectura: cada grupo = encabezado numerado. */
const GRUPOS: Array<{ key: string; tituloKey: string; kinds: DossierSection['kind'][] }> = [
  { key: 'texto', tituloKey: 'guide.grupo.texto', kinds: ['texto'] },
  { key: 'contexto', tituloKey: 'guide.grupo.contexto', kinds: ['historico', 'cultural', 'geografia', 'referencia'] },
  {
    key: 'exegesis',
    tituloKey: 'guide.grupo.exegesis',
    kinds: ['comentario', 'strongs', 'idiomas', 'morfologia', 'sintaxis', 'critico', 'nombres', 'consenso']
  },
  {
    key: 'teologia',
    tituloKey: 'guide.grupo.teologia',
    kinds: ['bosquejo', 'teologico', 'sistematica', 'cristologico', 'filosofico', 'historia', 'tema', 'figura']
  },
  { key: 'aplicacion', tituloKey: 'guide.grupo.aplicacion', kinds: ['aplicacion', 'ilustracion', 'caso', 'cita', 'coalicion'] }
]

interface FilaInterlineal {
  palabra: string
  strong: string
  glosaInter: string
  morfologia: string
  esRv60: string
}

interface Props {
  book: string
  chapter: number
  verse: number
  bookLabel: string
}

/** Cache LRU del dosier por pasaje (vista): volver a la pestaña o re-render
 *  es instantáneo. Invalidación por firma de módulos (nombre:instalado). */
const cacheDossier = new Map<string, { firma: string; dossier: Awaited<ReturnType<typeof buildDossier>> }>()

/** Tarjeta de una sección del dosier (título i18n + icono + peso). */
function SectionCard({
  section,
  cobertura,
  modules
}: {
  section: DossierSection
  cobertura: Map<string, number>
  modules: SwordModule[]
}): React.JSX.Element {
  const { t } = useI18n()
  const chipDe = (entry: string): number | null => {
    if (section.kind !== 'comentario') return null
    const m = /^\[([^\]·—-]+)\s*[·—-]/.exec(entry)
    if (!m) return null
    const corto = m[1].trim()
    for (const [modulo, hits] of cobertura) {
      const mod = modules.find((x) => x.name === modulo)
      const etiqueta = mod ? moduleLabel(mod) : modulo
      const sn = etiqueta.length > 34 ? `${etiqueta.slice(0, 32)}.` : etiqueta
      if (sn.startsWith(corto.slice(0, 20)) || corto.startsWith(sn.slice(0, 20))) return hits
    }
    return null
  }
  const entradas =
    section.kind === 'comentario'
      ? [...section.entries]
          .map((entry) => ({ entry, hits: chipDe(entry) ?? 0 }))
          .sort((a, b) => b.hits - a.hits)
      : section.entries.map((entry) => ({ entry, hits: null as number | null }))
  return (
    <section className={`guide-card guide-${section.kind}`}>
      <div className="guide-card-head">
        <Icon
          name={
            section.kind === 'texto'
              ? 'reader'
              : section.kind === 'bosquejo'
                ? 'book'
                : section.kind === 'ilustracion'
                  ? 'spark'
                  : section.kind === 'cristologico'
                    ? 'star'
                    : section.kind === 'aplicacion'
                      ? 'write'
                      : section.kind === 'tema'
                        ? 'search'
                        : 'library'
          }
          size={15}
        />
        <span>{t(KIND_TITLE_KEY[section.kind] as TranslationKey)}</span>
      </div>
      <ul>
        {entradas.map(({ entry, hits }, index) => (
          <li key={index} className="guide-entrada">
            {hits !== null && hits > 0 && (
              <span className="guide-peso" title={t('guide.pesoHint', { hits: String(hits) })}>×{hits}</span>
            )}
            <TextoTraducido plain={entry} lang="es" />
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Guía del Pasaje: documento exegético profesional, 0 tokens. */
export function PassageGuide({ book, chapter, verse, bookLabel }: Props) {
  const { t, locale } = useI18n()
  const modules = useAppStore((s) => s.modules)
  const priorityModules = useAppStore((s) => s.settings.priorityModules)
  const selectedModule = useAppStore((s) => s.selectedModule)
  const sendToWriting = useAppStore((s) => s.sendToWriting)
  const setNav = useAppStore((s) => s.setNav)
  const setView = useAppStore((s) => s.setView)

  const [dossier, setDossier] = useState<Awaited<ReturnType<typeof buildDossier>> | null>(null)
  const [loading, setLoading] = useState(false)
  const [traducciones, setTraducciones] = useState<Array<{ name: string; lang?: string; profile: string | null; verse: Verse | null }>>([])
  const [filas, setFilas] = useState<FilaInterlineal[]>([])
  const [cobertura, setCobertura] = useState<Map<string, number>>(new Map())
  const req = useRef(0)
  const reqExtra = useRef(0)

  useEffect(() => {
    const my = ++req.current
    const firma = modules.map((m) => `${m.name}:${m.installed}`).join('|')
    const clave = `${book}:${chapter}:${verse}`
    const enCache = cacheDossier.get(clave)
    if (enCache && enCache.firma === firma) {
      setDossier(enCache.dossier)
      setLoading(false)
      return
    }
    setLoading(true)
    void buildDossier(
      apiHook({ modules, locale, priorityModules, selectedModule }),
      'crearsermon',
      `${bookLabel} ${chapter}:${verse}`,
      { book, chapter, verse }
    )
      .then((value) => {
        cacheDossier.set(clave, { firma, dossier: value })
        if (cacheDossier.size > 24) {
          const masVieja = cacheDossier.keys().next().value
          if (masVieja) cacheDossier.delete(masVieja)
        }
        if (my === req.current) setDossier(value)
      })
      .catch(() => {
        if (my === req.current) setDossier(null)
      })
      .finally(() => {
        if (my === req.current) setLoading(false)
      })
  }, [book, chapter, verse, modules])

  /* Fichas extra (0 tokens): traducciones expertas + interlineal del verso. */
  useEffect(() => {
    const my = ++reqExtra.current
    setTraducciones([])
    setFilas([])
    const currentBook = CANONICAL_BOOKS.find((b) => b.code === book)
    const esNT = currentBook?.testament === 'NT'
    const biblias = modules.filter((m) => m.category === 'Bible')
    const base = biblias.find((m) => /strong/i.test(m.name))?.name ?? selectedModule
    void (async (): Promise<void> => {
      // 1) traducciones: expertPlan(4) = 3 alternativas con el polo opuesto
      const plan = expertPlan(4, base, esNT ? 'NT' : 'OT')
      const usados = [base]
      const salidas: Array<{ name: string; lang?: string; profile: string | null; verse: Verse | null }> = []
      for (const grupos of plan) {
        const mod = biblias.find(
          (m) => grupos.flat().some((re) => re.test(m.name)) && !usados.includes(m.name)
        )
        if (!mod) continue
        usados.push(mod.name)
        const verso = await api.bible.verse({ module: mod.name, book, chapter, verse }).catch(() => null)
        salidas.push({ name: mod.name, lang: mod.lang, profile: moduleProfile(mod.name), verse: verso })
      }
      if (my === reqExtra.current) setTraducciones(salidas)
      // 2) interlineal del verso: palabras reales del NA/BHS + índice Strong
      const interMod = biblias.find((m) => (esNT ? /interlineal.*nestle/i : /stuttgartensia|hebraica/i).test(m.name))?.name
      if (!interMod) return
      const [capInter, fuerte] = await Promise.all([
        api.bible.chapter({ module: interMod, book, chapter }).catch(() => []),
        api.lexis.tokens({ book, chapter }).catch(() => [])
      ])
      const versoInter = capInter.find((v) => v.verse === verse)
      const palabras: TokenInterlinear[] = versoInter
        ? esNT
          ? parseInterlinearNA(versoInter.text)
          : parseInterlinearBHS(versoInter.text)
        : []
      if (interlinearVacio(palabras)) return
      const toksVerso = fuerte.find((v) => v.verse === verse)?.toks ?? []
      const filasSalida: FilaInterlineal[] = []
      for (let i = 0; i < palabras.length && filasSalida.length < 10; i++) {
        const palabra = palabras[i]
        const strong = palabra.strongs[0]
        if (!strong || strong === 'H0') continue
        const anteriores = palabras.slice(0, i).filter((p) => p.strongs[0] === strong).length
        const tok = toksVerso.filter((x) => x.strongs.includes(strong))[anteriores]
        filasSalida.push({
          palabra: palabra.original || palabra.gloss,
          strong,
          glosaInter: palabra.gloss,
          morfologia: palabra.morfologia[0] ?? '',
          esRv60: tok?.gloss ?? ''
        })
      }
      if (my === reqExtra.current) setFilas(filasSalida)
    })()
    // Cobertura: cuantas entradas tiene cada comentario sobre el CAPITULO
    // (pondera el orden de la seccion Exegesis).
    api.bible
      .commentaryCoverage({ book, chapter })
      .then((list) => {
        if (my !== reqExtra.current) return
        setCobertura(new Map(list.map((c) => [c.module, c.hits])))
      })
      .catch(() => setCobertura(new Map()))
  }, [book, chapter, verse, modules])

  const citations = useMemo(() => {
    const byModule = new Map<string, string[]>()
    for (const citation of dossier?.citations ?? []) {
      const list = byModule.get(citation.module) ?? []
      list.push(citation.entry)
      byModule.set(citation.module, list)
    }
    return [...byModule.entries()]
  }, [dossier])

  const strongCodes = useMemo(
    () =>
      (dossier?.citations ?? [])
        .filter((c) => c.kind === 'strongs')
        .map((c) => c.entry)
        .filter((e) => /^[GH]\d{1,5}$/.test(e)),
    [dossier]
  )

  /** Minuta: el verso de trabajo (texto base) como apertura del documento. */
  const minuta = useMemo(() => {
    const texto = dossier?.sections.find((s) => s.kind === 'texto')
    if (!texto) return null
    const linea = texto.entries.find((e) => /^(\d+)\s/.exec(e)?.[1] === String(verse))
    return linea ?? texto.entries[0] ?? null
  }, [dossier, verse])

  const extraMd = (): string => {
    const md: string[] = []
    if (traducciones.length) {
      md.push('## En otras traducciones', '')
      for (const tr of traducciones) {
        const perfil = tr.profile ? ` · ${t(PROFILE_KEYS[tr.profile] ?? '')}` : ''
        md.push(`- **${tr.name}**${perfil}: ${(tr.verse?.text ? tr.verse.text.replace(/<[^>]+>/g, ' ') : '—').trim()}`)
      }
      md.push('')
    }
    if (filas.length) {
      md.push('## Interlineal del verso', '')
      for (const f of filas) {
        md.push(`- **${f.palabra}** (${f.strong}${f.morfologia ? ` · ${f.morfologia}` : ''}) — glosa: ${f.glosaInter} · RV60: ${f.esRv60}`)
      }
      md.push('')
    }
    return md.join('\n')
  }

  const exportar = (): void => {
    if (!dossier) return
    const md = dossier.sections
      .map((section) => `## ${t(KIND_TITLE_KEY[section.kind] as TranslationKey)}\n\n${section.entries.map((e) => `- ${e}`).join('\n')}`)
      .join('\n\n')
    void sendToWriting(`# Guía del Pasaje — ${bookLabel} ${chapter}:${verse}\n\n${md}\n\n${extraMd()}`, `${bookLabel} ${chapter}`)
  }

  const exportarDoc = (): void => {
    if (!dossier) return
    const md = dossier.sections
      .map((section) => `## ${t(KIND_TITLE_KEY[section.kind] as TranslationKey)}\n\n${section.entries.map((e) => `- ${e}`).join('\n')}`)
      .join('\n\n')
    downloadDocument(`Guia ${bookLabel} ${chapter}-${verse}`, `# Guía del Pasaje — ${bookLabel} ${chapter}:${verse}\n\n${md}\n\n${extraMd()}`, 'doc')
  }

  if (loading) {
    return (
      <div className="guide">
        <div className="empty">
          <span className="spinner" />
        </div>
      </div>
    )
  }

  if (!dossier) {
    return <p className="empty">{t('guide.noData')}</p>
  }

  return (
    <div className="guide">
      <div className="guide-head">
        <h3>
          {bookLabel} {chapter}:{verse}
        </h3>
        <button className="btn primary small" onClick={exportar}>
          {t('guide.send')}
        </button>
        <button className="btn ghost small" onClick={exportarDoc}>
          Exportar
        </button>
      </div>

      <div className="guide-doc">
        {minuta && (
          <section className="guide-minuta" data-testid="minuta">
            <div className="guide-minuta-label">{t('guide.minuta')}</div>
            <TextoTraducido className="guide-minuta-verso" plain={minuta} lang="es" />
            <span className="guide-meta muted">
              {t('guide.meta', { comentarios: String(citations.length), citas: String(dossier.citations.length) })}
            </span>
          </section>
        )}

        {GRUPOS.map((grupo) => {
          const secciones = dossier.sections.filter((s) => grupo.kinds.includes(s.kind))
          if (!secciones.length) return null
          return (
            <Fragment key={grupo.key}>
              <h4 className="guide-grupo-titulo">
                {t(grupo.tituloKey as TranslationKey)}
              </h4>
              <div className="guide-grid">
                {secciones.map((section) => (
                  <SectionCard key={section.kind} section={section} cobertura={cobertura} modules={modules} />
                ))}
                {grupo.key === 'texto' && traducciones.length > 0 && (
                  <section className="guide-card guide-traducciones">
                    <div className="guide-card-head">
                      <Icon name="columns" size={15} />
                      <span>{t('guide.traducciones')}</span>
                    </div>
                    <ul>
                      {traducciones.map((tr) => (
                        <li key={tr.name}>
                          <b className="guide-tr-nombre">
                            <TituloTraducido
                              text={moduleShortLabel(
                                modules.find((m) => m.name === tr.name) ?? { name: tr.name } as never
                              )}
                              lang={tr.lang}
                            />
                          </b>
                          {tr.profile && <small className="guide-tr-perfil"> · {t(PROFILE_KEYS[tr.profile] ?? '')}</small>}
                          <TextoTraducido
                            html={(tr.verse?.text ?? '').replace(/^(?:\s|&nbsp;|<br\s*\/?>)+/i, '')}
                            plain={(tr.verse?.text ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()}
                            lang={tr.lang}
                          />
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                {grupo.key === 'texto' && filas.length > 0 && (
                  <section className="guide-card guide-interlineal">
                    <div className="guide-card-head">
                      <Icon name="lexis" size={15} />
                      <span>{t('guide.interlineal')}</span>
                      <button
                        className="btn ghost small guide-inter-lexis"
                        onClick={() => {
                          void setNav(book, chapter, verse)
                          setView('lexis')
                        }}
                      >
                        <Icon name="search" size={12} /> {t('guide.abrirLexis')}
                      </button>
                    </div>
                    <table className="guide-inter-tabla">
                      <thead>
                        <tr>
                          <th>{t('guide.col.palabra')}</th>
                          <th>Strong</th>
                          <th>{t('guide.col.morfologia')}</th>
                          <th>{t('guide.col.glosa')}</th>
                          <th>RV60</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filas.map((f, i) => (
                          <tr key={`${f.strong}-${i}`}>
                            <td className="guide-inter-palabra">{f.palabra}</td>
                            <td className="guide-inter-strong">{f.strong}</td>
                            <td>{f.morfologia}</td>
                            <td>{f.glosaInter}</td>
                            <td>{f.esRv60}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </section>
                )}
              </div>
            </Fragment>
          )
        })}
      </div>

      {strongCodes.length > 0 && (
        <div className="exeg-list">
          {strongCodes.slice(0, 6).map((code) => (
            <ExegesisCard
              key={code}
              code={code}
              word="—"
              definition={null}
              modules={modules}
              onOpenRef={(refBook, refChapter, refVerse) => {
                void useAppStore.getState().setNav(refBook, refChapter, refVerse)
              }}
              onSend={(md) => void sendToWriting(md, `Exégesis ${code}`)}
            />
          ))}
        </div>
      )}

      {citations.length > 0 && (
        <div className="guide-sources">
          <span className="coverage-label">
            {t('assistant.sources', { count: citations.length })}
          </span>
          {citations.map(([module, entries]) => {
            const lang = modules.find((m) => m.name === module)?.lang
            return (
              <span
                key={module}
                className="coverage-chip"
                title={`${module} — ${entries.join(', ')}`}
              >
                <TituloTraducido
                  text={module.length > 30 ? `${module.slice(0, 28)}…` : module}
                  lang={lang}
                />
                {entries.length > 1 ? ` (${entries.length})` : ''}
              </span>
            )
          })}
        </div>
      )}
    </div>
  )
}
