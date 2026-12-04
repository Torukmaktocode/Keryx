/**
 * Keryx Atlas — geografía bíblica histórica (Fase 1, MVP).
 * 0 tokens, datos locales (OpenBible.info Bible Geocoding, CC BY 4.0),
 * sin servidores de teselas: el mapa se dibuja en SVG con proyección
 * equirectangular y cuerpos de agua mínimos para orientar.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { ATLAS_LUGARES, CANONICAL_BOOKS, type LugarAtlas } from '@keryx/core'
import { useAppStore } from '../store/appStore'
import { useI18n } from '@keryx/i18n'
import { normaliza } from '../lib/atlasBusqueda'

/* Cuerpos de agua mínimos: costa del Mediterráneo, ríos y lagos interiores.
 * Coordenadas [lon, lat] aproximadas, suficiente para orientar la vista. */
const COSTA_MEDITERRANEO: Array<[number, number]> = [
  [34.4, 31.3], [34.9, 32.6], [35.0, 33.0], [34.8, 33.4], [35.6, 34.0],
  [35.5, 34.6], [35.9, 35.2], [35.9, 35.9], [36.1, 36.5], [36.6, 37.1],
  [36.2, 38.2], [35.9, 39.2], [35.4, 40.2], [36.2, 41.3], [36.6, 42.2],
  [36.3, 43.0], [35.6, 43.8], [34.6, 44.3], [33.5, 44.3], [32.4, 43.6],
  [31.6, 42.6], [31.2, 41.4], [30.6, 40.3], [29.4, 39.5], [28.0, 39.0],
  [26.6, 38.9], [25.0, 38.6], [23.9, 38.3], [23.0, 37.7], [22.0, 37.0],
  [21.0, 36.6], [19.9, 36.0]
]
const GALILEA: Array<[number, number]> = [
  [35.58, 32.88], [35.64, 32.9], [35.68, 32.8], [35.64, 32.68],
  [35.55, 32.7], [35.53, 32.8]
]
const MUERTO: Array<[number, number]> = [
  [35.55, 31.75], [35.63, 31.75], [35.56, 31.4], [35.5, 31.15],
  [35.44, 31.3], [35.47, 31.6]
]
const JORDAN: Array<[number, number]> = [
  [35.65, 33.1], [35.6, 32.9], [35.66, 32.7], [35.6, 32.55],
  [35.63, 32.4], [35.56, 32.2], [35.58, 32.05], [35.52, 31.85],
  [35.55, 31.75], [35.5, 31.15]
]
const EUFRATES: Array<[number, number]> = [
  [36.5, 39.0], [37.8, 38.6], [38.8, 37.4], [40.0, 36.7],
  [40.9, 35.9], [42.0, 35.1], [43.5, 34.8], [44.4, 34.1]
]
const NILE: Array<[number, number]> = [
  [32.9, 30.5], [32.6, 29.5], [32.9, 28.5], [32.5, 27.0],
  [32.9, 25.5], [32.6, 24.0], [31.5, 23.0], [30.5, 25.0], [30.2, 27.0]
]
const AGUA = { COSTA_MEDITERRANEO, GALILEA, MUERTO, JORDAN, EUFRATES, NILE }

const CAMINO = (puntos: Array<[number, number]>, proyecta: (lon: number, lat: number) => [number, number]): string =>
  puntos.map(([lon, lat], i) => `${i === 0 ? 'M' : 'L'}${proyecta(lon, lat)[0].toFixed(1)} ${proyecta(lon, lat)[1].toFixed(1)}`).join(' ')

const A_LAS: Record<string, string> = {
  Gen: 'Gen', Exod: 'Exod', Lev: 'Lev', Num: 'Num', Deut: 'Deut', Josh: 'Josh',
  Judg: 'Judg', Ruth: 'Ruth', Sam: '1Sam', Kgs: '1Kgs', Chr: '1Chr', Ezra: 'Ezra',
  Neh: 'Neh', Esth: 'Esth', Job: 'Job', Ps: 'Ps', Prov: 'Prov', Eccl: 'Eccl',
  Song: 'Song', Isa: 'Isa', Jer: 'Jer', Lam: 'Lam', Ezek: 'Ezek', Dan: 'Dan',
  Hos: 'Hos', Joel: 'Joel', Amos: 'Amos', Obad: 'Obad', Jonah: 'Jonah', Mic: 'Mic',
  Nah: 'Nah', Hab: 'Hab', Zeph: 'Zeph', Hag: 'Hag', Zech: 'Zech', Mal: 'Mal',
  Matt: 'Matt', Mark: 'Mark', Luke: 'Luke', John: 'John', Acts: 'Acts', Rom: 'Rom',
  Cor: '1Cor', Gal: 'Gal', Eph: 'Eph', Phil: 'Phil', Col: 'Col', Thess: '1Thess',
  Tim: '1Tim', Titus: 'Titus', Phlm: 'Phlm', Heb: 'Heb', Jas: 'Jas', Pet: '1Pet',
  Jude: 'Jude', Rev: 'Rev'
}

