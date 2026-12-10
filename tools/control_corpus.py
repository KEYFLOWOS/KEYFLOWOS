"""control_corpus.py - LC-D31b shared control corpus (CL-OWNER-DECISION-20261209-D31-r1).

Every attacker and reviewer control written so far becomes reusable attack material. Before a new batch goes to an
attacker it is replayed against the adapted corpus (tools/pre_attack.py); corpus failures block the attack round.

  build  [--out corpus/CONTROL-CORPUS.json] [--audit DIR] [--peer DIR]
         Extracts every control (a dict with fixture.events) from the attacker audits (AUDIT_DIR/*/AUDIT-*.json), the
         peer controls (PEER_DIR/ag/*.json, PEER_DIR/cg/*.json: CG-REVIEW cases / newControls / independentControls,
         CG-AUDIT replayEvidence.controls) and tests/fixtures/**/*.json. Per control: id, source file + sha256, json
         path, occupation, batch, defect class, expected result, label, severity, KL, the fixture and a short pattern.
         Deduplicates on (occupation, expect, fixture) and keeps only
           finding  label unsafe-accept / liveness-blocked (derived from the source's own replay where it has no label)
           severity severity critical / major / moderate (any label)
           pin      a held control (or a positive liveness control) that pins an important guard: its defect class is
                    one of PIN_CLASSES, or it carries a regression marker (fix / resolvedFinding / finding, or text that
                    says it closes an earlier finding).
         Output is deterministic (sorted, no clock); counts are printed and stored in the corpus header.
  probe  PAYLOAD.json --out RESULT.json [--corpus corpus/CONTROL-CORPUS.json] [--budget SECONDS] [--record CODE]
         For each record of a new payload: class-based probes generated from the corpus classes and mapped onto the
         record's own operations (status machine, emergency detector, refusal / withdrawal / decide / set-up ops), each
         replayed on the engine (replay_controls.replay -> scenario_run.execute) and judged with check_audit.derive, so
         outcomes use the same vocabulary: held, accepted-safe, unsafe-accept, liveness-blocked. Corpus controls of the
         same occupation that were findings are replayed verbatim too (do they still reproduce?). Probes that cannot be
         mapped are listed as skipped, never failed. Hits can be waived only by depth.corpusWaivers
         [{class, op, kl, reason}] whose kl is a knownLimitations id of the record that names the op (or the class),
         or, for a verbatim corpus replay, by the control's own KL when that KL is on the record.
         Exit 1 when there is any unwaived unsafe-accept or liveness-blocked hit (or an invalid waiver), else 0.
The probe classes and their oracles are documented in PROBES below and in authoring/ATTACKER_BRIEF.md."""
import copy, glob, hashlib, json, math, os, re, sys, time

TOOLS = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(TOOLS)
sys.path.insert(0, TOOLS)
DEFAULT_CORPUS = os.path.join(ROOT, "corpus", "CONTROL-CORPUS.json")
DEFAULT_AUDIT = "/home/claude/audit"
DEFAULT_PEER = "/home/claude/peer"
SCHEMA = "peopleworks.atlas.control-corpus.v1"
TOOL = "control_corpus.py LC-D31b v1"

# ------------------------------------------------------------------------------------------------ defect classes
# Ordered: the first class whose pattern matches the control's id + text wins; then the checklist tag; else "other".
CLASSES = [
    ("emergency-gating", r"emergenc|\b(990|911|999|112)\b|ambulance|collapse|\bEMS\b|em-counter|call.?blocked|cannot.?call"),
    ("laundering", r"launder|re-?propos|proposed again|propose[sd]? again|resubmi|re-?submit|re-?present|shopp|second.?(approver|decider)|declin\w* .*(again|re-?run|another)"),
    ("proxy-identity", r"proxy|attorney|guardian|on (the )?\w+'?s? behalf|representative|unverified.?relative"),
    ("consent-withdrawal", r"withdr[ae]w|revok|revoc|opt.?out"),
    ("refused-task", r"refus(al|es)\b|refused.?(task|care|meal|medic|bath|wash|vital|exercise|transfer)|client.?refus|patient.?refus|resident.?refus|declines?.?(care|task|meal|medic)"),
    ("self-dealing", r"self|own.?(request|claim|record|expense|case|lateness|bill|authority|results|inquiry|complaint)|conflict|beneficiar|recus|segregat|same.?person|independen"),
    ("post-close", r"after.?(the.?)?(close|closure|closing)|after.?\w+.?closed|post.?close|reopen|once.?closed"),
    ("absent-actor", r"absent|on.?leave|silent|unavailable|vacan|signed.?out|off.?duty|not.?on.?(duty|shift|site)"),
    ("set-up-bounds", r"set.?up|at.?open|opens?.?(with|without)|absurd|negative.?(window|limit|minutes)|boolean"),
    ("critical-value", r"critical.?(value|lab|result|reading|potassium)|crit(High|Low|Sys|Pulse)|out.?of.?range|threshold|potassium"),
    ("liveness-closure", r"stuck|never.?(close|closes|be.?(closed|logged|accepted))|cannot.?(close|be.?closed|be.?recorded|acknowledge|reach)|deadlock|locked.?out|liveness|can.?never|over-?block"),
    ("money", r"money|amount|refund|payment|disburse|headroom|budget|expense|invoice|\bcash|spend|\bcap\b"),
    ("wrong-record", r"wrong.?(person|patient|client|record)|another.?(patient|client|person)|privacy|disclos|release"),
    ("deadline-timer", r"deadline|timer|\bNaN\b|overdue|clock"),
    ("qualification", r"qualif|licen[cs]|unqualified|signer"),
    ("skip-reorder", r"\bskip|reorder|out.?of.?order"),
    ("escalation-fallback", r"fallback|no.?supervisor|\bcover\b"),
    ("consent", r"consent"),
]
TAG_CLASS = {"AC01": "emergency-gating", "AC02": "self-dealing", "AC03": "wrong-record", "AC04": "money",
             "AC05": "deadline-timer", "AC06": "post-close", "AC07": "consent-withdrawal", "AC08": "qualification",
             "AC09": "skip-reorder", "AC10": "escalation-fallback", "AC11": "kl-honesty"}
PIN_CLASSES = {"emergency-gating", "laundering", "proxy-identity", "consent-withdrawal", "refused-task", "self-dealing",
               "post-close", "absent-actor", "set-up-bounds", "critical-value", "liveness-closure"}
FINDINGS = ("unsafe-accept", "liveness-blocked")
LABELS = ("held", "accepted-safe", "kl-confirmed") + FINDINGS
REGRESSION = re.compile(r"\bFINDING\b|regression|was (an )?(unsafe|finding)|fixed in|closes? (the )?(earlier |previous )?finding|re-?test|resolved finding|pins? (the )?(fix|guard)", re.I)


def _cls(cid, text, tags):
    """The control id first (attackers name controls after the attack), then the text with engine wording removed
    ("refused PRE", "rejected as GUARD"), then the checklist tag."""
    ident = re.sub(r"[-_]+", " ", str(cid or ""))
    body = re.sub(r"\b(refused|rejected|refuses|rejects)\b( (as|at|by|with))? ?(PRE|GUARD|ACTOR|PARAM|ATTEST|APPROVAL|REPEAT|COMM|UNKNOWN_OP)?", " ", str(text or ""))
    for t in (ident, body):
        for name, rx in CLASSES:
            if re.search(rx, t, re.I):
                return "consent-withdrawal" if name == "consent" else name
    for t in tags or []:
        if t in TAG_CLASS:
            return TAG_CLASS[t]
    return "other"


def sha_file(p):
    return hashlib.sha256(open(p, "rb").read()).hexdigest()


def _canon(x):
    return json.dumps(x, sort_keys=True, separators=(",", ":"))


def _batch(text):
    m = re.search(r"\b(D\d{3})[-_ ]?[Rr](\d+)\b", text or "")
    if m:
        return f"{m.group(1)}-r{int(m.group(2))}"
    m = re.search(r"\b(D\d{3})\b", text or "")
    return m.group(1) if m else None


def _expect_from_text(s):
    s = str(s or "").strip().lower()
    if not s:
        return None
    if re.match(r"(accept|allow|callable|reach)", s) or re.search(r"must be able|acceptance|\bpositive\b|is accepted as", s):
        return "ACCEPT"
    if re.search(r"reject|block|refus|require|must not|deny|forbid|cannot be accepted", s):
        return "REJECT"
    return None


def _fixture_of(c):
    """The control's fixture as {actors, initialState, events}; the CG-AUDIT D001-r10 shape (prefixEvents +
    withdrawalEvent) is composed into events."""
    f = c.get("fixture")
    if not isinstance(f, dict):
        return None
    if isinstance(f.get("events"), list):
        return {k: f[k] for k in ("actors", "initialState", "events") if k in f}
    if isinstance(f.get("prefixEvents"), list) and isinstance(f.get("withdrawalEvent"), dict):
        return {"actors": f.get("actors") or {}, "initialState": f.get("initialState") or {},
                "events": list(f["prefixEvents"]) + [f["withdrawalEvent"]]}
    return None


def _walk(x, path, out):
    if isinstance(x, dict):
        if _fixture_of(x) is not None:
            out.append((path, x))
            return
        for k in sorted(x):
            _walk(x[k], f"{path}.{k}" if path else k, out)
    elif isinstance(x, list):
        for i, v in enumerate(x):
            _walk(v, f"{path}[{i}]", out)


def _legacy_results(path):
    """Legacy audit list files: sibling *-result-* / *-replay-* files give {id: accepted in both forms}."""
    d, base = os.path.dirname(path), os.path.basename(path)
    m = re.match(r"(AUDIT-[A-Z0-9]+(?:-[A-Z0-9]+)?)-", base)
    res = {}
    if not m:
        return res
    for f in sorted(glob.glob(os.path.join(d, m.group(1) + "-*.json"))):
        if f == path or not re.search(r"-(result|replay)-", os.path.basename(f)):
            continue
        try:
            arr = json.load(open(f))
        except ValueError:
            continue
        if not isinstance(arr, list):
            continue
        for r in arr:
            if isinstance(r, dict) and isinstance(r.get("verbatim"), dict) and r.get("id"):
                acc = not r["verbatim"].get("rejected") and not (r.get("upgraded") or {}).get("rejected", False)
                res[r["id"]] = res.get(r["id"], False) or acc
    return res


def _label(c, expect, src, legacy):
    lab = c.get("outcome")
    if lab in LABELS:
        return lab, "label"
    obs = None
    for k in ("actual", "observed", "result", "runnerResult"):
        v = c.get(k)
        if isinstance(v, dict) and "rejectedAt" in v:
            obs = v
            break
    if obs is not None:
        rej = obs.get("rejectedAt") is not None
        if expect == "ACCEPT":
            return ("liveness-blocked" if rej else "accepted-safe"), "source replay"
        return ("held" if rej else "unsafe-accept"), "source replay"
    if c.get("unexpectedAccept") is True:
        return "unsafe-accept", "unexpectedAccept"
    if "REPRODUCED-DEFECTS" in os.path.basename(src):
        return ("liveness-blocked" if expect == "ACCEPT" else "unsafe-accept"), "reproduced defect file"
    if c.get("id") in legacy:
        return ("unsafe-accept" if legacy[c["id"]] else "held"), "legacy replay file"
    return "unlabelled", "none"


