import { useEffect, useState } from 'react'
import { ChevronRight, ShieldAlert } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import type { AdminData } from '../useAdminData'
import type { AdminSection, SectionId } from '../sectionList'

type Counts = { impianti?: number; ambiti?: number; scuole?: number }

/** Pagina iniziale di Amministrazione: segnalazioni e accesso rapido alle sottosezioni. */
export default function OverviewSection({ data, groups, onOpen }: { data: AdminData; groups: { title: string; sections: AdminSection[] }[]; onOpen: (id: SectionId) => void }) {
  const { enteId, manage, users, usersLoading, usersError, buildings } = data
  const [counts, setCounts] = useState<Counts>({})

  useEffect(() => {
    if (!enteId || !manage) return
    let cancelled = false
    void Promise.all([
      supabase.from('tipologie_impianto').select('id', { count: 'exact', head: true }).eq('ente_id', enteId).eq('attivo', true),
      supabase.from('ambiti_richiesta_intervento').select('id', { count: 'exact', head: true }).eq('attivo', true),
      supabase.from('scuole').select('id', { count: 'exact', head: true }).eq('ente_id', enteId),
    ]).then(([i, a, s]) => {
      if (!cancelled) setCounts({ impianti: i.count ?? undefined, ambiti: a.count ?? undefined, scuole: s.count ?? undefined })
    })
    return () => { cancelled = true }
  }, [enteId, manage])

  const usersReady = manage && !usersLoading && !usersError
  const active = users.filter((u) => u.attivo !== false)
  const withoutMfa = active.filter((u) => u.mfa_attiva === false).length
  const plural = (n: number | undefined, one: string, many: string) => (n === undefined ? '' : `${n} ${n === 1 ? one : many}`)
  const metric: Partial<Record<SectionId, string>> = {
    utenti: usersReady ? plural(active.length, 'utente attivo', 'utenti attivi') : '',
    'permessi-edificio': manage && buildings.length ? plural(buildings.length, 'edificio', 'edifici') : '',
    impianti: plural(counts.impianti, 'tipologia attiva', 'tipologie attive'),
    ambiti: plural(counts.ambiti, 'ambito attivo', 'ambiti attivi'),
    scuole: plural(counts.scuole, 'istituto', 'istituti'),
  }

  return (
    <div className="adm-overview">
      {usersReady && withoutMfa > 0 && (
        <button type="button" className="adm-callout" onClick={() => onOpen('utenti')}>
          <ShieldAlert size={20} aria-hidden="true" />
          <span>
            <strong>{withoutMfa === 1 ? '1 utente attivo non ha' : withoutMfa + ' utenti attivi non hanno'} la verifica in due passaggi</strong>
            <small>Controlla gli account in «Utenti e ruoli».</small>
          </span>
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      )}
      {groups.map((g) => (
        <section key={g.title} className="adm-overview-group">
          <h3>{g.title}</h3>
          <div className="adm-tiles">
            {g.sections.map((s) => (
              <button type="button" key={s.id} className="adm-tile" onClick={() => onOpen(s.id)}>
                <span className="adm-tile-icon"><s.icon size={20} aria-hidden="true" /></span>
                <span className="adm-tile-text">
                  <strong>{s.label}</strong>
                  <small>{s.description}</small>
                  {metric[s.id] && <em>{metric[s.id]}</em>}
                </span>
                <ChevronRight size={17} className="adm-tile-arrow" aria-hidden="true" />
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}
