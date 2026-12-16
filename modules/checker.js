// Stock and arithmetic gate plus the confirmation queue. A sale is never
// written silently: accepted events wait in the queue, high anomalies are
// held, and only an explicit confirm produces a ledger instruction.
import { parseSale, extractStatedTotal } from "./parser.js";
import { checkAnomalies, hasHigh } from "./anomaly.js";

export function proposeSale(raw, catalog, history = []) {
  const event = parseSale(raw, catalog);
  if (event.status !== "accepted") return { ...event, gateStatus: event.status, forward: false };
  const item = catalog.find(i => i.batchId === event.batchId);
  const expectedTotal = event.qty * event.unitPrice;
  const statedTotal = extractStatedTotal(raw);
  const anomalies = checkAnomalies(event, item, history);
  const result = { ...event, statedTotal, expectedTotal, anomalies,
    supplierShare: event.qty * item.unitCost,
    shopMargin: expectedTotal - event.qty * item.unitCost };
  if (statedTotal !== null && statedTotal !== expectedTotal)
    return { ...result, gateStatus: "held_total_mismatch", forward: false,
      detail: `stated total ${statedTotal} does not equal qty x unitPrice ${expectedTotal}` };
  if (hasHigh(anomalies))
    return { ...result, gateStatus: "held_anomaly", forward: false };
  return { ...result, gateStatus: "awaiting_confirmation", forward: false };
}

export class ConfirmationQueue {
  constructor() { this.items = []; this.seq = 0; }
  enqueue(proposal) {
    const entry = { queueId: `q${++this.seq}`, batchId: proposal.batchId,
      event: proposal, anomalies: proposal.anomalies ?? [],
      gateStatus: proposal.gateStatus, forward: false };
    this.items.push(entry); return entry;
  }
  // FIFO, never LIFO. Held entries cannot be confirmed into the ledger.
  confirm(queueId) {
    const entry = this.items.find(i => i.queueId === queueId);
    if (!entry) return { ok: false, reason: "unknown queueId" };
    if (entry.gateStatus !== "awaiting_confirmation")
      return { ok: false, reason: `cannot confirm ${entry.gateStatus}` };
    entry.gateStatus = "confirmed"; entry.forward = true;
    const e = entry.event;
    return { ok: true, ledgerInstruction: { action: "writeLedger", batchId: e.batchId,
      itemLabel: e.itemLabel, qty: e.qty, unitPrice: e.unitPrice,
      total: e.expectedTotal, supplierShare: e.supplierShare, shopMargin: e.shopMargin } };
  }
  reject(queueId) {
    const entry = this.items.find(i => i.queueId === queueId);
    if (!entry) return { ok: false, reason: "unknown queueId" };
    entry.gateStatus = "rejected_by_owner"; entry.forward = false;
    return { ok: true };
  }
}