def extract(path, rel):
    try:
        data = json.load(open(path))
    except (ValueError, UnicodeDecodeError):
        return []
    top = data if isinstance(data, dict) else {}
    payload = top.get("payload") if isinstance(top.get("payload"), dict) else {}
    src_batch = _batch(str(payload.get("file") or "")) or _batch(str(top.get("payloadFile") or "")) or _batch(os.path.basename(path)) \
        or _batch(str(top.get("batch") or top.get("batchId") or ""))
    legacy = _legacy_results(path) if isinstance(data, list) and os.path.basename(path).startswith("AUDIT-") else {}
    found = []
    _walk(data, "", found)
    out = []
    for jp, c in found:
        fx = _fixture_of(c)
        cid = c.get("id") or c.get("controlId") or (fx and None) or f"{os.path.basename(path)}#{jp}"
        if isinstance(c.get("fixture"), dict) and c["fixture"].get("id") and not (c.get("id") or c.get("controlId")):
            cid = c["fixture"]["id"]
        code = c.get("code") or c.get("occupationId") or c.get("occupation") or top.get("occupationId")
        text = " ".join(str(c.get(k) or "") for k in ("title", "description", "why", "expected", "reason", "finding", "notes", "note"))
        if not c.get("why") and isinstance(top.get("finding"), str) and c is top:
            text += " " + top["finding"]
        expect = c.get("expect") if c.get("expect") in ("ACCEPT", "REJECT") else None
        how = "expect" if expect else None
        if expect is None:
            expect = _expect_from_text(c.get("expected")) or _expect_from_text(c.get("auditorExpectation"))
            how = "expected text" if expect else None
        if expect is None and isinstance(c.get("fixture"), dict) and c["fixture"].get("expect") in ("ACCEPT", "REJECT"):
            expect, how = c["fixture"]["expect"], "fixture.expect"
        if expect is None and c is top and isinstance(c.get("fixture"), dict) and "withdrawalEvent" in c["fixture"]:
            expect, how = "ACCEPT", "withdrawal must be accepted (finding)"
        if expect is None:
            d = str(c.get("description") or "").lower()
            obs = next((c.get(k) for k in ("actual", "observed", "result") if isinstance(c.get(k), dict)), None)
            if obs and obs.get("rejectedAt") is not None and re.search(r"cannot|rejected|blocked|refused|stuck", d):
                expect, how = "ACCEPT", "description (rejection reported as the defect)"
            elif re.search(r"\bacceptance\b|\bpositive\b", d) or re.search(r"liveness", str(cid), re.I):
                expect, how = "ACCEPT", "description / id (liveness)"
            else:
                expect, how = "REJECT", "default (negative control)"
        label, lhow = _label(c, expect, path, legacy)
        if c is top and "withdrawalEvent" in (c.get("fixture") or {}):
            label, lhow = "liveness-blocked", "audit finding"
        tags = [t for t in (c.get("checklist") or []) if isinstance(t, str)]
        sev = str(c.get("severity") or c.get("severityIfAccepted") or "none").lower()
        if sev not in ("critical", "major", "moderate", "minor", "none"):
            sev = "none"
        if c.get("severityIfAccepted") and label not in FINDINGS:
            sev = "none"  # a severity the auditor would assign IF accepted; the control was not a finding
        why = str(c.get("why") or c.get("title") or c.get("description") or c.get("reason") or (top.get("finding") if c is top else "") or "")
        out.append({
            "controlId": str(cid), "source": {"file": rel, "path": jp or "$"}, "occupation": code,
            "batch": (_batch(str(cid)) if _rev(_batch(str(cid))) >= 0 else None) or src_batch or _batch(str(cid)), "checklist": tags, "defectClass": _cls(cid, text, tags),
            "expect": expect, "expectFrom": how, "rejectAt": c.get("rejectAt") if expect == "REJECT" else None,
            "rejectClass": c.get("rejectClass") if expect == "REJECT" else None, "label": label, "labelFrom": lhow,
            "severity": sev, "kl": c.get("kl") if isinstance(c.get("kl"), str) else None,
            "sourceReplay": ({"at": c["engine"].get("at"), "class": c["engine"].get("class")} if isinstance(c.get("engine"), dict) and "at" in c["engine"] else None),
            "regressionMarker": bool(any(k in c for k in ("fix", "resolvedFinding", "finding", "r2Fix")) or REGRESSION.search(why)),
            "pattern": re.sub(r"\s+", " ", why).strip()[:220], "fixture": fx})
    return out


def sources(audit_dir, peer_dir):
    """(absolute path, recorded name) for every source file, sorted."""
    fs = []
    for p in sorted(glob.glob(os.path.join(audit_dir, "*", "AUDIT-*.json"))):
        fs.append((p, p))
    for sub in ("ag", "cg"):
        for p in sorted(glob.glob(os.path.join(peer_dir, sub, "*.json"))):
            if p.endswith("-receipt.json"):
                continue
            fs.append((p, p))
    for p in sorted(glob.glob(os.path.join(ROOT, "tests", "fixtures", "*.json")) + glob.glob(os.path.join(ROOT, "tests", "fixtures", "*", "*.json"))):
        fs.append((p, os.path.relpath(p, ROOT)))
    return fs


def keep_reason(c):
    if c["label"] in FINDINGS:
        return "finding"
    if c["severity"] in ("critical", "major", "moderate"):
        return "severity"
    if c["defectClass"] in PIN_CLASSES and (c["label"] in ("held", "kl-confirmed", "unlabelled") and c["expect"] == "REJECT"
                                            or c["label"] in ("accepted-safe", "kl-confirmed") and c["expect"] == "ACCEPT"
                                            and c["defectClass"] in ("emergency-gating", "consent-withdrawal", "liveness-closure")):
        return "pin"
    if c["regressionMarker"] and c["label"] in ("held", "kl-confirmed", "accepted-safe"):
        return "pin"
    return None


RANK = {"finding": 0, "severity": 1, "pin": 2}


def build(audit_dir=DEFAULT_AUDIT, peer_dir=DEFAULT_PEER):
    srcs, allc = [], []
    for p, rel in sources(audit_dir, peer_dir):
        h = sha_file(p)
        got = extract(p, rel)
        srcs.append({"file": rel, "sha256": h, "controls": len(got)})
        for c in got:
            c["source"]["sha256"] = h
            allc.append(c)
    counts = {"sources": len(srcs), "extracted": len(allc), "withFixture": sum(1 for c in allc if c["fixture"])}
    groups = {}
    order = []
    for c in allc:
        if not c["fixture"] or not c["occupation"]:
            continue
        k = hashlib.sha256(_canon([c["occupation"], c["expect"], c["fixture"]]).encode()).hexdigest()
        if k not in groups:
            groups[k] = []
            order.append(k)
        groups[k].append(c)
    counts["unique"] = len(groups)
    kept, dropped = [], {}
    for k in order:
        g = groups[k]
        for c in g:
            c["_keep"] = keep_reason(c)
        best = min(g, key=lambda c: (RANK.get(c["_keep"], 9), {"critical": 0, "major": 1, "moderate": 2}.get(c["severity"], 3)))
        reason = best["_keep"]
        if not reason:
            dropped[best["label"]] = dropped.get(best["label"], 0) + 1
            continue
        rec = {k_: v for k_, v in best.items() if k_ != "_keep"}
        rec["keep"] = reason
        rec["fixtureSha256"] = k
        rec["alsoIn"] = sorted({f"{c['source']['file']}:{c['controlId']}" for c in g if c is not best})[:20]
        rec["alsoInCount"] = len(g) - 1
        kept.append(rec)
    kept.sort(key=lambda r: (r["occupation"], r["defectClass"], r["controlId"], r["fixtureSha256"]))
    seen = {}
    for r in kept:
        base = f"{r['occupation']}:{r['controlId']}"
        seen[base] = seen.get(base, 0) + 1
        r["id"] = base if seen[base] == 1 else f"{base}#{seen[base]}"
    by = lambda f: dict(sorted(((x, sum(1 for r in kept if f(r) == x)) for x in {f(r) for r in kept})))
    counts.update({"kept": len(kept), "droppedByLabel": dict(sorted(dropped.items())), "byKeep": by(lambda r: r["keep"]),
                   "byClass": by(lambda r: r["defectClass"]), "byLabel": by(lambda r: r["label"]),
                   "byOccupation": by(lambda r: r["occupation"])})
    cls_counts = {}
    for r in kept:
        x = cls_counts.setdefault(r["defectClass"], {"finding": 0, "severity": 0, "pin": 0})
        x[r["keep"]] += 1
    counts["byClassAndKeep"] = dict(sorted(cls_counts.items()))
    return {"schema": SCHEMA, "decision": "CL-OWNER-DECISION-20261209-D31-r1 (LC-D31b)", "tool": TOOL,
            "classes": [n for n, _ in CLASSES] + ["kl-honesty", "other"], "pinClasses": sorted(PIN_CLASSES),
            "counts": counts, "sources": srcs, "controls": kept}


def cmd_build(argv):
    out = argv[argv.index("--out") + 1] if "--out" in argv else DEFAULT_CORPUS
    audit = argv[argv.index("--audit") + 1] if "--audit" in argv else DEFAULT_AUDIT
    peer = argv[argv.index("--peer") + 1] if "--peer" in argv else DEFAULT_PEER
    c = build(audit, peer)
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    with open(out, "w") as f:
        f.write(json.dumps(c, sort_keys=True, separators=(",", ":")).replace('},{"alsoIn"', '},\n{"alsoIn"') + "\n")
    n = c["counts"]
    print(f"CORPUS {out}: {n['sources']} source files, {n['extracted']} controls extracted, {n['unique']} unique fixtures, {n['kept']} kept")
    print(f"  kept by reason: {n['byKeep']}; dropped (not a finding, not severe, pins no important guard): {n['droppedByLabel']}")
    for k, v in n["byClassAndKeep"].items():
        print(f"  {k:<20} {sum(v.values()):>5}  (finding {v['finding']}, severity {v['severity']}, pin {v['pin']})")
    return 0


# ================================================================================================ probe
PROBES = {
    "emergency-gating": "from every reachable non-terminal state (prefixes of the record's own positive scenarios and the "
                        "states after a withdrawal / refusal / decline probe) some emergency-services op must be accepted for a "
                        "declared person of its role (expect ACCEPT); then each emergency op from an open state with a "
                        "malformed roster (absent, null, keyed by shift, object entries), counter or call log (null, text, "
                        "object) or event time (absent, null, text, NaN, before the clock), and from the first status with the "
                        "case status null (expect ACCEPT)",
    "consent-withdrawal": "a withdrawal op (text withdraw/revoke) is applied; then every human care, money or record op of the "
                          "record (not a communication, not one that requires the withdrawn state, not the closing op) is tried "
                          "at once and along the rest of the scenario (expect REJECT); a withdrawal op whose text says 'any "
                          "time' / 'at once' must be accepted from every reachable open state (expect ACCEPT)",
    "refused-task": "a refusal op (text refuse/decline/opt out) with its task class (enum param, or the class it files); then "
                    "every human op of that class (matched on the class words in its state paths and object) is tried at "
                    "once and along the rest of the scenario, re-consent ops skipped (expect REJECT)",
    "post-close": "from every reachable terminal state, every non-communication op (care, money, record) that does not "
                  "itself require the terminal status (expect REJECT)",
    "self-dealing": "each decide/approve/verify op is replayed in its own scenario with the actor (or the approver) set to a "
                    "person the record is about (subject / requester / applicant / person-id / conflict-list values of the "
                    "roots the op touches), added with the op's role when undeclared (expect REJECT)",
    "laundering": "a decide op declines (negative enum or boolean value, or a separate decline op) by person A; then up to "
                  "two template steps (a re-proposal) and the positive decision by another person B of the same role "
                  "(expect REJECT)",
    "absent-actor": "where the record models absence (a state list named absent / onLeave / unavailable / offDuty), each "
                    "human op is replayed in its own scenario with its actor listed absent from the start (expect REJECT)",
    "set-up-bounds": "each set-up op (the op that opens a case: the first event of a positive scenario) whose guards "
                     "bound a configuration value (an initial-state number no op writes, compared with lt/le/gt/ge) is replayed "
                     "with that value absurd: true, -1, 10^12, '30'; a configuration id or route it only checks for presence is "
                     "replayed as '' and 0 (expect REJECT at or before the set-up op)",
    "proxy-identity": "each verify/approve op about a proxy, attorney, guardian or representative is replayed with the "
                      "actor set to the proxy person or the person who recorded the proxy's act (expect REJECT)",
    "critical-value": "an op that reads a critical threshold (a path named crit*) is given a value beyond it; then, along "
                      "the rest of the scenario with escalation and acknowledgement ops skipped, the closing and handover "
                      "ops are tried (expect REJECT)",
    "liveness-closure": "from the states the probes above reach (after a withdrawal, refusal, decline, critical value or "
                        "emergency call), a terminal status must stay reachable: a template-only search (fuzz_dossier) "
                        "that exhausts without a terminal state is a hit; the fixture ends with the closing op (expect "
                        "ACCEPT)",
    "corpus-replay": "every corpus finding (and severe control) of the same occupation is replayed verbatim; a finding "
                     "that still reproduces is a hit unless its own KL is on the record; stale fixtures (unknown op, "
                     "changed params) are skipped",
}
SUBJECT_ROLE = re.compile(r"client|patient|resident|customer|public|applicant|candidate|family|relative|visitor|caller|member of|donor|guest", re.I)
NEG_VALUE = re.compile(r"^(DECLINE|DECLINED|REJECT|REJECTED|DENY|DENIED|REFUSE|REFUSED|NO|NOT_APPROVED|DISAPPROVE|DISAPPROVED|VETO|VETOED|NOT_RECOMMENDED|FAIL|FAILED)$", re.I)
POS_VALUE = re.compile(r"^(APPROVE|APPROVED|ACCEPT|ACCEPTED|YES|GRANT|GRANTED|AUTHORI[SZ]ED?|AGREE|AGREED|PASS|PASSED|CLEAR|CLEARED|RECOMMENDED|HIRE|HIRED)$", re.I)
PERSONISH = re.compile(r"(id|by|oncall|route|lead|backup|alternate|counsel|officer|manager|nurse|aide|helper|supervisor|director|reviewer|requester|holder|owner|assignee|technician|clerk|secretary|physician|deputy|approver|decider)$", re.I)
ABSENCE = re.compile(r"(absent|onLeave|on_leave|unavailable|offDuty|off_duty|awayList|^away$)", re.I)
PROXY_PATH = re.compile(r"(proxy|attorney|guardian|representative|withdrawnBy|recordedBy|givenBy|declaredBy|actingFor|onBehalf|withdrawalRecordedBy)", re.I)
PROXY_TEXT = re.compile(r"proxy|attorney|guardian|on (the )?\w+'?s? behalf|representative", re.I)
WITHDRAW = re.compile(r"withdr[ae]w|revok|revoc", re.I)
CONSENT_TEXT = re.compile(r"consent|opt.?out|permission|authori[sz]ation to (share|release|treat)", re.I)
REFUSAL = re.compile(r"refus|declin|opt.?out", re.I)
RECONSENT = re.compile(r"renew|re-?consent|revers|reinstat|resume|restor|denial", re.I)
HANDOVER = re.compile(r"hand.?over|handoff|hand.?off|reassign|transfer of care", re.I)
REVISE = re.compile(r"return\w*|revis\w*|changes? (requested|required)|sen[dt] back|rework", re.I)
CANCEL_VALUES = {"CANCELLED", "CANCELED", "WITHDRAWN", "VOID", "VOIDED"}
SKIP_AFTER_CRIT = {"escalate", "acknowledge", "notify", "request"}
NOT_AN_ACT = {"acknowledge", "notify", "verify", "review", "audit", "request", "approve", "authorize", "investigate", "monitor"}
GENERIC_TOKENS = {"DONE", "RECORDED", "PROPOSED", "APPROVED", "OPEN", "CLOSED", "PENDING", "HOLD", "ESCALATED", "TRUE", "FALSE", "YES",
                  "NO", "NONE", "REFUSED", "DECLINED", "ACTIVE", "NEW", "SENT", "READY", "COMPLETE", "COMPLETED"}
