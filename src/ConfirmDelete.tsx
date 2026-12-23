import { useEffect, useId, useState, type FormEvent } from 'react'
import { LockKeyhole } from 'lucide-react'
import Modal from './Modal'
import { verifyPassword } from './lib/verifyPassword'

type Request = { id: number; message: string; resolve: (confirmed: boolean) => void }

const EVENT = 'app-confirm-delete'
let seq = 0

/**
 * Chiede conferma di una cancellazione con la password dell'utente connesso.
 * Da usare al posto di window.confirm prima di ogni cancellazione:
 * restituisce true solo se la password è stata verificata.
 */
export function confirmDelete(message: string): Promise<boolean> {
  return new Promise((resolve) => {
    window.dispatchEvent(new CustomEvent<Request>(EVENT, { detail: { id: ++seq, message, resolve } }))
  })
}

/** Finestra di conferma, montata una sola volta in main.tsx. */
export default function ConfirmDeleteHost() {
  const [request, setRequest] = useState<Request | null>(null)

  useEffect(() => {
    const onRequest = (e: Event) => setRequest((e as CustomEvent<Request>).detail)
    window.addEventListener(EVENT, onRequest)
    return () => window.removeEventListener(EVENT, onRequest)
  }, [])

  // Cambiando pagina (ad esempio con Indietro) la cancellazione in sospeso è annullata.
  useEffect(() => {
    if (!request) return
    const cancel = () => { request.resolve(false); setRequest(null) }
    window.addEventListener('hashchange', cancel)
    return () => window.removeEventListener('hashchange', cancel)
  }, [request])

  if (!request) return null
  return <ConfirmDeleteDialog key={request.id} message={request.message} close={(ok) => { request.resolve(ok); setRequest(null) }} />
}

function ConfirmDeleteDialog({ message, close }: { message: string; close: (confirmed: boolean) => void }) {
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const errorId = useId()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy || !password) return
    setBusy(true); setError('')
    let problem: string | null
    try { problem = await verifyPassword(password) } catch { problem = 'Verifica della password non riuscita. Riprova.' }
    if (!problem) { close(true); return }
    setError(problem); setPassword(''); setBusy(false)
  }

  return (
    <Modal title="Conferma cancellazione" close={() => { if (!busy) close(false) }}>
      <form className="form-stack" onSubmit={submit}>
        <p>{message}</p>
        <label>Inserisci la tua password per confermare
          <div className="input-icon">
            <LockKeyhole size={17} aria-hidden="true" />
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required readOnly={busy} autoComplete="current-password" aria-invalid={!!error} aria-describedby={error ? errorId : undefined} />
          </div>
        </label>
        {error && <div id={errorId} className="notice error" role="alert">{error}</div>}
        <div className="form-actions">
          <button type="button" className="btn secondary" disabled={busy} onClick={() => close(false)}>Annulla</button>
          <button className="btn danger" disabled={busy || !password}>{busy ? 'Verifica…' : 'Conferma cancellazione'}</button>
        </div>
      </form>
    </Modal>
  )
}
