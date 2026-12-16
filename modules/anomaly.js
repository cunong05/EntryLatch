// Anomaly rules. Severity high means the event is held and never forwarded
// to the ledger. Each rule returns null when it does not fire.
export function checkAnomalies(event, item, history = []) {
  const out = [];
  if (event.qty > item.qtyRemaining)
    out.push({ rule: "sale_exceeds_stock", severity: "high",
      detail: `qty ${event.qty} exceeds qtyRemaining ${item.qtyRemaining}` });
  if (item.qtyRemaining - event.qty < 0)
    out.push({ rule: "negative_remaining", severity: "high",
      detail: `remaining would be ${item.qtyRemaining - event.qty}` });
  const avgDaily = item.dailyRate || 0;
  if (event.qty >= 10 && avgDaily > 0 && event.qty > 3 * avgDaily)
    out.push({ rule: "sales_spike", severity: "medium",
      detail: `qty ${event.qty} is over 3x daily rate ${avgDaily}` });
  if (event.unitPrice !== item.unitPrice) {
    const ratio = event.unitPrice / item.unitPrice;
    if (ratio < 0.8 || ratio > 1.25)
      out.push({ rule: "price_deviation", severity: "high",
        detail: `unitPrice ${event.unitPrice} vs catalog ${item.unitPrice}` });
  }
  const unknownRepeats = history.filter(h => h.status === "rejected").length;
  if (unknownRepeats >= 3)
    out.push({ rule: "repeated_unknown_item", severity: "medium",
      detail: `${unknownRepeats} rejected unknown items in history` });
  return out;
}
export const hasHigh = anomalies => anomalies.some(a => a.severity === "high");