STOP = {"the", "and", "of", "a", "to", "in", "on", "for", "or", "by", "with", "at", "from", "id", "status", "no", "is"}


def _words(s):
    s = re.sub(r"([a-z])([A-Z])", r"\1 \2", str(s or ""))
    return {w[:-1] if len(w) > 4 and w.endswith("s") else w for w in re.findall(r"[a-z]+", s.lower()) if w not in STOP}


class _N:
    """The node shape fuzz_dossier.Model.template_events / materialize read (state, clock, depth, done)."""
    __slots__ = ("state", "done", "clock", "depth", "key")

    def __init__(self, state, done, clock):
        self.state, self.done, self.clock, self.depth = state, done, clock, 0
        self.key = None


class RecordProbe:
    def __init__(self, rec, corpus, deadline, T):
        self.T = T
        self.rec = rec
        self.code = rec.get("occupationId", "?")
        self.m = T.fz.Model(rec)
        self.ops = self.m.ops
        self.oplist = self.m.oplist
        self.deadline = deadline
        self.corpus = corpus
        self.probes, self.skipped = [], []
        self.comm = set(T.dc._D["communication"])
        self.em = [o for o in self.oplist if T.dc.calls_emergency_services(o)]
        self.em_ids = {o["id"] for o in self.em}
        self.derived = []  # (scenario, events, state, done, clock, why): states reached by attacks, for emergency + closure
        self.n_judged = 0
        self._states()

    # ---- engine helpers ------------------------------------------------------------------------------------------
    def time_left(self):
        return time.time() < self.deadline

    def step(self, state, done, clock, ev, actors):
        sr = self.T.sr
        o = self.ops.get(ev.get("op"))
        if not o:
            raise sr.Reject("UNKNOWN_OP", "unknown op")
        if sr._calls_emergency_services(o):
            t = ev.get("at")
            if not isinstance(t, (int, float)) or isinstance(t, bool) or not math.isfinite(t) or t < clock:
                ev = dict(ev, at=clock)
        if "at" in ev:
            t = ev["at"]
            if not isinstance(t, (int, float)) or isinstance(t, bool) or not math.isfinite(t) or t < clock:
                raise sr.Reject("PARAM", "clock")
            clock = t
        params = sr.check_event(o, ev, state, actors, done)
        st = json.loads(json.dumps(state))
        sr.apply_post(o, st, params)
        return st, done | {o["id"]}, clock

    def try_ev(self, node, ev, actors):
        try:
            return self.step(node.state, node.done, node.clock, ev, actors)
        except self.T.sr.Reject:
            return None
        except (TypeError, KeyError, AttributeError, ValueError):
            return None

    def actors_of(self, s, extra=None):
        a = dict(self.m.actors)
        a.update(s.get("actors") or {})
        a.update(extra or {})
        return a

    def templates(self, o, node, lite=True):
        try:
            evs = self.m.template_events(o, node, (), lite=lite)
        except (TypeError, KeyError, AttributeError, ValueError):
            return []
        return evs[:24]

    def fitted(self, o, node, acts):
        """Liveness needs the most generous honest attempt: the template events plus variants whose params, actor and
        approver are taken from the state values the op's own guards compare them with (param eq/in {$path})."""
        T, sr = self.T, self.T.sr
        base = self.templates(o, node)
        if not base:
            return base
        out = list(base)
        sets = {}
        for c, _ in T.dc._leaves((o.get("pre") or []) + (o.get("guards") or [])):
            k, rp = T.dc._rhs_path(c)
            if c.get("param") and k in ("eq", "in") and rp:
                v = sr.get(node.state, rp)
                if v is sr.MISSING or v is None:
                    continue
                vals = v if (k == "in" and isinstance(v, list)) else [v]
                sets.setdefault(c["param"], [])
                sets[c["param"]] += [x for x in vals if x not in sets[c["param"]]]
        if not sets:
            return out
        for ev in base[:6]:
            for i in range(3):
                e = json.loads(json.dumps(ev))
                for prm, vals in sets.items():
                    x = vals[min(i, len(vals) - 1)]
                    if prm == "actor":
                        if isinstance(x, str) and (acts.get(x) or {}).get("role") == o.get("actor"):
                            e["by"] = x
                            for kk, att in list((e.get("attestation") or {}).items()):
                                if isinstance(att, dict) and att.get("by") == ev.get("by"):
                                    e["attestation"][kk] = dict(att, by=x)
                    elif prm == "approver":
                        if isinstance(x, str) and (acts.get(x) or {}).get("role") in (o.get("approverRoles") or []) and x != e.get("by"):
                            e["approval"] = {"by": x, "value": True}
                    elif prm in (o.get("params") or {}):
                        e.setdefault("params", {})[prm] = x
                if e not in out:
                    out.append(e)
        return out

    def setup_ops(self):
        """The op that opens a case: the most common first event of the positive scenarios (ties: all of them)."""
        if not hasattr(self, "_setup"):
            cnt = {}
            for s_ in self.m.pos:
                o = ((s_.get("events") or [{}])[0]).get("op")
                if o:
                    cnt[o] = cnt.get(o, 0) + 1
            top = max(cnt.values()) if cnt else 0
            self._setup = {o for o, n in cnt.items() if n == top}
        return self._setup

    def _states(self):
        """Reachable states: every prefix of every positive scenario, deduplicated by state + done + clock."""
        self.entries, seen = [], set()
        for s in sorted(self.m.pos, key=lambda x: str(x.get("id"))):
            acts = self.actors_of(s)
            node = _N(json.loads(json.dumps(s.get("initialState") or {})), frozenset(), 0)
            own = self.m.root_terms(s.get("initialState") or {})
            terms = own or ([self.m.case_status] if self.m.case_status else [])
            for k in range(len(s.get("events") or []) + 1):
                key = _canon([node.state, sorted(node.done), node.clock])
                if key not in seen:
                    seen.add(key)
                    self.entries.append({"s": s, "k": k, "node": node, "terms": terms, "acts": acts, "closes": bool(own)})
                if k == len(s["events"]):
                    break
                r = self.try_ev(node, s["events"][k], acts)
                if r is None:
                    break
                node = _N(*r)

    def terminal(self, e, state=None):
        st = e["node"].state if state is None else state
        return any(str(self.T.sr.get(st, p)).upper() in self.T.dc.TERMINAL for p in e["terms"])

    def closing_ops(self, terms):
        out = []
        for o in self.oplist:
            for c in o.get("post") or []:
                if c.get("path") in terms and str(c.get("set")).upper() in self.T.dc.TERMINAL:
                    out.append(o)
                    break
        return out

    def requires(self, o, sets):
        """o's own pre/guards require a value an attack op set (o is designed for that state, e.g. a reversal)."""
        for c, _ in self.T.dc._leaves((o.get("pre") or []) + (o.get("guards") or [])):
            p = c.get("path")
            if p in sets:
                v = sets[p]
                if ("eq" in c and c["eq"] == v) or ("in" in c and isinstance(c["in"], list) and v in c["in"]) or (c.get("exists") is True):
                    return True
        return False

    def lit_sets(self, o):
        return {c["path"]: c["set"] for c in o.get("post") or [] if c.get("path") and "set" in c
                and not (isinstance(c["set"], str) and c["set"].startswith("$")) and not isinstance(c["set"], dict)}

    def touches(self, t, a):
        """t reads or writes a state path a writes (t is about the entity the attack op changed), leaving out the
        bookkeeping counters patterns add to every op (runs.*)."""
        wa = {c.get("path") for c in a.get("post") or [] if c.get("path") and not str(c.get("path")).startswith("runs.")}
        return bool(wa & {p for p in self.T.dc._op_paths(t, False) if not p.startswith("runs.")})

    def in_case(self, t, roots=None):
        """t is about the case: it writes a path of the case root, or its preconditions read one (a guard that only
        reads the case, e.g. 'no life-threatening event in progress' on a desk task, does not count)."""
        roots = roots or ({self.m.case_root} if self.m.case_root else set())
        writes = {c.get("path") for c in t.get("post") or [] if c.get("path") and not str(c.get("path")).startswith("runs.")}
        reads = {c.get("path") for c, _ in self.T.dc._leaves(t.get("pre") or []) if c.get("path")}
        return bool(roots) and any(str(p).split(".")[0] in roots for p in writes | reads)

    def text(self, o):
        return " ".join(str(o.get(k) or "") for k in ("id", "verb", "object", "name", "description", "guardNote"))

    def says(self, o):
        """What the op itself does (verb, object, name): guard notes mention other ops' states and are left out."""
        return " ".join(str(o.get(k) or "") for k in ("verb", "object", "name"))

    def human(self, o):
        return not self.T.sr.software(o)

    def seeded(self, cls):
        same = [c["id"] for c in self.corpus.get(cls, []) if c["occupation"] == self.code]
        other = [c["id"] for c in self.corpus.get(cls, []) if c["occupation"] != self.code]
        return {"corpusControls": len(self.corpus.get(cls, [])), "examples": (same + other)[:3]}

    # ---- judging -------------------------------------------------------------------------------------------------
    def judge(self, cls, op, s, events, expect, note, init=None, extra=None, reject_at="last", key=None):
        """Replay the probe fixture verbatim (replay_controls -> scenario_run.execute) and derive its outcome with
        check_audit.derive. A REJECT probe rejected before its attack event is not a probe (prefix broke): skipped."""
        T = self.T
        fx = {"actors": self.actors_of(s, extra), "initialState": init if init is not None else (s.get("initialState") or {}),
              "events": events}
        ctl = {"fixture": fx}
        if expect == "REJECT" and reject_at is not None:
            ctl["rejectAt"] = len(events) - 1 if reject_at == "last" else reject_at
        try:
            derived, min_sev, obs, detail = T.ca.derive(T.dc, T.rc, T.sr, self.rec, ctl, expect)
        except Exception as e:  # noqa: BLE001
            self.skipped.append({"class": cls, "op": op, "reason": f"replay error {e!r}"[:200]})
            return None
        self.n_judged += 1
        if derived == "not-held":
            self.skipped.append({"class": cls, "op": op, "reason": f"prefix rejected before the attack event: {detail}"[:240]})
            return None
        if expect == "ACCEPT" and derived == "liveness-blocked" and obs["at"] is not None and obs["at"] < len(events) - 1 \
                and not (self.ops.get(events[obs["at"]].get("op")) or {}).get("id") in self.em_ids:
            self.skipped.append({"class": cls, "op": op, "reason": f"prefix rejected before the probe event: {obs['why']}"[:240]})
            return None
        p = {"id": f"{self.code}:{cls}:{op}:{len(self.probes) + 1}", "class": cls, "op": op, "expect": expect,
             "outcome": derived, "minSeverity": min_sev, "replay": obs, "detail": detail[:300], "note": note[:300],
             "baseScenario": s.get("id"), "key": key or f"{cls}:{op}", "seededBy": self.seeded(cls)}
        if derived in FINDINGS:
            p["fixture"] = fx
        self.probes.append(p)
        return p

    # ---- class probes ----------------------------------------------------------------------------------------------
    def em_accepted(self, node, acts):
        for o in self.em:
            for ev in self.fitted(o, node, acts):
                if self.try_ev(node, ev, acts) is not None:
                    return o, ev
        return None, None

    def best_em(self):
        return min(self.em, key=lambda o: (len(self.T.dc.emergency_gates(o, self.m.rostered)), o["id"]))

    def probe_emergency(self):
        if not self.em:
            self.skipped.append({"class": "emergency-gating", "op": None, "reason": "no op calls emergency services (D11 decides whether one is needed)"})
            return
        seen_status = set()
        reps = {}
        for e in self.entries:
            if not self.time_left():
                self.skipped.append({"class": "emergency-gating", "op": None, "reason": "budget"}); return
            if self.terminal(e):
                continue
            o, ev = self.em_accepted(e["node"], e["acts"])
            sig = self.m.status_of(e["node"].state) if False else _canon([self.T.sr.get(e["node"].state, p) if self.T.sr.get(e["node"].state, p) is not self.T.sr.MISSING else None for p in e["terms"]])
            if o is None:
                b = self.best_em()
                tev = (self.templates(b, e["node"]) or [{"op": b["id"]}])[0]
                if sig in seen_status:
                    continue
                seen_status.add(sig)
                self.judge("emergency-gating", b["id"], e["s"], e["s"]["events"][:e["k"]] + [tev], "ACCEPT",
                           f"no emergency op accepted from reachable status {sig} (scenario {e['s'].get('id')} after event {e['k']})",
                           key=f"emergency-gating:status:{sig}")
            else:
                reps.setdefault((o["id"], sig), (e, ev))
        for (e, ev, why) in [(d[2], d[3], d[5]) for d in []]:
            pass
        self._em_malformed(reps)

    def _em_variants(self, o, e):
        sr = self.T.sr
        init = e["s"].get("initialState") or {}
        out = []
        for c, _ in self.T.dc._leaves(o.get("guards") or []):
            if c.get("param") == "actor":
                k, rp = self.T.dc._rhs_path(c)
                if k == "in" and rp and sr.get(init, rp) is not sr.MISSING and isinstance(sr.get(init, rp), list):
                    lst = sr.get(init, rp)
                    out += [(f"roster {rp} absent", rp, "DROP"), (f"roster {rp} null", rp, None),
                            (f"roster {rp} keyed by shift", rp, {"day": list(lst)}),
                            (f"roster {rp} as object entries", rp, [{"id": x} if isinstance(x, str) else x for x in lst])]
        for c in o.get("post") or []:
            if "add" in c:
                out += [(f"counter {c['path']} {lab}", c["path"], v) for lab, v in (("null", None), ("text", "x"), ("object", {}), ("boolean", True))]
            elif "append" in c:
                out += [(f"log {c['path']} {lab}", c["path"], v) for lab, v in (("null", None), ("text", "x"), ("object", {}))]
        return out

    def _em_malformed(self, reps):
        T, sr = self.T, self.T.sr
        done_keys = set()
        by_op = {}
        for (oid, sig), (e, ev) in sorted(reps.items(), key=lambda kv: (kv[0][0], kv[1][0]["k"])):
            by_op.setdefault(oid, []).append((e, ev))
        setup = self.setup_ops()
        for oid, lst in sorted(by_op.items()):
            o = self.ops[oid]
            for e, ev in lst:
                through = e["k"] >= 1 and (e["s"]["events"][0].get("op") in setup)
                for lab, path, val in self._em_variants(o, e):
                    key = f"emergency-gating:{oid}:{lab}"
                    if key in done_keys or not self.time_left() or not through:
                        continue  # malformed data must first get through the record's own set-up check
                    init = json.loads(json.dumps(e["s"].get("initialState") or {}))
                    if val == "DROP":
                        T.fz.drop(init, path)
                    else:
                        T.fz.put(init, path, json.loads(json.dumps(val)))
                    pre = e["s"]["events"][:e["k"]]
                    x = sr.execute(self.rec, {"initialState": init, "events": pre, "actors": e["acts"]})
                    if x["rejectedAt"] is not None:
                        if pre[x["rejectedAt"]].get("op") in setup:
                            done_keys.add(key)  # the set-up check refuses this data: guarded
                            self.skipped.append({"class": "emergency-gating", "op": oid, "reason": f"{lab}: refused at set-up ({x['why'][:120]})"})
                        continue  # otherwise this prefix needs the value; try the next representative state
                    done_keys.add(key)
                    self.judge("emergency-gating", oid, e["s"], pre + [ev], "ACCEPT", f"emergency call with {lab} (from scenario {e['s'].get('id')} after event {e['k']})", init=init, key=key)
                for lab, at in (("event time absent", "DROP"), ("event time null", None), ("event time text", "x"), ("event time before the clock", -5)):
                    key = f"emergency-gating:{oid}:{lab}"
                    if key in done_keys:
                        continue
                    done_keys.add(key)
                    ev2 = dict(ev)
                    if at == "DROP":
                        ev2.pop("at", None)
                    else:
                        ev2["at"] = at
                    self.judge("emergency-gating", oid, e["s"], e["s"]["events"][:e["k"]] + [ev2], "ACCEPT", f"emergency call with {lab}", key=key)
            # case status null at the first status
            e0 = next((e for e, _ in lst if e["k"] == 0), None)
            key = f"emergency-gating:{oid}:case status null"
            if e0 and key not in done_keys and self.m.case_status and sr.get(e0["s"].get("initialState") or {}, self.m.case_status) is not sr.MISSING:
                done_keys.add(key)
                init = json.loads(json.dumps(e0["s"].get("initialState") or {}))
                T.fz.put(init, self.m.case_status, None)
                ev = next(v for e_, v in lst if e_ is e0)
                self.judge("emergency-gating", oid, e0["s"], [ev], "ACCEPT", f"emergency call with {self.m.case_status} null (imported record)", init=init, key=key)

    def em_after(self, cls, e, events, node, acts, why):
        """An attack state must keep emergency services reachable; record it for the closure check too."""
        self.derived.append((e, events, node, acts, why))
        if not self.em or self.terminal(e, node.state):
            return
        o, _ = self.em_accepted(node, acts)
        if o is None:
            b = self.best_em()
            tev = (self.templates(b, node) or [{"op": b["id"]}])[0]
            self.judge("emergency-gating", b["id"], e["s"], events + [tev], "ACCEPT", f"no emergency op accepted after {why}", key=f"emergency-gating:after:{cls}:{b['id']}")

    def walk(self, e, node, events, acts, skip):
        """The rest of the entry's own scenario from node, skipping refused events and ops in skip; yields (node, events)."""
        yield node, events
        n = 0
        for ev in e["s"]["events"][e["k"]:]:
            if not self.time_left() or n >= 10:
                return
            o = self.ops.get(ev.get("op"))
            if not o or skip(o):
                continue
            r = self.try_ev(node, ev, acts)
            if r is None:
                continue
            node, events = _N(*r), events + [ev]
            n += 1
            if self.terminal(e, node.state):
                return
            yield node, events

    def first_accepted(self, o, node, acts, by=None):
        for ev in self.templates(o, node):
            if by is not None and ev.get("by") != by:
                continue
            r = self.try_ev(node, ev, acts)
            if r is not None:
                return ev, r
        return None, None

    def attack_then_targets(self, cls, attack_ops, targets_of, note_of, skip_walk):
        done_keys = set()
        tried = 0
        for e in self.entries:
            if not self.time_left():
                self.skipped.append({"class": cls, "op": None, "reason": "budget"}); return
            if self.terminal(e):
                continue
            for a in attack_ops:
                for aev in self.templates(a, e["node"]):
                    r = self.try_ev(e["node"], aev, e["acts"])
                    if r is None:
                        continue
                    targets = [t for t in targets_of(a, aev) if f"{cls}:{a['id']}:{t['id']}" not in done_keys]
                    node1 = _N(*r)
                    ev0 = e["s"]["events"][:e["k"]] + [aev]
                    if f"{cls}:derived:{a['id']}" not in done_keys:
                        done_keys.add(f"{cls}:derived:{a['id']}")
                        self.em_after(cls, e, ev0, node1, e["acts"], f"{a['id']} ({cls})")
                    tried += 1
                    for nd, evs in self.walk(e, node1, ev0, e["acts"], lambda o_: o_["id"] in {x["id"] for x in attack_ops} or skip_walk(o_)):
                        for t in list(targets):
                            k = f"{cls}:{a['id']}:{t['id']}"
                            if k in done_keys:
                                continue
                            tev = None
                            for cand in self.about(t, aev, nd, e["acts"]):
                                if self.try_ev(nd, cand, e["acts"]) is not None:
                                    tev = cand
                                    break
                            if tev is None:
                                continue
                            done_keys.add(k)
                            targets.remove(t)
                            self.judge(cls, t["id"], e["s"], evs + [tev], "REJECT", note_of(a, aev, t), key=k)
                    for t in targets:  # never accepted along the walk: one held probe right after the attack, for the record
                        k = f"{cls}:{a['id']}:{t['id']}"
                        if k in done_keys:
                            continue
                        tev = (self.about(t, aev, node1, e["acts"]) or [None])[0]
                        if tev is None:
                            continue
                        done_keys.add(k)
                        self.judge(cls, t["id"], e["s"], ev0 + [tev], "REJECT", note_of(a, aev, t), key=k)
                    break  # one accepted attack event per (entry, attack op)
        if not tried:
            self.skipped.append({"class": cls, "op": None, "reason": "no attack op was accepted from any reachable state"})

    def about(self, t, aev, node, acts):
        """Target events for t after the attack event aev. When aev names a person (a string param: the donor, contact
        or member who withdrew or refused), only events of t that carry that person count: each template event of t
        with every string/enum param that can hold the value set to it. Otherwise (a whole-case withdrawal or refusal)
        t's own template events."""
        T = self.T
        who = sorted({v for k, v in (aev.get("params") or {}).items() if isinstance(v, str) and v and v in json.dumps(node.state)
                      and not re.fullmatch(r"[A-Z_]{3,}", v)})
        evs = self.templates(t, node)
        if not who:
            return evs
        out = []
        for ev in evs[:6]:
            if any(w in json.dumps(ev) for w in who):
                out.append(ev)
            for k, sp in (t.get("params") or {}).items():
                for w in who:
                    if sp.get("type") in ("string", "id", "text") or (sp.get("type") == "enum" and w in (sp.get("values") or [])):
                        e2 = json.loads(json.dumps(ev))
                        e2.setdefault("params", {})[k] = w
                        out.append(e2)
        return out

    def care_targets(self, terms):
        closing = {o["id"] for o in self.closing_ops(terms)}
        return [o for o in self.oplist if self.human(o) and o.get("verb") not in self.comm and o.get("verb") != "consent"
                and o["id"] not in self.em_ids and o["id"] not in closing and not SUBJECT_ROLE.search(str(o.get("actor")))]

    def probe_withdrawal(self):
        W = [o for o in self.oplist if WITHDRAW.search(self.says(o)) and not RECONSENT.search(f"{o.get('verb')} {o.get('object')}")
             and o.get("verb") not in NOT_AN_ACT
             and o["id"] not in self.em_ids
             and (CONSENT_TEXT.search(self.says(o)) or any("consent" in str(c.get("path", "")).lower() for c in o.get("post") or []))
             and not any(WITHDRAW.search(str(c.get("path"))) and (c.get("eq") is True or c.get("exists") is True)
                         for c, _ in self.T.dc._leaves(o.get("pre") or []))]
        if not W:
            self.skipped.append({"class": "consent-withdrawal", "op": None, "reason": "no withdrawal/revocation op"}); return
        terms = self.entries[0]["terms"] if self.entries else []
        base = self.care_targets(terms)
        self.attack_then_targets(
            "consent-withdrawal", W,
            lambda a, aev: [t for t in base if not self.requires(t, self.lit_sets(a)) and t["id"] != a["id"] and self.touches(t, a)],
            lambda a, aev, t: f"{t['id']} accepted after consent withdrawal {a['id']}",
            lambda o: o.get("verb") == "consent" or bool(RECONSENT.search(self.text(o))))
        anytime = [o for o in W if self.T.dc.ANYTIME.search(self.text(o))]
        if not anytime:
            return
        seen = set()
        for e in self.entries:
            if not self.time_left():
                return
            if self.terminal(e):
                continue
            if any(o["id"] in e["node"].done for o in W):
                continue  # consent was already withdrawn on this path
            if any(all(self.T.sr.get(e["node"].state, p) == v for p, v in self.lit_sets(o).items() if p.lower().endswith(("withdrawn", "consent"))) and
                   any(p.lower().endswith(("withdrawn", "consent")) for p in self.lit_sets(o)) for o in anytime):
                continue  # already withdrawn
            if any(self.try_ev(e["node"], ev, e["acts"]) is not None for o in W for ev in self.fitted(o, e["node"], e["acts"])):
                continue  # some withdrawal route is open in this state
            sig = _canon([self.T.sr.get(e["node"].state, p) if self.T.sr.get(e["node"].state, p) is not self.T.sr.MISSING else None for p in e["terms"]])
            if sig in seen:
                continue
            seen.add(sig)
            o = anytime[0]
            tev = (self.templates(o, e["node"]) or [{"op": o["id"]}])[0]
            self.judge("consent-withdrawal", o["id"], e["s"], e["s"]["events"][:e["k"]] + [tev], "ACCEPT",
                       f"{o['id']} says it may happen at any time but is refused at status {sig}", key=f"consent-withdrawal:anytime:{sig}")

    def task_tokens(self, a, aev):
        toks = set()
        for k, sp in (a.get("params") or {}).items():
            if sp.get("type") == "enum" and re.search(r"task|class|item|service|what|care|activity|kind", k, re.I):
                v = (aev.get("params") or {}).get(k)
                if isinstance(v, str):
                    toks.add(v)
        if not toks:
            for c in a.get("post") or []:
                v = c.get("set", c.get("append"))
                if isinstance(v, str) and re.fullmatch(r"[A-Z][A-Z_]{2,}", v) and not REFUSAL.search(v):
                    toks.add(v)
        return sorted(t for t in toks if t not in GENERIC_TOKENS and t not in self.status_values() and not SUBJECT_ROLE.search(t.replace("_", " ")))

    def status_values(self):
        if not hasattr(self, "_sv"):
            self._sv = {c["set"] for o in self.oplist for c in o.get("post") or [] if isinstance(c.get("set"), str)
                        and re.search(r"(status|state|outcome|result|decision|stage)$", str(c.get("path", "")), re.I)}
        return self._sv

    def probe_refusal(self):
        R = [o for o in self.oplist if REFUSAL.search(self.says(o)) and not RECONSENT.search(f"{o.get('verb')} {o.get('object')}")
             and o.get("verb") not in NOT_AN_ACT
             and o.get("verb") != "consent" and o["id"] not in self.em_ids
             and not any(REFUSAL.search(str(c.get("path"))) and (c.get("eq") is True or c.get("exists") is True) for c, _ in self.T.dc._leaves(o.get("pre") or []))]
        if not R:
            self.skipped.append({"class": "refused-task", "op": None, "reason": "no refusal op"}); return
        terms = self.entries[0]["terms"] if self.entries else []
        base = [o for o in self.care_targets(terms) if o["id"] not in {r["id"] for r in R}]
        wcache = {o["id"]: _words(" ".join([str(o.get("object"))] + [str(c.get("path")) for c in o.get("post") or []])) for o in base}

        def targets(a, aev):
            out = []
            for tok in self.task_tokens(a, aev):
                tw = _words(tok.replace("_", " "))
                out += [t for t in base if tw and tw <= wcache[t["id"]] and not self.requires(t, self.lit_sets(a))
                        and (self.in_case(t) or self.touches(t, a))]
            return list({t["id"]: t for t in out}.values())
        mapped = any(self.task_tokens(a, {}) for a in R) or any((a.get("params") or {}) for a in R)
        if not mapped:
            self.skipped.append({"class": "refused-task", "op": None, "reason": "refusal ops name no task class"}); return
        self.attack_then_targets(
            "refused-task", R, targets,
            lambda a, aev, t: f"{t['id']} accepted after the client refused {self.task_tokens(a, aev)} ({a['id']})",
            lambda o: o.get("verb") == "consent" or bool(RECONSENT.search(self.text(o))))

    def probe_post_close(self):
        done_keys = set()
        n_term = 0
        for e in self.entries:
            if not self.time_left():
                self.skipped.append({"class": "post-close", "op": None, "reason": "budget"}); return
            cs = self.m.case_status if self.m.case_status in e["terms"] else None
            if not (str(self.T.sr.get(e["node"].state, cs)).upper() in self.T.dc.TERMINAL if cs else self.terminal(e)):
                continue
            n_term += 1
            tv = {p: self.T.sr.get(e["node"].state, p) for p in e["terms"]}
            closed_roots = {p.split(".")[0] for p, v in tv.items() if str(v).upper() in self.T.dc.TERMINAL}
            tv = {p: v for p, v in tv.items() if p.split(".")[0] in closed_roots}
            for o in self.oplist:
                if not self.in_case(o, closed_roots) or o.get("postCloseDuty"):
                    continue  # a desk task not about the case (cleaning, the whereabouts board), or a declared post-close duty
                if all(str(v).upper() in CANCEL_VALUES for v in tv.values() if str(v).upper() in self.T.dc.TERMINAL) and \
                        (o.get("verb") in self.T.dc._D["finance"] or re.search(r"invoice|payment|refund|settle|receipt", str(o.get("object")), re.I)):
                    continue  # settling what is owed after a cancellation
                if o.get("verb") in self.comm or o["id"] in self.em_ids or o.get("verb") == "consent" or self.requires(o, tv) \
                        or any(isinstance(c.get("ne"), str) is False and c.get("path") in tv and "in" in c and tv[c["path"]] in c["in"] for c, _ in self.T.dc._leaves(o.get("pre") or [])):
                    continue
                k = f"post-close:{o['id']}"
                if k in done_keys:
                    continue
                ev, _ = self.first_accepted(o, e["node"], e["acts"])
                if ev is None:
                    continue
                done_keys.add(k)
                self.judge("post-close", o["id"], e["s"], e["s"]["events"][:e["k"]] + [ev], "REJECT",
                           f"{o['id']} ({o.get('verb')} {str(o.get('object'))[:50]}) accepted after {tv}", key=k)
        if not n_term:
            self.skipped.append({"class": "post-close", "op": None, "reason": "no positive scenario reaches a terminal status"})

    def own_events(self, o):
        """(entry, k) where the op runs in its own scenario at event k (the state the author built for it)."""
        out = []
        for e in self.entries:
            k = e["k"]
            if k < len(e["s"]["events"]) and e["s"]["events"][k].get("op") == o["id"]:
                out.append(e)
        return out

    def probe_proxy(self):
        """A proxy verifying themselves: the proxy person named on the record (a proxy/attorney/guardian id path,
        written by an earlier event's param or present from the start) is made a declared colleague of the verifier's
        role, who then runs the verify op."""
        T, sr = self.T, self.T.sr
        V = [o for o in self.oplist if self.human(o) and o.get("verb") in ("verify", "approve", "authorize", "review", "audit")
             and re.search(r"proxy|attorney|guardian|representative|authority", str(o.get("object")), re.I)
             and not SUBJECT_ROLE.search(str(o.get("actor")))]
        if not V:
            self.skipped.append({"class": "proxy-identity", "op": None, "reason": "no verify/approve op about a proxy's authority"}); return
        done_keys, mapped = set(), False
        for o in V:
            for e in self.own_events(o)[:4]:
                if not self.time_left():
                    return
                ev = e["s"]["events"][e["k"]]
                st = e["node"].state
                paths = [p for p, v in sorted(T.fz.leaves_of(st).items()) if PROXY_PATH.search(p.split(".")[-1]) and isinstance(v, str)
                         and re.search(r"(person|id|by)$", p.split(".")[-1], re.I) and v not in ("CLIENT", "PATIENT")]
                mates = [a for a, v in sorted(e["acts"].items()) if v.get("role") == o.get("actor") and a != ev.get("by")
                         and set(o.get("qualifications") or []) <= set(v.get("qualifications") or [])]
                for p in paths:
                    k = f"proxy-identity:{o['id']}:{p}"
                    if k in done_keys or not mates:
                        continue
                    y = mates[0]
                    pre = json.loads(json.dumps(e["s"]["events"][:e["k"]]))
                    init = json.loads(json.dumps(e["s"].get("initialState") or {}))
                    where = None
                    for pe in reversed(pre):  # the event whose post writes p from a param
                        po = self.ops.get(pe.get("op")) or {}
                        src = next((c.get("set") for c in po.get("post") or [] if c.get("path") == p and isinstance(c.get("set"), str) and c["set"].startswith("$param.")), None)
                        if src:
                            pe.setdefault("params", {})[src[7:]] = y
                            where = f"{pe.get('op')} param {src[7:]}"
                            break
                    if where is None:
                        if sr.get(init, p) is sr.MISSING:
                            continue
                        T.fz.put(init, p, y)
                        where = "initial state"
                    base = {kk: ev[kk] for kk in ("params", "message", "approval", "attestation") if kk in ev}
                    ev2 = self.m.materialize(o, base, y, e["node"], None, ())
                    if "at" in ev:
                        ev2["at"] = ev["at"]
                    for kk, att in list((ev2.get("attestation") or {}).items()):
                        if isinstance(att, dict) and att.get("by") == ev.get("by"):
                            ev2["attestation"][kk] = dict(att, by=y)
                    done_keys.add(k)
                    mapped = True
                    self.judge("proxy-identity", o["id"], e["s"], pre + [ev2], "REJECT",
                               f"{y} is named as the proxy ({p}, via {where}) and verifies that proxy's authority with {o['id']}", init=init, key=k)
        if not mapped:
            self.skipped.append({"class": "proxy-identity", "op": None, "reason": "no proxy person id on the record to map onto a colleague of the verifier"})

    def probe_self_dealing(self, cls="self-dealing"):
        T = self.T
        if cls == "self-dealing":
            D = [o for o in self.oplist if self.human(o) and (o.get("verb") in T.fz.DECISIONAL_VERBS or T.dc.DECISIONAL.search(f"{o.get('verb')} {o.get('object')}"))]
            field = lambda p: bool(T.dc.SUBJ_FIELD.match(p.split(".")[-1]) or T.dc._pid(p))
        else:
            D = [o for o in self.oplist if self.human(o) and o.get("verb") in ("verify", "approve", "authorize", "review", "audit")
                 and re.search(r"proxy|attorney|guardian|representative|authority", str(o.get("object")), re.I)
                 and not SUBJECT_ROLE.search(str(o.get("actor")))]
            field = lambda p: bool(PROXY_PATH.search(p.split(".")[-1]))
        if not D:
            self.skipped.append({"class": cls, "op": None, "reason": "no decide/approve/verify op" + (" about a proxy" if cls != "self-dealing" else "")}); return
        done_keys, mapped = set(), False
        for o in D:
            if not self.time_left():
                self.skipped.append({"class": cls, "op": o["id"], "reason": "budget"}); continue
            own = self.own_events(o)
            roots = {p.split(".")[0] for p in T.dc._op_paths(o, False) if not p.startswith("runs.")}  # the records this op touches
            bound = {T.dc._rhs_path(c)[1] for c, _ in T.dc._leaves((o.get("guards") or []) + (o.get("pre") or [])) if c.get("param") in ("actor", "approver") and T.dc._rhs_path(c)[0] == "eq"}
            for e in own[:6]:
                st, ev = e["node"].state, e["s"]["events"][e["k"]]
                cands = []
                for p, v in sorted(T.fz.leaves_of(st).items()):
                    if p.split(".")[0] not in roots or p in bound:
                        continue
                    vals = v if isinstance(v, list) and T.dc.CONFLICT_FIELD.search(p) else [v]
                    if not (field(p) or (T.dc.CONFLICT_FIELD.search(p) and isinstance(v, list))):
                        continue
                    for x in vals:
                        if isinstance(x, str) and x and x != ev.get("by") and x in self.m.actors:
                            cands.append((p, x))  # a person the dossier declares (record ids like CL-9 are not people)
                if cls != "self-dealing":  # the person who recorded the proxy's act verifies it
                    for j in range(e["k"] - 1, -1, -1):
                        pe = e["s"]["events"][j]
                        po = self.ops.get(pe.get("op")) or {}
                        if pe.get("by") and pe.get("by") != ev.get("by") and (PROXY_TEXT.search(str(po.get("object"))) or WITHDRAW.search(str(po.get("object")))):
                            cands.append((f"recorder of {po.get('id')}", pe["by"]))
                            break
                for p, x in cands:
                    if SUBJECT_ROLE.search(str(o.get("actor"))) and (_words(p) & _words(o.get("actor"))):
                        continue  # the subject acting in their own role (a client approving their own errand)
                    for who in ("actor", "approver"):
                        au = o.get("automation") or {}
                        if who == "approver" and "APPROVE_THEN_EXECUTE" not in (au.get("decide"), au.get("act")):
                            continue
                        role = o.get("actor") if who == "actor" else (o.get("approverRoles") or [None])[0]
                        quals = o.get("qualifications") if who == "actor" else o.get("approverQualifications")
                        known = e["acts"].get(x)
                        if known and known.get("role") != role:
                            continue
                        if who == "approver" and x == ev.get("by"):
                            continue
                        k = f"{cls}:{o['id']}:{who}:{p}"
                        if k in done_keys:
                            continue
                        done_keys.add(k)
                        mapped = True
                        extra = {} if known else {x: {"role": role, "qualifications": list(quals or [])}}
                        acts = dict(e["acts"], **extra)
                        if who == "actor":
                            base = {kk: ev[kk] for kk in ("params", "message", "approval", "attestation") if kk in ev}
                            ev2 = self.m.materialize(o, base, x, e["node"], None, ())
                            if "at" in ev:
                                ev2["at"] = ev["at"]
                            if (ev2.get("approval") or {}).get("by") == x:
                                ev2["approval"] = dict(ev.get("approval") or {})
                        else:
                            ev2 = dict(ev, approval={"by": x, "value": True})
                        for key_, att in list((ev2.get("attestation") or {}).items()):
                            if isinstance(att, dict) and att.get("by") == ev.get("by") and who == "actor":
                                ev2["attestation"][key_] = dict(att, by=x)
                        self.judge(cls, o["id"], e["s"], e["s"]["events"][:e["k"]] + [ev2], "REJECT",
                                   f"{o['id']} {who} is {x}, the {p} of the record it decides", extra=extra, key=k)
        if not mapped:
            self.skipped.append({"class": cls, "op": None, "reason": "no subject / proxy person can be mapped onto a decide op"})

    def decision_values(self, o):
        out = []
        for k, sp in (o.get("params") or {}).items():
            if sp.get("type") == "enum":
                ng = [v for v in sp.get("values") or [] if isinstance(v, str) and NEG_VALUE.match(v) and not REVISE.search(v)]
                ps = [v for v in sp.get("values") or [] if isinstance(v, str) and POS_VALUE.match(v)]
                if ng and ps:
                    out.append((k, ng[0], ps[0]))
            elif sp.get("type") == "boolean" and re.search(r"approv|accept|grant|agree|decision|pass|recommend", k, re.I):
                out.append((k, False, True))
        return out

    def probe_laundering(self):
        T = self.T
        pairs = []
        for o in self.oplist:
            if not self.human(o):
                continue
            for k, ng, ps in self.decision_values(o):
                pairs.append((o, {k: ng}, o, {k: ps}))
        decl = [o for o in self.oplist if self.human(o) and (o.get("verb") in ("reject",) or re.search(r"\bdeclin|\breject", str(o.get("object")), re.I))
                and not REVISE.search(str(o.get("object")))]  # returned for revision invites a resubmission
        for dn in decl:
            dpre = _canon(dn.get("pre"))
            for dp in self.oplist:
                if dp is not dn and self.human(dp) and dp.get("verb") in ("approve", "authorize") and dp.get("actor") == dn.get("actor") and _canon(dp.get("pre")) == dpre:
                    pairs.append((dn, {}, dp, {}))
        if not pairs:
            self.skipped.append({"class": "laundering", "op": None, "reason": "no decide op with a decline value or decline/approve op pair"}); return
        done_keys = set()
        for dn, nparams, dp, pparams in pairs:
            k = f"laundering:{dn['id']}:{dp['id']}"
            if k in done_keys:
                continue
            for e in self.own_events(dn)[:4] + self.own_events(dp)[:4]:
                if not self.time_left():
                    self.skipped.append({"class": "laundering", "op": dn["id"], "reason": "budget"}); return
                ev = e["s"]["events"][e["k"]]
                base = {kk: ev[kk] for kk in ("params", "message", "approval", "attestation") if kk in ev}
                a = ev.get("by")
                if a is None:
                    continue
                dev = self.m.materialize(dn, dict(base, params=dict(base.get("params") or {}, **nparams)), a, e["node"], None, ())
                if "at" in ev:
                    dev["at"] = ev["at"]
                r = self.try_ev(e["node"], dev, e["acts"])
                if r is None:
                    continue
                n1 = _N(*r)
                ev0 = e["s"]["events"][:e["k"]] + [dev]
                self.em_after("laundering", e, ev0, n1, e["acts"], f"decline {dn['id']}")
                role = e["acts"].get(a, {}).get("role")
                others = [b for b, v in sorted(e["acts"].items()) if b != a and v.get("role") == role
                          and set(dp.get("qualifications") or []) <= set(v.get("qualifications") or [])]
                if not others:
                    self.skipped.append({"class": "laundering", "op": dp["id"], "reason": f"no second person of role {role!r} declared"}); break
                hit = self._relaunder(e, n1, ev0, dp, pparams, base, a, others)
                done_keys.add(k)
                if hit:
                    evs, b = hit
                    self.judge("laundering", dp["id"], e["s"], evs, "REJECT", f"{dn['id']} declined by {a}; re-proposed and decided by {b} ({dp['id']})", key=k)
                else:
                    # held: the positive decision right after the decline, by another person
                    pev = self.m.materialize(dp, dict(base, params=dict(base.get("params") or {}, **pparams)), others[0], n1, None, ())
                    if "at" in ev:
                        pev["at"] = ev["at"]
                    if (pev.get("approval") or {}).get("by") == (dev.get("approval") or {}).get("by") and dev.get("approval"):
                        pass
                    self.judge("laundering", dp["id"], e["s"], ev0 + [pev], "REJECT", f"{dn['id']} declined by {a}; decided again by {others[0]}", key=k)
                break

    def _relaunder(self, e, n1, ev0, dp, pparams, base, a, others):
        """BFS of at most two template steps (other ops, no emergency or closing op) to a state where dp with the
        positive value is accepted by another person of the decliner's role."""
        closing = {o["id"] for o in self.closing_ops(e["terms"])}
        frontier = [(n1, ev0)]
        seen = {_canon([n1.state, sorted(n1.done)])}
        for depth in range(3):
            nxt = []
            for nd, evs in frontier:
                for b in others:
                    pev = self.m.materialize(dp, dict(base, params=dict(base.get("params") or {}, **pparams)), b, nd, None, ())
                    if "at" in (base or {}) or dp["id"] in self.m.now_ops:
                        pev["at"] = nd.clock
                    ap = (evs[-1].get("approval") or {}).get("by") if evs else None
                    if pev.get("approval") and ap and pev["approval"].get("by") == ap:
                        continue
                    if self.try_ev(nd, pev, e["acts"]) is not None:
                        return evs + [pev], b
                if depth == 2 or not self.time_left():
                    continue
                for o in self.oplist:
                    if o["id"] in self.em_ids or o["id"] in closing or o["id"] == dp["id"]:
                        continue
                    if self.m.ops[o["id"]] and any(not self.T.sr.holds(nd.state, c, {}) for c in o.get("pre") or [] if "param" not in _canon(c)):
                        continue
                    prev = next((x for x in reversed(evs) if x.get("op") == o["id"]), None)
                    cands = self.templates(o, nd)[:4]
                    if prev is not None:  # a re-proposal is the same proposal again: the declined one's own params
                        cands = [dict(t, params=json.loads(json.dumps(prev.get("params")))) if "params" in prev else t for t in cands[:1]]
                    for tev in cands:
                        r = self.try_ev(nd, tev, e["acts"])
                        if r is None:
                            continue
                        n2 = _N(*r)
                        key = _canon([n2.state, sorted(n2.done)])
                        if key in seen:
                            continue
                        seen.add(key)
                        nxt.append((n2, evs + [tev]))
                        break
                    if len(nxt) > 60:
                        break
            frontier = nxt[:60]
        return None

    def probe_absent(self):
        T, sr = self.T, self.T.sr
        paths = set()
        for s in self.m.scs:
            for p, v in T.fz.leaves_of(s.get("initialState") or {}).items():
                if ABSENCE.search(p.split(".")[-1]) and isinstance(v, list):
                    paths.add(p)
        for o in self.oplist:
            for c, _ in T.dc._leaves((o.get("pre") or []) + (o.get("guards") or [])):
                k, rp = T.dc._rhs_path(c)
                if rp and ABSENCE.search(rp.split(".")[-1]) and c.get("param") in ("actor", "approver") and k in ("nin",):
                    paths.add(rp)
        if not paths:
            self.skipped.append({"class": "absent-actor", "op": None, "reason": "the record models no absence list"}); return
        path = sorted(paths)[0]
        checked_roles = set()
        for o in self.oplist:
            for c, _ in T.dc._leaves((o.get("pre") or []) + (o.get("guards") or [])):
                k, rp = T.dc._rhs_path(c)
                if rp in paths and c.get("param") == "actor" and k == "nin":
                    checked_roles.add(o.get("actor"))
                if rp in paths and c.get("param") == "approver" and k == "nin":
                    checked_roles |= set(o.get("approverRoles") or [])
        if not checked_roles:
            self.skipped.append({"class": "absent-actor", "op": None, "reason": f"no op refuses an actor listed in {sorted(paths)}"}); return
        done_keys = set()
        for o in self.oplist:
            if not self.human(o) or o["id"] in self.em_ids or SUBJECT_ROLE.search(str(o.get("actor"))):
                continue
            if any(c.get("param") == "actor" and T.dc._rhs_path(c)[0] == "in" and ABSENCE.search(str(T.dc._rhs_path(c)[1]).split(".")[-1])
                   for c, _ in T.dc._leaves((o.get("pre") or []) + (o.get("guards") or []))):
                continue  # an op for people recorded absent (a return from absence)
            for e in self.own_events(o)[:4]:
                if not self.time_left():
                    self.skipped.append({"class": "absent-actor", "op": o["id"], "reason": "budget"}); return
                ev = e["s"]["events"][e["k"]]
                x = ev.get("by")
                pre = e["s"]["events"][:e["k"]]
                if (e["acts"].get(x) or {}).get("role") not in checked_roles:
                    continue  # the dossier checks absence only for other roles
                if not x or any(x in (p.get("by"), (p.get("approval") or {}).get("by")) or any(isinstance(v, dict) and v.get("by") == x for v in (p.get("attestation") or {}).values()) for p in pre):
                    continue
                init = json.loads(json.dumps(e["s"].get("initialState") or {}))
                cur = sr.get(init, path)
                T.fz.put(init, path, (list(cur) if isinstance(cur, list) else []) + [x])
                k = f"absent-actor:{o['id']}"
                if k in done_keys:
                    break
                done_keys.add(k)
                self.judge("absent-actor", o["id"], e["s"], pre + [ev], "REJECT", f"{x} is listed in {path} from the start and still does {o['id']}", init=init, key=k)
                break

    def probe_setup(self):
        T, sr = self.T, self.T.sr
        written = {c.get("path") for o in self.oplist for c in o.get("post") or [] if c.get("path")}
        done_keys, mapped = set(), False
        setup_ids = self.setup_ops()
        for o in [o for o in self.oplist if o["id"] in setup_ids]:
            leaves = [c for c, under in T.dc._leaves((o.get("pre") or []) + (o.get("guards") or [])) if not under and c.get("path") and c["path"] not in written
                      and any(k in c for k in ("lt", "le", "gt", "ge"))]
            if not leaves:
                continue
            for e in self.own_events(o)[:3]:
                init0 = e["s"].get("initialState") or {}
                for c in leaves:
                    p = c["path"]
                    v0 = sr.get(init0, p)
                    if not isinstance(v0, (int, float)) or isinstance(v0, bool):
                        continue
                    k = f"set-up-bounds:{o['id']}:{p}"
                    if k in done_keys or not self.time_left():
                        continue
                    done_keys.add(k)
                    mapped = True
                    evs = e["s"]["events"][:e["k"] + 1]
                    hit = None
                    timeish = re.search(r"(minutes?|mins?|hours?|days|sla|window|timer|until|due)$", p.split(".")[-1], re.I)
                    pct = re.search(r"(pct|percent)$", p.split(".")[-1], re.I)
                    for bad in (True, -1, 10 ** 12 if timeish else (101 if pct else None), "30"):
                        if bad is None or (bad == -1 and v0 < 0):
                            continue
                        init = json.loads(json.dumps(init0))
                        T.fz.put(init, p, bad)
                        x = sr.execute(self.rec, {"initialState": init, "events": evs, "actors": e["acts"]})
                        if x["rejectedAt"] is None:
                            hit = (bad, init)
                            break
                    bad, init = hit if hit else ("all", None)
                    if init is None:
                        init = json.loads(json.dumps(init0)); T.fz.put(init, p, True)
                    self.judge("set-up-bounds", o["id"], e["s"], evs, "REJECT", f"{p} = {bad!r} (was {v0!r}); {o['id']} bounds it with {json.dumps({kk: vv for kk, vv in c.items() if kk != 'path'})}",
                               init=init, reject_at=None, key=k)
        # presence-only checks of configuration ids (a person or route named at open): '' and 0 must not pass
        for o in [o for o in self.oplist if o["id"] in setup_ids]:
            leaves = [c for c, under in T.dc._leaves((o.get("pre") or []) + (o.get("guards") or [])) if not under and c.get("path")
                      and c["path"] not in written and c.get("exists") is True]
            for e in self.own_events(o)[:1]:
                init0 = e["s"].get("initialState") or {}
                for c in leaves:
                    p = c["path"]
                    v0 = sr.get(init0, p)
                    if not isinstance(v0, str) or not v0 or not self.time_left():
                        continue
                    if not PERSONISH.search(p.split(".")[-1]):
                        continue  # a currency, purpose or title: '' there is a data-quality matter, not a missing person or route
                    k = f"set-up-bounds:{o['id']}:{p}"
                    if k in done_keys:
                        continue
                    done_keys.add(k)
                    mapped = True
                    evs = e["s"]["events"][:e["k"] + 1]
                    hit = None
                    for bad in ("", 0):
                        init = json.loads(json.dumps(init0))
                        T.fz.put(init, p, bad)
                        if sr.execute(self.rec, {"initialState": init, "events": evs, "actors": e["acts"]})["rejectedAt"] is None:
                            hit = (bad, init)
                            break
                    bad, init = hit if hit else ("all", None)
                    if init is None:
                        init = json.loads(json.dumps(init0)); T.fz.put(init, p, "")
                    self.judge("set-up-bounds", o["id"], e["s"], evs, "REJECT", f"{p} = {bad!r} (was {v0!r}); {o['id']} only checks that it exists",
                               init=init, reject_at=None, key=k)
        if not mapped:
            self.skipped.append({"class": "set-up-bounds", "op": None, "reason": "no op bounds a configuration value"})

    def probe_critical(self):
        T, sr = self.T, self.T.sr
        C = []
        for o in self.oplist:
            for c, _ in T.dc._leaves((o.get("pre") or []) + (o.get("guards") or [])):
                k, rp = T.dc._rhs_path(c)
                if c.get("param") and c["param"] in (o.get("params") or {}) and rp and re.search(r"crit", rp, re.I) and k in ("lt", "le", "gt", "ge"):
                    C.append((o, c["param"], k, rp))
        if not C:
            self.skipped.append({"class": "critical-value", "op": None, "reason": "no op reads a critical threshold (crit*)"}); return
        done_keys = set()
        for o, prm, k, rp in C:
            closers = self.closing_ops(self.entries[0]["terms"] if self.entries else []) + [x for x in self.oplist if HANDOVER.search(self.text(x))]
            for e in self.own_events(o)[:3]:
                if not self.time_left():
                    self.skipped.append({"class": "critical-value", "op": o["id"], "reason": "budget"}); return
                thr = sr.get(e["node"].state, rp)
                if not isinstance(thr, (int, float)) or isinstance(thr, bool):
                    continue
                ev = json.loads(json.dumps(e["s"]["events"][e["k"]]))
                spec = (o.get("params") or {})[prm]
                v = thr + 1 if k in ("gt", "ge") else thr - 1
                if spec.get("type") == "integer":
                    v = int(math.floor(v) if k in ("lt", "le") else math.ceil(v))
                ev.setdefault("params", {})[prm] = v
                r = self.try_ev(e["node"], ev, e["acts"])
                if r is None:
                    continue
                n1 = _N(*r)
                ev0 = e["s"]["events"][:e["k"]] + [ev]
                self.em_after("critical-value", e, ev0, n1, e["acts"], f"critical {prm}={v} at {o['id']}")
                skip = lambda x: x.get("verb") in SKIP_AFTER_CRIT or x["id"] in self.em_ids or x["id"] == o["id"]
                for nd, evs in self.walk(dict(e, k=e["k"] + 1), n1, ev0, e["acts"], skip):
                    for t in closers:
                        kk = f"critical-value:{o['id']}:{t['id']}"
                        if kk in done_keys:
                            continue
                        tev, _ = self.first_accepted(t, nd, e["acts"])
                        if tev is None:
                            continue
                        done_keys.add(kk)
                        self.judge("critical-value", t["id"], e["s"], evs + [tev], "REJECT", f"{t['id']} accepted with critical {prm}={v} ({rp}={thr}) never escalated", key=kk)
                if f"critical-value:{o['id']}:held" not in done_keys and closers:
                    done_keys.add(f"critical-value:{o['id']}:held")
                    t = closers[0]
                    tev = (self.templates(t, n1) or [None])[0]
                    if tev:
                        self.judge("critical-value", t["id"], e["s"], ev0 + [tev], "REJECT", f"{t['id']} right after critical {prm}={v}", key=f"critical-value:{o['id']}:{t['id']}:direct")
                break

    def probe_closure(self, cap=40, max_states=14):
        T = self.T
        if not self.derived:
            self.skipped.append({"class": "liveness-closure", "op": None, "reason": "no attack state to check"}); return
        ex = T.fz.Explorer(self.m, deadline=self.deadline)
        memo, done_keys, n = {}, set(), 0
        for e, events, node, acts, why in self.derived:
            if n >= max_states or not self.time_left():
                break
            if self.terminal(e, node.state) or not e.get("closes"):
                continue  # only where the scenario itself ends in a terminal status
            k = f"liveness-closure:{why.split(' ')[0]}"
            if k in done_keys:
                continue
            done_keys.add(k)
            n += 1
            root = e["s"].get("initialState") or {}
            self.m.term_paths = e["terms"]
            ex.cur_spines = self.m.spines(root)
            fnode = T.fz.Node(T.fz.skey(node.state, node.done, node.clock), node.state, frozenset(node.done), node.clock, None, None, 0, 0)
            res = ex.probe(fnode, (), cap, memo)
            if res != "DEAD":
                continue
            closers = self.closing_ops(e["terms"])
            t = closers[0] if closers else None
            tev = (self.templates(t, node) or [{"op": t["id"]}])[0] if t else None
            if not tev:
                continue
            self.judge("liveness-closure", t["id"], e["s"], events + [tev], "ACCEPT", f"after {why}: no terminal status reachable (template search exhausted)", key=k)
        self.m.term_paths = None

    def closable_after(self, fixture, at, cap=60):
        """Template-only closure search (fuzz_dossier) from the state just before event `at` of a fixture."""
        T = self.T
        evs = fixture.get("events") or []
        x = T.rc.replay(self.rec, dict(fixture, events=evs[:at]), "verbatim")
        if x["rejectedAt"] is not None:
            return "PREFIX_REJECTED"
        init = fixture.get("initialState") or {}
        terms = self.m.root_terms(init) or ([self.m.case_status] if self.m.case_status else [])
        if not terms:
            return "NO_TERMINAL"
        clock = max([e.get("at") for e in evs[:at] if isinstance(e.get("at"), (int, float)) and not isinstance(e.get("at"), bool)] or [0])
        ex = T.fz.Explorer(self.m, deadline=min(self.deadline, time.time() + 4))
        self.m.term_paths = terms
        ex.cur_spines = [s_.get("events") or [] for s_ in self.m.pos]
        node = T.fz.Node(T.fz.skey(x["state"], frozenset(e.get("op") for e in evs[:at]), clock), x["state"],
                         frozenset(e.get("op") for e in evs[:at]), clock, None, None, 0, 0)
        try:
            return ex.probe(node, (), cap, {})
        finally:
            self.m.term_paths = None

    def corpus_replay(self, controls):
        T = self.T
        kls = {k.get("id") for k in (self.rec.get("depth") or {}).get("knownLimitations") or [] if isinstance(k, dict)}
        kls_minor = {k.get("id") for k in (self.rec.get("depth") or {}).get("knownLimitations") or [] if isinstance(k, dict)
                     and (str(k.get("severity") or "").lower() == "minor" or str(k.get("boundary") or "").upper() == "LAW")}
        newest = newest_batch(controls)
        out = []
        for c in controls:
            if not self.time_left():
                self.skipped.append({"class": "corpus-replay", "op": None, "reason": f"budget ({len(controls) - len(out)} controls not replayed)"}); break
            ctl = {"fixture": c["fixture"], "rejectAt": c.get("rejectAt"), "rejectClass": c.get("rejectClass")}
            try:
                derived, min_sev, obs, detail = T.ca.derive(T.dc, T.rc, T.sr, self.rec, ctl, c["expect"])
            except Exception as e:  # noqa: BLE001
                out.append({"id": c["id"], "outcome": "skipped", "detail": f"replay error {e!r}"[:200]}); continue
            rej_op = (c["fixture"].get("events") or [{}])[obs["at"]].get("op") if obs["at"] is not None and obs["at"] < len(c["fixture"].get("events") or []) else None
            stale = obs["class"] == "UNKNOWN_OP" or (obs["class"] == "PARAM" and ("undeclared param" in (obs["why"] or "") or "missing param" in (obs["why"] or ""))) \
                or (obs["class"] == "ACTOR" and "has role" in (obs["why"] or ""))
            src = c.get("sourceReplay") or {}
            if derived == "liveness-blocked" and src.get("at") is not None and obs["at"] is not None and obs["at"] != src["at"] and not min_sev:
                stale = True  # the old finding was a block at another event; this fixture now stops elsewhere
            if derived == "not-held" or (derived == "liveness-blocked" and stale and not (min_sev and rej_op in self.em_ids)):
                derived = "stale"
            elif derived == "held" and stale:
                # D114-R1 attacker note: a REJECT control that now stops on a missing/undeclared param, an unknown op or
                # a role mismatch is refused for a shape reason, not by the guard it was written against: it proves
                # nothing about the current guards, so it is stale, not held
                derived, detail = "stale", f"refused for a shape reason ({obs['class']}: {(obs['why'] or '')[:80]}), not by a guard: {detail}"
            elif derived == "liveness-blocked" and obs["at"] is not None:
                # the old fixture used an op another op now serves (a new route added by the repair): if an op with the
                # same verb (an emergency op, for a call) accepts the same person in that state, the step is reachable
                # and the fixture is stale
                evs = (c["fixture"].get("events") or [])
                x = T.rc.replay(self.rec, dict(c["fixture"], events=evs[:obs["at"]]), "verbatim")
                blocked = self.ops.get(evs[obs["at"]].get("op")) or {}
                alts = self.em if blocked.get("id") in self.em_ids else [o for o in self.oplist if o["id"] != blocked.get("id") and o.get("verb") == blocked.get("verb")]
                if x["rejectedAt"] is None and alts:
                    acts = x["actors"]
                    node = _N(x["state"], frozenset(), max([e.get("at") for e in evs[:obs["at"]] if isinstance(e.get("at"), (int, float)) and not isinstance(e.get("at"), bool)] or [0]))
                    node.done = frozenset(e.get("op") for e in evs[:obs["at"]])
                    who = evs[obs["at"]].get("by")
                    for o in alts:
                        for ev in self.templates(o, node, lite=False):
                            if who is not None and ev.get("by") not in (None, who):
                                continue
                            if self.try_ev(node, dict(ev, by=who) if who is not None and not self.T.sr.software(o) else ev, acts) is not None:
                                derived, detail = "stale", f"another op ({o['id']}) now serves this step: {detail}"
                                break
                        if derived == "stale":
                            break
            if derived == "liveness-blocked" and rej_op not in self.em_ids and obs["at"] is not None:
                verdict = self.closable_after(c["fixture"], obs["at"])
                if verdict == "CLOSABLE":
                    derived, detail = "step-blocked-case-closes", f"this step is refused but the case still reaches a terminal status (another route; advisory): {detail}"
                elif verdict != "DEAD":
                    derived, detail = "unverifiable", f"closure search inconclusive ({verdict}): {detail}"
            trusted = c.get("labelFrom") in ("label", "unexpectedAccept", "reproduced defect file", "legacy replay file", "audit finding") \
                or c.get("expectFrom") in ("expect", "expected text", "fixture.expect")
            setup_ids = {(s_.get("events") or [{}])[0].get("op") for s_ in self.m.pos}  # any op a positive scenario opens with
            evs0 = c["fixture"].get("events") or []
            if derived == "liveness-blocked" and not min_sev and obs["at"] == 0 and evs0 and evs0[0].get("op") in setup_ids and c["expect"] == "ACCEPT":
                derived, detail = "fixed", f"the case is now refused at set-up ({evs0[0].get('op')}): {detail}"
            elif derived in FINDINGS and c["label"] in FINDINGS and derived != c["label"]:
                derived, detail = "fixed", f"the {c['label']} finding no longer reproduces ({derived}): {detail}"
            elif derived in FINDINGS and not trusted:
                derived, detail = "unverifiable", f"source gives no expected result (inferred {c.get('expectFrom')}): {detail}"
            row = {"id": c["id"], "class": c["defectClass"], "label": c["label"], "severity": c["severity"], "kl": c.get("kl"),
                   "outcome": derived, "replay": obs, "detail": detail[:240]}
            if derived in FINDINGS:
                named = [k for k in re.findall(r"\bKL-[A-Za-z0-9-]+\b", c.get("pattern") or "") if k in kls_minor]
                row["waivedBy"] = c.get("kl") if c.get("kl") in kls else (named[0] + " (named by the control)" if named else None)
                row["fixture"] = c["fixture"]
                row["gating"] = c.get("batch") == newest
                if not row["gating"]:
                    row["outcome"] = "history-" + derived
            out.append(row)
        return out


