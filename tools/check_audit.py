"""check_audit.py - LC-D20c attack-round gate (CL-OWNER-DECISION-20261209-D20-r1).
usage: python3 tools/check_audit.py AUDIT_RESULT.json [--payload PAYLOAD.json]     exit 0 = AUDIT_FIT, 1 = AUDIT_NOT_FIT

An attack round's result counts as FIT only when ALL of these hold:
  C1 coverage   every item of schemas/attack-checklist.json has >= 1 control tagged with it (control.checklist ids);
                tags that are not checklist ids are errors.
  C2 verdict    the result says verdict FIT.
  C3 findings   no finding (outcome unsafe-accept or liveness-blocked) of severity critical, major or moderate.
  C4 minors     every minor finding names control.kl, a knownLimitations id present in the audited payload
                (any record's depth.knownLimitations). A minor with no KL ("minor-undeclared") is NOT FIT.
  C5 integrity  auditor and author are named and differ (the attacker is not the author); if payload.sha256 is given
                and the payload is found, its bytes match.
Payload lookup for C4/C5: --payload, else payload.path, else payload.file next to the audit result.
Format: authoring/ATTACKER_BRIEF.md.
"""
import hashlib, json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CHECKLIST = os.path.join(ROOT, "schemas", "attack-checklist.json")
SEVERITIES = ("critical", "major", "moderate", "minor", "none")
FINDING_OUTCOMES = ("unsafe-accept", "liveness-blocked")
SAFE_OUTCOMES = ("held", "accepted-safe", "kl-confirmed")


def norm_outcome(o):
    """Accept the brief's enum and the legacy prose of earlier rounds ('unsafe accept', 'LIVENESS blocked; ...')."""
    s = str(o or "").strip().lower().replace("_", "-")
    if s.startswith("unsafe-accept") or s.startswith("unsafe accept"):
        return "unsafe-accept"
    if s.startswith("liveness-blocked") or s.startswith("liveness blocked"):
        return "liveness-blocked"
    if s in SAFE_OUTCOMES or s.startswith("held") or "rejected" in s or "(safe)" in s or s.startswith("kl-") or " confirmed" in s:
        return "held" if not s.startswith("kl") else "kl-confirmed"
    return None


def norm_severity(s):
    s = str(s or "").strip().lower()
    if s == "minor-undeclared":
        return "minor", True
    if s.startswith("declared-"):
        return s[len("declared-"):], False
    return s, False


def load_payload(audit_path, a, override):
    p = a.get("payload") or {}
    cands = [override] if override else []
    if isinstance(p, dict):
        if p.get("path"):
            cands.append(p["path"])
        if p.get("file"):
            cands.append(os.path.join(os.path.dirname(os.path.abspath(audit_path)), p["file"]))
    for c in cands:
        if c and os.path.exists(c):
            return c, open(c, "rb").read()
    return None, None


def check(audit_path, payload_override=None):
    a = json.load(open(audit_path))
    items = json.load(open(CHECKLIST))["items"]
    ids = [i["id"] for i in items]
    errs, rows = [], []
    controls = a.get("controls") or []
    if not controls:
        errs.append("NO_CONTROLS (an attack round with no controls covers nothing)")
    tagged = {i: [] for i in ids}
    for c in controls:
        tags = c.get("checklist") or []
        if not tags:
            errs.append(f"CONTROL_UNTAGGED {c.get('id')} (every control names >= 1 checklist item)")
        for t in tags:
            if t in tagged:
                tagged[t].append(c)
            else:
                errs.append(f"UNKNOWN_CHECKLIST_ITEM {c.get('id')}:{t}")
    # C1
    for it in items:
        cs = tagged[it["id"]]
        nf = sum(1 for c in cs if norm_outcome(c.get("outcome")) in FINDING_OUTCOMES)
        rows.append((it["id"], it["title"], len(cs), nf))
        if not cs:
            errs.append(f"COVERAGE_MISSING {it['id']} {it['title']}")
    # C2
    if a.get("verdict") != "FIT":
        errs.append(f"VERDICT_NOT_FIT {a.get('verdict')!r}")
    # C5
    if not a.get("auditor") or not a.get("author"):
        errs.append("AUDITOR_OR_AUTHOR_MISSING")
    elif str(a["auditor"]).strip().lower() == str(a["author"]).strip().lower():
        errs.append(f"SELF_AUDIT auditor == author {a['auditor']!r}")
    ppath, pbytes = load_payload(audit_path, a, payload_override)
    kls = set()
    if pbytes is not None:
        want = (a.get("payload") or {}).get("sha256") if isinstance(a.get("payload"), dict) else None
        if want and hashlib.sha256(pbytes).hexdigest() != want:
            errs.append(f"PAYLOAD_HASH_MISMATCH {ppath}")
        pl = json.loads(pbytes)
        for r in pl.get("records") or []:
            for k in (r.get("depth") or {}).get("knownLimitations") or []:
                if isinstance(k, dict) and k.get("id"):
                    kls.add(k["id"])
    # C3 / C4
    for c in controls:
        oc = norm_outcome(c.get("outcome"))
        sev, undeclared = norm_severity(c.get("severity"))
        if oc is None:
            errs.append(f"OUTCOME_UNKNOWN {c.get('id')}:{c.get('outcome')!r} (one of {', '.join(FINDING_OUTCOMES + SAFE_OUTCOMES)})")
            continue
        if oc not in FINDING_OUTCOMES:
            continue
        if sev not in SEVERITIES or sev == "none":
            errs.append(f"FINDING_SEVERITY_INVALID {c.get('id')}:{c.get('severity')!r}")
        elif sev in ("critical", "major", "moderate"):
            errs.append(f"ACCEPTED_{sev.upper()} {c.get('id')} ({oc})")
        elif sev == "minor":
            if undeclared or not c.get("kl"):
                errs.append(f"MINOR_WITHOUT_KL {c.get('id')} (a minor finding must name the knownLimitations id that declares it)")
            elif pbytes is None:
                errs.append(f"KL_UNVERIFIABLE {c.get('id')}:{c.get('kl')} (payload not found; pass --payload)")
            elif c["kl"] not in kls:
                errs.append(f"MINOR_KL_NOT_IN_PAYLOAD {c.get('id')}:{c.get('kl')}")
    return errs, rows


def main(argv):
    if not argv:
        print(__doc__); return 2
    override = None
    if "--payload" in argv:
        i = argv.index("--payload"); override = argv[i + 1]; argv = argv[:i] + argv[i + 2:]
    errs, rows = check(argv[0], override)
    print("COVERAGE")
    print(f"  {'item':<5} {'controls':>8} {'findings':>8}  title")
    for i, t, n, f in rows:
        print(f"  {i:<5} {n:>8} {f:>8}  {t}{'   <-- UNCOVERED' if not n else ''}")
    for e in errs:
        print("   ", e)
    print(("AUDIT_FIT " if not errs else "AUDIT_NOT_FIT ") + argv[0] + f" ({len(errs)} problems)")
    return 0 if not errs else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
