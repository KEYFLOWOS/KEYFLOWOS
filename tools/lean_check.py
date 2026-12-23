#!/usr/bin/env python3
"""LC-D52a (owner 2026-12-12 live): the lean occupation dossier format and its checker.

A lean dossier (schema peopleworks.atlas.lean-dossier.v1) is one JSON file per occupation:
  occupationId, title, relevance {tier A|B|C, score, source}, sources {onet, product},
  coreDuties  [{id, duty, importance, rows}]             >= 3; each id cites an O*NET task row
  tools       [{category, example, row}]                 >= 1
  records     [{name, fields[>=1], basis}]               >= 2
  journey     [{step, duty, decision?: {question, branches[>=2]}}]  >= 4 steps, >= 1 decision
  ttNote      {status VERIFIED|PARTLY_VERIFIED|UNVERIFIED|PARTLY_VERIFIED_IN_PRODUCT_ONLY, text}
  productGaps [{duty, product, status covered|partial|missing, followUp}]  one row per core duty id;
              covered/partial cite product code as path:line; partial/missing carry a followUp
  roleAccess  [{role, module, access none|read|write|approve}]           >= 1
  approvals   [{decision, approverRole, moneyLimit (number or null)}]    (may be empty, then approvalsNote)
  ownedEvents [event prefix strings]                                      (may be empty, then ownedEventsNote)
  licensing   {required true|false|"unknown", body (string or null), status VERIFIED|UNVERIFIED}
Prints LEAN_OK <file> or LEAN_PROBLEMS <file> with one line per problem; exit 0 / 1.
With --onet DIR (the pinned O*NET 31.0 CSV folder), every coreDuties id must be a task of that occupation in
Task Statements, with the same statement text (source fidelity in code)."""
import csv, json, os, re, sys

SCHEMA = "peopleworks.atlas.lean-dossier.v1"
CITE = re.compile(r"[\w./-]+\.\w+:\d+")
TT = {"VERIFIED", "PARTLY_VERIFIED", "UNVERIFIED", "PARTLY_VERIFIED_IN_PRODUCT_ONLY"}
VALID_MECHANISMS = {f"M{i:02d}" for i in range(1, 13)} | {f"MECH:M{i:02d}" for i in range(1, 13)}
MECHANISM_CUTOFF_BATCH = 165  # LC-D53c: forward-only from L165+ so active L150-L164 batches never break


def _lean_batch_num(d):
    raw = str(d.get("batch") or d.get("authorBatch") or "")
    m = re.search(r"L(\d+)", raw)
    return int(m.group(1)) if m else None


def check_lean_mechanisms(d, require_mechanisms=False):
    """LC-D53c (EG-008): validate computational mechanism (M01-M12) & M11 llmJustification on coreDuties."""
    out = []
    bn = _lean_batch_num(d)
    must_have = bool(require_mechanisms or (bn is not None and bn >= MECHANISM_CUTOFF_BATCH))
    for x in d.get("coreDuties") or []:
        did = x.get("id")
        mech = x.get("mechanism")
        if mech is None:
            if must_have:
                out.append(f"coreDuty {did}: missing mechanism (M01-M12 required under LC-D53c / EG-008)")
            continue
        if str(mech) not in VALID_MECHANISMS:
            out.append(f"coreDuty {did}: invalid mechanism {mech!r} (must be M01-M12 or MECH:M01-MECH:M12)")
            continue
        if str(mech) in ("M11", "MECH:M11"):
            just = str(x.get("llmJustification") or "").strip()
            if len(just) < 15:
                out.append(
                    f"coreDuty {did}: mechanism {mech} requires llmJustification (>= 15 chars proving M01-M10 insufficient per LC-D40a / LC-D53c)"
                )
    return out


