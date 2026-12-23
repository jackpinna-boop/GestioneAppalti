import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowRight, ChevronDown, RefreshCw, Search } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { EmptyState, Panel } from '../ui'
import { userName, type AdminData } from '../useAdminData'
import './control.css'

type AuditRow = {
  id: number
  timestamp: string
  user_id: string | null
  azione: string
  tabella: string | null
  record_id: string | null
  valore_precedente: unknown
  valore_nuovo: unknown
}

const ACTIONS: Record<string, { label: string; badge: string }> = {
  INSERT: { label: 'Inserimento', badge: 'green' },
  UPDATE: { label: 'Modifica', badge: 'blue' },
  DELETE: { label: 'Eliminazione', badge: 'red' },
}
const readable = (code: string) => code.replace(/_/g, ' ').replace(/^\p{L}/u, (c) => c.toUpperCase())
const actionMeta = (code: string) => ACTIONS[code.toUpperCase()] || { label: readable(code), badge: 'gray' }
const tableLabel = (table: string | null) => (table ? readable(table) : 'Non indicata')

/** Appiattisce gli oggetti annidati in percorsi ("indirizzo.comune"); gli elenchi restano un valore unico. */
function flatten(value: unknown, path = '', out = new Map<string, unknown>()) {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const entries = Object.entries(value)
    if (entries.length) {
      entries.forEach(([k, v]) => flatten(v, path ? path + '.' + k : k, out))
      return out
    }
    if (!path) return out
  }
  if (path || (value !== null && value !== undefined)) out.set(path || 'valore', value)
  return out
}
const isEmpty = (v: unknown) => v === null || v === undefined
const same = (a: unknown, b: unknown) => (isEmpty(a) && isEmpty(b)) || JSON.stringify(a) === JSON.stringify(b)

function FieldValue({ value }: { value: unknown }) {
  if (isEmpty(value)) return <span className="ctl-null">vuoto</span>
  if (value === '') return <span className="ctl-null">testo vuoto</span>
  if (typeof value === 'boolean') return <>{value ? 'Sì' : 'No'}</>
  return <>{typeof value === 'object' ? JSON.stringify(value) : String(value)}</>
}

function AuditDetails({ row }: { row: AuditRow }) {
  const both = !isEmpty(row.valore_precedente) && !isEmpty(row.valore_nuovo)
  if (isEmpty(row.valore_precedente) && isEmpty(row.valore_nuovo)) return <p className="ctl-note">Nessun valore registrato per questa operazione.</p>

  if (both) {
    const before = flatten(row.valore_precedente), after = flatten(row.valore_nuovo)
    const changed = [...new Set([...before.keys(), ...after.keys()])].filter((k) => !same(before.get(k), after.get(k)))
    if (!changed.length) return <p className="ctl-note">Nessun campo risulta cambiato tra il valore precedente e quello nuovo.</p>
    return (
      <dl className="ctl-changes">
        {changed.map((k) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd className="ctl-before"><span className="sr-only">Valore precedente: </span><FieldValue value={before.get(k)} /></dd>
            <dd className="ctl-arrow" aria-hidden="true"><ArrowRight size={15} /></dd>
            <dd className="ctl-after"><span className="sr-only">Valore nuovo: </span><FieldValue value={after.get(k)} /></dd>
          </div>
        ))}
      </dl>
    )
  }

  const deleted = isEmpty(row.valore_nuovo)
  const fields = [...flatten(deleted ? row.valore_precedente : row.valore_nuovo)]
  const filled = fields.filter(([, v]) => !isEmpty(v))
  const blank = fields.length - filled.length
  return (
    <>
      <p className="ctl-note"><strong>{deleted ? 'Valore precedente' : 'Valore nuovo'}</strong>{blank > 0 && ` · ${blank === 1 ? '1 campo vuoto non mostrato' : blank + ' campi vuoti non mostrati'}`}</p>
      {filled.length > 0 && (
        <dl className="ctl-changes is-single">
          {filled.map(([k, v]) => <div key={k}><dt>{k}</dt><dd><FieldValue value={v} /></dd></div>)}
        </dl>
      )}
    </>
  )
}

