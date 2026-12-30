import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { CalendarClock, CircleAlert, ExternalLink, Eye, FireExtinguisher, Pencil, Plus, Search, ShieldAlert, Trash2, Upload, Wrench } from 'lucide-react'
import { supabase } from './lib/supabase'
import { type Access, useResourcePermissions } from './lib/permissions'
import { FIRE_FILTER, SERIALS_CODE, daysUntil, isFireType, parseSerials } from './lib/antincendio'
import { date, money, statusLabel } from './lib/format'
import { Empty, Info, Loader, PageHead, Stat } from './ui'
import Modal from './Modal'
import { notify } from './Notifications'
import { confirmDelete } from './ConfirmDelete'
import { MaintenanceEventForm, MaintenanceSystemForm, attributeText, saveMaintenanceEvent, saveMaintenanceSystem, type MaintenanceEvent, type MaintenanceSystem } from './MaintenanceForms'

type Building = { id: string; codice_edificio: string; denominazione: string }
type FireDocument = { id: string; impianto_id: string | null; manutenzione_id: string | null; nome: string; tipo: string | null; data_documento: string | null; url: string; note: string | null }
type Tab = 'presidi' | 'controlli' | 'documenti'
type Dialog = { kind: 'system'; row: MaintenanceSystem | null } | { kind: 'event'; row: MaintenanceEvent | null; systemId?: string } | { kind: 'document'; systemId?: string } | null

const DOC_TYPES = ['Rapporto di manutenzione', 'Verbale di verifica', 'Certificato di collaudo', 'Dichiarazione di conformità', 'Registro dei controlli', 'Altro']
const SOON = 30
const PAGE = 1000

/** Legge tutte le righe: l'API ne restituisce al massimo 1000 per richiesta. */
async function fetchAll(build: (from: number, to: number) => PromiseLike<{ data: any[] | null; error: any }>) {
  const rows: any[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1)
    if (error) return { rows, error }
    rows.push(...(data || []))
    if ((data || []).length < PAGE) return { rows, error: null }
  }
}

/** Prima scadenza tra manutenzione e controllo periodico; i presìdi in dismissione non scadono. */
function nextDue(s: MaintenanceSystem): string | null {
  if (s.stato === 'in_dismissione') return null
  return [s.data_prossima_manutenzione, s.data_prossimo_controllo_periodico].filter((x): x is string => !!x).sort()[0] || null
}

const shortType = (name: string) => name.replace(/^impianti antincendio\s*-\s*/i, '')
const stateClass = (s: string) => (s === 'attivo' ? 'green' : s === 'fuori_servizio' ? 'red' : 'gray')
const eventClass = (s: string) => (s === 'chiusa' ? 'green' : s === 'annullata' ? 'red' : s === 'in_corso' ? 'amber' : 'blue')

function DueBadge({ system }: { system: MaintenanceSystem }) {
  const days = daysUntil(nextDue(system))
  if (days === null || days > SOON) return null
  const text = days === 0 ? 'Scade oggi' : days < 0 ? (days === -1 ? 'Scaduto da 1 giorno' : `Scaduto da ${-days} giorni`) : days === 1 ? 'Tra 1 giorno' : `Tra ${days} giorni`
  return <span className={'system-due ' + (days < 0 ? 'late' : 'soon')}>{text}</span>
}

/**
 * Sezione "Impianti antincendio": presìdi di tutti gli edifici con caratteristiche,
 * controlli, scadenze e documenti. Lavora sugli stessi dati di "Manutenzioni".
 */
