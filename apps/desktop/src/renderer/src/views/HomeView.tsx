import { useEffect, useMemo, useState } from 'react'
import type { CSSProperties, JSX } from 'react'
import { useI18n } from '@keryx/i18n'
import type { DevCttDia, DevLibro, DevocionalesData, DevSeccion } from '@keryx/core'
import { api } from '../lib/api'
import { useAppStore } from '../store/appStore'
import { Icon } from '../components/Icon'

let cacheDev: DevocionalesData | null = null

type DiasMye = Record<string, { morning?: DevSeccion; evening?: DevSeccion }>
type DiasCtt = Record<string, DevCttDia>

function langDe(locale: string): 'es' | 'pt' | 'en' {
  const base = (locale || 'es').slice(0, 2).toLowerCase()
  if (base === 'pt') return 'pt'
  if (base === 'en') return 'en'
  return 'es'
}

function texto(t: Record<string, string | null> | null | undefined, lang: string): string {
  if (!t) return ''
  return t[lang] ?? t.es ?? t.en ?? Object.values(t).find((v) => Boolean(v)) ?? ''
}

function lista(t: Record<string, string[]> | undefined, lang: string): string[] {
  return t?.[lang] ?? t?.es ?? t?.en ?? []
}

function hoyKey(d = new Date()): string {
  return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function fechaLarga(locale: string): string {
  try {
    return new Date().toLocaleDateString(locale, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    })
  } catch {
    return hoyKey()
  }
}

function etiquetaDia(key: string, locale: string): string {
  const [m, d] = key.split('-').map(Number)
  try {
    return new Date(2000, (m || 1) - 1, d || 1).toLocaleDateString(locale, {
      day: 'numeric',
      month: 'long'
    })
  } catch {
    return key
  }
}

function resolverDia(dias: Record<string, unknown>, key: string): string {
  const claves = Object.keys(dias).sort()
  if (claves.includes(key)) return key
  const previas = claves.filter((k) => k <= key)
  return previas.at(-1) ?? claves[0] ?? key
}

const card: CSSProperties = {
  background: 'var(--panel, #fff)',
  border: '1px solid var(--border, #e5e1d8)',
  borderRadius: 16,
  padding: 22,
  display: 'flex',
  flexDirection: 'column',
  gap: 14,
  boxShadow: 'var(--shadow, 0 1px 2px rgba(0,0,0,.05))',
  minHeight: 0
}

const eyebrow: CSSProperties = {
  fontSize: 11,
  letterSpacing: '.14em',
  textTransform: 'uppercase',
  color: 'var(--muted, #8a8578)',
  fontWeight: 700
}

const h2: CSSProperties = {
  margin: '4px 0 0',
  fontSize: 22,
  lineHeight: 1.2,
  fontFamily: 'var(--serif, Georgia, serif)'
}

const parrafo: CSSProperties = { margin: '0 0 10px', lineHeight: 1.7, color: 'var(--text, #2a2723)' }

const verso: CSSProperties = {
  margin: '0 0 4px',
  fontStyle: 'italic',
  fontFamily: 'var(--serif, Georgia, serif)',
  fontSize: 16,
  lineHeight: 1.55
}

const ref: CSSProperties = { fontSize: 12, color: 'var(--muted, #8a8578)' }

const btn: CSSProperties = {
  marginTop: 'auto',
  alignSelf: 'flex-start',
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  background: 'transparent',
  border: '1px solid var(--border, #d8d3c8)',
  borderRadius: 999,
  padding: '7px 14px',
  cursor: 'pointer',
  color: 'var(--text, #2a2723)',
  fontSize: 13
}

