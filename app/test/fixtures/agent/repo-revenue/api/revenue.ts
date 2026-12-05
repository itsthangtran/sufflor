// Revenue API: reads revenue rows from the warehouse. Region filtering happens here, in the query.
export type RevenueRow = { date: string; product: string; region: string; amount: number }

export type Db = { query: (sql: string, args: unknown[]) => Promise<RevenueRow[]> }

export async function fetchRevenue(db: Db, region?: string): Promise<RevenueRow[]> {
  const where = region ? 'WHERE region = $1' : ''
  return db.query(`SELECT date, product, region, amount FROM revenue ${where}`, region ? [region] : [])
}
