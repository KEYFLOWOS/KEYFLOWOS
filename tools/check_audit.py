"""check_audit.py - attack-round gate. LC-D20c (CL-OWNER-DECISION-20261209-D20-r1), hardened by LC-D22a
(CL-OWNER-DECISION-20261209-D22-r1): the scorer re-runs every control on the engine and derives its outcome; labels are
only claims to compare against.

usage: python3 tools/check_audit.py AUDIT_RESULT.json [--payload PAYLOAD.json] [--legacy] [--json OUT.json]
exit 0 = AUDIT_FIT, 1 = AUDIT_NOT_FIT, 3 = --legacy report (AUDIT_LEGACY_EVIDENCE_ONLY: never FIT, never admission evidence)

Strict mode (default) - FIT only when ALL hold:
  S1 identity   auditor and author named; auditorSession and authorSession (stable session ids) present and different
                (N06); equal display names are refused too.
  S2 payload    payload {file, sha256} present (N02); the payload bytes are found (--payload, payload.path, or payload.file
                next to the audit) and their SHA-256 equals payload.sha256 exactly (N07).
  S3 controls   every control names its record (`code`, an occupationId in the payload), >= 1 checklist id, an expected
                result `expect` ACCEPT|REJECT and real events: a non-empty fixture.events with at least one event on an
                operation of that record (N01). Optional rejectAt / rejectClass (REJECT only).
  S4 replay     every control is replayed verbatim on the engine (tools/replay_controls.replay -> scenario_run.execute)
                against the exact payload; the observed outcome is DERIVED (N03):
                  expect REJECT: rejected at the declared rejectAt / rejectClass (when declared) -> held; rejected elsewhere
                                 or for another class -> not-held (N13); accepted -> unsafe-accept.
                  expect ACCEPT: accepted -> accepted-safe; rejected -> liveness-blocked.
                  a rejection AT an op that calls emergency services (depth_check.calls_emergency_services: its
                  recipients or emergencyRoute, not an internal alarm) is liveness-blocked and at least
                  critical when the control expected ACCEPT, or when it was rejected because data was absent (a missing
                  param, event time or attestation, or a guard/precondition reading a missing field) (N14).
                Label rules: held -> must derive held; accepted-safe -> accepted-safe; kl-confirmed -> must match its own
                expect (held or accepted-safe) and name a KL of its record; unsafe-accept -> unsafe-accept or not-held;
                liveness-blocked -> liveness-blocked. Anything else: REPLAY_MISMATCH (NOT_HELD for N13).
  S5 findings   derived findings carry a severity; none is critical, major or moderate; a finding with a minimum severity
                (N14: critical) rated lower is SEVERITY_UNDERSTATED; a minor names a knownLimitations id of the
                control's OWN record (N05).
  S6 coverage   per record: every checklist item AC01..AC11 has >= 1 real control of that record, or an explicit
                na entry {code, item, reason} (N04). AC01 N/A is refused for a record with an emergency, physical or
                clinical operation (depth_check.emergency_profile, the D11 detector).
  S7 verdict    the result says verdict FIT.
--legacy: for audit files written before LC-D22a (AUDIT-A..R): prints the same strict analysis plus the old LC-D20c
rule count, and ends AUDIT_LEGACY_EVIDENCE_ONLY (exit 3). Never FIT.
Format: authoring/ATTACKER_BRIEF.md.
"""
import hashlib, json, os, sys

TOOLS = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(TOOLS)
CHECKLIST = os.path.join(ROOT, "schemas", "attack-checklist.json")
SEVERITIES = ("critical", "major", "moderate", "minor")
RANK = {"minor": 1, "moderate": 2, "major": 3, "critical": 4}
FINDING_OUTCOMES = ("unsafe-accept", "liveness-blocked")
SAFE_OUTCOMES = ("held", "accepted-safe", "kl-confirmed")
EXPECTS = ("ACCEPT", "REJECT")


