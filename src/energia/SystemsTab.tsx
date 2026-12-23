import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ExternalLink, Pencil, Plus, Search, Trash2, Wrench } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { daysUntil } from '../lib/antincendio'
import { date, statusLabel } from '../lib/format'
import { Empty, Info } from '../ui'
import Modal from '../Modal'
import { notify } from '../Notifications'
import { MaintenanceEventForm, MaintenanceSystemForm, attributeText, saveMaintenanceEvent, saveMaintenanceSystem, type MaintenanceEvent, type MaintenanceSystem } from '../MaintenanceForms'
import { number, type Deadline, type EnergyData, type EnergySystem } from '../lib/energia'
import { deleteRow, type Permissions } from './forms'

type Props = {
  data: EnergyData
  due: Deadline[]
  building: string
  enteId: string
  userId?: string
  perm: Permissions
  eventPerm: Permissions
  canOpenMaintenance: boolean
  selectedId: string
  onSelect: (id: string) => void
  reload: () => void
}
type Dialog = { kind: 'system'; row: EnergySystem | null } | { kind: 'event'; systemId: string } | null
const stateClass = (s: string) => (s === 'attivo' ? 'green' : s === 'fuori_servizio' ? 'red' : 'gray')

export function DueBadge({ due }: { due: string | null | undefined }) {
  const days = daysUntil(due)
  if (days === null || days > 30) return null
  const text = days === 0 ? 'Scade oggi' : days < 0 ? (days === -1 ? 'Scaduto da 1 giorno' : `Scaduto da ${-days} giorni`) : days === 1 ? 'Tra 1 giorno' : `Tra ${days} giorni`
  return <span className={'system-due ' + (days < 0 ? 'late' : 'soon')}>{text}</span>
}

