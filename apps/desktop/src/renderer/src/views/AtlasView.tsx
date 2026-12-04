/**
 * Keryx Atlas — geografía bíblica histórica (Fase 1).
 * Teselas de OpenStreetMap (atribución obligatoria) para tierra/relieve
 * reales + marcadores de OpenBible.info (CC BY 4.0) proyectados en Web
 * Mercator, alineados con la capa de teselas. Sin internet cae a la capa
 * Natural Earth (dominio público) dibujada debajo.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { ATLAS_LUGARES, CANONICAL_BOOKS, type LugarAtlas } from '@keryx/core'
import { ATLAS_CLASICOS, type LugarClasico } from '@keryx/core/atlas-clasicos'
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

/* Proveedor de teselas: Esri (uso gratuito con atribucion). El terreno va
 * SIN etiquetas (Shaded Relief) y encima una capa transparente de fronteras
 * y nombres en un solo idioma — las letras locales de cada pais (arabe,
 * hebreo, griego) no aparecen. Los marcadores biblicos viajan por Web
 * Mercator alineados a estas teselas. */
/* Estilo de atlas antiguo: relieve sombreado SIN etiquetas ni carreteras
 * modernas, con un filtro sepia que da tono de mapa del pasado. Los unicos
 * nombres que se leen son los lugares biblicos del propio dataset. */
const PROVEEDOR_TERRENO = (z: number, x: number, y: number): string =>
  `https://server.arcgisonline.com/ArcGIS/rest/services/World_Shaded_Relief/MapServer/tile/${z}/${y}/${x}`
const ZMIN = 2
const ZMAX = 13

const mercY = (lat: number): number => {
  const r = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180
  return Math.log(Math.tan(Math.PI / 4 + r / 2))
}

const VISTA_INICIAL = { lon: 35.2, lat: 31.8, escala: 46 }
const ESCALA_MIN = (256 * Math.pow(2, ZMIN)) / 360
const ESCALA_MAX = (256 * Math.pow(2, ZMAX)) / 360