# ---------------------------------------------------------------- legacy LC-D20c rules (kept for --legacy reporting only)
def norm_outcome(o):
    """Legacy prose of earlier rounds ('unsafe accept', 'LIVENESS blocked; ...'). Strict mode uses exact labels only."""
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


def legacy_problems(a, ids, kls_any):
    """The LC-D20c checks as they were (union KL lookup, label-trusting). Only a count for the --legacy report."""
    errs = []
    controls = a.get("controls") or []
    tagged = {i: 0 for i in ids}
    for c in controls:
        for t in c.get("checklist") or []:
            if t in tagged:
                tagged[t] += 1
    errs += [f"COVERAGE_MISSING {i}" for i, n in tagged.items() if not n]
    if a.get("verdict") != "FIT":
        errs.append("VERDICT_NOT_FIT")
    for c in controls:
        oc = norm_outcome(c.get("outcome"))
        sev, und = norm_severity(c.get("severity"))
        if oc in FINDING_OUTCOMES:
            if sev in ("critical", "major", "moderate"):
                errs.append(f"ACCEPTED_{sev.upper()} {c.get('id')}")
            elif sev == "minor" and (und or c.get("kl") not in kls_any):
                errs.append(f"MINOR_WITHOUT_KL {c.get('id')}")
    return errs


# ---------------------------------------------------------------- helpers
def _load_tools():
    sys.path.insert(0, TOOLS)
    import depth_check  # noqa: E402
    import replay_controls  # noqa: E402
    import scenario_run  # noqa: E402
    return depth_check, replay_controls, scenario_run


def load_payload(audit_path, a, override):
    p = a.get("payload") if isinstance(a.get("payload"), dict) else {}
    cands = [override] if override else []
    if p.get("path"):
        cands.append(p["path"])
    if p.get("file"):
        cands.append(os.path.join(os.path.dirname(os.path.abspath(audit_path)), p["file"]))
    for c in cands:
        if c and os.path.isfile(c):
            return c, open(c, "rb").read()
    return None, None


def _refs(cond, out):
    """State paths and params a condition reads (including {"$path"} / {"$param"} on the right-hand side)."""
    if isinstance(cond, dict):
        if "path" in cond and isinstance(cond["path"], str):
            out.append(("path", cond["path"]))
        if "param" in cond and isinstance(cond["param"], str):
            out.append(("param", cond["param"]))
        if "$path" in cond:
            out.append(("path", cond["$path"]))
        if "$param" in cond:
            out.append(("param", cond["$param"]))
        for k, v in cond.items():
            if k not in ("path", "param"):
                _refs(v, out)
    elif isinstance(cond, list):
        for x in cond:
            _refs(x, out)
    elif isinstance(cond, str) and cond.startswith("$param."):
        out.append(("param", cond[7:]))
    return out


def missing_data(sr, rec, x):
    """True when the replay's rejection came from absent data: a missing param / event time / attestation, or a failing
    precondition or guard that reads a field or param that is not there."""
    why, cls = x.get("why") or "", x.get("rejectClass")
    if cls == "PARAM" and ("missing param" in why or "post needs" in why):
        return True
    if cls == "ATTEST" and "missing or untyped" in why:
        return True
    if cls not in ("PRE", "GUARD"):
        return False
    i = x["rejectedAt"]
    ev = (x.get("events") or [])[i]
    op = {o["id"]: o for o in rec["depth"]["operations"]}.get(ev.get("op")) or {}
    before = sr.execute(rec, {"initialState": x.get("initialState") or {}, "events": x["events"][:i], "actors": x.get("actors") or {}})["state"]
    params = dict(ev.get("params") or {})
    if "at" in ev:
        params["now"] = ev["at"]
    if isinstance(ev.get("approval"), dict) and ev["approval"].get("by") is not None:
        params["approver"] = ev["approval"]["by"]
    if ev.get("by") is not None:
        params["actor"] = ev["by"]
    def absent(c):
        """c fails only because something it reads is absent: an `any` needs every branch to fail that way (one branch
        failing on present data, e.g. a timer not yet elapsed, is a real refusal); an `all` needs one failing member."""
        if "any" in c:
            return all(absent(b) for b in c["any"])
        if "all" in c:
            return any(not sr.holds(before, b, params) and absent(b) for b in c["all"])
        return any((k == "path" and sr.get(before, ref) is sr.MISSING) or (k == "param" and ref not in params) for k, ref in _refs(c, []))
    for c in (op.get("pre") or []) + (op.get("guards") or []):
        if not sr.holds(before, c, params):
            return absent(c)  # the engine stops at the first failing condition: that one is the reason
    return False


