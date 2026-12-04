/**
 * Keryx Atlas — geografía bíblica histórica (Fase 1).
 * 0 tokens, datos locales: lugares de OpenBible.info (CC BY 4.0) sobre
 * base cartográfica de Natural Earth 50m (dominio público) renderizada
 * en SVG. Zoom anclado al ratón, arrastre, doble clic para acercar,
 * etiquetas sin solaparse y centrado al elegir un lugar.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { ATLAS_LUGARES, CANONICAL_BOOKS, type LugarAtlas } from '@keryx/core'
import { ATLAS_TIERRA, ATLAS_LAGOS, ATLAS_RIOS } from '@keryx/core/atlas-base'
import { useAppStore } from '../store/appStore'
import { useI18n } from '@keryx/i18n'
import { normaliza } from '../lib/atlasBusqueda'

const CAMINO = (anillo: number[][], proyecta: (lon: number, lat: number) => [number, number]): string =>
  anillo.map(([lon, lat], i) => `${i === 0 ? 'M' : 'L'}${proyecta(lon, lat)[0].toFixed(1)} ${proyecta(lon, lat)[1].toFixed(1)}`).join(' ')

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

const VISTA_INICIAL = { lon: 36.5, lat: 32.5, escala: 42 }
const ESCALA_MIN = 14
const ESCALA_MAX = 900
const GRUESO_RIO = 0.9

export function AtlasView() {
  const { t } = useI18n()
  const setNav = useAppStore((s) => s.setNav)
  const openStudyTarget = useAppStore((s) => s.openStudyTarget)
  const [consulta, setConsulta] = useState('')
  const [testamento, setTestamento] = useState<'all' | 'ot' | 'nt'>('all')
  const [soloConfirmados, setSoloConfirmados] = useState(false)
  const [seleccion, setSeleccion] = useState<LugarAtlas | null>(null)
  const [vista, setVista] = useState(VISTA_INICIAL)
  const svgRef = useRef<SVGSVGElement>(null)
  const arrastre = useRef<{ x: number; y: number; lon: number; lat: number } | null>(null)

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

  /** Zoom anclado: el punto bajo el ratón queda fijo al acercar/alejar. */
  const zoomEn = (factor: number, px?: number, py?: number): void => {
    setVista((v) => {
      const x = px ?? 400
      const y = py ?? 300
      const escalaNueva = Math.min(ESCALA_MAX, Math.max(ESCALA_MIN, v.escala * factor))
      if (escalaNueva === v.escala) return v
      const lonRaton = v.lon + (x - 400) / v.escala
      const latRaton = v.lat - (y - 300) / (v.escala * 1.28)
      return {
        escala: escalaNueva,
        lon: lonRaton - (x - 400) / escalaNueva,
        lat: latRaton + (y - 300) / (escalaNueva * 1.28)
      }
    })
  }

  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const rueda = (e: WheelEvent): void => {
      e.preventDefault()
      const rect = svg.getBoundingClientRect()
      const px = ((e.clientX - rect.left) / rect.width) * 800
      const py = ((e.clientY - rect.top) / rect.height) * 600
      zoomEn(e.deltaY < 0 ? 1.3 : 1 / 1.3, px, py)
    }
    svg.addEventListener('wheel', rueda, { passive: false })
    return () => svg.removeEventListener('wheel', rueda)
  }, [])

  const alPunteroAbajo = (e: React.PointerEvent<SVGSVGElement>): void => {
    if (e.button !== 0) return
    ;(e.currentTarget as Element).setPointerCapture?.(e.pointerId)
    arrastre.current = { x: e.clientX, y: e.clientY, lon: vista.lon, lat: vista.lat }
  }
  const alPunteroMover = (e: React.PointerEvent<SVGSVGElement>): void => {
    const d = arrastre.current
    if (!d) return
    const svg = svgRef.current
    if (!svg) return
    const rect = svg.getBoundingClientRect()
    const dx = ((e.clientX - d.x) / rect.width) * 800
    const dy = ((e.clientY - d.y) / rect.height) * 600
    setVista((v) => ({
      ...v,
      lon: d.lon - dx / v.escala,
      lat: d.lat + dy / (v.escala * 1.28)
    }))
  }
  const alPunteroArriba = (): void => {
    arrastre.current = null
  }

  /** Al elegir un lugar: centra la vista y acerca hasta verlo con etiqueta. */
  const elegir = (lugar: LugarAtlas | null): void => {
    setSeleccion(lugar)
    if (lugar) {
      setVista((v) => ({ lon: lugar.lon, lat: lugar.lat, escala: Math.max(v.escala, 170) }))
    }
  }

  const abrirEnEstudio = (lugar: LugarAtlas, ref?: string): void => {
    const parsed = ref ? refACodigo(ref) : null
    if (parsed) {
      openStudyTarget({ dictKey: lugar.nombre, book: parsed.code, chapter: parsed.chapter, verse: parsed.verse })
      setNav(parsed.code, parsed.chapter, parsed.verse)
    } else {
      openStudyTarget({ dictKey: lugar.nombre })
    }
  }

  /** Etiquetas sin solaparse: primero los lugares con mas pasajes, el
   * seleccionado siempre. Doble clic acerca al punto. */
  const etiquetas = useMemo(() => {
    const colocadas: Array<{ lugar: LugarAtlas; x: number; y: number; fontSize: number }> = []
    const ocupa: Array<{ x1: number; y1: number; x2: number; y2: number }> = []
    const choca = (x: number, y: number, w: number, h: number): boolean =>
      ocupa.some((r) => x - w < r.x2 && x + w > r.x1 && y - h < r.y2 && y + h > r.y1)
    const orden = [...filtrados].sort((a, b) => b.refs.length - a.refs.length)
    for (const lugar of orden) {
      const [x, y] = proyecta(lugar.lon, lugar.lat)
      if (x < -20 || x > 820 || y < -20 || y > 620) continue
      const activo = seleccion?.nombre === lugar.nombre
      const querer = activo || vista.escala > 70 || lugar.refs.length >= 2
      if (!querer) continue
      const fontSize = activo ? Math.max(12, vista.escala * 0.08) : Math.max(9, vista.escala * 0.05)
      const w = lugar.nombre.length * fontSize * 0.55
      const h = fontSize * 1.2
      if (activo || !choca(x, y - h, w, h)) {
        colocadas.push({ lugar, x, y, fontSize })
        ocupa.push({ x1: x, y1: y - h, x2: x + w, y2: y + 6 })
      }
      if (colocadas.length > 90) break
    }
    return colocadas
  }, [filtrados, vista, seleccion])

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
        <button className="btn small ghost" onClick={() => { setVista(VISTA_INICIAL); setSeleccion(null) }}>
          {t('atlas.recentrar')}
        </button>
      </div>
      <div style={{ display: 'flex', flex: 1, minHeight: 0, gap: 10, padding: '0 12px 12px' }}>
        <div className="card" style={{ flex: 1, overflow: 'hidden', position: 'relative' }}>
          <svg
            ref={svgRef}
            viewBox="0 0 800 600"
            style={{ width: '100%', height: '100%', background: '#cfe3ef', display: 'block', cursor: arrastre.current ? 'grabbing' : 'grab', touchAction: 'none' }}
            role="img"
            aria-label={t('atlas.titulo')}
            onPointerDown={alPunteroAbajo}
            onPointerMove={alPunteroMover}
            onPointerUp={alPunteroArriba}
            onPointerLeave={alPunteroArriba}
            onDoubleClick={(e) => {
              const rect = svgRef.current!.getBoundingClientRect()
              const px = ((e.clientX - rect.left) / rect.width) * 800
              const py = ((e.clientY - rect.top) / rect.height) * 600
              zoomEn(1.8, px, py)
            }}
          >
            <g fill="#f6f0e4" stroke="#d8cdb4" strokeWidth="0.7">
              {ATLAS_TIERRA.map((anillo, i) => (
                <polygon key={i} points={CAMINO(anillo, proyecta) + ' Z'} />
              ))}
            </g>
            <g fill="#cfe3ef" stroke="#9cc3d8" strokeWidth="0.7">
              {ATLAS_LAGOS.map((anillo, i) => (
                <polygon key={i} points={CAMINO(anillo, proyecta) + ' Z'} />
              ))}
            </g>
            <g fill="none" stroke="#7fb3cc" strokeLinecap="round">
              {ATLAS_RIOS.map((anillo, i) => (
                <path key={i} d={CAMINO(anillo, proyecta)} strokeWidth={vista.escala > 100 ? GRUESO_RIO * 1.6 : GRUESO_RIO} />
              ))}
            </g>
            {filtrados.map((lugar) => {
              const [x, y] = proyecta(lugar.lon, lugar.lat)
              if (x < -20 || x > 820 || y < -20 || y > 620) return null
              const activo = seleccion?.nombre === lugar.nombre
              return (
                <g key={lugar.nombre} onClick={() => elegir(lugar)} style={{ cursor: 'pointer' }}>
                  <circle
                    cx={x}
                    cy={y}
                    r={activo ? Math.max(5, vista.escala * 0.03) : Math.max(3.2, vista.escala * 0.014)}
                    fill={lugar.probable ? '#c9a08a' : '#b4531f'}
                    stroke={activo ? '#7a3a12' : '#fff'}
                    strokeWidth={activo ? 1.6 : 0.8}
                  />
                </g>
              )
            })}
            {etiquetas.map(({ lugar, x, y, fontSize }) => {
              const activo = seleccion?.nombre === lugar.nombre
              return (
                <text
                  key={lugar.nombre}
                  x={x + (activo ? 8 : 5)}
                  y={y - 5}
                  fontSize={fontSize}
                  fontWeight={activo ? 700 : 400}
                  fill="#4a2c1a"
                  stroke="#f6f0e4"
                  strokeWidth={0.7}
                  paintOrder="stroke"
                  style={{ pointerEvents: 'none' }}
                >
                  {lugar.nombre}
                </text>
              )
            })}
          </svg>
          <div style={{ position: 'absolute', left: 14, bottom: 14, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <button className="btn small" style={{ width: 34 }} aria-label="+" onClick={(e) => { e.stopPropagation(); zoomEn(1.4) }}>
              +
            </button>
            <button className="btn small" style={{ width: 34 }} aria-label="-" onClick={(e) => { e.stopPropagation(); zoomEn(1 / 1.4) }}>
              −
            </button>
          </div>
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
              </div>
              <p className="muted" style={{ fontSize: 12, marginTop: 14 }}>{t('atlas.fuente')}</p>
            </>
          ) : (
            <>
              <h3 style={{ marginTop: 0 }}>{t('atlas.titulo')}</h3>
              <p className="muted">{t('atlas.intro')}</p>
              <div className="coverage-chips" style={{ marginTop: 10 }}>
                {filtrados.slice(0, 60).map((lugar) => (
                  <button key={lugar.nombre} className="coverage-chip" onClick={() => elegir(lugar)}>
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
