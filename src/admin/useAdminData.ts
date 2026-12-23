import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

export type Access = { user_id: string; ente_id: string; ruolo: string; ente: string; logo_path?: string | null; ui_palette?: string }
export type AdminUser = {
  id: string
  nome?: string | null
  cognome?: string | null
  email?: string | null
  telefono?: string | null
  attivo?: boolean
  mfa_attiva?: boolean | null
  last_sign_in_at?: string | null
  roles?: { ente_id: string; ruolo: string; ente?: string }[]
}
export type EntityOption = { id: string; denominazione: string }
export type BuildingOption = { id: string; codice_edificio?: string | null; denominazione: string }

/** Dati condivisi dalle sottosezioni di Amministrazione, caricati una volta sola. */
export type AdminData = {
  access: Access[]
  enteId: string
  /** superadmin o admin_ente: può modificare la configurazione dell'ente. */
  manage: boolean
  superadmin: boolean
  users: AdminUser[]
  usersLoading: boolean
  /** Messaggio d'errore dell'elenco utenti, vuoto se il caricamento è riuscito. */
  usersError: string
  entities: EntityOption[]
  buildings: BuildingOption[]
  reloadUsers: () => Promise<void>
  /** Aggiorna il nome dell'ente negli elenchi dopo il salvataggio dell'anagrafica. */
  renameEntity: (id: string, denominazione: string) => void
}

export function userName(u: Pick<AdminUser, 'nome' | 'cognome' | 'email'> | null | undefined): string {
  return [u?.cognome, u?.nome].filter(Boolean).join(' ') || u?.email || 'Utente'
}

export function useAdminData(access: Access[]): AdminData {
  const manage = access.some((x) => ['superadmin', 'admin_ente'].includes(x.ruolo))
  const superadmin = access.some((x) => x.ruolo === 'superadmin')
  const enteId = access.find((x) => x.ruolo === 'superadmin')?.ente_id || access[0]?.ente_id || ''
  const [users, setUsers] = useState<AdminUser[]>([])
  const [usersLoading, setUsersLoading] = useState(true)
  const [usersError, setUsersError] = useState('')
  const [entities, setEntities] = useState<EntityOption[]>([])
  const [buildings, setBuildings] = useState<BuildingOption[]>([])

  const reloadUsers = useCallback(async () => {
    if (!enteId) { setUsersLoading(false); return }
    if (manage) {
      const { data, error } = await supabase.functions.invoke('admin-users', { body: { action: 'list' } })
      const problem = error?.message || data?.error
      if (problem) { console.error('Errore elenco utenti:', problem); setUsersError('Elenco utenti non disponibile: ' + problem) }
      else { setUsersError(''); setUsers(data?.users || []) }
    } else {
      const { data, error } = await supabase.from('profiles').select('id,nome,cognome,email,telefono,attivo').order('cognome')
      if (error) console.error('Errore caricamento profili:', error)
      setUsers((data || []) as AdminUser[])
    }
    setUsersLoading(false)
  }, [enteId, manage])

  useEffect(() => {
    if (!enteId) return
    void reloadUsers()
    void (async () => {
      const [e, b] = await Promise.all([
        supabase.from('enti').select('id,denominazione').order('denominazione'),
        supabase.from('edifici').select('id,codice_edificio,denominazione').eq('ente_id', enteId).order('denominazione'),
      ])
      if (e.error) console.error('Errore caricamento enti:', e.error)
      if (b.error) console.error('Errore caricamento edifici:', b.error)
      setEntities((e.data || []) as EntityOption[])
      setBuildings((b.data || []) as BuildingOption[])
    })()
  }, [enteId, reloadUsers])

  const renameEntity = useCallback((id: string, denominazione: string) => {
    setEntities((prev) => prev.map((x) => (x.id === id ? { ...x, denominazione } : x)))
  }, [])

  return { access, enteId, manage, superadmin, users, usersLoading, usersError, entities, buildings, reloadUsers, renameEntity }
}