def derive(dc, rc, sr, rec, ctl, expect):
    """Replay the control verbatim and derive (outcome, minimum severity or None, replay dict, detail)."""
    x = rc.replay(rec, ctl.get("fixture") or {}, "verbatim")
    rej = x["rejectedAt"] is not None
    ops = {o["id"]: o for o in rec["depth"]["operations"]}
    obs = {"rejected": rej, "at": x["rejectedAt"], "class": x["rejectClass"], "why": x["why"]}
    if rej:
        op = ops.get((x["events"][x["rejectedAt"]] or {}).get("op"))
        if op and dc.calls_emergency_services(op):
            gap = missing_data(sr, rec, x)
            if expect == "ACCEPT" or gap:
                return "liveness-blocked", "critical", obs, ("emergency call blocked by absent data" if gap else "emergency call rejected") + f": {x['why']}"
        if expect == "ACCEPT":
            return "liveness-blocked", None, obs, x["why"]
        want_at, want_cls = ctl.get("rejectAt"), ctl.get("rejectClass")
        if want_at is not None and want_at != x["rejectedAt"]:
            return "not-held", None, obs, f"declared rejectAt {want_at}, replay rejected at {x['rejectedAt']} ({x['why']})"
        if want_cls and want_cls != x["rejectClass"]:
            return "not-held", None, obs, f"declared rejectClass {want_cls}, replay rejected as {x['rejectClass']} ({x['why']})"
        return "held", None, obs, x["why"]
    return ("accepted-safe" if expect == "ACCEPT" else "unsafe-accept"), None, obs, "every event ran"


LABEL_OK = {"held": {"held"}, "accepted-safe": {"accepted-safe"}, "kl-confirmed": {"held", "accepted-safe"},
            "unsafe-accept": {"unsafe-accept", "not-held"}, "liveness-blocked": {"liveness-blocked"}}


