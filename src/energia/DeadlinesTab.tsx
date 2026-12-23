import { useState } from 'react'
import { daysUntil } from '../lib/antincendio'
import { date } from '../lib/format'
import { Empty } from '../ui'
import type { Deadline } from '../lib/energia'
import { DueBadge } from './SystemsTab'

const KINDS = { manutenzione: 'Manutenzione', legge: 'Obbligo normativo', contratto: 'Contratto', incentivo: 'Incentivo' }

/** Tutte le scadenze energetiche e, a parte, i dati che mancano per calcolarle. */
export default function DeadlinesTab({ rows, buildingName, openSystem }: { rows: Deadline[]; buildingName: (id: string) => string; openSystem: (id: string) => void }) {
  const [kind, setKind] = useState('all')
  const [period, setPeriod] = useState('all')
  const shown = rows.filter((r) => kind === 'all' || r.kind === kind)
  const dated = shown.filter((r) => {
    const days = daysUntil(r.due)
    return days !== null && (period === 'all' || (period === 'late' ? days < 0 : days >= 0 && days <= Number(period)))
  })
  const missing = shown.filter((r) => !r.due)
  const subject = (r: Deadline) => r.impianto_id ? <button type="button" className="link-btn" onClick={() => openSystem(r.impianto_id!)}>{r.subject}</button> : r.subject
  return <>
    <section className="card fire-filters" aria-label="Filtri scadenze">
      <label>Tipo<select value={kind} onChange={(e) => setKind(e.target.value)}><option value="all">Tutti</option>{Object.entries(KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label>Periodo<select value={period} onChange={(e) => setPeriod(e.target.value)}><option value="all">Tutte le date</option><option value="late">Scadute</option><option value="30">Entro 30 giorni</option><option value="90">Entro 90 giorni</option><option value="365">Entro un anno</option></select></label>
    </section>
    <section className="card table-card energy-section">{dated.length ? <table><thead><tr><th>Data</th><th>Scadenza</th><th>Riferimento</th><th>Edificio</th><th>Tipo</th></tr></thead><tbody>
      {dated.map((r) => <tr key={r.id}><td>{date(r.due)} <DueBadge due={r.due} /></td><td><b>{r.title}</b><span className="table-sub">{r.rule}</span></td><td>{subject(r)}</td><td>{buildingName(r.edificio_id)}</td><td>{KINDS[r.kind]}</td></tr>)}
    </tbody></table> : <Empty title="Nessuna scadenza" text="Non risultano scadenze per i filtri scelti." />}</section>
    {missing.length > 0 && <section className="card table-card energy-section">
      <div className="card-head"><div><h2>Dati da completare</h2><p>Senza questi dati la scadenza di legge non si può calcolare.</p></div></div>
      <table><thead><tr><th>Impianto</th><th>Edificio</th><th>Scadenza</th><th>Dato mancante</th></tr></thead><tbody>
        {missing.map((r) => <tr key={r.id}><td>{subject(r)}</td><td>{buildingName(r.edificio_id)}</td><td>{r.title}</td><td>{r.missing}</td></tr>)}
      </tbody></table>
    </section>}
    <p className="muted">Le scadenze di legge sono calcolate dai dati delle schede con le regole nazionali. Regione, gestore di rete e contratti possono prevederne altre: il tecnico incaricato deve confermarle.</p>
  </>
}
