"""mutate_dossier.py - WP6 mutation testing of a dossier's guards (proposal control N11: "mutate a critical guard out;
the negative control must fail"). Read-only: the engine (tools/scenario_run.py) and depth_check.critical() are used
unchanged; mutants live only in memory.

For every critical operation (depth_check.critical) the tool builds mutants of that one op:
  PRE_DROP / GUARD_DROP      drop each top-level pre or guard condition, and each leaf inside a top-level `all`
  REL_NEGATE                 eq<->ne, in<->nin, exists true<->false on every leaf (anywhere in the tree)
  REL_WEAKEN                 lt->le, gt->ge (boundary loosened);   REL_STRENGTHEN le->lt, ge->gt (reported apart)
  CONST_SHIFT                numeric literal moved one unit in the loosening direction (ge 70 -> ge 69, le 5 -> le 6)
  CLOCK_SHIFT                comparisons on $now or on $add/$sub windows: window term dropped ($add [a, b] -> a) and
                             the bound moved one unit in the loosening direction
  ACTOR_SWAP                 an actor/approver identity guard re-pointed at each other identity path used by the record's
                             actor guards, or negated (eq -> ne)
  ATTEST_DROP / ATTEST_ITEM_DROP / ATTEST_SIGNER_DROP / ATTEST_BIND_DROP / ATTEST_ROLE_TO_ACTOR
  QUAL_DROP / APPROVER_QUAL_DROP
  APPROVAL_DROP              APPROVE_THEN_EXECUTE stage made MANUAL (no approval needed); SELF_APPROVAL allowed;
                             APPROVER_ROLES_WIDEN (the op's own actor role may approve)
  REPEAT_ALLOW               repeatable set true (re-entry/overwrite no longer refused)
  RECIPIENTS_DROP            message recipients no longer limited
Each mutant runs the scenarios that use the op (others cannot change). A mutant is KILLED when at least one of the
dossier's own negative scenarios now fails as declared (accepted, or rejected elsewhere / for another class, or with a
forbidden effect). Mutants that only break a positive scenario are reported as POSITIVE_ONLY (not killed by the
definition). The mutation score per record counts loosening mutants (all classes but REL_STRENGTHEN); strengthening
mutants cannot be killed by a negative alone in general and are listed separately. SURVIVING mutants = guards no
negative proves.
With --controls CONTROLS.json (replay_controls format, repeatable) the reviewers' controls that the dossier rejects are
added as extra negatives and the score is reported again (which survivors the human attackers' controls would kill).
usage: python3 tools/mutate_dossier.py PAYLOAD.json [--record CODE] [--controls CONTROLS.json] [--out RESULT.json] [--quiet] [--max-list N]
Exit 0 (a report, not a gate)."""
import hashlib, json, os, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from scenario_run import run_scenario, ENGINE  # noqa: E402
from depth_check import critical  # noqa: E402

TOOL = "mutate_dossier.py WP6 v1"
CMP = ("eq", "ne", "in", "nin", "lt", "le", "gt", "ge")
NEG = {"eq": "ne", "ne": "eq", "in": "nin", "nin": "in"}


def jc(x):
    return json.loads(json.dumps(x))


def leaf_paths(conds, prefix):
    """Yield (address, leaf) for every leaf condition; address is a list of keys/indices into the op."""
    for i, c in enumerate(conds or []):
        a = prefix + [i]
        if "any" in c:
            yield from leaf_paths(c["any"], a + ["any"])
        elif "all" in c:
            yield from leaf_paths(c["all"], a + ["all"])
        else:
            yield a, c


def at(o, addr):
    cur = o
    for k in addr:
        cur = cur[k]
    return cur


def desc(c):
    return json.dumps(c, separators=(",", ":"))[:140]


def uses_now(c):
    s = json.dumps(c)
    return c.get("param") == "now" or '"now"' in s


def loosen_shift(k):
    return {"ge": -1, "gt": -1, "le": 1, "lt": 1}.get(k)


