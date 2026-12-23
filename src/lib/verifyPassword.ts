import { createClient } from '@supabase/supabase-js'
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './config'
import { supabase } from './supabase'

/**
 * Verifica la password dell'utente connesso. Restituisce un messaggio di errore, oppure null se è corretta.
 * Usa un client separato e senza persistenza: un nuovo accesso sul client principale
 * sostituirebbe la sessione corrente e farebbe perdere la verifica in due passaggi (aal2).
 */
export async function verifyPassword(password: string): Promise<string | null> {
  const { data } = await supabase.auth.getSession()
  const user = data.session?.user
  if (!user?.email) return 'Sessione scaduta. Accedi di nuovo e riprova.'

  const verifier = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'verifica-password' },
  })
  const { data: check, error } = await verifier.auth.signInWithPassword({ email: user.email, password })
  if (error) {
    if (/invalid login credentials/i.test(error.message)) return 'Password non corretta.'
    if (/rate limit|too many requests/i.test(error.message)) return 'Troppi tentativi. Attendi qualche minuto e riprova.'
    if (/fetch|network/i.test(error.message)) return 'Impossibile contattare il server. Verifica la connessione e riprova.'
    return 'Verifica della password non riuscita: ' + error.message
  }
  // Chiude solo la sessione temporanea appena creata, non quella in uso.
  await verifier.auth.signOut({ scope: 'local' }).catch(() => {})
  return check.user?.id === user.id ? null : 'Password non corretta.'
}
