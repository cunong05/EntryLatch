# EntryLatch shared schema

One catalog, one field naming, one snapshot format for the whole site.
All data is synthetic. Money is integer IDR units.

## Catalog item (final catalog, from angle C)

| Field | Type | Meaning |
|---|---|---|
| batchId | integer | Stable item key. This replaces the angle B field itemId everywhere. |
| itemLabel | string | Display name, for example Coffee Sachet. |
| aliases | string array | Bilingual names the deterministic parser matches. |
| unitCost | integer | Supplier share per unit. |
| unitPrice | integer | Catalog selling price per unit. |
| packSize | integer | Reorder quantities round up to this pack size. |
| qtyRemaining | integer | Stock left. Decreases only on a confirmed ledger write. |
| qtySold | integer | Units sold. Increases only on a confirmed ledger write. |
| dailyRate | number | Synthetic sales per day, used by anomaly and reorder rules. |

## Proposal (confirmation queue entry)

| Field | Type | Meaning |
|---|---|---|
| queueId | string | FIFO id, for example q1. |
| batchId | integer or null | Matched catalog item, null when unknown. |
| itemLabel | string or null | Matched item name. |
| qty | integer or null | Parsed quantity. Decimal quantities are never guessed. |
| unitPrice | integer or null | Message stated unit price when present, else catalog price. |
| statedTotal | integer or null | Total written in the message, when present. |
| expectedTotal | integer or null | qty times unitPrice, the catalog checked total. |
| supplierShare | integer or null | qty times unitCost. |
| shopMargin | integer or null | expectedTotal minus supplierShare. |
| gateStatus | string | awaiting_confirmation, held_total_mismatch, held_anomaly, rejected, needs_review, confirmed, or rejected_by_owner. |
| anomalies | array | Rules that fired, each with rule, severity and detail. Medium anomalies are shown to the confirmer as warnings. |
| version | integer | Page state version after the proposal. Ledger writes must pass the latest version as expectedVersion. |

Gate order: stated total mismatch is held first, then high anomalies.
Held, rejected and needs_review proposals cannot be confirmed.
A wrong stated total can be fixed only by an explicit human action that
accepts the catalog total; the proposal still needs confirmation after.

## Ledger entry (written only after confirmation)

Fields: id (LED-001 style), batchId, itemLabel, qty, unitPrice, total,
supplierShare, shopMargin, stockAfter. Confirming cannot be undone in
the session. Rejecting writes nothing and leaves stock unchanged.

## Reorder simulation

warnDays 7 and coverDays 14. daysUntilEmpty is qtyRemaining divided by
dailyRate. need is max(0, ceil(dailyRate times coverDays) minus
qtyRemaining). suggestedQty rounds need up to packSize. Output is a
synthetic simulation, not an order.

## Daily snapshot hash (final format)

Canonical JSON, compact, keys in sorted order:

{"day":"YYYY-MM-DD","ledger":[{"batchId":0,"id":"LED-001","qty":3,"total":4500}],"rows":[{"batchId":0,"qtyRemaining":37,"qtySold":13}]}

- day is the UTC calendar day.
- rows hold every catalog item as batchId, qtyRemaining, qtySold,
  sorted by batchId.
- ledger holds written entries as batchId, id, qty, total, in write
  order.
- The hash is the SHA-256 hex digest of those exact UTF-8 bytes, so
  anyone can recompute it independently.
- The hash detects silent changes after the snapshot. It does not
  prove the first record was correct.

## Actions

Declared in actions.json, registered in site-actions.js, listed in
agent-manifest.json under actions.agentTools, and described to the
agent in entrylatch.hocon. All four lists must match; the validator
checks this.

- readCatalog: read, no approval.
- readStock: read, no approval.
- proposeSale: write, creates a proposal only, never writes the ledger.
- writeLedger: irreversible, always asks the visitor first, needs
  queueId and expectedVersion.

No supplier connection is built in this version, so there is no
connectSupplier action and nothing contacts another site. The bridge
shares only the two synthetic reads with other agent sites.
