#!/usr/bin/env python3
"""EntryLatch deploy gate validator (angle D validator, hardened in angle A).

Loads the real agent-manifest.json and actions.json from this folder and
checks the safety declarations the site promises. Exit code 0 means the
gate passes. Run: python3 check_manifest.py [folder]
"""
import json
import re
import sys
from pathlib import Path

REQUIRED_ACTIONS = {"readCatalog", "readStock", "proposeSale", "writeLedger"}
VALID_TYPES = {"read", "write", "irreversible", "external"}
SECRET_PATTERNS = [
    re.compile(r"sk-[A-Za-z0-9_-]{20,}"),
    re.compile(r"AKIA[0-9A-Z]{16}"),
    re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----"),
]


def load_json(path, problems):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        problems.append(f"missing file: {path.name}")
    except json.JSONDecodeError as exc:
        problems.append(f"invalid JSON in {path.name}: {exc}")
    return None


def validate(root):
    problems = []
    manifest = load_json(root / "agent-manifest.json", problems)
    actions_doc = load_json(root / "actions.json", problems)
    if manifest is None or actions_doc is None:
        return problems

    # Manifest basics.
    networks = manifest.get("networks")
    if not isinstance(networks, list) or not networks:
        problems.append("manifest networks must be a non-empty list")
        networks = []
    for net in networks:
        if not isinstance(net, dict):
            problems.append("manifest network entry must be an object")
            continue
        for key in ("name", "front_man", "hocon"):
            if not net.get(key):
                problems.append(f"manifest network missing {key}")
        hocon = net.get("hocon", "")
        if hocon:
            network_file = root / hocon.removeprefix("./")
            if not network_file.is_file():
                problems.append(f"network file not found: {hocon}")
    if not manifest.get("brand"):
        problems.append("manifest brand is missing")

    # BYOK declaration: visitor key, no site supplied tokens.
    router = manifest.get("llm_router") or {}
    if not router.get("byok_router"):
        problems.append("manifest llm_router.byok_router missing: BYOK not declared")
    if router.get("mock"):
        problems.append("manifest llm_router.mock must be false for the public site")
    if actions_doc.get("bringYourOwnKey") is not True:
        problems.append("actions.json must declare bringYourOwnKey true")
    if actions_doc.get("siteSuppliesTokens") is not False:
        problems.append("actions.json must declare siteSuppliesTokens false")
    if actions_doc.get("synthetic") is not True:
        problems.append("actions.json must declare synthetic true")

    # Actions: non-empty, required names, safety flags.
    actions = actions_doc.get("actions")
    if not isinstance(actions, list) or not actions:
        problems.append("actions.json actions must be a non-empty list")
        actions = []
    names = []
    for action in actions:
        if not isinstance(action, dict):
            problems.append("action entry must be an object")
            continue
        name = action.get("name")
        names.append(name)
        if not name:
            problems.append("action without a name")
            continue
        atype = action.get("type")
        if atype not in VALID_TYPES:
            problems.append(f"action {name} has invalid type {atype!r}")
        if action.get("effect") != atype:
            problems.append(f"action {name} effect must match its type")
        if atype in ("irreversible", "external") and action.get("requiresApproval") is not True:
            problems.append(f"action {name} is {atype} but does not require approval")
        if action.get("connectsExternal") and action.get("requiresApproval") is not True:
            problems.append(f"action {name} connects externally but does not require approval")
        schema = action.get("inputSchema")
        if not isinstance(schema, dict) or schema.get("type") != "object":
            problems.append(f"action {name} inputSchema must be an object schema")
        if not action.get("description"):
            problems.append(f"action {name} has no description")
    missing = REQUIRED_ACTIONS - set(names)
    if missing:
        problems.append(f"required actions missing: {sorted(missing)}")
    if len(names) != len(set(names)):
        problems.append("duplicate action names in actions.json")

    # Manifest agentTools must match actions.json exactly.
    manifest_actions = manifest.get("actions") or {}
    agent_tools = manifest_actions.get("agentTools")
    if not isinstance(agent_tools, list) or not agent_tools:
        problems.append("manifest actions.agentTools must be a non-empty list")
    elif set(agent_tools) != set(names):
        problems.append(
            f"manifest agentTools {sorted(agent_tools)} do not match actions.json {sorted(n for n in names if n)}"
        )
    module = manifest_actions.get("module", "")
    if not module or not (root / module.removeprefix("./")).is_file():
        problems.append(f"actions module not found: {module or '(unset)'}")
    bridge = manifest_actions.get("bridge", "")
    if bridge != "./bridge/action-bridge.html" or not (root / "bridge" / "action-bridge.html").is_file():
        problems.append("bridge action page missing or manifest actions.bridge is wrong")

    # Runtime and page files exist.
    for rel in ("index.html", "script.js", "site.js", "runtime/index.js",
                "runtime/sandbox-worker.js", "links.json", "entrylatch.hocon"):
        if not (root / rel).is_file():
            problems.append(f"required file missing: {rel}")

    # Synthetic label is permanent on the page.
    index = root / "index.html"
    if index.is_file():
        html = index.read_text(encoding="utf-8")
        if "Synthetic" not in html:
            problems.append("index.html has no synthetic label")
        if 'rel="agent-manifest"' not in html:
            problems.append("index.html does not link the agent manifest")
        if "—" in html:
            problems.append("index.html contains an em dash")

    # No embedded secrets in public text files (runtime folder excluded:
    # it is the unmodified reference runtime).
    for path in sorted(root.rglob("*")):
        if not path.is_file() or "runtime" in path.parts or ".git" in path.parts:
            continue
        if path.suffix not in (".html", ".js", ".mjs", ".json", ".md", ".hocon", ".css", ".py", ".txt", ""):
            continue
        try:
            text = path.read_text(encoding="utf-8")
        except (UnicodeDecodeError, OSError):
            continue
        for pattern in SECRET_PATTERNS:
            if pattern.search(text):
                problems.append(f"possible embedded secret in {path.relative_to(root)}")
        if path.suffix in (".html", ".md", ".json") and "—" in text:
            problems.append(f"em dash in {path.relative_to(root)}")
    return problems


def main():
    root = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parent
    problems = validate(root)
    if problems:
        print("FAIL")
        for problem in problems:
            print(f"- {problem}")
        return 1
    print("OK: manifest, actions, runtime, synthetic label and BYOK declaration pass the gate")
    return 0


if __name__ == "__main__":
    sys.exit(main())
