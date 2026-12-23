import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { RotateCcw } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { roleLabel } from '../../lib/labels'
import { notify } from '../../Notifications'
import { managedRoles, menuResources, permissionFields, permissionResources, type PermissionField } from '../permissions'
import { Panel, Switch, TableWrap } from '../ui'
import type { AdminData } from '../useAdminData'
import './access.css'

export type PermissionFlags = Record<PermissionField | 'can_admin', boolean>
export type RolePermission = PermissionFlags & { id: string; ente_id: string; ruolo: string; risorsa: string }

/** Privilegi di tutti i ruoli dell'ente (tabella permessi_ruoli). */
export function useRolePermissions(enteId: string) {
  const [rows, setRows] = useState<RolePermission[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!enteId) return
    let active = true
    setStatus('loading')
    void (async () => {
      const { data, error } = await supabase
        .from('permessi_ruoli')
        .select('id,ente_id,ruolo,risorsa,can_view,can_create,can_update,can_delete,can_documents,can_admin')
        .eq('ente_id', enteId)
        .order('ruolo')
        .order('risorsa')
      if (!active) return
      if (error) {
        console.error('Errore caricamento privilegi per ruolo:', error)
        setStatus('error')
        return
      }
      setRows((data || []) as RolePermission[])
      setStatus('ready')
    })()
    return () => { active = false }
  }, [enteId, attempt])

  const retry = useCallback(() => setAttempt((n) => n + 1), [])
  return { rows, setRows, status, retry }
}

export function PermissionsLoader() {
  return <div className="loader" role="status" aria-label="Caricamento privilegi"><span></span><span></span><span></span></div>
}

export function PermissionsError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="notice error access-retry" role="alert">
      <span>Privilegi non disponibili: il caricamento non è riuscito.</span>
      <button type="button" className="btn small" onClick={onRetry}><RotateCcw size={14} aria-hidden="true" /> Riprova</button>
    </div>
  )
}

type MatrixProps = {
  label: string
  valueOf: (resource: string) => Partial<PermissionFlags> | undefined
  /** Campo in corso di salvataggio per la risorsa: gli altri interruttori della riga restano bloccati. */
  savingField: (resource: string) => PermissionField | undefined
  onChange: (resource: string, field: PermissionField, value: boolean) => void
  disabled?: boolean
  extraHead?: ReactNode
  extraCells?: (resource: string, label: string) => ReactNode
}

/** Matrice risorsa × privilegi, comune ai privilegi per ruolo e per utente. */
export function PermissionMatrix({ label, valueOf, savingField, onChange, disabled, extraHead, extraCells }: MatrixProps) {
  return (
    <TableWrap label={label}>
      <table className="access-matrix">
        <thead>
          <tr>
            <th scope="col">Risorsa</th>
            {permissionFields.map(([field, fieldLabel]) => <th scope="col" className="is-center" key={field}>{fieldLabel}</th>)}
            {extraHead}
          </tr>
        </thead>
        <tbody>
          {permissionResources.map(([resource, resourceLabel]) => {
            const value = valueOf(resource)
            const saving = savingField(resource)
            return (
              <tr key={resource}>
                <th scope="row">{resourceLabel}</th>
                {permissionFields.map(([field, fieldLabel]) => (
                  <td className="is-center" key={field}>
                    <Switch
                      hideLabel
                      label={`${resourceLabel}: ${fieldLabel}`}
                      checked={!!value?.[field]}
                      disabled={disabled || (!!saving && saving !== field)}
                      onChange={(checked) => onChange(resource, field, checked)}
                    />
                  </td>
                ))}
                {extraCells?.(resource, resourceLabel)}
              </tr>
            )
          })}
        </tbody>
      </table>
    </TableWrap>
  )
}