def tasks_for(onet_dir, occ):
    p = None
    for name in ("Task Statements.csv", "Task_Statements.csv", "task_statements.csv"):
        if os.path.exists(os.path.join(onet_dir, name)):
            p = os.path.join(onet_dir, name)
            break
    if p is None:
        raise SystemExit(f"LEAN_PROBLEMS: no O*NET task statements file in {onet_dir}")
    out = {}
    with open(p, newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if r.get("O*NET-SOC Code") == occ:
                out[str(r.get("Task ID"))] = (r.get("Task") or "").strip()
    return out


ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCOPE_EXCLUSIONS_PATH = os.path.join(ROOT, "scope", "V1-SCOPE-EXCLUSIONS.json")


def check_v1_scope_exclusions(d, scope_path=SCOPE_EXCLUSIONS_PATH):
    """LC-D55b (owner 2026-12-13 live): refuse v1-excluded occupations and enforce scoped occupation bounds."""
    if not os.path.exists(scope_path):
        return []
    cfg = json.load(open(scope_path, encoding="utf-8"))
    occ = str(d.get("occupationId") or "")
    out = []
    excl = cfg.get("excludedOccupations") or {}
    if occ in excl:
        out.append(
            f"LC_D55B_V1_EXCLUDED_OCCUPATION {occ}: excluded for v1 ({excl[occ].get('followUp')}: {excl[occ].get('ruling')})"
        )
    scoped = cfg.get("scopedOccupations") or {}
    if occ in scoped:
        req_terms = [t.lower() for t in (scoped[occ].get("requiredTerms") or [])]
        scope_blob = json.dumps(
            {"scopeNote": d.get("v1Scope"), "ttNote": d.get("ttNote"), "notes": d.get("notes")}
        ).lower()
        if req_terms and not all(t in scope_blob for t in req_terms):
            out.append(
                f"LC_D55B_V1_SCOPE_BOUNDARY_MISSING {occ}: must declare v1 scope boundary containing {req_terms} ({scoped[occ].get('allowedScope')})"
            )
    return out


ONET_CODE = re.compile(r"\d{2}-\d{4}\.\d{2}")


def check_global_label(d, onet_dir=None, scope_path=SCOPE_EXCLUSIONS_PATH):
    """LC-D69a (owner 2026-12-23 live): a lean dossier for a global label (occupationId PW-DISC-<16 hex>) is anchored on
    O*NET: globalLabel {id = occupationId, title, source}; anchorOnetCodes, 1+ O*NET codes, none excluded for v1; every
    coreDuty is anchored {anchor: one of anchorOnetCodes, id: an O*NET task id of that anchor} or label-specific
    {labelSpecific: true, source}; at least one of each (an alias, not a dossier, fits a label with no duty of its own).
    With onet_dir the anchored duties are checked against the anchor's Task Statements."""
    occ = str(d.get("occupationId") or "")
    if not occ.startswith("PW-DISC-"):
        return []
    out = []
    gl = d.get("globalLabel") if isinstance(d.get("globalLabel"), dict) else {}
    if gl.get("id") != occ or not str(gl.get("title") or "").strip() or not str(gl.get("source") or "").strip():
        out.append("LC_D69A_GLOBAL_LABEL: globalLabel needs id (= occupationId), title and source")
    anchors = d.get("anchorOnetCodes")
    if not isinstance(anchors, list) or not anchors or not all(isinstance(a, str) and ONET_CODE.fullmatch(a) for a in anchors):
        out.append("LC_D69A_ANCHORS: anchorOnetCodes needs 1+ O*NET codes")
        anchors = []
    excl = (json.load(open(scope_path, encoding="utf-8")).get("excludedOccupations") or {}) if os.path.exists(scope_path) else {}
    for a in anchors:
        if a in excl:
            out.append(f"LC_D69A_ANCHOR_EXCLUDED {a}: excluded for v1 ({excl[a].get('followUp')})")
    n_anch = n_lab = 0
    tasks = {}
    for x in d.get("coreDuties") or []:
        did = x.get("id")
        if x.get("labelSpecific") is True:
            n_lab += 1
            if not str(x.get("source") or "").strip():
                out.append(f"LC_D69A_LABEL_DUTY_SOURCE coreDuty {did}: a label-specific duty cites its source")
            continue
        if x.get("anchor") not in anchors:
            out.append(f"LC_D69A_DUTY_UNANCHORED coreDuty {did}: anchor must be one of anchorOnetCodes, or labelSpecific true")
            continue
        n_anch += 1
        if onet_dir:
            if x["anchor"] not in tasks:
                tasks[x["anchor"]] = tasks_for(onet_dir, x["anchor"])
            t = tasks[x["anchor"]].get(str(did))
            if t is None:
                out.append(f"LC_D69A_NOT_ANCHOR_TASK coreDuty {did}: not a task of {x['anchor']} in O*NET Task Statements")
            elif t != str(x.get("duty")).strip():
                out.append(f"LC_D69A_NOT_ANCHOR_TASK coreDuty {did}: statement differs from O*NET")
    if not n_anch:
        out.append("LC_D69A_NO_ANCHORED_DUTY: at least one coreDuty is an O*NET task of an anchor code")
    if not n_lab:
        out.append("LC_D69A_NO_LABEL_DUTY: at least one coreDuty is specific to the label (else record it as an alias)")
    return out


def problems(d, onet_dir=None, require_mechanisms=False):
    out = []
    req = lambda c, m: out.append(m) if not c else None
    req(d.get("schema") == SCHEMA, f"schema must be {SCHEMA}")
    occ = str(d.get("occupationId") or "")
    req(re.fullmatch(r"\d{2}-\d{4}\.\d{2}|PW-DISC-[0-9a-f]{16}", occ), "occupationId must be an O*NET code or PW-DISC id")
    out.extend(check_v1_scope_exclusions(d))
    out.extend(check_global_label(d, onet_dir))
    req(isinstance(d.get("title"), str) and d["title"].strip(), "title missing")
    rel = d.get("relevance") or {}
    req(rel.get("tier") in ("A", "B", "C"), "relevance.tier must be A, B or C")
    duties = d.get("coreDuties") or []
    req(len(duties) >= 3, "coreDuties needs at least 3")
    ids = []
    for x in duties:
        req(x.get("id") and x.get("duty") and x.get("rows"), f"coreDuty {x.get('id')} needs id, duty and source rows")
        ids.append(str(x.get("id")))
    req(len(set(ids)) == len(ids), "coreDuties ids repeat")
    req(len(d.get("tools") or []) >= 1, "tools needs at least 1")
    recs = d.get("records") or []
    req(len(recs) >= 2 and all(r.get("name") and r.get("fields") for r in recs), "records needs at least 2, each with fields")
    jr = d.get("journey") or []
    req(len(jr) >= 4, "journey needs at least 4 steps")
    decs = [s for s in jr if isinstance(s.get("decision"), dict)]
    req(any(len(s["decision"].get("branches") or []) >= 2 for s in decs), "journey needs at least 1 decision with 2+ branches")
    tt = d.get("ttNote") or {}
    req(tt.get("status") in TT and tt.get("text"), f"ttNote needs status in {sorted(TT)} and text")
    gaps = d.get("productGaps") or []
    gd = {str(g.get("duty")) for g in gaps}
    miss = [i for i in ids if i not in gd]
    req(not miss, f"productGaps has no row for core duties {miss[:5]}")
    for g in gaps:
        st = g.get("status")
        if st not in ("covered", "partial", "missing"):
            out.append(f"productGaps {g.get('duty')}: status must be covered, partial or missing")
            continue
        if st in ("covered", "partial") and not CITE.search(str(g.get("product") or "")):
            out.append(f"productGaps {g.get('duty')}: {st} must cite product code as path:line")
        if st in ("partial", "missing") and not g.get("followUp"):
            out.append(f"productGaps {g.get('duty')}: {st} needs a followUp")
    ra = d.get("roleAccess") or []
    req(ra and all(r.get("role") and r.get("module") and r.get("access") in ("none", "read", "write", "approve") for r in ra),
        "roleAccess needs rows of {role, module, access none|read|write|approve}")
    ap = d.get("approvals")
    req(isinstance(ap, list) and (ap or d.get("approvalsNote")), "approvals must be a list (empty only with approvalsNote)")
    for a in ap or []:
        if not (a.get("decision") and a.get("approverRole") and (a.get("moneyLimit") is None or isinstance(a.get("moneyLimit"), (int, float)))):
            out.append(f"approvals row {a.get('decision')}: needs decision, approverRole, moneyLimit number or null")
    oe = d.get("ownedEvents")
    req(isinstance(oe, list) and (oe or d.get("ownedEventsNote")), "ownedEvents must be a list (empty only with ownedEventsNote)")
    lic = d.get("licensing") or {}
    req(lic.get("required") in (True, False, "unknown") and lic.get("status") in ("VERIFIED", "UNVERIFIED"),
        "licensing needs required true|false|unknown and status VERIFIED|UNVERIFIED")
    out.extend(check_lean_mechanisms(d, require_mechanisms=require_mechanisms))
    if onet_dir and occ[:2].isdigit():
        tk = tasks_for(onet_dir, occ)
        for x in duties:
            t = tk.get(str(x.get("id")))
            if t is None:
                out.append(f"coreDuty {x.get('id')}: not a task of {occ} in O*NET Task Statements")
            elif t != str(x.get("duty")).strip():
                out.append(f"coreDuty {x.get('id')}: statement differs from O*NET")
    return out


def main(argv):
    onet = None
    require_mechanisms = False
    if "--require-mechanisms" in argv:
        require_mechanisms = True
        argv = [a for a in argv if a != "--require-mechanisms"]
    if "--onet" in argv:
        k = argv.index("--onet"); onet = argv[k + 1]; argv = argv[:k] + argv[k + 2:]
    rc = 0
    for f in argv:
        ps = problems(json.load(open(f)), onet, require_mechanisms=require_mechanisms)
        if ps:
            rc = 1
            print(f"LEAN_PROBLEMS {f}")
            for p in ps:
                print("  " + p)
        else:
            print(f"LEAN_OK {f}")
    return rc


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