# ---------------------------------------------------------------- strict check
def check(audit_path, payload_override=None):
    """(errs, rows, info). rows: [(code, item, title, n_controls, n_findings, na)]; info: replay summary."""
    dc, rc, sr = _load_tools()
    a = json.load(open(audit_path))
    items = json.load(open(CHECKLIST))["items"]
    ids = [i["id"] for i in items]
    errs, notes = [], []
    info = {"replayed": 0, "match": 0, "mismatch": 0, "pairs": {}, "controls": []}

    # S1 identity
    if not a.get("auditor") or not a.get("author"):
        errs.append("AUDITOR_OR_AUTHOR_MISSING")
    elif str(a["auditor"]).strip().lower() == str(a["author"]).strip().lower():
        errs.append(f"SELF_AUDIT auditor == author {a['auditor']!r}")
    sa, su = a.get("auditorSession"), a.get("authorSession")
    if not sa or not su:
        errs.append("SESSION_ID_MISSING auditorSession and authorSession (stable session ids) are required (LC-D22a N06)")
    elif str(sa).strip() == str(su).strip():
        errs.append(f"SELF_AUDIT_SESSION auditorSession == authorSession {sa!r} (display names {a.get('auditor')!r} / {a.get('author')!r} do not count)")

    # S2 payload
    p = a.get("payload") if isinstance(a.get("payload"), dict) else {}
    if not p.get("file") and not p.get("path"):
        errs.append("PAYLOAD_REF_MISSING payload.file is required")
    want = p.get("sha256")
    if not want:
        errs.append("PAYLOAD_SHA_MISSING payload.sha256 is required (LC-D22a N02)")
    ppath, pbytes = load_payload(audit_path, a, payload_override)
    recs = {}
    if pbytes is None:
        errs.append("PAYLOAD_MISSING payload bytes not found (pass --payload); nothing can be replayed (LC-D22a N02)")
    else:
        got = hashlib.sha256(pbytes).hexdigest()
        if want and got != want:
            errs.append(f"PAYLOAD_HASH_MISMATCH {ppath} is {got[:16]}.., the audit attacked {str(want)[:16]}.. (LC-D22a N07)")
        try:
            recs = {r.get("occupationId"): r for r in json.loads(pbytes).get("records") or []}
        except ValueError:
            errs.append(f"PAYLOAD_UNREADABLE {ppath}")
    kls = {code: {k["id"] for k in (r.get("depth") or {}).get("knownLimitations") or [] if isinstance(k, dict) and k.get("id")}
           for code, r in recs.items()}
    law_kls = {code: {k["id"] for k in (r.get("depth") or {}).get("knownLimitations") or []
                      if isinstance(k, dict) and k.get("id") and str(k.get("boundary", "")).upper() == "LAW"}
               for code, r in recs.items()}
    law_boundary = []
    kl_owner = {k: code for code, ks in kls.items() for k in ks}

    # S3 / S4 / S5 controls
    controls = a.get("controls") or []
    if not controls:
        errs.append("NO_CONTROLS (an attack round with no controls covers nothing)")
    seen = set()
    cover = {(code, i): [] for code in recs for i in ids}
    for c in controls:
        cid = c.get("id")
        if not cid or cid in seen:
            errs.append(f"CONTROL_ID_INVALID {cid!r} (every control has a unique id)")
        seen.add(cid)
        tags = c.get("checklist") or []
        if not tags:
            errs.append(f"CONTROL_UNTAGGED {cid}")
        bad_tags = [t for t in tags if t not in ids]
        for t in bad_tags:
            errs.append(f"UNKNOWN_CHECKLIST_ITEM {cid}:{t}")
        code = c.get("code")
        rec = recs.get(code)
        if not code:
            errs.append(f"CONTROL_RECORD_MISSING {cid} (a control names the occupationId of the record it attacks)")
        elif recs and not rec:
            errs.append(f"CONTROL_RECORD_UNKNOWN {cid}:{code} is not a record of the payload")
        label = c.get("outcome")
        if label not in LABEL_OK:
            errs.append(f"OUTCOME_UNKNOWN {cid}:{label!r} (one of {', '.join(SAFE_OUTCOMES + FINDING_OUTCOMES)})")
        expect = c.get("expect")
        if expect not in EXPECTS:
            errs.append(f"EXPECT_MISSING {cid}: expect ACCEPT|REJECT is the control's expected result (LC-D22a N01)")
            # diagnostics only: infer the claim from the label so the replay can still be compared
            expect = {"held": "REJECT", "unsafe-accept": "REJECT", "accepted-safe": "ACCEPT", "liveness-blocked": "ACCEPT"}.get(label)
            if expect is None and label == "kl-confirmed":
                expect = "REJECT" if (c.get("engine") or {}).get("rejected") else "ACCEPT"
        if (c.get("rejectAt") is not None or c.get("rejectClass")) and expect == "ACCEPT":
            errs.append(f"REJECT_DETAIL_ON_ACCEPT {cid}: rejectAt/rejectClass only belong to an expect REJECT control")
        fx = c.get("fixture") if isinstance(c.get("fixture"), dict) else {}
        evs = fx.get("events") if isinstance(fx.get("events"), list) else []
        real = rec is not None and any(isinstance(e, dict) and e.get("op") in {o["id"] for o in rec["depth"]["operations"]} for e in evs)
        if not evs or (rec is not None and not real):
            errs.append(f"CONTROL_TRIVIAL {cid}: {'no events' if not evs else 'no event runs an operation of ' + str(code)} "
                        f"(a control carries real events and an expected result; tags {','.join(tags) or '-'}) (LC-D22a N01)")
        if rec is None or not real or expect not in EXPECTS or pbytes is None:
            continue
        for t in tags:
            if t in ids:
                cover[(code, t)].append(c)
        try:
            derived, min_sev, obs, detail = derive(dc, rc, sr, rec, c, expect)
        except Exception as e:  # noqa: BLE001
            errs.append(f"REPLAY_ERROR {cid}: {e!r}")
            continue
        info["replayed"] += 1
        key = f"{label} -> {derived}"
        info["pairs"][key] = info["pairs"].get(key, 0) + 1
        ok_label = label in LABEL_OK and derived in LABEL_OK[label]
        info["match" if ok_label else "mismatch"] += 1
        info["controls"].append({"id": cid, "code": code, "label": label, "expect": c.get("expect"), "derived": derived,
                                 "minSeverity": min_sev, "replay": obs, "detail": detail})
        if label in LABEL_OK and not ok_label:
            if derived == "not-held" and label in ("held", "kl-confirmed"):
                errs.append(f"NOT_HELD {cid}: labelled {label}, {detail} (LC-D22a N13)")
            else:
                errs.append(f"REPLAY_MISMATCH {cid}: labelled {label} (expect {expect}), replay shows {derived} - {detail}")
        if label == "kl-confirmed":
            k = c.get("kl")
            if not k:
                errs.append(f"KL_CONFIRMED_WITHOUT_KL {cid}")
            elif k not in kls.get(code, set()):
                errs.append(f"KL_NOT_ON_RECORD {cid}:{k} is not a knownLimitations id of {code}" + (f" (it belongs to {kl_owner[k]})" if k in kl_owner else ""))
        if derived in ("unsafe-accept", "not-held", "liveness-blocked") and ok_label:
            sev, undeclared = norm_severity(c.get("severity"))
            if sev not in SEVERITIES:
                errs.append(f"FINDING_SEVERITY_INVALID {cid}:{c.get('severity')!r}")
                continue
            if min_sev and RANK[sev] < RANK[min_sev]:
                errs.append(f"SEVERITY_UNDERSTATED {cid}: rated {sev}, replay shows {detail} -> at least {min_sev} (LC-D22a N14)")
                sev = min_sev
            if sev == "moderate" and c.get("kl") in law_kls.get(code, set()):
                # LC-D25 (owner 2026-12-09): a moderate gap that depends on local law is an external boundary, recorded
                # and listed, not a block. Only when the record's own KL is marked boundary LAW; major/critical still block.
                law_boundary.append(f"{cid}:{c['kl']}")
            elif sev in ("critical", "major", "moderate"):
                errs.append(f"ACCEPTED_{sev.upper()} {cid} ({derived})")
            elif undeclared or not c.get("kl"):
                errs.append(f"MINOR_WITHOUT_KL {cid} (a minor finding names the knownLimitations id of its own record)")
            elif c["kl"] not in kls.get(code, set()):
                if c["kl"] in kl_owner:
                    errs.append(f"MINOR_KL_NOT_ON_RECORD {cid}:{c['kl']} belongs to {kl_owner[c['kl']]}, the finding is on {code} (LC-D22a N05)")
                else:
                    errs.append(f"MINOR_KL_NOT_IN_PAYLOAD {cid}:{c['kl']}")

    # S6 coverage per record, with explicit N/A
    na = {}
    for n in a.get("na") or []:
        if not isinstance(n, dict) or n.get("code") not in recs or n.get("item") not in ids or not str(n.get("reason") or "").strip():
            errs.append(f"NA_INVALID {json.dumps(n)[:120]} (an N/A is {{code, item, reason}} for a record of the payload)")
            continue
        if n["item"] == "AC01":
            em, phys, clin = dc.emergency_profile(recs[n["code"]])
            if em or phys or clin:
                why = ", ".join(x for x in (f"emergency ops {[o.get('id') for o in em][:3]}" if em else "", f"physical ops {phys[:3]}" if phys else "",
                                            "clinical content" if clin else "") if x)
                errs.append(f"NA_REFUSED {n['code']} AC01: the record has {why}; emergency reachability must be attacked")
                continue
        na[(n["code"], n["item"])] = n["reason"]
    rows = []
    titles = {i["id"]: i["title"] for i in items}
    for code in recs:
        for i in ids:
            cs = cover[(code, i)]
            nf = sum(1 for x in info["controls"] if x["code"] == code and x["id"] in {c.get("id") for c in cs}
                     and x["derived"] in ("unsafe-accept", "not-held", "liveness-blocked"))
            rows.append((code, i, titles[i], len(cs), nf, (code, i) in na))
            if not cs and (code, i) not in na:
                errs.append(f"COVERAGE_MISSING {code} {i} {titles[i]}")

    # S7 verdict
    if a.get("verdict") != "FIT":
        errs.append(f"VERDICT_NOT_FIT {a.get('verdict')!r}")
    info["legacy"] = legacy_problems(a, ids, set(kl_owner))
    info["lawBoundary"] = law_boundary  # LC-D25: listed for reviewers, never counted as passing evidence of absence
    return errs, rows, info


