const PAGE = 1000

/** Legge tutte le righe: l'API ne restituisce al massimo 1000 per richiesta. */
export async function fetchAll(build: (from: number, to: number) => PromiseLike<{ data: any[] | null; error: any }>): Promise<{ rows: any[]; error: any }> {
  const rows: any[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1)
    if (error) return { rows, error }
    rows.push(...(data || []))
    if ((data || []).length < PAGE) return { rows, error: null }
  }
}
