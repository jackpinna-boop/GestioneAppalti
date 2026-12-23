import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { confirmDelete } from '../../ConfirmDelete'
import Modal from '../../Modal'
import { supabase } from '../../lib/supabase'
import { notify } from '../../Notifications'
import { EmptyState, Panel, Switch, TableWrap } from '../ui'
import type { AdminData } from '../useAdminData'
import './catalog.css'

type Domain = { id: string; codice: string; denominazione: string; attivo: boolean }

const EMPTY: Domain = { id: '', codice: '', denominazione: '', attivo: true }

export default function RequestDomainsSection({ data }: { data: AdminData }) {
  const { manage } = data
  const [rows, setRows] = useState<Domain[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<Domain | null>(null)

  const load = useCallback(async () => {
    const { data: list, error } = await supabase.from('ambiti_richiesta_intervento').select('id,codice,denominazione,attivo').order('denominazione')
    if (error) console.error('Errore caricamento ambiti:', error)
    setLoadError(error ? 'Elenco degli ambiti non disponibile: ' + error.message : '')
    if (!error) setRows((list || []) as Domain[])
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const deactivate = async (row: Domain) => {
    const confirmed = await confirmDelete('Disattivare l’ambito "' + row.denominazione + '"? Le richieste già classificate conserveranno il collegamento.')
    if (!confirmed) return
    const { error } = await supabase.from('ambiti_richiesta_intervento').update({ attivo: false }).eq('id', row.id)
    if (error) {
      notify('Operazione non riuscita: ' + error.message, 'error')
      return
    }
    notify('Ambito disattivato.', 'success')
    await load()
  }

  const words = query.trim().toLowerCase().split(/\s+/)
  const shown = rows.filter((x) => {
    const content = (x.denominazione + ' ' + x.codice).toLowerCase()
    return words.every((w) => content.includes(w))
  })

  return (
    <>
      <Panel
        title="Ambiti disponibili"
        description={manage ? 'Gli ambiti attivi sono selezionabili nelle nuove richieste di intervento.' : 'Elenco in sola consultazione: le modifiche sono riservate agli amministratori dell’ente.'}
        actions={manage && <button type="button" className="btn primary" onClick={() => setEditing(EMPTY)}><Plus size={16} aria-hidden="true" /> Nuovo ambito</button>}
        flush
      >
        {loading && <div className="loader" role="status"><span /><span /><span /><b className="sr-only">Caricamento degli ambiti…</b></div>}
        {!loading && loadError && (
          <div className="notice error cat-load-error" role="alert">
            <span>{loadError}</span>
            <button type="button" className="btn secondary" onClick={() => void load()}>Riprova</button>
          </div>
        )}
        {!loading && !loadError && !rows.length && <EmptyState title="Nessun ambito" text={manage ? 'Aggiungi il primo con «Nuovo ambito».' : 'Non ci sono ancora ambiti da consultare.'} />}
        {!loading && !loadError && rows.length > 0 && (
          <>
            <div className="cat-toolbar">
              <label className="search">
                <Search size={16} aria-hidden="true" />
                <span className="sr-only">Cerca ambito</span>
                <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cerca per nome o codice" />
              </label>
              <span className="cat-count" role="status">{shown.length === rows.length ? `${rows.length} in elenco` : `${shown.length} di ${rows.length}`}</span>
            </div>
            {!shown.length && <EmptyState title="Nessun ambito trovato" text="Modifica o cancella il testo cercato." />}
            {shown.length > 0 && (
              <TableWrap label="Ambiti delle richieste">
                <table className="cat-domains">
                  <thead>
                    <tr>
                      <th scope="col">Ambito</th>
                      <th scope="col">Stato</th>
                      {manage && <th scope="col"><span className="sr-only">Azioni</span></th>}
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((row) => (
                      <tr key={row.id} className={row.attivo ? undefined : 'is-off'}>
                        <td>
                          <strong className="cat-name">{row.denominazione}</strong>
                          <span className="cat-code">{row.codice}</span>
                        </td>
                        <td><span className={'badge ' + (row.attivo ? 'green' : 'gray')}>{row.attivo ? 'Attivo' : 'Disattivo'}</span></td>
                        {manage && (
                          <td className="cat-actions">
                            <button type="button" className="icon-btn dark-icon" onClick={() => setEditing(row)} aria-label={'Modifica ambito ' + row.denominazione} title="Modifica ambito"><Pencil size={16} aria-hidden="true" /></button>
                            {row.attivo && <button type="button" className="icon-btn dark-icon" onClick={() => void deactivate(row)} aria-label={'Elimina ambito ' + row.denominazione} title="Elimina ambito"><Trash2 size={16} aria-hidden="true" /></button>}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableWrap>
            )}
          </>
        )}
      </Panel>
      {editing && <DomainModal initial={editing} close={() => setEditing(null)} onSaved={load} />}
    </>
  )
}

function DomainModal({ initial, close, onSaved }: { initial: Domain; close: () => void; onSaved: () => Promise<void> }) {
  const [form, setForm] = useState(initial)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (saving) return
    setError('')
    const codice = String(form.codice || '').trim().toUpperCase().replace(/[^A-Z0-9_]+/g, '_')
    const denominazione = String(form.denominazione || '').trim()
    if (!codice || !denominazione) {
      setError('Codice e denominazione sono obbligatori.')
      return
    }
    const payload = { codice, denominazione, attivo: form.attivo }
    setSaving(true)
    const result = form.id
      ? await supabase.from('ambiti_richiesta_intervento').update(payload).eq('id', form.id)
      : await supabase.from('ambiti_richiesta_intervento').insert(payload)
    setSaving(false)
    if (result.error) {
      setError('Salvataggio non riuscito: ' + result.error.message)
      return
    }
    notify(form.id ? 'Ambito modificato.' : 'Ambito aggiunto.', 'success')
    close()
    await onSaved()
  }

  return (
    <Modal title={form.id ? 'Modifica ambito' : 'Nuovo ambito'} close={() => { if (!saving) close() }}>
      <form className="cat-form" onSubmit={save} noValidate>
        <div className="form-grid">
          <label>Denominazione
            <input value={form.denominazione} onChange={(e) => setForm({ ...form, denominazione: e.target.value })} required />
          </label>
          <label>Codice
            <input value={form.codice} onChange={(e) => setForm({ ...form, codice: e.target.value })} placeholder="CODICE_INTERNO" required />
          </label>
        </div>
        <Switch label="Ambito attivo" checked={form.attivo} onChange={(attivo) => setForm({ ...form, attivo })} />
        {error && <div className="notice error" role="alert">{error}</div>}
        <div className="form-actions">
          <button type="button" className="btn secondary" disabled={saving} onClick={close}>Annulla</button>
          <button className="btn primary" disabled={saving}>{saving ? 'Salvataggio…' : form.id ? 'Salva modifica' : 'Aggiungi ambito'}</button>
        </div>
      </form>
    </Modal>
  )
}
