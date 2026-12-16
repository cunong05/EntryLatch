// Low stock warning and reorder suggestion. Simulation with stated
// assumptions, not a forecast claim.
// Formula: daysUntilEmpty = qtyRemaining / dailyRate (null when rate is 0).
// need = max(0, ceil(dailyRate * coverDays) - qtyRemaining).
// suggestedQty = ceil(need / packSize) * packSize.
export function reorderSuggestion(item, coverDays = 14, warnDays = 7) {
  const daysUntilEmpty = item.dailyRate > 0 ? item.qtyRemaining / item.dailyRate : null;
  const need = Math.max(0, Math.ceil(item.dailyRate * coverDays) - item.qtyRemaining);
  const suggestedQty = need === 0 ? 0 : Math.ceil(need / item.packSize) * item.packSize;
  return { itemLabel: item.itemLabel, qtyRemaining: item.qtyRemaining,
    dailyRate: item.dailyRate, packSize: item.packSize, coverDays,
    daysUntilEmpty, lowStock: daysUntilEmpty !== null && daysUntilEmpty <= warnDays,
    need, suggestedQty, simulation: true };
}
export const reorderAll = (catalog, coverDays = 14) =>
  catalog.map(i => reorderSuggestion(i, coverDays)).filter(r => r.lowStock);
