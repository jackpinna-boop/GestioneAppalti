// Regole e indicatori della sezione Efficientamento energetico (nessun accesso al database).
import { daysUntil } from './antincendio'

export type Building = { id: string; codice_edificio: string; denominazione: string; superficie: number | null }
export type EnergySystem = { id: string; edificio_id: string; tipo: string; denominazione: string; stato: string; data_prossima_manutenzione: string | null; data_prossimo_controllo_periodico: string | null; [key: string]: any }
export type Supply = { id: string; edificio_id: string; vettore: string; codice: string; denominazione: string | null; fornitore: string | null; numero_contratto: string | null; potenza_impegnata_kw: number | null; data_inizio: string | null; data_scadenza: string | null; attiva: boolean; note: string | null }
export type Consumption = { id: string; fornitura_id: string; periodo: string; quantita: number; costo: number | null; stimato: boolean; numero_fattura: string | null; note: string | null }
export type Production = { id: string; impianto_id: string; periodo: string; prodotta_kwh: number; autoconsumata_kwh: number; immessa_kwh: number; note: string | null }
export type Performance = { id: string; edificio_id: string; tipo: 'ape' | 'diagnosi'; data: string; data_scadenza: string | null; codice: string | null; classe: string | null; ep_gl_nren: number | null; tecnico: string | null; interventi_consigliati: string | null; risparmio_stimato_kwh: number | null; investimento_stimato: number | null; nome_file: string | null; storage_path: string | null; note: string | null }
export type Incentive = { id: string; edificio_id: string; intervento_id: string | null; titolo: string; meccanismo: string; stato: string; codice_pratica: string | null; importo_richiesto: number | null; importo_concesso: number | null; importo_erogato: number | null; data_presentazione: string | null; data_ammissione: string | null; termine_presentazione: string | null; termine_avvio_lavori: string | null; data_avvio_lavori: string | null; termine_fine_lavori: string | null; data_fine_lavori: string | null; note: string | null }
export type Initiative = { id: string; edificio_id: string | null; tipo: string; denominazione: string; stato: string; data_avvio: string | null; beneficio_annuo: number | null; beneficio_unita: string | null; descrizione: string | null }
export type Parameter = { id: string; vettore: string; kwh_per_unita: number | null; kgco2_per_unita: number | null; fonte: string | null }

export type EnergyData = {
  buildings: Building[]
  types: any[]
  attributes: any[]
  systems: EnergySystem[]
  /** Caratteristiche per impianto, indicizzate per codice. */
  values: Map<string, Record<string, string>>
  /** Potenza complessiva (kW) delle matricole vigenti degli impianti termici. */
  thermalPower: Map<string, number>
  supplies: Supply[]
  consumption: Consumption[]
  production: Production[]
  performance: Performance[]
  incentives: Incentive[]
  initiatives: Initiative[]
  parameters: Parameter[]
}

export type Option = { value: string; label: string }
export const CARRIERS: (Option & { unit: string; code: string })[] = [
  { value: 'energia_elettrica', label: 'Energia elettrica', unit: 'kWh', code: 'POD' },
  { value: 'gas_naturale', label: 'Gas naturale', unit: 'Smc', code: 'PDR' },
  { value: 'gasolio', label: 'Gasolio', unit: 'l', code: 'Codice' },
  { value: 'gpl', label: 'GPL', unit: 'l', code: 'Codice' },
  { value: 'teleriscaldamento', label: 'Teleriscaldamento', unit: 'kWh', code: 'Codice utenza' },
  { value: 'biomassa', label: 'Biomassa', unit: 'kg', code: 'Codice' },
  { value: 'acqua', label: 'Acqua', unit: 'm³', code: 'Codice utenza' },
]
const METERED = ['energia_elettrica', 'gas_naturale', 'teleriscaldamento']
export const MECHANISMS: Option[] = [
  { value: 'conto_termico', label: 'Conto Termico' },
  { value: 'autoconsumo_diffuso', label: 'Autoconsumo diffuso e comunità energetiche' },
  { value: 'fondi_europei', label: 'Fondi europei' },
  { value: 'fondi_statali', label: 'Fondi statali' },
  { value: 'fondi_regionali', label: 'Fondi regionali' },
  { value: 'altro', label: 'Altro' },
]
export const INCENTIVE_STATES: Option[] = [
  { value: 'da_presentare', label: 'Da presentare' },
  { value: 'presentata', label: 'Presentata' },
  { value: 'ammessa', label: 'Ammessa' },
  { value: 'in_erogazione', label: 'In erogazione' },
  { value: 'conclusa', label: 'Conclusa' },
  { value: 'respinta', label: 'Respinta' },
  { value: 'decaduta', label: 'Decaduta' },
]
export const INITIATIVE_TYPES: Option[] = [
  { value: 'comunita_energetica', label: 'Comunità energetica' },
  { value: 'mobilita_elettrica', label: 'Mobilità elettrica' },
  { value: 'recupero_acqua', label: 'Recupero e risparmio dell’acqua' },
  { value: 'verde', label: 'Verde e suolo' },
  { value: 'altro', label: 'Altro' },
]
export const INITIATIVE_STATES: Option[] = [
  { value: 'proposta', label: 'Proposta' },
  { value: 'in_corso', label: 'In corso' },
  { value: 'attiva', label: 'Attiva' },
  { value: 'conclusa', label: 'Conclusa' },
  { value: 'annullata', label: 'Annullata' },
]
export const ENERGY_CLASSES = ['A4', 'A3', 'A2', 'A1', 'B', 'C', 'D', 'E', 'F', 'G']
export const labelOf = (list: Option[], value: string | null | undefined) => list.find((x) => x.value === value)?.label || value || '—'
export const carrier = (value: string) => CARRIERS.find((x) => x.value === value)

