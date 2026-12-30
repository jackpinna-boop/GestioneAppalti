import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Pencil, Plus, Search } from 'lucide-react'
import Modal from '../../Modal'
import { supabase } from '../../lib/supabase'
import { notify } from '../../Notifications'
import { EmptyState, Panel, Switch, TableWrap } from '../ui'
import type { AdminData } from '../useAdminData'
import './catalog.css'

type Feature = 'gestione_manutenzione' | 'gestione_scadenze' | 'gestione_documenti' | 'gestione_alert' | 'ambito_energia'
type SystemType = {
  id: string
  codice: string
  denominazione: string
  categoria: string
  descrizione: string | null
  attivo: boolean
  ordinamento: number
} & Record<Feature, boolean>
type Form = Omit<SystemType, 'ordinamento'> & { ordinamento: number | string }

const FEATURES: { key: Feature; label: string }[] = [
  { key: 'gestione_manutenzione', label: 'Manutenzioni' },
  { key: 'gestione_scadenze', label: 'Scadenze' },
  { key: 'gestione_documenti', label: 'Documenti' },
  { key: 'gestione_alert', label: 'Alert' },
  { key: 'ambito_energia', label: 'Efficientamento energetico' },
]

const EMPTY: Form = {
  id: '',
  codice: '',
  denominazione: '',
  categoria: 'Impianti',
  descrizione: '',
  attivo: true,
  gestione_manutenzione: true,
  gestione_scadenze: true,
  gestione_documenti: true,
  gestione_alert: true,
  ambito_energia: false,
  ordinamento: 0,
}

