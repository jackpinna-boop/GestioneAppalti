import { useState, type FormEvent } from 'react'
import { FunctionsHttpError } from '@supabase/supabase-js'
import { KeyRound, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { roleLabel } from '../../lib/labels'
import { confirmDelete } from '../../ConfirmDelete'
import Modal from '../../Modal'
import { notify } from '../../Notifications'
import { managedRoles } from '../permissions'
import { EmptyState, Panel, TableWrap } from '../ui'
import { userName, type AdminData, type AdminUser } from '../useAdminData'
import './access.css'

type EditingUser = AdminUser & { ente_id: string; ruolo: string }
type StateFilter = '' | 'attivi' | 'disabilitati' | 'senza-mfa'

const NO_ROLE = '__nessuno__'
const EMPTY_ASSIGNMENT = { user_id: '', ente_id: '', ruolo: 'tecnico' }

/** Messaggio restituito dalla edge function, se presente, altrimenti quello generico. */
async function functionErrorMessage(error: Error): Promise<string> {
  if (error instanceof FunctionsHttpError) {
    try {
      const body = await error.context.json()
      return body?.error || body?.message || error.message
    } catch {
      return error.message
    }
  }
  return error.message
}

async function callAdminUsers(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('admin-users', { body })
  if (error) throw new Error(await functionErrorMessage(error))
  if (data?.error) throw new Error(data.error)
  return data
}

function matchesState(u: AdminUser, state: StateFilter): boolean {
  if (state === 'attivi') return !!u.attivo
  if (state === 'disabilitati') return !u.attivo
  if (state === 'senza-mfa') return u.mfa_attiva === false
  return true
}

function matchesRole(u: AdminUser, role: string): boolean {
  if (!role) return true
  if (role === NO_ROLE) return !u.roles?.length
  return !!u.roles?.some((r) => r.ruolo === role)
}

function matchesText(u: AdminUser, text: string): boolean {
  const haystack = [u.nome, u.cognome, u.nome, u.email].filter(Boolean).join(' ').toLowerCase()
  return text.toLowerCase().split(/\s+/).every((word) => haystack.includes(word))
}

export default function UsersSection({ data }: { data: AdminData }) {
  const { access, enteId, superadmin, users, usersLoading, usersError, entities, reloadUsers } = data
  const currentUserId = access[0]?.user_id
  const assignableRoles = superadmin ? ['superadmin', ...managedRoles] : managedRoles

  const [text, setText] = useState('')
  const [role, setRole] = useState('')
  const [state, setState] = useState<StateFilter>('')

  const [userModal, setUserModal] = useState(false)
  const [editingUser, setEditingUser] = useState<EditingUser | null>(null)
  const [userSaving, setUserSaving] = useState(false)
  const [mfaResetUser, setMfaResetUser] = useState<AdminUser | null>(null)
  const [mfaResetting, setMfaResetting] = useState(false)
  const [assignment, setAssignment] = useState(EMPTY_ASSIGNMENT)
  const [assigning, setAssigning] = useState(false)

  const visibleUsers = users.filter((u) => matchesText(u, text.trim()) && matchesRole(u, role) && matchesState(u, state))
  const filtered = !!(text.trim() || role || state)
  const presentRoles = users.flatMap((u) => u.roles || []).map((r) => r.ruolo)
  const roleOptions = [...new Set([...assignableRoles, ...presentRoles])]

  const resetFilters = () => {
    setText('')
    setRole('')
    setState('')
  }

  const openNewUser = () => {
    setEditingUser(null)
    setUserModal(true)
  }

  // I ruoli scolastici si gestiscono altrove: qui si propone il primo ruolo gestionale.
  const openEditUser = (u: AdminUser) => {
    const managed = u.roles?.find((x) => !['dirigente_scolastico', 'delegato_scolastico'].includes(x.ruolo))
    const reference = managed || u.roles?.[0]
    setEditingUser({ ...u, ente_id: reference?.ente_id || enteId, ruolo: managed?.ruolo || '' })
    setUserModal(true)
  }

  const closeUserModal = () => {
    if (userSaving) return
    setUserModal(false)
    setEditingUser(null)
  }

  const saveUser = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const payload = {
      action: editingUser ? 'update' : 'create',
      user_id: editingUser?.id,
      nome: String(f.get('nome') || '').trim(),
      cognome: String(f.get('cognome') || '').trim(),
      email: String(f.get('email') || '').trim(),
      telefono: String(f.get('telefono') || '').trim(),
      password: String(f.get('password') || ''),
      ente_id: String(f.get('ente_id') || ''),
      ruolo: String(f.get('ruolo') || (editingUser ? '' : 'tecnico')),
      attivo: f.get('attivo') === 'on',
    }
    if (!editingUser && !payload.password) {
      notify('Per un nuovo utente la password è obbligatoria (minimo 8 caratteri).', 'error')
      return
    }
    setUserSaving(true)
    try {
      await callAdminUsers(payload)
      setUserModal(false)
      setEditingUser(null)
      notify(editingUser ? 'Utente modificato correttamente.' : 'Utente creato correttamente.', 'success')
      await reloadUsers()
    } catch (err) {
      console.error('Errore gestione utente:', err)
      notify('Operazione non riuscita: ' + ((err as Error)?.message || String(err)), 'error')
    } finally {
      setUserSaving(false)
    }
  }

  const removeUser = async (u: AdminUser) => {
    const confirmed = await confirmDelete('Eliminare definitivamente l\'utente "' + (u.email || '') + '"? L\'operazione elimina anche le associazioni applicative dell\'utente.')
    if (!confirmed) return
    try {
      await callAdminUsers({ action: 'delete', user_id: u.id, ente_id: u.roles?.[0]?.ente_id || enteId })
      notify('Utente eliminato correttamente.', 'success')
      await reloadUsers()
    } catch (err) {
      notify('Eliminazione non riuscita: ' + ((err as Error)?.message || 'errore'), 'error')
    }
  }

  const resetUserMfa = async () => {
    const u = mfaResetUser
    if (!u) return
    setMfaResetting(true)
    try {
      const result = await callAdminUsers({
        action: 'mfa_reset',
        user_id: u.id,
        ente_id: u.roles?.find((r) => r.ente_id === enteId)?.ente_id || u.roles?.[0]?.ente_id || enteId,
      })
      setMfaResetUser(null)
      notify('Verifica in due passaggi azzerata per ' + (u.email || 'l\'utente') + (result?.fattori_rimossi === 0 ? ' (non era configurata).' : '.'), 'success')
      await reloadUsers()
    } catch (err) {
      notify('Azzeramento non riuscito: ' + ((err as Error)?.message || String(err)), 'error')
    } finally {
      setMfaResetting(false)
    }
  }

  const assignRole = async (e: FormEvent) => {
    e.preventDefault()
    if (!assignment.user_id || !assignment.ente_id || !assignment.ruolo) {
      notify('Compila Utente, Ente e Ruolo.', 'error')
      return
    }
    setAssigning(true)
    try {
      const { error } = await supabase.from('user_roles').upsert(assignment, { onConflict: 'user_id,ente_id,ruolo' })
      if (error) {
        console.error('Errore assegnazione ruolo:', error)
        notify('Errore assegnazione ruolo: ' + error.message, 'error')
        return
      }
      notify('Ruolo assegnato correttamente.', 'success')
      setAssignment(EMPTY_ASSIGNMENT)
      await reloadUsers()
    } finally {
      setAssigning(false)
    }
  }

  const userRow = (u: AdminUser) => {
    const isCurrent = u.id === currentUserId
    return (
      <tr key={u.id}>
        <td><strong>{[u.cognome, u.nome].filter(Boolean).join(' ') || '—'}</strong></td>
        <td className="access-email">{u.email || '—'}</td>
        <td>
          {u.roles?.length
            ? u.roles.map((r, i) => (
              <div className="access-role-item" key={i}>
                <span className="badge blue">{roleLabel(r.ruolo)}</span>
                {r.ente && <span className="table-sub">{r.ente}</span>}
              </div>
            ))
            : '—'}
        </td>
        <td>
          <span className={'badge ' + (u.attivo ? 'green' : 'red')}>{u.attivo ? 'Attivo' : 'Disabilitato'}</span>
          {u.mfa_attiva != null && <span className="table-sub">Verifica in due passaggi: {u.mfa_attiva ? 'attiva' : 'non configurata'}</span>}
        </td>
        <td>{u.last_sign_in_at ? new Date(u.last_sign_in_at).toLocaleString('it-IT') : 'Mai'}</td>
        <td>
          <div className="access-actions">
            <button type="button" className="icon-btn dark-icon" title="Modifica utente" aria-label={'Modifica utente ' + (u.email || '')} onClick={() => openEditUser(u)}><Pencil size={16} aria-hidden="true" /></button>
            {!isCurrent && (
              <>
                <button type="button" className="icon-btn dark-icon" title="Azzera verifica in due passaggi" aria-label={'Azzera verifica in due passaggi di ' + (u.email || 'utente')} onClick={() => setMfaResetUser(u)}><KeyRound size={16} aria-hidden="true" /></button>
                <button type="button" className="icon-btn dark-icon" title="Elimina utente" aria-label={'Elimina utente ' + (u.email || '')} onClick={() => void removeUser(u)}><Trash2 size={16} aria-hidden="true" /></button>
              </>
            )}
          </div>
        </td>
      </tr>
    )
  }

  const userList = () => {
    if (usersLoading) return <div className="loader" role="status" aria-label="Caricamento utenti"><span></span><span></span><span></span></div>
    if (!users.length) return usersError ? null : <EmptyState title="Nessun utente registrato" text="Crea il primo utente applicativo." />
    if (!visibleUsers.length) return <EmptyState title="Nessun utente trovato" text="Modifica la ricerca o i filtri." />
    return (
      <TableWrap label="Utenti registrati">
        <table className="access-users">
          <thead>
            <tr>
              <th scope="col">Utente</th>
              <th scope="col">E-mail</th>
              <th scope="col">Ruolo / ente</th>
              <th scope="col">Stato</th>
              <th scope="col">Ultimo accesso</th>
              <th scope="col">Azioni</th>
            </tr>
          </thead>
          <tbody>{visibleUsers.map(userRow)}</tbody>
        </table>
      </TableWrap>
    )
  }

  return (
    <>
      <Panel
        id="admin-utenti"
        flush
        title="Utenti registrati"
        description="Elenco degli utenti autenticati e dei rispettivi ruoli applicativi."
        actions={<button type="button" className="btn primary" onClick={openNewUser}><Plus size={17} aria-hidden="true" /> Nuovo utente</button>}
      >
        {usersError && <div className="notice warning" role="alert">{usersError}</div>}
        <div className="access-filters">
          <label className="access-field access-field-search">Cerca
            <span className="search">
              <Search size={16} aria-hidden="true" />
              <input type="search" value={text} placeholder="Nome o e-mail" onChange={(e) => setText(e.target.value)} />
            </span>
          </label>
          <label className="access-field">Filtra per ruolo
            <select value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="">Tutti i ruoli</option>
              {roleOptions.map((r) => <option key={r} value={r}>{roleLabel(r)}</option>)}
              <option value={NO_ROLE}>Nessun ruolo</option>
            </select>
          </label>
          <label className="access-field">Filtra per stato
            <select value={state} onChange={(e) => setState(e.target.value as StateFilter)}>
              <option value="">Tutti</option>
              <option value="attivi">Attivi</option>
              <option value="disabilitati">Disabilitati</option>
              <option value="senza-mfa">Senza verifica in due passaggi</option>
            </select>
          </label>
        </div>
        <div className="access-count">
          <span role="status">{usersLoading ? 'Caricamento…' : `${visibleUsers.length} di ${users.length} utenti`}</span>
          {filtered && <button type="button" className="btn small" onClick={resetFilters}>Azzera filtri</button>}
        </div>
        {userList()}
      </Panel>

      <Panel id="admin-ruoli" title="Assegna ruolo" description="Aggiunge un ruolo a un utente esistente. Disponibile a superadmin e amministratori dell’ente.">
        <form className="form-grid access-form" onSubmit={assignRole}>
          <label className="span-2">Utente
            <select value={assignment.user_id} onChange={(e) => setAssignment({ ...assignment, user_id: e.target.value })} required>
              <option value="">Seleziona…</option>
              {users.map((u) => <option key={u.id} value={u.id}>{userName(u)} — {u.email || u.id}</option>)}
            </select>
          </label>
          <label>Ente
            <select value={assignment.ente_id} onChange={(e) => setAssignment({ ...assignment, ente_id: e.target.value })} required>
              <option value="">Seleziona…</option>
              {entities.map((x) => <option key={x.id} value={x.id}>{x.denominazione}</option>)}
            </select>
          </label>
          <label>Ruolo
            <select value={assignment.ruolo} onChange={(e) => setAssignment({ ...assignment, ruolo: e.target.value })}>
              {assignableRoles.map((r) => <option key={r} value={r}>{roleLabel(r)}</option>)}
            </select>
          </label>
          <div className="form-actions span-2">
            <button className="btn primary" disabled={assigning}>{assigning ? 'Salvataggio…' : 'Salva ruolo'}</button>
          </div>
        </form>
      </Panel>

      {mfaResetUser && (
        <Modal title="Azzera verifica in due passaggi" close={() => { if (!mfaResetting) setMfaResetUser(null) }}>
          <p>Verrà eliminata l’app di autenticazione associata all’account di <b>{userName(mfaResetUser)}</b> ({mfaResetUser.email}), ad esempio dopo un cambio di telefono.</p>
          <p>Al prossimo accesso, dopo e-mail e password, l’utente dovrà registrare di nuovo l’app di autenticazione inquadrando un nuovo codice QR. Procedi solo dopo averne verificato l’identità. L’operazione è registrata nel registro modifiche.</p>
          <div className="form-actions">
            <button type="button" className="btn secondary" disabled={mfaResetting} onClick={() => setMfaResetUser(null)}>Annulla</button>
            <button type="button" className="btn danger" disabled={mfaResetting} onClick={() => void resetUserMfa()}>{mfaResetting ? 'Azzeramento…' : 'Azzera verifica'}</button>
          </div>
        </Modal>
      )}

      {userModal && (
        <Modal title={editingUser ? 'Modifica utente' : 'Nuovo utente'} close={closeUserModal}>
          <form className="form-grid access-form" onSubmit={saveUser}>
            <label>Nome<input name="nome" defaultValue={editingUser?.nome || ''} /></label>
            <label>Cognome<input name="cognome" defaultValue={editingUser?.cognome || ''} /></label>
            <label className="span-2">E-mail<input name="email" type="email" defaultValue={editingUser?.email || ''} required /></label>
            <label>Telefono<input name="telefono" defaultValue={editingUser?.telefono || ''} /></label>
            <label>Password<input name="password" type="password" autoComplete="new-password" placeholder={editingUser ? 'Lascia vuoto per non modificarla' : 'Minimo 8 caratteri'} minLength={8} required={!editingUser} /></label>
            <label>Ente
              <select name="ente_id" defaultValue={editingUser?.ente_id || enteId} required>
                {entities.map((x) => <option key={x.id} value={x.id}>{x.denominazione}</option>)}
              </select>
            </label>
            <label>Ruolo
              <select name="ruolo" defaultValue={editingUser ? editingUser.ruolo : 'tecnico'}>
                {editingUser && <option value="">— nessun ruolo gestionale —</option>}
                {assignableRoles.map((r) => <option key={r} value={r}>{roleLabel(r)}</option>)}
              </select>
            </label>
            <label className="checkbox-label span-2"><input name="attivo" type="checkbox" defaultChecked={editingUser ? editingUser.attivo !== false : true} /> Utente attivo</label>
            <div className="form-actions span-2">
              <button type="button" className="btn secondary" disabled={userSaving} onClick={closeUserModal}>Annulla</button>
              <button className="btn primary" disabled={userSaving}>{userSaving ? 'Salvataggio…' : editingUser ? 'Salva modifiche' : 'Crea utente'}</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}
