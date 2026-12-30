import { useState } from 'react'
import { Download } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { notify } from '../Notifications'
import Modal from '../Modal'
import { carrier, monthLabel, number, parseNumber, parsePeriod, type EnergyData, type Supply } from '../lib/energia'

type Row = { line: number; code: string; supply?: Supply; period: string | null; quantity: number | null; cost: number | null; estimated: boolean; invoice: string | null; errors: string[]; replaces: boolean }
const HEADERS = ['POD/PDR', 'Periodo', 'Consumo', 'Costo', 'Stimato', 'Fattura']
const clean = (x: any) => String(x ?? '').trim()

async function readSheet(file: File): Promise<any[][]> {
  const XLSX = await import('xlsx')
  const buffer = await file.arrayBuffer()
  let book
  if (/\.(csv|txt)$/i.test(file.name)) {
    // raw: date e numeri del CSV restano testo, altrimenti "01/02/2026" verrebbe letto all'americana.
    let text: string
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(buffer) } catch { text = new TextDecoder('windows-1252').decode(buffer) }
    book = XLSX.read(text, { type: 'string', raw: true })
  } else book = XLSX.read(buffer, { type: 'array' })
  return XLSX.utils.sheet_to_json<any[]>(book.Sheets[book.SheetNames[0]], { header: 1, defval: '', raw: true, blankrows: true })
}

function check(matrix: any[][], data: EnergyData): Row[] {
  const norm = (x: any) => clean(x).toLowerCase().replace(/[^a-z]/g, '')
  const head = matrix.findIndex((r) => { const n = r.map(norm); return n.includes('periodo') && n.includes('consumo') })
  if (head < 0) throw new Error('Mancano le colonne Periodo e Consumo. Usa il modello.')
  const columns = matrix[head].map(norm)
  const at = (...names: string[]) => columns.findIndex((c) => names.includes(c))
  const index = { code: at('podpdr', 'pod', 'pdr', 'codice'), period: at('periodo'), quantity: at('consumo'), cost: at('costo'), estimated: at('stimato'), invoice: at('fattura', 'numerofattura') }
  if (index.code < 0) throw new Error('Manca la colonna POD/PDR. Usa il modello.')
  const existing = new Set(data.consumption.map((c) => c.fornitura_id + c.periodo))
  const seen = new Set<string>()
  const rows: Row[] = []
  matrix.slice(head + 1).forEach((r, i) => {
    if (!r.some((x) => clean(x))) return
    const get = (k: keyof typeof index) => (index[k] < 0 ? '' : r[index[k]])
    const code = clean(get('code')).toUpperCase()
    const matches = data.supplies.filter((s) => s.codice === code)
    const errors: string[] = []
    if (!code) errors.push('POD/PDR mancante')
    else if (!matches.length) errors.push('Fornitura non registrata')
    else if (matches.length > 1) errors.push('Codice usato da più forniture')
    const period = parsePeriod(get('period'))
    if (!period) errors.push('Periodo non riconosciuto')
    const quantity = parseNumber(get('quantity'))
    if (quantity === undefined || quantity === null) errors.push('Consumo mancante o non numerico')
    else if (quantity < 0) errors.push('Consumo negativo: registra il valore corretto del mese')
    const cost = parseNumber(get('cost'))
    if (cost === undefined) errors.push('Costo non numerico')
    else if (cost !== null && cost < 0) errors.push('Costo negativo')
    const supply = matches.length === 1 ? matches[0] : undefined
    const key = supply && period ? supply.id + period : ''
    if (key && seen.has(key)) errors.push('Mese ripetuto nel file')
    if (key) seen.add(key)
    rows.push({ line: head + i + 2, code, supply, period, quantity: quantity ?? null, cost: cost ?? null, estimated: ['si', 'sì', 's', 'x', 'true', '1', 'vero'].includes(clean(get('estimated')).toLowerCase()), invoice: clean(get('invoice')) || null, errors, replaces: existing.has(key) })
  })
  if (!rows.length) throw new Error('Il file non contiene righe.')
  return rows
}

async function downloadTemplate() {
  const XLSX = await import('xlsx')
  const book = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([HEADERS, ['IT001E00000000', '01/2026', 1250.5, 312.4, 'No', 'FT-2026-001']]), 'Consumi')
  XLSX.writeFile(book, 'modello_consumi.xlsx')
}