export default function SystemTypesSection({ data }: { data: AdminData }) {
  const { enteId, manage } = data
  const [rows, setRows] = useState<SystemType[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<Form | null>(null)
  const busy = useRef(false)

  const load = useCallback(async () => {
    if (!enteId) {
      setLoading(false)
      return
    }
    const { data: list, error } = await supabase.from('tipologie_impianto').select('*').eq('ente_id', enteId).order('ordinamento').order('denominazione')
    setLoadError(error ? 'Elenco delle tipologie non disponibile: ' + error.message : '')
    if (!error) setRows((list || []) as SystemType[])
    setLoading(false)
  }, [enteId])

  useEffect(() => {
    void load()
  }, [load])

  if (!manage) return <div className="notice info">La configurazione delle tipologie impianto è riservata agli amministratori dell’ente.</div>

  const toggle = async (row: SystemType) => {
    if (busy.current) return
    busy.current = true
    const { error } = await supabase.from('tipologie_impianto').update({ attivo: !row.attivo }).eq('id', row.id)
    if (error) {
      notify('Operazione non riuscita: ' + error.message, 'error')
    } else {
      notify(`Tipologia «${row.denominazione}» ${row.attivo ? 'disabilitata' : 'abilitata'}.`, 'success')
      await load()
    }
    busy.current = false
  }

  const words = query.trim().toLowerCase().split(/\s+/)
  const shown = rows.filter((x) => {
    const content = [x.denominazione, x.codice, x.categoria, x.descrizione].join(' ').toLowerCase()
    return words.every((w) => content.includes(w))
  })

  return (
    <>
      <Panel
        title="Catalogo impianti"
        description="Le tipologie attive compaiono automaticamente nel censimento e negli alert."
        actions={<button type="button" className="btn primary" onClick={() => setEditing(EMPTY)}><Plus size={16} aria-hidden="true" /> Nuova tipologia</button>}
        flush
      >
        {loading && <div className="loader" role="status"><span /><span /><span /><b className="sr-only">Caricamento delle tipologie…</b></div>}
        {!loading && loadError && (
          <div className="notice error cat-load-error" role="alert">
            <span>{loadError}</span>
            <button type="button" className="btn secondary" onClick={() => void load()}>Riprova</button>
          </div>
        )}
        {!loading && !loadError && !rows.length && <EmptyState title="Nessuna tipologia di impianto" text="Aggiungi la prima con «Nuova tipologia»." />}
        {!loading && !loadError && rows.length > 0 && (
          <>
            <div className="cat-toolbar">
              <label className="search">
                <Search size={16} aria-hidden="true" />
                <span className="sr-only">Cerca tipologia</span>
                <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cerca per nome, codice o categoria" />
              </label>
              <span className="cat-count" role="status">{shown.length === rows.length ? `${rows.length} in elenco` : `${shown.length} di ${rows.length}`}</span>
            </div>
            {!shown.length && <EmptyState title="Nessuna tipologia trovata" text="Modifica o cancella il testo cercato." />}
            {shown.length > 0 && (
              <TableWrap label="Tipologie di impianto">
                <table className="cat-types">
                  <thead>
                    <tr>
                      <th scope="col">Tipologia</th>
                      <th scope="col">Categoria</th>
                      <th scope="col">Funzioni attive</th>
                      <th scope="col">Stato</th>
                      <th scope="col"><span className="sr-only">Azioni</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((row) => {
                      const features = FEATURES.filter((f) => row[f.key])
                      return (
                        <tr key={row.id} className={row.attivo ? undefined : 'is-off'}>
                          <td>
                            <strong className="cat-name">{row.denominazione}</strong>
                            <span className="cat-code">{row.codice}</span>
                          </td>
                          <td>{row.categoria}</td>
                          <td>
                            <div className="cat-chips">
                              {features.map((f) => <span key={f.key}>{f.label}</span>)}
                              {!features.length && <em>Nessuna</em>}
                            </div>
                          </td>
                          <td>
                            <div className="cat-state">
                              <Switch hideLabel label={'Tipologia abilitata: ' + row.denominazione} checked={row.attivo} onChange={() => void toggle(row)} />
                              <span className={'badge ' + (row.attivo ? 'green' : 'gray')}>{row.attivo ? 'Attiva' : 'Disattiva'}</span>
                            </div>
                          </td>
                          <td className="cat-actions">
                            <button type="button" className="icon-btn dark-icon" onClick={() => setEditing(row)} aria-label={'Modifica tipologia ' + row.denominazione} title="Modifica tipologia"><Pencil size={16} aria-hidden="true" /></button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </TableWrap>
            )}
          </>
        )}
      </Panel>
      {editing && <SystemTypeModal enteId={enteId} initial={editing} close={() => setEditing(null)} onSaved={load} />}
    </>
  )
}

function SystemTypeModal({ enteId, initial, close, onSaved }: { enteId: string; initial: Form; close: () => void; onSaved: () => Promise<void> }) {
  const [form, setForm] = useState(initial)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const set = <K extends keyof Form>(name: K, value: Form[K]) => setForm((prev) => ({ ...prev, [name]: value }))

  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (saving) return
    setError('')
    const codice = String(form.codice || '').trim().toUpperCase().replace(/[^A-Z0-9_]+/g, '_')
    const denominazione = String(form.denominazione || '').trim()
    if (!codice || !denominazione) {
      setError('Codice e denominazione sono obbligatori.')
      return
    }
    const order = e.currentTarget.elements.namedItem('ordinamento') as HTMLInputElement
    if (!order.validity.valid) {
      setError('L’ordinamento deve essere un numero intero.')
      return
    }
    const payload = {
      ente_id: enteId,
      codice,
      denominazione,
      categoria: String(form.categoria || 'Altro').trim(),
      descrizione: String(form.descrizione || '').trim() || null,
      attivo: !!form.attivo,
      gestione_manutenzione: !!form.gestione_manutenzione,
      gestione_scadenze: !!form.gestione_scadenze,
      gestione_documenti: !!form.gestione_documenti,
      gestione_alert: !!form.gestione_alert,
      ambito_energia: !!form.ambito_energia,
      ordinamento: Number(form.ordinamento || 0) || 0,
    }
    setSaving(true)
    const result = form.id
      ? await supabase.from('tipologie_impianto').update(payload).eq('id', form.id)
      : await supabase.from('tipologie_impianto').insert(payload)
    setSaving(false)
    if (result.error) {
      setError('Salvataggio non riuscito: ' + result.error.message)
      return
    }
    notify(form.id ? 'Tipologia aggiornata.' : 'Tipologia aggiunta.', 'success')
    close()
    await onSaved()
  }

  return (
    <Modal title={form.id ? 'Modifica tipologia' : 'Nuova tipologia'} close={() => { if (!saving) close() }}>
      <form className="cat-form" onSubmit={save} noValidate>
        <div className="form-grid">
          <label>Denominazione
            <input value={form.denominazione} onChange={(e) => set('denominazione', e.target.value)} required />
          </label>
          <label>Codice
            <input value={form.codice} onChange={(e) => set('codice', e.target.value)} placeholder="FOTOVOLTAICO" required />
          </label>
          <label>Categoria
            <input value={form.categoria || ''} onChange={(e) => set('categoria', e.target.value)} />
          </label>
          <label>Ordinamento
            <input type="number" name="ordinamento" value={form.ordinamento || ''} onChange={(e) => set('ordinamento', e.target.value)} />
          </label>
          <label className="span-2">Descrizione
            <input value={form.descrizione || ''} onChange={(e) => set('descrizione', e.target.value)} />
          </label>
        </div>
        <fieldset className="cat-switches">
          <legend>Funzioni attive</legend>
          {FEATURES.map((f) => <Switch key={f.key} label={f.label} checked={!!form[f.key]} onChange={(value) => set(f.key, value)} />)}
        </fieldset>
        <Switch label="Tipologia attiva" checked={!!form.attivo} onChange={(value) => set('attivo', value)} />
        {error && <div className="notice error" role="alert">{error}</div>}
        <div className="form-actions">
          <button type="button" className="btn secondary" disabled={saving} onClick={close}>Annulla</button>
          <button className="btn primary" disabled={saving}>{saving ? 'Salvataggio…' : form.id ? 'Salva modifica' : 'Aggiungi tipologia'}</button>
        </div>
      </form>
    </Modal>
  )
}