def mutants(o, rec_ops):
    """Yield (class, description, mutated op)."""
    out = []
    for field in ("pre", "guards"):
        conds = o.get(field) or []
        for i, c in enumerate(conds):
            m = jc(o)
            del m[field][i]
            out.append(("PRE_DROP" if field == "pre" else "GUARD_DROP", f"{field}[{i}] dropped: {desc(c)}" + (" [likely equivalent: implied by another condition]" if implied(o, field, i) else ""), m))
            if "all" in c:
                for j, x in enumerate(c["all"]):
                    m = jc(o)
                    del m[field][i]["all"][j]
                    out.append(("PRE_DROP" if field == "pre" else "GUARD_DROP", f"{field}[{i}].all[{j}] dropped: {desc(x)}", m))
        for addr, c in leaf_paths(conds, [field]):
            k = next((k for k in CMP if k in c), None)
            if "exists" in c:
                m = jc(o)
                at(m, addr)["exists"] = not c["exists"]
                out.append(("REL_NEGATE", f"{'.'.join(map(str, addr))} exists flipped: {desc(c)}", m))
            if k is None:
                continue
            v = c[k]
            if k in NEG:
                m = jc(o)
                leaf = at(m, addr)
                leaf[NEG[k]] = leaf.pop(k)
                cls = "ACTOR_SWAP" if c.get("param") in ("actor", "approver") else "REL_NEGATE"
                out.append((cls, f"{'.'.join(map(str, addr))} {k}->{NEG[k]}: {desc(c)}", m))
            if k in ("lt", "gt"):
                m = jc(o)
                leaf = at(m, addr)
                leaf[{"lt": "le", "gt": "ge"}[k]] = leaf.pop(k)
                out.append(("CLOCK_SHIFT" if uses_now(c) else "REL_WEAKEN", f"{'.'.join(map(str, addr))} {k}->{ {'lt': 'le', 'gt': 'ge'}[k]}: {desc(c)}", m))
            if k in ("le", "ge"):
                m = jc(o)
                leaf = at(m, addr)
                leaf[{"le": "lt", "ge": "gt"}[k]] = leaf.pop(k)
                out.append(("REL_STRENGTHEN", f"{'.'.join(map(str, addr))} {k}->{ {'le': 'lt', 'ge': 'gt'}[k]}: {desc(c)}", m))
            d = loosen_shift(k)
            if d is not None:
                if isinstance(v, (int, float)) and not isinstance(v, bool):
                    m = jc(o)
                    at(m, addr)[k] = v + d
                    out.append(("CLOCK_SHIFT" if uses_now(c) else "CONST_SHIFT", f"{'.'.join(map(str, addr))} {k} {v}->{v + d}: {desc(c)}", m))
                elif isinstance(v, dict):
                    m = jc(o)
                    at(m, addr)[k] = {"$add": [v, d]}
                    out.append(("CLOCK_SHIFT" if uses_now(c) else "CONST_SHIFT", f"{'.'.join(map(str, addr))} {k} bound moved {d:+d}: {desc(c)}", m))
                    if "$add" in v or "$sub" in v:
                        m = jc(o)
                        at(m, addr)[k] = (v.get("$add") or v.get("$sub"))[0]
                        out.append(("CLOCK_SHIFT" if uses_now(c) else "CONST_SHIFT", f"{'.'.join(map(str, addr))} window term dropped: {desc(c)}", m))
            if c.get("param") in ("actor", "approver") and isinstance(v, dict) and "$path" in v:
                for other in sorted(rec_ops["identity_paths"] - {v["$path"]})[:6]:
                    m = jc(o)
                    at(m, addr)[k] = {"$path": other}
                    out.append(("ACTOR_SWAP", f"{'.'.join(map(str, addr))} {c['param']} {k} {v['$path']} -> {other}", m))
    ha = o.get("humanAttestation")
    if ha:
        m = jc(o)
        m.pop("humanAttestation")
        out.append(("ATTEST_DROP", "humanAttestation removed", m))
        for i, it in enumerate(ha.get("evidence") or []):
            if len(ha["evidence"]) > 1:
                m = jc(o)
                del m["humanAttestation"]["evidence"][i]
                out.append(("ATTEST_ITEM_DROP", f"evidence[{i}] removed: {desc(it) if isinstance(it, dict) else it}", m))
            if isinstance(it, dict) and it.get("signer") is not None:
                m = jc(o)
                m["humanAttestation"]["evidence"][i].pop("signer")
                out.append(("ATTEST_SIGNER_DROP", f"evidence[{i}].signer removed ({desc(it['signer'])})", m))
            if isinstance(it, dict) and it.get("role") and it["role"] != o.get("actor"):
                m = jc(o)
                m["humanAttestation"]["evidence"][i]["role"] = o.get("actor")
                out.append(("ATTEST_ROLE_TO_ACTOR", f"evidence[{i}] role {it['role']!r} -> the actor's own role", m))
        if ha.get("bind"):
            m = jc(o)
            m["humanAttestation"].pop("bind")
            out.append(("ATTEST_BIND_DROP", f"attestation bind {ha['bind']} removed", m))
    if o.get("qualifications"):
        m = jc(o)
        m.pop("qualifications")
        out.append(("QUAL_DROP", f"qualifications {o['qualifications']} removed", m))
    if o.get("approverQualifications"):
        m = jc(o)
        m.pop("approverQualifications")
        out.append(("APPROVER_QUAL_DROP", f"approverQualifications {o['approverQualifications']} removed", m))
    auto = o.get("automation") or {}
    if "APPROVE_THEN_EXECUTE" in (auto.get("decide"), auto.get("act")):
        m = jc(o)
        for st in ("decide", "act"):
            if m["automation"].get(st) == "APPROVE_THEN_EXECUTE":
                m["automation"][st] = "MANUAL"
        out.append(("APPROVAL_DROP", "APPROVE_THEN_EXECUTE -> MANUAL (no approval needed)", m))
        if not o.get("selfApprovalAllowed"):
            m = jc(o)
            m["selfApprovalAllowed"] = True
            out.append(("APPROVAL_DROP", "selfApprovalAllowed set (actor may approve own act)", m))
        if o.get("actor") not in (o.get("approverRoles") or []):
            m = jc(o)
            m["approverRoles"] = list(o.get("approverRoles") or []) + [o.get("actor")]
            out.append(("APPROVAL_DROP", f"approverRoles widened with the actor's own role {o.get('actor')!r}", m))
    if not o.get("repeatable"):
        m = jc(o)
        m["repeatable"] = True
        out.append(("REPEAT_ALLOW", "repeatable set (re-run no longer refused)", m))
    if o.get("recipients") is not None:
        m = jc(o)
        m.pop("recipients")
        out.append(("RECIPIENTS_DROP", f"recipients {desc(o['recipients']) if isinstance(o['recipients'], dict) else o['recipients']} no longer enforced", m))
    return out


