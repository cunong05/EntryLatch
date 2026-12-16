// Deterministic bilingual sale parser. No LLM, no guessing: unclear input
// is rejected or sent to review with a stated reason.
// Confidence: 0.95 explicit verb+qty+price, 0.90 verb+qty, 0.75 qty assumed 1.
// Accepted threshold is 0.75. Below that, status is needs_review or rejected.
const VERBS = ["jual","terjual","laku","sold","sell","sale"];
export const ACCEPT_THRESHOLD = 0.75;

function findItem(text, catalog) {
  let best = null;
  for (const item of catalog)
    for (const alias of item.aliases)
      if (text.includes(alias) && (!best || alias.length > best.alias.length))
        best = { item, alias };
  return best;
}

export function parseSale(raw, catalog) {
  const text = " " + String(raw).toLowerCase().replace(/\s+/g, " ").trim() + " ";
  const found = findItem(text, catalog);
  if (!found) return { status: "rejected", reason: "unknown item", sourceText: raw };
  const verb = VERBS.some(v => text.includes(" " + v + " ") || text.includes(" " + v + ":"));
  if (!verb) return { status: "needs_review", reason: "no sale verb", itemLabel: found.item.itemLabel, sourceText: raw };
  const priceMatch = text.match(/@\s*(\d[\d.]*)/) || text.match(/\brp\s*(\d[\d.]*)/);
  const unitPrice = priceMatch ? parseInt(priceMatch[1].replace(/\./g, ""), 10) : null;
  let rest = priceMatch ? text.replace(priceMatch[0], " ") : text;
  rest = rest.replace(/(?:total|=)\s*(?:rp\s*)?\d[\d.]*/, " ");
  const nums = (rest.match(/\d+/g) || []).map(Number).filter(n => n > 0);
  // Numbers inside the matched alias (for example 5kg, 1L) are not quantities.
  const aliasNums = (found.alias.match(/\d+/g) || []).map(Number);
  const qtyNums = nums.filter(n => !aliasNums.includes(n));
  if (qtyNums.length > 1)
    return { status: "needs_review", reason: "multiple quantities", itemLabel: found.item.itemLabel, sourceText: raw };
  const qty = qtyNums.length === 1 ? qtyNums[0] : 1;
  const confidence = unitPrice !== null && qtyNums.length === 1 ? 0.95
    : qtyNums.length === 1 ? 0.90 : 0.75;
  return {
    status: confidence >= ACCEPT_THRESHOLD ? "accepted" : "needs_review",
    eventType: "sale", batchId: found.item.batchId, itemLabel: found.item.itemLabel,
    qty, unitPrice: unitPrice ?? found.item.unitPrice,
    statedTotal: null, confidence, sourceText: raw,
  };
}

// A stated total in the message, for example "total 10000" or "= 10000".
export function extractStatedTotal(raw) {
  const m = String(raw).toLowerCase().match(/(?:total|=)\s*(?:rp\s*)?(\d[\d.]*)/);
  return m ? parseInt(m[1].replace(/\./g, ""), 10) : null;
}
