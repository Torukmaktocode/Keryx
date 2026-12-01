import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useI18n } from '@keryx/i18n'
import type { StudyPaneKind, SwordModule } from '@keryx/core'
import { Icon } from './Icon'
import { PANE_LABELS } from '../lib/studyLayout'
import { languageLabel } from '../lib/languages'
import { useEtiquetasModulos } from '../lib/titulos'

const PANE_KINDS: StudyPaneKind[] = ['bible', 'commentary', 'dictionary', 'book']

interface Props {
  kind: StudyPaneKind
  modules: SwordModule[]
  moduleId: string
  sync: boolean
  refLabel: string
  children: ReactNode
  onModuleChange: (name: string) => void
  onToggleSync: () => void
  onChangeKind: (kind: StudyPaneKind) => void
  onClose: () => void
}

/** Cabecera comun del estudio: modulo + menu de zona + chip de referencia sincronizada. */
export function PaneShell({
  kind,
  modules,
  moduleId,
  sync,
  refLabel,
  children,
  onModuleChange,
  onToggleSync,
  onChangeKind,
  onClose
}: Props) {
  const { t, locale } = useI18n()
  const [open, setOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const etiquetas = useEtiquetasModulos(modules)
  const etiquetaDe = (name: string): string => {
    const index = modules.findIndex((m) => m.name === name)
    return index >= 0 ? etiquetas[index] : name
  }

  useEffect(() => {
    if (!open) return
    const onDoc = (event: globalThis.MouseEvent): void => {
      if (!menuRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('click', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('click', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const iconFor = (k: StudyPaneKind): IconKey =>
    k === 'bible' ? 'reader' : k === 'book' ? 'book' : k === 'commentary' ? 'library' : 'modules'

  return (
    <section className="pane" data-pane={kind}>
      <div className="pane-head">
        <span className="pane-kind">{t(PANE_LABELS[kind])}</span>
        <div className="spacer" />
        {modules.length > 1 ? (
          <select
            className="select"
            value={moduleId}
            title={moduleId}
            onChange={(e) => onModuleChange(e.target.value)}
          >
            {!modules.some((m) => m.name === moduleId) && (
              <option value={moduleId}>{etiquetaDe(moduleId)}</option>
            )}
            {modules.map((m, i) => (
              <option key={`${m.driver}-${m.name}`} value={m.name}>
                {`${etiquetas[i]} (${languageLabel(m.lang, locale)})`}
              </option>
            ))}
          </select>
        ) : null}
        <div className="pane-menu" ref={menuRef}>
          <button
            className="btn small ghost"
            title={t('study.menu.title')}
            aria-haspopup="menu"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            <Icon name="menu" size={15} />
          </button>
          {open && (
            <div className="pane-menu-pop" role="menu">
              <label className="pane-menu-title">{t('study.menu.changeType')}</label>
              {PANE_KINDS.map((k) => (
                <button
                  key={k}
                  className={`pane-menu-item ${k === kind ? 'active' : ''}`}
                  role="menuitem"
                  onClick={() => {
                    onChangeKind(k)
                    setOpen(false)
                  }}
                >
                  <Icon name={iconFor(k)} size={14} />
                  {t(PANE_LABELS[k])}
                </button>
              ))}
              <div className="pane-menu-sep" />
              <button className="pane-menu-item" role="menuitem" onClick={() => { onToggleSync(); setOpen(false) }}>
                <Icon name="pin" size={14} />
                {sync ? t('study.menu.unpin') : t('study.menu.pin')}
              </button>
              <button className="pane-menu-item danger" role="menuitem" onClick={() => { onClose(); setOpen(false) }}>
                <Icon name="close" size={14} />
                {t('study.menu.close')}
              </button>
            </div>
          )}
        </div>
      </div>
      <div className="pane-ref">
        <button
          type="button"
          className={`pane-sync ${sync ? 'synced' : ''}`}
          aria-pressed={!sync}
          aria-label={sync ? t('study.menu.unpin') : t('study.menu.pin')}
          title={sync ? t('study.menu.unpin') : t('study.menu.pin')}
          onClick={onToggleSync}
        >
          <span className={`verse-mark ${sync ? 'synced' : 'pinned-off'}`} />
          {!sync && <Icon name="pin" size={11} />}
          {sync ? refLabel : `${refLabel} · ${t('study.menu.pinned')}`}
        </button>
      </div>
      {children}
    </section>
  )
}

type IconKey =
  | 'reader'
  | 'book'
  | 'library'
  | 'modules'
