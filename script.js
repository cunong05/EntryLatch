// EntryLatch page state and operations. The manual UI and the agent
// actions call these same methods, so one set of gate rules applies.
// Synthetic demo data only. State lives in page memory; reload resets it.
import { CATALOG } from "./modules/catalog.js";
import { proposeSale as gatePropose, ConfirmationQueue } from "./modules/checker.js";
import { reorderAll } from "./modules/reorder.js";
import { canonicalDailySnapshot, dailySnapshotHash } from "./modules/snapshot.js";

const clone = (value) => JSON.parse(JSON.stringify(value));

export class ShopPage {
  constructor() {
    this.catalog = clone(CATALOG);
    this.queue = new ConfirmationQueue();
    this.ledger = [];
    this.history = [];
    this.version = 0;
    this.lastMessage = "";
  }

  catalogIds() {
    return this.catalog.map((item) => item.batchId);
  }

  readCatalog() {
    return {
      synthetic: true,
      currency: "IDR integer units (synthetic)",
      items: this.catalog.map((item) => ({
        batchId: item.batchId,
        itemLabel: item.itemLabel,
        aliases: item.aliases,
        unitPrice: item.unitPrice,
        qtyRemaining: item.qtyRemaining,
        qtySold: item.qtySold,
      })),
      version: this.version,
    };
  }

  readStock() {
    return {
      synthetic: true,
      stock: this.catalog.map((item) => ({
        batchId: item.batchId,
        itemLabel: item.itemLabel,
        qtyRemaining: item.qtyRemaining,
        qtySold: item.qtySold,
      })),
      lowStock: reorderAll(this.catalog, 14),
      reorderRule: "warnDays 7, coverDays 14, simulation only",
      version: this.version,
    };
  }

  getState() {
    return {
      synthetic: true,
      version: this.version,
      catalog: this.readCatalog().items,
      queue: this.queue.items.map((entry) => this.publicEntry(entry)),
      ledger: clone(this.ledger),
      lowStock: reorderAll(this.catalog, 14),
    };
  }

  publicEntry(entry) {
    const e = entry.event;
    return {
      queueId: entry.queueId,
      batchId: entry.batchId,
      itemLabel: e.itemLabel ?? null,
      qty: e.qty ?? null,
      unitPrice: e.unitPrice ?? null,
      statedTotal: e.statedTotal ?? null,
      expectedTotal: e.expectedTotal ?? null,
      supplierShare: e.supplierShare ?? null,
      shopMargin: e.shopMargin ?? null,
      gateStatus: entry.gateStatus,
      anomalies: entry.anomalies,
      detail: e.detail ?? null,
      reason: e.reason ?? null,
      sourceText: e.sourceText ?? null,
      version: this.version,
    };
  }

  proposeSale(message) {
    const text = String(message ?? "").trim();
    if (!text) return { ok: false, reason: "Message is empty. Include an item and quantity.", field: "message" };
    const proposal = gatePropose(text, this.catalog, this.history);
    this.history.push(proposal);
    const entry = this.queue.enqueue(proposal);
    this.version += 1;
    this.lastMessage = "Proposal added to the confirmation queue. Ledger and stock are unchanged until confirmation.";
    this.render();
    return { ok: true, proposal: this.publicEntry(entry), version: this.version };
  }

  checkWriteLedger(args) {
    const entry = this.queue.items.find((item) => item.queueId === args?.queueId);
    if (!entry) return { ok: false, reason: "Unknown queueId. Read the queue state and try again.", field: "queueId" };
    if (args.expectedVersion !== this.version) {
      return { ok: false, reason: `Stale version ${args.expectedVersion}; current version is ${this.version}. Read state again before confirming.`, field: "expectedVersion" };
    }
    if (entry.gateStatus !== "awaiting_confirmation") {
      return { ok: false, reason: `Cannot write ledger for a proposal with gate status ${entry.gateStatus}.`, field: "queueId" };
    }
    const e = entry.event;
    return {
      ok: true,
      queueId: entry.queueId,
      itemLabel: e.itemLabel,
      qty: e.qty,
      total: e.expectedTotal,
      supplierShare: e.supplierShare,
      shopMargin: e.shopMargin,
      anomalies: entry.anomalies,
      version: this.version,
    };
  }