export function AtlasView() {
  const { t } = useI18n()
  const setNav = useAppStore((s) => s.setNav)
  const openStudyTarget = useAppStore((s) => s.openStudyTarget)
  const [consulta, setConsulta] = useState('')
  const [testamento, setTestamento] = useState<'all' | 'ot' | 'nt'>('all')
  const [soloConfirmados, setSoloConfirmados] = useState(false)
  const [clasicos, setClasicos] = useState(false)
  const [clasicoSel, setClasicoSel] = useState<LugarClasico | null>(null)
  const [seleccion, setSeleccion] = useState<LugarAtlas | null>(null)
  const [relieve, setRelieve] = useState(false)
  const [vista, setVista] = useState(VISTA_INICIAL)
  const svgRef = useRef<SVGSVGElement>(null)
  const arrastre = useRef<{ x: number; y: number; lon: number; lat: number; activo: boolean } | null>(null)

  const zc = Math.min(ZMAX, Math.max(ZMIN, Math.log2((vista.escala * 360) / 256)))
  const mundoPx = 256 * Math.pow(2, zc)

  const proyecta = (lon: number, lat: number): [number, number] => [
    ((lon + 180) / 360 - (vista.lon + 180) / 360) * mundoPx + 400,
    (mercY(vista.lat) - mercY(lat)) * (mundoPx / (2 * Math.PI)) + 300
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

  const clasicosVisibles = useMemo(() => {
    if (!clasicos) return []
    const q = normaliza(consulta)
    return ATLAS_CLASICOS.filter((l) => {
      if (!q) return true
      return normaliza(l.nombre).includes(q)
    })
  }, [clasicos, consulta])

  const zoomEn = (factor: number, px?: number, py?: number): void => {
    setVista((v) => {
      const x = px ?? 400
      const y = py ?? 300
      const escalaNueva = Math.min(ESCALA_MAX, Math.max(ESCALA_MIN, v.escala * factor))
      if (escalaNueva === v.escala) return v
      const lonRaton = v.lon + (x - 400) / v.escala
      const myRaton = mercY(v.lat) - (y - 300) * ((2 * Math.PI) / (v.escala * 360))
      const myNueva = myRaton + (y - 300) * ((2 * Math.PI) / (escalaNueva * 360))
      const latCentro = (2 * Math.atan(Math.exp(myNueva)) - Math.PI / 2) * (180 / Math.PI)
      return {
        escala: escalaNueva,
        lon: lonRaton - (x - 400) / escalaNueva,
        lat: Math.max(-80, Math.min(80, latCentro))
      }
    })
  }

  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const rueda = (e: WheelEvent): void => {
      e.preventDefault()
      /* Trackpads disparan decenas de eventos chicos (y pinch = ctrl+rueda):
       * el factor sale del TAMANO del desplazamiento (exp suave) acotado por
       * evento, no un paso fijo — asi el zoom es fino y nunca se dispara. */
      const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1)
      if (Math.abs(delta) < 0.5) return
      const factor = Math.exp(-Math.max(-0.2, Math.min(0.2, delta * (e.ctrlKey ? 0.012 : 0.0022))))
      const rect = svg.getBoundingClientRect()
      const px = ((e.clientX - rect.left) / rect.width) * 800
      const py = ((e.clientY - rect.top) / rect.height) * 600
      zoomEn(factor, px, py)
    }
    svg.addEventListener('wheel', rueda, { passive: false })
    return () => svg.removeEventListener('wheel', rueda)
  }, [])

  const alPunteroAbajo = (e: React.PointerEvent<SVGSVGElement>): void => {
    if (e.button !== 0) return
    ;(e.currentTarget as Element).setPointerCapture?.(e.pointerId)
    arrastre.current = { x: e.clientX, y: e.clientY, lon: vista.lon, lat: vista.lat, activo: false }
  }
  const alPunteroMover = (e: React.PointerEvent<SVGSVGElement>): void => {
    const d = arrastre.current
    if (!d) return
    /* umbral de 4 px: un toque impreciso no arranca el pan (se ve estable) */
    if (!d.activo) {
      if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) < 4) return
      d.activo = true
    }
    const svg = svgRef.current
    if (!svg) return
    const rect = svg.getBoundingClientRect()
    const dx = ((e.clientX - d.x) / rect.width) * 800
    const dy = ((e.clientY - d.y) / rect.height) * 600
    const myCentro = mercY(d.lat) + dy * ((2 * Math.PI) / (vista.escala * 360))
    const latCentro = (2 * Math.atan(Math.exp(myCentro)) - Math.PI / 2) * (180 / Math.PI)
    setVista((v) => ({ ...v, lon: d.lon - dx / v.escala, lat: Math.max(-80, Math.min(80, latCentro)) }))
  }
  const alPunteroArriba = (): void => {
    arrastre.current = null
  }

  const elegir = (lugar: LugarAtlas | null): void => {
    setSeleccion(lugar)
    setClasicoSel(null)
    if (lugar) {
      /* zoom de detalle: nivel ~9.2 (zanzaguas del casco urbano) */
      setVista((v) => ({ lon: lugar.lon, lat: lugar.lat, escala: Math.max(v.escala, 380) }))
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

  /** Teselas visibles del proveedor (Web Mercator, 256px): terreno + capa
   * transparente de fronteras/nombres encima. */
  const teselas = useMemo(() => {
    const z = Math.floor(zc)
    const escalaTesela = Math.pow(2, zc - z)
    const mundoZ = 256 * Math.pow(2, z)
    const cx = ((vista.lon + 180) / 360) * mundoZ
    const cy = ((1 - mercY(vista.lat) / Math.PI) / 2) * mundoZ
    const medioX = 400 / escalaTesela
    const medioY = 300 / escalaTesela
    const max = Math.pow(2, z)
    const salida: Array<{ key: string; href: string; x: number; y: number; w: number }> = []
    for (let tx = Math.floor((cx - medioX) / 256); tx <= Math.floor((cx + medioX) / 256); tx++) {
      for (let ty = Math.floor((cy - medioY) / 256); ty <= Math.floor((cy + medioY) / 256); ty++) {
        if (ty < 0 || ty >= max) continue
        const xNorm = ((tx % max) + max) % max
        salida.push({
          key: `t-${z}/${xNorm}/${ty}`,
          href: PROVEEDOR_TERRENO(z, xNorm, ty),
          x: 400 + (tx * 256 - cx) * escalaTesela,
          y: 300 + (ty * 256 - cy) * escalaTesela,
          w: 256 * escalaTesela
        })
      }
    }
    return salida
  }, [zc, vista])

  /** Etiquetas sin solaparse: primero lugares con mas pasajes. */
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
      const querer = activo || vista.escala > 120 || lugar.refs.length >= 3
      if (!querer) continue
      const fontSize = activo ? Math.max(12, vista.escala * 0.05) : Math.max(9, vista.escala * 0.03)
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
        <button
          className={`btn small ${clasicos ? '' : 'ghost'}`}
          aria-pressed={clasicos}
          onClick={() => setClasicos((v) => !v)}
        >
          {t('atlas.clasicos')}
        </button>
        <button
          className={`btn small ${relieve ? '' : 'ghost'}`}
          aria-pressed={relieve}
          onClick={() => setRelieve((v) => !v)}
        >
          {t('atlas.relieve')}
        </button>
        <button className="btn small ghost" onClick={() => { setVista(VISTA_INICIAL); setSeleccion(null); setClasicoSel(null) }}>
          {t('atlas.recentrar')}
        </button>
      </div>
      <div style={{ display: 'flex', flex: 1, minHeight: 0, gap: 10, padding: '0 12px 12px' }}>
        <div className="card" style={{ flex: 1, overflow: 'hidden', position: 'relative' }}>
          <svg
            ref={svgRef}
            viewBox="0 0 800 600"
            style={{ width: '100%', height: '100%', background: '#d7e4ec', display: 'block', cursor: arrastre.current ? 'grabbing' : 'grab', touchAction: 'none' }}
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
              zoomEn(1.9, px, py)
            }}
          >
            {/* base cartografica limpia: pergamina sobre mar pálido, ríos
             * delgados — la tinta mínima del atlas del pasado. Las teselas
             * de relieve solo entran con el toggle. */}
            <g fill="#f4edda" stroke="#d8cdb0" strokeWidth="0.6">
              {ATLAS_TIERRA.map((anillo, i) => (
                <polygon key={i} points={CAMINO(anillo, proyecta) + ' Z'} />
              ))}
            </g>
            <g fill="#d7e4ec" stroke="#b6cdd9" strokeWidth="0.5">
              {ATLAS_LAGOS.map((anillo, i) => (
                <polygon key={i} points={CAMINO(anillo, proyecta) + ' Z'} />
              ))}
            </g>
            <g fill="none" stroke="#b6cdd9" strokeLinecap="round" strokeWidth="0.7">
              {ATLAS_RIOS.map((anillo, i) => (
                <path key={i} d={CAMINO(anillo, proyecta)} />
              ))}
            </g>
            {relieve && (
              <g>
                {teselas.map((tesela) => (
                  <image
                    key={tesela.key}
                    href={tesela.href}
                    x={tesela.x}
                    y={tesela.y}
                    width={tesela.w}
                    height={tesela.w}
                    preserveAspectRatio="xMidYMid slice"
                    style={{ pointerEvents: 'none', opacity: 0.9 }}
                  />
                ))}
              </g>
            )}
            {clasicosVisibles.map((lugar) => {
              const [x, y] = proyecta(lugar.lon, lugar.lat)
              if (x < -20 || x > 820 || y < -20 || y > 620) return null
              const activo = clasicoSel?.nombre === lugar.nombre
              return (
                <g key={`c-${lugar.nombre}`} onClick={() => { setClasicoSel(lugar); setSeleccion(null) }} style={{ cursor: 'pointer' }}>
                  <rect
                    x={x - 3}
                    y={y - 3}
                    width={6}
                    height={6}
                    fill={activo ? '#5b3a80' : '#8a6bb5'}
                    stroke="#fff"
                    strokeWidth={0.9}
                    transform={`rotate(45 ${x} ${y})`}
                  />
                </g>
              )
            })}
            {filtrados.map((lugar) => {
              const [x, y] = proyecta(lugar.lon, lugar.lat)
              if (x < -20 || x > 820 || y < -20 || y > 620) return null
              const activo = seleccion?.nombre === lugar.nombre
              return (
                <g key={lugar.nombre} onClick={() => elegir(lugar)} style={{ cursor: 'pointer' }}>
                  <circle
                    cx={x}
                    cy={y}
                    r={activo ? 7 : Math.max(2.8, Math.min(5, vista.escala * 0.01))}
                    fill={lugar.probable ? '#c9a08a' : '#b4531f'}
                    stroke={activo ? '#7a3a12' : '#fff'}
                    strokeWidth={activo ? 2 : 0.6}
                  />
                </g>
              )
            })}
            {etiquetas.map(({ lugar, x, y, fontSize }) => {
              const activo = seleccion?.nombre === lugar.nombre
              return (
                <text
                  key={lugar.nombre}
                  x={x + (activo ? 9 : 6)}
                  y={y - 6}
                  fontSize={fontSize}
                  fontWeight={activo ? 700 : 600}
                  fill="#3d2413"
                  stroke="#fff"
                  strokeWidth={2.4}
                  paintOrder="stroke"
                  style={{ pointerEvents: 'none' }}
                >
                  {lugar.nombre}
                </text>
              )
            })}
            {relieve && (
              <text x={798} y={596} fontSize={9} textAnchor="end" fill="#333" opacity={0.8} style={{ pointerEvents: 'none' }}>
                Relieve © Esri · Lugares: OpenBible.info (CC BY) · Clásicos: Pleiades (CC BY)
              </text>
            )}
          </svg>
          <div style={{ position: 'absolute', left: 14, bottom: 14, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <button className="btn small" style={{ width: 34 }} aria-label="+" onClick={(e) => { e.stopPropagation(); zoomEn(1.5) }}>
              +
            </button>
            <button className="btn small" style={{ width: 34 }} aria-label="-" onClick={(e) => { e.stopPropagation(); zoomEn(1 / 1.5) }}>
              −
            </button>
          </div>
        </div>
        <div className="card" style={{ width: 320, overflow: 'auto', padding: 12 }}>
          {clasicoSel ? (
            <>
              <h3 style={{ marginTop: 0 }}>
                {clasicoSel.nombre}
                <small style={{ marginLeft: 8, fontWeight: 'normal', color: '#5b3a80' }}>{t('atlas.clasicos')}</small>
              </h3>
              <p className="muted" style={{ marginTop: -6 }}>
                {clasicoSel.lat.toFixed(4)}, {clasicoSel.lon.toFixed(4)}
              </p>
              {clasicoSel.epocas && <p>{t('atlas.epocas')}: {clasicoSel.epocas.split(',').filter(Boolean).join(', ')}</p>}
              {(clasicoSel.desde !== null || clasicoSel.hasta !== null) && (
                <p className="muted">
                  {clasicoSel.desde ?? '?'} → {clasicoSel.hasta ?? '?'} a. C./d. C.
                </p>
              )}
              <p className="muted" style={{ fontSize: 12, marginTop: 14 }}>Pleiades (CC BY 3.0) — pleiades.stoa.org</p>
            </>
          ) : seleccion ? (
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
              <p className="muted" style={{ fontSize: 11 }}>Pleiades (CC BY 3.0) — activa el botón "{t('atlas.clasicos')}" para ver el mundo clásico.</p>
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
