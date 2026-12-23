import { useState } from 'react'
import { Download, Plus, Upload } from 'lucide-react'
import { date } from '../lib/format'
import { Empty } from '../ui'
import { CARRIERS, carrier, labelOf, monthLabel, number, type Consumption, type EnergyData, type Metrics, type Production, type Supply } from '../lib/energia'
import { BuildingComparison, MissingFactors, MonthlyChart, exportComparison } from './charts'
import ImportConsumption from './ImportConsumption'
import { RecordDialog, RowActions, buildingOptions, deleteRow, saveRow, type Field, type Permissions } from './forms'

type Props = { data: EnergyData; totals: Metrics; year: number; building: string; enteId: string; userId?: string; perm: Permissions; reload: () => void }
type Dialog = { kind: 'supply'; row: Supply | null } | { kind: 'consumption'; row: Consumption | null } | { kind: 'production'; row: Production | null } | { kind: 'import' } | null
const LIMIT = 12
const PRODUCERS = ['fotovoltaico', 'solare_termico']

export default function ConsumptionTab({ data, totals, year, building, enteId, userId, perm, reload }: Props) {
  const [dialog, setDialog] = useState<Dialog>(null)
  const [all, setAll] = useState(false)
  const context = { enteId, userId }
  const buildingName = (id: string | undefined) => data.buildings.find((b) => b.id === id)?.denominazione || '—'
  const inScope = (id: string | undefined) => building === 'all' || id === building
  const inYear = (p: string) => p.startsWith(String(year))
  const supplyOf = new Map(data.supplies.map((s) => [s.id, s]))
  const systemOf = new Map(data.systems.map((s) => [s.id, s]))
  const supplies = data.supplies.filter((s) => inScope(s.edificio_id))
  const producers = data.systems.filter((s) => PRODUCERS.includes(s.tipo) && inScope(s.edificio_id))
  const consumption = data.consumption.filter((c) => inYear(c.periodo) && inScope(supplyOf.get(c.fornitura_id)?.edificio_id))
  const production = data.production.filter((p) => inYear(p.periodo) && inScope(systemOf.get(p.impianto_id)?.edificio_id))
  const supplyName = (s: Supply | undefined) => (s ? `${labelOf(CARRIERS, s.vettore)} ${s.codice}` : '—')
  const done = (ok: boolean) => { if (ok) reload() }
  const save = async (table: string, id: string | undefined, values: Record<string, any>) => {
    const error = await saveRow(table, id, values, context)
    if (!error) reload()
    return error
  }

  const supplyFields: Field[] = [
    { name: 'edificio_id', label: 'Edificio', type: 'select', options: buildingOptions(data.buildings), required: true, wide: true, initial: building === 'all' ? '' : building },
    { name: 'vettore', label: 'Tipo di fornitura', type: 'select', options: CARRIERS.map((c) => ({ value: c.value, label: `${c.label} (${c.unit})` })), required: true, initial: 'energia_elettrica' },
    { name: 'codice', label: 'POD, PDR o codice utenza', required: true },
    { name: 'denominazione', label: 'Descrizione', wide: true },
    { name: 'fornitore', label: 'Fornitore' },
    { name: 'numero_contratto', label: 'Numero del contratto' },
    { name: 'data_inizio', label: 'Inizio del contratto', type: 'date' },
    { name: 'data_scadenza', label: 'Scadenza del contratto', type: 'date' },
    { name: 'potenza_impegnata_kw', label: 'Potenza impegnata (kW)', type: 'number' },
    { name: 'attiva', label: 'Fornitura attiva', type: 'checkbox', initial: true },
    { name: 'note', label: 'Note', type: 'textarea', wide: true },
  ]
  const consumptionFields: Field[] = [
    { name: 'fornitura_id', label: 'Fornitura', type: 'select', required: true, wide: true, options: supplies.map((s) => ({ value: s.id, label: `${supplyName(s)} (${carrier(s.vettore)?.unit}) — ${buildingName(s.edificio_id)}` })) },
    { name: 'periodo', label: 'Mese', type: 'month' },
    { name: 'quantita', label: 'Consumo', type: 'number', required: true, hint: 'Nell’unità della fornitura.' },
    { name: 'costo', label: 'Costo (€)', type: 'number' },
    { name: 'numero_fattura', label: 'Numero fattura' },
    { name: 'stimato', label: 'Dato stimato', type: 'checkbox', wide: true },
    { name: 'note', label: 'Note', type: 'textarea', wide: true },
  ]
  const productionFields: Field[] = [
    { name: 'impianto_id', label: 'Impianto', type: 'select', required: true, wide: true, options: producers.map((s) => ({ value: s.id, label: `${s.denominazione} — ${buildingName(s.edificio_id)}` })) },
    { name: 'periodo', label: 'Mese', type: 'month' },
    { name: 'prodotta_kwh', label: 'Energia prodotta (kWh)', type: 'number', required: true },
    { name: 'autoconsumata_kwh', label: 'Usata sul posto (kWh)', type: 'number' },
    { name: 'immessa_kwh', label: 'Immessa in rete (kWh)', type: 'number' },
    { name: 'note', label: 'Note', type: 'textarea', wide: true },
  ]

  return <>
    <MissingFactors data={totals} label={(v) => labelOf(CARRIERS, v)} />
    <section className="card energy-section"><div className="card-head"><div><h2>Consumo di energia nel {year}</h2><p>kWh al mese: energia acquistata più quella rinnovabile usata sul posto.</p></div></div><MonthlyChart values={totals.monthly} year={year} /></section>
    <section className="card table-card energy-section"><div className="card-head"><div><h2>Confronto tra edifici</h2><p>Dal consumo per metro quadrato più alto. Con mesi mancanti il confronto è parziale.</p></div>{totals.kwh > 0 && <button type="button" className="btn secondary" onClick={() => void exportComparison(totals, year)}><Download size={15} /> Esporta in Excel</button>}</div><BuildingComparison data={totals} /></section>

    <section className="card table-card energy-section"><div className="card-head"><div><h2>Consumi registrati</h2><p>Anno {year}: {consumption.length === 1 ? '1 dato mensile' : `${consumption.length} dati mensili`}.</p></div>
      {supplies.length > 0 && <div className="page-actions">{perm.can_create && perm.can_update && <button type="button" className="btn secondary" onClick={() => setDialog({ kind: 'import' })}><Upload size={15} /> Importa da Excel</button>}{perm.can_create && <button type="button" className="btn primary" onClick={() => setDialog({ kind: 'consumption', row: null })}><Plus size={15} /> Nuovo consumo</button>}</div>}</div>
      {consumption.length ? <table><thead><tr><th>Mese</th><th>Fornitura</th><th>Edificio</th><th>Consumo</th><th>Costo</th><th>Fattura</th><th>Azioni</th></tr></thead><tbody>
        {(all ? consumption : consumption.slice(0, LIMIT)).map((c) => { const s = supplyOf.get(c.fornitura_id); return <tr key={c.id}><td>{monthLabel(c.periodo)}</td><td>{supplyName(s)}</td><td>{buildingName(s?.edificio_id)}</td><td>{number(c.quantita, 2)} {s && carrier(s.vettore)?.unit}{c.stimato && <span className="table-sub">Stimato</span>}</td><td>{c.costo === null ? '—' : `${number(c.costo, 2)} €`}</td><td>{c.numero_fattura || '—'}</td><td><RowActions perm={perm} name={`consumo ${monthLabel(c.periodo)}`} onEdit={() => setDialog({ kind: 'consumption', row: c })} onDelete={() => void deleteRow('energia_consumi', c.id, `Eliminare il consumo di ${monthLabel(c.periodo)}?`).then(done)} /></td></tr> })}
      </tbody></table> : <Empty title="Nessun consumo registrato" text={supplies.length ? 'Inserisci il primo consumo o importa un file Excel.' : 'Registra prima una fornitura, qui sotto.'} />}
      {!all && consumption.length > LIMIT && <div className="energy-more"><button type="button" className="link-btn" onClick={() => setAll(true)}>Mostra tutti i {consumption.length} consumi</button></div>}
    </section>

    <section className="card table-card energy-section"><div className="card-head"><div><h2>Energia prodotta</h2><p>Fotovoltaico e solare termico, anno {year}.</p></div>{perm.can_create && producers.length > 0 && <button type="button" className="btn primary" onClick={() => setDialog({ kind: 'production', row: null })}><Plus size={15} /> Nuova produzione</button>}</div>
      {production.length ? <table><thead><tr><th>Mese</th><th>Impianto</th><th>Edificio</th><th>Prodotta</th><th>Usata sul posto</th><th>Immessa in rete</th><th>Azioni</th></tr></thead><tbody>
        {production.map((p) => { const s = systemOf.get(p.impianto_id); return <tr key={p.id}><td>{monthLabel(p.periodo)}</td><td>{s?.denominazione}</td><td>{buildingName(s?.edificio_id)}</td><td>{number(p.prodotta_kwh)} kWh</td><td>{number(p.autoconsumata_kwh)} kWh</td><td>{number(p.immessa_kwh)} kWh</td><td><RowActions perm={perm} name={`produzione ${monthLabel(p.periodo)}`} onEdit={() => setDialog({ kind: 'production', row: p })} onDelete={() => void deleteRow('energia_produzione', p.id, `Eliminare la produzione di ${monthLabel(p.periodo)}?`).then(done)} /></td></tr> })}
      </tbody></table> : <Empty title="Nessuna produzione registrata" text={producers.length ? 'Inserisci i dati mensili del portale dell’impianto.' : 'Non risultano impianti fotovoltaici o solari termici visibili.'} />}
    </section>

    <section className="card table-card energy-section"><div className="card-head"><div><h2>Forniture</h2><p>Contatori e contratti di energia, combustibili e acqua.</p></div>{perm.can_create && <button type="button" className="btn primary" onClick={() => setDialog({ kind: 'supply', row: null })}><Plus size={15} /> Nuova fornitura</button>}</div>
      {supplies.length ? <table><thead><tr><th>Fornitura</th><th>Edificio</th><th>Fornitore</th><th>Potenza</th><th>Scadenza</th><th>Stato</th><th>Azioni</th></tr></thead><tbody>
        {supplies.map((s) => <tr key={s.id}><td><b>{supplyName(s)}</b>{s.denominazione && <span className="table-sub">{s.denominazione}</span>}</td><td>{buildingName(s.edificio_id)}</td><td>{s.fornitore || '—'}</td><td>{s.potenza_impegnata_kw === null ? '—' : `${number(s.potenza_impegnata_kw, 1)} kW`}</td><td>{date(s.data_scadenza)}</td><td><span className={'badge ' + (s.attiva ? 'green' : 'gray')}>{s.attiva ? 'Attiva' : 'Cessata'}</span></td><td><RowActions perm={perm} name={`fornitura ${s.codice}`} onEdit={() => setDialog({ kind: 'supply', row: s })} onDelete={() => void deleteRow('energia_forniture', s.id, `Eliminare la fornitura ${s.codice}? Saranno eliminati anche tutti i suoi consumi.`).then(done)} /></td></tr>)}
      </tbody></table> : <Empty title="Nessuna fornitura registrata" text="Registra i POD, i PDR e le altre utenze degli edifici." />}
    </section>

    {dialog?.kind === 'supply' && <RecordDialog title={dialog.row ? 'Modifica fornitura' : 'Nuova fornitura'} fields={supplyFields} row={dialog.row} close={() => setDialog(null)} save={(v) => save('energia_forniture', dialog.row?.id, { ...v, codice: String(v.codice || '').toUpperCase() })} />}
    {dialog?.kind === 'consumption' && <RecordDialog title={dialog.row ? 'Modifica consumo' : 'Nuovo consumo'} fields={consumptionFields} row={dialog.row} close={() => setDialog(null)} save={(v) => save('energia_consumi', dialog.row?.id, v)} />}
    {dialog?.kind === 'production' && <RecordDialog title={dialog.row ? 'Modifica produzione' : 'Nuova produzione'} fields={productionFields} row={dialog.row} close={() => setDialog(null)} save={async (v) => {
      const values = { ...v, autoconsumata_kwh: v.autoconsumata_kwh ?? 0, immessa_kwh: v.immessa_kwh ?? 0 }
      if (values.autoconsumata_kwh + values.immessa_kwh > v.prodotta_kwh) return 'L’energia usata sul posto più quella immessa in rete supera quella prodotta.'
      return save('energia_produzione', dialog.row?.id, values)
    }} />}
    {dialog?.kind === 'import' && <ImportConsumption data={data} enteId={enteId} userId={userId} close={() => setDialog(null)} onDone={reload} />}
  </>
}
