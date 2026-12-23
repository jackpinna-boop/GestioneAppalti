import type { ReactNode } from 'react'
import { FolderOpen } from 'lucide-react'

/** Riquadro standard delle sottosezioni: titolo, descrizione, azioni e contenuto. */
export function Panel({ id, title, description, actions, children, flush }: { id?: string; title: string; description?: ReactNode; actions?: ReactNode; children: ReactNode; flush?: boolean }) {
  return (
    <section id={id} className={'adm-panel' + (flush ? ' is-flush' : '')}>
      <div className="adm-panel-head">
        <div>
          <h3>{title}</h3>
          {description && <p>{description}</p>}
        </div>
        {actions && <div className="adm-panel-actions">{actions}</div>}
      </div>
      <div className="adm-panel-body">{children}</div>
    </section>
  )
}

/** Interruttore accessibile. `label` è sempre letto dagli screen reader; con hideLabel non è mostrato. */
export function Switch({ checked, onChange, label, hideLabel, disabled }: { checked: boolean; onChange: (checked: boolean) => void; label: string; hideLabel?: boolean; disabled?: boolean }) {
  return (
    <label className={'adm-switch' + (disabled ? ' is-disabled' : '')}>
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="adm-switch-track" aria-hidden="true" />
      <span className={hideLabel ? 'sr-only' : 'adm-switch-label'}>{label}</span>
    </label>
  )
}

export function EmptyState({ title, text, icon }: { title: string; text?: string; icon?: ReactNode }) {
  return <div className="empty">{icon || <FolderOpen size={26} aria-hidden="true" />}<strong>{title}</strong>{text && <span>{text}</span>}</div>
}

/** Contenitore delle tabelle: scorre in orizzontale sugli schermi stretti ed è raggiungibile da tastiera. */
export function TableWrap({ label, children }: { label: string; children: ReactNode }) {
  return <div className="adm-table" tabIndex={0} role="region" aria-label={label}>{children}</div>
}