export default function AuditSection({ data }: { data: AdminData }) {
  const { enteId, manage, users } = data
  const [rows, setRows] = useState<AuditRow[]>([])
  const [loading, setLoading] = useState(true)
  const [problem, setProblem] = useState('')
  const [action, setAction] = useState('')
  const [table, setTable] = useState('')
  const [query, setQuery] = useState('')
  const [openRows, setOpenRows] = useState<number[]>([])

  const load = useCallback(async () => {
    if (!manage || !enteId) { setLoading(false); return }
    setLoading(true)
    const { data: result, error } = await supabase.from('audit_log')
      .select('id,timestamp,user_id,azione,tabella,record_id,valore_precedente,valore_nuovo')
      .eq('ente_id', enteId).order('timestamp', { ascending: false }).limit(100)
    setLoading(false)
    if (error) { console.error('Errore caricamento log:', error); setProblem('Registro non disponibile: ' + error.message); return }
    setProblem('')
    setRows((result || []) as AuditRow[])
  }, [enteId, manage])
  useEffect(() => { void load() }, [load])

  const usersById = useMemo(() => new Map(users.map((u) => [u.id, u])), [users])
  // Un utente non più in elenco resta riconoscibile dal suo identificativo: "Sistema" solo senza utente.
  const who = (r: AuditRow) => (r.user_id ? usersById.get(r.user_id)?.email || r.user_id : 'Sistema')

  const actions = [...new Set(rows.map((r) => r.azione))].sort((a, b) => actionMeta(a).label.localeCompare(actionMeta(b).label, 'it'))
  const tableNames = [...new Set(rows.map((r) => r.tabella).filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b, 'it'))
  const q = query.trim().toLowerCase()
  const visible = rows.filter((r) => {
    if (action && r.azione !== action) return false
    if (table && r.tabella !== table) return false
    if (!q) return true
    const u = r.user_id ? usersById.get(r.user_id) : undefined
    return [who(r), u ? userName(u) : '', r.record_id || ''].join(' ').toLowerCase().includes(q)
  })
  const filtered = !!(action || table || q)
  const reset = () => { setAction(''); setTable(''); setQuery('') }
  const toggle = (id: number) => setOpenRows((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))

  return (
    <Panel
      id="admin-audit" flush title="Ultime 100 operazioni"
      description="Il registro è in sola aggiunta: non può essere modificato o cancellato. Apri una riga per vedere i valori."
      actions={<button type="button" className="btn secondary" onClick={() => void load()} disabled={loading}><RefreshCw size={15} aria-hidden="true" /> {loading ? 'Caricamento…' : 'Aggiorna'}</button>}
    >
      {problem && <div className="notice error" role="alert">{problem}</div>}
      <div className="ctl-filters">
        <label>Azione
          <select value={action} onChange={(e) => setAction(e.target.value)}>
            <option value="">Tutte le azioni</option>
            {actions.map((a) => <option key={a} value={a}>{actionMeta(a).label}</option>)}
          </select>
        </label>
        <label>Tabella
          <select value={table} onChange={(e) => setTable(e.target.value)}>
            <option value="">Tutte le tabelle</option>
            {tableNames.map((n) => <option key={n} value={n}>{tableLabel(n)}</option>)}
          </select>
        </label>
        <label className="ctl-search">Utente o record
          <span><Search size={16} aria-hidden="true" /><input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="E-mail o codice del record" /></span>
        </label>
      </div>
      <div className="ctl-count">
        <span role="status">{loading && !rows.length ? 'Caricamento…' : filtered ? `${visible.length} di ${rows.length} operazioni` : rows.length === 1 ? '1 operazione' : `${rows.length} operazioni`}</span>
        {filtered && <button type="button" className="ctl-link" onClick={reset}>Azzera filtri</button>}
      </div>
      {visible.length > 0 ? (
        <ul className="ctl-log">
          {visible.map((r) => {
            const isOpen = openRows.includes(r.id)
            const meta = actionMeta(r.azione)
            return (
              <li key={r.id} className={isOpen ? 'is-open' : undefined}>
                <button type="button" className="ctl-log-row" aria-expanded={isOpen} aria-controls={isOpen ? 'audit-' + r.id : undefined} onClick={() => toggle(r.id)}>
                  <span className="ctl-log-date">{new Date(r.timestamp).toLocaleString('it-IT')}</span>
                  <span className="ctl-log-action"><span className={'badge ' + meta.badge}>{meta.label}</span></span>
                  <span className="ctl-log-target"><strong>{tableLabel(r.tabella)}</strong><small>{r.record_id || 'Record non indicato'}</small></span>
                  <span className="ctl-log-user">{who(r)}</span>
                  <ChevronDown size={17} aria-hidden="true" />
                </button>
                {isOpen && <div className="ctl-log-details" id={'audit-' + r.id}><AuditDetails row={r} /></div>}
              </li>
            )
          })}
        </ul>
      ) : !loading && !problem && (filtered
        ? <EmptyState title="Nessuna operazione trovata" text="Nessuna delle ultime 100 operazioni corrisponde ai filtri." />
        : <EmptyState title="Nessuna modifica registrata" text="Le modifiche future verranno tracciate automaticamente." />)}
    </Panel>
  )
}