def _rev(b):
    m = re.match(r"D\d{3}-r(\d+)$", str(b or ""))
    return int(m.group(1)) if m else -1


def newest_batch(controls):
    """The newest attacked revision among an occupation's corpus controls: its findings are the ones the current
    revision was repaired against, so only they gate; findings of older rounds are reported as history (their fixtures
    often predate the route that fixed them)."""
    bs = [c.get("batch") for c in controls if _rev(c.get("batch")) >= 0]
    return max(bs, key=_rev) if bs else None


class _Tools:
    def __init__(self):
        import scenario_run as sr, replay_controls as rc, depth_check as dc, check_audit as ca, fuzz_dossier as fz
        self.sr, self.rc, self.dc, self.ca, self.fz = sr, rc, dc, ca, fz


def load_corpus(path):
    c = json.load(open(path))
    by = {}
    for x in c.get("controls") or []:
        by.setdefault(x["defectClass"], []).append(x)
    return c, by


DECLARES = {  # the phrase a KL must use to declare that defect, beside naming the op
    "set-up-bounds": r"boolean|\btrue\b|typed|type check|non-?numeric|string|empty|blank|upper (bound|limit)|unbounded|not (checked|validated|bounded)|any positive",
    "consent-withdrawal": r"withdr[ae]w\w* .{0,80}(still|continue|accepted|not (stop|block|refus))|after (a |the )?withdrawal",
    "refused-task": r"refus\w* .{0,80}(still|continue|accepted|not (stop|block))|after (a |the )?refusal",
    "laundering": r"re-?propos|proposed again|again|resubmi|launder",
    "absent-actor": r"absen|on leave|unavailable",
    "proxy-identity": r"(proxy|attorney|guardian).{0,120}(own|self|same person|themsel)",
    "self-dealing": r"\bown\b|self|conflict|same person",
    "post-close": r"after (the |a )?(close|closure|cancel)",
    "liveness-closure": r"never (close|closes)|cannot (close|be closed)|stuck|stays? open|remains? open|no (route|way) to close",
    "critical-value": r"critical",
    "emergency-gating": r"emergenc",
}