export default function RolePermissionsSection({ data }: { data: AdminData }) {
  const { enteId } = data
  const { rows, setRows, status, retry } = useRolePermissions(enteId)
  const [role, setRole] = useState(managedRoles[0])
  const [saving, setSaving] = useState<Record<string, PermissionField | undefined>>({})

  const keyOf = (resource: string) => `${role}/${resource}`
  const valueOf = (resource: string) => rows.find((x) => x.ruolo === role && x.risorsa === resource)
  const savingField = (resource: string) => saving[keyOf(resource)]

  // I due riquadri scrivono sulla stessa riga di permessi_ruoli e condividono lo stato.
  const save = async (resource: string, field: PermissionField, value: boolean, errorText: string) => {
    const key = keyOf(resource)
    if (saving[key]) return
    setSaving((prev) => ({ ...prev, [key]: field }))
    try {
      const payload = { ente_id: enteId, ruolo: role, risorsa: resource, [field]: value }
      const { data: saved, error } = await supabase
        .from('permessi_ruoli')
        .upsert(payload, { onConflict: 'ente_id,ruolo,risorsa' })
        .select()
        .single()
      if (error) {
        notify(errorText + error.message, 'error')
        return
      }
      setRows((prev) => {
        const found = prev.some((x) => x.ruolo === role && x.risorsa === resource)
        if (!found) return [...prev, saved]
        return prev.map((x) => (x.ruolo === role && x.risorsa === resource ? { ...x, ...saved } : x))
      })
    } finally {
      setSaving((prev) => ({ ...prev, [key]: undefined }))
    }
  }

  const content = (ready: ReactNode) => {
    if (status === 'loading') return <PermissionsLoader />
    if (status === 'error') return <PermissionsError onRetry={retry} />
    return ready
  }

  return (
    <>
      <Panel title="Tipologia di utente" description="Scegli il ruolo da configurare. Le modifiche si applicano subito a tutti gli utenti che possiedono quel ruolo nell’ente.">
        <div className="access-roles" role="group" aria-label="Ruolo da configurare">
          {managedRoles.map((r) => (
            <button type="button" key={r} className="access-role" aria-pressed={r === role} onClick={() => setRole(r)}>{roleLabel(r)}</button>
          ))}
        </div>
        <p className="access-hint">Il superadmin ({roleLabel('superadmin')}) mantiene sempre l’accesso completo e non è configurabile.</p>
      </Panel>

      <Panel id="admin-permessi" flush title="Privilegi operativi" description={<>Operazioni consentite al ruolo <strong>{roleLabel(role)}</strong> su ciascuna risorsa. I presìdi antincendio (estintori, naspi e simili) seguono le due righe dedicate, sia in Impianti antincendio sia in Manutenzioni. In Efficientamento energetico la riga dedicata vale per consumi, APE, incentivi e iniziative; le schede degli impianti seguono Impianti.</>}>
        {content(
          <PermissionMatrix
            label={`Privilegi operativi del ruolo ${roleLabel(role)}`}
            valueOf={valueOf}
            savingField={savingField}
            onChange={(resource, field, value) => void save(resource, field, value, 'Salvataggio privilegio non riuscito: ')}
          />,
        )}
      </Panel>

      <Panel id="admin-menu" title="Voci di menu visibili" description={<>Sezioni che il ruolo <strong>{roleLabel(role)}</strong> trova nel menu laterale. Le voci nascoste non sono accessibili neppure tramite URL diretto.</>}>
        {content(
          <>
            <div className="access-menu">
              {menuResources.map(([resource, label]) => {
                const busy = savingField(resource)
                return (
                  <Switch
                    key={resource}
                    label={label}
                    checked={!!valueOf(resource)?.can_view}
                    disabled={!!busy && busy !== 'can_view'}
                    onChange={(value) => void save(resource, 'can_view', value, 'Salvataggio visibilità menu non riuscito: ')}
                  />
                )
              })}
            </div>
            <p className="access-hint">Per le risorse presenti in entrambi i riquadri, la voce di menu e il privilegio Visualizza sono la stessa impostazione: cambiandone una cambia anche l’altra.</p>
          </>,
        )}
      </Panel>
    </>
  )
}
