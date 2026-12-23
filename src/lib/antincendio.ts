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

/** Caratteristica con le matricole dei singoli estintori o idranti di un presidio. */
export const SERIALS_CODE = 'ELENCO_MATRICOLE'
export type SerialRow = { matricola: string; posizione: string }

// Il valore salvato ha una riga per elemento: matricola, tabulazione, posizione.
export const parseSerials = (value: string | null | undefined): SerialRow[] =>
  value ? value.split('\n').map((line) => { const [matricola, ...rest] = line.split('\t'); return { matricola, posizione: rest.join(' ') } }) : []
export const formatSerials = (rows: SerialRow[]): string => rows.map((r) => r.matricola + '\t' + r.posizione).join('\n')
/** Elenco da salvare: senza spazi superflui e senza righe vuote. */
export const cleanSerials = (value: string): string =>
  formatSerials(parseSerials(value).map((r) => ({ matricola: r.matricola.trim(), posizione: r.posizione.trim() })).filter((r) => r.matricola || r.posizione))
