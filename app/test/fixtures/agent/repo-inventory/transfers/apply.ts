// Applies an approved transfer in one transaction: moves units out of the source and into the target warehouse.
import { check, type Transfer } from './transfer'

export async function applyTransfer(tx: { run: (sql: string, args: unknown[]) => Promise<void> }, t: Transfer, approved: boolean): Promise<void> {
  if (check(t) === 'needs-approval' && !approved) throw new Error('approval required')
  await tx.run('UPDATE stock SET on_hand = on_hand - $1 WHERE sku = $2 AND warehouse = $3', [t.units, t.sku, t.from])
  await tx.run('UPDATE stock SET on_hand = on_hand + $1 WHERE sku = $2 AND warehouse = $3', [t.units, t.sku, t.to])
}
