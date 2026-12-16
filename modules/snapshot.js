// Daily snapshot hash, byte identical to the shared schema reference:
// rows {batchId, qtyRemaining, qtySold} sorted by batchId ascending,
// compact JSON with sorted keys, sha256 hex. Proves the record was not
// changed after anchoring, not that the original record was correct.
export function canonicalSnapshot(rows) {
  const sorted = [...rows].sort((a, b) => a.batchId - b.batchId)
    .map(r => ({ batchId: r.batchId, qtyRemaining: r.qtyRemaining, qtySold: r.qtySold }));
  return JSON.stringify(sorted);
}
// Browser and Node 19+ both expose WebCrypto subtle.digest.
export async function snapshotHash(rows) {
  const bytes = new TextEncoder().encode(canonicalSnapshot(rows));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
}
export async function verifySnapshot(rows, expectedHash) {
  return (await snapshotHash(rows)) === expectedHash;
}

// Final integrated daily snapshot (angle A decision): one canonical byte
// format combining angle C rows with angle B day anchor and ledger.
// Day is the UTC calendar day, YYYY-MM-DD. Object keys are emitted in
// sorted order, rows sorted by batchId, ledger in write order, compact
// JSON, sha256 hex. The hash detects changes after anchoring; it does
// not prove the first record was correct.
export function canonicalDailySnapshot(day, rows, ledger) {
  const sortedRows = [...rows].sort((a, b) => a.batchId - b.batchId)
    .map((r) => ({ batchId: r.batchId, qtyRemaining: r.qtyRemaining, qtySold: r.qtySold }));
  const entries = ledger.map((e) => ({ batchId: e.batchId, id: e.id, qty: e.qty, total: e.total }));
  return JSON.stringify({ day, ledger: entries, rows: sortedRows });
}
export async function dailySnapshotHash(day, rows, ledger) {
  const bytes = new TextEncoder().encode(canonicalDailySnapshot(day, rows, ledger));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