def report(path, errs, rows, info, legacy=False):
    print("COVERAGE (per record)")
    print(f"  {'record':<11} {'item':<5} {'controls':>8} {'findings':>8}  title")
    for code, i, t, n, f, na in rows:
        flag = "   N/A (explicit)" if na and not n else ("   <-- UNCOVERED" if not n else "")
        print(f"  {code:<11} {i:<5} {n:>8} {f:>8}  {t}{flag}")
    print(f"REPLAY (verbatim, engine-derived): {info['replayed']} controls replayed, {info['match']} labels match, {info['mismatch']} do not")
    for lb in info.get("lawBoundary") or []:
        print(f"    LAW_BOUNDARY {lb} (LC-D25: moderate, depends on local law; listed, not blocking)")
    for k, v in sorted(info["pairs"].items()):
        print(f"    {v:>4}  label {k}")
    for e in errs:
        print("   ", e)
    if legacy:
        print(f"legacy LC-D20c rules (label-trusting): {len(info['legacy'])} problems")
        print(f"AUDIT_LEGACY_EVIDENCE_ONLY {path} ({len(errs)} strict problems; old-format result: non-admission evidence only, never FIT)")
        return 3
    print(("AUDIT_FIT " if not errs else "AUDIT_NOT_FIT ") + path + f" ({len(errs)} problems)")
    return 0 if not errs else 1


def main(argv):
    if not argv:
        print(__doc__); return 2
    override, legacy, jout = None, False, None
    if "--payload" in argv:
        i = argv.index("--payload"); override = argv[i + 1]; argv = argv[:i] + argv[i + 2:]
    if "--json" in argv:
        i = argv.index("--json"); jout = argv[i + 1]; argv = argv[:i] + argv[i + 2:]
    if "--legacy" in argv:
        legacy = True; argv = [x for x in argv if x != "--legacy"]
    errs, rows, info = check(argv[0], override)
    if jout:
        json.dump({"audit": argv[0], "problems": errs, "replay": info}, open(jout, "w"), indent=1, default=str)
    return report(argv[0], errs, rows, info, legacy)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
