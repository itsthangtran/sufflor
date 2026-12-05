// Inventory report slicer: narrows stock levels by warehouse.
export type StockRow = { sku: string; warehouse: string; onHand: number }

export function sliceByWarehouse(rows: StockRow[], warehouses: string[]): StockRow[] {
  return warehouses.length === 0 ? rows : rows.filter((r) => warehouses.includes(r.warehouse))
}
