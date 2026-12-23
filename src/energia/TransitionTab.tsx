import { useState } from 'react'
import { Leaf, PlugZap, Plus, Sprout, Sun } from 'lucide-react'
import { date } from '../lib/format'
import { Empty, Stat } from '../ui'
import { CARRIERS, INITIATIVE_STATES, INITIATIVE_TYPES, carrier, labelOf, number, type EnergyData, type Initiative, type Metrics, type Parameter } from '../lib/energia'
import { RecordDialog, RowActions, buildingOptions, deleteRow, saveRow, type Field, type Permissions } from './forms'

type Props = { data: EnergyData; totals: Metrics; year: number; building: string; enteId: string; userId?: string; perm: Permissions; reload: () => void }
const stateClass = (s: string) => ({ proposta: 'gray', in_corso: 'amber', attiva: 'green', conclusa: 'blue' } as Record<string, string>)[s] || 'red'

/** Emissioni, ricarica elettrica, iniziative dell'ente e fattori usati nei calcoli. */
export default function TransitionTab({ data, totals, year, building, enteId, userId, perm, reload }: Props) {
  const [dialog, setDialog] = useState<{ kind: 'initiative'; row: Initiative | null } | { kind: 'parameter'; row: Parameter } | null>(null)
  const inScope = (id: string | null) => building === 'all' || id === building
  const active = data.systems.filter((s) => inScope(s.edificio_id) && s.stato === 'attivo')
  const amount = (type: string, code: string) => active.filter((s) => s.tipo === type).reduce((t, s) => t + (Number(data.values.get(s.id)?.[code]) || 0), 0)
  const solar = active.filter((s) => s.tipo === 'fotovoltaico').reduce((t, s) => { const v = data.values.get(s.id) || {}; return t + (Number(v.POTENZA_PICCO || v.POTENZA_INSTALLATA) || 0) }, 0)
  const initiatives = data.initiatives.filter((i) => building === 'all' || i.edificio_id === building || i.edificio_id === null)
  const parameters = CARRIERS.map((c) => data.parameters.find((p) => p.vettore === c.value)).filter((p): p is Parameter => !!p)
  const save = async (table: string, id: string | undefined, values: Record<string, any>) => {
    const error = await saveRow(table, id, values, { enteId, userId })
    if (!error) reload()
    return error
  }
  const initiativeFields: Field[] = [
    { name: 'denominazione', label: 'Nome', required: true, wide: true },
    { name: 'tipo', label: 'Tipo', type: 'select', options: INITIATIVE_TYPES, required: true, initial: 'comunita_energetica' },
    { name: 'stato', label: 'Stato', type: 'select', options: INITIATIVE_STATES, required: true, initial: 'proposta' },
    { name: 'edificio_id', label: 'Edificio', type: 'select', options: buildingOptions(data.buildings), wide: true, hint: 'Lascia vuoto se riguarda tutto l’ente.' },
    { name: 'data_avvio', label: 'Avvio', type: 'date' },
    { name: 'beneficio_annuo', label: 'Beneficio annuo', type: 'number' },
    { name: 'beneficio_unita', label: 'Unità del beneficio', type: 'select', options: ['kWh', 'kg CO₂', 'm³ acqua', '€'].map((x) => ({ value: x, label: x })) },
    { name: 'descrizione', label: 'Descrizione', type: 'textarea', wide: true },
  ]
  return <>
    <div className="stats-grid">
      <Stat icon={<Leaf />} label={`CO₂ emessa nel ${year}`} value={`${number(totals.co2 / 1000, 1)} t`} meta="energia acquistata" />
      <Stat icon={<Sprout />} label={`CO₂ evitata nel ${year}`} value={`${number(totals.co2Avoided / 1000, 1)} t`} meta="energia rinnovabile prodotta" />
      <Stat icon={<Sun />} label="Potenza fotovoltaica" value={`${number(solar, 1)} kW`} meta="impianti attivi" />
      <Stat icon={<PlugZap />} label="Punti di ricarica" value={number(amount('ricarica_veicoli_elettrici', 'PUNTI_RICARICA'))} meta={`${number(amount('ricarica_veicoli_elettrici', 'POTENZA_RICARICA'))} kW complessivi`} />
    </div>
    <section className="card table-card energy-section"><div className="card-head"><div><h2>Iniziative</h2><p>Comunità energetiche, mobilità elettrica, acqua e verde.</p></div>{perm.can_create && <button type="button" className="btn primary" onClick={() => setDialog({ kind: 'initiative', row: null })}><Plus size={15} /> Nuova iniziativa</button>}</div>
      {initiatives.length ? <table><thead><tr><th>Iniziativa</th><th>Tipo</th><th>Edificio</th><th>Stato</th><th>Avvio</th><th>Beneficio annuo</th><th>Azioni</th></tr></thead><tbody>{initiatives.map((i) => <tr key={i.id}><td><b>{i.denominazione}</b>{i.descrizione && <span className="table-sub">{i.descrizione}</span>}</td><td>{labelOf(INITIATIVE_TYPES, i.tipo)}</td><td>{i.edificio_id ? data.buildings.find((b) => b.id === i.edificio_id)?.denominazione || '—' : 'Tutto l’ente'}</td><td><span className={'badge ' + stateClass(i.stato)}>{labelOf(INITIATIVE_STATES, i.stato)}</span></td><td>{date(i.data_avvio)}</td><td>{i.beneficio_annuo === null ? '—' : `${number(i.beneficio_annuo)} ${i.beneficio_unita || ''}`}</td><td><RowActions perm={perm} name={i.denominazione} onEdit={() => setDialog({ kind: 'initiative', row: i })} onDelete={() => void deleteRow('energia_iniziative', i.id, `Eliminare l’iniziativa "${i.denominazione}"?`).then((ok) => { if (ok) reload() })} /></td></tr>)}</tbody></table> : <Empty title="Nessuna iniziativa" text="Registra i progetti di transizione ecologica dell’ente." />}
    </section>
    <section className="card table-card energy-section"><div className="card-head"><div><h2>Fattori di conversione</h2><p>Trasformano i consumi in kWh e CO₂. Aggiornali quando escono i nuovi valori ufficiali: il calcolo cambia per tutti gli anni.</p></div></div>
      <table><thead><tr><th>Vettore</th><th>kWh per unità</th><th>kg CO₂ per unità</th><th>Fonte</th><th>Azioni</th></tr></thead><tbody>{parameters.map((p) => <tr key={p.id}><td><b>{labelOf(CARRIERS, p.vettore)}</b><span className="table-sub">per {carrier(p.vettore)?.unit}</span></td><td>{p.kwh_per_unita === null ? 'Da inserire' : number(p.kwh_per_unita, 4)}</td><td>{p.kgco2_per_unita === null ? 'Da inserire' : number(p.kgco2_per_unita, 4)}</td><td>{p.fonte || '—'}</td><td><RowActions perm={{ ...perm, can_delete: false }} name={`fattore ${labelOf(CARRIERS, p.vettore)}`} onEdit={() => setDialog({ kind: 'parameter', row: p })} onDelete={() => undefined} /></td></tr>)}</tbody></table>
    </section>
    {dialog?.kind === 'initiative' && <RecordDialog title={dialog.row ? 'Modifica iniziativa' : 'Nuova iniziativa'} fields={initiativeFields} row={dialog.row} close={() => setDialog(null)} save={(v) => save('energia_iniziative', dialog.row?.id, v)} />}
    {dialog?.kind === 'parameter' && <RecordDialog title={`Fattore: ${labelOf(CARRIERS, dialog.row.vettore)}`} fields={[
      { name: 'kwh_per_unita', label: `kWh per ${carrier(dialog.row.vettore)?.unit}`, type: 'number' },
      { name: 'kgco2_per_unita', label: `kg CO₂ per ${carrier(dialog.row.vettore)?.unit}`, type: 'number' },
      { name: 'fonte', label: 'Fonte', wide: true, required: true },
    ]} row={dialog.row} close={() => setDialog(null)} save={(v) => save('energia_parametri', dialog.row.id, v)} />}
  </>
}