/** Impianti energetici con caratteristiche, scadenze e manutenzioni: stesse schede di "Manutenzioni". */
export default function SystemsTab({ data, due, building, enteId, userId, perm, eventPerm, canOpenMaintenance, selectedId, onSelect, reload }: Props) {
  const [type, setType] = useState('all')
  const [query, setQuery] = useState('')
  const [dialog, setDialog] = useState<Dialog>(null)
  const [formBuilding, setFormBuilding] = useState('')
  const [events, setEvents] = useState<MaintenanceEvent[]>([])
  const [version, setVersion] = useState(0)
  const saving = useRef(false)
  const detailRef = useRef<HTMLElement>(null)

  const buildingName = (id: string) => data.buildings.find((b) => b.id === id)?.denominazione || '—'
  const typeOf = (tipo: string) => data.types.find((t) => String(t.codice).toLowerCase() === tipo)
  const typeName = (tipo: string) => typeOf(tipo)?.denominazione || statusLabel(tipo)
  const dueOf = (id: string) => due.filter((d) => d.impianto_id === id)
  const firstDue = (id: string) => dueOf(id).find((d) => d.due)?.due || null
  const words = query.trim().toLowerCase()
  const visible = data.systems
    .filter((s) => (building === 'all' || s.edificio_id === building) && (type === 'all' || s.tipo === type))
    .filter((s) => [s.denominazione, s.codice, s.matricola, s.ubicazione, typeName(s.tipo), buildingName(s.edificio_id)].join(' ').toLowerCase().includes(words))
    .sort((a, b) => (firstDue(a.id) || '9999').localeCompare(firstDue(b.id) || '9999') || a.denominazione.localeCompare(b.denominazione, 'it'))
  const current = visible.find((s) => s.id === selectedId) || visible[0] || null
  const currentId = current?.id

  useEffect(() => {
    setEvents([])
    if (!currentId || !eventPerm.can_view) return
    let cancelled = false
    void supabase.from('manutenzioni').select('*').eq('impianto_id', currentId).order('data_richiesta', { ascending: false }).limit(20).then(({ data: rows }) => { if (!cancelled) setEvents((rows || []) as MaintenanceEvent[]) })
    return () => { cancelled = true }
  }, [currentId, eventPerm.can_view, version])

  const submit = async (action: () => Promise<{ id?: string; error?: string; warning?: string }>) => {
    if (saving.current) return
    saving.current = true
    const r = await action()
    saving.current = false
    if (r.error) { notify(r.error, 'error'); return }
    if (r.warning) notify(r.warning, 'error')
    setDialog(null)
    setVersion((x) => x + 1)
    reload()
  }
  const saveSystem = (e: FormEvent) => {
    e.preventDefault()
    if (dialog?.kind !== 'system') return
    if (!formBuilding) { notify('Seleziona l’edificio.', 'error'); return }
    const editing = dialog.row as MaintenanceSystem | null
    void submit(async () => {
      const r = await saveMaintenanceSystem(e, { enteId, edificioId: formBuilding, userId, editing, types: data.types, attributes: data.attributes })
      if (r.id && !editing) { setType('all'); setQuery(''); onSelect(r.id) }
      return r
    })
  }
  const saveEvent = (e: FormEvent) => {
    e.preventDefault()
    if (!current) return
    void submit(() => saveMaintenanceEvent(e, { enteId, edificioId: current.edificio_id, userId, editing: null }))
  }
  const openForm = (row: EnergySystem | null) => { setFormBuilding(row?.edificio_id || (building === 'all' ? '' : building)); setDialog({ kind: 'system', row }) }
  const select = (id: string) => {
    onSelect(id)
    if (window.matchMedia('(max-width:900px)').matches) requestAnimationFrame(() => detailRef.current?.scrollIntoView({ block: 'start' }))
  }

  const values = current ? data.values.get(current.id) || {} : {}
  const thermal = current ? data.thermalPower.get(current.id) : undefined
  // Le matricole INAIL hanno un elenco proprio: qui ne basta la potenza complessiva.
  const attributes = current ? data.attributes.filter((a) => a.tipologia_id === typeOf(current.tipo)?.id && !['MATRICOLA_INAIL', 'MATRICOLA_INAIL_VIGENTE', 'POTENZA_TERMICA'].includes(a.codice)) : []

  return <>
    <section className="card fire-filters" aria-label="Filtri impianti">
      <label>Tipologia<select value={type} onChange={(e) => setType(e.target.value)}><option value="all">Tutte le tipologie</option>{data.types.map((t) => <option key={t.id} value={String(t.codice).toLowerCase()}>{t.denominazione}</option>)}</select></label>
      <div className="search"><Search size={16} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cerca…" aria-label="Cerca impianto" /></div>
      {perm.can_create && data.types.length > 0 && <button type="button" className="btn primary" onClick={() => openForm(null)}><Plus size={16} /> Nuovo impianto</button>}
    </section>
    {!data.systems.length ? <section className="card"><Empty title="Nessun impianto energetico" text={perm.can_view ? 'Non risultano impianti delle tipologie energetiche.' : 'Le schede degli impianti seguono il privilegio Impianti, che non è attivo per il tuo ruolo.'} /></section> : <div className="system-browser">
      <section className="card system-browser-list" aria-label="Elenco impianti">
        {visible.length ? <div className="system-browser-items">{visible.map((s) => <button type="button" key={s.id} className={current?.id === s.id ? 'selected' : ''} aria-pressed={current?.id === s.id} onClick={() => select(s.id)}>
          <span><b>{s.denominazione}</b><small>{typeName(s.tipo)} · {buildingName(s.edificio_id)}</small></span>
          <span className="system-browser-flags">{s.stato !== 'attivo' && <span className={'badge ' + stateClass(s.stato)}>{statusLabel(s.stato)}</span>}<DueBadge due={firstDue(s.id)} /></span>
        </button>)}</div> : <Empty title="Nessun impianto trovato" text="Nessun impianto corrisponde ai filtri." />}
      </section>
      <section className="card system-detail" ref={detailRef} aria-label="Scheda impianto">{current ? <>
        <div className="maintenance-system-head"><div><span className="eyebrow">{typeName(current.tipo)}</span><h2>{current.denominazione}</h2><p>{[buildingName(current.edificio_id), current.ubicazione, current.codice].filter(Boolean).join(' · ')}</p></div><span className={'badge ' + stateClass(current.stato)}>{statusLabel(current.stato)}</span></div>
        <div className="system-detail-actions">
          {eventPerm.can_create && <button type="button" className="btn primary" onClick={() => setDialog({ kind: 'event', systemId: current.id })}><Wrench size={15} /> Registra manutenzione</button>}
          {perm.can_update && <button type="button" className="btn secondary" onClick={() => openForm(current)}><Pencil size={15} /> Modifica</button>}
          {perm.can_delete && <button type="button" className="btn secondary" onClick={() => void deleteRow('impianti_manutentivi', current.id, `Eliminare la scheda "${current.denominazione}"? Saranno eliminati anche i dati di produzione collegati.`).then((ok) => { if (ok) reload() })}><Trash2 size={15} /> Elimina</button>}
          {canOpenMaintenance && <button type="button" className="btn secondary" onClick={() => { location.hash = '/manutenzioni/' + current.edificio_id }}><ExternalLink size={15} /> Apri in Manutenzioni</button>}
        </div>
        <h3>Caratteristiche</h3>
        <div className="system-detail-grid">
          {current.tipo === 'termico' && <Info label="Potenza complessiva" value={thermal === undefined ? null : `${number(thermal, 1)} kW`} />}
          {attributes.map((a) => <Info key={a.id} label={a.denominazione} value={values[a.codice] ? attributeText(values[a.codice], a.unita) : null} />)}
          <Info label="Marca / modello" value={current.marca_modello} /><Info label="Matricola" value={current.matricola} /><Info label="Data installazione" value={date(current.data_installazione)} /><Info label="Ditta manutentrice" value={current.ditta_manutentrice} />
        </div>
        <h3>Scadenze</h3>
        {dueOf(current.id).length ? <DeadlineItems rows={dueOf(current.id)} /> : <p className="muted">Nessuna scadenza per questo impianto.</p>}
        {eventPerm.can_view && <><h3>Manutenzioni</h3>
          {events.length ? <ul className="system-detail-events">{events.map((e) => <li key={e.id}><div><b>{date(e.data_esecuzione || e.data_programmata || e.data_richiesta)}</b> · {statusLabel(e.tipo)}<small>{e.descrizione}</small></div><span className="badge gray">{statusLabel(e.stato)}</span></li>)}</ul> : <p className="muted">Nessuna manutenzione registrata.</p>}</>}
        {current.note && <><h3>Note</h3><p className="fire-note">{current.note}</p></>}
      </> : <Empty title="Nessun impianto selezionato" text="Modifica i filtri per vedere una scheda." />}</section>
    </div>}

    {dialog?.kind === 'system' && <Modal title={dialog.row ? 'Modifica impianto' : 'Nuovo impianto'} close={() => setDialog(null)}>
      <div className="form-grid fire-form-building"><label className="span-2">Edificio{dialog.row ? <input value={buildingName(formBuilding)} readOnly /> : <select value={formBuilding} onChange={(e) => setFormBuilding(e.target.value)}><option value="">Seleziona…</option>{data.buildings.map((b) => <option key={b.id} value={b.id}>{b.codice_edificio} — {b.denominazione}</option>)}</select>}</label></div>
      <MaintenanceSystemForm row={dialog.row as MaintenanceSystem | null} labels={data.types} attributes={data.attributes} onCancel={() => setDialog(null)} onSubmit={saveSystem} />
    </Modal>}
    {dialog?.kind === 'event' && current && <Modal title="Registra manutenzione" close={() => setDialog(null)}>
      <MaintenanceEventForm row={null} defaultSystemId={current.id} systems={[current as unknown as MaintenanceSystem]} systemRequired onCancel={() => setDialog(null)} onSubmit={saveEvent} />
    </Modal>}
  </>
}

/** Elenco compatto di scadenze; quelle senza data dicono quale informazione manca. */
export function DeadlineItems({ rows, buildingName }: { rows: Deadline[]; buildingName?: (id: string) => string }) {
  return <ul className="energy-deadlines">{rows.map((d) => <li key={d.id}>
    <div><b>{d.title}</b><small>{buildingName ? `${d.subject} · ${buildingName(d.edificio_id)}` : d.rule}</small></div>
    <span className="system-browser-flags">{d.due ? <><DueBadge due={d.due} /><span>{date(d.due)}</span></> : <span>Manca: {d.missing}</span>}</span>
  </li>)}</ul>
}