  writeLedger(args) {
    const check = this.checkWriteLedger(args);
    if (!check.ok) return check;
    const result = this.queue.confirm(args.queueId);
    if (!result.ok) return { ok: false, reason: result.reason, field: "queueId" };
    const instruction = result.ledgerInstruction;
    const item = this.catalog.find((row) => row.batchId === instruction.batchId);
    item.qtyRemaining -= instruction.qty;
    item.qtySold += instruction.qty;
    const entry = {
      id: `LED-${String(this.ledger.length + 1).padStart(3, "0")}`,
      batchId: instruction.batchId,
      itemLabel: instruction.itemLabel,
      qty: instruction.qty,
      unitPrice: instruction.unitPrice,
      total: instruction.total,
      supplierShare: instruction.supplierShare,
      shopMargin: instruction.shopMargin,
      stockAfter: item.qtyRemaining,
    };
    this.ledger.push(entry);
    this.version += 1;
    this.lastMessage = `Ledger entry ${entry.id} written after confirmation.`;
    this.render();
    return { ok: true, ledgerEntry: clone(entry), version: this.version };
  }

  rejectProposal(queueId) {
    const result = this.queue.reject(queueId);
    if (!result.ok) return { ok: false, reason: result.reason, field: "queueId" };
    this.version += 1;
    this.lastMessage = "Proposal rejected. No ledger entry was written and stock is unchanged.";
    this.render();
    return { ok: true, queueId, version: this.version };
  }

  // Explicit human fix for a wrong stated total. The agent never does this
  // silently: the button label shows the catalog total being accepted.
  fixTotal(queueId) {
    const entry = this.queue.items.find((item) => item.queueId === queueId);
    if (!entry) return { ok: false, reason: "Unknown queueId.", field: "queueId" };
    if (entry.gateStatus !== "held_total_mismatch") {
      return { ok: false, reason: `Only a held_total_mismatch proposal can be fixed this way; this one is ${entry.gateStatus}.`, field: "queueId" };
    }
    entry.event.statedTotal = entry.event.expectedTotal;
    entry.event.detail = null;
    const high = entry.anomalies.some((a) => a.severity === "high");
    entry.gateStatus = high ? "held_anomaly" : "awaiting_confirmation";
    this.version += 1;
    this.lastMessage = "Catalog total accepted by a human. The proposal still needs confirmation before any ledger write.";
    this.render();
    return { ok: true, proposal: this.publicEntry(entry), version: this.version };
  }

  snapshotRows() {
    return this.catalog.map((item) => ({
      batchId: item.batchId,
      qtyRemaining: item.qtyRemaining,
      qtySold: item.qtySold,
    }));
  }

  canonicalSnapshot(day = new Date().toISOString().slice(0, 10)) {
    return canonicalDailySnapshot(day, this.snapshotRows(), this.ledger);
  }

  async snapshotHash(day = new Date().toISOString().slice(0, 10)) {
    return dailySnapshotHash(day, this.snapshotRows(), this.ledger);
  }

