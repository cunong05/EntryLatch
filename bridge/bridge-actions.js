// Reads EntryLatch shares with other agent sites through its action bridge.
// Only synthetic catalog and stock facts that the public page already shows.
// No write is shared: ledger writes stay on this site's own page.
import { CATALOG } from "../modules/catalog.js";
import { reorderAll } from "../modules/reorder.js";

class BridgeActions {
  static EVERY_SITE = ["*"];

  static registerActions(actions) {
    actions.register(BridgeActions.readCatalogAction());
    actions.register(BridgeActions.readStockAction());
  }

  static readCatalogAction() {
    return {
      name: "readCatalog",
      description: "Read the synthetic catalog with batchId, itemLabel, aliases, unitPrice, qtyRemaining and qtySold. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => ({
        synthetic: true,
        currency: "IDR integer units (synthetic)",
        items: CATALOG.map((item) => ({
          batchId: item.batchId,
          itemLabel: item.itemLabel,
          aliases: item.aliases,
          unitPrice: item.unitPrice,
          qtyRemaining: item.qtyRemaining,
          qtySold: item.qtySold,
        })),
      }),
    };
  }

  static readStockAction() {
    return {
      name: "readStock",
      description: "Read synthetic stock levels and the low stock reorder simulation (warnDays 7, coverDays 14). Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => ({
        synthetic: true,
        stock: CATALOG.map((item) => ({
          batchId: item.batchId,
          itemLabel: item.itemLabel,
          qtyRemaining: item.qtyRemaining,
          qtySold: item.qtySold,
        })),
        lowStock: reorderAll(CATALOG, 14),
        reorderRule: "warnDays 7, coverDays 14, simulation only",
      }),
    };
  }
}

export const registerActions = BridgeActions.registerActions;