export const number = (n: number | null | undefined, digits = 0) => (n === null || n === undefined ? '—' : new Intl.NumberFormat('it-IT', { maximumFractionDigits: digits, useGrouping: 'always' as unknown as boolean }).format(n))
const MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre']
export const monthNames = MONTHS
/** "2026-03-01" diventa "marzo 2026". */
export const monthLabel = (period: string) => `${MONTHS[Number(period.slice(5, 7)) - 1] || ''} ${period.slice(0, 4)}`

/** Aggiunge mesi a una data; a fine mese resta sull'ultimo giorno disponibile. */
export function addMonths(value: string, months: number): string {
  const [y, m, d] = value.slice(0, 10).split('-').map(Number)
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate()
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10)
}

const toNumber = (v: any): number | null => {
  if (v === null || v === undefined || v === '') return null
  const n = Number(String(v).replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

// ---------------------------------------------------------------------------
// Scadenze
// ---------------------------------------------------------------------------
export type Deadline = {
  id: string
  /** 'manutenzione' ripete le date della scheda impianto; 'legge', 'contratto' e 'incentivo' nascono qui. */
  kind: 'manutenzione' | 'legge' | 'contratto' | 'incentivo'
  edificio_id: string
  impianto_id?: string
  title: string
  subject: string
  /** null quando manca un dato: in questo caso `missing` dice quale. */
  due: string | null
  missing?: string
  rule: string
}

const DPR74 = 'DPR 74/2013, allegato A'
const FGAS = 'Reg. UE 2024/573, art. 5'

/** Controllo di efficienza dei generatori: mesi tra un controllo e l'altro, null se non dovuto. */
export function boilerInterval(fuel: string, kw: number): number | null {
  if (kw <= 10) return null
  if (fuel === 'Teleriscaldamento') return 48
  if (fuel === 'Gas naturale' || fuel === 'GPL') return kw < 100 ? 48 : 24
  return kw < 100 ? 24 : 12
}
/** Pompe di calore e climatizzatori a compressione di vapore ad azionamento elettrico. */
export const coolingInterval = (kw: number): number | null => (kw <= 12 ? null : kw < 100 ? 48 : 24)
/** Controllo delle perdite in base alla carica in tonnellate di CO₂ equivalente. */
export function leakInterval(tons: number, sealed: boolean, detector: boolean): number | null {
  if (tons < 5 || (sealed && tons < 10)) return null
  return (tons < 50 ? 12 : tons < 500 ? 6 : 3) * (detector ? 2 : 1)
}

export function deadlines(data: EnergyData): Deadline[] {
  const out: Deadline[] = []
  const typeOf = new Map(data.types.map((t) => [String(t.codice).toLowerCase(), t]))

  for (const s of data.systems) {
    if (s.stato === 'in_dismissione' || typeOf.get(s.tipo)?.gestione_scadenze === false) continue
    const v = data.values.get(s.id) || {}
    const push = (key: string, d: Pick<Deadline, 'kind' | 'title' | 'due' | 'rule'> & { missing?: string }) =>
      out.push({ id: `${s.id}:${key}`, edificio_id: s.edificio_id, impianto_id: s.id, subject: s.denominazione, ...d })
    const legal = (key: string, title: string, rule: string, months: number | null, last: string | undefined, lastLabel: string) => {
      if (months === null) return
      push(key, last ? { kind: 'legge', title, rule, due: addMonths(last, months) } : { kind: 'legge', title, rule, due: null, missing: lastLabel })
    }

    if (s.data_prossima_manutenzione) push('manutenzione', { kind: 'manutenzione', title: 'Manutenzione', due: s.data_prossima_manutenzione, rule: 'Data indicata nella scheda' })
    if (s.data_prossimo_controllo_periodico) push('periodico', { kind: 'manutenzione', title: 'Controllo periodico', due: s.data_prossimo_controllo_periodico, rule: 'Data indicata nella scheda' })

    if (s.tipo === 'termico') {
      const title = 'Controllo di efficienza energetica'
      const kw = data.thermalPower.get(s.id) ?? null
      const missing = [!v.COMBUSTIBILE && 'combustibile', kw === null && 'potenza delle matricole vigenti'].filter(Boolean).join(' e ')
      if (missing) push('efficienza', { kind: 'legge', title, rule: DPR74, due: null, missing })
      else legal('efficienza', title, DPR74, boilerInterval(v.COMBUSTIBILE, kw as number), v.DATA_ULTIMO_CONTROLLO_EFFICIENZA, 'data dell’ultimo controllo di efficienza')
    }

    if (s.tipo === 'pompa_di_calore' || s.tipo === 'condizionamento_climatizzazione') {
      const title = 'Controllo di efficienza energetica'
      const kw = Math.max(toNumber(v.POTENZA_TERMICA_NOMINALE) ?? -1, toNumber(v.POTENZA_FRIGORIFERA) ?? -1)
      if (kw < 0) push('efficienza', { kind: 'legge', title, rule: DPR74, due: null, missing: s.tipo === 'pompa_di_calore' ? 'potenza termica nominale' : 'potenza frigorifera' })
      else legal('efficienza', title, DPR74, coolingInterval(kw), v.DATA_ULTIMO_CONTROLLO_EFFICIENZA, 'data dell’ultimo controllo di efficienza')
      const tons = toNumber(v.CARICA_CO2EQ)
      if (tons === null) push('perdite', { kind: 'legge', title: 'Controllo perdite di gas', rule: FGAS, due: null, missing: 'carica di gas in CO₂ equivalente' })
      else legal('perdite', 'Controllo perdite di gas', FGAS, leakInterval(tons, v.ERMETICO === 'true', v.RILEVATORE_PERDITE === 'true'), v.DATA_ULTIMO_CONTROLLO_PERDITE, 'data dell’ultimo controllo perdite')
    }

    if (s.tipo === 'fotovoltaico') {
      const kw = toNumber(v.POTENZA_INSTALLATA) ?? toNumber(v.POTENZA_PICCO)
      const spi = { title: 'Verifica della protezione di interfaccia', rule: 'CEI 0-21 e CEI 0-16, delibera ARERA 786/2016' }
      if (kw === null) push('spi', { kind: 'legge', ...spi, due: null, missing: 'potenza installata' })
      else if (kw > 11.08) {
        if (!v.TIPO_SPI) push('spi', { kind: 'legge', ...spi, due: null, missing: 'tipo di protezione di interfaccia' })
        else if (!v.TIPO_SPI.startsWith('Integrata')) legal('spi', spi.title, spi.rule, 60, v.DATA_ULTIMA_VERIFICA_SPI || v.DATA_ENTRATA_ESERCIZIO, 'data dell’ultima verifica o di entrata in esercizio')
      }
      if (kw !== null && kw > 20 && v.REGIME_GSE !== 'Cessione totale') {
        const last = v.DATA_ULTIMA_DICHIARAZIONE_DOGANE
        push('dogane', { kind: 'legge', title: 'Dichiarazione annuale alle Dogane', rule: 'Entro il 31 marzo, impianti oltre 20 kW in autoconsumo', due: last ? `${Number(last.slice(0, 4)) + 1}-03-31` : null, missing: last ? undefined : 'data dell’ultima dichiarazione' })
      }
    }
  }

  for (const p of latestCertificates(data.performance).values()) {
    out.push({ id: `ape:${p.id}`, kind: 'legge', edificio_id: p.edificio_id, title: 'Rinnovo dell’APE', subject: p.classe ? `Attestato in classe ${p.classe}` : 'Attestato di prestazione energetica', due: p.data_scadenza || addMonths(p.data, 120), rule: 'D.Lgs. 192/2005: validità massima 10 anni' })
  }
  for (const f of data.supplies) {
    if (f.attiva && f.data_scadenza) out.push({ id: `fornitura:${f.id}`, kind: 'contratto', edificio_id: f.edificio_id, title: 'Scadenza del contratto di fornitura', subject: `${labelOf(CARRIERS, f.vettore)} ${f.codice}`, due: f.data_scadenza, rule: f.fornitore || 'Contratto di fornitura' })
  }
  for (const i of data.incentives) {
    if (['conclusa', 'respinta', 'decaduta'].includes(i.stato)) continue
    const add = (key: string, title: string, due: string | null, done: boolean) => {
      if (due && !done) out.push({ id: `incentivo:${i.id}:${key}`, kind: 'incentivo', edificio_id: i.edificio_id, title, subject: i.titolo, due, rule: labelOf(MECHANISMS, i.meccanismo) })
    }
    add('presentazione', 'Presentazione della domanda', i.termine_presentazione, i.stato !== 'da_presentare')
    add('avvio', 'Avvio dei lavori', i.termine_avvio_lavori, !!i.data_avvio_lavori)
    add('fine', 'Fine dei lavori', i.termine_fine_lavori, !!i.data_fine_lavori)
  }
  return out.sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999') || a.subject.localeCompare(b.subject, 'it'))
}

export const isDue = (d: Deadline, within: number) => {
  const days = daysUntil(d.due)
  return days !== null && days <= within
}

/** Ultimo APE di ogni edificio: i precedenti restano nello storico. */
export function latestCertificates(rows: Performance[]): Map<string, Performance> {
  const map = new Map<string, Performance>()
  for (const p of rows) if (p.tipo === 'ape' && (map.get(p.edificio_id)?.data || '') < p.data) map.set(p.edificio_id, p)
  return map
}

// ---------------------------------------------------------------------------
// Indicatori
// ---------------------------------------------------------------------------
export type BuildingMetrics = {
  building: Building
  /** Energia acquistata più quella rinnovabile usata sul posto. */
  kwh: number
  selfConsumed: number
  produced: number
  perSquareMeter: number | null
  cost: number
  co2: number
  co2Avoided: number
  water: number
  /** Mesi con dati sul totale atteso dalle forniture a contatore dell'edificio. */
  months: number
  expectedMonths: number
}
export type Metrics = {
  rows: BuildingMetrics[]
  monthly: number[]
  kwh: number
  perSquareMeter: number | null
  renewableShare: number | null
  co2: number
  co2Avoided: number
  cost: number
  /** Vettori con consumi ma senza fattore: esclusi dai totali. */
  missingEnergy: string[]
  missingCo2: string[]
}

export function yearsWithData(data: EnergyData): number[] {
  const years = new Set([...data.consumption, ...data.production].map((x) => Number(x.periodo.slice(0, 4))))
  return [...years].sort((a, b) => b - a)
}

export function metrics(data: EnergyData, year: number, buildingId = 'all'): Metrics {
  const param = new Map(data.parameters.map((p) => [p.vettore, p]))
  const factor = (vettore: string, key: 'kwh_per_unita' | 'kgco2_per_unita') => toNumber(param.get(vettore)?.[key])
  const supplyOf = new Map(data.supplies.map((s) => [s.id, s]))
  const systemOf = new Map(data.systems.map((s) => [s.id, s]))
  const missingEnergy = new Set<string>()
  const missingCo2 = new Set<string>()
  const monthly = Array<number>(12).fill(0)
  const months = new Map<string, Set<string>>()
  const rows = new Map<string, BuildingMetrics>()
  for (const b of data.buildings) {
    if (buildingId === 'all' || b.id === buildingId) rows.set(b.id, { building: b, kwh: 0, selfConsumed: 0, produced: 0, perSquareMeter: null, cost: 0, co2: 0, co2Avoided: 0, water: 0, months: 0, expectedMonths: 0 })
  }
  const inYear = (p: string) => p.slice(0, 4) === String(year)

  for (const c of data.consumption) {
    const supply = supplyOf.get(c.fornitura_id)
    const row = supply && rows.get(supply.edificio_id)
    if (!supply || !row || !inYear(c.periodo)) continue
    const quantity = Number(c.quantita)
    row.cost += Number(c.costo || 0)
    if (supply.vettore === 'acqua') { row.water += quantity; continue }
    if (!months.has(supply.id)) months.set(supply.id, new Set())
    months.get(supply.id)!.add(c.periodo)
    const kwh = factor(supply.vettore, 'kwh_per_unita')
    if (kwh === null) missingEnergy.add(supply.vettore)
    else { row.kwh += quantity * kwh; monthly[Number(c.periodo.slice(5, 7)) - 1] += quantity * kwh }
    const co2 = factor(supply.vettore, 'kgco2_per_unita')
    if (co2 === null) missingCo2.add(supply.vettore)
    else row.co2 += quantity * co2
  }
  // Solo le forniture a contatore hanno un dato al mese: gasolio, GPL e biomassa arrivano a consegne.
  for (const supply of data.supplies) {
    const row = rows.get(supply.edificio_id)
    if (!row || !METERED.includes(supply.vettore) || !(supply.attiva || months.has(supply.id))) continue
    row.months += months.get(supply.id)?.size || 0
    row.expectedMonths += 12
  }

  const electricity = factor('energia_elettrica', 'kgco2_per_unita')
  const gasCo2 = factor('gas_naturale', 'kgco2_per_unita')
  const gasKwh = factor('gas_naturale', 'kwh_per_unita')
  for (const p of data.production) {
    const system = systemOf.get(p.impianto_id)
    const row = system && rows.get(system.edificio_id)
    if (!system || !row || !inYear(p.periodo)) continue
    const self = Number(p.autoconsumata_kwh)
    row.produced += Number(p.prodotta_kwh)
    row.selfConsumed += self
    row.kwh += self
    monthly[Number(p.periodo.slice(5, 7)) - 1] += self
    // Il solare termico sostituisce calore prodotto a gas, il fotovoltaico energia della rete.
    const saved = system.tipo === 'solare_termico' ? (gasCo2 !== null && gasKwh ? gasCo2 / gasKwh : null) : electricity
    if (saved !== null) row.co2Avoided += Number(p.prodotta_kwh) * saved
  }

  const list = [...rows.values()]
  for (const r of list) if (r.kwh > 0 && Number(r.building.superficie) > 0) r.perSquareMeter = r.kwh / Number(r.building.superficie)
  const sum = (pick: (r: BuildingMetrics) => number) => list.reduce((t, r) => t + pick(r), 0)
  const measured = list.filter((r) => r.perSquareMeter !== null)
  const area = measured.reduce((t, r) => t + Number(r.building.superficie), 0)
  const kwh = sum((r) => r.kwh)
  return {
    rows: list, monthly, kwh,
    perSquareMeter: area ? measured.reduce((t, r) => t + r.kwh, 0) / area : null,
    renewableShare: kwh > 0 ? sum((r) => r.selfConsumed) / kwh : null,
    co2: sum((r) => r.co2), co2Avoided: sum((r) => r.co2Avoided), cost: sum((r) => r.cost),
    missingEnergy: [...missingEnergy], missingCo2: [...missingCo2],
  }
}

// ---------------------------------------------------------------------------
// Importazione dei consumi
// ---------------------------------------------------------------------------
/** Numeri scritti all'italiana ("1.234,56") o all'inglese ("1234.56"); undefined se non leggibile. */
export function parseNumber(value: any): number | null | undefined {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined
  let s = String(value).replace(/[\s€\u00a0]/g, '')
  if (!s) return null
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.')
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '')
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : undefined
}

/** Mese di competenza come primo giorno del mese: accetta 01/2026, 2026-01, 31/01/2026, gennaio 2026, gen-26 e date di Excel. */
export function parsePeriod(value: any): string | null {
  const build = (y: number, m: number) => (y >= 2000 && y <= 2100 && m >= 1 && m <= 12 ? `${y}-${String(m).padStart(2, '0')}-01` : null)
  if (typeof value === 'number') {
    if (value < 30000 || value > 80000) return null
    const d = new Date(Math.round((value - 25569) * 86400000))
    return build(d.getUTCFullYear(), d.getUTCMonth() + 1)
  }
  const s = String(value ?? '').trim().toLowerCase()
  let m = /^(\d{4})[-/.](\d{1,2})(?:[-/.]\d{1,2})?$/.exec(s)
  if (m) return build(Number(m[1]), Number(m[2]))
  m = /^(?:\d{1,2}[-/.])?(\d{1,2})[-/.](\d{4})$/.exec(s)
  if (m) return build(Number(m[2]), Number(m[1]))
  m = /^([a-z]{3,})\.?[\s\-/]*(\d{4}|\d{2})$/.exec(s)
  if (m) {
    const name = m[1]
    const month = MONTHS.findIndex((x) => x.startsWith(name))
    return month < 0 ? null : build(Number(m[2]) + (m[2].length === 2 ? 2000 : 0), month + 1)
  }
  return null
}