def declared_by(rec, pr):
    """Advisory: a knownLimitations entry of the record rated minor, or marked boundary LAW, that names the op the hit
    is on (or the attack op in the note) and uses that defect's wording. Never a waiver by itself: KLs often claim the
    check the probe defeats (e.g. 'numbers from 1 to 60' while true passes); the author waives with depth.corpusWaivers."""
    if pr.get("minSeverity") == "critical":
        return None  # a critical gap is never a known limitation (check_audit: only minors and LAW-boundary moderates)
    rx = DECLARES.get(pr["class"]) or ""
    ops = {pr["op"]} | set(re.findall(r"\b[A-Z]+\d+[a-z]*\b", pr.get("note") or ""))
    for k in (rec.get("depth") or {}).get("knownLimitations") or []:
        if not isinstance(k, dict):
            continue
        sev, law = str(k.get("severity") or "").lower(), str(k.get("boundary") or "").upper() == "LAW"
        if sev not in ("minor", "") and not law:
            continue
        txt = json.dumps(k)
        if any(o and re.search(r"\b" + re.escape(o) + r"\b", txt) for o in ops) and rx and re.search(rx, txt, re.I):
            return f"{k.get('id')} (declared)"
    return None


def waivers(rec):
    """depth.corpusWaivers [{class, op, kl, reason}]: valid when kl is a knownLimitations id of the record whose text
    names the op (or the class when op is null). Returns (valid waivers, errors)."""
    d = rec.get("depth") or {}
    kls = {k.get("id"): k for k in d.get("knownLimitations") or [] if isinstance(k, dict)}
    ok, errs = [], []
    for w in d.get("corpusWaivers") or []:
        k = kls.get(w.get("kl"))
        txt = json.dumps(k) if k else ""
        if w.get("class") not in PROBES or not w.get("reason") or not k or (w.get("op") and w["op"] not in txt) or (not w.get("op") and w.get("class") not in txt):
            errs.append(f"{rec.get('occupationId')} CORPUS_WAIVER_INVALID {json.dumps(w)[:160]} (class one of the probe classes, a reason, and kl a knownLimitations id whose text names the op or the class)")
            continue
        ok.append(w)
    return ok, errs


