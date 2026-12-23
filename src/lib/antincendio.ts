// Presìdi antincendio: la regola coincide con private.risorsa_impianto nel database,
// che applica i privilegi 'antincendio' e 'antincendio_manutenzioni'.
export const isFireType = (tipo: string | null | undefined): boolean => {
  const t = String(tipo || '').toLowerCase()
  return t.startsWith('antincendio') || t === 'rilevazione_incendi'
}

// Stesso criterio come filtro PostgREST su impianti_manutentivi.
export const FIRE_FILTER = 'tipo.like.antincendio*,tipo.eq.rilevazione_incendi'

const DAY = 86400000
/** Giorni che mancano a una data (negativi se è passata), null se assente. */
export function daysUntil(value: string | null | undefined): number | null {
  if (!value) return null
  const now = new Date()
  return Math.round((Date.parse(value.slice(0, 10)) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / DAY)
}