export function HomeView(): JSX.Element {
  const { t } = useI18n()
  const locale = useAppStore((s) => s.settings.uiLocale)
  const lang = langDe(locale)
  const [data, setData] = useState<DevocionalesData | null>(cacheDev)
  const [error, setError] = useState<string | null>(null)
  const [lectura, setLectura] = useState<{ libro: 'mye' | 'ctt'; dia: string } | null>(null)

  useEffect(() => {
    if (cacheDev) return
    let cancelado = false
    api.devocionales
      .load()
      .then((d) => {
        cacheDev = d
        if (!cancelado) setData(d)
      })
      .catch((e: unknown) => {
        if (!cancelado) setError(e instanceof Error ? e.message : String(e))
      })
    return () => {
      cancelado = true
    }
  }, [])

  const hoy = hoyKey()

  if (lectura && data) {
    return (
      <LectorLibro
        libro={data.libros[lectura.libro]}
        clave={lectura.libro}
        dia={lectura.dia}
        lang={lang}
        locale={locale}
        onCerrar={() => setLectura(null)}
      />
    )
  }

  return (
    <div
      style={{
        padding: '28px 32px 40px',
        maxWidth: 1180,
        margin: '0 auto',
        position: 'relative',
        height: '100%',
        minHeight: 0,
        overflowY: 'auto'
      }}
    >
      <header style={{ marginBottom: 20 }}>
        <div style={eyebrow}>{fechaLarga(locale)}</div>
        <h1 style={{ margin: '6px 0 0', fontSize: 28, fontFamily: 'var(--serif, Georgia, serif)' }}>
          {t('home.subtitle')}
        </h1>
      </header>

      {error && <div style={{ color: '#b3261e' }}>{error}</div>}
      {!data && !error && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--muted, #8a8578)' }}>
          <span className="spinner" />
          {t('home.loading')}
        </div>
      )}

      {data && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
            gap: 20,
            alignItems: 'stretch'
          }}
        >
          <TarjetaMye
            libro={data.libros.mye}
            dia={hoy}
            lang={lang}
            locale={locale}
            onAbrir={(dia) => setLectura({ libro: 'mye', dia })}
          />
          <TarjetaCtt
            libro={data.libros.ctt}
            dia={hoy}
            lang={lang}
            locale={locale}
            onAbrir={(dia) => setLectura({ libro: 'ctt', dia })}
          />
        </div>
      )}
    </div>
  )
}

function TarjetaMye({
  libro,
  dia,
  lang,
  locale,
  onAbrir
}: {
  libro: DevLibro
  dia: string
  lang: string
  locale: string
  onAbrir: (dia: string) => void
}): JSX.Element {
  const { t } = useI18n()
  const dias = libro.dias as DiasMye
  const clave = resolverDia(dias, dia)
  const entrada = dias[clave] ?? {}
  const secciones: Array<{ id: 'morning' | 'evening'; etiqueta: string }> = [
    { id: 'morning', etiqueta: t('home.morning') },
    { id: 'evening', etiqueta: t('home.evening') }
  ]

  return (
    <section style={card}>
      <div>
        <div style={eyebrow}>{texto(libro.titulo, lang)}</div>
        <div style={h2}>{texto(libro.autor, lang)}</div>
      </div>
      {secciones.map(({ id, etiqueta }) => {
        const sec = entrada[id]
        if (!sec) return null
        const cuerpo = lista(sec.cuerpo, lang)
        return (
          <div key={id} style={{ borderTop: '1px solid var(--border, #ece8df)', paddingTop: 12 }}>
            <div style={eyebrow}>{etiqueta}</div>
            <p style={verso}>{texto(sec.versiculo, lang)}</p>
            {texto(sec.ref, lang) && <div style={ref}>{texto(sec.ref, lang)}</div>}
            <p style={{ ...parrafo, marginTop: 8 }}>{cuerpo.slice(0, 2).join(' ')}</p>
          </div>
        )
      })}
      <button style={btn} onClick={() => onAbrir(clave)}>
        {t('home.readMore')}
        <Icon name="history-forward" size={14} />
      </button>
      <div style={{ ...ref, marginTop: 4 }}>{etiquetaDia(clave, locale)}</div>
    </section>
  )
}

function TarjetaCtt({
  libro,
  dia,
  lang,
  locale,
  onAbrir
}: {
  libro: DevLibro
  dia: string
  lang: string
  locale: string
  onAbrir: (dia: string) => void
}): JSX.Element {
  const { t } = useI18n()
  const dias = libro.dias as unknown as DiasCtt
  const clave = resolverDia(dias, dia)
  const entrada = dias[clave]
  const cuerpo = entrada ? lista(entrada.cuerpo, lang) : []

  return (
    <section style={card}>
      <div>
        <div style={eyebrow}>{texto(libro.titulo, lang)}</div>
        <div style={h2}>{entrada ? texto(entrada.titulo, lang) : ''}</div>
        {entrada && texto(entrada.plan, lang) && <div style={{ ...ref, marginTop: 6 }}>{texto(entrada.plan, lang)}</div>}
      </div>
      <div style={{ borderTop: '1px solid var(--border, #ece8df)', paddingTop: 12 }}>
        <p style={parrafo}>{cuerpo.slice(0, 3).join(' ')}</p>
      </div>
      <button style={btn} onClick={() => onAbrir(clave)}>
        {t('home.readMore')}
        <Icon name="history-forward" size={14} />
      </button>
      <div style={{ ...ref, marginTop: 4 }}>{etiquetaDia(clave, locale)}</div>
    </section>
  )
}

