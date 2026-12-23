import { BarChart3, Building2, GraduationCap, History, KeyRound, LayoutGrid, MapPinned, ShieldCheck, SlidersHorizontal, UserCog, Users, Wrench, type LucideIcon } from 'lucide-react'

export type SectionId =
  | 'panoramica' | 'ente' | 'dashboard'
  | 'utenti' | 'privilegi-ruolo' | 'privilegi-utente' | 'permessi-edificio'
  | 'impianti' | 'ambiti' | 'scuole'
  | 'registro' | 'sistema'

export type AdminSection = {
  id: SectionId
  label: string
  description: string
  icon: LucideIcon
  /** true: solo superadmin e admin_ente. */
  manageOnly: boolean
}

export const OVERVIEW: AdminSection = {
  id: 'panoramica', label: 'Panoramica', icon: LayoutGrid, manageOnly: false,
  description: 'Tutte le aree di configurazione dell’ente in un colpo d’occhio.',
}

/** Gruppi e sottosezioni, nell'ordine del menu interno. L'id è anche l'indirizzo: #/amministrazione/<id>. */
export const SECTION_GROUPS: { title: string; sections: AdminSection[] }[] = [
  {
    title: 'Ente',
    sections: [
      { id: 'ente', label: 'Anagrafica ente', icon: Building2, manageOnly: true, description: 'Dati identificativi, recapiti, logo e colori dell’interfaccia.' },
      { id: 'dashboard', label: 'Dashboard della Home', icon: BarChart3, manageOnly: false, description: 'Ordine e visibilità dei riquadri nella pagina iniziale.' },
    ],
  },
  {
    title: 'Utenti e accessi',
    sections: [
      { id: 'utenti', label: 'Utenti e ruoli', icon: Users, manageOnly: true, description: 'Account, ruoli assegnati e verifica in due passaggi.' },
      { id: 'privilegi-ruolo', label: 'Privilegi per ruolo', icon: ShieldCheck, manageOnly: true, description: 'Operazioni consentite e voci di menu visibili per ogni tipologia di utente.' },
      { id: 'privilegi-utente', label: 'Privilegi per utente', icon: UserCog, manageOnly: true, description: 'Eccezioni per un singolo utente rispetto al suo ruolo.' },
      { id: 'permessi-edificio', label: 'Permessi per edificio', icon: MapPinned, manageOnly: true, description: 'Modifica ed eliminazione limitate a edifici specifici.' },
    ],
  },
  {
    title: 'Cataloghi',
    sections: [
      { id: 'impianti', label: 'Tipologie di impianto', icon: Wrench, manageOnly: true, description: 'Tipi di impianto disponibili nel censimento e negli alert.' },
      { id: 'ambiti', label: 'Ambiti delle richieste', icon: SlidersHorizontal, manageOnly: false, description: 'Categorie per classificare le richieste di intervento.' },
    ],
  },
  {
    title: 'Portale Scuola',
    sections: [
      { id: 'scuole', label: 'Scuole e delegati', icon: GraduationCap, manageOnly: true, description: 'Istituti, edifici associati, dirigenti e delegati.' },
    ],
  },
  {
    title: 'Controllo',
    sections: [
      { id: 'registro', label: 'Registro modifiche', icon: History, manageOnly: true, description: 'Ultime operazioni effettuate sul sistema.' },
      { id: 'sistema', label: 'Accesso e sistema', icon: KeyRound, manageOnly: false, description: 'Ruoli dell’account in uso e accesso con Microsoft.' },
    ],
  },
]

