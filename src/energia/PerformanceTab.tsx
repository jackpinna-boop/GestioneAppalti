import { useState } from 'react'
import { Eye, Plus } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { date, money } from '../lib/format'
import { Empty } from '../ui'
import { notify } from '../Notifications'
import { ENERGY_CLASSES, addMonths, latestCertificates, number, type EnergyData, type Performance } from '../lib/energia'
import { DueBadge } from './SystemsTab'
import { RecordDialog, RowActions, buildingOptions, deleteRow, saveRow, type Field, type Permissions } from './forms'

type Props = { data: EnergyData; building: string; enteId: string; userId?: string; perm: Permissions; reload: () => void }

/** Attestati di prestazione energetica e diagnosi, con il file allegato. */
export default function PerformanceTab({ data, building, enteId, userId, perm, reload }: Props) {
  const [dialog, setDialog] = useState<{ row: Performance | null } | null>(null)
  const buildingName = (id: string) => data.buildings.find((b) => b.id === id)?.denominazione || '—'
  const rows = data.performance.filter((p) => building === 'all' || p.edificio_id === building)
  const latest = latestCertificates(data.performance)
  const without = data.buildings.filter((b) => (building === 'all' || b.id === building) && !latest.has(b.id))
  const fields: Field[] = [
    { name: 'edificio_id', label: 'Edificio', type: 'select', options: buildingOptions(data.buildings), required: true, wide: true, initial: building === 'all' ? '' : building },
    { name: 'tipo', label: 'Documento', type: 'select', required: true, initial: 'ape', options: [{ value: 'ape', label: 'APE' }, { value: 'diagnosi', label: 'Diagnosi energetica' }] },
    { name: 'data', label: 'Data', type: 'date', required: true },
    { name: 'data_scadenza', label: 'Scadenza', type: 'date', hint: 'Per l’APE, se vuota vale 10 anni dalla data.' },
    { name: 'classe', label: 'Classe energetica', type: 'select', options: ENERGY_CLASSES.map((c) => ({ value: c, label: c })) },
    { name: 'ep_gl_nren', label: 'EPgl,nren (kWh/m² anno)', type: 'number' },
    { name: 'codice', label: 'Codice o protocollo' },
    { name: 'tecnico', label: 'Tecnico', wide: true },
    { name: 'interventi_consigliati', label: 'Interventi consigliati', type: 'textarea', wide: true },
    { name: 'risparmio_stimato_kwh', label: 'Risparmio stimato (kWh/anno)', type: 'number' },
    { name: 'investimento_stimato', label: 'Investimento stimato (€)', type: 'number' },
    { name: 'note', label: 'Note', type: 'textarea', wide: true },
  ]
  const open = async (path: string) => {
    const { data: link, error } = await supabase.storage.from('documenti').createSignedUrl(path, 300)
    if (error) { notify('File non disponibile: ' + error.message, 'error'); return }
    window.open(link.signedUrl, '_blank', 'noopener,noreferrer')
  }
  const save = async (values: Record<string, any>, form: FormData, row: Performance | null) => {
    if (values.data_scadenza && values.data_scadenza < values.data) return 'La scadenza precede la data del documento.'
    const file = form.get('file') as File | null
    let path = ''
    if (file?.size) {
      // Il prefisso <edificio>/energia/ è quello su cui il database applica il privilegio Efficientamento energetico.
      path = `${values.edificio_id}/energia/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`
      const up = await supabase.storage.from('documenti').upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false })
      if (up.error) return 'Caricamento del file non riuscito: ' + up.error.message
    }
    const error = await saveRow('energia_prestazioni', row?.id, { ...values, ...(path ? { nome_file: file!.name, storage_path: path } : {}) }, { enteId, userId })
    const obsolete = error ? path : path && row?.storage_path
    if (obsolete) await supabase.storage.from('documenti').remove([obsolete])
    if (!error) reload()
    return error
  }
  const remove = async (p: Performance) => {
    if (!await deleteRow('energia_prestazioni', p.id, `Eliminare ${p.tipo === 'ape' ? 'l’APE' : 'la diagnosi'} del ${date(p.data)}?`)) return
    if (p.storage_path) await supabase.storage.from('documenti').remove([p.storage_path])
    reload()
  }

  return <>
    {without.length > 0 && <p className="energy-warning" role="note">Senza APE registrato: {without.slice(0, 8).map((b) => b.denominazione).join(', ')}{without.length > 8 && ` e altri ${without.length - 8}`}.</p>}
    <section className="card table-card energy-section"><div className="card-head"><div><h2>APE e diagnosi energetiche</h2><p>Classe, indice di prestazione e interventi consigliati.</p></div>{perm.can_create && <button type="button" className="btn primary" onClick={() => setDialog({ row: null })}><Plus size={15} /> Nuovo documento</button>}</div>
      {rows.length ? <table><thead><tr><th>Edificio</th><th>Documento</th><th>Classe</th><th>EPgl,nren</th><th>Data</th><th>Scadenza</th><th>Interventi consigliati</th><th>Azioni</th></tr></thead><tbody>{rows.map((p) => {
        const current = latest.get(p.edificio_id)?.id === p.id
        const expiry = p.data_scadenza || (p.tipo === 'ape' ? addMonths(p.data, 120) : null)
        return <tr key={p.id}><td><b>{buildingName(p.edificio_id)}</b></td><td>{p.tipo === 'ape' ? 'APE' : 'Diagnosi'}{p.tipo === 'ape' && !current && <span className="table-sub">Superato</span>}{p.codice && <span className="table-sub">{p.codice}</span>}</td><td>{p.classe ? <span className="energy-class">{p.classe}</span> : '—'}</td><td>{p.ep_gl_nren === null ? '—' : `${number(p.ep_gl_nren, 1)} kWh/m²`}</td><td>{date(p.data)}</td><td>{date(expiry)} {current && <DueBadge due={expiry} />}</td>
          <td>{p.interventi_consigliati || '—'}{(p.risparmio_stimato_kwh !== null || p.investimento_stimato !== null) && <span className="table-sub">{[p.risparmio_stimato_kwh !== null && `Risparmio ${number(p.risparmio_stimato_kwh)} kWh/anno`, p.investimento_stimato !== null && `Investimento ${money(p.investimento_stimato)}`].filter(Boolean).join(' · ')}</span>}</td>
          <td><RowActions perm={perm} name={`documento del ${date(p.data)}`} onEdit={() => setDialog({ row: p })} onDelete={() => void remove(p)}>{p.storage_path && <button type="button" className="icon-btn" title="Apri file" aria-label={`Apri ${p.nome_file || 'file'}`} onClick={() => void open(p.storage_path!)}><Eye size={15} /></button>}</RowActions></td></tr>
      })}</tbody></table> : <Empty title="Nessun APE o diagnosi" text="Registra gli attestati e le diagnosi degli edifici." />}
    </section>
    {dialog && <RecordDialog title={dialog.row ? 'Modifica documento' : 'Nuovo documento'} fields={fields} row={dialog.row} close={() => setDialog(null)} save={(v, f) => save(v, f, dialog.row)}
      extra={perm.can_documents && <label className="span-2">{dialog.row?.nome_file ? `Sostituisci il file (${dialog.row.nome_file})` : 'File'}<input name="file" type="file" /></label>} />}
  </>
}