function LectorLibro({
  libro,
  clave,
  dia,
  lang,
  locale,
  onCerrar
}: {
  libro: DevLibro
  clave: 'mye' | 'ctt'
  dia: string
  lang: string
  locale: string
  onCerrar: () => void
}): JSX.Element {
  const { t } = useI18n()
  const [actual, setActual] = useState(dia)
  const claves = useMemo(() => Object.keys(libro.dias).sort(), [libro.dias])
  const pos = claves.indexOf(actual)

  const ir = (delta: number): void => {
    const siguiente = claves[pos + delta]
    if (siguiente) setActual(siguiente)
  }

  return (
    <div
      style={{
        padding: '40px 32px 60px',
        maxWidth: 820,
        margin: '0 auto',
        height: '100%',
        minHeight: 0,
        overflowY: 'auto'
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '0 0 14px'
        }}
      >
        <button style={{ ...btn, marginTop: 0 }} onClick={onCerrar}>
          <Icon name="history-back" size={14} />
          {t('home.back')}
        </button>
        <div style={{ flex: 1 }}>
          <div style={eyebrow}>{texto(libro.titulo, lang)}</div>
          <strong style={{ fontFamily: 'var(--serif, Georgia, serif)' }}>{etiquetaDia(actual, locale)}</strong>
        </div>
        <button style={{ ...btn, marginTop: 0 }} onClick={() => ir(-1)} disabled={pos <= 0} title={t('home.prev')}>
          <Icon name="history-back" size={14} />
        </button>
        <button
          style={{ ...btn, marginTop: 0 }}
          onClick={() => ir(1)}
          disabled={pos >= claves.length - 1}
          title={t('home.next')}
        >
          <Icon name="history-forward" size={14} />
        </button>
      </div>

      {clave === 'mye' ? (
        <MyeDia entrada={(libro.dias as DiasMye)[actual]} lang={lang} />
      ) : (
        <CttDia entrada={(libro.dias as unknown as DiasCtt)[actual]} lang={lang} />
      )}
    </div>
  )
}

function MyeDia({ entrada, lang }: { entrada?: { morning?: DevSeccion; evening?: DevSeccion }; lang: string }): JSX.Element {
  const { t } = useI18n()
  if (!entrada) return <div style={ref}>â€”</div>
  const bloques: Array<{ id: 'morning' | 'evening'; etiqueta: string; sec?: DevSeccion }> = [
    { id: 'morning', etiqueta: t('home.morning'), sec: entrada.morning },
    { id: 'evening', etiqueta: t('home.evening'), sec: entrada.evening }
  ]
  return (
    <article>
      {bloques.map(({ id, etiqueta, sec }) =>
        sec ? (
          <section key={id} style={{ marginBottom: 32 }}>
            <div style={eyebrow}>{etiqueta}</div>
            <h2 style={{ ...h2, margin: '6px 0 8px' }}>{texto(sec.versiculo, lang)}</h2>
            {texto(sec.ref, lang) && <div style={{ ...ref, marginBottom: 14 }}>{texto(sec.ref, lang)}</div>}
            {lista(sec.cuerpo, lang).map((p, i) => (
              <p key={i} style={parrafo}>
                {p}
              </p>
            ))}
          </section>
        ) : null
      )}
    </article>
  )
}

function CttDia({ entrada, lang }: { entrada?: DevCttDia; lang: string }): JSX.Element {
  if (!entrada) return <div style={ref}>â€”</div>
  return (
    <article>
      <h2 style={{ ...h2, marginTop: 0, marginBottom: 6 }}>{texto(entrada.titulo, lang)}</h2>
      {texto(entrada.plan, lang) && <div style={{ ...ref, marginBottom: 16 }}>{texto(entrada.plan, lang)}</div>}
      {lista(entrada.cuerpo, lang).map((p, i) => (
        <p key={i} style={parrafo}>
          {p}
        </p>
      ))}
    </article>
  )
}