export default function FireSafetyPage({ access, initialSystemId, canOpenMaintenance }: { access: Access[]; initialSystemId?: string | null; canOpenMaintenance: boolean }) {
  const systemPerm = useResourcePermissions(access, 'antincendio')
  const eventPerm = useResourcePermissions(access, 'antincendio_manutenzioni')
  const enteId = access[0]?.ente_id
  const userId = access[0]?.user_id
  const [tab, setTab] = useState<Tab>('presidi')
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState('')
  const [reload, setReload] = useState(0)
  const [buildings, setBuildings] = useState<Building[]>([])
  const [types, setTypes] = useState<any[]>([])
  const [attributes, setAttributes] = useState<any[]>([])
  const [systems, setSystems] = useState<MaintenanceSystem[]>([])
  const [events, setEvents] = useState<MaintenanceEvent[]>([])
  const [docs, setDocs] = useState<FireDocument[]>([])
  const [values, setValues] = useState<any[]>([])
  const [serials, setSerials] = useState<Map<string, string>>(new Map())
  const [building, setBuilding] = useState('all')
  const [type, setType] = useState('all')
  const [status, setStatus] = useState('all')
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState(initialSystemId || '')
  const [dialog, setDialog] = useState<Dialog>(null)
  const [formBuilding, setFormBuilding] = useState('')
  const [saving, setSaving] = useState(false)
  const detailRef = useRef<HTMLElement>(null)

  useEffect(() => { if (initialSystemId) setSelectedId(initialSystemId) }, [initialSystemId])

  useEffect(() => {
    if (!enteId) return
    let cancelled = false
    void (async () => {
      const [b, t, a, s, e, d] = await Promise.all([
        fetchAll((x, y) => supabase.from('edifici').select('id,codice_edificio,denominazione').order('denominazione').order('id').range(x, y)),
        supabase.from('tipologie_impianto').select('id,codice,denominazione,categoria').eq('ente_id', enteId).eq('attivo', true).order('ordinamento').order('denominazione'),
        supabase.from('attributi_tipologia_impianto').select('id,tipologia_id,codice,denominazione,tipo,unita,obbligatorio,ordine,opzioni,attivo').eq('attivo', true).order('ordine'),
        fetchAll((x, y) => supabase.from('impianti_manutentivi').select('*').or(FIRE_FILTER).order('denominazione').order('id').range(x, y)),
        fetchAll((x, y) => supabase.from('manutenzioni').select('*,impianti_manutentivi!inner(tipo)').or(FIRE_FILTER, { referencedTable: 'impianti_manutentivi' }).order('data_richiesta', { ascending: false }).order('id').range(x, y)),
        fetchAll((x, y) => supabase.from('manutenzione_documenti').select('*,impianti_manutentivi!inner(tipo)').or(FIRE_FILTER, { referencedTable: 'impianti_manutentivi' }).order('created_at', { ascending: false }).order('id').range(x, y)),
      ])
      // Matricole dei singoli elementi, per trovare un presidio cercando il suo estintore o idrante.
      const serialAttributes = (a.data || []).filter((x: any) => x.codice === SERIALS_CODE).map((x: any) => x.id)
      const m = serialAttributes.length ? await fetchAll((x, y) => supabase.from('valori_attributi_impianto').select('impianto_id,valore').in('attributo_id', serialAttributes).not('valore', 'is', null).order('id').range(x, y)) : { rows: [], error: null }
      if (cancelled) return
      const error = b.error || t.error || a.error || s.error || e.error || d.error || m.error
      if (error) setMessage('Errore di caricamento: ' + error.message)
      const fire = (s.rows as MaintenanceSystem[]).filter((x) => isFireType(x.tipo))
      const ids = new Set(fire.map((x) => x.id))
      setBuildings(b.rows as Building[])
      setTypes((t.data || []).filter((x: any) => isFireType(x.codice)))
      setAttributes(a.data || [])
      setSystems(fire)
      setSerials(new Map(m.rows.map((x) => [x.impianto_id, x.valore])))
      setEvents((e.rows as MaintenanceEvent[]).filter((x) => x.impianto_id && ids.has(x.impianto_id)))
      setDocs((d.rows as FireDocument[]).filter((x) => x.impianto_id && ids.has(x.impianto_id)))
      setLoading(false)
    })()
    return () => { cancelled = true }
  }, [enteId, reload])

  const buildingOf = useMemo(() => new Map(buildings.map((b) => [b.id, b])), [buildings])
  const systemOf = useMemo(() => new Map(systems.map((s) => [s.id, s])), [systems])
  const buildingName = (id: string) => buildingOf.get(id)?.denominazione || '—'
  const typeName = (tipo: string) => shortType(types.find((t) => t.codice.toLowerCase() === tipo.toLowerCase())?.denominazione || statusLabel(tipo))

  const inScope = (s: MaintenanceSystem | undefined) => !!s && (building === 'all' || s.edificio_id === building) && (type === 'all' || s.tipo.toLowerCase() === type)
  const matches = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(' ').toLowerCase().includes(query.trim().toLowerCase())
  const scoped = systems.filter(inScope)
  const dueDays = (s: MaintenanceSystem) => daysUntil(nextDue(s))
  const isLate = (s: MaintenanceSystem) => { const d = dueDays(s); return d !== null && d < 0 }
  const isSoon = (s: MaintenanceSystem) => { const d = dueDays(s); return d !== null && d >= 0 && d <= SOON }
  const toCheck = (s: MaintenanceSystem) => s.stato === 'fuori_servizio' || (s.stato === 'attivo' && !s.conformita)
  const statusOk = (s: MaintenanceSystem) => status === 'all' || (status === 'scaduti' ? isLate(s) : status === 'in_scadenza' ? isSoon(s) : status === 'non_conformi' ? s.stato === 'attivo' && !s.conformita : s.stato === status)
  const visibleSystems = scoped
    .filter((s) => statusOk(s) && matches(s.denominazione, s.codice, s.matricola, serials.get(s.id), s.ubicazione, typeName(s.tipo), buildingName(s.edificio_id)))
    .sort((a, b) => (nextDue(a) || '9999').localeCompare(nextDue(b) || '9999') || a.denominazione.localeCompare(b.denominazione, 'it'))
  const visibleEvents = events.filter((e) => { const s = systemOf.get(e.impianto_id || ''); return inScope(s) && matches(e.descrizione, e.operatore, e.esito, s?.denominazione, s && buildingName(s.edificio_id)) })
  const visibleDocs = docs.filter((d) => { const s = systemOf.get(d.impianto_id || ''); return inScope(s) && matches(d.nome, d.tipo, s?.denominazione, s && buildingName(s.edificio_id)) })
  const current = visibleSystems.find((s) => s.id === selectedId) || visibleSystems[0] || null
  const filtered = building !== 'all' || type !== 'all' || status !== 'all' || !!query
  const resetFilters = () => { setBuilding('all'); setType('all'); setStatus('all'); setQuery('') }

  const currentId = current?.id
  useEffect(() => {
    setValues([])
    if (!currentId) return
    let cancelled = false
    void supabase.from('valori_attributi_impianto').select('impianto_id,attributo_id,valore').eq('impianto_id', currentId).then(({ data }) => { if (!cancelled) setValues(data || []) })
    return () => { cancelled = true }
  }, [currentId, reload])

  const refresh = () => setReload((x) => x + 1)
  const selectSystem = (id: string) => {
    setSelectedId(id)
    if (window.matchMedia('(max-width:900px)').matches) requestAnimationFrame(() => detailRef.current?.scrollIntoView({ block: 'start' }))
  }
  const openSystemForm = (row: MaintenanceSystem | null) => { setFormBuilding(row?.edificio_id || (building === 'all' ? '' : building)); setDialog({ kind: 'system', row }) }

  const submit = async (action: () => Promise<{ error?: string; warning?: string }>) => {
    if (saving) return
    setSaving(true)
    const r = await action()
    setSaving(false)
    if (r.error) { notify(r.error); return }
    setMessage(r.warning || '')
    setDialog(null)
    refresh()
  }

  const saveSystem = (e: FormEvent) => {
    e.preventDefault()
    if (dialog?.kind !== 'system') return
    if (!formBuilding) { notify('Seleziona l’edificio.'); return }
    const editing = dialog.row
    void submit(async () => {
      const r = await saveMaintenanceSystem(e, { enteId, edificioId: formBuilding, userId, editing, types, attributes })
      if (r.id && !editing) { resetFilters(); setSelectedId(r.id); setTab('presidi') }
      return r
    })
  }

  const saveEvent = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (dialog?.kind !== 'event') return
    const system = systemOf.get(String(new FormData(e.currentTarget).get('impianto') || ''))
    if (!system) { notify('Seleziona il presidio.'); return }
    void submit(() => saveMaintenanceEvent(e, { enteId, edificioId: system.edificio_id, userId, editing: dialog.row }))
  }

  const saveDocument = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const system = systemOf.get(String(f.get('impianto') || ''))
    const file = f.get('file') as File | null
    if (!system || !file?.size) { notify('Seleziona il presidio e un file.'); return }
    void submit(async () => {
      // Il prefisso <edificio>/antincendio/ è quello su cui il database applica i privilegi antincendio.
      const path = `${system.edificio_id}/antincendio/${system.id}/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`
      const up = await supabase.storage.from('documenti').upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false })
      if (up.error) return { error: 'Caricamento del file non riuscito: ' + up.error.message }
      const ins = await supabase.from('manutenzione_documenti').insert({
        ente_id: enteId, edificio_id: system.edificio_id, impianto_id: system.id, nome: String(f.get('nome') || '').trim() || file.name,
        tipo: String(f.get('tipo') || '') || null, data_documento: String(f.get('data_documento') || '') || null, note: String(f.get('note') || '').trim() || null,
        url: path, mime_type: file.type || null, size_bytes: file.size, created_by: userId,
      })
      if (ins.error) { await supabase.storage.from('documenti').remove([path]); return { error: 'Registrazione del documento non riuscita: ' + ins.error.message } }
      return {}
    })
  }

  const remove = async (table: 'impianti_manutentivi' | 'manutenzioni' | 'manutenzione_documenti', id: string, question: string) => {
    if (!await confirmDelete(question)) return false
    // select() restituisce le righe eliminate: se è vuoto, il database non ha consentito l'operazione.
    const { data, error } = await supabase.from(table).delete().eq('id', id).select('id')
    if (error || !data?.length) { setMessage('Eliminazione non riuscita: ' + (error?.message || 'privilegi insufficienti.')); return false }
    setMessage('')
    refresh()
    return true
  }
  const removeDocument = async (d: FireDocument) => {
    if (await remove('manutenzione_documenti', d.id, `Eliminare il documento "${d.nome}"?`)) await supabase.storage.from('documenti').remove([d.url])
  }
  const openDocument = async (d: FireDocument) => {
    const { data, error } = await supabase.storage.from('documenti').createSignedUrl(d.url, 300)
    if (error) { notify('Documento non disponibile: ' + error.message); return }
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer')
  }

  const systemOption = (s: MaintenanceSystem) => `${s.denominazione} — ${buildingName(s.edificio_id)}`
  const formTypes = types
  const typeCodes = [...new Set([...types.map((t) => String(t.codice).toLowerCase()), ...systems.map((s) => s.tipo.toLowerCase())])]
  const usedBuildings = buildings.filter((b) => systems.some((s) => s.edificio_id === b.id))
  const currentAttributes = current ? attributes.filter((a) => a.tipologia_id === types.find((t) => t.codice.toLowerCase() === current.tipo.toLowerCase())?.id) : []
  const valueOf = (id: string) => { const v = values.find((x) => x.attributo_id === id)?.valore; return v === null || v === undefined || v === '' ? null : v }
  const serialAttribute = currentAttributes.find((a) => a.codice === SERIALS_CODE)
  const currentSerials = serialAttribute ? parseSerials(valueOf(serialAttribute.id)) : []
  const currentEvents = events.filter((e) => e.impianto_id === current?.id)
  const currentDocs = docs.filter((d) => d.impianto_id === current?.id)

  const eventActions = (e: MaintenanceEvent) => (eventPerm.can_update || eventPerm.can_delete) && <div className="table-actions">
    {eventPerm.can_update && <button type="button" className="icon-btn" title="Modifica controllo" aria-label="Modifica controllo" onClick={() => setDialog({ kind: 'event', row: e })}><Pencil size={15} /></button>}
    {eventPerm.can_delete && <button type="button" className="icon-btn" title="Elimina controllo" aria-label="Elimina controllo" onClick={() => void remove('manutenzioni', e.id, 'Eliminare il controllo selezionato?')}><Trash2 size={15} /></button>}
  </div>
  const docActions = (d: FireDocument) => <div className="table-actions">
    <button type="button" className="icon-btn" title="Apri documento" aria-label="Apri documento" onClick={() => void openDocument(d)}><Eye size={15} /></button>
    {eventPerm.can_documents && <button type="button" className="icon-btn" title="Elimina documento" aria-label="Elimina documento" onClick={() => void removeDocument(d)}><Trash2 size={15} /></button>}
  </div>

  if (loading) return <PageHead title="Impianti antincendio" subtitle=""><Loader /></PageHead>

  return <PageHead title="Impianti antincendio" subtitle="Estintori, naspi, idranti e altri presìdi: caratteristiche, controlli, scadenze e documenti.">
    {message && <div className="notice warning" role="status">{message}</div>}
    <div className="stats-grid">
      <Stat icon={<FireExtinguisher />} label="Presìdi censiti" value={scoped.length} meta={`attivi: ${scoped.filter((s) => s.stato === 'attivo').length}`} />
      <Stat icon={<CircleAlert />} label="Scaduti" value={scoped.filter(isLate).length} meta="manutenzione o controllo" />
      <Stat icon={<CalendarClock />} label="In scadenza" value={scoped.filter(isSoon).length} meta={`entro ${SOON} giorni`} />
      <Stat icon={<ShieldAlert />} label="Da verificare" value={scoped.filter(toCheck).length} meta="fuori servizio o non conformi" />
    </div>
    <section className="card fire-filters" aria-label="Filtri">
      <label>Edificio<select value={building} onChange={(e) => setBuilding(e.target.value)}><option value="all">Tutti gli edifici</option>{usedBuildings.map((b) => <option key={b.id} value={b.id}>{b.denominazione}</option>)}</select></label>
      <label>Tipologia<select value={type} onChange={(e) => setType(e.target.value)}><option value="all">Tutte le tipologie</option>{typeCodes.map((c) => <option key={c} value={c}>{typeName(c)}</option>)}</select></label>
      {tab === 'presidi' && <label>Situazione<select value={status} onChange={(e) => setStatus(e.target.value)}><option value="all">Tutte</option><option value="scaduti">Scaduti</option><option value="in_scadenza">In scadenza entro {SOON} giorni</option><option value="non_conformi">Conformità non indicata</option><option value="attivo">Attivi</option><option value="fuori_servizio">Fuori servizio</option><option value="in_dismissione">In dismissione</option></select></label>}
      <div className="search"><Search size={16} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cerca…" aria-label="Cerca" /></div>
      {filtered && <button type="button" className="link-btn" onClick={resetFilters}>Azzera filtri</button>}
    </section>
    <div className="fire-bar">
      <div className="tabs">
        <button type="button" className={tab === 'presidi' ? 'active' : ''} aria-pressed={tab === 'presidi'} onClick={() => setTab('presidi')}>Presìdi ({visibleSystems.length})</button>
        {eventPerm.can_view && <button type="button" className={tab === 'controlli' ? 'active' : ''} aria-pressed={tab === 'controlli'} onClick={() => setTab('controlli')}>Controlli e manutenzioni ({visibleEvents.length})</button>}
        {eventPerm.can_view && <button type="button" className={tab === 'documenti' ? 'active' : ''} aria-pressed={tab === 'documenti'} onClick={() => setTab('documenti')}>Documenti ({visibleDocs.length})</button>}
      </div>
      {tab === 'presidi' && systemPerm.can_create && <button type="button" className="btn primary" onClick={() => openSystemForm(null)}><Plus size={16} /> Nuovo presidio</button>}
      {tab === 'controlli' && eventPerm.can_create && systems.length > 0 && <button type="button" className="btn primary" onClick={() => setDialog({ kind: 'event', row: null })}><Plus size={16} /> Registra controllo</button>}
      {tab === 'documenti' && eventPerm.can_documents && systems.length > 0 && <button type="button" className="btn primary" onClick={() => setDialog({ kind: 'document' })}><Upload size={16} /> Carica documento</button>}
    </div>

    {tab === 'presidi' && (!systems.length ? <section className="card"><Empty title="Nessun presidio censito" text={systemPerm.can_create ? 'Utilizza Nuovo presidio per inserire la prima scheda.' : 'Non risultano presìdi antincendio.'} /></section> : <div className="system-browser">
      <section className="card system-browser-list" aria-label="Elenco presìdi">
        {visibleSystems.length ? <div className="system-browser-items">{visibleSystems.map((s) => <button type="button" key={s.id} className={current?.id === s.id ? 'selected' : ''} aria-pressed={current?.id === s.id} onClick={() => selectSystem(s.id)}>
          <span><b>{s.denominazione}</b><small>{typeName(s.tipo)} · {buildingName(s.edificio_id)}</small></span>
          <span className="system-browser-flags">{s.stato !== 'attivo' && <span className={'badge ' + stateClass(s.stato)}>{statusLabel(s.stato)}</span>}<DueBadge system={s} /></span>
        </button>)}</div> : <Empty title="Nessun presidio trovato" text="Nessun presidio corrisponde ai filtri." />}
      </section>
      <section className="card system-detail" ref={detailRef} aria-label="Scheda presidio">{current ? <>
        <div className="maintenance-system-head"><div><span className="eyebrow">{typeName(current.tipo)}</span><h2>{current.denominazione}</h2><p>{[buildingName(current.edificio_id), current.ubicazione, current.codice].filter(Boolean).join(' · ')}</p></div><div className="system-browser-flags"><DueBadge system={current} /><span className={'badge ' + stateClass(current.stato)}>{statusLabel(current.stato)}</span></div></div>
        <div className="system-detail-actions">
          {eventPerm.can_create && <button type="button" className="btn primary" onClick={() => setDialog({ kind: 'event', row: null, systemId: current.id })}><Wrench size={15} /> Registra controllo</button>}
          {systemPerm.can_update && <button type="button" className="btn secondary" onClick={() => openSystemForm(current)}><Pencil size={15} /> Modifica</button>}
          {eventPerm.can_documents && <button type="button" className="btn secondary" onClick={() => setDialog({ kind: 'document', systemId: current.id })}><Upload size={15} /> Carica documento</button>}
          {systemPerm.can_delete && <button type="button" className="btn secondary" onClick={() => void remove('impianti_manutentivi', current.id, `Eliminare la scheda "${current.denominazione}"?`)}><Trash2 size={15} /> Elimina</button>}
          {canOpenMaintenance && <button type="button" className="btn secondary" onClick={() => { location.hash = '/manutenzioni/' + current.edificio_id }}><ExternalLink size={15} /> Apri in Manutenzioni</button>}
        </div>
        <h3>Caratteristiche</h3>
        <div className="system-detail-grid">
          {currentAttributes.filter((a) => a !== serialAttribute).map((a) => { const v = valueOf(a.id); return <Info key={a.id} label={a.denominazione} value={v === null ? null : attributeText(v, a.unita)} /> })}
          <Info label="Marca / modello" value={current.marca_modello} /><Info label={serialAttribute ? 'Matricola principale' : 'Matricola'} value={current.matricola} /><Info label="Data installazione" value={date(current.data_installazione)} /><Info label="Conformità" value={current.conformita ? 'Conforme' : 'Non indicata'} />
        </div>
        {serialAttribute && <>
          <h3>{serialAttribute.denominazione}{currentSerials.length > 0 && ` (${currentSerials.length})`}</h3>
          {currentSerials.length ? <ul className="serials-list">{currentSerials.map((r, i) => <li key={i}><b>{r.matricola || 'Senza matricola'}</b><small>{r.posizione || 'Posizione non indicata'}</small></li>)}</ul> : <p className="muted">Nessuna matricola inserita.{systemPerm.can_update && ' Usa Modifica per aggiungerle.'}</p>}
        </>}
        <h3>Scadenze e controlli</h3>
        <div className="system-detail-grid">
          <Info label="Prossima manutenzione" value={date(current.data_prossima_manutenzione)} /><Info label="Ultima manutenzione" value={date(current.data_ultima_manutenzione)} />
          <Info label="Prossimo controllo periodico" value={date(current.data_prossimo_controllo_periodico)} /><Info label="Ultimo controllo periodico" value={date(current.data_ultimo_controllo_periodico)} />
          <Info label="Data collaudo" value={date(current.data_collaudo)} /><Info label="Periodicità" value={current.periodicita_mesi ? current.periodicita_mesi + (current.periodicita_mesi === 1 ? ' mese' : ' mesi') : null} />
          <Info label="Ditta manutentrice" value={current.ditta_manutentrice} /><Info label="Referente" value={current.referente} />
        </div>
        {eventPerm.can_view && <>
          <h3>Controlli e manutenzioni del presidio</h3>
          {currentEvents.length ? <ul className="system-detail-events">{currentEvents.map((e) => <li key={e.id}><div><b>{date(e.data_esecuzione || e.data_programmata || e.data_richiesta)}</b> · {statusLabel(e.tipo)}<small>{e.descrizione}</small></div><span className={'badge ' + eventClass(e.stato)}>{statusLabel(e.stato)}</span></li>)}</ul> : <p className="muted">Nessun controllo registrato.</p>}
          <h3>Documenti del presidio</h3>
          {currentDocs.length ? <ul className="system-detail-events">{currentDocs.map((d) => <li key={d.id}><div><b>{d.nome}</b><small>{[d.tipo, d.data_documento && date(d.data_documento)].filter(Boolean).join(' · ')}</small></div>{docActions(d)}</li>)}</ul> : <p className="muted">Nessun documento caricato.</p>}
        </>}
        {current.note && <><h3>Note</h3><p className="fire-note">{current.note}</p></>}
      </> : <Empty title="Nessun presidio selezionato" text="Modifica i filtri per vedere una scheda." />}</section>
    </div>)}

    {tab === 'controlli' && <section className="card table-card">{visibleEvents.length ? <table><thead><tr><th>Data</th><th>Presidio</th><th>Edificio</th><th>Tipo</th><th>Stato</th><th>Descrizione</th><th>Operatore</th><th>Consuntivo</th><th>Azioni</th></tr></thead><tbody>{visibleEvents.map((e) => <tr key={e.id}>
      <td>{date(e.data_esecuzione || e.data_programmata || e.data_richiesta)}</td><td>{systemOf.get(e.impianto_id || '')?.denominazione}</td><td>{buildingName(e.edificio_id)}</td><td>{statusLabel(e.tipo)}</td><td><span className={'badge ' + eventClass(e.stato)}>{statusLabel(e.stato)}</span></td><td><b>{e.descrizione}</b>{e.esito && <span className="table-sub">{e.esito}</span>}</td><td>{e.operatore || '—'}</td><td>{money(e.costo_consuntivo)}</td><td>{eventActions(e)}</td>
    </tr>)}</tbody></table> : <Empty title="Nessun controllo" text="Non risultano controlli o manutenzioni per i filtri scelti." />}</section>}

    {tab === 'documenti' && <section className="card table-card">{visibleDocs.length ? <table><thead><tr><th>Documento</th><th>Tipo</th><th>Presidio</th><th>Edificio</th><th>Data</th><th>Azioni</th></tr></thead><tbody>{visibleDocs.map((d) => { const s = systemOf.get(d.impianto_id || ''); return <tr key={d.id}>
      <td><b>{d.nome}</b>{d.note && <span className="table-sub">{d.note}</span>}</td><td>{d.tipo || '—'}</td><td>{s?.denominazione}</td><td>{s ? buildingName(s.edificio_id) : '—'}</td><td>{date(d.data_documento)}</td><td>{docActions(d)}</td>
    </tr> })}</tbody></table> : <Empty title="Nessun documento" text="Non risultano documenti per i filtri scelti." />}</section>}

    {dialog?.kind === 'system' && <Modal title={dialog.row ? 'Modifica presidio' : 'Nuovo presidio'} close={() => setDialog(null)}>
      <div className="form-grid fire-form-building"><label className="span-2">Edificio{dialog.row ? <input value={buildingName(formBuilding)} readOnly /> : <select value={formBuilding} onChange={(e) => setFormBuilding(e.target.value)}><option value="">Seleziona…</option>{buildings.map((b) => <option key={b.id} value={b.id}>{b.codice_edificio} — {b.denominazione}</option>)}</select>}</label></div>
      <MaintenanceSystemForm row={dialog.row} labels={formTypes} attributes={attributes} onCancel={() => setDialog(null)} onSubmit={saveSystem} />
    </Modal>}
    {dialog?.kind === 'event' && <Modal title={dialog.row ? 'Modifica controllo' : 'Registra controllo o manutenzione'} close={() => setDialog(null)}>
      <MaintenanceEventForm row={dialog.row} defaultSystemId={dialog.systemId} systems={systems} systemRequired systemLabel={systemOption} onCancel={() => setDialog(null)} onSubmit={saveEvent} />
    </Modal>}
    {dialog?.kind === 'document' && <Modal title="Carica documento" close={() => { if (!saving) setDialog(null) }}><form className="form-grid" onSubmit={saveDocument}>
      <label className="span-2">Presidio<select name="impianto" defaultValue={dialog.systemId || ''} required><option value="">Seleziona…</option>{systems.map((s) => <option key={s.id} value={s.id}>{systemOption(s)}</option>)}</select></label>
      <label>Tipo<select name="tipo">{DOC_TYPES.map((x) => <option key={x}>{x}</option>)}</select></label>
      <label>Data documento<input name="data_documento" type="date" /></label>
      <label className="span-2">Titolo<input name="nome" placeholder="Se vuoto, si usa il nome del file" /></label>
      <label className="span-2">File<input name="file" type="file" required /></label>
      <label className="span-2">Note<textarea name="note" /></label>
      <div className="form-actions span-2"><button type="button" className="btn secondary" disabled={saving} onClick={() => setDialog(null)}>Annulla</button><button className="btn primary" disabled={saving}>{saving ? 'Caricamento…' : 'Carica documento'}</button></div>
    </form></Modal>}
  </PageHead>
}
