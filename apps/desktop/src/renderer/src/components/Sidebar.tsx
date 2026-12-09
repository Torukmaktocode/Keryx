import { useEffect, useState, type ReactElement } from 'react'
import { LOCALES, useI18n, type TranslationKey } from '@keryx/i18n'
import type { AppSettings, LenguaEstado } from '@keryx/core'
import { useAppStore, type View } from '../store/appStore'
import { Icon, type IconName } from './Icon'
import { api } from '../lib/api'
import marca from '../assets/logo-keryx-mark.png'
import logoHeader from '../assets/logo-keryx-header.png'
import {
  formatoDuracion,
  msDeCarga,
  NATIVAS,
  registrarIdiomasGtx,
  useCargaIdioma
} from '../lib/traductor'

const ITEMS: { id: View; icon: IconName }[] = [
  { id: 'home', icon: 'home' },
  { id: 'reader', icon: 'reader' },
  { id: 'study', icon: 'study' },
  { id: 'search', icon: 'search' },
  { id: 'lexis', icon: 'lexis' },
  { id: 'atlas', icon: 'map' },
  { id: 'assistant', icon: 'spark' },
  { id: 'inspiration', icon: 'star' },
  { id: 'oracion', icon: 'pray' },
  { id: 'write', icon: 'write' },
  { id: 'templates', icon: 'templates' },
  { id: 'presentaciones', icon: 'slides' },
  { id: 'settings', icon: 'settings' }
]

export function Sidebar() {
  const { t } = useI18n()
  const view = useAppStore((s) => s.view)
  const setView = useAppStore((s) => s.setView)
  const locale = useAppStore((s) => s.settings.uiLocale)
  const translateLocale = useAppStore((s) => s.settings.translateLocale)
  const updateSettings = useAppStore((s) => s.updateSettings)
  const toggleSidebar = useAppStore((s) => s.toggleSidebar)
  const [lenguas, setLenguas] = useState<LenguaEstado[]>([])
  const [panelAbierto, setPanelAbierto] = useState(false)
  const [idiomasGtx, setIdiomasGtx] = useState<Array<{ code: string; nombre: string }>>([])
  const [filtro, setFiltro] = useState('')

  useEffect(() => {
    /* Recarga al ABRIR el panel (y al montar): si el primer fetch del
     * catálogo falló al arrancar, abrir "Más idiomas" reintenta. */
    if (!panelAbierto || idiomasGtx.length) return
    void api.translate.idiomasGtx().then((lista) => {
      if (lista.length) {
        setIdiomasGtx(lista)
        registrarIdiomasGtx(lista.map((i) => i.code))
      }
    })
  }, [panelAbierto, idiomasGtx.length])

  useEffect(() => {
    void api.translate.lenguas().then((lenguas) => setLenguas(lenguas))
  }, [])

  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <img className="sidebar-mark" src={marca} alt="Keryx" draggable={false} />
        <img className="sidebar-logo" src={logoHeader} alt="Keryx" draggable={false} />
        <span className="sidebar-tagline">{t('brand.tagline')}</span>
        <button
          className="sidebar-toggle"
          onClick={() => void toggleSidebar()}
          title={t('app.toggleMenu')}
          aria-label={t('app.toggleMenu')}
        >
          <Icon name="panel" size={16} />
        </button>
      </div>
      <nav className="nav">
        {ITEMS.map((item) => (
          <button
            key={item.id}
            className={`nav-item ${view === item.id ? 'active' : ''}`}
            onClick={() => setView(item.id)}
          >
            <Icon name={item.icon} />
            <span className="nav-label">{t(`nav.${item.id}`)}</span>
          </button>
        ))}
      </nav>
      <div className="sidebar-footer">
          <div className="lang-switch" title={t('settings.language')}>
            {LOCALES.map((code) => (
              <ChipMayor
                key={code}
                code={code}
                activo={locale === code && !NATIVAS.includes(translateLocale)}
                titulo={t(`language.${code}` as TranslationKey)}
                onElegir={() => {
                  /* idioma de PLATAFORMA: UI + prioridad de módulos nativos
                   * (biblias/comentarios/diccionarios del idioma primero).
                   * JAMÁS traduce al cambiar de chip: los módulos del idioma
                   * se muestran nativos; la capa de traducción solo se activa
                   * con el botón "Traducción" (o con una lengua nativa, que
                   * no se toca). */
                  const nativaActiva = NATIVAS.includes(translateLocale)
                  void updateSettings({
                    uiLocale: code,
                    translateLocale: nativaActiva ? translateLocale : 'off'
                  })
                }}
              />
            ))}
          </div>
          <div className="lang-switch traduccion" title={t('sidebar.traduccionHint')}>
            <button
              className={translateLocale !== 'off' ? 'active' : ''}
              onClick={() =>
                void updateSettings({ translateLocale: translateLocale === 'off' ? locale : 'off' })
              }
            >
              <span>{t('sidebar.traduccion')}</span>
              {translateLocale !== 'off' && <small>{translateLocale.toUpperCase()}</small>}
            </button>
          </div>
        <div className="lang-switch nativas" title={t('settings.nativas')}>
          {(lenguas.length ? lenguas.map((l) => l.code) : NATIVAS).map((code) => {
            const estado = lenguas.find((l) => l.code === code)
            return (
              <ChipNativa
                key={code}
                code={code}
                translateLocale={translateLocale}
                updateSettings={updateSettings}
                estado={estado}
                disabled={estado?.motor === 'pendiente'}
              />
            )
          })}
        </div>
        <div className="lang-mas">
            <button
              className={panelAbierto ? 'active' : ''}
              onClick={() => {
                setPanelAbierto(!panelAbierto)
                setFiltro('')
              }}
            >
              <span>{panelAbierto ? t('traduccion.menosIdiomas') : t('traduccion.masIdiomas')}</span>
            </button>
            {panelAbierto && (
              <div className="lang-mas-panel">
                <input
                  type="search"
                  value={filtro}
                  placeholder={t('traduccion.buscarIdioma')}
                  onChange={(e) => setFiltro(e.target.value)}
                />
                <div className="lang-mas-lista">
                  {idiomasGtx
                    .filter(
                      (i) =>
                        !filtro ||
                        i.nombre.toLowerCase().includes(filtro.toLowerCase()) ||
                        i.code.includes(filtro.toLowerCase())
                    )
                    .map((i) => (
                      <button
                        key={i.code}
                        className={translateLocale === i.code ? 'active' : ''}
                        title={i.code}
                        onClick={() => {
                          void updateSettings({ translateLocale: i.code })
                          setPanelAbierto(false)
                        }}
                      >
                        {i.nombre}
                      </button>
                    ))}
                  {!idiomasGtx.length && (
                    <small className="muted">{t('traduccion.sinCatalogo')}</small>
                  )}
                </div>
              </div>
            )}
        </div>
      </div>
    </aside>
  )
}

