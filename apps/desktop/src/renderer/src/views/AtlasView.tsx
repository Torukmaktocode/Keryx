/*
 * Keryx Atlas 2.0 — exploración geográfica bíblica.
 * Motor MapLibre (teselas raster atribuidas + clustering + etiquetas
 * adaptativas) con caída a Natural Earth sin red, y motor SVG compatible
 * cuando no hay WebGL (Macs Intel antiguos, Windows viejos). Búsqueda
 * universal (lugares ES/EN + alias + referencias bíblicas) vía IPC SQLite.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { bookName, CANONICAL_BOOKS, type AtlasResultado, type LugarDetalle } from '@keryx/core'
import type { LugarClasico } from '@keryx/core/atlas-clasicos'
import { useAppStore } from '../store/appStore'
import { useI18n, type I18nValue, type TranslationKey } from '@keryx/i18n'
import { api } from '../lib/api'
import { parseReference } from '../lib/reference'
import { AtlasMapLibre } from './atlas/AtlasMapLibre'
import { AtlasMapSvg } from './atlas/AtlasMapSvg'
import type { CapasAtlas, EstiloMapa } from './atlas/estilosMapa'

type Categoria = 'todos' | 'ciudades' | 'montanas' | 'aguas' | 'tierras' | 'politicas'

interface Sugerencia extends AtlasResultado {
  ref?: string
}

const CENTRO_INICIAL = { lon: 35.2, lat: 31.8, zoom: 6.6 }

const TIPOS_CATEGORIA: Record<Exclude<Categoria, 'todos'>, string[]> = {
  ciudades: ['city', 'town', 'village'],
  montanas: ['mountain'],
  aguas: ['river', 'sea', 'lake'],
  tierras: ['valley', 'desert', 'camp', 'other'],
  politicas: ['region', 'kingdom', 'empire']
}

const esWebglDisponible = (): boolean => {
  try {
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl') || c.getContext('experimental-webgl'))
  } catch {
    return false
  }
}

const kt = (k: string): TranslationKey => k as TranslationKey

export function AtlasView() {
  const { t } = useI18n()
  const settings = useAppStore((s) => s.settings)
  const updateSettings = useAppStore((s) => s.updateSettings)
  const setNav = useAppStore((s) => s.setNav)
  const setView = useAppStore((s) => s.setView)
  const openStudyTarget = useAppStore((s) => s.openStudyTarget)
  const notify = useAppStore((s) => s.notify)

  const guardado = settings.atlas
  const motorMaplibre = useMemo(esWebglDisponible, [])

  const [lugares, setLugares] = useState<LugarDetalle[]>([])
  const [errorCarga, setErrorCarga] = useState<string | null>(null)
  const [consulta, setConsulta] = useState('')
  const [sugerencias, setSugerencias] = useState<Sugerencia[]>([])
  const [abreSugerencias, setAbreSugerencias] = useState(false)
  const [testamento, setTestamento] = useState<'all' | 'ot' | 'nt'>('all')
  const [soloConfirmados, setSoloConfirmados] = useState(false)
  const [seleccion, setSeleccion] = useState<LugarDetalle | null>(null)
  const [clasicoSel, setClasicoSel] = useState<LugarClasico | null>(null)
  const [pasaje, setPasaje] = useState<{ libro: string; capitulo?: number; lugares: LugarDetalle[]; etiqueta: string } | null>(null)
  const [resaltados, setResaltados] = useState<Set<string>>(new Set())
  const [categoria, setCategoria] = useState<Categoria>('todos')
  const [cercanos, setCercanos] = useState<AtlasResultado[] | null>(null)
  const [panelAbierto, setPanelAbierto] = useState(guardado?.panelAbierto ?? true)
  const [estilo, setEstilo] = useState<EstiloMapa>(guardado?.estilo ?? 'clasico')
  const [capas, setCapas] = useState<CapasAtlas>({
    etiquetas: guardado?.capas?.etiquetas ?? true,
    probables: guardado?.capas?.probables ?? true,
    clasicos: false
  })
  const [clasicosDatos, setClasicosDatos] = useState<LugarClasico[] | null>(null)
  const [sinRed, setSinRed] = useState(false)
  const [centroDeseado, setCentroDeseado] = useState<{ lon: number; lat: number; zoom: number } | null>(null)
  const [ajusteDeseado, setAjusteDeseado] = useState<{ w: number; s: number; e: number; n: number } | null>(null)
  const vistaRef = useRef({ lon: guardado?.lon ?? CENTRO_INICIAL.lon, lat: guardado?.lat ?? CENTRO_INICIAL.lat, zoom: guardado?.zoom ?? CENTRO_INICIAL.zoom })

  /* Carga de todos los lugares por IPC una única vez. */
  useEffect(() => {
    let vivo = true
    api.atlas
      .todo({})
      .then((filas) => {
        if (vivo) setLugares(filas)
      })
      .catch((e: unknown) => {
        if (vivo) setErrorCarga(e instanceof Error ? e.message : String(e))
      })
    return () => {
      vivo = false
    }
  }, [])

  const filtrados = useMemo(
    () =>
      lugares.filter((l) => {
        if (testamento !== 'all' && l.testamento !== 'ambos' && l.testamento !== testamento) return false
        if (soloConfirmados && l.certeza === 'aproximada') return false
        return true
      }),
    [lugares, testamento, soloConfirmados]
  )

  const destacados = useMemo(
    () =>
      [...filtrados]
        .sort((a, b) => b.refs.length - a.refs.length)
        .slice(0, 14),
    [filtrados]
  )

  const porCategoria = useMemo(() => {
    if (categoria === 'todos') return []
    const tipos = TIPOS_CATEGORIA[categoria]
    return filtrados.filter((l) => tipos.includes(l.tipo))
  }, [categoria, filtrados])

  /* Persistencia de la vista (posición, estilo, capas, panel, historial). */
  const persistir = useCallback(
    (parche: Partial<NonNullable<typeof settings.atlas>>) => {
      const actual = useAppStore.getState().settings.atlas
      void updateSettings({
        atlas: { ...(actual ?? {}), ...parche }
      }).catch(() => undefined)
    },
    [updateSettings]
  )

  const onVista = useCallback(
    (lon: number, lat: number, zoom: number) => {
      vistaRef.current = { lon, lat, zoom }
      persistir({ lon: Number(lon.toFixed(4)), lat: Number(lat.toFixed(4)), zoom: Number(zoom.toFixed(2)) })
    },
    [persistir]
  )

  const enHistorial = useCallback(
    (entrada: string) => {
      const actual = settings.atlas?.historial ?? []
      return [entrada, ...actual.filter((h) => h.split('|')[1] !== entrada.split('|')[1])].slice(0, 12)
    },
    [settings.atlas?.historial]
  )

  const seleccionar = useCallback(
    (lugar: LugarDetalle | null) => {
      setClasicoSel(null)
      setSeleccion(lugar)
      setCercanos(null)
      if (lugar) {
        setResaltados(new Set([lugar.id]))
        setCategoria('todos')
        setPasaje(null)
        setPanelAbierto(true)
        setAjusteDeseado(null)
        setCentroDeseado({ lon: lugar.lon, lat: lugar.lat, zoom: Math.max(vistaRef.current.zoom, 9.5) })
        persistir({ historial: enHistorial(`l|${lugar.id}|${lugar.nombreEs}`) })
      } else {
        setResaltados(new Set())
      }
    },
    [persistir, enHistorial]
  )

  const abrePasaje = useCallback(
    (libro: string, capitulo?: number) => {
      api.atlas
        .pasaje(libro, capitulo)
        .then((lgs) => {
          const info = CANONICAL_BOOKS.find((b) => b.code === libro)
          const etiqueta = info ? `${bookName(info, 'es')}${capitulo ? ` ${capitulo}` : ''}` : libro
          setPasaje({ libro, capitulo, lugares: lgs, etiqueta })
          setSeleccion(null)
          setClasicoSel(null)
          setCategoria('todos')
          setPanelAbierto(true)
          const ids = new Set(lgs.map((l) => l.id))
          setResaltados(ids)
          if (lgs.length > 0) {
            const w = Math.min(...lgs.map((l) => l.lon))
            const e = Math.max(...lgs.map((l) => l.lon))
            const s = Math.min(...lgs.map((l) => l.lat))
            const n = Math.max(...lgs.map((l) => l.lat))
            setCentroDeseado(null)
            setAjusteDeseado({ w, s, e, n })
          }
          const hist = `p|${libro}|${capitulo ?? ''}|${etiqueta}`
          persistir({ historial: enHistorial(hist) })
        })
        .catch((e: unknown) => notify(e instanceof Error ? e.message : String(e)))
    },
    [notify, persistir, enHistorial]
  )

  /* Autocompletado: lugares por nombre/alias ES-EN + entrada de pasaje. */
  useEffect(() => {
    const q = consulta.trim()
    if (!q) {
      setSugerencias([])
      setAbreSugerencias(false)
      return
    }
    const timer = window.setTimeout(() => {
      const pRef = parseReference(q)
      api.atlas
        .buscar({ q, testamento, limite: 8 })
        .then((filas) => {
          const salida: Sugerencia[] = filas.map((f) => ({
            ...f,
            ref: f.refPrincipal
          }))
          if (pRef) {
            salida.unshift({
              id: `__ref__${pRef.book}:${pRef.chapter ?? 1}`,
              nombre: '',
              nombreEs: q,
              tipo: 'other',
              region: '',
              refPrincipal: '',
              testamento: 'ot',
              probable: false,
              peso: 0,
              ref: `__pasaje__${pRef.book}:${pRef.chapter ?? 1}`
            })
          }
          setSugerencias(salida)
          setAbreSugerencias(true)
        })
        .catch(() => undefined)
    }, 150)
    return () => window.clearTimeout(timer)
  }, [consulta, testamento])

  const alElegirSugerencia = (s: Sugerencia): void => {
    setAbreSugerencias(false)
    setConsulta(s.nombreEs)
    if (s.ref?.startsWith('__pasaje__')) {
      const m = s.ref.slice('__pasaje__'.length).split(':')
      const libro = m[0]
      const cap = m[1] ? Number(m[1]) : undefined
      abrePasaje(libro, cap)
      return
    }
    api.atlas
      .lugar(s.id)
      .then((det) => seleccionar(det))
      .catch(() => undefined)
  }

  const capasCambiadas = (nuevas: Partial<CapasAtlas>): void => {
    const siguientes = { ...capas, ...nuevas }
    setCapas(siguientes)
    persistir({ capas: { etiquetas: siguientes.etiquetas, probables: siguientes.probables } })
    if (nuevas.clasicos && !clasicosDatos) {
      import('@keryx/core/atlas-clasicos')
        .then((m) => setClasicosDatos(m.ATLAS_CLASICOS.filter((c) => !c.nombre.startsWith('-'))))
        .catch(() => undefined)
    }
  }

  const recentrar = (): void => {
    setSeleccion(null)
    setClasicoSel(null)
    setPasaje(null)
    setResaltados(new Set())
    setCategoria('todos')
    setAjusteDeseado(null)
    setCentroDeseado({ ...CENTRO_INICIAL })
  }

  const verCercanos = (): void => {
    if (!seleccion) return
    api.atlas
      .cercanos({ id: seleccion.id, km: 40, limite: 12 })
      .then((filas) => setCercanos(filas))
      .catch((e: unknown) => notify(e instanceof Error ? e.message : String(e)))
  }

  const explorarRegion = (): void => {
    if (!seleccion || !seleccion.region) return
    api.atlas
      .region(seleccion.region)
      .then((filas) => {
        const det = lugares.filter((l) => filas.some((f) => f.id === l.id))
        setResaltados(new Set(det.map((l) => l.id)))
        setSeleccion(null)
        setPasaje(null)
        setCategoria('todos')
        if (det.length > 0) {
          const w = Math.min(...det.map((l) => l.lon))
          const e = Math.max(...det.map((l) => l.lon))
          const s = Math.min(...det.map((l) => l.lat))
          const n = Math.max(...det.map((l) => l.lat))
          setCentroDeseado(null)
          setAjusteDeseado({ w, s, e, n })
        }
      })
      .catch((e: unknown) => notify(e instanceof Error ? e.message : String(e)))
  }

  const refChip = (libro: string, capitulo: number, versiculo: number): string => {
    const info = CANONICAL_BOOKS.find((b) => b.code === libro)
    return info ? `${bookName(info, 'es')} ${capitulo}:${versiculo}` : `${libro} ${capitulo}:${versiculo}`
  }

  const abrirRef = (lugar: LugarDetalle, libro: string, capitulo: number, versiculo?: number): void => {
    openStudyTarget({ dictKey: lugar.nombre, book: libro, chapter: capitulo, verse: versiculo })
    setNav(libro, capitulo, versiculo)
  }

  const abrirPasajeLector = (): void => {
    if (!pasaje) return
    setNav(pasaje.libro, pasaje.capitulo ?? 1)
    setView('reader')
  }

  return (
    <div className="view-body atlas" style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Barra superior */}
      <div className="atlas-barra">
        <div className="atlas-buscador">
          <input
            className="input"
            placeholder={t('atlas.buscar')}
            value={consulta}
            onChange={(e) => setConsulta(e.target.value)}
            onFocus={() => {
              if (sugerencias.length) setAbreSugerencias(true)
            }}
            onBlur={() => window.setTimeout(() => setAbreSugerencias(false), 150)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && sugerencias.length > 0) alElegirSugerencia(sugerencias[0])
              if (e.key === 'Escape') setAbreSugerencias(false)
            }}
            aria-label={t('atlas.buscar')}
          />
          {abreSugerencias && sugerencias.length > 0 && (
            <div className="atlas-sugerencias" role="listbox">
              {sugerencias.map((s) => (
                <button key={s.id} className="atlas-sugerencia" onMouseDown={(e) => { e.preventDefault(); alElegirSugerencia(s) }}>
                  <span className="atlas-sugerencia-nombre">{s.nombreEs}</span>
                  <span className="atlas-sugerencia-meta">
                    {s.ref?.startsWith('__pasaje__')
                      ? t('atlas.verPasaje')
                      : [tipoEtiqueta(s.tipo, t), s.region].filter(Boolean).join(' · ')}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="seg">
          {(['all', 'ot', 'nt'] as const).map((v) => (
            <button
              key={v}
              className={`seg-btn ${testamento === v ? 'active' : ''}`}
              onClick={() => setTestamento(v)}
            >
              {v === 'all' ? t('atlas.todos') : v === 'ot' ? t('atlas.at') : t('atlas.nt')}
            </button>
          ))}
        </div>
        <div className="seg">
          {(['clasico', 'relieve', 'satelite', 'minimalista'] as const).map((v) => (
            <button
              key={v}
              className={`seg-btn ${estilo === v ? 'active' : ''}`}
              disabled={v !== 'clasico' && v !== 'relieve' && !motorMaplibre}
              title={v !== 'clasico' && v !== 'relieve' && !motorMaplibre ? t('atlas.modoCompat') : undefined}
              onClick={() => {
                setEstilo(v)
                persistir({ estilo: v })
              }}
            >
              {t(kt(`atlas.estilo.${v}`))}
            </button>
          ))}
        </div>
        <button
          className={`btn small ${soloConfirmados ? '' : 'ghost'}`}
          aria-pressed={soloConfirmados}
          title={t('atlas.soloConfirmadosHint')}
          onClick={() => setSoloConfirmados((v) => !v)}
        >
          {t('atlas.soloConfirmados')}
        </button>
        <button className="btn small ghost" onClick={recentrar} title={t('atlas.recentrar')}>
          ⌖
        </button>
        <button className="btn small ghost" onClick={() => void useAppStore.getState().toggleFullscreen()} title={t('app.toggleFullscreen')}>
          ⛶
        </button>
      </div>

      {sinRed && (
        <div className="atlas-aviso">
          {t('atlas.sinConexion')}
          <button className="btn small ghost" onClick={() => window.location.reload()}>{t('atlas.reintentar')}</button>
        </div>
      )}
      {errorCarga && <div className="atlas-aviso">{t('common.error')}: {errorCarga}</div>}

      {/* Mapa + panel */}
      <div className="atlas-cuerpo" style={{ display: 'flex', flex: 1, minHeight: 0, gap: 10, padding: '0 12px 12px' }}>
        <div className="card atlas-mapa" style={{ flex: 1, overflow: 'hidden', position: 'relative' }}>
          {motorMaplibre ? (
            <AtlasMapLibre
              lugares={filtrados}
              seleccionId={seleccion?.id ?? null}
              resaltados={resaltados}
              estilo={estilo}
              capas={capas}
              vistaInicial={{ lon: vistaRef.current.lon, lat: vistaRef.current.lat, zoom: vistaRef.current.zoom }}
              centroDeseado={centroDeseado}
              ajusteDeseado={ajusteDeseado}
              onSeleccion={seleccionar}
              onVista={onVista}
              onSinRed={setSinRed}
              clasicos={capas.clasicos ? clasicosDatos : null}
              onSeleccionClasico={(c) => {
                setClasicoSel(c)
                setSeleccion(null)
                setPasaje(null)
                setPanelAbierto(true)
              }}
            />
          ) : (
            <AtlasMapSvg
              lugares={filtrados}
              seleccionId={seleccion?.id ?? null}
              resaltados={resaltados}
              estilo={estilo}
              capas={capas}
              vistaInicial={{ lon: vistaRef.current.lon, lat: vistaRef.current.lat, zoom: vistaRef.current.zoom }}
              centroDeseado={centroDeseado}
              ajusteDeseado={ajusteDeseado}
              onSeleccion={seleccionar}
              onVista={onVista}
              onSinRed={setSinRed}
              clasicos={capas.clasicos ? clasicosDatos : null}
              onSeleccionClasico={(c) => {
                setClasicoSel(c)
                setSeleccion(null)
                setPasaje(null)
                setPanelAbierto(true)
              }}
            />
          )}
          <div className="atlas-capas">
            <button className={`btn small ${capas.etiquetas ? '' : 'ghost'}`} onClick={() => capasCambiadas({ etiquetas: !capas.etiquetas })}>{t('atlas.capa.etiquetas')}</button>
            <button className={`btn small ${capas.probables ? '' : 'ghost'}`} onClick={() => capasCambiadas({ probables: !capas.probables })}>{t('atlas.capa.probables')}</button>
            <button className={`btn small ${capas.clasicos ? '' : 'ghost'}`} onClick={() => capasCambiadas({ clasicos: !capas.clasicos })}>{t('atlas.clasicos')}</button>
          </div>
        </div>

        <aside className={`card atlas-panel ${panelAbierto ? '' : 'cerrado'}`} style={{ width: panelAbierto ? 320 : 44, overflow: 'auto', padding: 12 }}>
          <button className="btn small ghost atlas-panel-toggle" onClick={() => { setPanelAbierto(!panelAbierto); persistir({ panelAbierto: !panelAbierto }) }} aria-expanded={panelAbierto}>
            {panelAbierto ? '»' : '«'}
          </button>
          {panelAbierto && (
            <PanelContenido
              modo={seleccion ? 'lugar' : clasicoSel ? 'clasico' : pasaje ? 'pasaje' : categoria !== 'todos' ? 'categoria' : 'explorar'}
              seleccion={seleccion}
              clasicoSel={clasicoSel}
              pasaje={pasaje}
              destacados={destacados}
              categoria={categoria}
              porCategoria={porCategoria}
              cercanos={cercanos}
              filtrados={filtrados}
              seleccionar={seleccionar}
              setCategoria={setCategoria}
              verCercanos={verCercanos}
              explorarRegion={explorarRegion}
              abrirRef={abrirRef}
              abrirPasajeLector={abrirPasajeLector}
              refChip={refChip}
              t={t}
              historial={settings.atlas?.historial ?? []}
              alHistorial={(h) => {
                const partes = h.split('|')
                if (partes[0] === 'l') {
                  api.atlas.lugar(partes[1]).then((det) => seleccionar(det)).catch(() => undefined)
                } else if (partes[0] === 'p') {
                  abrePasaje(partes[1], partes[2] ? Number(partes[2]) : undefined)
                }
              }}
              setConsulta={setConsulta}
            />
          )}
        </aside>
      </div>
    </div>
  )
}

function tipoEtiqueta(tipo: string, t: I18nValue['t']): string {
  return t(kt(`atlas.tipo.${tipo}`))
}

type PanelProps = {
  modo: 'explorar' | 'lugar' | 'clasico' | 'pasaje' | 'categoria'
  seleccion: LugarDetalle | null
  clasicoSel: LugarClasico | null
  pasaje: { libro: string; capitulo?: number; lugares: LugarDetalle[]; etiqueta: string } | null
  destacados: LugarDetalle[]
  categoria: Categoria
  porCategoria: LugarDetalle[]
  cercanos: AtlasResultado[] | null
  filtrados: LugarDetalle[]
  seleccionar: (l: LugarDetalle | null) => void
  setCategoria: (c: Categoria) => void
  verCercanos: () => void
  explorarRegion: () => void
  abrirRef: (l: LugarDetalle, libro: string, capitulo: number, versiculo?: number) => void
  abrirPasajeLector: () => void
  refChip: (libro: string, capitulo: number, versiculo: number) => string
  t: I18nValue['t']
  historial: string[]
  alHistorial: (h: string) => void
  setConsulta: (q: string) => void
}

function PanelContenido(p: PanelProps) {
  const t = p.t
  if (p.modo === 'clasico' && p.clasicoSel) {
    const c = p.clasicoSel
    const desde = c.desde !== null ? c.desde : c.hasta
    const hasta = c.hasta !== null ? c.hasta : c.desde
    const min = Math.min(desde ?? 0, hasta ?? 0)
    const max = Math.max(desde ?? 0, hasta ?? 0)
    const anio = (n: number): string => (n < 0 ? `${Math.abs(n)} a. C.` : `${n} d. C.`)
    return (
      <div>
        <h3 style={{ marginTop: 0 }}>{c.nombre}</h3>
        <p className="muted" style={{ marginTop: -6 }}>
          {c.lat.toFixed(4)}, {c.lon.toFixed(4)}
        </p>
        <p className="muted">{min || max ? `${anio(min)}  → ${anio(max)}` : ''}</p>
        <p className="muted" style={{ fontSize: 12, marginTop: 14 }}>Pleiades (CC BY 3.0) — pleiades.stoa.org</p>
      </div>
    )
  }
  if (p.modo === 'pasaje' && p.pasaje) {
    return (
      <div>
        <h3 style={{ marginTop: 0 }}>{p.pasaje.etiqueta}</h3>
        <p className="muted" style={{ marginTop: -6 }}>{t('atlas.pasajeLugares', { n: p.pasaje.lugares.length })}</p>
        <div className="atlas-lista">
          {p.pasaje.lugares.map((l) => (
            <button key={l.id} className="atlas-fila" onClick={() => p.seleccionar(l)}>
              <b>{l.nombreEs}</b>
              <span className="muted">{[tipoEtiqueta(l.tipo, p.t), l.region].filter(Boolean).join(' · ')}</span>
            </button>
          ))}
        </div>
        {p.pasaje.lugares.length === 0 && <p className="muted">{t('atlas.sinLugaresPasaje')}</p>}
        <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
          <button className="btn small" onClick={p.abrirPasajeLector}>{t('atlas.abrirLector')}</button>
        </div>
      </div>
    )
  }
  if (p.modo === 'categoria') {
    return (
      <div>
        <div className="coverage-row" style={{ marginTop: 0 }}>
          <span className="coverage-label">{t('atlas.categorias')}</span>
          <div className="coverage-chips">
            {(['todos', 'ciudades', 'montanas', 'aguas', 'tierras', 'politicas'] as const).map((c) => (
              <button key={c} className={`coverage-chip ${p.categoria === c ? 'active' : ''}`} onClick={() => p.setCategoria(c)}>
                {p.t(kt(`atlas.categoria.${c}`))}
              </button>
            ))}
          </div>
        </div>
        <div className="atlas-lista" style={{ marginTop: 10 }}>
          {p.porCategoria.map((l) => (
            <button key={l.id} className="atlas-fila" onClick={() => p.seleccionar(l)}>
              <b>{l.nombreEs}</b>
              <span className="muted">{[tipoEtiqueta(l.tipo, p.t), l.region].filter(Boolean).join(' · ')}</span>
            </button>
          ))}
        </div>
      </div>
    )
  }
  if (p.modo === 'lugar' && p.seleccion) {
    const s = p.seleccion
    return (
      <div>
        <h3 style={{ marginTop: 0 }}>{s.nombreEs}</h3>
        <p className="muted" style={{ marginTop: -6 }}>
          {s.nombre !== s.nombreEs && `${s.nombre} · `}
          {s.lat.toFixed(4)}, {s.lon.toFixed(4)}
        </p>
        <div className="atlas-badges">
          <span className={`atlas-badge atlas-badge-${s.certeza}`}>{p.t(kt(`atlas.certeza.${s.certeza}`))}</span>
          <span className="atlas-badge">{tipoEtiqueta(s.tipo, p.t)}</span>
          {s.region && <span className="atlas-badge">{s.region}</span>}
          {s.periodo && <span className="atlas-badge">{p.t(kt(`atlas.periodo.${s.periodo}`))}</span>}
        </div>
        {s.alias.length > 0 && (
          <p className="muted" style={{ marginTop: 10 }}>
            <b>{t('atlas.alias')}:</b> {s.alias.join(' · ')}
          </p>
        )}
        {s.desc && <p style={{ marginTop: 10 }}>{s.desc}</p>}
        <div className="coverage-row" style={{ marginTop: 10 }}>
          <span className="coverage-label">{t('atlas.pasajes')}</span>
          <div className="coverage-chips">
            {s.refsParsed.slice(0, 14).map((r, i) => (
              <button key={`${r.libro}${r.capitulo}${r.versiculo}${i}`} className="coverage-chip" onClick={() => p.abrirRef(s, r.libro, r.capitulo, r.versiculo)}>
                {p.refChip(r.libro, r.capitulo, r.versiculo)}
              </button>
            ))}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
          <button className="btn small" onClick={() => p.abrirRef(s, s.refsParsed[0]?.libro ?? 'Gen', s.refsParsed[0]?.capitulo ?? 1, s.refsParsed[0]?.versiculo)}>
            {t('atlas.abrirEstudio')}
          </button>
          {s.region && (
            <button className="btn small ghost" onClick={p.explorarRegion}>{t('atlas.explorarRegion')}</button>
          )}
          <button className="btn small ghost" onClick={p.verCercanos}>{t('atlas.cercanos')}</button>
        </div>
        {p.cercanos && (
          <div className="atlas-lista" style={{ marginTop: 10 }}>
            <span className="coverage-label">{t('atlas.cercanos')}</span>
            {p.cercanos.map((c) => (
              <button key={c.id} className="atlas-fila" onClick={() => { api.atlas.lugar(c.id).then((det) => p.seleccionar(det)).catch(() => undefined) }}>
                <b>{c.nombreEs}</b>
                <span className="muted">{[tipoEtiqueta(c.tipo, p.t), c.region].filter(Boolean).join(' · ')}</span>
              </button>
            ))}
            {p.cercanos.length === 0 && <p className="muted">{t('atlas.sinCercanos')}</p>}
          </div>
        )}
        <p className="muted" style={{ fontSize: 12, marginTop: 14 }}>{s.fuente}</p>
      </div>
    )
  }
  /* explorar */
  return (
    <div>
      <h3 style={{ marginTop: 0 }}>{t('atlas.titulo')}</h3>
      <p className="muted" style={{ marginTop: -6 }}>{t('atlas.intro')}</p>
      <div className="coverage-row" style={{ marginTop: 6 }}>
        <span className="coverage-label">{t('atlas.categorias')}</span>
        <div className="coverage-chips">
          {(['ciudades', 'montanas', 'aguas', 'tierras', 'politicas'] as const).map((c) => (
            <button key={c} className="coverage-chip" onClick={() => p.setCategoria(c)}>
              {p.t(kt(`atlas.categoria.${c}`))}
            </button>
          ))}
        </div>
      </div>
      <div className="coverage-row" style={{ marginTop: 8 }}>
        <span className="coverage-label">{t('atlas.destacados')}</span>
        <div className="coverage-chips">
          {p.destacados.slice(0, 14).map((l) => (
            <button key={l.id} className="coverage-chip" onClick={() => p.seleccionar(l)}>
              {l.nombreEs}
            </button>
          ))}
        </div>
      </div>
      {p.historial.length > 0 && (
        <div className="coverage-row" style={{ marginTop: 8 }}>
          <span className="coverage-label">{t('atlas.historial')}</span>
          <div className="coverage-chips">
            {p.historial.slice(0, 8).map((h) => (
              <button key={h} className="coverage-chip" onClick={() => p.alHistorial(h)}>
                {h.startsWith('l|') ? t('atlas.historialLugar') : t('atlas.historialPasaje')}
              </button>
            ))}
          </div>
        </div>
      )}
      <p className="muted" style={{ fontSize: 12, marginTop: 14 }}>{p.t('atlas.total', { n: p.filtrados.length })}</p>
    </div>
  )
}
