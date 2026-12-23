import { useEffect, useMemo, useState } from 'react'
import { CalendarClock, Gauge, Sprout, Sun } from 'lucide-react'
import { type Access, useResourcePermissions } from '../lib/permissions'
import { deadlines, isDue, metrics, number, yearsWithData, type EnergyData } from '../lib/energia'
import { loadEnergy } from '../lib/energiaData'
import { Loader, PageHead, Stat } from '../ui'
import SystemsTab from './SystemsTab'
import DeadlinesTab from './DeadlinesTab'
import ConsumptionTab from './ConsumptionTab'
import PerformanceTab from './PerformanceTab'
import IncentivesTab from './IncentivesTab'
import TransitionTab from './TransitionTab'
import './energia.css'

const TITLE = 'Servizio Efficientamento Energetico e Transizione Ecologica'
const TABS = [
  ['impianti', 'Impianti'], ['scadenze', 'Scadenze'], ['consumi', 'Consumi e produzione'],
  ['prestazione', 'Prestazione energetica'], ['incentivi', 'Interventi e incentivi'], ['transizione', 'Transizione ecologica'],
] as const
type Tab = (typeof TABS)[number][0]

export default function EnergyPage({ access, initialSystemId, canOpenMaintenance }: { access: Access[]; initialSystemId?: string | null; canOpenMaintenance: boolean }) {
  const perm = useResourcePermissions(access, 'energia')
  const systemPerm = useResourcePermissions(access, 'impianti')
  const eventPerm = useResourcePermissions(access, 'manutenzioni')
  const enteId = access.find((x) => x.ruolo === 'superadmin')?.ente_id || access[0]?.ente_id
  const userId = access[0]?.user_id
  const initialTab = TABS.find(([k]) => k === initialSystemId)?.[0]
  const [tab, setTab] = useState<Tab>(initialTab || 'impianti')
  const [data, setData] = useState<EnergyData | null>(null)
  const [message, setMessage] = useState('')
  const [version, setVersion] = useState(0)
  const [building, setBuilding] = useState('all')
  const [chosenYear, setYear] = useState<number | null>(null)
  const [selectedId, setSelectedId] = useState(initialTab ? '' : initialSystemId || '')

  useEffect(() => {
    if (!enteId) return
    let cancelled = false
    void loadEnergy(enteId).then((r) => { if (!cancelled) { setData(r.data); setMessage(r.error) } })
    return () => { cancelled = true }
  }, [enteId, version])

  const years = useMemo(() => (data ? yearsWithData(data) : []), [data])
  const thisYear = new Date().getFullYear()
  const year = chosenYear ?? years[0] ?? thisYear
  const due = useMemo(() => (data ? deadlines(data).filter((d) => building === 'all' || d.edificio_id === building) : []), [data, building])
  const totals = useMemo(() => (data ? metrics(data, year, building) : null), [data, year, building])
  if (!data || !totals) return <PageHead title={TITLE} subtitle=""><Loader /></PageHead>

  const reload = () => setVersion((x) => x + 1)
  const soon = due.filter((d) => isDue(d, 30))
  const late = soon.filter((d) => isDue(d, -1)).length
  const shared = { data, building, enteId, userId, perm, reload }
  const yearOptions = [...new Set([thisYear, year, ...years])].sort((a, b) => b - a)

  return <PageHead title={TITLE} subtitle="Impianti, consumi, prestazione degli edifici, incentivi e iniziative ambientali.">
    {message && <div className="notice warning" role="status">{message}</div>}
    <section className="card fire-filters" aria-label="Filtri generali">
      <label>Edificio<select value={building} onChange={(e) => setBuilding(e.target.value)}><option value="all">Tutti gli edifici</option>{data.buildings.map((b) => <option key={b.id} value={b.id}>{b.denominazione}</option>)}</select></label>
      <label>Anno dei consumi<select value={year} onChange={(e) => setYear(Number(e.target.value))}>{yearOptions.map((y) => <option key={y} value={y}>{y}</option>)}</select></label>
    </section>
    <div className="stats-grid">
      <Stat icon={<Gauge />} label="Consumo per m²" value={totals.perSquareMeter === null ? '—' : `${number(totals.perSquareMeter, 1)} kWh`} meta={totals.perSquareMeter === null ? `nessun consumo nel ${year}` : `anno ${year}`} />
      <Stat icon={<Sun />} label="Quota rinnovabile" value={totals.renewableShare === null ? '—' : `${number(totals.renewableShare * 100, 1)}%`} meta="prodotta e usata sul posto" />
      <Stat icon={<Sprout />} label="CO₂ evitata" value={`${number(totals.co2Avoided / 1000, 1)} t`} meta={`anno ${year}`} />
      <Stat icon={<CalendarClock />} label="Scadenze" value={soon.length} meta={late ? `entro 30 giorni, ${late === 1 ? '1 già scaduta' : `${late} già scadute`}` : 'entro 30 giorni'} />
    </div>
    <div className="fire-bar"><div className="tabs">{TABS.map(([k, label]) => <button type="button" key={k} className={tab === k ? 'active' : ''} aria-pressed={tab === k} onClick={() => setTab(k)}>{label}</button>)}</div></div>
    {tab === 'impianti' && <SystemsTab {...shared} due={due} perm={systemPerm} eventPerm={eventPerm} canOpenMaintenance={canOpenMaintenance} selectedId={selectedId} onSelect={setSelectedId} />}
    {tab === 'scadenze' && <DeadlinesTab rows={due} buildingName={(id) => data.buildings.find((b) => b.id === id)?.denominazione || '—'} openSystem={(id) => { setSelectedId(id); setTab('impianti') }} />}
    {tab === 'consumi' && <ConsumptionTab {...shared} totals={totals} year={year} />}
    {tab === 'prestazione' && <PerformanceTab {...shared} />}
    {tab === 'incentivi' && <IncentivesTab {...shared} />}
    {tab === 'transizione' && <TransitionTab {...shared} totals={totals} year={year} />}
  </PageHead>
}
