import { CircleAlert, Copy } from 'lucide-react'
import { notify } from '../../Notifications'
import { roleLabel } from '../../lib/labels'
import { Panel } from '../ui'
import type { AdminData } from '../useAdminData'
import './control.css'

const MICROSOFT_CALLBACK = 'https://cuaxulqyrhosqbfaympv.supabase.co/auth/v1/callback'

async function copyCallback() {
  try {
    await navigator.clipboard.writeText(MICROSOFT_CALLBACK)
    notify('Indirizzo copiato.', 'success')
  } catch {
    notify('Copia non riuscita: seleziona l’indirizzo e copialo a mano.', 'error')
  }
}

export default function SystemSection({ data }: { data: AdminData }) {
  return (
    <>
      <Panel title="Il tuo accesso" description="Enti e ruoli assegnati all’account con cui stai lavorando.">
        {data.access.length ? (
          <ul className="ctl-access">
            {data.access.map((x) => (
              <li key={x.ente_id + x.ruolo}><strong>{x.ente}</strong><span className="badge blue">{roleLabel(x.ruolo)}</span></li>
            ))}
          </ul>
        ) : (
          <div className="notice warning"><CircleAlert size={18} aria-hidden="true" /> Nessun ruolo associato.</div>
        )}
      </Panel>
      {data.manage && (
        <Panel title="Accesso con Microsoft" description="Indirizzo di callback da registrare nell’applicazione Microsoft / Azure. Il provider si configura in Supabase Auth.">
          <div className="ctl-copy">
            <code>{MICROSOFT_CALLBACK}</code>
            <button type="button" className="btn secondary" onClick={() => void copyCallback()} aria-label="Copia indirizzo di callback"><Copy size={15} aria-hidden="true" /> Copia</button>
          </div>
        </Panel>
      )}
    </>
  )
}