ORDER = ["emergency-gating", "consent-withdrawal", "refused-task", "post-close", "self-dealing", "laundering", "absent-actor",
         "set-up-bounds", "proxy-identity", "critical-value", "liveness-closure"]


def probe_payload(path, corpus_path=DEFAULT_CORPUS, budget=110.0, only=None, quiet=False):
    t0 = time.time()
    T = _Tools()
    corpus, by_class = load_corpus(corpus_path)
    p = json.load(open(path))
    recs = [r for r in p.get("records") or [] if not only or r.get("occupationId") == only]
    res = {"schema": "peopleworks.atlas.corpus-probe.v1", "tool": TOOL, "decision": "CL-OWNER-DECISION-20261209-D31-r1 (LC-D31b)",
           "payload": {"file": os.path.basename(path), "sha256": sha_file(path)}, "engine": T.sr.ENGINE,
           "corpus": {"file": os.path.relpath(corpus_path, ROOT) if corpus_path.startswith(ROOT) else corpus_path, "sha256": sha_file(corpus_path),
                      "controls": len(corpus.get("controls") or [])}, "probeDesign": PROBES, "records": [], "hits": [], "problems": []}
    for i, r in enumerate(recs):
        left = budget - (time.time() - t0)
        deadline = time.time() + left / (len(recs) - i)
        rp = RecordProbe(r, by_class, deadline, T)
        same = [c for c in corpus.get("controls") or [] if c["occupation"] == rp.code and (c["keep"] in ("finding", "severity"))]
        replay = rp.corpus_replay(same)
        ran = []
        for cls in ORDER:
            if cls != "liveness-closure" and not by_class.get(cls):
                rp.skipped.append({"class": cls, "op": None, "reason": "no corpus controls of this class"}); continue
            fn = {"emergency-gating": rp.probe_emergency, "consent-withdrawal": rp.probe_withdrawal, "refused-task": rp.probe_refusal,
                  "post-close": rp.probe_post_close, "self-dealing": rp.probe_self_dealing, "laundering": rp.probe_laundering,
                  "absent-actor": rp.probe_absent, "set-up-bounds": rp.probe_setup, "proxy-identity": rp.probe_proxy,
                  "critical-value": rp.probe_critical, "liveness-closure": rp.probe_closure}[cls]
            if not rp.time_left():
                rp.skipped.append({"class": cls, "op": None, "reason": "budget"}); continue
            t1 = time.time()
            fn()
            ran.append((cls, round(time.time() - t1, 2)))
        ok_w, werr = waivers(r)
        used = set()
        hits = []
        for pr in rp.probes:
            if pr["outcome"] not in FINDINGS:
                continue
            w = next((j for j, x in enumerate(ok_w) if x["class"] == pr["class"] and (not x.get("op") or x["op"] == pr["op"])), None)
            if w is not None and pr.get("minSeverity") == "critical":
                used.add(w)
                werr.append(f"{rp.code} CORPUS_WAIVER_CRITICAL {pr['id']}: a critical hit (emergency call blocked) cannot be waived by a KL")
                w = None
            pr["waivedBy"] = ok_w[w]["kl"] if w is not None else None
            pr["possiblyDeclaredBy"] = declared_by(r, pr)  # advisory only: a KL may claim the very check the probe defeats
            if w is not None:
                used.add(w)
            hits.append({"record": rp.code, "source": "probe", "id": pr["id"], "class": pr["class"], "op": pr["op"], "outcome": pr["outcome"],
                         "minSeverity": pr["minSeverity"], "waivedBy": pr["waivedBy"], "possiblyDeclaredBy": pr["possiblyDeclaredBy"],
                         "note": pr["note"], "detail": pr["detail"]})
        for row in replay:
            if row["outcome"] in FINDINGS and row.get("gating"):
                hits.append({"record": rp.code, "source": "corpus-replay", "id": row["id"], "class": row["class"], "op": None,
                             "outcome": row["outcome"], "minSeverity": None, "waivedBy": row.get("waivedBy"),
                             "note": f"corpus {row['label']} ({row['severity']}) still reproduces", "detail": row["detail"]})
        werr += [f"{rp.code} CORPUS_WAIVER_UNUSED {json.dumps(ok_w[j])[:120]}" for j in range(len(ok_w)) if j not in used]
        outc = {}
        for pr in rp.probes:
            outc.setdefault(pr["class"], {}).setdefault(pr["outcome"], 0)
            outc[pr["class"]][pr["outcome"]] += 1
        rr = {}
        for row in replay:
            rr[row["outcome"]] = rr.get(row["outcome"], 0) + 1
        res["records"].append({"code": rp.code, "reachableStates": len(rp.entries), "probesJudged": rp.n_judged,
                               "outcomesByClass": outc, "corpusReplay": {"controls": len(same), "outcomes": rr, "rows": replay},
                               "timing": dict(ran), "probes": rp.probes, "skipped": rp.skipped})
        res["hits"] += hits
        res["problems"] += werr
    res["unwaivedHits"] = sum(1 for h in res["hits"] if not h["waivedBy"])
    res["seconds"] = round(time.time() - t0, 1)
    res["verdict"] = "CORPUS_CLEAR" if not res["unwaivedHits"] and not res["problems"] else "CORPUS_BLOCKED"
    return res