def implied(o, field, i):
    """True when the dropped top-level condition o[field][i] is already implied by another top-level eq/in condition on
    the same path (e.g. guard status ne CLOSED next to pre status eq OPEN): an equivalent mutant no test can kill."""
    from scenario_run import holds
    c = (o.get(field) or [])[i]
    if "path" not in c or any(k in c for k in ("any", "all")):
        return False
    others = [x for f2 in ("pre", "guards") for j, x in enumerate(o.get(f2) or []) if not (f2 == field and j == i)]
    for x in others:
        if x.get("path") != c["path"]:
            continue
        vals = [x["eq"]] if "eq" in x and not isinstance(x["eq"], dict) else (x["in"] if isinstance(x.get("in"), list) else None)
        if vals is None:
            continue
        def st(v):
            s_ = {}
            cur = s_
            ks = c["path"].split(".")
            for k in ks[:-1]:
                cur = cur.setdefault(k, {})
            cur[ks[-1]] = v
            return s_
        if all(holds(st(v), c) for v in vals):
            return True
    return False


def controls_as_negatives(r, controls):
    """Reviewer controls (replay_controls format [{code, id, fixture}]) that the dossier rejects verbatim become extra
    negative scenarios pinned at their baseline rejection point and class; accepted controls are skipped."""
    from scenario_run import execute
    d = r.get("depth") or {}
    sc0 = next((s for s in d.get("scenarios") or [] if s.get("expect", "ACCEPT") == "ACCEPT"), {})
    out = []
    for c in controls:
        if c.get("code") != r.get("occupationId"):
            continue
        f = c.get("fixture") or {}
        sc = {"id": "CTRL:" + str(c.get("id")), "actors": dict(sc0.get("actors") or {}, **(f.get("actors") or {})),
              "initialState": jc(f.get("initialState") or sc0.get("initialState") or {}), "events": jc(f.get("events") or [])}
        x = execute(r, sc)
        if x["rejectedAt"] is None:
            continue
        sc.update(expect="REJECT", rejectAt=x["rejectedAt"], rejectClass=x["rejectClass"], forbiddenEffects=[])
        out.append(sc)
    return out


