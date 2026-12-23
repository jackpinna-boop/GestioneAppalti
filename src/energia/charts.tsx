import { useState } from 'react'
import { Empty } from '../ui'
import { monthNames, number, type BuildingMetrics, type Metrics } from '../lib/energia'
import './energia.css'

/** Estremo superiore "tondo" dell'asse, divisibile in quattro. */
function niceMax(value: number) {
  const step = value / 4
  const power = 10 ** Math.floor(Math.log10(step))
  const base = [1, 2, 2.5, 5, 10].find((x) => x * power >= step) || 10
  return base * power * 4
}

/** Consumo di energia mese per mese, con tabella equivalente. */
export function MonthlyChart({ values, year }: { values: number[]; year: number }) {
  const [active, setActive] = useState<number | null>(null)
  const max = Math.max(...values)
  if (!max) return <Empty title="Nessun consumo nel periodo" text="Registra i consumi o importali da Excel." />
  const top = niceMax(max)
  return <figure className="energy-chart">
    <div className="energy-plot">
      {[4, 3, 2, 1, 0].map((i) => <span key={i} className="energy-grid" style={{ bottom: `${i * 25}%` }}><i>{number((top / 4) * i)}</i></span>)}
      <div className="energy-bars">{values.map((v, i) => <button type="button" key={i} aria-label={`${monthNames[i]} ${year}: ${number(v)} kWh`} onMouseEnter={() => setActive(i)} onMouseLeave={() => setActive(null)} onFocus={() => setActive(i)} onBlur={() => setActive(null)}>
        <span style={{ height: `${(v / top) * 100}%` }} />
        {active === i && <em role="tooltip" style={{ bottom: `calc(${(v / top) * 100}% + 8px)` }}><b>{number(v)} kWh</b>{monthNames[i]} {year}</em>}
      </button>)}</div>
    </div>
    <div className="energy-months" aria-hidden="true">{monthNames.map((m) => <span key={m}>{m.slice(0, 3)}</span>)}</div>
    <details><summary>Vedi i valori in tabella</summary><table><thead><tr><th>Mese</th><th>Consumo (kWh)</th></tr></thead><tbody>{values.map((v, i) => <tr key={i}><td>{monthNames[i]}</td><td>{v ? number(v) : '—'}</td></tr>)}</tbody></table></details>
  </figure>
}

const hasData = (r: BuildingMetrics) => r.kwh > 0 || r.cost > 0 || r.water > 0 || r.produced > 0

/** Confronto tra edifici, dal consumo per metro quadrato più alto. */
export function BuildingComparison({ data }: { data: Metrics }) {
  const rows = data.rows.filter(hasData).sort((a, b) => (b.perSquareMeter ?? -1) - (a.perSquareMeter ?? -1))
  const max = Math.max(...rows.map((r) => r.perSquareMeter || 0))
  if (!rows.length) return <Empty title="Nessun edificio con consumi" text="Il confronto compare quando sono registrati i consumi dell’anno scelto." />
  return <table className="energy-comparison"><thead><tr><th>Edificio</th><th>Consumo per m²</th><th>Consumo totale</th><th>Quota rinnovabile</th><th>CO₂</th><th>Acqua</th><th>Spesa</th><th>Mesi con dati</th></tr></thead><tbody>
    {rows.map((r) => <tr key={r.building.id}>
      <td><b>{r.building.denominazione}</b><span className="table-sub">{r.building.superficie ? `${number(r.building.superficie)} m²` : 'Superficie non indicata'}</span></td>
      <td>{r.perSquareMeter === null ? '—' : <span className="energy-meter"><i style={{ width: `${(r.perSquareMeter / max) * 100}%` }} /><span>{number(r.perSquareMeter, 1)} kWh</span></span>}</td>
      <td>{number(r.kwh)} kWh</td>
      <td>{r.kwh ? `${number((r.selfConsumed / r.kwh) * 100, 1)}%` : '—'}</td>
      <td>{number(r.co2 / 1000, 1)} t</td>
      <td>{r.water ? `${number(r.water)} m³` : '—'}</td>
      <td>{r.cost ? `${number(r.cost)} €` : '—'}</td>
      <td>{r.expectedMonths ? <span className={r.months < r.expectedMonths ? 'energy-partial' : undefined}>{r.months} di {r.expectedMonths}</span> : '—'}</td>
    </tr>)}
  </tbody></table>
}

export async function exportComparison(data: Metrics, year: number) {
  const XLSX = await import('xlsx')
  const round = (n: number, d = 0) => Math.round(n * 10 ** d) / 10 ** d
  const sheet = XLSX.utils.json_to_sheet(data.rows.filter(hasData).map((r) => ({
    'Codice edificio': r.building.codice_edificio, Edificio: r.building.denominazione, 'Superficie (m²)': r.building.superficie ?? '', Anno: year,
    'Consumo (kWh)': round(r.kwh), 'Consumo per m² (kWh)': r.perSquareMeter === null ? '' : round(r.perSquareMeter, 1), 'Rinnovabile usata sul posto (kWh)': round(r.selfConsumed),
    'Rinnovabile prodotta (kWh)': round(r.produced), 'CO₂ emessa (kg)': round(r.co2), 'CO₂ evitata (kg)': round(r.co2Avoided), 'Acqua (m³)': round(r.water), 'Spesa (€)': round(r.cost, 2),
    'Mesi con dati': r.months, 'Mesi attesi': r.expectedMonths,
  })))
  const book = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(book, sheet, 'Consumi per edificio')
  XLSX.writeFile(book, `consumi_edifici_${year}.xlsx`)
}

/** Avvisi su dati esclusi dagli indicatori. */
export function MissingFactors({ data, label }: { data: Metrics; label: (vettore: string) => string }) {
  if (!data.missingEnergy.length && !data.missingCo2.length) return null
  return <p className="energy-warning" role="note">
    {data.missingEnergy.length > 0 && <>Consumo escluso dai totali per mancanza del fattore di conversione: {data.missingEnergy.map(label).join(', ')}. </>}
    {data.missingCo2.length > 0 && <>CO₂ non calcolata per: {data.missingCo2.map(label).join(', ')}. </>}
    I fattori si completano in Transizione ecologica.
  </p>
}
