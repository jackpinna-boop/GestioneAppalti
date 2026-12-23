import { Suspense, lazy, useEffect, useRef } from 'react'
import BuildingPermissionsPanel from '../BuildingPermissionsPanel'
import { OVERVIEW, SECTION_GROUPS, type SectionId } from './sectionList'
import { useAdminData, type Access } from './useAdminData'
import OverviewSection from './sections/OverviewSection'
import EntitySection from './sections/EntitySection'
import DashboardSection from './sections/DashboardSection'
import UsersSection from './sections/UsersSection'
import RolePermissionsSection from './sections/RolePermissionsSection'
import UserPermissionsSection from './sections/UserPermissionsSection'
import SystemTypesSection from './sections/SystemTypesSection'
import RequestDomainsSection from './sections/RequestDomainsSection'
import AuditSection from './sections/AuditSection'
import SystemSection from './sections/SystemSection'
import './admin.css'

const SchoolAdminPanel = lazy(() => import('../SchoolAdminPanel'))

/** Amministrazione: menu interno a gruppi e una sottosezione alla volta (#/amministrazione/<sezione>). */
export default function AdminPage({ access, section, onSection }: { access: Access[]; section: string | null; onSection: (id?: SectionId) => void }) {
  const data = useAdminData(access)
  const groups = SECTION_GROUPS
    .map((g) => ({ ...g, sections: g.sections.filter((s) => data.manage || !s.manageOnly) }))
    .filter((g) => g.sections.length)
  const current = groups.flatMap((g) => g.sections).find((s) => s.id === section) || OVERVIEW
  const open = (id: SectionId) => onSection(id === 'panoramica' ? undefined : id)

  // Cambiando sottosezione si torna in cima e il focus passa al titolo (WCAG 2.4.3).
  const titleRef = useRef<HTMLHeadingElement>(null)
  const previous = useRef(current.id)
  useEffect(() => {
    if (previous.current === current.id) return
    previous.current = current.id
    window.scrollTo({ top: 0 })
    titleRef.current?.focus({ preventScroll: true })
  }, [current.id])

  const item = (s: typeof current) => (
    <button type="button" key={s.id} className={'adm-nav-item' + (s.id === current.id ? ' is-active' : '')} aria-current={s.id === current.id ? 'page' : undefined} onClick={() => open(s.id)}>
      <s.icon size={17} aria-hidden="true" /><span>{s.label}</span>
    </button>
  )

  return (
    <div className="adm">
      <div className="page-head">
        <div>
          <h1>Amministrazione</h1>
          <p>Configurazione dell’ente, accessi, cataloghi e controllo delle attività.</p>
        </div>
      </div>
      <div className="adm-layout">
        <nav className="adm-nav" aria-label="Sezioni di Amministrazione">
          {item(OVERVIEW)}
          {groups.map((g) => (
            <div className="adm-nav-group" key={g.title} role="group" aria-label={g.title}>
              <span className="adm-nav-title" aria-hidden="true">{g.title}</span>
              {g.sections.map(item)}
            </div>
          ))}
        </nav>
        <label className="adm-nav-select">Sezione
          <select value={current.id} onChange={(e) => open(e.target.value as SectionId)}>
            <option value={OVERVIEW.id}>{OVERVIEW.label}</option>
            {groups.map((g) => (
              <optgroup key={g.title} label={g.title}>
                {g.sections.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </optgroup>
            ))}
          </select>
        </label>
        <div className="adm-content">
          <header className="adm-section-head">
            <span className="adm-section-icon"><current.icon size={22} aria-hidden="true" /></span>
            <div>
              <h2 ref={titleRef} tabIndex={-1}>{current.label}</h2>
              <p>{current.description}</p>
            </div>
          </header>
          <Suspense fallback={<div className="loader"><span></span><span></span><span></span></div>}>
            {current.id === 'panoramica' && <OverviewSection data={data} groups={groups} onOpen={open} />}
            {current.id === 'ente' && <EntitySection data={data} />}
            {current.id === 'dashboard' && <DashboardSection data={data} />}
            {current.id === 'utenti' && <UsersSection data={data} />}
            {current.id === 'privilegi-ruolo' && <RolePermissionsSection data={data} />}
            {current.id === 'privilegi-utente' && <UserPermissionsSection data={data} />}
            {current.id === 'permessi-edificio' && data.enteId && <BuildingPermissionsPanel enteId={data.enteId} users={data.users as any[]} buildings={data.buildings} />}
            {current.id === 'impianti' && <SystemTypesSection data={data} />}
            {current.id === 'ambiti' && <RequestDomainsSection data={data} />}
            {current.id === 'scuole' && <SchoolAdminPanel access={access} />}
            {current.id === 'registro' && <AuditSection data={data} />}
            {current.id === 'sistema' && <SystemSection data={data} />}
          </Suspense>
        </div>
      </div>
    </div>
  )
}
