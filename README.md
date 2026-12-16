# EntryLatch

Live site: https://cunong05.github.io/EntryLatch/

EntryLatch is a synthetic agentic shop website built for the Open Agentic
Web Challenge. A messy sale chat message becomes a proposal, deterministic
stock and arithmetic checks gate it, and the ledger is written only after
a human confirms in the queue. Nothing is recorded silently.

All catalog, stock and ledger data on the site is synthetic demo data.
Prices are synthetic integer IDR units. The site takes no real payments,
delivers no orders, contacts no supplier, and monitors nothing in the
background. The runtime lives only while the page is open.

## How it works

1. A sale message arrives, for example: sold 3 coffee sachet, total 4500.
2. The deterministic bilingual parser reads one item per proposal. The
   visitor key LLM assistant can interpret messy language, but it only
   calls the same declared actions; it never writes the ledger directly.
3. The gate checks stock, stated total against the catalog total, price
   deviation and sales spikes. Wrong totals are held showing both
   numbers. Over-stock sales are held. Medium anomalies are shown to the
   confirmer as warnings.
4. A human confirms or rejects in the queue. Confirming writes the
   ledger and decreases stock, and cannot be undone in the session.
   Rejecting writes nothing.
5. Low stock produces a reorder suggestion simulation (warnDays 7,
   coverDays 14). A daily snapshot hash (SHA-256 of canonical JSON with
   the UTC day, stock rows and ledger entries) detects silent changes
   after the snapshot. It does not prove the first record was correct.

The manual form on the page runs the deterministic parser and gate with
no key at all. The assistant uses bring your own key: the visitor enters
their own LLM router, model and key in the assistant settings. The key
stays in the visitor browser, is sent only to the router the visitor
chooses, and the saved setup can be deleted in the settings. This site
supplies no tokens and embeds no key.

## Agent network and actions

The site follows the Open Agentic Web specification and ships the
reference browser runtime unmodified in runtime/ (Apache-2.0, see
runtime/LICENSE.txt).

- agent-manifest.json declares the network, router, peer policy and
  agent tools.
- entrylatch.hocon is the network source; entrylatch.network.json,
  agent-mcp.json, .well-known/ discovery files and bridge/ pages are
  generated from it with the official build script and are not edited
  by hand.
- actions.json declares every action with its effect and approval rule:
  readCatalog and readStock are reads, proposeSale creates a proposal
  only, writeLedger is irreversible and always asks the visitor first.
- site-actions.js registers those actions against the same page methods
  the manual UI uses. The bridge shares only the two synthetic reads
  with other agent sites.
- links.json declares no peer bindings. No supplier connection is built
  in this version, so nothing here contacts another site. A supplier
  peer needs a second public origin and a tested consent flow; the core
  confirmation gate ships first.
- SKEMA-BERSAMA.md documents the shared schema: one catalog keyed by
  batchId, proposal and ledger fields, reorder rule and the exact
  snapshot byte format.

## Run and test locally

Serve the folder over HTTP, for example:

    python3 -m http.server 8123

Then open http://127.0.0.1:8123/ and use the manual form with no key, or
open the assistant settings and add your own LLM key.

Tests, all dependency free:

    node tests/test_entrylatch_c.mjs
    node tests/test_integration.mjs
    python3 check_manifest.py

check_manifest.py is the deploy gate: it loads the real manifest and
actions, rejects empty or mismatched action lists, requires approval on
irreversible and external actions, checks the runtime files, the
permanent synthetic label and the BYOK declaration, and scans public
files for embedded secrets and em dashes.

## Significant update

EntryLatch reuses small verified pieces from an earlier synthetic
consignment prototype: catalog items and bilingual aliases, the parser
confidence ladder, anomaly rules, the reorder formula and the canonical
snapshot row format. Everything visitor facing was built or significantly
updated for this challenge after 11 November 2026:

- a public agentic website with the reference browser runtime, agent
  manifest, generated network definition, discovery files and action
  bridge, following the Open Agentic Web specification;
- declared site actions with read, write and irreversible effects, where
  the irreversible ledger write always asks the visitor first and checks
  a state version;
- a full dependency free JavaScript rewrite of the parser, gate, queue,
  reorder and snapshot modules so they run in the visitor browser;
- stated total extraction with a mismatch hold that shows both numbers,
  plus an explicit human fix that still requires confirmation;
- a confirmation queue UI that displays medium anomaly warnings and
  blocked reasons, sharing one page object with the agent actions;
- a daily snapshot format that adds the UTC day and ledger entries to
  the stock rows, independently recomputable;
- a hardened validator used as a deploy gate, integration tests, and a
  keyless deterministic demo mode next to bring your own key.

## License

MIT. See LICENSE. The reference runtime in runtime/ keeps its own
Apache-2.0 license in runtime/LICENSE.txt.