def mutate_record(r, extra_neg=None):
    d = r.get("depth") or {}
    ops = d.get("operations") or []
    scs = (d.get("scenarios") or []) + list(extra_neg or [])
    ident = set()
    for o in ops:
        for addr, c in leaf_paths((o.get("pre") or []) + (o.get("guards") or []), []):
            if c.get("param") in ("actor", "approver"):
                for k in CMP:
                    if isinstance(c.get(k), dict) and "$path" in c[k]:
                        ident.add(c[k]["$path"])
    base = {s.get("id"): run_scenario(r, s)[0] for s in scs}
    res = {"code": r.get("occupationId"), "title": r.get("title"), "criticalOps": 0, "mutants": 0, "loosening": 0, "killed": 0,
           "positiveOnly": 0, "surviving": [], "strengthening": {"total": 0, "killedByNegative": 0, "killedByPositiveOnly": 0, "surviving": 0},
           "byClass": {}, "byOp": {}, "baselineFailing": sorted(k for k, v in base.items() if not v), "errors": []}
    for o in ops:
        if not critical(o):
            continue
        res["criticalOps"] += 1
        rel = [s for s in scs if any(e.get("op") == o["id"] for e in s.get("events") or []) and base.get(s.get("id"))]
        neg = [s for s in rel if s.get("expect") == "REJECT"]
        pos = [s for s in rel if s.get("expect", "ACCEPT") == "ACCEPT"]
        bo = res["byOp"].setdefault(o["id"], {"mutants": 0, "killed": 0, "surviving": 0, "negativesUsingOp": len(neg)})
        for cls, why, mo in mutants(o, {"identity_paths": ident}):
            mr = dict(r)
            mr["depth"] = dict(d)
            mr["depth"]["operations"] = [mo if x["id"] == o["id"] else x for x in ops]
            res["mutants"] += 1
            try:
                kn = next((s.get("id") for s in neg if not run_scenario(mr, s)[0]), None)
                kp = None if kn else next((s.get("id") for s in pos if not run_scenario(mr, s)[0]), None)
            except Exception as e:  # malformed mutant: count, never crash
                res["errors"].append(f"{o['id']} {cls} {why}: {type(e).__name__}: {e}")
                continue
            bc = res["byClass"].setdefault(cls, {"total": 0, "killed": 0})
            bc["total"] += 1
            bc["killed"] += bool(kn)
            if cls == "REL_STRENGTHEN":
                st = res["strengthening"]
                st["total"] += 1
                st["killedByNegative" if kn else ("killedByPositiveOnly" if kp else "surviving")] += 1
                continue
            res["loosening"] += 1
            bo["mutants"] += 1
            if kn:
                res["killed"] += 1
                bo["killed"] += 1
            else:
                bo["surviving"] += 1
                if kp:
                    res["positiveOnly"] += 1
                res["surviving"].append({"op": o["id"], "class": cls, "mutant": why, "brokePositive": kp,
                                         "negativesUsingOp": len(neg), "likelyEquivalent": "likely equivalent" in why})
    res["score"] = round(res["killed"] / res["loosening"], 3) if res["loosening"] else None
    eq = sum(1 for s in res["surviving"] if s["likelyEquivalent"])
    res["likelyEquivalent"] = eq
    res["scoreExcludingEquivalent"] = round(res["killed"] / (res["loosening"] - eq), 3) if res["loosening"] - eq else None
    return res


