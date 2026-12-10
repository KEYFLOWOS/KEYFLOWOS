"""review_lint.py - pre-review checklist (LC-D36 lessons): static checks for the finding classes that LC-D36 reviewers
kept finding by hand, run by the author before any attacker or reviewer sees a revision.

usage: review_lint.py PAYLOAD [--json OUT]
Exit 0 when nothing is flagged (REVIEW_LINT_CLEAN), 1 otherwise (REVIEW_LINT_ITEMS). An item is cleared by a fix, or by
declaring the path: in depth.externalAuthorities (a trusted feed, with its source) or in depth.reviewLintAccepted
{"<CODE>:<path>": "reason"} where the reason names the KL that says it.

Checks (each one is a class a reviewer held on; examples in reviews/LC-D36/):
  RL1_CARRIED_IN   a work-state field (status, done, indexed, routed, confirmed...) that an operation of the case writes
                   and another reads can also be carried in at the open: the open operation neither forbids it (exists
                   false on it or a parent) nor writes it. A seeded value then stands in for work never done.
                   (D115-r6 SON6-MR-08 record.indexed; D114-r5 OPR5-MA-01 seeded care flags)
  RL2_UNWRITTEN    a work-state field that some operation reads but no operation writes and no externalAuthorities entry
                   names: the record trusts a seeded fact. (D115-r5 OPUS5-MS-SEED-01 visit.status)
  RL3_LAST_WINS    a repeatable operation sets a field that a closing operation reads and keeps no history (no append):
                   a later run silently replaces an earlier result. (D116-r5 OPUS2-SF-RC-01 recount until it matches)
  RL4_FREE_LIST    a set-up list compared with a typed param (in / nin) that the open operation never type-checks: a
                   non-canonical entry silently matches nobody. (D114-r6 OPUS6-MA-01 allergy list; D115-r4 OPUS4-MS-AC03-08)
These are static and approximate: a flag is a question the author must answer, not proof of a defect."""
import json
import re
import sys

WORK = re.compile(r"(status|done|complete|approved|verified|routed|indexed|paid|billed|claimed|signed|confirmed|reviewed|"
                  r"inspected|checked|reported|ready|opened|finding|result|reconciled)$", re.I)
SETUP_ROOTS = ("office.", "staff.", "runs.", "roster.")


def flat(conds):
    out, st = [], list(conds or [])
    while st:
        c = st.pop()
        if not isinstance(c, dict):
            continue
        if "any" in c or "all" in c:
            st += c.get("any") or c.get("all")
            continue
        out.append(c)
    return out


def reads(o):
    s = set()
    for c in flat((o.get("pre") or []) + (o.get("guards") or [])):
        if "path" in c:
            s.add(c["path"])
        for v in c.values():
            if isinstance(v, dict) and "$path" in v:
                s.add(v["$path"])
    return s


def under(p, roots):
    return any(p == q or p.startswith(q + ".") for q in roots)


def lint_record(r):
    dp = r.get("depth") or {}
    ops = dp.get("operations") or []
    if not ops:
        return []
    ext = set((dp.get("externalAuthorities") or {}).keys())
    accepted = set((dp.get("reviewLintAccepted") or {}).keys())
    op0 = ops[0]
    root = None
    for c in op0.get("post") or []:
        if str(c.get("path", "")).endswith(".status") and isinstance(c.get("set"), str) and root is None:
            root = c["path"].split(".")[0]
    root = root or "case"
    top = (op0.get("guards") or []) + (op0.get("pre") or [])
    forbidden = {c["path"] for c in top if isinstance(c, dict) and c.get("exists") is False and "path" in c}
    op0_writes = {c["path"] for c in op0.get("post") or [] if "path" in c}
    writes = {}
    for o in ops:
        for c in o.get("post") or []:
            if "path" in c:
                writes.setdefault(c["path"], []).append(o["id"])
    closing = [o for o in ops if o is not op0 and any(
        c.get("path") == f"{root}.status" and isinstance(c.get("set"), str) for c in o.get("post") or [])]
    closing_reads = set().union(*[reads(o) for o in closing]) if closing else set()
    items = {}

    def add(code, path, why):
        key = f"{code}:{path}"
        if key in accepted or path in ext:
            return
        items.setdefault(key, {"code": code, "path": path, "record": r.get("occupationId"), "why": why, "ops": set()})

    for o in ops:
        if o is op0:
            continue
        for p in reads(o):
            if p.startswith(SETUP_ROOTS) or p.startswith(root + ".") or not WORK.search(p.split(".")[-1]):
                continue
            w = [x for x in writes.get(p, []) if x != op0["id"]]
            if w and not under(p, forbidden) and p not in op0_writes:
                add("RL1_CARRIED_IN", p, f"written by {','.join(sorted(set(w)))}; the open op {op0['id']} lets a value be carried in")
                items[f"RL1_CARRIED_IN:{p}"]["ops"].add(o["id"]) if f"RL1_CARRIED_IN:{p}" in items else None
            if not writes.get(p):
                add("RL2_UNWRITTEN", p, "no op writes it and externalAuthorities does not name it")
                items[f"RL2_UNWRITTEN:{p}"]["ops"].add(o["id"]) if f"RL2_UNWRITTEN:{p}" in items else None
    for o in ops:
        if not o.get("repeatable"):
            continue
        if any("append" in c for c in o.get("post") or []):
            continue
        for c in o.get("post") or []:
            p = c.get("path")
            if "set" in c and p in closing_reads and WORK.search(p.split(".")[-1]):
                add("RL3_LAST_WINS", p, f"repeatable {o['id']} overwrites it with no history; a closing op reads it")
                items[f"RL3_LAST_WINS:{p}"]["ops"].add(o["id"]) if f"RL3_LAST_WINS:{p}" in items else None
    op0_guard_paths = {c.get("path") for c in flat(top) if "path" in c}
    for o in ops:
        for c in flat(o.get("guards") or []):
            if "param" in c:
                for k in ("in", "nin"):
                    v = c.get(k)
                    if isinstance(v, dict) and "$path" in v:
                        p = v["$path"]
                        if p not in op0_guard_paths and p not in writes and not p.startswith(root + "."):
                            add("RL4_FREE_LIST", p, f"set-up list compared with a typed param ({o['id']} {k}) but never type-checked at {op0['id']}")
                            items[f"RL4_FREE_LIST:{p}"]["ops"].add(o["id"]) if f"RL4_FREE_LIST:{p}" in items else None
    out = []
    for it in items.values():
        it["ops"] = sorted(it["ops"])
        out.append(it)
    return sorted(out, key=lambda x: (x["record"] or "", x["code"], x["path"]))


def main(argv):
    if not argv:
        print(__doc__)
        return 2
    d = json.load(open(argv[0]))
    items = [it for r in d.get("records") or [] for it in lint_record(r)]
    if "--json" in argv:
        json.dump({"payload": argv[0], "items": items}, open(argv[argv.index("--json") + 1], "w"), indent=1)
    for it in items:
        print(f"{it['record']} {it['code']} {it['path']} (read by {','.join(it['ops'])}): {it['why']}")
    print(("REVIEW_LINT_CLEAN " if not items else f"REVIEW_LINT_ITEMS {len(items)} ") + argv[0])
    return 0 if not items else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
