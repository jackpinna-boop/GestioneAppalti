import { useEffect, useMemo, useState } from 'react'
import { Download, Leaf } from 'lucide-react'
import { Loader } from '../ui'
import { CARRIERS, deadlines, isDue, labelOf, latestCertificates, metrics, number, yearsWithData, type EnergyData } from '../lib/energia'
import { loadEnergy } from '../lib/energiaData'
import { BuildingComparison, MissingFactors, MonthlyChart, exportComparison } from './charts'
import { DeadlineItems } from './SystemsTab'
import './energia.css'

/**
 * Riepilogo energetico per le altre pagine:
 * 'home' nella Dashboard, 'edificio' nel fascicolo, 'report' con il confronto tra edifici.
 */
export default function EnergySummary({ enteId, mode, buildingId, onOpen, refresh }: { enteId: string; mode: 'home' | 'edificio' | 'report'; buildingId?: string; onOpen?: () => void; refresh?: number }) {
  const [data, setData] = useState<EnergyData | null>(null)
  const [message, setMessage] = useState('')
  const [chosenYear, setYear] = useState<number | null>(null)
  useEffect(() => {
    let cancelled = false
    void loadEnergy(enteId).then((r) => { if (!cancelled) { setData(r.data); setMessage(r.error) } })
    return () => { cancelled = true }
  }, [enteId, refresh])
  const scope = buildingId || 'all'
  const due = useMemo(() => (data ? deadlines(data).filter((d) => scope === 'all' || d.edificio_id === scope) : []), [data, scope])
  if (!data) return <section className="card"><Loader /></section>

  const years = yearsWithData(data)
  const year = chosenYear ?? years[0] ?? new Date().getFullYear()
  const totals = metrics(data, year, scope)
  const soon = due.filter((d) => isDue(d, 30))
  const certificate = buildingId ? latestCertificates(data.performance).get(buildingId) : undefined
  const systems = data.systems.filter((s) => scope === 'all' || s.edificio_id === scope)
  const yearSelect = years.length > 1 && <label className="energy-year">Anno<select value={year} onChange={(e) => setYear(Number(e.target.value))}>{years.map((y) => <option key={y} value={y}>{y}</option>)}</select></label>
  const warning = <>{message && <div className="notice warning" role="status">{message}</div>}<MissingFactors data={totals} label={(v) => labelOf(CARRIERS, v)} /></>

  if (mode === 'report') return <>{warning}<section className="card table-card energy-section">
    <div className="card-head"><div><h2>Consumi energetici degli edifici nel {year}</h2><p>Dal consumo per metro quadrato più alto. Con mesi mancanti il confronto è parziale.</p></div><div className="page-actions">{yearSelect}{totals.kwh > 0 && <button type="button" className="btn secondary" onClick={() => void exportComparison(totals, year)}><Download size={15} /> Esporta in Excel</button>}</div></div>
    <BuildingComparison data={totals} />
  </section></>

  return <>{warning}
    <section className="card energy-section">
      <div className="card-head"><div><h2>Riepilogo energetico</h2><p>Consumi del {year} e scadenze entro 30 giorni.</p></div>{yearSelect || <Leaf size={20} />}</div>
      <div className="request-kpis">
        <div><span>Consumo per m²</span><strong>{totals.perSquareMeter === null ? '—' : `${number(totals.perSquareMeter, 1)} kWh`}</strong></div>
        <div><span>Quota rinnovabile</span><strong>{totals.renewableShare === null ? '—' : `${number(totals.renewableShare * 100, 1)}%`}</strong></div>
        {mode === 'edificio' ? <div><span>Classe energetica</span><strong>{certificate?.classe || '—'}</strong></div> : <div><span>CO₂ evitata</span><strong>{number(totals.co2Avoided / 1000, 1)} t</strong></div>}
        <div><span>Impianti energetici</span><strong>{systems.length}</strong></div>
        <div><span>Scadenze</span><strong>{soon.length}</strong></div>
        <div><span>CO₂ emessa</span><strong>{number(totals.co2 / 1000, 1)} t</strong></div>
      </div>
      {soon.length > 0 && <DeadlineItems rows={soon.slice(0, 5)} buildingName={(id) => data.buildings.find((b) => b.id === id)?.denominazione || '—'} />}
      {onOpen && <div className="chart-footer"><span>{soon.length > 5 ? (soon.length === 6 ? 'Un’altra scadenza nella sezione' : `Altre ${soon.length - 5} scadenze nella sezione`) : ''}</span><button type="button" className="btn secondary" onClick={onOpen}><Leaf size={15} /> Apri efficientamento energetico</button></div>}
    </section>
    {mode === 'edificio' && <section className="card energy-section"><div className="card-head"><div><h2>Consumo mensile nel {year}</h2><p>kWh: energia acquistata più quella rinnovabile usata sul posto.</p></div></div><MonthlyChart values={totals.monthly} year={year} /></section>}
  </>
}
