// Ruoli e risorse delle matrici dei privilegi (tabella permessi_ruoli).

/** Ruoli assegnabili dall'amministrazione. Il superadmin ha sempre accesso completo. */
export const managedRoles = ['admin_ente', 'rup', 'tecnico', 'amministrativo', 'direttore_lavori', 'auditor', 'consultatore', 'manutentore', 'siservizi']

/** Risorse con privilegi operativi (visualizza, inserisci, modifica, elimina, documenti). */
export const permissionResources: [string, string][] = [
  ['edifici', 'Edifici'],
  ['impianti', 'Impianti (esclusi antincendio)'],
  ['fascicoli', 'Fascicoli'],
  ['interventi', 'Lavori e servizi'],
  ['richieste', 'Richieste di intervento'],
  ['manutenzioni', 'Manutenzioni (escluse antincendio)'],
  ['antincendio', 'Impianti antincendio'],
  ['antincendio_manutenzioni', 'Controlli e documenti antincendio'],
  ['energia', 'Efficientamento energetico'],
]

/** Voci del menu laterale: la visibilità dipende da can_view. */
export const menuResources: [string, string][] = [
  ['dashboard', 'Dashboard'],
  ['edifici', 'Edifici'],
  ['richieste', 'Richieste di intervento'],
  ['interventi', 'Lavori e servizi'],
  ['fascicoli', 'Fascicoli'],
  ['report', 'Report'],
  ['manutenzioni', 'Manutenzioni'],
  ['antincendio', 'Impianti antincendio'],
  ['energia', 'Efficientamento energetico'],
  ['amministrazione', 'Amministrazione'],
  ['import_impianti', 'Importazione impianti'],
]

export type PermissionField = 'can_view' | 'can_create' | 'can_update' | 'can_delete' | 'can_documents'

export const permissionFields: [PermissionField, string][] = [
  ['can_view', 'Visualizza'],
  ['can_create', 'Inserisci'],
  ['can_update', 'Modifica'],
  ['can_delete', 'Elimina'],
  ['can_documents', 'Documenti'],
]
