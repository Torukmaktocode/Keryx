/**
 * Hermeneutica: checklist de 5 pasos. El boton de autocompletar MINA la
 * biblioteca real con codigo (0 tokens de IA): oraciones de los comentarios
 * que cubren el versiculo + entrada de diccionario del libro + tokens del
 * indice Strong para las palabras clave. Todo con cita [Modulo · entrada];
 * si un paso no tiene material, queda vacio (nunca se rellena).
 */
import { useEffect, useRef, useState } from 'react'
import { useI18n } from '@keryx/i18n'
import { CANONICAL_BOOKS, type LexisTokenPos, type ModuleCoverage } from '@keryx/core'
import {
  EMPTY_HERMENEUTIC_ANSWERS,
  HERMENEUTIC_STEPS,
  buildHermeneuticGuide,
  buildStudyFromChecklist,
  type HermeneuticAnswers
} from '@keryx/templates'
import { useAppStore } from '../store/appStore'
import { decodificarEntidades } from '../lib/lexisParsers'
import { api } from '../lib/api'

interface Props {
  reference: string
  book: string
  chapter: number
  verse: number | null
  coverage: ModuleCoverage[]
}

const stripHtml = (html: string): string =>
  decodificarEntidades(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()

const partirOraciones = (texto: string): string[] =>
  texto
    .split(/(?<=[.!?…])\s+(?=[A-ZÁÉÍÓÚÑ«“¿¡\d])/)
    .map((s) => s.trim())
    .filter((s) => s.length > 40 && s.length < 600)

/** Pools de palabras-clave por paso: solo mines sentences que hablen del tema. */
const POOLS: Partial<Record<keyof HermeneuticAnswers, RegExp>> = {
  genre: /(g[eé]nero|literari|apocal[ií]ptic|profec[ií]a|ep[ií]stola|evangelio|par[aá]bola|narrativ|salmo|sabidur[ií]a|lenguaje simb)/i,
  context: /(autor|escrib|destinatario|iglesia(s)? de|persecuci|patmos|destierro|prisi|imperio|romano|hist[oó]ric|fecha|a[nñ]o|contexto)/i,
  figures: /(figura|s[ií]mbol|imagen|met[aá]for|representa|prefigura|cumplimiento|alegor[ií]|escatolog|n[uú]mero)/i,
  bridge: /(aplica|aplicaci|hoy|nosotros|nuestra vida|pr[aá]ctic|presente|lecci[oó]n|implicaci|exhorta|iglesia actual)/i
}

/** Palabras funcionales que no sirven como "palabras clave" del original. */
const STRONG_MENORES = new Set(['G3588', 'G2532', 'G1161', 'G846', 'G1063', 'G1519', 'G1223', 'G1787', 'H853', 'H0'])

export function HermeneuticPanel({ reference, book, chapter, verse, coverage }: Props) {
  const { t } = useI18n()
  const sendToWriting = useAppStore((s) => s.sendToWriting)
  const modules = useAppStore((s) => s.modules)
  const [answers, setAnswers] = useState<HermeneuticAnswers>({
    ...EMPTY_HERMENEUTIC_ANSWERS,
    reference
  })
  const [done, setDone] = useState<Set<string>>(new Set())
  const [minando, setMinando] = useState(false)

  const dictStrongEs = modules.find(
    (m) =>
      (m.category === 'Dictionary' || m.category === 'Lexicon') &&
      /strong/i.test(m.name) &&
      /espa|espanol/i.test(m.name)
  )?.name
  const dictActual = modules.find((m) => m.category === 'Dictionary' && !/strong/i.test(m.name))?.name
  const libro = CANONICAL_BOOKS.find((b) => b.code === book)

  const mark = (id: string): void => {
    setDone((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const submit = (guide: boolean): void => {
    const md = guide
      ? buildHermeneuticGuide()
      : buildStudyFromChecklist({ ...answers, reference: answers.reference || reference })
    const portada = guide
      ? md
      : `# Estudio hermenéutico — ${answers.reference || reference}\n_${new Date().toLocaleDateString('es')}_ · fuentes de la biblioteca local\n\n${md}`
    void sendToWriting(portada, answers.reference || reference)
  }

  /* Expediente PRE-ARMADO: el minado corre solo al entrar (el pastor ratifica,
   * no redacta desde cero). Solo la "Gran idea" queda para el predicador. */
  const minoInicial = useRef('')
  useEffect(() => {
    const clave = `${book}:${chapter}:${verse}`
    if (minoInicial.current === clave || !verse) return
    minoInicial.current = clave
    setDone(new Set())
    void autocompletar()
  }, [book, chapter, verse])

  /** Minado de biblioteca por paso: oraciones que cumplen el pool, sin repetir,
   *  top 3 por paso, cada una con su cita. 0 tokens de IA. */
  const minarPaso = (
    id: keyof HermeneuticAnswers,
    oracionesPorModulo: Array<[string, string[]]>,
    refCita: string,
    used: Set<string>
  ): string => {
    const pool = POOLS[id]
    if (!pool) return ''
    const salida: string[] = []
    for (const [modulo, oraciones] of oracionesPorModulo) {
      for (const oracion of oraciones) {
        if (salida.length >= 3) return salida.join('\n')
        if (used.has(oracion) || !pool.test(oracion)) continue
        used.add(oracion)
        salida.push(`- ${oracion} [${modulo} · ${refCita}]`)
      }
    }
    return salida.join('\n')
  }

  const autocompletar = async (): Promise<void> => {
    if (!verse) return
    setMinando(true)
    try {
      const refCita = `${libro?.nameEs ?? book} ${chapter}:${verse}`
      // 1) comentarios que cubren el versiculo (top por hits) — fuente de pasos 1/2/4/5
      const comentarios = coverage
        .filter((c) => c.hits > 0)
        .sort((a, b) => b.hits - a.hits)
        .slice(0, 4)
        .map((c) => c.module)
      const oracionesPorModulo: Array<[string, string[]]> = []
      for (const modulo of comentarios) {
        try {
          const entrada = await api.bible.verse({ module: modulo, book, chapter, verse })
          const texto = entrada?.text ? stripHtml(entrada.text) : ''
          if (texto) oracionesPorModulo.push([modulo, partirOraciones(texto)])
        } catch {
          // comentario sin entrada para el verso: se salta
        }
      }
      // 2) entrada de diccionario del LIBRO (contexto/genre del libro)
      const clave = libro?.nameEs ?? ''
      if (dictActual && clave) {
        try {
          const entrada = await api.dict.lookup({ module: dictActual, key: clave })
          if (entrada) oracionesPorModulo.push([dictActual, partirOraciones(stripHtml(entrada))])
        } catch {
          // sin entrada del libro
        }
      }
      const used = new Set<string>()
      const respuestas: Partial<HermeneuticAnswers> = {}
      for (const paso of ['genre', 'context', 'figures', 'bridge'] as const) {
        respuestas[paso] = minarPaso(paso, oracionesPorModulo, refCita, used)
      }
      // 3) palabras clave en el original: tokens REALES del indice Strong
      if (dictStrongEs) {
        try {
          const capitulos = await api.lexis.tokens({ book, chapter })
          const verso = capitulos.find((v) => v.verse === verse)
          const claves = (verso?.toks ?? [])
            .filter((tk: LexisTokenPos) => tk.strongs[0] && !STRONG_MENORES.has(tk.strongs[0]))
            .sort((a: LexisTokenPos, b: LexisTokenPos) => b.gloss.length - a.gloss.length)
            .slice(0, 5)
          const lineas: string[] = []
          for (const tk of claves) {
            const strong = tk.strongs[0]
            const def = await api.dict.lookup({ module: dictStrongEs, key: strong }).catch(() => null)
            const primera = def ? stripHtml(def).split(/(?<=[.!?])\s/)[0] : ''
            const recorte = primera.length > 220 ? primera.slice(0, 220).trimEnd() + '…' : primera
            lineas.push(`- ${strong} (${tk.gloss}) — ${recorte} [${dictStrongEs} · ${strong}]`)
          }
          respuestas.originals = lineas.join('\n')
        } catch {
          // indice no disponible: el paso queda vacio
        }
      }
      setAnswers((prev) => ({ ...prev, ...respuestas, reference: prev.reference || reference }))
      setDone((prev) => {
        const next = new Set(prev)
        for (const paso of HERMENEUTIC_STEPS) {
          if ((respuestas[paso.id] ?? '') !== '') next.add(paso.id)
        }
        return next
      })
    } finally {
      setMinando(false)
    }
  }

  return (
    <div className="herm">
      <div className="herm-head">
        <label className="herm-ref">
          {t('hermeneutics.reference')}
          <input
            className="input"
            value={answers.reference}
            onChange={(e) => setAnswers((prev) => ({ ...prev, reference: e.target.value }))}
            placeholder={reference}
          />
        </label>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            className="btn"
            onClick={() => void autocompletar()}
            disabled={minando || !verse}
            title={t('hermeneutics.mineHint')}
          >
            {minando ? t('study.searching') : t('hermeneutics.mine')}
          </button>
          <button className="btn" onClick={() => submit(true)}>
            {t('hermeneutics.guide')}
          </button>
          <button className="btn primary" onClick={() => submit(false)}>
            {t('hermeneutics.send')}
          </button>
        </div>
      </div>

      <div className="herm-progress muted">
        {t('hermeneutics.progress', { done: done.size, total: HERMENEUTIC_STEPS.length })}
      </div>

      {HERMENEUTIC_STEPS.map((step) => {
        const isDone = done.has(step.id)
        return (
          <div className={`herm-step ${isDone ? 'done' : ''}`} key={step.id}>
            <div className="herm-step-head">
              <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <input type="checkbox" checked={isDone} onChange={() => mark(step.id)} />
                <strong>{t(`hermeneutics.step.${step.id}.title`)}</strong>
              </label>
            </div>
            <span className="muted" style={{ fontSize: 12 }}>
              {t(`hermeneutics.step.${step.id}.help`)}
            </span>
            <textarea
              className="textarea"
              placeholder={t(`hermeneutics.step.${step.id}.placeholder`)}
              value={answers[step.id]}
              onChange={(e) =>
                setAnswers((prev) => ({ ...prev, [step.id]: e.target.value }) as HermeneuticAnswers)
              }
            />
          </div>
        )
      })}

      <div className="herm-step">
        <div className="herm-step-head">
          <strong>{t('hermeneutics.bigIdea.title')}</strong>
        </div>
        <span className="muted" style={{ fontSize: 12 }}>
          {t('hermeneutics.bigIdea.help')}
        </span>
        <textarea
          className="textarea"
          placeholder={t('hermeneutics.bigIdea.placeholder')}
          value={answers.bigIdea}
          onChange={(e) => setAnswers((prev) => ({ ...prev, bigIdea: e.target.value }))}
        />
      </div>
    </div>
  )
}
