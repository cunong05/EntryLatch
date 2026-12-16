import { CATALOG } from "../modules/catalog.js";
import { parseSale } from "../modules/parser.js";
import { proposeSale, ConfirmationQueue } from "../modules/checker.js";
import { reorderSuggestion, reorderAll } from "../modules/reorder.js";
import { canonicalSnapshot, snapshotHash, verifySnapshot } from "../modules/snapshot.js";

let pass = 0, fail = 0;
const eq = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok ? "" : ` got=${JSON.stringify(got)} want=${JSON.stringify(want)}`}`);
  ok ? pass++ : fail++;
};

// Parser, English, deterministic
let e = parseSale("sold 3 coffee sachet", CATALOG);
eq("verb qty", [e.status, e.itemLabel, e.qty, e.confidence], ["accepted", "Coffee Sachet", 3, 0.9]);
e = parseSale("sold fried instant noodles 5 pcs @3500", CATALOG);
eq("qty price", [e.status, e.qty, e.unitPrice, e.confidence], ["accepted", 5, 3500, 0.95]);
e = parseSale("sold 2 uht milk", CATALOG);
eq("milk verb qty", [e.status, e.itemLabel, e.qty], ["accepted", "UHT Milk", 2]);
e = parseSale("sell 3 coffee sachet @1500", CATALOG);
eq("coffee qty price", [e.status, e.qty, e.unitPrice], ["accepted", 3, 1500]);
e = parseSale("sold coffee", CATALOG);
eq("qty assumed 1 at threshold", [e.status, e.qty, e.confidence], ["accepted", 1, 0.75]);
e = parseSale("sold 2 mystery item", CATALOG);
eq("unknown rejected", e.status, "rejected");
e = parseSale("coffee sachet 3", CATALOG);
eq("no verb review", e.status, "needs_review");
e = parseSale("sold 2 3 coffee", CATALOG);
eq("multiple qty review", e.status, "needs_review");
e = parseSale("sold 1 rice 5kg", CATALOG);
eq("alias number not qty", [e.itemLabel, e.qty], ["Rice 5kg", 1]);

// Checker gate
let p = proposeSale("sold 3 coffee sachet", CATALOG);
eq("normal awaits confirmation", [p.gateStatus, p.expectedTotal, p.supplierShare, p.shopMargin, p.forward],
  ["awaiting_confirmation", 4500, 3600, 900, false]);
p = proposeSale("sold 100 coffee sachet", CATALOG);
eq("exceeds stock held", p.gateStatus, "held_anomaly");
eq("exceeds stock rule", p.anomalies[0].rule, "sale_exceeds_stock");
p = proposeSale("sold 3 coffee sachet total 10000", CATALOG);
eq("total mismatch held", p.gateStatus, "held_total_mismatch");
eq("total mismatch shows both", [p.statedTotal, p.expectedTotal], [10000, 4500]);
p = proposeSale("sold 3 coffee sachet total 4500", CATALOG);
eq("total match passes", p.gateStatus, "awaiting_confirmation");
p = proposeSale("sold 2 coffee @500", CATALOG);
eq("price deviation held", p.gateStatus, "held_anomaly");

// Confirmation queue, FIFO, held cannot confirm
const q = new ConfirmationQueue();
const a = q.enqueue(proposeSale("sold 3 coffee sachet", CATALOG));
const b = q.enqueue(proposeSale("sold 100 coffee sachet", CATALOG));
eq("queue ids fifo", [a.queueId, b.queueId], ["q1", "q2"]);
eq("held confirm refused", q.confirm("q2").ok, false);
const c = q.confirm("q1");
eq("confirm writes ledger instruction", [c.ok, c.ledgerInstruction.action, c.ledgerInstruction.total],
  [true, "writeLedger", 4500]);
eq("unknown queue refused", q.confirm("q99").ok, false);

// Reorder, simulation labeled
const milk = CATALOG.find(i => i.itemLabel === "UHT Milk");
const r = reorderSuggestion(milk);
eq("milk reorder", [r.daysUntilEmpty, r.need, r.suggestedQty, r.lowStock, r.simulation],
  [0, 28, 30, true, true]);
eq("low stock list", reorderAll(CATALOG).map(x => x.itemLabel),
  ["Fried Instant Noodles", "UHT Milk", "Chicken Eggs"]);

// Snapshot hash, verified example from the shared schema
const rows = [{ batchId: 1, qtyRemaining: 25, qtySold: 5 }, { batchId: 0, qtyRemaining: 10, qtySold: 0 }];
eq("canonical bytes", canonicalSnapshot(rows),
  '[{"batchId":0,"qtyRemaining":10,"qtySold":0},{"batchId":1,"qtyRemaining":25,"qtySold":5}]');
const h = await snapshotHash(rows);
eq("sha256 verified example", h, "1e7afc710e9903f76933ac68488499c83960e8550ed5522ad3d842864940d8a1");
eq("verify true", await verifySnapshot(rows, h), true);
eq("tamper false", await verifySnapshot([{ batchId: 0, qtyRemaining: 9, qtySold: 0 }, rows[0]], h), false);
eq("order does not matter", await snapshotHash([...rows].reverse()), h);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