function ChipMayor({
  code,
  activo,
  titulo,
  onElegir
}: {
  code: string
  activo: boolean
  titulo: string
  onElegir: () => void
}): ReactElement {
  const carga = useCargaIdioma(code)
  const ms = carga ? msDeCarga(carga) : null
  const pct = carga && carga.total ? Math.round((carga.listo / carga.total) * 100) : 0
  return (
    <button className={activo ? 'active' : ''} onClick={onElegir} title={titulo}>
      <span>{code.toUpperCase()}</span>
      {carga?.estado === 'cargando' && (
        <span className="nativa-carga" style={{ width: `${pct}%` }} data-pct={pct} />
      )}
      <span className={`carga-ms ${ms !== null ? 'visible' : ''}`}>
        {ms !== null ? formatoDuracion(ms) : ''}
      </span>
    </button>
  )
}

function ChipNativa({
  code,
  translateLocale,
  updateSettings,
  estado,
  disabled = false
}: {
  code: string
  translateLocale: string
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>
  estado?: LenguaEstado
  disabled?: boolean
}): ReactElement {
  const { t } = useI18n()
  const carga = useCargaIdioma(code)
  const ms = carga ? msDeCarga(carga) : null
  const pct = carga && carga.total ? Math.round((carga.listo / carga.total) * 100) : 0
  return (
    <button
      className={translateLocale === code ? 'active' : ''}
      onClick={() => void updateSettings({ translateLocale: code })}
      disabled={disabled}
      title={
        disabled
          ? t('settings.sinCorpus')
          : estado
            ? `${estado.nombre} · ${estado.motor === 'corpus' ? 'corpus verificado' : 'motor neural'} · ${estado.versosCorpus.toLocaleString('es')} versos · glosario ${estado.glosario} pares · ${estado.alfabeto}`
            : t(`language.${code}` as TranslationKey)
      }
    >
      <span className="nativa-nombre">{t(`language.${code}` as TranslationKey)}</span>
      {carga && carga.estado === 'cargando' && (
        <span className="nativa-carga" style={{ width: `${pct}%` }} data-pct={pct} />
      )}
      {carga?.estado === 'listo' && <span className="nativa-listo" />}
      <span className={`carga-ms ${ms !== null ? 'visible' : ''}`}>
        {ms !== null ? formatoDuracion(ms) : ''}
      </span>
    </button>
  )
}
