import { supabase } from './supabase'
import { fetchAll } from './fetchAll'
import type { EnergyData, EnergySystem } from './energia'

const CHUNK = 100
/** Legge righe collegate a un elenco di id, a gruppi per non superare la lunghezza dell'indirizzo. */
async function fetchByIds(ids: string[], build: (chunk: string[], from: number, to: number) => PromiseLike<{ data: any[] | null; error: any }>) {
  const chunks: string[][] = []
  for (let i = 0; i < ids.length; i += CHUNK) chunks.push(ids.slice(i, i + CHUNK))
  const parts = await Promise.all(chunks.map((c) => fetchAll((x, y) => build(c, x, y))))
  return { rows: parts.flatMap((p) => p.rows), error: parts.find((p) => p.error)?.error || null }
}

/** Dati della sezione energia. Con `history: false` salta consumi e produzione, inutili per le sole scadenze. */
export async function loadEnergy(enteId: string, { history = true }: { history?: boolean } = {}): Promise<{ data: EnergyData; error: string }> {
  const own = (table: string, order: string, ascending = true) => fetchAll((x, y) => supabase.from(table).select('*').eq('ente_id', enteId).order(order, { ascending }).order('id').range(x, y))
  const none = Promise.resolve({ rows: [] as any[], error: null as any })
  const types = await supabase.from('tipologie_impianto').select('*').eq('ente_id', enteId).eq('ambito_energia', true).order('ordinamento').order('denominazione')
  const codes = (types.data || []).map((t: any) => String(t.codice).toLowerCase())
  const typeIds = (types.data || []).map((t: any) => t.id)
  const [buildings, attributes, systems, supplies, consumption, production, performance, incentives, initiatives, parameters] = await Promise.all([
    fetchAll((x, y) => supabase.from('edifici').select('id,codice_edificio,denominazione,superficie').eq('ente_id', enteId).order('denominazione').order('id').range(x, y)),
    typeIds.length ? supabase.from('attributi_tipologia_impianto').select('*').eq('attivo', true).in('tipologia_id', typeIds).order('ordine') : Promise.resolve({ data: [] as any[], error: null }),
    codes.length ? fetchAll((x, y) => supabase.from('impianti_manutentivi').select('*').eq('ente_id', enteId).in('tipo', codes).order('denominazione').order('id').range(x, y)) : none,
    own('energia_forniture', 'codice'),
    history ? own('energia_consumi', 'periodo', false) : none,
    history ? own('energia_produzione', 'periodo', false) : none,
    own('energia_prestazioni', 'data', false),
    own('energia_incentivi', 'created_at', false),
    own('energia_iniziative', 'denominazione'),
    own('energia_parametri', 'vettore'),
  ])
  const ids = systems.rows.map((s) => s.id as string)
  const thermalIds = systems.rows.filter((s) => s.tipo === 'termico').map((s) => s.id as string)
  const [values, registry] = await Promise.all([
    fetchByIds(ids, (c, x, y) => supabase.from('valori_attributi_impianto').select('impianto_id,attributo_id,valore').in('impianto_id', c).order('impianto_id').order('attributo_id').range(x, y)),
    fetchByIds(thermalIds, (c, x, y) => supabase.from('impianti_termici_matricole').select('impianto_id,potenza_kw,vigente').in('impianto_id', c).eq('vigente', true).order('id').range(x, y)),
  ])

  const attributeCode = new Map((attributes.data || []).map((a: any) => [a.id, a.codice as string]))
  const bySystem = new Map<string, Record<string, string>>()
  for (const v of values.rows) {
    const code = attributeCode.get(v.attributo_id)
    if (!code || v.valore === null || v.valore === '') continue
    bySystem.set(v.impianto_id, { ...bySystem.get(v.impianto_id), [code]: v.valore === 'on' ? 'true' : String(v.valore) })
  }
  const thermalPower = new Map<string, number>()
  for (const r of registry.rows) if (r.potenza_kw !== null) thermalPower.set(r.impianto_id, (thermalPower.get(r.impianto_id) || 0) + Number(r.potenza_kw))

  const error = [types, buildings, attributes, systems, supplies, consumption, production, performance, incentives, initiatives, parameters, values, registry].find((r) => r.error)?.error
  return {
    error: error ? 'Alcuni dati non sono stati caricati: ' + error.message : '',
    data: {
      buildings: buildings.rows, types: types.data || [], attributes: attributes.data || [], systems: systems.rows as EnergySystem[], values: bySystem, thermalPower,
      supplies: supplies.rows, consumption: consumption.rows, production: production.rows, performance: performance.rows,
      incentives: incentives.rows, initiatives: initiatives.rows, parameters: parameters.rows,
    },
  }
}