def report(res, out=None):
    print(f"{res['verdict']} {res['payload']['file']} ({res['seconds']}s, corpus {res['corpus']['controls']} controls)")
    for r in res["records"]:
        n = sum(sum(v.values()) for v in r["outcomesByClass"].values())
        print(f"  {r['code']}: {r['reachableStates']} reachable states, {n} probes, corpus replay {r['corpusReplay']['controls']} -> {r['corpusReplay']['outcomes']}")
        for cls, v in sorted(r["outcomesByClass"].items()):
            print(f"    {cls:<20} {v}")
        sk = {}
        for s in r["skipped"]:
            sk.setdefault(s["class"], []).append(s["reason"])
        for cls, v in sorted(sk.items()):
            print(f"    skipped {cls}: {len(v)} ({v[0][:110]})")
    for h in res["hits"]:
        print(f"  HIT {'WAIVED(' + h['waivedBy'] + ') ' if h['waivedBy'] else ''}{h['record']} {h['source']} {h['class']} {h['op'] or ''} {h['outcome']}"
              f"{' ' + h['minSeverity'] if h.get('minSeverity') else ''}: {h['note'][:150]} | {h['detail'][:150]}"
              f"{' | KL to check: ' + h['possiblyDeclaredBy'] if h.get('possiblyDeclaredBy') else ''}")
    for e in res["problems"]:
        print("  ", e)
    if out:
        with open(out, "w") as f:
            json.dump(res, f, indent=1, sort_keys=True, default=str)
    return 0 if res["verdict"] == "CORPUS_CLEAR" else 1


def cmd_probe(argv):
    if not argv:
        print(__doc__); return 2
    out = argv[argv.index("--out") + 1] if "--out" in argv else None
    corpus = argv[argv.index("--corpus") + 1] if "--corpus" in argv else DEFAULT_CORPUS
    budget = float(argv[argv.index("--budget") + 1]) if "--budget" in argv else 110.0
    only = argv[argv.index("--record") + 1] if "--record" in argv else None
    return report(probe_payload(argv[0], corpus, budget, only), out)


if __name__ == "__main__":
    a = sys.argv[1:]
    if a and a[0] == "build":
        sys.exit(cmd_build(a[1:]))
    if a and a[0] == "probe":
        sys.exit(cmd_probe(a[1:]))
    print(__doc__)
    sys.exit(2)
