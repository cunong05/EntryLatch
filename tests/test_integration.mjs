// EntryLatch integration tests: angle B flow adapted to the final angle C
// catalog, run against the same ShopPage methods the UI and agent actions
// call. Run: node tests/test_integration.mjs
import { ShopPage } from "../script.js";

let passed = 0;
let failed = 0;
function check(name, condition, extra = "") {
  if (condition) { passed += 1; console.log(`PASS ${name}`); }
  else { failed += 1; console.log(`FAIL ${name} ${extra}`); }
}

// Correct sale: propose changes nothing, confirm writes once.
{
  const page = new ShopPage();
  const before = page.readStock().stock.find((i) => i.batchId === 0);
  const result = page.proposeSale("sold 3 coffee sachet, total 4500, thanks");
  check("correct sale proposed", result.ok && result.proposal.gateStatus === "awaiting_confirmation");
  check("correct sale totals", result.proposal.expectedTotal === 4500
    && result.proposal.supplierShare === 3600 && result.proposal.shopMargin === 900);
  check("proposal changes no stock or ledger",
    page.readStock().stock.find((i) => i.batchId === 0).qtyRemaining === before.qtyRemaining
    && page.ledger.length === 0);
  const stale = page.writeLedger({ queueId: result.proposal.queueId, expectedVersion: 0 });
  check("stale version refused", stale.ok === false && page.ledger.length === 0);
  const written = page.writeLedger({ queueId: result.proposal.queueId, expectedVersion: result.version });
  check("confirm writes ledger", written.ok && written.ledgerEntry.total === 4500 && written.ledgerEntry.stockAfter === 37);
  check("stock after confirm", page.readStock().stock.find((i) => i.batchId === 0).qtyRemaining === 37);
  const again = page.writeLedger({ queueId: result.proposal.queueId, expectedVersion: page.version });
  check("double confirm refused", again.ok === false && page.ledger.length === 1);
}

// Wrong total: held with both numbers, human fix, then confirm.
{
  const page = new ShopPage();
  const result = page.proposeSale("sold 2 sugar, total 25000");
  check("wrong total held", result.proposal.gateStatus === "held_total_mismatch");
  check("both totals shown", result.proposal.statedTotal === 25000 && result.proposal.expectedTotal === 32000);
  const blocked = page.writeLedger({ queueId: result.proposal.queueId, expectedVersion: result.version });
  check("held proposal cannot write", blocked.ok === false && page.ledger.length === 0);
  const fixed = page.fixTotal(result.proposal.queueId);
  check("human fix awaits confirmation", fixed.ok && fixed.proposal.gateStatus === "awaiting_confirmation"
    && page.ledger.length === 0);
  const written = page.writeLedger({ queueId: result.proposal.queueId, expectedVersion: fixed.version });
  check("fixed sale writes 32000", written.ok && written.ledgerEntry.total === 32000 && written.ledgerEntry.stockAfter === 6);
}

// Over stock and out of stock: held, never confirmable.
{
  const page = new ShopPage();
  const over = page.proposeSale("sold 100 coffee sachet");
  check("over stock held", over.proposal.gateStatus === "held_anomaly"
    && over.proposal.anomalies.some((a) => a.rule === "sale_exceeds_stock" && a.severity === "high"));
  const milk = page.proposeSale("sold 1 uht milk");
  check("out of stock held", milk.proposal.gateStatus === "held_anomaly");
  check("no ledger from held sales", page.ledger.length === 0);
}

// Reject: no ledger, stock unchanged, confirm after reject refused.
{
  const page = new ShopPage();
  const result = page.proposeSale("sold 2 eggs");
  const rejected = page.rejectProposal(result.proposal.queueId);
  check("reject ok", rejected.ok && page.ledger.length === 0);
  check("stock unchanged after reject",
    page.readStock().stock.find((i) => i.batchId === 5).qtyRemaining === 30);
  const after = page.writeLedger({ queueId: result.proposal.queueId, expectedVersion: page.version });
  check("confirm after reject refused", after.ok === false);
}

// Medium anomaly is visible to the confirmer and still confirmable.
{
  const page = new ShopPage();
  const result = page.proposeSale("sold 15 coffee sachet");
  check("spike is medium warning", result.proposal.gateStatus === "awaiting_confirmation"
    && result.proposal.anomalies.some((a) => a.rule === "sales_spike" && a.severity === "medium"));
}

// Decimal quantity is never guessed.
{
  const page = new ShopPage();
  const result = page.proposeSale("sold 1.5 coffee sachet");
  check("decimal quantity needs review", result.proposal.gateStatus === "needs_review" && page.ledger.length === 0);
}

// Reorder simulation follows warnDays 7 and coverDays 14.
{
  const page = new ShopPage();
  const low = page.readStock().lowStock;
  check("low stock list", JSON.stringify(low.map((r) => r.itemLabel))
    === JSON.stringify(["Fried Instant Noodles", "UHT Milk", "Chicken Eggs"]));
  const milk = low.find((r) => r.itemLabel === "UHT Milk");
  check("milk reorder 30", milk.daysUntilEmpty === 0 && milk.need === 28 && milk.suggestedQty === 30);
}

// Snapshot: canonical bytes and hash, independently recomputed in the
// test evidence with Python hashlib over the same bytes.
{
  const page = new ShopPage();
  const result = page.proposeSale("sold 3 coffee sachet, total 4500, thanks");
  page.writeLedger({ queueId: result.proposal.queueId, expectedVersion: result.version });
  const day = "2026-12-17";
  const canonical = page.canonicalSnapshot(day);
  const expected = '{"day":"2026-12-17","ledger":[{"batchId":0,"id":"LED-001","qty":3,"total":4500}],"rows":[{"batchId":0,"qtyRemaining":37,"qtySold":13},{"batchId":1,"qtyRemaining":25,"qtySold":15},{"batchId":2,"qtyRemaining":8,"qtySold":2},{"batchId":3,"qtyRemaining":5,"qtySold":1},{"batchId":4,"qtyRemaining":0,"qtySold":24},{"batchId":5,"qtyRemaining":30,"qtySold":20},{"batchId":6,"qtyRemaining":6,"qtySold":4},{"batchId":7,"qtyRemaining":18,"qtySold":6}]}';
  check("canonical snapshot bytes", canonical === expected, canonical);
  const hash = await page.snapshotHash(day);
  console.log(`snapshot canonical: ${canonical}`);
  console.log(`snapshot sha256: ${hash}`);
  check("snapshot hash is sha256 hex", /^[0-9a-f]{64}$/.test(hash));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
