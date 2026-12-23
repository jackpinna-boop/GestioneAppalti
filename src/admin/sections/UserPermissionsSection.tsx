import { useCallback, useEffect, useRef, useState } from 'react'
import { RotateCcw, UserCog } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { roleLabel } from '../../lib/labels'
import { notify } from '../../Notifications'
import type { PermissionField } from '../permissions'
import { EmptyState, Panel } from '../ui'
import { userName, type AdminData } from '../useAdminData'
import { PermissionMatrix, PermissionsError, PermissionsLoader, useRolePermissions, type PermissionFlags } from './RolePermissionsSection'
import './access.css'

type UserPermission = PermissionFlags & { id: string; user_id: string; ente_id: string; risorsa: string }

export default function UserPermissionsSection({ data }: { data: AdminData }) {
  const { enteId, users } = data
  const rolePermissions = useRolePermissions(enteId)
  const [userId, setUserId] = useState('')
  const [overrides, setOverrides] = useState<UserPermission[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [saving, setSaving] = useState<Record<string, PermissionField | undefined>>({})
  const [resetting, setResetting] = useState(false)
  // Utente mostrato e numero dell'ultima richiesta: le risposte superate vanno scartate.
  const shownUser = useRef('')
  const request = useRef(0)

  const loadOverrides = useCallback(async (uid: string) => {
    const current = ++request.current
    setOverrides([])
    if (!enteId || !uid) return
    setStatus('loading')
    const { data: rows, error } = await supabase
      .from('permessi_utenti_risorse')
      .select('id,user_id,ente_id,risorsa,can_view,can_create,can_update,can_delete,can_documents,can_admin')
      .eq('ente_id', enteId)
      .eq('user_id', uid)
      .order('risorsa')
    if (current !== request.current) return
    if (error) {
      console.error('Errore caricamento privilegi individuali:', error)
      setStatus('error')
      return
    }
    setOverrides((rows || []) as UserPermission[])
    setStatus('ready')
  }, [enteId])

  useEffect(() => {
    shownUser.current = userId
    void loadOverrides(userId)
  }, [userId, loadOverrides])

  const user = users.find((u) => u.id === userId)
  const roles = (user?.roles || []).filter((r) => r.ente_id === enteId).map((r) => r.ruolo)
  const keyOf = (resource: string) => `${userId}/${resource}`
  const savingAny = Object.entries(saving).some(([key, field]) => field && key.startsWith(userId + '/'))

  const overrideOf = (resource: string) => overrides.find((x) => x.risorsa === resource)
  const inheritedPermission = (resource: string): PermissionFlags => {
    const rows = rolePermissions.rows.filter((x) => x.risorsa === resource && roles.includes(x.ruolo))
    return {
      can_view: rows.some((x) => x.can_view),
      can_create: rows.some((x) => x.can_create),
      can_update: rows.some((x) => x.can_update),
      can_delete: rows.some((x) => x.can_delete),
      can_documents: rows.some((x) => x.can_documents),
      can_admin: rows.some((x) => x.can_admin),
    }
  }
  const effectivePermission = (resource: string): PermissionFlags => overrideOf(resource) || inheritedPermission(resource)

  const save = async (resource: string, field: PermissionField, value: boolean) => {
    const key = keyOf(resource)
    if (!userId || !enteId || saving[key]) return
    const current = effectivePermission(resource)
    const payload = {
      ente_id: enteId,
      user_id: userId,
      risorsa: resource,
      can_view: current.can_view,
      can_create: current.can_create,
      can_update: current.can_update,
      can_delete: current.can_delete,
      can_documents: current.can_documents,
      can_admin: current.can_admin,
      [field]: value,
    }
    setSaving((prev) => ({ ...prev, [key]: field }))
    try {
      const { data: saved, error } = await supabase
        .from('permessi_utenti_risorse')
        .upsert(payload, { onConflict: 'ente_id,user_id,risorsa' })
        .select()
        .single()
      if (error) {
        notify('Salvataggio privilegio individuale non riuscito: ' + error.message, 'error')
        return
      }
      if (shownUser.current !== userId) return
      setOverrides((prev) => {
        const found = prev.some((x) => x.risorsa === resource)
        if (!found) return [...prev, saved]
        return prev.map((x) => (x.risorsa === resource ? { ...x, ...saved } : x))
      })
    } finally {
      setSaving((prev) => ({ ...prev, [key]: undefined }))
    }
  }

  const resetResource = async (resource: string) => {
    if (!userId || !enteId) return
    setResetting(true)
    try {
      const { error } = await supabase
        .from('permessi_utenti_risorse')
        .delete()
        .eq('ente_id', enteId)
        .eq('user_id', userId)
        .eq('risorsa', resource)
      if (error) {
        notify('Ripristino privilegio non riuscito: ' + error.message, 'error')
        return
      }
      if (shownUser.current === userId) setOverrides((prev) => prev.filter((x) => x.risorsa !== resource))
    } finally {
      setResetting(false)
    }
  }

  const resetAll = async () => {
    if (!userId || !enteId) return
    // Conferma semplice: si torna ai privilegi del ruolo, non è una cancellazione di dati.
    if (!confirm('Ripristinare per questo utente tutti i privilegi ereditati dal ruolo?')) return
    setResetting(true)
    try {
      const { error } = await supabase
        .from('permessi_utenti_risorse')
        .delete()
        .eq('ente_id', enteId)
        .eq('user_id', userId)
      if (error) {
        notify('Ripristino privilegi non riuscito: ' + error.message, 'error')
        return
      }
      if (shownUser.current === userId) setOverrides([])
      notify('Privilegi del ruolo ripristinati.', 'success')
    } finally {
      setResetting(false)
    }
  }

  const retry = () => {
    if (rolePermissions.status === 'error') rolePermissions.retry()
    if (status === 'error') void loadOverrides(userId)
  }

  const matrix = () => {
    if (status === 'error' || rolePermissions.status === 'error') return <PermissionsError onRetry={retry} />
    if (status === 'loading' || rolePermissions.status === 'loading') return <PermissionsLoader />
    return (
      <>
        <PermissionMatrix
          label={`Privilegi di ${userName(user)}`}
          valueOf={effectivePermission}
          savingField={(resource) => saving[keyOf(resource)]}
          onChange={(resource, field, value) => void save(resource, field, value)}
          disabled={resetting}
          extraHead={<><th scope="col">Origine</th><th scope="col">Azioni</th></>}
          extraCells={(resource, label) => {
            const override = overrideOf(resource)
            return (
              <>
                <td><span className={'badge ' + (override ? 'amber' : 'gray')}>{override ? 'Personalizzato' : 'Ereditato'}</span></td>
                <td className="access-reset-cell">
                  {override && (
                    <button type="button" className="btn small" aria-label={'Ripristina ruolo per ' + label} disabled={resetting || !!saving[keyOf(resource)]} onClick={() => void resetResource(resource)}>Ripristina ruolo</button>
                  )}
                </td>
              </>
            )
          }}
        />
        <div className="access-footer">
          <button type="button" className="btn secondary" disabled={!overrides.length || resetting || savingAny} onClick={() => void resetAll()}>
            <RotateCcw size={15} aria-hidden="true" /> Ripristina tutti i privilegi del ruolo
          </button>
        </div>
      </>
    )
  }

  return (
    <Panel id="admin-permessi-utenti" flush title="Privilegi per singolo utente" description="Visualizza i privilegi ereditati dal ruolo e, se necessario, personalizzali senza modificare il ruolo degli altri utenti.">
      <div className="access-user">
        {data.usersError && <div className="notice warning" role="alert">{data.usersError}</div>}
        <label className="access-field">Utente
          <select value={userId} onChange={(e) => setUserId(e.target.value)}>
            <option value="">{data.usersLoading ? 'Caricamento utenti…' : 'Seleziona un utente…'}</option>
            {users.map((u) => <option key={u.id} value={u.id}>{[u.cognome, u.nome].filter(Boolean).join(' ') || 'Utente'} — {u.email || u.id}</option>)}
          </select>
        </label>
        {userId && (
          <div className="access-summary">
            <div className="access-summary-roles">
              <strong>{userName(user)}</strong>
              {roles.length
                ? roles.map((r) => <span className="badge blue" key={r}>{roleLabel(r)}</span>)
                : <span className="badge gray">Nessun ruolo</span>}
            </div>
            <p>
              Le modifiche qui sotto valgono <strong>solo per questo utente</strong>. Dove l’origine è «Ereditato» si applica il privilegio del ruolo.
              {roles.includes('superadmin') && ' Il superadmin mantiene comunque sempre l’accesso completo.'}
            </p>
          </div>
        )}
      </div>
      {userId
        ? matrix()
        : <EmptyState icon={<UserCog size={26} aria-hidden="true" />} title="Nessun utente selezionato" text="Scegli un utente per vedere e personalizzare i suoi privilegi." />}
    </Panel>
  )
}
