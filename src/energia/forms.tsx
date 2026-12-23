// Modulo generico, tabella e azioni condivisi dalle schede della sezione energia.
import { useState, type FormEvent, type ReactNode } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { notify } from '../Notifications'
import { confirmDelete } from '../ConfirmDelete'
import { monthNames, type Option } from '../lib/energia'
import Modal from '../Modal'

export type Permissions = { can_view: boolean; can_create: boolean; can_update: boolean; can_delete: boolean; can_documents: boolean }
export type Field = {
  name: string
  label: string
  type?: 'text' | 'number' | 'date' | 'month' | 'select' | 'textarea' | 'checkbox'
  options?: Option[]
  required?: boolean
  wide?: boolean
  hint?: string
  /** Valore iniziale di un nuovo inserimento. */
  initial?: any
}

/** Etichetta di un edificio nelle liste a discesa. */
export const buildingOptions = (list: { id: string; codice_edificio: string; denominazione: string }[]): Option[] => list.map((b) => ({ value: b.id, label: `${b.codice_edificio} — ${b.denominazione}` }))

function read(form: FormData, fields: Field[]) {
  const out: Record<string, any> = {}
  for (const f of fields) {
    if (f.type === 'checkbox') { out[f.name] = form.get(f.name) === 'on'; continue }
    if (f.type === 'month') { out[f.name] = `${form.get(f.name + '_anno')}-${String(form.get(f.name + '_mese')).padStart(2, '0')}-01`; continue }
    const raw = String(form.get(f.name) ?? '').trim()
    out[f.name] = raw === '' ? null : f.type === 'number' ? Number(raw) : raw
  }
  return out
}

/** Finestra con il modulo: `save` restituisce il messaggio di errore, oppure niente se è andata bene. */
export function RecordDialog({ title, fields, row, extra, save, close }: { title: string; fields: Field[]; row: any | null; extra?: ReactNode; save: (values: Record<string, any>, form: FormData) => Promise<string | void>; close: () => void }) {
  const [saving, setSaving] = useState(false)
  const now = new Date()
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (saving) return
    const form = new FormData(e.currentTarget)
    setSaving(true)
    const error = await save(read(form, fields), form)
    setSaving(false)
    if (error) notify(error, 'error')
    else close()
  }
  const control = (f: Field) => {
    const value = row ? row[f.name] : f.initial
    const shared = { name: f.name, required: f.required, defaultValue: value ?? '' }
    if (f.type === 'select') return <select {...shared}>{(!f.required || !value) && <option value="">{f.required ? 'Seleziona…' : 'Non indicato'}</option>}{(f.options || []).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
    if (f.type === 'textarea') return <textarea {...shared} />
    if (f.type === 'number') return <input {...shared} type="number" min="0" step="any" />
    if (f.type === 'month') {
      const period = String(value || '')
      return <span className="energy-month">
        <select name={f.name + '_mese'} aria-label="Mese" defaultValue={period ? Number(period.slice(5, 7)) : now.getMonth() + 1}>{monthNames.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select>
        <input name={f.name + '_anno'} aria-label="Anno" type="number" min="2000" max="2100" step="1" required defaultValue={period ? period.slice(0, 4) : now.getFullYear()} />
      </span>
    }
    return <input {...shared} type={f.type || 'text'} />
  }
  return <Modal title={title} close={() => { if (!saving) close() }}>
    <form className="form-grid" onSubmit={(e) => void submit(e)}>
      {fields.map((f) => f.type === 'checkbox'
        ? <label key={f.name} className={'permission-check' + (f.wide ? ' span-2' : '')}><input name={f.name} type="checkbox" defaultChecked={!!(row ? row[f.name] : f.initial)} /><span>{f.label}</span></label>
        : <label key={f.name} className={f.wide ? 'span-2' : undefined}>{f.label}{control(f)}{f.hint && <small className="energy-hint">{f.hint}</small>}</label>)}
      {extra}
      <div className="form-actions span-2"><button type="button" className="btn secondary" disabled={saving} onClick={close}>Annulla</button><button className="btn primary" disabled={saving}>{saving ? 'Salvataggio…' : 'Salva'}</button></div>
    </form>
  </Modal>
}

/** Inserisce o aggiorna una riga; segnala anche gli aggiornamenti che il database non ha consentito. */
export async function saveRow(table: string, id: string | null | undefined, values: Record<string, any>, context: { enteId: string; userId?: string }): Promise<string | void> {
  const result = id
    ? await supabase.from(table).update(values).eq('id', id).select('id')
    : await supabase.from(table).insert({ ...values, ente_id: context.enteId, ...(context.userId ? { created_by: context.userId } : {}) }).select('id')
  if (result.error) return 'Salvataggio non riuscito: ' + (result.error.code === '23505' ? 'esiste già un dato per la stessa voce e lo stesso periodo.' : result.error.message)
  if (!result.data?.length) return 'Salvataggio non riuscito: privilegi insufficienti.'
  notify('Dati salvati.', 'success')
}

export async function deleteRow(table: string, id: string, question: string): Promise<boolean> {
  if (!await confirmDelete(question)) return false
  const { data, error } = await supabase.from(table).delete().eq('id', id).select('id')
  if (error || !data?.length) { notify('Eliminazione non riuscita: ' + (error?.message || 'privilegi insufficienti.'), 'error'); return false }
  notify('Voce eliminata.', 'success')
  return true
}

export function RowActions({ perm, name, onEdit, onDelete, children }: { perm: Permissions; name: string; onEdit: () => void; onDelete: () => void; children?: ReactNode }) {
  return <div className="table-actions">
    {children}
    {perm.can_update && <button type="button" className="icon-btn" title="Modifica" aria-label={`Modifica ${name}`} onClick={onEdit}><Pencil size={15} /></button>}
    {perm.can_delete && <button type="button" className="icon-btn" title="Elimina" aria-label={`Elimina ${name}`} onClick={onDelete}><Trash2 size={15} /></button>}
  </div>
}
