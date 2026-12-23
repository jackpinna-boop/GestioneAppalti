import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { notify } from '../../Notifications'
import { EmptyState, Panel, Switch } from '../ui'
import type { AdminData } from '../useAdminData'
import './catalog.css'

type Row = { id: string; dashboard_key: string; titolo: string; ordine: number; visibile: boolean }

export default function DashboardSection({ data }: { data: AdminData }) {
  const { manage } = data
  // Stesso ente usato dalla Home per leggere questa configurazione (può differire da data.enteId).
  const enteId = data.access[0]?.ente_id
  const [rows, setRows] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [saving, setSaving] = useState(false)
  const busy = useRef(false)
  const listRef = useRef<HTMLOListElement>(null)
  const moved = useRef<{ id: string; dir: number } | null>(null)

  const load = useCallback(async () => {
    if (!enteId) {
      setLoading(false)
      return
    }
    const { data: list, error } = await supabase.from('dashboard_config').select('id,dashboard_key,titolo,ordine,visibile').eq('ente_id', enteId).order('ordine')
    setLoadError(error ? 'Elenco dei riquadri non disponibile: ' + error.message : '')
    if (!error) setRows((list || []) as Row[])
    setLoading(false)
  }, [enteId])

  useEffect(() => {
    void load()
  }, [load])

  // Il focus segue il riquadro spostato; arrivati in cima o in fondo passa all'altra freccia.
  useEffect(() => {
    const target = moved.current
    if (!target) return
    moved.current = null
    const item = listRef.current?.querySelector(`[data-id="${target.id}"]`)
    const same = item?.querySelector<HTMLButtonElement>(`[data-dir="${target.dir}"]:not(:disabled)`)
    const other = item?.querySelector<HTMLButtonElement>(`[data-dir="${-target.dir}"]`)
    ;(same || other)?.focus()
  }, [rows])

  const move = async (index: number, dir: number) => {
    const target = index + dir
    if (busy.current || target < 0 || target >= rows.length) return
    const next = [...rows]
    ;[next[index], next[target]] = [next[target], next[index]]
    busy.current = true
    moved.current = { id: rows[index].id, dir }
    setRows(next)
    setSaving(true)
    let problem = ''
    for (let k = 0; k < next.length && !problem; k++) {
      const { error } = await supabase.from('dashboard_config').update({ ordine: k + 1 }).eq('id', next[k].id)
      if (error) problem = error.message
    }
    if (problem) {
      notify('Ordine non salvato: ' + problem, 'error')
      await load()
    } else {
      notify('Ordine dei riquadri aggiornato.', 'success')
    }
    setSaving(false)
    busy.current = false
  }

  const toggle = async (row: Row) => {
    if (busy.current) return
    busy.current = true
    setSaving(true)
    const visibile = !row.visibile
    const { error } = await supabase.from('dashboard_config').update({ visibile }).eq('id', row.id)
    if (error) {
      notify('Visibilità non salvata: ' + error.message, 'error')
    } else {
      setRows((prev) => prev.map((x) => (x.id === row.id ? { ...x, visibile } : x)))
      notify(`Riquadro «${row.titolo}» ${visibile ? 'visibile' : 'nascosto'} nella Home.`, 'success')
    }
    setSaving(false)
    busy.current = false
  }

  return (
    <Panel
      title="Riquadri della Home"
      description={manage ? 'Usa le frecce per cambiare l’ordine. I riquadri non visibili restano in elenco.' : 'Ordine e visibilità sono modificabili solo dagli amministratori dell’ente.'}
      actions={saving && <span className="cat-count" role="status">Salvataggio in corso…</span>}
      flush
    >
      {loading && <div className="loader" role="status"><span /><span /><span /><b className="sr-only">Caricamento dei riquadri…</b></div>}
      {!loading && loadError && (
        <div className="notice error cat-load-error" role="alert">
          <span>{loadError}</span>
          <button type="button" className="btn secondary" onClick={() => void load()}>Riprova</button>
        </div>
      )}
      {!loading && !loadError && !rows.length && <EmptyState title="Nessun riquadro configurato" text="Per questo ente non ci sono riquadri da ordinare." />}
      {!loading && !loadError && rows.length > 0 && (
        <ol className="cat-order" ref={listRef} aria-busy={saving}>
          {rows.map((row, i) => (
            <li key={row.id} data-id={row.id} className={row.visibile ? undefined : 'is-off'}>
              <span className="cat-order-number" aria-hidden="true">{i + 1}</span>
              <strong>{row.titolo}</strong>
              {manage ? (
                <div className="cat-order-actions">
                  <Switch label="Visibile" checked={row.visibile} onChange={() => void toggle(row)} />
                  <button type="button" className="icon-btn dark-icon" data-dir={-1} disabled={i === 0} onClick={() => void move(i, -1)} aria-label={'Sposta su: ' + row.titolo} title="Sposta su"><ArrowUp size={18} aria-hidden="true" /></button>
                  <button type="button" className="icon-btn dark-icon" data-dir={1} disabled={i === rows.length - 1} onClick={() => void move(i, 1)} aria-label={'Sposta giù: ' + row.titolo} title="Sposta giù"><ArrowDown size={18} aria-hidden="true" /></button>
                </div>
              ) : (
                <span className={'badge ' + (row.visibile ? 'green' : 'gray')}>{row.visibile ? 'Visibile' : 'Nascosto'}</span>
              )}
            </li>
          ))}
        </ol>
      )}
    </Panel>
  )
}