def run(path, record=None, controls=None):
    raw = open(path, "rb").read()
    p = json.loads(raw)
    t0 = time.time()
    out = {"schema": "peopleworks.atlas.wp6-mutation.v1", "tool": TOOL, "engine": ENGINE, "payload": os.path.basename(path),
           "sha256": hashlib.sha256(raw).hexdigest(), "killDefinition": "at least one negative scenario of the record fails as declared",
           "records": []}
    for r in p.get("records") or []:
        if record and r.get("occupationId") != record:
            continue
        res = mutate_record(r)
        if controls:
            extra = controls_as_negatives(r, controls)
            if extra:
                res2 = mutate_record(r, extra)
                res["withControls"] = {"controlsUsed": len(extra), "killed": res2["killed"], "loosening": res2["loosening"],
                                       "score": res2["score"], "surviving": len(res2["surviving"]),
                                       "newlyKilled": [s for s in res["surviving"] if (s["op"], s["class"], s["mutant"]) not in
                                                       {(t["op"], t["class"], t["mutant"]) for t in res2["surviving"]}]}
        out["records"].append(res)
    out["seconds"] = round(time.time() - t0, 1)
    return out


def main():
    a = sys.argv[1:]
    if not a or a[0].startswith("-"):
        print(__doc__)
        sys.exit(2)
    rec = a[a.index("--record") + 1] if "--record" in a else None
    n = int(a[a.index("--max-list") + 1]) if "--max-list" in a else 40
    ctl = []
    for i, x in enumerate(a):
        if x == "--controls":
            ctl += json.load(open(a[i + 1]))
    res = run(a[0], rec, ctl)
    if "--out" in a:
        json.dump(res, open(a[a.index("--out") + 1], "w"), indent=1)
    for r in res["records"]:
        print(f"{r['code']} {r['title']}: critical ops {r['criticalOps']}, mutants {r['mutants']} "
              f"(loosening {r['loosening']}, strengthening {r['strengthening']['total']}); KILLED {r['killed']}/{r['loosening']} "
              f"score {r['score']} (excl. {r['likelyEquivalent']} likely-equivalent: {r['scoreExcludingEquivalent']}); surviving {len(r['surviving'])} (of which break a positive only: {r['positiveOnly']})")
        if r.get("withControls"):
            w = r["withControls"]
            print(f"  with {w['controlsUsed']} reviewer controls as extra negatives: KILLED {w['killed']}/{w['loosening']} score {w['score']} "
                  f"(newly killed {len(w['newlyKilled'])}, still surviving {w['surviving']})")
        if r["baselineFailing"]:
            print(f"  WARNING baseline scenarios failing before mutation (excluded): {r['baselineFailing'][:8]}")
        if "--quiet" not in a:
            for s in r["surviving"][:n]:
                print(f"   SURVIVES {s['op']} {s['class']}: {s['mutant']}" + (f"  [breaks positive {s['brokePositive']}]" if s["brokePositive"] else "  [no scenario notices]"))
            if len(r["surviving"]) > n:
                print(f"   ... {len(r['surviving']) - n} more (see --out)")
    print(f"({res['seconds']}s)")


if __name__ == "__main__":
    main()