  render() {
    if (typeof document === "undefined") return;
    const $ = (id) => document.getElementById(id);
    if (!$("catalog")) return;
    const low = new Map(reorderAll(this.catalog, 14).map((row) => [row.itemLabel, row]));
    $("catalog").innerHTML = this.catalog.map((item) => {
      const status = item.qtyRemaining === 0
        ? '<span class="blocked">Out of stock</span>'
        : low.has(item.itemLabel)
          ? '<span class="warn">Low stock</span>'
          : '<span class="ok">Available</span>';
      return `<tr><td>${item.itemLabel}</td><td>${item.unitPrice}</td><td>${item.qtyRemaining}</td><td>${item.qtySold}</td><td>${status}</td></tr>`;
    }).join("");
    const suggestions = [...low.values()];
    $("reorder").innerHTML = suggestions.length
      ? `<p class="warn">Reorder suggestion (synthetic simulation, warnDays 7, coverDays 14): ${suggestions.map((row) => `${row.itemLabel} at ${row.qtyRemaining} left, about ${row.daysUntilEmpty} days, reorder ${row.suggestedQty} units`).join("; ")}.</p>`
      : "";
    const visible = this.queue.items.filter((entry) => !["confirmed", "rejected_by_owner"].includes(entry.gateStatus));
    $("queue").innerHTML = visible.length ? visible.map((entry) => {
      const e = entry.event;
      const medium = entry.anomalies.filter((a) => a.severity === "medium");
      let status;
      if (entry.gateStatus === "awaiting_confirmation") status = '<span class="ok">Ready to confirm</span>';
      else if (entry.gateStatus === "held_total_mismatch") status = `<span class="blocked">Blocked: stated total ${e.statedTotal} does not match catalog total ${e.expectedTotal}</span>`;
      else if (entry.gateStatus === "held_anomaly") status = `<span class="blocked">Blocked: ${entry.anomalies.filter((a) => a.severity === "high").map((a) => a.detail).join("; ")}</span>`;
      else status = `<span class="blocked">Not confirmable: ${entry.gateStatus}${e.reason ? ` (${e.reason})` : ""}</span>`;
      const confirmable = entry.gateStatus === "awaiting_confirmation";
      return `<article class="card"><p><span class="pill">${entry.queueId}</span> ${e.itemLabel ?? "Unknown item"} x ${e.qty ?? "?"} = ${e.expectedTotal ?? "?"}</p>
        <p>Stated total: ${e.statedTotal ?? "not stated"} | Catalog total: ${e.expectedTotal ?? "unknown"}</p>
        <p>${status}</p>
        ${medium.length ? `<p class="warn">Warning for the confirmer: ${medium.map((a) => `${a.rule}: ${a.detail}`).join("; ")}</p>` : ""}
        ${entry.gateStatus === "held_total_mismatch" ? `<button type="button" class="secondary" data-fix="${entry.queueId}">Use catalog total ${e.expectedTotal}</button>` : ""}
        <button type="button" data-confirm="${entry.queueId}" ${confirmable ? "" : "disabled"}>Confirm and write ledger</button>
        <button type="button" class="danger" data-reject="${entry.queueId}">Reject proposal</button></article>`;
    }).join("") : '<p class="muted">Queue is empty. Propose a sale above.</p>';
    $("ledger").innerHTML = this.ledger.map((entry) =>
      `<tr><td>${entry.id}</td><td>${entry.itemLabel}</td><td>${entry.qty}</td><td>${entry.total}</td><td>${entry.stockAfter}</td></tr>`).join("");
    $("ledger-empty").style.display = this.ledger.length ? "none" : "";
    if (this.lastMessage) $("inbox-msg").textContent = this.lastMessage;
    document.querySelectorAll("[data-confirm]").forEach((button) => {
      button.onclick = () => { this.writeLedger({ queueId: button.dataset.confirm, expectedVersion: this.version }); this.refreshHash(); };
    });
    document.querySelectorAll("[data-reject]").forEach((button) => {
      button.onclick = () => this.rejectProposal(button.dataset.reject);
    });
    document.querySelectorAll("[data-fix]").forEach((button) => {
      button.onclick = () => this.fixTotal(button.dataset.fix);
    });
  }

  async refreshHash() {
    if (typeof document === "undefined") return;
    const out = document.getElementById("hash-out");
    const json = document.getElementById("hash-json");
    if (!out || !json) return;
    json.textContent = this.canonicalSnapshot();
    out.textContent = await this.snapshotHash();
  }
}

export class App {
  static page = new ShopPage();
}

if (typeof document !== "undefined") {
  const page = App.page;
  document.getElementById("propose").onclick = () => {
    page.proposeSale(document.getElementById("msg").value);
  };
  document.getElementById("hash-btn").onclick = () => page.refreshHash();
  document.querySelectorAll("[data-example]").forEach((button) => {
    button.onclick = () => { document.getElementById("msg").value = button.dataset.example; };
  });
  page.render();
  page.refreshHash();
}