/** Convierte una ref del dataset ("Num 27:12") a [codigo, cap, verso]. */
const refACodigo = (ref: string): { code: string; chapter: number; verse: number } | null => {
  const m = /^(\S+)\s+(\d+):(\d+)$/.exec(ref.trim())
  if (!m) return null
  const code = A_LAS[m[1]]
  if (!code) return null
  const existe = CANONICAL_BOOKS.find((b) => b.code === code)
  if (!existe) return null
  const chapter = Number.parseInt(m[2], 10)
  const verse = Number.parseInt(m[3], 10)
  if (!Number.isFinite(chapter) || !Number.isFinite(verse)) return null
  return { code, chapter, verse }
}

export function AtlasView() {
  const { t } = useI18n()
  const setNav = useAppStore((s) => s.setNav)
  const openStudyTarget = useAppStore((s) => s.openStudyTarget)
  const [consulta, setConsulta] = useState('')
  const [testamento, setTestamento] = useState<'all' | 'ot' | 'nt'>('all')
  const [soloConfirmados, setSoloConfirmados] = useState(false)
  const [seleccion, setSeleccion] = useState<LugarAtlas | null>(null)
  const [vista, setVista] = useState({ lon: 36.5, lat: 32.5, escala: 42 })
  const svgRef = useRef<SVGSVGElement>(null)

  const proyecta = (lon: number, lat: number): [number, number] => [
    (lon - vista.lon) * vista.escala + 400,
    (vista.lat - lat) * vista.escala * 1.28 + 300
  ]

  const filtrados = useMemo(() => {
    const q = normaliza(consulta)
    return ATLAS_LUGARES.filter((l) => {
      if (testamento !== 'all' && l.testamento !== 'ambos' && l.testamento !== testamento) return false
      if (soloConfirmados && l.probable) return false
      if (!q) return true
      return normaliza(l.nombre).includes(q) || l.refs.some((r) => normaliza(r).includes(q))
    })
  }, [consulta, testamento, soloConfirmados])

  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const rueda = (e: WheelEvent): void => {
      e.preventDefault()
      const factor = e.deltaY < 0 ? 1.25 : 0.8
      setVista((v) => ({ ...v, escala: Math.min(400, Math.max(12, v.escala * factor)) }))
    }
    svg.addEventListener('wheel', rueda, { passive: false })
    return () => svg.removeEventListener('wheel', rueda)
  }, [])

  useEffect(() => {
    if (!seleccion) return
    const a = filtrados.find((l) => l.nombre === seleccion.nombre)
    if (!a) return
    const [x, y] = proyecta(a.lon, a.lat)
    const fuera = x < 60 || x > 740 || y < 60 || y > 540
    if (fuera) setVista((v) => ({ ...v, lon: a.lon, lat: a.lat }))
  }, [seleccion])

  const abrirEnEstudio = (lugar: LugarAtlas, ref?: string): void => {
    const parsed = ref ? refACodigo(ref) : null
    if (parsed) {
      openStudyTarget({ dictKey: lugar.nombre, book: parsed.code, chapter: parsed.chapter, verse: parsed.verse })
      setNav(parsed.code, parsed.chapter, parsed.verse)
    } else {
      openStudyTarget({ dictKey: lugar.nombre })
    }
  }

  return (
    <div className="view-body atlas" style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', padding: '8px 12px' }}>
        <input
          className="input"
          style={{ flex: 1, minWidth: 220 }}
          placeholder={t('atlas.buscar')}
          value={consulta}
          onChange={(e) => setConsulta(e.target.value)}
          aria-label={t('atlas.buscar')}
        />
        <div className="seg">
          <button className={testamento === 'all' ? 'active' : ''} onClick={() => setTestamento('all')}>
            {t('atlas.todos')}
          </button>
          <button className={testamento === 'ot' ? 'active' : ''} onClick={() => setTestamento('ot')}>
            {t('atlas.at')}
          </button>
          <button className={testamento === 'nt' ? 'active' : ''} onClick={() => setTestamento('nt')}>
            {t('atlas.nt')}
          </button>
        </div>
        <button
          className={`btn small ${soloConfirmados ? '' : 'ghost'}`}
          aria-pressed={soloConfirmados}
          onClick={() => setSoloConfirmados((v) => !v)}
          title={t('atlas.soloConfirmadosHint')}
        >
          {t('atlas.soloConfirmados')}
        </button>
        <button className="btn small ghost" onClick={() => setVista({ lon: 36.5, lat: 32.5, escala: 42 })}>
          {t('atlas.recentrar')}
        </button>
      </div>
      <div style={{ display: 'flex', flex: 1, minHeight: 0, gap: 10, padding: '0 12px 12px' }}>
        <div className="card" style={{ flex: 1, overflow: 'hidden' }}>
          <svg
            ref={svgRef}
            viewBox="0 0 800 600"
            style={{ width: '100%', height: '100%', background: 'var(--bg, #faf6ef)', display: 'block' }}
            role="img"
            aria-label={t('atlas.titulo')}
          >
            <polygon
              points={`${COSTA_MEDITERRANEO.map(([lon, lat]) => proyecta(lon, lat).map((n) => n.toFixed(1)).join(',')).join(' ')} ${proyecta(19.9, 27).join(',')} ${proyecta(34.4, 27).join(',')}`}
              fill="#cfe3ef"
            />
            {AGUA.GALILEA && (
              <polygon points={CAMINO(AGUA.GALILEA, proyecta) + ' Z'} fill="#cfe3ef" stroke="#9cc3d8" strokeWidth="0.6" />
            )}
            {AGUA.MUERTO && (
              <polygon points={CAMINO(AGUA.MUERTO, proyecta) + ' Z'} fill="#cfe3ef" stroke="#9cc3d8" strokeWidth="0.6" />
            )}
            <path d={CAMINO(AGUA.JORDAN, proyecta)} fill="none" stroke="#9cc3d8" strokeWidth="1.4" />
            <path d={CAMINO(AGUA.EUFRATES, proyecta)} fill="none" stroke="#9cc3d8" strokeWidth="1.2" />
            <path d={CAMINO(AGUA.NILE, proyecta)} fill="none" stroke="#9cc3d8" strokeWidth="1.4" />
            {filtrados.map((lugar) => {
              const [x, y] = proyecta(lugar.lon, lugar.lat)
              if (x < -20 || x > 820 || y < -20 || y > 620) return null
              const activo = seleccion?.nombre === lugar.nombre
              return (
                <g key={lugar.nombre} onClick={() => setSeleccion(lugar)} style={{ cursor: 'pointer' }}>
                  <circle
                    cx={x}
                    cy={y}
                    r={activo ? 5 : 3.2}
                    fill={lugar.probable ? '#c9a08a' : '#b4531f'}
                    stroke={activo ? '#7a3a12' : '#fff'}
                    strokeWidth={activo ? 1.6 : 0.8}
                  />
                  {(activo || vista.escala > 90) && (
                    <text x={x + 5} y={y - 4} fontSize={activo ? 12 : 9} fill="#4a2c1a" style={{ pointerEvents: 'none' }}>
                      {lugar.nombre}
                    </text>
                  )}
                </g>
              )
            })}
          </svg>
        </div>
        <div className="card" style={{ width: 320, overflow: 'auto', padding: 12 }}>
          {seleccion ? (
            <>
              <h3 style={{ marginTop: 0 }}>
                {seleccion.nombre}
                {seleccion.probable && <small style={{ marginLeft: 8, fontWeight: 'normal' }}>{t('atlas.probable')}</small>}
              </h3>
              <p className="muted" style={{ marginTop: -6 }}>
                {seleccion.lat.toFixed(4)}, {seleccion.lon.toFixed(4)}
              </p>
              {seleccion.nota && <p>{seleccion.nota}</p>}
              <div className="coverage-row" style={{ marginTop: 10 }}>
                <span className="coverage-label">{t('atlas.pasajes')}</span>
                <div className="coverage-chips">
                  {seleccion.refs.slice(0, 12).map((ref) => (
                    <button key={ref} className="coverage-chip" onClick={() => abrirEnEstudio(seleccion, ref)}>
                      {ref}
                    </button>
                  ))}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                <button className="btn small" onClick={() => abrirEnEstudio(seleccion, seleccion.refs[0])}>
                  {t('atlas.abrirEstudio')}
                </button>
                <button className="btn small ghost" onClick={() => openStudyTarget({ dictKey: seleccion.nombre })}>
                  {t('atlas.verArqueologia')}
                </button>
              </div>
              <p className="muted" style={{ fontSize: 12, marginTop: 14 }}>{t('atlas.fuente')}</p>
            </>
          ) : (
            <>
              <h3 style={{ marginTop: 0 }}>{t('atlas.titulo')}</h3>
              <p className="muted">{t('atlas.intro')}</p>
              <div className="coverage-chips" style={{ marginTop: 10 }}>
                {filtrados.slice(0, 60).map((lugar) => (
                  <button key={lugar.nombre} className="coverage-chip" onClick={() => setSeleccion(lugar)}>
                    {lugar.nombre}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
