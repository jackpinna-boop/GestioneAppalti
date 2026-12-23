import { useEffect, useState } from 'react'
import { Plus } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { fetchAll } from '../lib/fetchAll'
import { date, money } from '../lib/format'
import { Empty, Info } from '../ui'
import { INCENTIVE_STATES, MECHANISMS, labelOf, type EnergyData, type Incentive } from '../lib/energia'
import { DueBadge } from './SystemsTab'
import { RecordDialog, RowActions, buildingOptions, deleteRow, saveRow, type Field, type Permissions } from './forms'

type Props = { data: EnergyData; building: string; enteId: string; userId?: string; perm: Permissions; reload: () => void }
const stateClass = (s: string) => ({ da_presentare: 'gray', presentata: 'blue', ammessa: 'blue', in_erogazione: 'amber', conclusa: 'green' } as Record<string, string>)[s] || 'red'

function nextTerm(i: Incentive): { label: string; due: string } | null {
  if (['conclusa', 'respinta', 'decaduta'].includes(i.stato)) return null
  const terms = [
    { label: 'Domanda', due: i.stato === 'da_presentare' ? i.termine_presentazione : null },
    { label: 'Avvio lavori', due: i.data_avvio_lavori ? null : i.termine_avvio_lavori },
    { label: 'Fine lavori', due: i.data_fine_lavori ? null : i.termine_fine_lavori },
  ].filter((t): t is { label: string; due: string } => !!t.due)
  return terms.sort((a, b) => a.due.localeCompare(b.due))[0] || null
}

/** Pratiche di incentivo e finanziamento, collegate a "Lavori e servizi" quando c'è l'intervento. */
export default function IncentivesTab({ data, building, enteId, userId, perm, reload }: Props) {
  const [dialog, setDialog] = useState<{ row: Incentive | null } | null>(null)
  const [works, setWorks] = useState<any[]>([])
  useEffect(() => {
    let cancelled = false
    void fetchAll((x, y) => supabase.from('interventi').select('id,codice_intervento,titolo').eq('ente_id', enteId).order('codice_intervento').order('id').range(x, y)).then((r) => { if (!cancelled) setWorks(r.rows) })
    return () => { cancelled = true }
  }, [enteId])
  const workOf = new Map(works.map((w) => [w.id, w]))
  const rows = data.incentives.filter((i) => building === 'all' || i.edificio_id === building)
  const live = rows.filter((i) => !['respinta', 'decaduta'].includes(i.stato))
  const total = (key: 'importo_richiesto' | 'importo_concesso' | 'importo_erogato') => money(live.reduce((t, i) => t + Number(i[key] || 0), 0))
  const linked = dialog?.row?.intervento_id
  const workOptions = works.map((w) => ({ value: w.id, label: `${w.codice_intervento} — ${w.titolo}` }))
  // Senza il privilegio sui lavori l'elenco è vuoto: il collegamento già presente non va perso.
  if (linked && !workOf.has(linked)) workOptions.unshift({ value: linked, label: 'Intervento collegato (non visibile con il tuo ruolo)' })
  const fields: Field[] = [
    { name: 'titolo', label: 'Titolo', required: true, wide: true },
    { name: 'edificio_id', label: 'Edificio', type: 'select', options: buildingOptions(data.buildings), required: true, wide: true, initial: building === 'all' ? '' : building },
    { name: 'intervento_id', label: 'Lavoro o servizio collegato', type: 'select', options: workOptions, wide: true },
    { name: 'meccanismo', label: 'Incentivo o fondo', type: 'select', options: MECHANISMS, required: true, initial: 'conto_termico' },
    { name: 'stato', label: 'Stato', type: 'select', options: INCENTIVE_STATES, required: true, initial: 'da_presentare' },
    { name: 'codice_pratica', label: 'Codice pratica', wide: true },
    { name: 'importo_richiesto', label: 'Importo richiesto (€)', type: 'number' },
    { name: 'importo_concesso', label: 'Importo concesso (€)', type: 'number' },
    { name: 'importo_erogato', label: 'Importo erogato (€)', type: 'number' },
    { name: 'termine_presentazione', label: 'Termine per la domanda', type: 'date' },
    { name: 'data_presentazione', label: 'Domanda presentata il', type: 'date' },
    { name: 'data_ammissione', label: 'Ammessa il', type: 'date' },
    { name: 'termine_avvio_lavori', label: 'Termine avvio lavori', type: 'date' },
    { name: 'data_avvio_lavori', label: 'Lavori avviati il', type: 'date' },
    { name: 'termine_fine_lavori', label: 'Termine fine lavori', type: 'date' },
    { name: 'data_fine_lavori', label: 'Lavori finiti il', type: 'date' },
    { name: 'note', label: 'Note', type: 'textarea', wide: true },
  ]
  return <>
    {live.length > 0 && <section className="card energy-section" aria-label="Totale incentivi"><div className="system-detail-grid"><Info label="Richiesto" value={total('importo_richiesto')} /><Info label="Concesso" value={total('importo_concesso')} /><Info label="Erogato" value={total('importo_erogato')} /></div></section>}
    <section className="card table-card energy-section"><div className="card-head"><div><h2>Interventi e incentivi</h2><p>Domande, importi e termini da rispettare.</p></div>{perm.can_create && <button type="button" className="btn primary" onClick={() => setDialog({ row: null })}><Plus size={15} /> Nuova pratica</button>}</div>
      {rows.length ? <table><thead><tr><th>Pratica</th><th>Edificio</th><th>Incentivo o fondo</th><th>Stato</th><th>Concesso</th><th>Erogato</th><th>Prossimo termine</th><th>Azioni</th></tr></thead><tbody>{rows.map((i) => {
        const work = i.intervento_id ? workOf.get(i.intervento_id) : null
        const term = nextTerm(i)
        return <tr key={i.id}><td><b>{i.titolo}</b>{i.codice_pratica && <span className="table-sub">{i.codice_pratica}</span>}{work && <a className="link-btn" href={'#/intervento/' + work.id}>{work.codice_intervento}</a>}</td><td>{data.buildings.find((b) => b.id === i.edificio_id)?.denominazione || '—'}</td><td>{labelOf(MECHANISMS, i.meccanismo)}</td><td><span className={'badge ' + stateClass(i.stato)}>{labelOf(INCENTIVE_STATES, i.stato)}</span></td><td>{i.importo_concesso === null ? '—' : money(i.importo_concesso)}</td><td>{i.importo_erogato === null ? '—' : money(i.importo_erogato)}</td><td>{term ? <>{term.label}: {date(term.due)} <DueBadge due={term.due} /></> : '—'}</td><td><RowActions perm={perm} name={i.titolo} onEdit={() => setDialog({ row: i })} onDelete={() => void deleteRow('energia_incentivi', i.id, `Eliminare la pratica "${i.titolo}"?`).then((ok) => { if (ok) reload() })} /></td></tr>
      })}</tbody></table> : <Empty title="Nessuna pratica registrata" text="Aggiungi le domande di incentivo e i finanziamenti per l’energia." />}
    </section>
    {dialog && <RecordDialog title={dialog.row ? 'Modifica pratica' : 'Nuova pratica'} fields={fields} row={dialog.row} close={() => setDialog(null)} save={async (v) => { const error = await saveRow('energia_incentivi', dialog.row?.id, v, { enteId, userId }); if (!error) reload(); return error }} />}
  </>
}
