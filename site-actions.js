// Registers EntryLatch operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the
// names in "actions.agentTools" become model tools, called website_<name>.
// Every action wraps the same ShopPage method the manual UI uses.
import { App } from "./script.js";

class SiteActions {
  static registerActions(actions) {
    actions.register(SiteActions.readCatalogAction());
    actions.register(SiteActions.readStockAction());
    actions.register(SiteActions.proposeSaleAction());
    actions.register(SiteActions.writeLedgerAction());
  }

  static readCatalogAction() {
    return {
      name: "readCatalog",
      description: "Read the synthetic catalog with batchId, itemLabel, aliases, unitPrice, qtyRemaining and qtySold, plus the current state version. Call it before answering about items or prices, and again in each turn that needs it, because the visitor can also use the page. Changes nothing.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.readCatalog(),
    };
  }

  static readStockAction() {
    return {
      name: "readStock",
      description: "Read synthetic stock levels, low stock reorder simulation (warnDays 7, coverDays 14) and the current state version. Call it before answering about stock or reorder. Changes nothing.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.readStock(),
    };
  }

  static proposeSaleAction() {
    return {
      name: "proposeSale",
      description: "Propose one sale from a messy chat message. The deterministic parser and stock and arithmetic gate decide: normal sales wait as awaiting_confirmation, wrong stated totals are held showing both numbers, over-stock sales are held. This creates a proposal only and never writes the ledger. Returns the proposal with queueId and the new state version.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["message"],
        properties: {
          message: {
            type: "string",
            minLength: 1,
            maxLength: 500,
            description: "The messy sale message, for example: sold 3 coffee sachet, total 4500",
          },
        },
      },
      execute: (args) => App.page.proposeSale(args.message),
    };
  }

  static writeLedgerAction() {
    return {
      name: "writeLedger",
      description: "Write one awaiting_confirmation proposal to the ledger and decrease stock. This cannot be undone in this session and the browser asks the visitor to confirm first. First call website_proposeSale in this turn and pass its queueId and the latest version it returned as expectedVersion. Held proposals are refused. Returns the ledger entry receipt.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["queueId", "expectedVersion"],
        properties: {
          queueId: {
            type: "string",
            minLength: 1,
            maxLength: 20,
            description: "Queue id from website_proposeSale, for example q1.",
          },
          expectedVersion: {
            type: "integer",
            minimum: 0,
            description: "The latest state version in this turn, from website_proposeSale or a read action after it.",
          },
        },
      },
      execute: (args) => App.page.writeLedger(args),
    };
  }
}

export const registerActions = SiteActions.registerActions;