/** Importazione dei consumi mensili da Excel o CSV, con controllo prima del salvataggio. */
export default function ImportConsumption({ data, enteId, userId, close, onDone }: { data: EnergyData; enteId: string; userId?: string; close: () => void; onDone: () => void }) {
  const [rows, setRows] = useState<Row[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const valid = rows.filter((r) => !r.errors.length)
  const wrong = rows.length - valid.length
  const replaced = valid.filter((r) => r.replaces).length

  const open = async (file: File | undefined) => {
    setRows([]); setError('')
    if (!file) return
    setBusy(true)
    try { setRows(check(await readSheet(file), data)) } catch (e) { setError(e instanceof Error ? e.message : 'File non leggibile.') }
    setBusy(false)
  }
  const save = async () => {
    setBusy(true); setError('')
    const payload = valid.map((r) => ({ ente_id: enteId, fornitura_id: r.supply!.id, periodo: r.period, quantita: r.quantity, costo: r.cost, stimato: r.estimated, numero_fattura: r.invoice, created_by: userId }))
    let saved = 0
    for (let i = 0; i < payload.length; i += 500) {
      const { error: failure } = await supabase.from('energia_consumi').upsert(payload.slice(i, i + 500), { onConflict: 'fornitura_id,periodo' })
      if (failure) {
        setError(`Importazione interrotta dopo ${saved} righe: ${failure.message}`)
        setBusy(false)
        if (saved) onDone()
        return
      }
      saved += Math.min(500, payload.length - i)
    }
    notify(`${saved} consumi importati.`, 'success')
    onDone()
    close()
  }

  return <Modal title="Importa consumi" close={() => { if (!busy) close() }}>
    <p className="muted">Una riga per ogni fornitura e mese. Il consumo va nell’unità della fornitura: kWh, Smc, litri o m³. Le forniture devono essere già registrate.</p>
    <div className="page-actions"><button type="button" className="btn secondary" onClick={() => void downloadTemplate()}><Download size={15} /> Scarica il modello</button></div>
    <div className="form-grid"><label className="span-2">File Excel o CSV<input type="file" accept=".xlsx,.xls,.ods,.csv" disabled={busy} onChange={(e) => void open(e.target.files?.[0])} /></label></div>
    {error && <div className="notice error" role="alert">{error}</div>}
    {rows.length > 0 && <>
      <p role="status"><b>{valid.length} righe pronte</b>{replaced > 0 && `, di cui ${replaced} sostituiscono un dato già presente`}{wrong > 0 && `; ${wrong} con errori, che non saranno importate`}.</p>
      <div className="table-card energy-preview" tabIndex={0} role="region" aria-label="Anteprima importazione"><table><thead><tr><th>Riga</th><th>POD/PDR</th><th>Periodo</th><th>Consumo</th><th>Costo</th><th>Esito</th></tr></thead><tbody>
        {[...rows].sort((a, b) => b.errors.length - a.errors.length || a.line - b.line).slice(0, 200).map((r) => <tr key={r.line}><td>{r.line}</td><td>{r.code || '—'}</td><td>{r.period ? monthLabel(r.period) : '—'}</td><td>{number(r.quantity, 2)} {r.supply && carrier(r.supply.vettore)?.unit}</td><td>{r.cost === null ? '—' : `${number(r.cost, 2)} €`}</td><td>{r.errors.length ? <span className="danger-text">{r.errors.join('; ')}</span> : r.replaces ? 'Sostituisce' : 'Nuovo'}</td></tr>)}
      </tbody></table></div>
      {rows.length > 200 && <p className="muted">Sono mostrate le prime 200 righe su {rows.length}, a partire da quelle con errori.</p>}
    </>}
    <div className="form-actions"><button type="button" className="btn secondary" disabled={busy} onClick={close}>Annulla</button><button type="button" className="btn primary" disabled={busy || !valid.length} onClick={() => void save()}>{busy ? 'Attendere…' : valid.length === 1 ? 'Importa 1 riga' : `Importa ${valid.length} righe`}</button></div>
  </Modal>
}
