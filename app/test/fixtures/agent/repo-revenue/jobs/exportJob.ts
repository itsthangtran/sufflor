// Nightly CSV export of the revenue table to S3. Runs at 02:00 UTC, writes 5000 rows per chunk, gives up above 1,000,000 rows.
export const EXPORT_CRON = '0 2 * * *'
export const CHUNK_ROWS = 5000
export const MAX_ROWS = 1_000_000
export const EXPORT_BUCKET = 'acme-revenue-exports'

export function chunks<T>(rows: T[]): T[][] {
  if (rows.length > MAX_ROWS) throw new Error(`export too large: ${rows.length} rows`)
  const out: T[][] = []
  for (let i = 0; i < rows.length; i += CHUNK_ROWS) out.push(rows.slice(i, i + CHUNK_ROWS))
  return out
}
