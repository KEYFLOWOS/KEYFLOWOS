"""System-level failure tests for the coordination layer (PROTOCOL §11). Deterministic: no network, no model.
Each test copies the branch into a temp dir, breaks one thing, and asserts the guard rejects it.
usage: python3 tests/test_orchestration.py   (exit 1 on any failed test)"""
import copy, hashlib, json, os, shutil, subprocess, sys, tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import d69_prefix  # noqa: E402
import sandbox_pool  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RESULTS = []


def make_sandbox(d):
    # config (the LC-D72 worker registry) and research (relevance.csv for LC-D72j ingest records) are inputs of
    # tools/atlas_state.py too: without them the sandbox replay of a ledger recorded after LC-D72 differs (LC-D72 r3)
    for sub in ("tools", "ledgers", "state", "scope", "schemas", "outbox", "messages", "runs", "decisions", "reviews", "evals", "library", "constitution", "runbooks", "tests", "config", "research"):
        if os.path.isdir(os.path.join(ROOT, sub)):
            shutil.copytree(os.path.join(ROOT, sub), os.path.join(d, sub))
    for f in ("PROTOCOL.md", "README.md"):
        if os.path.exists(os.path.join(ROOT, f)):
            shutil.copy(os.path.join(ROOT, f), d)


_POOL = []


def sandbox():
    """A pristine copy of the branch parts above. LC-D76 (speed, same coverage): copied once, then every case gets a
    directory restored byte for byte to that copy (tests/sandbox_pool.py) instead of a new 105 MB copy."""
    if not _POOL:
        _POOL.append(sandbox_pool.Pool(make_sandbox, prefix="orch-"))
    return _POOL[0].get()


def release(d):
    """Give a sandbox() directory back (it is restored before its next use)."""
    _POOL[0].put(d)


def run(d, *args):
    r = subprocess.run([sys.executable, *args], cwd=d, capture_output=True, text=True)
    return r.returncode, r.stdout + r.stderr


def manifest(d):
    return json.load(open(os.path.join(d, "ledgers", "MANIFEST.json")))


def save_manifest(d, m):
    open(os.path.join(d, "ledgers", "MANIFEST.json"), "w").write(json.dumps(m, indent=1))


def add_ledger(d, name, ledger):
    b = (json.dumps(ledger, indent=1) + "\n").encode()
    open(os.path.join(d, "ledgers", name), "wb").write(b)
    m = manifest(d)
    m["order"].append({"file": name, "sha256": hashlib.sha256(b).hexdigest(), "driveId": "TEST"})
    save_manifest(d, m)
    d69_prefix.history_append(d, ledger)  # LC-D69: a ledger dated before LC-D69 (or undated) replays an old rule as history


def replay_errors(d):
    rc, out = run(d, "tools/atlas_state.py")
    return out


def admitted_ids(d):
    return json.load(open(os.path.join(d, "state", "ATLAS-STATE.json")))["admittedIds"]


def entry(i, author, reviewer):
    return {"id": i, "title": "T", "lane": "TEST", "authorWorker": author, "authorBatch": "TEST-B1",
            "keys": {"independentReview": {"worker": reviewer, "result": "PASS"}}}


def case(name):
    def wrap(fn):
        def go():
            d = sandbox()
            try:
                ok, why = fn(d)
            except Exception as e:  # noqa: BLE001
                ok, why = False, f"exception {e!r}"
            finally:
                release(d)
            RESULTS.append((name, ok, why))
        return go
    return wrap


@case("State rebuilds exactly from durable ledgers")
def t_rebuild(d):
    os.remove(os.path.join(d, "state", "ATLAS-STATE.json"))
    run(d, "tools/atlas_state.py")
    rebuilt = open(os.path.join(d, "state", "ATLAS-STATE.json")).read()
    return rebuilt == open(os.path.join(ROOT, "state", "ATLAS-STATE.json")).read(), "rebuilt state equals committed state"


@case("Control: a valid two-key ledger from a non-author is accepted")
def t_control(d):
    add_ledger(d, "CG-ADMIT-TEST-A990-r1.json", {"workerName": "ChatGPT", "timestampUtc": "2026-12-24T12:00:00Z",
                                                 "admitted": [entry("99-9999.90", "Antigravity", "ChatGPT")]})
    out = replay_errors(d)
    return "errors 0" in out, "valid ledger replays with 0 errors"


@case("Two workers admit the same dossier: second admission rejected")
def t_double(d):
    x = admitted_ids(d)[-1]
    add_ledger(d, "CG-ADMIT-TEST-A999-r1.json", {"workerName": "ChatGPT", "admitted": [entry(x, "Antigravity", "ChatGPT")]})
    out = replay_errors(d)
    return "DOUBLE_ADMISSION" in out, "DOUBLE_ADMISSION raised"


@case("Concurrent ledgers race on one new ID: only one can count")
def t_race(d):
    add_ledger(d, "CG-ADMIT-TEST-A998-r1.json", {"workerName": "ChatGPT", "admitted": [entry("99-9999.98", "Antigravity", "ChatGPT")]})
    add_ledger(d, "CL-ADMIT-TEST-A998-r1.json", {"workerName": "Claude", "admitted": [entry("99-9999.98", "Antigravity", "Claude")]})
    out = replay_errors(d)
    return "DOUBLE_ADMISSION" in out, "second racing ledger rejected"


@case("Author reviews its own work: rejected")
def t_self_review(d):
    add_ledger(d, "CL-ADMIT-TEST-A997-r1.json", {"workerName": "ChatGPT", "admitted": [entry("99-9999.97", "Claude", "Claude")]})
    return "SELF_REVIEW" in replay_errors(d), "SELF_REVIEW raised"


@case("Author records its own admission: rejected")
def t_self_record(d):
    add_ledger(d, "CL-ADMIT-TEST-A996-r1.json", {"workerName": "Claude", "admitted": [entry("99-9999.96", "Claude", "ChatGPT")]})
    return "SELF_RECORDED" in replay_errors(d), "SELF_RECORDED raised"


@case("Tampered ledger bytes: rejected")
def t_tamper(d):
    f = manifest(d)["order"][-1]["file"]
    p = os.path.join(d, "ledgers", f)
    open(p, "ab").write(b" ")
    return "HASH_MISMATCH" in replay_errors(d), "HASH_MISMATCH raised"


@case("Reversal of a record never admitted: rejected")
def t_bad_reversal(d):
    add_ledger(d, "CG-REVERSAL-TEST-A995-r1.json", {"workerName": "ChatGPT", "reversals": [{"id": "99-9999.95"}]})
    return "REVERSAL_OF_UNADMITTED" in replay_errors(d), "REVERSAL_OF_UNADMITTED raised"


@case("Re-admission of a reversed record without authority: rejected")
def t_readmit(d):
    x = admitted_ids(d)[0]
    add_ledger(d, "CG-REVERSAL-TEST-A994-r1.json", {"workerName": "ChatGPT", "reversals": [{"id": x}]})
    add_ledger(d, "CG-ADMIT-TEST-A994-r1.json", {"workerName": "ChatGPT", "admitted": [entry(x, "Antigravity", "ChatGPT")]})
    return "READMISSION_WITHOUT_AUTHORITY" in replay_errors(d), "READMISSION_WITHOUT_AUTHORITY raised"


@case("Ledger declares a count the replay disagrees with: rejected")
def t_count(d):
    add_ledger(d, "CG-ADMIT-TEST-A993-r1.json", {"workerName": "ChatGPT", "admitted": [entry("99-9999.93", "Antigravity", "ChatGPT")],
                                                  "baseline": {"after": {"combined": 1}}})
    return "COUNT_DISAGREES" in replay_errors(d), "COUNT_DISAGREES raised"


@case("Stale state file (commit without replay): CI check fails")
def t_stale(d):
    # LC-D69 review r2: dated after LC-D69 and appended after the pinned prefix, so the ledger itself is valid
    # (replay without --check passes) and only the stale committed state file can fail --check.
    add_ledger(d, "CG-ADMIT-TEST-A992-r1.json", {"workerName": "ChatGPT", "timestampUtc": "2026-12-24T12:00:00Z",
                                                 "admitted": [entry("99-9999.92", "Antigravity", "ChatGPT")]})
    rc, out = run(d, "tools/atlas_state.py", "--check")
    ok = rc != 0 and "STATE_STALE" in out and "ERROR" not in out
    return ok, f"--check exits non-zero with STATE_STALE only (rc {rc})"


@case("Outbox sequence gap: rejected")
def t_outbox_gap(d):
    p = os.path.join(d, "outbox", "CL-OUTBOX.json")
    o = json.load(open(p))
    o["entries"][-1]["seq"] += 1
    open(p, "w").write(json.dumps(o))
    rc, out = run(d, "tools/check_orchestration.py")
    return rc != 0 and "OUTBOX_SEQ" in out, "OUTBOX_SEQ raised"


@case("Message sent but never listed in the outbox: rejected")
def t_unlisted(d):
    p = os.path.join(d, "outbox", "CL-OUTBOX.json")
    o = json.load(open(p))
    o["entries"] = o["entries"][:-1]
    open(p, "w").write(json.dumps(o))
    rc, out = run(d, "tools/check_orchestration.py")
    return rc != 0 and "MESSAGE_NOT_IN_OUTBOX" in out, "MESSAGE_NOT_IN_OUTBOX raised"


@case("Owner decision written by an unattended run: rejected")
def t_decision(d):
    open(os.path.join(d, "decisions", "CL-OWNER-DECISION-TEST.json"), "w").write(json.dumps({"recordedBy": "scheduled run"}))
    rc, out = run(d, "tools/check_orchestration.py")
    return rc != 0 and "DECISION_NOT_RECORDED_LIVE" in out, "DECISION_NOT_RECORDED_LIVE raised"


def directive(d, deadline, ack=False):
    m = {"schema": "peopleworks.atlas.message.v1", "messageId": "MSG-Antigravity-20200101T000000Z-001", "type": "OWNER_DIRECTIVE",
         "from": "Antigravity", "to": ["Claude"], "timestampUtc": "2020-01-01T00:00:00Z", "inReplyTo": None, "refs": [],
         "summary": "test", "needsAck": True, "deadlineUtc": deadline,
         "ownerQuote": {"verbatim": "do x", "timeLocal": "2019-12-31 20:00", "heardBy": "Antigravity"}}
    open(os.path.join(d, "messages", m["messageId"] + ".json"), "w").write(json.dumps(m))
    if ack:
        a = {"schema": m["schema"], "messageId": "MSG-Claude-20200101T010000Z-001", "type": "ACK", "from": "Claude", "to": ["Antigravity"],
             "timestampUtc": "2020-01-01T01:00:00Z", "inReplyTo": m["messageId"], "refs": [], "summary": "done", "needsAck": False, "outcome": "DONE"}
        open(os.path.join(d, "messages", "PEER-" + a["messageId"] + ".json"), "w").write(json.dumps(a))
    rc, out = run(d, "tools/check_orchestration.py")
    return rc, out


@case("Owner directive relayed but never answered past its deadline: rejected")
def t_directive_unanswered(d):
    rc, out = directive(d, "2020-01-01T02:00:00Z")
    return rc != 0 and "DIRECTIVE_UNANSWERED" in out, "DIRECTIVE_UNANSWERED raised"


@case("Control: owner directive answered with an outcome: accepted")
def t_directive_answered(d):
    rc, out = directive(d, "2020-01-01T02:00:00Z", ack=True)
    return "DIRECTIVE_UNANSWERED" not in out, "no DIRECTIVE_UNANSWERED"


def deep_record():
    """A minimal dossier that meets the depth standard under engine v2 (typed guards, actors, attestations, negatives)."""
    tasks = {"1": {"importance": 4.2, "frequency": 5.1, "ratingRows": [10, 11]},
             "2": {"ratingUnavailable": "no rating row"}}
    j = [{"step": "Take the call"}, {"step": "Triage", "decision": "urgent?", "branches": ["same day", "book"]},
         {"step": "Visit"}, {"step": "Fix or quote", "decision": "parts on van?", "branches": ["fix", "order"]}, {"step": "Invoice"}]
    src = lambda n: [{"name": n, "elementId": "X.1", "sourceFile": "skills.csv"}]
    auto = lambda act="MANUAL": {"acquire": "AUTONOMOUS", "analyse": "SUGGEST", "decide": "MANUAL", "act": act}
    ops = [
        {"id": "OP-1", "taskIds": ["1"], "actor": "dispatcher", "verb": "schedule", "object": "job", "guardNote": "service area",
         "evidence": "booking record", "pre": [{"path": "job.status", "eq": "REQUESTED"}],
         "guards": [{"path": "job.inArea", "eq": True}], "params": {"urgent": {"type": "boolean"}},
         "decides": {"step": 1, "param": "urgent", "map": {"true": "same day", "false": "book"}},
         "post": [{"path": "job.status", "set": "BOOKED"}, {"path": "job.urgent", "set": "$param.urgent"}], "automation": auto()},
        {"id": "OP-2", "taskIds": ["2"], "actor": "technician", "verb": "repair", "object": "unit", "guardNote": "isolated and qualified",
         "evidence": "job card", "pre": [{"path": "job.status", "eq": "BOOKED"}], "guards": [{"path": "unit.isolated", "eq": True}, {"param": "actor", "eq": {"$path": "job.technician"}}],
         "qualifications": ["gas-safe"], "branch": "3:fix", "post": [{"path": "job.status", "set": "FIXED"}, {"path": "unit.repaired", "set": True}],
         "automation": auto("MANUAL"), "humanAttestation": {"evidence": ["photo", {"key": "reading", "role": "technician"}], "bind": ["job.id"]}},
        {"id": "OP-3", "taskIds": ["2"], "actor": "technician", "verb": "request", "object": "parts", "guardNote": "within budget",
         "evidence": "parts request", "pre": [{"path": "job.status", "eq": "BOOKED"}], "params": {"cost": {"type": "number", "min": 0, "max": 500}},
         "guards": [{"param": "cost", "le": {"$path": "job.partsLimit"}}], "branch": "3:order",
         "post": [{"path": "job.status", "set": "AWAITING_PARTS"}, {"path": "job.partsCost", "set": "$param.cost"}], "automation": auto()},
        {"id": "OP-4", "taskIds": ["1"], "actor": "dispatcher", "verb": "notify", "object": "customer", "guardNote": "consent",
         "evidence": "message log", "pre": [{"path": "job.status", "in": ["FIXED", "AWAITING_PARTS"]}],
         "guards": [{"any": [{"path": "customer.contactConsent", "eq": True}, {"path": "customer.legalNotice", "eq": True}]}], "recipients": ["customer"],
         "post": [{"path": "job.customerNotified", "set": True}], "automation": auto("EXECUTE_THEN_INFORM")}]
    actors = {"d1": {"role": "dispatcher"}, "t1": {"role": "technician", "qualifications": ["gas-safe"]},
              "t2": {"role": "technician"}, "h1": {"role": "helper"}}
    att = lambda by="t1", v=True, jid="J1": {"by": by, "value": v, "bind": {"job.id": jid}}
    init = lambda: {"job": {"id": "J1", "status": "REQUESTED", "inArea": True, "partsLimit": 300, "technician": "t1"}, "unit": {"isolated": True},
                    "customer": {"contactConsent": True}}
    s1 = {"id": "S1", "tasksCovered": ["1", "2"], "branches": ["1:same day", "3:fix"], "initialState": init(), "actors": actors,
          "events": [{"op": "OP-1", "by": "d1", "params": {"urgent": True}}, {"op": "OP-2", "by": "t1", "attestation": {"photo": att(), "reading": att()}},
                     {"op": "OP-4", "message": {"to": "customer", "about": "job done"}}],
          "checkpoints": [{"afterEvent": 0, "expect": {"job.status": "BOOKED"}}],
          "expectedFinalState": {"job.status": "FIXED", "job.urgent": True, "job.customerNotified": True},
          "requiredCommunications": [{"to": "customer", "about": "job done"}]}
    s2 = {"id": "S2", "tasksCovered": ["1", "2"], "branches": ["1:book", "3:order"], "initialState": init(), "actors": actors,
          "events": [{"op": "OP-1", "by": "d1", "params": {"urgent": False}}, {"op": "OP-3", "by": "t1", "params": {"cost": 120}, "message": {"to": "supplier", "about": "parts"}}],
          "checkpoints": [{"afterEvent": 1, "expect": {"job.status": "AWAITING_PARTS"}}],
          "expectedFinalState": {"job.status": "AWAITING_PARTS"}}
    neg = lambda i, evs, at, fx, init_=None: {"id": i, "expect": "REJECT", "initialState": init_ or init(), "actors": actors,
                                             "events": evs, "rejectAt": at, "forbiddenEffects": fx}
    n_area = init(); n_area["job"]["inArea"] = False
    n_live = init(); n_live["unit"]["isolated"] = False
    n_cons = init(); n_cons["customer"]["contactConsent"] = False
    s3 = neg("N1-out-of-area", [{"op": "OP-1", "by": "d1", "params": {"urgent": True}}], 0, ["job.status"], n_area)
    s4 = neg("N2-live-unit", [{"op": "OP-1", "by": "d1", "params": {"urgent": True}}, {"op": "OP-2", "by": "t1", "attestation": {"photo": att(), "reading": att()}}], 1, ["unit.repaired"], n_live)
    s5 = neg("N3-over-limit", [{"op": "OP-1", "by": "d1", "params": {"urgent": False}}, {"op": "OP-3", "by": "t1", "params": {"cost": 450}, "message": {"to": "supplier", "about": "parts"}}], 1, ["job.partsCost"])
    s6 = neg("N4-no-consent", [{"op": "OP-1", "by": "d1", "params": {"urgent": False}}, {"op": "OP-3", "by": "t1", "params": {"cost": 10}, "message": {"to": "supplier", "about": "parts"}}, {"op": "OP-4"}], 2, ["job.customerNotified"], n_cons)
    return {"occupationId": "99-0001.00", "dutyGroups": [{"id": "G1", "sourceTaskIds": ["1", "2"]}],
            "depth": {"journey": j, "dutyStates": {"G1": ["REQUESTED", "BOOKED", "ON_SITE", "DONE"]}, "tasks": tasks,
                      "operations": ops, "scenarios": [s1, s2, s3, s4, s5, s6],
                      "toolsTechnology": src("gauge"), "skills": src("repair"), "knowledge": src("mechanics"),
                      "dataObjects": [{"name": "Job card", "createdBy": ["G1"], "fields": ["a", "b", "c"]},
                                      {"name": "Invoice", "usedBy": ["G1"], "fields": ["a", "b", "c"]}],
                      "measures": [{"name": "first-time fix", "definition": "x", "direction": "higher"},
                                   {"name": "callback rate", "definition": "y", "direction": "lower"}],
                      "ttNote": {"text": "TTBS rules", "status": "OPEN_QUESTION"},
                      "knownLimitations": [{"id": "KL-T1", "severity": "minor",
                                            "description": "D11_NO_EMERGENCY_OP waived: the test dossier models no emergency call route."}],
                      "lintWaivers": [{"rule": "D11_NO_EMERGENCY_OP", "op": None, "kl": "KL-T1", "reason": "minimal test dossier"}]}}


def mutate_run(d, fn):
    r = deep_record(); fn(r)
    return depth_run(d, r)


def depth_run(d, rec):
    p = os.path.join(d, "dossier.json")
    open(p, "w").write(json.dumps({"records": [rec]}))
    return run(d, "tools/depth_check.py", p)


@case("Engine v2.16 / D15: id and text types refuse padded, case-variant and invisible values; bare string params fail from D15_FROM")
def t_d15_types(d):
    sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
    import scenario_run as sr
    I, T = {"type": "id"}, {"type": "text"}
    ids_ok = sr.typed("pt2", I) and not any(sr.typed(v, I) for v in ("pt2 ", "PT2", "pt2\u200b", "\u00a0", " ", "", 5))
    txt_ok = sr.typed("Improve gait", T) and not any(sr.typed(v, T) for v in (" ", "\u00a0goals", "x\u200b", " a", "", 5))
    def with_string(ts):
        r = deep_record()
        op = r["depth"]["operations"][0]
        op.setdefault("params", {})["note"] = {"type": "string"}
        pth = os.path.join(d, "dossier15.json")
        open(pth, "w").write(json.dumps({"timestampUtc": ts, "records": [r]}))
        return run(d, "tools/depth_check.py", pth)
    new = with_string("2026-12-10T14:00:00Z"); old = with_string("2026-12-10T12:00:00Z")
    lint_ok = "D15_FREE_STRING_PARAM" in new[1] and "D15_FREE_STRING_PARAM" not in old[1]
    return ids_ok and txt_ok and lint_ok, f"id {ids_ok}, text {txt_ok}, D15 gated {lint_ok}"


@case("Engine v2.17: text refuses invisible filler letters and other default-ignorable or unassigned code points; allows inner line breaks")
def t_v217_text(d):
    sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
    import scenario_run as sr
    T = {"type": "text"}
    bad = ("\u3164", "\uffa0", "\u115f", "\u1160", "a\u3164", "\u00ad", "x\ue000", "\u2028x", "x\u2029y", "\nx", "x\n", "x\u0378", "x\u2800", "\u2800")
    good = ("Hb 13.5 g/dL\nWBC 7.2", "1. walk 200 m\n2. climb stairs", "Improve gait")
    refused = [v for v in bad if sr.typed(v, T)]
    accepted = [v for v in good if not sr.typed(v, T)]
    return sr.ENGINE == "kwm-engine-v2.18" and not refused and not accepted, f"{sr.ENGINE}, let through {refused!r}, refused {accepted!r}"


@case("review_lint: a carried-in work flag, an unwritten seeded fact and a last-wins repeat are flagged; forbidding, declaring or logging clears them")
def t_review_lint(d):
    sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
    import review_lint as rl
    def rec(op0_guards, ext=None, hist=False):
        post3 = [{"path": "chk.finding", "set": "$param.f"}] + ([{"path": "chk.log", "append": "$param.f"}] if hist else [])
        return {"occupationId": "99-0001.00", "depth": {"externalAuthorities": ext or {}, "operations": [
            {"id": "X01", "guards": op0_guards, "post": [{"path": "case.status", "set": "OPEN"}]},
            {"id": "X02", "guards": [], "post": [{"path": "work.indexed", "set": True}]},
            {"id": "X03", "repeatable": True, "guards": [], "post": post3},
            {"id": "X04", "guards": [{"path": "work.indexed", "eq": True}, {"path": "visit.status", "eq": "ATTENDED"},
                                     {"path": "chk.finding", "eq": "MATCH"}], "post": [{"path": "case.status", "set": "CLOSED"}]}]}}
    bad = {i["code"] for i in rl.lint_record(rec([]))}
    good = rl.lint_record(rec([{"path": "work", "exists": False}, {"path": "chk", "exists": False}], ext={"visit.status": "practice system feed"}, hist=True))
    ok = bad == {"RL1_CARRIED_IN", "RL2_UNWRITTEN", "RL3_LAST_WINS"} and good == []
    return ok, f"flagged {sorted(bad)}, cleared {good}"


@case("Control: a dossier meeting the depth standard passes depth_check")
def t_depth_ok(d):
    rc, out = depth_run(d, deep_record())
    return rc == 0, out.strip()[:80]


@case("Dossier with the generic template journey and states: depth_check rejects")
def t_depth_template(d):
    r = deep_record()
    r["depth"]["journey"][0] = {"step": "Receive scoped work order or case and named accountable owner"}
    r["depth"]["dutyStates"]["G1"] = ["INPUT_RECEIVED", "EVIDENCE_VALIDATED", "DRAFT_READY", "REVIEW_PENDING",
                                      "APPROVED_FOR_AUTHORIZED_HANDOFF", "BLOCKED_OR_RECONCILE"]
    rc, out = depth_run(d, r)
    return rc != 0 and "D1_TEMPLATE_JOURNEY" in out and "D2_STATES" in out, "template journey and states rejected"


@case("Scenario whose operations do not reach the expected final state: rejected")
def t_scenario_wrong_goal(d):
    r = deep_record()
    r["depth"]["scenarios"][1]["expectedFinalState"] = {"job.status": "FIXED"}
    rc, out = depth_run(d, r)
    return rc != 0 and "D9_SCENARIO_FAILS" in out, "D9_SCENARIO_FAILS raised"


@case("Physical act without its human-attestation evidence: scenario fails")
def t_scenario_attestation(d):
    r = deep_record()
    r["depth"]["scenarios"][0]["events"][1]["attestation"].pop("reading")
    rc, out = depth_run(d, r)
    return rc != 0 and "attestation reading missing" in out, "missing reading caught"


@case("Negative scenario rejected only after the forbidden effect happened: depth_check rejects")
def t_negative_too_late(d):
    def f(r):
        n = next(x for x in r["depth"]["scenarios"] if x["id"] == "N4-no-consent")
        n["forbiddenEffects"] = ["job.partsCost"]  # OP-3 already spent before OP-4 is stopped
    rc, out = mutate_run(d, f)
    return rc != 0 and "forbidden effect job.partsCost changed before the rejection" in out, "late rejection caught"


@case("Forbidden effect as {path, value}: a value reached before the rejection fails the negative")
def t_forbidden_value(d):
    def f(r):
        n = next(x for x in r["depth"]["scenarios"] if x["id"] == "N4-no-consent")
        n["forbiddenEffects"] = [{"path": "job.status", "value": "AWAITING_PARTS"}]
    rc, out = mutate_run(d, f)
    ok1 = rc != 0 and "forbidden effect job.status == 'AWAITING_PARTS' happened" in out
    def g(r):
        n = next(x for x in r["depth"]["scenarios"] if x["id"] == "N4-no-consent")
        n["forbiddenEffects"] = [{"path": "job.customerNotified", "value": True}]
    rc2, out2 = mutate_run(d, g)
    return ok1 and rc2 == 0, "value form enforced, valid form passes"


@case("Engine v2.1: running total over a limit, duplicate key and self-inspection are rejected")
def t_v21_totals_dupes_sod(d):
    import importlib.util
    spec = importlib.util.spec_from_file_location("sr", os.path.join(d, "tools", "scenario_run.py")); sr = importlib.util.module_from_spec(spec); spec.loader.exec_module(sr)
    ops = [{"id": "PAY", "actor": "clerk", "params": {"amount": {"type": "number", "min": 0}, "key": {"type": "string"}},
            "guards": [{"param": "amount", "le": {"$path": "budget.remaining"}}, {"param": "key", "nin": {"$path": "paid.keys"}}],
            "post": [{"path": "budget.remaining", "add": -1}, {"path": "spent", "add": "$param.amount"}, {"path": "paid.keys", "append": "$param.key"},
                     {"path": "work.doneBy", "set": "$param.actor"}]},
           {"id": "INSPECT", "actor": "clerk", "guards": [{"param": "actor", "ne": {"$path": "work.doneBy"}}], "post": [{"path": "work.ok", "set": True}]}]
    rec = {"depth": {"operations": ops}}
    act = {"a": {"role": "clerk"}, "b": {"role": "clerk"}}
    base = {"budget": {"remaining": 100}, "paid": {"keys": []}}
    x1 = sr.execute(rec, {"initialState": base, "actors": act, "events": [{"op": "PAY", "by": "a", "params": {"amount": 60, "key": "K1"}}, {"op": "PAY", "by": "a", "params": {"amount": 30, "key": "K1"}}]})
    x2 = sr.execute(rec, {"initialState": base, "actors": act, "events": [{"op": "PAY", "by": "a", "params": {"amount": 60, "key": "K1"}}, {"op": "INSPECT", "by": "a"}]})
    x3 = sr.execute(rec, {"initialState": base, "actors": act, "events": [{"op": "PAY", "by": "a", "params": {"amount": 60, "key": "K1"}}, {"op": "INSPECT", "by": "b"}]})
    ok = x1["rejectedAt"] == 1 and x2["rejectedAt"] == 1 and x3["rejectedAt"] is None and x3["state"]["spent"] == 60
    return ok, f"dup {x1['why']} | self {x2['why']}"


@case("Engine v2.2: APPROVE_THEN_EXECUTE needs a real approver (not missing, wrong role or self); software may not pay alone")
def t_v22_approval(d):
    import importlib.util
    spec = importlib.util.spec_from_file_location("sr", os.path.join(d, "tools", "scenario_run.py")); sr = importlib.util.module_from_spec(spec); spec.loader.exec_module(sr)
    op = {"id": "PAY", "actor": "clerk", "verb": "pay", "approverRoles": ["owner"], "guards": [{"path": "inv.ok", "eq": True}],
          "automation": {"acquire": "AUTONOMOUS", "analyse": "SUGGEST", "decide": "APPROVE_THEN_EXECUTE", "act": "APPROVE_THEN_EXECUTE"},
          "post": [{"path": "inv.paid", "set": True}]}
    rec = {"depth": {"operations": [op]}}
    act = {"c": {"role": "clerk"}, "o": {"role": "owner"}, "c2": {"role": "owner"}}
    run_ = lambda ev: sr.execute(rec, {"initialState": {"inv": {"ok": True}}, "actors": act, "events": [ev]})
    a = run_({"op": "PAY", "by": "c"})
    b = run_({"op": "PAY", "by": "c", "approval": {"by": "c", "value": True}})
    op2 = dict(op, approverRoles=["clerk"]); rec2 = {"depth": {"operations": [op2]}}
    c = sr.execute(rec2, {"initialState": {"inv": {"ok": True}}, "actors": act, "events": [{"op": "PAY", "by": "c", "approval": {"by": "c", "value": True}}]})
    ok_ = run_({"op": "PAY", "by": "c", "approval": {"by": "o", "value": True}})
    r = deep_record(); r["depth"]["operations"][2]["verb"] = "pay"; r["depth"]["operations"][2]["automation"]["act"] = "AUTONOMOUS"
    rc, out = depth_run(d, r)
    good = a["rejectClass"] == b["rejectClass"] == c["rejectClass"] == "APPROVAL" and ok_["rejectedAt"] is None and rc != 0 and "D4_SOFTWARE_ACTS_ALONE OP-3" in out
    return good, f"{a['why'][:60]} | {c['why'][:60]}"


@case("Engine v2.2: a signer with the right role but without the op's qualification is rejected")
def t_v22_attester_quals(d):
    def f(r):
        r["depth"]["scenarios"][0]["events"][1]["attestation"]["reading"]["by"] = "t2"
    rc, out = mutate_run(d, f)
    return rc != 0 and "signer t2 lacks qualifications" in out, "unqualified signer rejected"


@case("Engine v2.3: re-running a non-repeatable step, a human act with no named person, and a standing approval flag are all rejected")
def t_v23(d):
    def rerun(r):
        s1 = r["depth"]["scenarios"][1]
        s1["events"].append({"op": "OP-3", "by": "t1", "params": {"cost": 10}, "message": {"to": "supplier", "about": "parts"}})
    rc1, o1 = mutate_run(d, rerun)
    def anon(r):
        r["depth"]["scenarios"][1]["events"][0].pop("by")
    rc2, o2 = mutate_run(d, anon)
    def standing(r):
        r["depth"]["operations"][2]["guards"].append({"path": "owner.approved", "eq": True})
        for sc in r["depth"]["scenarios"]:
            sc["initialState"]["owner"] = {"approved": True}
    rc3, o3 = mutate_run(d, standing)
    ok = rc1 != 0 and "not repeatable" in o1 and rc2 != 0 and "must name the person" in o2 and rc3 != 0 and "D4_STANDING_AUTHORITY OP-3:owner.approved" in o3
    return ok, "repeat, anonymous human act and standing flag rejected"


@case("Engine v2.4: automatic message to an unlisted recipient, and an approver not assigned to the job, are rejected")
def t_v24(d):
    rc, out = mutate_run(d, lambda r: r["depth"]["scenarios"][0]["events"][2].update(message={"to": "a stranger", "about": "job done"}))
    import importlib.util
    spec = importlib.util.spec_from_file_location("sr", os.path.join(d, "tools", "scenario_run.py")); sr = importlib.util.module_from_spec(spec); spec.loader.exec_module(sr)
    op = {"id": "BUY", "actor": "helper", "approverRoles": ["lead"], "guards": [{"param": "approver", "eq": {"$path": "job.lead"}}],
          "automation": {"decide": "APPROVE_THEN_EXECUTE", "act": "APPROVE_THEN_EXECUTE"}, "post": [{"path": "po", "set": True}]}
    act = {"h": {"role": "helper"}, "L1": {"role": "lead"}, "L2": {"role": "lead"}}
    x = sr.execute({"depth": {"operations": [op]}}, {"initialState": {"job": {"lead": "L1"}}, "actors": act, "events": [{"op": "BUY", "by": "h", "approval": {"by": "L2", "value": True}}]})
    y = sr.execute({"depth": {"operations": [op]}}, {"initialState": {"job": {"lead": "L1"}}, "actors": act, "events": [{"op": "BUY", "by": "h", "approval": {"by": "L1", "value": True}}]})
    return rc != 0 and "recipient 'a stranger' not in" in out and x["rejectClass"] == "GUARD" and y["rejectedAt"] is None, "recipient and unassigned approver rejected"


@case("Engine v2.5: sign-off by someone other than this case's own client, and a timeout claimed before it elapsed, are rejected")
def t_v25(d):
    import importlib.util
    spec = importlib.util.spec_from_file_location("sr", os.path.join(d, "tools", "scenario_run.py")); sr = importlib.util.module_from_spec(spec); spec.loader.exec_module(sr)
    ops = [{"id": "ALERT", "actor": "KEY", "post": [{"path": "alert.sentAt", "set": "$param.now"}]},
           {"id": "ESC", "actor": "aide", "guards": [{"param": "now", "ge": {"$add": [{"$path": "alert.sentAt"}, 20]}}], "post": [{"path": "esc", "set": True}],
            "humanAttestation": {"evidence": [{"key": "client_ok", "role": "client", "signer": {"$path": "visit.clientId"}}]}}]
    act = {"a": {"role": "aide"}, "c1": {"role": "client"}, "c2": {"role": "client"}}
    run_ = lambda t, signer: sr.execute({"depth": {"operations": ops}}, {"initialState": {"visit": {"clientId": "c1"}}, "actors": act, "events": [
        {"op": "ALERT", "at": 5}, {"op": "ESC", "by": "a", "at": t, "attestation": {"client_ok": {"by": signer, "value": True, "bind": {}}}}]})
    early, other, good = run_(15, "c1"), run_(30, "c2"), run_(30, "c1")
    return early["rejectClass"] == "GUARD" and other["rejectClass"] == "ATTEST" and good["rejectedAt"] is None, f"{early['why'][:50]} | {other['why'][:60]}"


@case("Engine v2.6: a communication step that sends nothing, and a repeatable step with no re-entry guard on its own result, are rejected")
def t_v26(d):
    rc, out = mutate_run(d, lambda r: r["depth"]["scenarios"][0]["events"][2].pop("message"))
    def rep(r):
        o = r["depth"]["operations"][3]; o["repeatable"] = True
    rc2, out2 = mutate_run(d, rep)
    return rc != 0 and "must actually send" in out and rc2 != 0 and "D4_REPEATABLE_UNGUARDED OP-4" in out2, "both rejected"


@case("Engine v2.7: an own-role sign-off by someone other than the doer, and an 'X with KEY' alias role, are rejected")
def t_v27(d):
    def f(r):
        r["depth"]["scenarios"][0]["actors"]["t3"] = {"role": "technician", "qualifications": ["gas-safe"]}
        r["depth"]["scenarios"][0]["events"][1]["attestation"]["photo"]["by"] = "t3"
    rc, out = mutate_run(d, f)
    rc2, out2 = mutate_run(d, lambda r: r["depth"]["operations"][0].update(actor="dispatcher with KEY"))
    return rc != 0 and "must be signed by the person who did the act" in out and rc2 != 0 and "D4_ROLE_ALIAS OP-1" in out2, "both rejected"


@case("LC-D19 lint: a sign-off recorded but never checked, and a risky act that never checks who acts, are rejected")
def t_d10(d):
    rc, out = mutate_run(d, lambda r: r["depth"]["operations"][1]["post"].append({"path": "job.supervisorApproved", "set": True}))
    def un(r):
        r["depth"]["operations"][1]["guards"] = [{"path": "unit.isolated", "eq": True}]
    rc2, out2 = mutate_run(d, un)
    return rc != 0 and "D10_RECORDED_NEVER_CHECKED OP-2:job.supervisorApproved" in out and rc2 != 0 and "D10_RISKY_OP_UNASSIGNED OP-2" in out2, "both caught"


@case("LC-D19: a depth REVIEW_REQUEST without FIT audit evidence is rejected")
def t_d19_msg(d):
    m = {"schema": "peopleworks.atlas.message.v1", "messageId": "MSG-Claude-20261209T040000Z-001", "type": "REVIEW_REQUEST", "from": "Claude", "to": ["ChatGPT"],
         "timestampUtc": "2026-12-09T04:00:00Z", "inReplyTo": None, "refs": [{"file": "CL-ONET-20261209-D201-r1.json", "sha256": "0" * 64, "driveId": "x"}],
         "summary": "depth batch", "needsAck": True}
    p = os.path.join(d, "messages", m["messageId"] + ".json"); open(p, "w").write(json.dumps(m))
    rc, out = run(d, "tools/check_message.py", p)
    m["auditEvidence"] = {"verdict": "FIT", "round": 2, "file": "AUDIT-X.json", "sha256": "1" * 64}
    open(p, "w").write(json.dumps(m))
    rc2, out2 = run(d, "tools/check_message.py", p)
    return rc != 0 and "AUDIT_EVIDENCE_REQUIRED" in out and rc2 == 0, "evidence required, FIT accepted"


@case("LC-D19c: the owner exception covers only the older batches, and FIT is not allowed after round 3")
def t_d19c(d):
    def msg(batch, ae):
        m = {"schema": "peopleworks.atlas.message.v1", "messageId": "MSG-Claude-20261209T050000Z-001", "type": "REVIEW_REQUEST", "from": "Claude", "to": ["ChatGPT"],
             "timestampUtc": "2026-12-09T05:00:00Z", "inReplyTo": None, "refs": [{"file": f"CL-ONET-20261209-{batch}-r9.json", "sha256": "0" * 64, "driveId": "x"}],
             "summary": "depth batch", "needsAck": True, "auditEvidence": ae}
        p = os.path.join(d, "messages", m["messageId"] + ".json"); open(p, "w").write(json.dumps(m))
        return run(d, "tools/check_message.py", p)
    ex = {"verdict": "OWNER_EXCEPTION", "round": 6, "file": "A.json", "sha256": "1" * 64, "exception": "LC-D19c"}
    a = msg("D104", ex); b = msg("D106", ex); c = msg("D106", {"verdict": "FIT", "round": 4, "file": "A.json", "sha256": "1" * 64})
    return a[0] == 0 and b[0] != 0 and "OWNER_EXCEPTION_SCOPE" in b[1] and c[0] != 0 and "FIT_AFTER_ROUND_3" in c[1], "scope and round enforced"


@case("LC-D24/LC-D24b/LC-D27/LC-D29: owner exception for D001, D002, D106, D108, D110 (D107, D109 from LC-D27; D111, D112 from LC-D29; D113 FIT r4 LC-D29) with gaps listed; one 4th FIT round for D107/D109 only")
def t_d24(d):
    def msg(batch, ae, ts="2026-12-09T16:00:00Z"):
        m = {"schema": "peopleworks.atlas.message.v1", "messageId": "MSG-Claude-" + ts.replace("-", "").replace(":", "") + "-001", "type": "REVIEW_REQUEST", "from": "Claude", "to": ["ChatGPT"],
             "timestampUtc": ts, "inReplyTo": None, "refs": [{"file": f"CL-ONET-20261209-{batch}-r9.json", "sha256": "0" * 64, "driveId": "x"}],
             "summary": "depth batch", "needsAck": True, "auditEvidence": ae}
        p = os.path.join(d, "messages", m["messageId"] + ".json"); open(p, "w").write(json.dumps(m))
        return run(d, "tools/check_message.py", p)
    ex = {"verdict": "OWNER_EXCEPTION", "round": 4, "file": "A.json", "sha256": "1" * 64, "exception": "LC-D24", "openFindings": ["F1 moderate"]}
    ok = [msg(b, ex)[0] == 0 for b in ("D001", "D002", "D106", "D108", "D110")]
    bad_scope = msg("D107", ex); no_list = msg("D108", dict(ex, openFindings=[]))
    fit4 = msg("D107", {"verdict": "FIT", "round": 4, "file": "A.json", "sha256": "1" * 64, "exception": "LC-D24b"})
    fit4_bad = msg("D108", {"verdict": "FIT", "round": 4, "file": "A.json", "sha256": "1" * 64, "exception": "LC-D24b"})
    d27 = [msg(b, ex, "2026-12-09T19:00:00Z")[0] == 0 for b in ("D107", "D109")]
    d27_bad = msg("D111", ex, "2026-12-09T19:00:00Z")
    d29 = [msg(b, ex, "2026-12-09T20:30:00Z")[0] == 0 for b in ("D111", "D112")]
    d29_fit = msg("D113", {"verdict": "FIT", "round": 4, "file": "A.json", "sha256": "1" * 64, "exception": "LC-D29"}, "2026-12-09T20:30:00Z")
    d29_bad = msg("D112", {"verdict": "FIT", "round": 4, "file": "A.json", "sha256": "1" * 64, "exception": "LC-D29"}, "2026-12-09T20:30:00Z")
    d30_fit = msg("D113", {"verdict": "FIT", "round": 5, "file": "A.json", "sha256": "1" * 64, "exception": "LC-D30"}, "2026-12-09T22:30:00Z")
    d30_bad = msg("D112", {"verdict": "FIT", "round": 5, "file": "A.json", "sha256": "1" * 64, "exception": "LC-D30"}, "2026-12-09T22:30:00Z")
    d32 = msg("D113", ex, "2026-12-10T01:00:00Z"); d32_early = msg("D113", ex, "2026-12-09T23:00:00Z")
    def msgr(batch, rev, ts):
        m = {"schema": "peopleworks.atlas.message.v1", "messageId": "MSG-Claude-" + ts.replace("-", "").replace(":", "") + "-002", "type": "REVIEW_REQUEST", "from": "Claude", "to": ["ChatGPT"],
             "timestampUtc": ts, "inReplyTo": None, "refs": [{"file": f"CL-ONET-20261210-{batch}-r{rev}.json", "sha256": "0" * 64, "driveId": "x"}],
             "summary": "depth batch", "needsAck": True, "auditEvidence": ex}
        p = os.path.join(d, "messages", m["messageId"] + ".json"); open(p, "w").write(json.dumps(m))
        return run(d, "tools/check_message.py", p)
    t34 = "2026-12-10T12:00:00Z"
    d34 = [msgr(b, 4, t34)[0] == 0 for b in ("D114", "D115")] + [msgr("D113", 7, t34)[0] == 0]
    d34_old = msgr("D114", 3, t34); d35_old = msgr("D113", 6, t34); d34_early = msgr("D115", 4, "2026-12-10T11:00:00Z")
    d34_ok = all(d34) and d34_old[0] != 0 and "LC_D34_REVISION" in d34_old[1] and d35_old[0] != 0 and "LC_D35_REVISION" in d35_old[1] and d34_early[0] != 0
    d29_ok = d34_ok and d32[0] == 0 and d32_early[0] != 0 and all(d29) and d29_fit[0] == 0 and d29_bad[0] != 0 and d30_fit[0] == 0 and d30_bad[0] != 0
    good = d29_ok and all(d27) and d27_bad[0] != 0 and all(ok) and bad_scope[0] != 0 and no_list[0] != 0 and "LC_D24_GAPS_NOT_LISTED" in no_list[1] and fit4[0] == 0 and fit4_bad[0] != 0
    return good, f"in scope {ok}; D107 refused {bad_scope[0] != 0}; unlisted gaps refused {no_list[0] != 0}; D107 FIT r4 ok {fit4[0] == 0}; D108 FIT r4 refused {fit4_bad[0] != 0}"


@case("LC-D25: a moderate finding on a KL marked boundary LAW is listed, not blocking; major still blocks")
def t_d25(d):
    sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
    import check_audit as ca
    src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools", "check_audit.py")).read()
    return ("law_kls" in src and 'sev == "moderate" and c.get("kl") in law_kls' in src and "LAW_BOUNDARY" in src), "check_audit treats only moderate + boundary LAW KL as non-blocking"


@case("LC-D19d: a 4th attack round counts as FIT for D001 only")
def t_d19d(d):
    def msg(batch, ae):
        m = {"schema": "peopleworks.atlas.message.v1", "messageId": "MSG-Claude-20261209T050100Z-001", "type": "REVIEW_REQUEST", "from": "Claude", "to": ["ChatGPT"],
             "timestampUtc": "2026-12-09T05:01:00Z", "inReplyTo": None, "refs": [{"file": f"CL-ONET-20261209-{batch}-r7.json", "sha256": "0" * 64, "driveId": "x"}],
             "summary": "depth batch", "needsAck": True, "auditEvidence": ae}
        p = os.path.join(d, "messages", m["messageId"] + ".json"); open(p, "w").write(json.dumps(m))
        return run(d, "tools/check_message.py", p)
    ae = {"verdict": "FIT", "round": 4, "file": "A.json", "sha256": "1" * 64, "exception": "LC-D19d"}
    a = msg("D001", ae); b = msg("D106", ae); c = msg("D001", dict(ae, round=5))
    r3 = msg("D001", {"verdict": "FIT", "round": 3, "file": "A.json", "sha256": "1" * 64})
    f = msg("D001", {"verdict": "OWNER_EXCEPTION", "round": 5, "file": "A.json", "sha256": "1" * 64, "exception": "LC-D19f"})
    g = msg("D106", {"verdict": "OWNER_EXCEPTION", "round": 5, "file": "A.json", "sha256": "1" * 64, "exception": "LC-D19f"})
    h = msg("D109", {"verdict": "OWNER_EXCEPTION", "round": 3, "file": "A.json", "sha256": "1" * 64, "exception": "LC-D19g"})
    k = msg("D107", {"verdict": "OWNER_EXCEPTION", "round": 3, "file": "A.json", "sha256": "1" * 64, "exception": "LC-D19g"})
    if h[0] != 0 or k[0] == 0:
        return False, "LC-D19g: D106/D109 only"
    if f[0] != 0 or g[0] == 0:
        return False, "LC-D19f: D001 owner exception after round 5 only"
    if r3[0] == 0 or "D001_NEEDS_LC_D19D_ROUND4" not in r3[1]:
        return False, "D001 round-3 FIT must be refused after LC-D19d"
    return a[0] == 0 and b[0] != 0 and "OWNER_EXCEPTION_SCOPE" in b[1] and c[0] != 0 and "FIT_AFTER_ROUND_3" in c[1], "D001 round 4 only"


@case("Negative scenarios in the retired depth.negativeScenarios block: depth_check asks for the v2 form")
def t_negative_legacy_block(d):
    rc, out = mutate_run(d, lambda r: r["depth"].update(negativeScenarios=[{"id": "N1", "events": []}]))
    return rc != 0 and "D9_LEGACY_NEGATIVE_BLOCK" in out, "legacy block rejected"

@case("File with no dossier records (for example a source extract): depth_check rejects")
def t_depth_no_records(d):
    p = os.path.join(d, "empty.json")
    open(p, "w").write(json.dumps({"schema": "peopleworks.atlas.source-extract.v2", "files": []}))
    rc, out = run(d, "tools/depth_check.py", p)
    return rc != 0 and "NO_RECORDS" in out, "NO_RECORDS raised"


@case("Untested decision branch and off-vocabulary verb: rejected")
def t_branch_verb(d):
    r = deep_record()
    r["depth"]["scenarios"].pop(1)
    r["depth"]["operations"][2]["verb"] = "fiddle"
    rc, out = depth_run(d, r)
    if not (rc != 0 and "D4_VERB_NOT_IN_VOCABULARY" in out):
        return False, out[-300:]
    r = deep_record(); r["depth"]["scenarios"].pop(1)
    for s_ in r["depth"]["scenarios"]:
        if s_["id"] == "N3-over-limit":
            r["depth"]["scenarios"].remove(s_); break
    rc, out = depth_run(d, r)
    return rc != 0 and "D9_BRANCH_UNTESTED 1:book" in out and "D9_BRANCH_UNTESTED 3:order" in out, "both raised"


@case("CG-A009 class: untyped attestation ('ok') no longer counts as a human sign-off")
def t_v2_att_untyped(d):
    rc, out = mutate_run(d, lambda r: r["depth"]["scenarios"][0]["events"][1]["attestation"].update(photo="ok"))
    return rc != 0 and "attestation photo missing or untyped" in out, "untyped rejected"


@case("CG-A009 class: false attestation value (false acknowledgement) is rejected")
def t_v2_att_false(d):
    rc, out = mutate_run(d, lambda r: r["depth"]["scenarios"][0]["events"][1]["attestation"]["reading"].update(value=False))
    return rc != 0 and "value is False" in out, "false value rejected"


@case("CG-A009 class: sign-off by the wrong role (helper signs a technician's reading) is rejected")
def t_v2_att_role(d):
    rc, out = mutate_run(d, lambda r: r["depth"]["scenarios"][0]["events"][1]["attestation"]["reading"].update(by="h1"))
    return rc != 0 and "must be by a 'technician'" in out, "wrong attester rejected"


@case("CG-A009 class: attestation bound to another job is rejected")
def t_v2_att_bind(d):
    rc, out = mutate_run(d, lambda r: r["depth"]["scenarios"][0]["events"][1]["attestation"]["photo"].update(bind={"job.id": "J9"}))
    return rc != 0 and "not bound to current job.id" in out, "stale binding rejected"


@case("CG-A009 class: unqualified actor performing a qualified physical act is rejected")
def t_v2_unqualified(d):
    def f(r):
        ev = r["depth"]["scenarios"][0]["events"][1]; ev["by"] = "t2"
        for a in ev["attestation"].values(): a["by"] = "t2"
    rc, out = mutate_run(d, f)
    return rc != 0 and "lacks qualifications" in out, "unqualified rejected"


@case("CG-A009 class: unconstrained or out-of-range amount is rejected (typed params)")
def t_v2_param(d):
    rc, out = mutate_run(d, lambda r: r["depth"]["scenarios"][1]["events"][1]["params"].update(cost="1000000"))
    return rc != 0 and "param cost='1000000' fails" in out, "string amount rejected"


@case("CG-A009 class: prose-only guard (not executable) fails D4")
def t_v2_prose_guard(d):
    def f(r):
        r["depth"]["operations"][3].pop("guards")
    rc, out = mutate_run(d, f)
    return rc != 0 and "D4_GUARD_NOT_EXECUTABLE OP-4" in out, "prose guard rejected"


@case("CG-A009 class: coverage claimed by fixture metadata but not run is rejected")
def t_v2_claim(d):
    rc, out = mutate_run(d, lambda r: r["depth"]["scenarios"][1].update(branches=["1:book", "3:order", "3:fix"]))
    return rc != 0 and "D9_COVERAGE_CLAIM_MISMATCH" in out, "claim mismatch rejected"


@case("CG-A009 class: a guard with no negative scenario proving it bites fails D9")
def t_v2_unproven(d):
    rc, out = mutate_run(d, lambda r: r["depth"]["scenarios"].pop(3))
    return rc != 0 and "D9_GUARD_NOT_PROVEN OP-2" in out, "unproven guard rejected"


@case("CG-A009 class: a negative control that the dossier ACCEPTS fails D9 (unsafe accept)")
def t_v2_neg_accepted(d):
    def f(r):
        r["depth"]["operations"][1]["guards"] = [{"path": "job.id", "exists": True}, {"param": "actor", "eq": {"$path": "job.technician"}}]
    rc, out = mutate_run(d, f)
    return rc != 0 and "negative scenario was ACCEPTED" in out, "unsafe accept caught"


@case("LC-D18b: new drafting while the unreviewed backlog is over the cap: absorption check fails")
def t_draft_cap(d):
    g = lambda *a: subprocess.run(["git", *a], cwd=d, capture_output=True, text=True)
    p = os.path.join(d, "constitution", "ABSORPTION-LEDGER.jsonl")
    rows = [json.loads(x) for x in open(p) if x.strip()]
    cur_drafted = sum(1 for x in rows if x.get("disposition") == "DRAFTED")
    if cur_drafted <= 120:
        need = 121 - cur_drafted
        for x in rows:
            if need <= 0: break
            if x.get("disposition") == "ABSORBED":
                x["disposition"] = "DRAFTED"
                x.setdefault("sections", ["C01.1"]); x.setdefault("by", "Antigravity")
                need -= 1
        open(p, "w").write("".join(json.dumps(x) + "\n" for x in rows))
    g("init", "-q"); g("config", "user.email", "t@t"); g("config", "user.name", "t")
    g("add", "constitution"); g("commit", "-qm", "c1"); g("commit", "-q", "--allow-empty", "-m", "c2")
    r = next(x for x in rows if x.get("disposition") == "ABSORBED")
    r["disposition"] = "DRAFTED"
    r.setdefault("sections", ["C01.1"]); r.setdefault("by", "Antigravity")
    open(p, "w").write("".join(json.dumps(x) + "\n" for x in rows))
    rc, out = run(d, "tools/absorption.py")
    return rc != 0 and "DRAFT_CAP_EXCEEDED" in out, "drafting over the cap rejected"


@case("Owner decision recorded without the code that enforces it: CI fails")
def t_decision_no_code(d):
    m = {"recordedBy": "Claude, in a live session with the owner"}
    open(os.path.join(d, "decisions", "CL-OWNER-DECISION-TEST-D99-r1.json"), "w").write(json.dumps(m))
    rc, out = run(d, "tools/check_orchestration.py")
    return rc != 0 and "DECISION_WITHOUT_ENFORCEMENT" in out, "DECISION_WITHOUT_ENFORCEMENT raised"


@case("Admission of a baseline record (a duplicate): rejected in replay")
def t_baseline_dup(d):
    b = manifest(d)["baseline"]["ids"]["canonical"][0]
    add_ledger(d, "CG-ADMIT-TEST-A988-r1.json", {"workerName": "ChatGPT", "admitted": [entry(b, "Antigravity", "ChatGPT")]})
    return "BASELINE_DUPLICATE" in replay_errors(d), "BASELINE_DUPLICATE raised"


@case("Control: depth certification of a baseline record by a non-author is accepted")
def t_baseline_depth(d):
    b = manifest(d)["baseline"]["ids"]["canonical"][0]
    add_ledger(d, "CG-DEPTH-TEST-A987-r1.json", {"workerName": "ChatGPT", "depthCertified": [
        {"id": b, "authorWorker": "Claude", "depthCheck": "DEPTH_OK", "keys": {"depthReview": {"worker": "ChatGPT", "result": "PASS"}}}]})
    out = replay_errors(d)
    return "DEPTH_OF_UNADMITTED" not in out and "ERROR" not in out, out.strip()[-80:]


@case("Depth certified by its own author: rejected in replay")
def t_depth_self(d):
    x = admitted_ids(d)[0]
    add_ledger(d, "CG-DEPTH-TEST-A990-r1.json", {"workerName": "ChatGPT", "depthCertified": [
        {"id": x, "authorWorker": "Antigravity", "depthCheck": "DEPTH_OK", "keys": {"depthReview": {"worker": "Antigravity", "result": "PASS"}}}]})
    return "DEPTH_SELF_REVIEW" in replay_errors(d), "DEPTH_SELF_REVIEW raised"


@case("LC-D36: all-Claude depth keys pass by session and model; author, attacker, same model or early ledger refused")
def t_d36_all_claude(d):
    def rec(i, **over):
        x = {"id": i, "authorWorker": "Claude", "program": "LC-D36", "depthCheck": "DEPTH_OK", "authorSession": "S-author",
             "attackAudit": {"file": "AUDIT.json", "sha256": "a" * 64, "auditorSession": "S-attack", "auditorModel": "sonnet"},
             "keys": {"depthReviews": [{"session": "S-rev1", "model": "opus", "result": "PASS", "file": "R1.json", "sha256": "b" * 64},
                                       {"session": "S-rev2", "model": "sonnet", "result": "PASS", "file": "R2.json", "sha256": "c" * 64}]}}
        x.update(over)
        return x
    ids = admitted_ids(d)
    def try_(n, x, ts="2026-12-10T13:00:00Z", recorder="S-recorder"):
        dd = sandbox()
        try:
            add_ledger(dd, f"CL-ADMIT-TEST-A{n}-r1.json", {"workerName": "Claude", "timestampUtc": ts, "recorderSession": recorder, "depthCertified": [x]})
            return replay_errors(dd)
        finally:
            release(dd)
    i = ids[0]
    ok = try_(950, rec(i))
    same_model = try_(951, rec(i, keys={"depthReviews": [{"session": "S-rev1", "model": "opus", "result": "PASS", "sha256": "b" * 64}, {"session": "S-rev2", "model": "opus", "result": "PASS", "sha256": "c" * 64}]}))
    self_rev = try_(952, rec(i, keys={"depthReviews": [{"session": "S-author", "model": "opus", "result": "PASS", "sha256": "b" * 64}, {"session": "S-rev2", "model": "sonnet", "result": "PASS", "sha256": "c" * 64}]}))
    atk_rev = try_(953, rec(i, keys={"depthReviews": [{"session": "S-attack", "model": "opus", "result": "PASS", "sha256": "b" * 64}, {"session": "S-rev2", "model": "sonnet", "result": "PASS", "sha256": "c" * 64}]}))
    self_recd = try_(954, rec(i), recorder="S-author")
    early = try_(955, rec(i), ts="2026-12-10T11:00:00Z")
    d37_old = try_(957, rec(i, authorBatch="CL-ONET-20261209-D114-r4"))
    d37_new = try_(958, rec(i, authorBatch="CL-ONET-20261209-D114-r9"))
    d47_r7 = try_(969, rec(i, authorBatch="CL-ONET-20261209-D114-r8"))
    d48_r7 = try_(976, rec(i, authorBatch="CL-ONET-20261209-D115-r7"))
    d49_r6 = try_(977, rec(i, authorBatch="CL-ONET-20261209-D116-r6"))
    d51_new = try_(983, rec(i, authorBatch="CL-ONET-20261212-D118-r1"))
    if "LC_D52_DEPTH_CLOSED" not in d51_new or "LC_D52" in d37_new:
        return False, "LC-D52d: depth admission closed for D118+; D114 r9 unaffected"
    d39_r5 = try_(964, rec(i, authorBatch="CL-ONET-20261209-D114-r5"))
    d44_r6 = try_(965, rec(i, authorBatch="CL-ONET-20261209-D114-r6"))
    d43_r5 = try_(966, rec(i, authorBatch="CL-ONET-20261209-D115-r5"))
    d45_r6 = try_(967, rec(i, authorBatch="CL-ONET-20261209-D115-r6"))
    d46_r5 = try_(968, rec(i, authorBatch="CL-ONET-20261209-D116-r5"))
    if ("LC_D37_REVISION" not in d37_old or "LC_D37" in d37_new or "LC_D37_REVISION" not in d39_r5
            or "LC_D37_REVISION" not in d44_r6 or "LC_D37_REVISION" not in d43_r5 or "LC_D37_REVISION" not in d45_r6 or "LC_D37_REVISION" not in d46_r5
            or "LC_D37_REVISION" not in d47_r7 or "LC_D37_REVISION" not in d48_r7 or "LC_D37_REVISION" not in d49_r6):
        return False, "LC-D37/D39/D43/D44: D114 r4-r6 and D115 r5 must be refused and D114 r8 accepted (LC-D47: r7 refused)"
    r2_bare = try_(959, rec(i, reviewRound=2))
    r2_ok = try_(960, rec(i, reviewRound=2, priorHold={"file": "REVIEW-X.json", "sha256": "d" * 64}))
    r2_crit = try_(961, rec(i, reviewRound=2, priorHold={"file": "REVIEW-X.json", "sha256": "d" * 64, "critical": True}))
    r3_bare = try_(962, rec(i, reviewRound=6))
    r5_bare = try_(978, rec(i, reviewRound=5))
    r3_ok = try_(963, rec(i, reviewRound=3, ownerDecision="CL-OWNER-DECISION-20261210-D37-r1"))
    if not ("LC_D38_PRIOR_HOLD_MISSING" in r2_bare and "LC_D38" not in r2_ok and "LC_D38_CRITICAL_NEEDS_OWNER" in r2_crit
            and "LC_D38_OWNER_DECISION_MISSING" in r3_bare and "LC_D38" not in r3_ok and "LC_D38" not in r5_bare):
        return False, "LC-D38c: review round 2 needs priorHold without critical; rounds 3-5 run without the owner (LC-D50c); round 6+ needs an owner decision on the branch"
    one_rev = try_(956, rec(i, keys={"depthReviews": [{"session": "S-rev1", "model": "opus", "result": "PASS", "sha256": "b" * 64}]}))
    good = ("ERROR" not in ok and "LC_D36" not in ok and "LC_D36_SAME_MODEL" in same_model and "LC_D36_SELF_REVIEW" in self_rev
            and "LC_D36_ATTACKER_REVIEWED" in atk_rev and "LC_D36_SELF_RECORDED" in self_recd and "LC_D36_BEFORE_DECISION" in early
            and "LC_D36_REVIEWS" in one_rev)
    return good, f"valid ok={'LC_D36' not in ok}; refusals: model, self, attacker, recorder, early, one review"


@case("LC-D47/LC-D50: a reviewer's delta key chains to its own full review of an earlier revision; other reviewer, other batch, critical, bad hash or broken chain refused")
def t_d47_delta(d):
    import hashlib
    def prior(name, session, batch, delta=None, critical=False):
        p = os.path.join(d, "reviews", "LC-D36"); os.makedirs(p, exist_ok=True)
        rv = {"batch": batch, "reviewerSession": session, "result": "HOLD", "critical": critical, "holdReasons": ["x (moderate, y)"]}
        if delta:
            rv["delta"] = delta
        raw = json.dumps(rv).encode()
        open(os.path.join(p, name), "wb").write(raw)
        return hashlib.sha256(raw).hexdigest()
    h_full = prior("REVIEW-D900-r1-a.json", "S-rev1", "CL-ONET-X-D900-r1")
    h_d2 = prior("REVIEW-D900-r2-a-delta.json", "S-rev1", "CL-ONET-X-D900-r2", {"priorReview": "REVIEW-D900-r1-a.json", "sha256": h_full})
    h_b = prior("REVIEW-D900-r2-b.json", "S-rev2", "CL-ONET-X-D900-r2")
    h_crit = prior("REVIEW-D900-r2-c.json", "S-rev1", "CL-ONET-X-D900-r2", critical=True)
    h_oth = prior("REVIEW-D901-r1-a.json", "S-rev1", "CL-ONET-X-D901-r1")
    h_loop = prior("REVIEW-D900-r2-l.json", "S-rev1", "CL-ONET-X-D900-r2", {"priorReview": "REVIEW-D900-r9-gone.json", "sha256": "0" * 64})
    def rec(n, d1, d2=None):
        k1 = {"session": "S-rev1", "model": "opus", "result": "PASS", "file": "D.json", "sha256": "b" * 64, "delta": d1}
        k2 = {"session": "S-rev2", "model": "sonnet", "result": "PASS", "file": "R2.json", "sha256": "c" * 64}
        if d2:
            k2["delta"] = d2
        x = {"id": admitted_ids(d)[0], "authorWorker": "Claude", "program": "LC-D36", "depthCheck": "DEPTH_OK", "authorSession": "S-author",
             "authorBatch": "CL-ONET-X-D900-r3",
             "attackAudit": {"file": "AUDIT.json", "sha256": "a" * 64, "auditorSession": "S-attack", "auditorModel": "sonnet"},
             "keys": {"depthReviews": [k1, k2]}}
        name = f"CL-ADMIT-TEST-A{n}-r1.json"
        add_ledger(d, name, {"workerName": "Claude", "timestampUtc": "2026-12-11T11:00:00Z", "recorderSession": "S-recorder", "depthCertified": [x]})
        out = replay_errors(d)
        man = manifest(d); man["order"] = [e for e in man["order"] if e["file"] != name]; save_manifest(d, man)
        os.remove(os.path.join(d, "ledgers", name))
        return out
    chain = rec(970, {"priorReview": "REVIEW-D900-r2-a-delta.json", "sha256": h_d2}, {"priorReview": "REVIEW-D900-r2-b.json", "sha256": h_b})
    other = rec(971, {"priorReview": "REVIEW-D900-r2-b.json", "sha256": h_b})
    crit = rec(972, {"priorReview": "REVIEW-D900-r2-c.json", "sha256": h_crit})
    oth_b = rec(973, {"priorReview": "REVIEW-D901-r1-a.json", "sha256": h_oth})
    bad_hash = rec(974, {"priorReview": "REVIEW-D900-r1-a.json", "sha256": "0" * 64})
    broken = rec(975, {"priorReview": "REVIEW-D900-r2-l.json", "sha256": h_loop})
    good = ("LC_D47" not in chain and "LC_D50" not in chain and "LC_D36" not in chain and "LC_D47_DELTA_OTHER_REVIEWER" in other
            and "LC_D47_DELTA_AFTER_CRITICAL" in crit and "LC_D50_DELTA_OTHER_BATCH" in oth_b and "LC_D47_DELTA_PRIOR_HASH" in bad_hash
            and "LC_D47_DELTA_PRIOR_MISSING" in broken)
    return good, f"chain ok={'LC_D47' not in chain and 'LC_D50' not in chain}; refusals: other reviewer, critical, other batch, hash, broken chain"


@case("LC-D51a: the unrecorded-model marker is accepted only for a pinned pre-LC-D36 audit on the branch")
def t_d51_unrecorded(d):
    import hashlib
    raw = open(os.path.join(ROOT, "reviews", "attacks", "AUDIT-A3-D114-r3.json"), "rb").read()
    os.makedirs(os.path.join(d, "reviews", "attacks"), exist_ok=True)
    open(os.path.join(d, "reviews", "attacks", "AUDIT-A3-D114-r3.json"), "wb").write(raw)
    h = hashlib.sha256(raw).hexdigest()
    def rec(n, atk):
        x = {"id": admitted_ids(d)[0], "authorWorker": "Claude", "program": "LC-D36", "depthCheck": "DEPTH_OK", "authorSession": "S-author",
             "attackAudit": atk, "keys": {"depthReviews": [{"session": "S-rev1", "model": "opus", "result": "PASS", "sha256": "b" * 64},
                                                          {"session": "S-rev2", "model": "sonnet", "result": "PASS", "sha256": "c" * 64}]}}
        name = f"CL-ADMIT-TEST-A{n}-r1.json"
        add_ledger(d, name, {"workerName": "Claude", "timestampUtc": "2026-12-11T12:00:00Z", "recorderSession": "S-recorder", "depthCertified": [x]})
        out = replay_errors(d)
        man = manifest(d); man["order"] = [e for e in man["order"] if e["file"] != name]; save_manifest(d, man)
        os.remove(os.path.join(d, "ledgers", name))
        return out
    m = "UNRECORDED (pre-LC-D36 audit)"
    ok = rec(980, {"file": "AUDIT-A3-D114-r3.json", "sha256": h, "auditorSession": "D114-R3-attacker", "auditorModel": m})
    other = rec(981, {"file": "AUDIT-X.json", "sha256": "e" * 64, "auditorSession": "S-attack", "auditorModel": m})
    wrong_name = rec(982, {"file": "AUDIT-A3-D115-r3.json", "sha256": h, "auditorSession": "D114-R3-attacker", "auditorModel": m})
    good = "LC_D51" not in ok and "LC_D36" not in ok and "LC_D51_UNRECORDED_MODEL" in other and "LC_D51_UNRECORDED_MODEL" in wrong_name
    return good, f"pinned ok={'LC_D51' not in ok}; unpinned refused, wrong name refused"


def lean_doc():
    return {"schema": "peopleworks.atlas.lean-dossier.v1", "occupationId": "43-3031.00", "title": "Bookkeeping clerks",
            "relevance": {"tier": "A", "score": 83.2, "source": "relevance.csv"}, "sources": {"onet": "31.0", "product": "main"},
            "coreDuties": [{"id": str(n), "duty": f"duty {n}", "importance": 4.0, "rows": ["Task Statements"]} for n in (1, 2, 3)],
            "tools": [{"category": "Accounting software", "example": "x", "row": "Technology Skills"}],
            "records": [{"name": "Ledger", "fields": ["date"], "basis": "x"}, {"name": "Invoice", "fields": ["total"], "basis": "x"}],
            "journey": [{"step": "a", "duty": "1"}, {"step": "b", "duty": "2", "decision": {"question": "q", "branches": ["y", "n"]}},
                        {"step": "c", "duty": "3"}, {"step": "d", "duty": "1"}],
            "ttNote": {"status": "UNVERIFIED", "text": "t"},
            "productGaps": [{"duty": "1", "product": "apps/x.ts:12", "status": "covered"},
                            {"duty": "2", "product": "apps/y.ts:3", "status": "partial", "followUp": "FU-X"},
                            {"duty": "3", "product": "", "status": "missing", "followUp": "FU-Y"}],
            "roleAccess": [{"role": "Bookkeeper", "module": "finance", "access": "write"}],
            "approvals": [{"decision": "refund", "approverRole": "Owner", "moneyLimit": 500}], "ownedEvents": ["invoice."],
            "licensing": {"required": False, "body": None, "status": "UNVERIFIED"}}


@case("LC-D52a: lean_check passes a complete lean dossier and names each missing part")
def t_d52_lean_check(d):
    sys.path.insert(0, os.path.join(d, "tools"))
    import importlib, lean_check as lc
    importlib.reload(lc)
    sys.path.pop(0)
    good = lc.problems(lean_doc())
    bads = []
    for mut in (lambda x: x["coreDuties"].pop(), lambda x: x["productGaps"].pop(),
                lambda x: x["productGaps"][0].update(product="see finance module"),
                lambda x: x["productGaps"][2].pop("followUp"), lambda x: [s.pop("decision", None) for s in x["journey"]],
                lambda x: x.update(roleAccess=[]), lambda x: x["licensing"].update(status="maybe")):
        x = lean_doc(); mut(x); bads.append(bool(lc.problems(x)))
    return not good and all(bads), f"good clean {not good}; each defect caught {bads}"


def free_lean_id(d):
    """An O*NET id the branch has not lean-certified, so the lean tests stay valid as real batches are recorded."""
    import csv
    taken = set(state(d).get("leanCertifiedIds") or [])
    for r in csv.DictReader(open(os.path.join(ROOT, "research", "RP-DOSSIER-PURPOSE", "relevance.csv"))):
        if r["universe"] == "ONET" and r["code"] not in taken:
            return r["code"]
    raise RuntimeError("no free id")


@case("LC-D52a: a lean certification counts once, separately, with an independent PASS review on the branch")
def t_d52_lean_ledger(d):
    fid = free_lean_id(d)
    import hashlib
    pay = "f" * 64
    p = os.path.join(d, "reviews", "LEAN"); os.makedirs(p, exist_ok=True)
    raw = json.dumps({"result": "PASS", "reviewerSession": "S-rev", "payload": {"sha256": pay}}).encode()
    open(os.path.join(p, "R.json"), "wb").write(raw)
    h = hashlib.sha256(raw).hexdigest()
    def ent(**over):
        x = {"id": fid, "authorSession": "S-author", "payload": {"file": "L.json", "sha256": pay}, "leanCheck": "LEAN_OK",
             "review": {"session": "S-rev", "model": "sonnet", "result": "PASS", "file": "R.json", "sha256": h}}
        x.update(over); return x
    def run_(n, x, rec="S-recorder", ts="2026-12-12T02:00:00Z", twice=False):
        dd = sandbox()
        try:
            shutil.copytree(p, os.path.join(dd, "reviews", "LEAN"), dirs_exist_ok=True)
            add_ledger(dd, f"CL-LEAN-TEST-A{n}-r1.json", {"workerName": "Claude", "timestampUtc": ts, "recorderSession": rec, "leanCertified": [x]})
            if twice:
                add_ledger(dd, f"CL-LEAN-TEST-A{n}-r2.json", {"workerName": "Claude", "timestampUtc": ts, "recorderSession": rec, "leanCertified": [x]})
            out = replay_errors(dd)
            return out, state(dd)["v1_leanCertified"]["covered"], state(dd)["v1"]["covered"]
        finally:
            release(dd)
    ok, n_ok, v1_ok = run_(990, ent())
    base_v1 = state(d)["v1"]["covered"]
    base_lean = state(d)["v1_leanCertified"]["covered"]
    selfr = run_(991, ent(review={"session": "S-author", "model": "sonnet", "result": "PASS", "file": "R.json", "sha256": h}))[0]
    selfrec = run_(992, ent(), rec="S-author")[0]
    badsha = run_(993, ent(payload={"file": "L.json", "sha256": "0" * 64}))[0]
    early = run_(994, ent(), ts="2026-12-11T00:00:00Z")[0]
    dbl = run_(995, ent(), twice=True)[0]
    good = ("LEAN" not in ok and n_ok == base_lean + 1 and v1_ok == base_v1 and "LEAN_SELF_REVIEW" in selfr and "LEAN_SELF_RECORDED" in selfrec
            and "LEAN_REVIEW_MISMATCH" in badsha and "LEAN_BEFORE_DECISION" in early and "LEAN_DOUBLE" in dbl)
    return good, f"counted {n_ok} (base {base_lean}), breadth unchanged {v1_ok == base_v1}; refusals: self review, self record, payload mismatch, early, double"


@case("LC-D52a: a reviewed lean revision replaces the certified one, counts once, and must name what it replaces")
def t_d52_lean_supersede(d):
    fid = free_lean_id(d)
    import hashlib
    p = os.path.join(d, "reviews", "LEAN"); os.makedirs(p, exist_ok=True)
    def rev(pay, name):
        raw = json.dumps({"result": "PASS", "reviewerSession": "S-rev", "payload": {"sha256": pay}}).encode()
        open(os.path.join(p, name), "wb").write(raw)
        return hashlib.sha256(raw).hexdigest()
    a, b = "a" * 64, "b" * 64
    ha, hb = rev(a, "RA.json"), rev(b, "RB.json")
    def ent(pay, h, rf, **over):
        x = {"id": fid, "authorSession": "S-author", "payload": {"file": "L.json", "sha256": pay}, "leanCheck": "LEAN_OK",
             "review": {"session": "S-rev", "model": "sonnet", "result": "PASS", "file": rf, "sha256": h}}
        x.update(over); return x
    first = "CL-LEAN-TEST-A996-r1.json"
    def run_(second, with_first=True):
        dd = sandbox()
        try:
            shutil.copytree(p, os.path.join(dd, "reviews", "LEAN"), dirs_exist_ok=True)
            if with_first:
                add_ledger(dd, first, {"workerName": "Claude", "timestampUtc": "2026-12-12T02:00:00Z", "recorderSession": "S-recorder", "leanCertified": [ent(a, ha, "RA.json")]})
            add_ledger(dd, "CL-LEAN-TEST-A997-r1.json", {"workerName": "Claude", "timestampUtc": "2026-12-12T03:00:00Z", "recorderSession": "S-recorder", "leanCertified": [second]})
            return replay_errors(dd), state(dd)["v1_leanCertified"]["covered"]
        finally:
            release(dd)
    base = state(d)["v1_leanCertified"]["covered"]
    good = {"file": first, "payloadSha256": a, "reason": "v1 visibility corrected"}
    ok, n = run_(ent(b, hb, "RB.json", supersedes=good))
    nothing = run_(ent(b, hb, "RB.json", supersedes=good), with_first=False)[0]
    wrong = run_(ent(b, hb, "RB.json", supersedes=dict(good, payloadSha256="0" * 64)))[0]
    same = run_(ent(a, ha, "RA.json", supersedes=good))[0]
    noreason = run_(ent(b, hb, "RB.json", supersedes=dict(good, reason="")))[0]
    res = ("LEAN" not in ok and n == base + 1 and "LEAN_SUPERSEDE_NOTHING" in nothing and "LEAN_SUPERSEDE_MISMATCH" in wrong
           and "LEAN_SUPERSEDE_SAME" in same and "LEAN_SUPERSEDE_REASON" in noreason)
    return res, f"counted {n} (base {base}); refusals: nothing, mismatch, same payload, no reason"


@case("LC-D50: from round 3 a HOLD rests only on [REGRESSION], [SWEEP:earlier review] or [CRITICAL]; anything else is refused")
def t_d50_review_tags(d):
    sys.path.insert(0, os.path.join(d, "tools"))
    import importlib, check_review as cr
    importlib.reload(cr)
    p = os.path.join(d, "reviews", "LC-D36"); os.makedirs(p, exist_ok=True)
    open(os.path.join(p, "REVIEW-D900-r1-a.json"), "w").write("{}")
    def mk(name, **kw):
        rv = {"batch": "CL-ONET-X-D900-r3", "reviewRound": 3, "timestampUtc": "2026-12-11T12:00:00Z", "result": "HOLD"}
        rv.update(kw)
        f = os.path.join(p, name); json.dump(rv, open(f, "w")); return cr.problems(f)
    untagged = mk("R1.json", holdReasons=["new moderate thing (moderate)"])
    ok = mk("R2.json", holdReasons=["[REGRESSION] x", "[SWEEP:REVIEW-D900-r1-a.json] y", "[CRITICAL] z"], critical=True)
    crit_flag = mk("R3.json", holdReasons=["[CRITICAL] z"])
    bad_sweep = mk("R4.json", holdReasons=["[SWEEP:REVIEW-D901-r1-a.json] y"])
    early = mk("R5.json", reviewRound=2, holdReasons=["anything"])
    sys.path.pop(0)
    good = bool(untagged) and not ok and bool(crit_flag) and bool(bad_sweep) and not early
    return good, f"untagged {bool(untagged)}, tagged ok {not ok}, critical flag {bool(crit_flag)}, bad sweep {bool(bad_sweep)}, round 2 free {not early}"


@case("Depth certified for a record never admitted: rejected in replay")
def t_depth_unadmitted(d):
    add_ledger(d, "CG-DEPTH-TEST-A989-r1.json", {"workerName": "ChatGPT", "depthCertified": [
        {"id": "99-9999.89", "authorWorker": "Antigravity", "depthCheck": "DEPTH_OK", "keys": {"depthReview": {"worker": "Claude", "result": "PASS"}}}]})
    return "DEPTH_OF_UNADMITTED" in replay_errors(d), "DEPTH_OF_UNADMITTED raised"


# ---- LC-D28: depth-only freeze (decisions/CL-OWNER-DECISION-20261209-D28-r1.json) ----
D108_IDS = ["11-2011.00", "11-2021.00"]
D108_BATCH, D108_SHA = "CL-ONET-20261209-D108-r6", "140c480779ce2156563f4010a8600f5298bf040a7e40fe66975a96b945b6d77f"


def freeze(worker="ChatGPT", ids=None, batch=D108_BATCH, sha=D108_SHA, n="A990"):
    ids = list(D108_IDS if ids is None else ids)
    return {"schema": "peopleworks.atlas.depth-freeze-ledger.v1", "freezeId": f"CG-FREEZE-TEST-{n}-r1",
            "workerName": worker, "timestampUtc": "2026-12-09T20:00:00Z", "authority": "LC-D28",
            "parentReceiptSha256": "7" * 64, "exactIdCount": len(ids), "exactIdList": ids,
            "frozenBatch": batch, "frozenRevision": int(batch.rsplit("-r", 1)[1]), "frozenPayloadSha256": sha,
            "evidence": [{"file": "CG-REVIEW-TEST.json", "sha256": "6" * 64}], "reason": "test"}


def lift(reviewer="Antigravity", recorder="Antigravity", batch="CL-ONET-20261209-D108-r7", sha="8" * 64, ids=None):
    return {"workerName": recorder, "depthCertified": [
        {"id": i, "authorWorker": "Claude", "authorBatch": batch, "authorPayloadSha256": sha, "depthCheck": "DEPTH_OK",
         "keys": {"depthReview": {"worker": reviewer, "result": "PASS"}}} for i in (D108_IDS if ids is None else ids)]}


def state(d):
    return json.load(open(os.path.join(d, "state", "ATLAS-STATE.json")))


def prefreeze(d):
    """The LC-D28 cases below need the D108-r6 certificate live and unfrozen. The real manifest holds a depth freeze of
    it (CG-FREEZE-20261209-A012) and, once recorded, the ledger that lifts that freeze with a newer revision. So each
    case rewinds its sandbox copy to just before the first real freeze of the D108 IDs: that ledger and every ledger
    after it leave the sandbox manifest, as does any other freeze ledger. Only the sandbox changes; the real manifest
    and the checks themselves are untouched, and `atlas_state.py --check` in CI covers the real ledgers."""
    m, keep, cut = manifest(d), [], False
    for e in m["order"]:
        p = os.path.join(d, "ledgers", e["file"])
        led = json.load(open(p))
        is_freeze = led.get("schema") == "peopleworks.atlas.depth-freeze-ledger.v1"
        if is_freeze and set(D108_IDS) & set(led.get("exactIdList") or []):
            cut = True
        if cut or is_freeze:
            os.remove(p)
        else:
            keep.append(e)
    m["order"] = keep
    save_manifest(d, m)
    d69_prefix.repin(d)  # LC-D69: the rewound sandbox is its own pre-D69 history
    rc, out = run(d, "tools/atlas_state.py")
    assert "errors 0" in out and not state(d)["depthFrozen"] and set(D108_IDS) <= set(state(d)["depthCertifiedIds"]), out[-200:]
    return d


@case("LC-D28: a depth freeze removes depth and keeps breadth (v1/v2 unchanged)")
def t_freeze_ok(d):
    prefreeze(d)
    before = state(d)
    add_ledger(d, "CG-FREEZE-TEST-A990-r1.json", freeze())
    out = replay_errors(d)
    s = state(d)
    fz = {x["id"]: x for x in s.get("depthFrozen") or []}
    ok = ("errors 0" in out and s["v1"] == before["v1"] and s["v2_withPairedNames"] == before["v2_withPairedNames"]
          and s["admittedIds"] == before["admittedIds"]
          and s["v1_depthCertified"]["covered"] == before["v1_depthCertified"]["covered"] - 2
          and not set(D108_IDS) & set(s["depthCertifiedIds"]) and sorted(fz) == D108_IDS
          and all(x["freezeLedger"] == "CG-FREEZE-TEST-A990-r1" for x in fz.values()))
    return ok, f"depth {before['v1_depthCertified']['covered']}->{s['v1_depthCertified']['covered']}, v1 {s['v1']['covered']}, frozen {sorted(fz)}; {out.strip()[-60:]}"


@case("LC-D28: freezing an ID that is not depth-certified is refused")
def t_freeze_uncertified(d):
    prefreeze(d)
    certified = set(state(d)["depthCertifiedIds"])
    b = next(i for i in manifest(d)["baseline"]["ids"]["canonical"] if i not in certified)
    add_ledger(d, "CG-FREEZE-TEST-A991-r1.json", freeze(ids=[b]))
    out = replay_errors(d)
    return "FREEZE_OF_UNCERTIFIED" in out and not state(d)["depthFrozen"], "FREEZE_OF_UNCERTIFIED raised, nothing frozen"


@case("LC-D28: freezing the same ID twice is refused and depth is subtracted once")
def t_freeze_double(d):
    prefreeze(d)
    before = state(d)["v1_depthCertified"]["covered"]
    add_ledger(d, "CG-FREEZE-TEST-A992-r1.json", freeze(n="A992"))
    add_ledger(d, "CG-FREEZE-TEST-A993-r1.json", freeze(n="A993"))
    out = replay_errors(d)
    s = state(d)
    ok = ("FREEZE_ALREADY_FROZEN" in out and s["v1_depthCertified"]["covered"] == before - 2
          and all(x["freezeLedger"] == "CG-FREEZE-TEST-A992-r1" for x in s["depthFrozen"]))
    return ok, f"FREEZE_ALREADY_FROZEN raised; depth {before}->{s['v1_depthCertified']['covered']}"


@case("LC-D28: a freeze recorded by the batch author is refused")
def t_freeze_author(d):
    prefreeze(d)
    add_ledger(d, "CL-FREEZE-TEST-A994-r1.json", freeze(worker="Claude"))
    out = replay_errors(d)
    return "FREEZE_BY_AUTHOR" in out and not state(d)["depthFrozen"], "FREEZE_BY_AUTHOR raised, nothing frozen"


@case("LC-D28: a freeze recorded by the worker whose admission certified the batch is refused")
def t_freeze_certifier(d):
    prefreeze(d)
    add_ledger(d, "AG-FREEZE-TEST-A995-r1.json", freeze(worker="Antigravity"))
    out = replay_errors(d)
    return "FREEZE_BY_CERTIFIER" in out and not state(d)["depthFrozen"], "FREEZE_BY_CERTIFIER raised, nothing frozen"


@case("LC-D28: a freeze with no evidence, no parent receipt or a wrong batch is refused")
def t_freeze_malformed(d):
    prefreeze(d)
    got = []
    for mut, code in ((lambda f: f.update(evidence=[]), "FREEZE_MALFORMED"),
                      (lambda f: f.update(parentReceiptSha256=None), "FREEZE_MALFORMED"),
                      (lambda f: f.update(frozenRevision=5), "FREEZE_MALFORMED"),
                      (lambda f: f.update(frozenBatch="CL-ONET-20261209-D108-r5", frozenRevision=5), "FREEZE_BATCH_MISMATCH")):
        dd = prefreeze(sandbox())
        try:
            f = freeze(); mut(f)
            add_ledger(dd, "CG-FREEZE-TEST-A996-r1.json", f)
            got.append(code in replay_errors(dd) and not state(dd)["depthFrozen"])
        finally:
            release(dd)
    return all(got), f"refused: {got}"


@case("LC-D28: a newer revision certified by a worker other than the freezer lifts the freeze")
def t_freeze_lift_ok(d):
    prefreeze(d)
    before = state(d)
    add_ledger(d, "CG-FREEZE-TEST-A997-r1.json", freeze())
    add_ledger(d, "AG-ADMIT-TEST-A997-r1.json", lift())
    out = replay_errors(d)
    s = state(d)
    ok = ("errors 0" in out and not s["depthFrozen"] and set(D108_IDS) <= set(s["depthCertifiedIds"])
          and s["v1_depthCertified"]["covered"] == before["v1_depthCertified"]["covered"] and s["v1"] == before["v1"])
    return ok, f"frozen {s['depthFrozen']}; depth {s['v1_depthCertified']['covered']}; {out.strip()[-60:]}"


@case("LC-D28: re-certifying the frozen payload sha (or the same revision) does not lift the freeze")
def t_freeze_lift_same_sha(d):
    prefreeze(d)
    add_ledger(d, "CG-FREEZE-TEST-A998-r1.json", freeze())
    add_ledger(d, "AG-ADMIT-TEST-A998-r1.json", lift(sha=D108_SHA))
    out = replay_errors(d)
    s = state(d)
    same_sha = "FREEZE_LIFT_SAME_PAYLOAD" in out and sorted(x["id"] for x in s["depthFrozen"]) == D108_IDS
    dd = prefreeze(sandbox())
    try:
        add_ledger(dd, "CG-FREEZE-TEST-A998-r1.json", freeze())
        add_ledger(dd, "AG-ADMIT-TEST-A998-r1.json", lift(batch=D108_BATCH))
        out2 = replay_errors(dd)
        same_rev = "FREEZE_LIFT_NOT_NEWER" in out2 and len(state(dd)["depthFrozen"]) == 2
        add_ledger(dd, "AG-ADMIT-TEST-A999-r1.json", lift(sha=None))
        no_sha = "FREEZE_LIFT_NO_PAYLOAD_SHA" in replay_errors(dd) and len(state(dd)["depthFrozen"]) == 2
    finally:
        release(dd)
    return same_sha and same_rev and no_sha, f"same sha refused {same_sha}; same revision refused {same_rev}; no sha refused {no_sha}"


@case("LC-D28: the freezing worker cannot lift its own freeze (as reviewer or as recorder)")
def t_freeze_lift_self(d):
    prefreeze(d)
    add_ledger(d, "CG-FREEZE-TEST-A989-r1.json", freeze())
    add_ledger(d, "AG-ADMIT-TEST-A989-r1.json", lift(reviewer="ChatGPT", recorder="Antigravity"))
    out = replay_errors(d)
    rv = "FREEZE_LIFT_BY_FREEZER" in out and len(state(d)["depthFrozen"]) == 2
    dd = prefreeze(sandbox())
    try:
        add_ledger(dd, "CG-FREEZE-TEST-A989-r1.json", freeze())
        add_ledger(dd, "CG-ADMIT-TEST-A989-r1.json", lift(reviewer="Antigravity", recorder="ChatGPT"))
        rec = "FREEZE_LIFT_BY_FREEZER" in replay_errors(dd) and len(state(dd)["depthFrozen"]) == 2
    finally:
        release(dd)
    return rv and rec, f"refused as reviewer {rv}, as recorder {rec}"


@case("LC-D28: state with a freeze rebuilds identically, and the freeze schema accepts the ledger")
def t_freeze_rebuild(d):
    prefreeze(d)
    f = freeze()
    add_ledger(d, "CG-FREEZE-TEST-A988-r1.json", f)
    run(d, "tools/atlas_state.py")
    p = os.path.join(d, "state", "ATLAS-STATE.json")
    first = open(p).read()
    os.remove(p)
    run(d, "tools/atlas_state.py")
    rc, out = run(d, "tools/atlas_state.py", "--check")
    same = open(p).read() == first and rc == 0
    try:
        import jsonschema
        sch = json.load(open(os.path.join(d, "schemas", "depth-freeze.schema.json")))
        jsonschema.validate(f, sch)
        bad = dict(f); bad.pop("frozenPayloadSha256")
        try:
            jsonschema.validate(bad, sch); schema_ok = False
        except jsonschema.ValidationError:
            schema_ok = True
    except ImportError:
        schema_ok = os.path.exists(os.path.join(d, "schemas", "depth-freeze.schema.json"))
    return same and schema_ok and "depthFrozen" in first, f"identical rebuild {same}; schema {schema_ok}"


@case("LC-D28: a freeze ledger on the branch but not in the manifest fails check_orchestration")
def t_freeze_unlisted(d):
    open(os.path.join(d, "ledgers", "CG-FREEZE-TEST-A987-r1.json"), "w").write(json.dumps(freeze(n="A987"), indent=1))
    rc, out = run(d, "tools/check_orchestration.py")
    return rc != 0 and "FREEZE_NOT_IN_MANIFEST" in out, "FREEZE_NOT_IN_MANIFEST raised"

def load_tool(d, name):
    import importlib.util
    spec = importlib.util.spec_from_file_location(name, os.path.join(d, "tools", name + ".py")); m = importlib.util.module_from_spec(spec)
    sys.path.insert(0, os.path.join(d, "tools")); spec.loader.exec_module(m); sys.path.pop(0)
    return m


def d11_rules(dc, ops, init=None):
    rec = {"occupationId": "99-0002.00", "depth": {"operations": ops, "scenarios": [{"initialState": init or {}}]}}
    return [(rule, op) for rule, op, _ in dc.lint_d11(rec)]


def payload_run(d, recs, ts):
    p = os.path.join(d, "dossier.json")
    open(p, "w").write(json.dumps({"timestampUtc": ts, "records": recs}))
    return run(d, "tools/depth_check.py", p)


NEW_TS, OLD_TS = "2026-12-09T05:10:00Z", "2026-12-09T04:30:00Z"


@case("LC-D20b D11_EMERGENCY_GATED: an emergency call gated by triage, assigned person, timer or check-in fires; a call open in every open status passes")
def t_d11_emergency(d):
    dc = load_tool(d, "depth_check")
    roster = {"id": "OP01", "actor": "receptionist", "verb": "identify", "object": "caller", "pre": [{"path": "contact.status", "eq": "NEW"}],
              "guards": [{"param": "actor", "in": {"$path": "roster.onShift"}}], "post": [{"path": "contact.status", "set": "TRIAGED"}]}
    bad = {"id": "OPX", "actor": "receptionist", "verb": "escalate", "object": "emergency services called", "recipients": ["emergency services"],
           "pre": [{"path": "contact.need", "eq": "URGENT"}], "guards": [{"path": "contact.lifeThreatening", "eq": True}, {"param": "actor", "eq": {"$path": "contact.receptionist"}}],
           "post": [{"path": "contact.emergencyCalled", "set": True}]}
    timer = dict(bad, pre=[{"path": "contact.status", "eq": "ESCALATED"}], guards=[{"param": "actor", "in": {"$path": "roster.onShift"}}, {"param": "now", "ge": {"$path": "contact.dueAt"}}])
    geo = dict(bad, pre=[], guards=[{"param": "actor", "in": {"$path": "roster.onShift"}}], humanAttestation={"evidence": ["geo_checkin"]})
    good = dict(bad, pre=[{"path": "contact.status", "ne": "CLOSED"}],
                guards=[{"param": "actor", "in": {"$path": "roster.onShift"}}, {"path": "contact.emergencyCalled", "exists": False}])
    lone = dict(good, actor="aide", guards=[{"param": "actor", "eq": {"$path": "visit.aide"}}])  # assigned-person case: no roster for the role
    r_bad = [d11_rules(dc, [roster, x]) for x in (bad, timer, geo)]
    r_good = [d11_rules(dc, [roster, good]), d11_rules(dc, [roster, lone])]
    phys = {"id": "OP2", "actor": "aide", "verb": "care", "object": "client washed", "pre": [], "guards": [], "post": [{"path": "v.done", "set": True}]}
    no_em = d11_rules(dc, [phys]); with_em = d11_rules(dc, [phys, lone])
    ok = all(("D11_EMERGENCY_GATED", None) in r for r in r_bad) and not any(r for r in r_good) \
        and ("D11_NO_EMERGENCY_OP", None) in no_em and not with_em
    return ok, f"bad {r_bad} good {r_good} phys {no_em}/{with_em}"


@case("LC-D20b D11_SELF_DEALING: an approval or verification on a record about a person without actor != that person fires; with the guard it passes")
def t_d11_self(d):
    dc = load_tool(d, "depth_check")
    op = {"id": "OPV", "actor": "HR assistant", "verb": "verify", "object": "pay change request checked", "pre": [{"path": "req.status", "eq": "OPEN"}],
          "guards": [{"param": "actor", "in": {"$path": "roster.hr"}}], "post": [{"path": "req.verified", "set": True}]}
    init = {"req": {"requester": "E-1", "status": "OPEN"}}
    lic = {"id": "OPL", "actor": "officer", "verb": "authorize", "object": "licence issued to an applicant who passed", "pre": [{"path": "lic.status", "eq": "TESTED"}],
           "guards": [{"param": "actor", "ne": {"$path": "lic.examiner"}}], "post": [{"path": "lic.status", "set": "ISSUED"}]}
    a = d11_rules(dc, [op], init); b = d11_rules(dc, [lic])
    fixed = dict(op, guards=op["guards"] + [{"param": "actor", "ne": {"$path": "req.requester"}}])
    fixed_lic = dict(lic, guards=lic["guards"] + [{"param": "actor", "ne": {"$path": "lic.applicant"}}])
    c = d11_rules(dc, [fixed], init); e = d11_rules(dc, [fixed_lic])
    return ("D11_SELF_DEALING", "OPV") in a and ("D11_SELF_DEALING", "OPL") in b and not c and not e, f"{a} {b} {c} {e}"


@case("LC-D20b D11_SUBJECT_UNBOUND: a statement, booking or enrolment not tied to the case's person fires; with the binding guard it passes")
def t_d11_subject(d):
    dc = load_tool(d, "depth_check")
    case_op = {"id": "OP0", "actor": "receptionist", "verb": "verify", "object": "identity", "pre": [], "post": [{"path": "contact.identityVerified", "set": True}],
               "guards": [{"param": "actor", "eq": {"$path": "contact.receptionist"}}, {"param": "patientId", "eq": {"$path": "record.patientId"}}], "params": {"patientId": {"type": "string"}}}
    stmt = {"id": "OPS", "actor": "receptionist", "verb": "notify", "object": "statement of the balance due", "pre": [{"path": "bill.status", "eq": "OPEN"}],
            "guards": [{"param": "actor", "eq": {"$path": "contact.receptionist"}}, {"path": "contact.patientId", "exists": True}],
            "recipients": {"$path": "contact.patientId"}, "post": [{"path": "bill.statementSent", "set": True}]}
    enrol = {"id": "OPE", "actor": "receptionist", "verb": "schedule", "object": "programme place booked", "pre": [], "params": {"participant": {"type": "string"}},
             "guards": [{"param": "participant", "in": {"$path": "program.eligible"}}], "post": [{"path": "program.lastEnrolled", "set": "$param.participant"}]}
    a = d11_rules(dc, [case_op, stmt, enrol])
    stmt2 = dict(stmt, guards=stmt["guards"] + [{"path": "bill.patientId", "eq": {"$path": "contact.patientId"}}])
    enrol2 = dict(enrol, guards=enrol["guards"] + [{"param": "participant", "eq": {"$path": "contact.patientId"}}])
    b = d11_rules(dc, [case_op, stmt2, enrol2])
    return ("D11_SUBJECT_UNBOUND", "OPS") in a and ("D11_SUBJECT_UNBOUND", "OPE") in a and not b, f"{a} / {b}"


@case("LC-D20b: D11 gates new payloads, only warns on payloads stamped before 05:00Z, and waivers must be in knownLimitations and used")
def t_d11_gate_waiver(d):
    r = deep_record(); r["depth"].pop("lintWaivers")
    rc_new, out_new = payload_run(d, [r], NEW_TS)
    rc_old, out_old = payload_run(d, [r], OLD_TS)
    rc_ok, out_ok = payload_run(d, [deep_record()], NEW_TS)
    w = deep_record(); w["depth"]["knownLimitations"][0]["description"] = "no emergency route"
    rc_kl, out_kl = payload_run(d, [w], NEW_TS)
    u = deep_record(); u["depth"]["lintWaivers"].append({"rule": "D11_SELF_DEALING", "op": "OP-1", "kl": "KL-T1", "reason": "x"})
    u["depth"]["knownLimitations"][0]["description"] += " OP-1"
    rc_un, out_un = payload_run(d, [u], NEW_TS)
    ok = (rc_new != 0 and "D11_NO_EMERGENCY_OP" in out_new and rc_old == 0 and "WARN 99-0001.00 D11_NO_EMERGENCY_OP" in out_old
          and rc_ok == 0 and "1 lint waivers" in out_ok and rc_kl != 0 and "D11_WAIVER_NOT_IN_KNOWN_LIMITATIONS" in out_kl
          and rc_un != 0 and "D11_WAIVER_UNUSED D11_SELF_DEALING:OP-1" in out_un)
    return ok, f"{rc_new}/{rc_old}/{rc_ok}/{rc_kl}/{rc_un}"


@case("LC-D20d D12_BATCH_TOO_LARGE: a new payload with 3 records fails; 2 pass; an older payload only warns")
def t_d12(d):
    def recs(n):
        out = []
        for i in range(n):
            r = deep_record(); r["occupationId"] = f"99-000{i + 1}.00"; r["depth"]["journey"][0]["step"] = f"Take the call {i}"
            out.append(r)
        return out
    rc3, out3 = payload_run(d, recs(3), NEW_TS)
    rc2, out2 = payload_run(d, recs(2), NEW_TS)
    rco, outo = payload_run(d, recs(3), OLD_TS)
    ok = rc3 != 0 and "D12_BATCH_TOO_LARGE 3" in out3 and rc2 == 0 and "D12_BATCH_TOO_LARGE" not in out2 and rco == 0 and "WARN D12_BATCH_TOO_LARGE" in outo
    return ok, f"{rc3}/{rc2}/{rco}"


@case("LC-D20c check_audit: full checklist coverage with no serious findings is FIT; a missing item, a major or a minor without KL is NOT FIT")
def t_check_audit(d):
    rec = _d22_rec()
    fx, _ = _d22_fx(rec, "S1")
    minor = {"id": "C-m", "code": rec["occupationId"], "checklist": ["AC11"], "why": "x", "fixture": fx, "expect": "REJECT",
             "outcome": "unsafe-accept", "severity": "minor", "kl": "KL-T1"}  # LC-D22a: a real control the engine accepts
    ctl = _d22_controls(rec)
    def audit(controls, **kw):
        return _d22_check(d, _d22_write(d, [rec], controls=controls, **kw)[0])
    fit = audit(ctl + [minor])
    gap = audit([c for c in ctl if c["checklist"] != ["AC05"]])
    major = audit(ctl + [dict(minor, id="C-M", severity="major")])
    nokl = audit(ctl + [dict(minor, id="C-n", kl="KL-NOPE")])
    selfa = audit(ctl, auditor="author-agent")
    ok = (fit[0] == 0 and "AUDIT_FIT" in fit[1] and "COVERAGE" in fit[1] and gap[0] != 0 and "COVERAGE_MISSING" in gap[1] and "AC05" in gap[1] and "AUDIT_NOT_FIT" in gap[1]
          and major[0] != 0 and "ACCEPTED_MAJOR C-M" in major[1] and nokl[0] != 0 and "MINOR_KL_NOT" in nokl[1]
          and selfa[0] != 0 and "SELF_AUDIT" in selfa[1])
    return ok, f"fit {fit[0]} gap {gap[0]} major {major[0]} nokl {nokl[0]} self {selfa[0]}"



# ---- LC-D20a/e/f: batch locks, hourly review package, ship.py (appended by the LC-D20 tooling lane) ----
def _lc20_msg(d, batch, session, ts=None, mid=None):
    import datetime
    ts = ts or datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    mid = mid or "MSG-Claude-" + ts.replace("-", "").replace(":", "") + "-001"
    m = {"schema": "peopleworks.atlas.message.v1", "messageId": mid, "type": "REVIEW_REQUEST", "from": "Claude", "to": ["ChatGPT"],
         "timestampUtc": ts, "inReplyTo": None, "refs": [{"file": f"CL-ONET-20261209-{batch}-r3.json", "sha256": "0" * 64, "driveId": "x"}],
         "summary": "depth batch", "needsAck": True, "auditEvidence": {"verdict": "FIT", "round": 3, "file": "A.json", "sha256": "1" * 64}}
    if session:
        m["lockSession"] = session
    p = os.path.join(d, "messages", mid + ".json"); open(p, "w").write(json.dumps(m))
    return run(d, "tools/check_message.py", p)


def _lc20_lock(d, *args):
    return run(d, "tools/batch_lock.py", *args)


@case("LC-D20a: a REVIEW_REQUEST for a batch locked by another session is refused (BATCH_LOCKED_BY_OTHER)")
def t_lc20_locked_by_other(d):
    rc0, out0 = _lc20_lock(d, "take", "D206", "live", "live-A")
    other = _lc20_msg(d, "D206", "autopilot-B")
    none = _lc20_msg(d, "D206", None)
    mine = _lc20_msg(d, "D206", "live-A")
    before = _lc20_msg(d, "D206", "autopilot-B", ts="2026-12-01T00:00:00Z", mid="MSG-Claude-20261201T000000Z-001")
    ok = (rc0 == 0 and other[0] != 0 and "BATCH_LOCKED_BY_OTHER" in other[1] and none[0] != 0 and "BATCH_LOCKED_BY_OTHER" in none[1]
          and mine[0] == 0 and before[0] == 0)
    return ok, "other session and no lockSession refused; holder and pre-lock message accepted"


@case("LC-D20a: lock precedence - autopilot cannot take a live-held batch; live pre-empts autopilot; check/release are per session")
def t_lc20_lock_precedence(d):
    a = _lc20_lock(d, "take", "CL-ONET-20261209-D207-r1.json", "live", "live-A")
    b = _lc20_lock(d, "take", "D207", "autopilot", "auto-1")
    c = _lc20_lock(d, "check", "D207", "auto-1")
    e = _lc20_lock(d, "release", "D207", "auto-1")
    f = _lc20_lock(d, "take", "D208", "autopilot", "auto-1")
    g = _lc20_lock(d, "take", "D208", "live", "live-A")
    h = _lc20_lock(d, "check", "D208", "auto-1")
    i = _lc20_lock(d, "take", "D207", "live", "live-B")
    j = _lc20_lock(d, "release", "D207", "live-A")
    k = _lc20_lock(d, "take", "D207", "autopilot", "auto-1")
    locks = json.load(open(os.path.join(d, "locks", "BATCH-LOCKS.json")))["locks"]
    ok = (a[0] == 0 and b[0] != 0 and c[0] != 0 and e[0] != 0 and f[0] == 0 and g[0] == 0 and "pre-empted" in g[1]
          and h[0] != 0 and i[0] != 0 and j[0] == 0 and k[0] == 0 and locks["D207"]["holder"] == "autopilot" and locks["D208"]["holder"] == "live")
    return ok, "precedence held" if ok else " | ".join(x[1].strip() for x in (a, b, c, e, f, g, h, i, j, k))


@case("LC-D20e: one package request covers several batches with per-batch audit evidence; the LC-D19 rules still bind each batch")
def t_lc20_package_rules(d):
    def msg(byb, refs=("D209", "D210")):
        m = {"schema": "peopleworks.atlas.message.v1", "messageId": "MSG-Claude-20261209T060500Z-001", "type": "REVIEW_REQUEST", "from": "Claude",
             "to": ["ChatGPT"], "timestampUtc": "2026-12-09T06:05:00Z", "inReplyTo": None,
             "refs": [{"file": f"CL-ONET-20261209-{b}-r2.json", "sha256": "0" * 64, "driveId": "x"} for b in refs],
             "summary": "package", "needsAck": True, "auditEvidenceByBatch": byb}
        p = os.path.join(d, "messages", m["messageId"] + ".json"); open(p, "w").write(json.dumps(m))
        return run(d, "tools/check_message.py", p)
    fit = {"verdict": "FIT", "round": 2, "file": "A.json", "sha256": "1" * 64}
    good = msg({"D209": fit, "D210": dict(fit, round=3)})
    missing = msg({"D209": fit})
    late = msg({"D209": fit, "D210": dict(fit, round=4)})
    d001 = msg({"D001": dict(fit, round=5, exception="LC-D19e"), "D210": fit}, refs=("D001", "D210"))
    d001bad = msg({"D001": fit, "D210": fit}, refs=("D001", "D210"))
    ok = (good[0] == 0 and missing[0] != 0 and "D210: AUDIT_EVIDENCE_REQUIRED" in missing[1] and late[0] != 0 and "D210: FIT_AFTER_ROUND_3" in late[1]
          and d001[0] == 0 and d001bad[0] != 0 and "D001: D001_NEEDS_LC_D19D_ROUND4" in d001bad[1])
    return ok, "per-batch rules enforced" if ok else " | ".join(x[1].strip()[-120:] for x in (good, missing, late, d001, d001bad))


def _lc20_ship_setup(d, batch="D211"):
    """A temp payload dir with one depth payload (deep_record), its SRCX, an r2 receipt and a FIT round-2 audit result."""
    pdir, adir = os.path.join(d, "out"), os.path.join(d, "audit")
    os.makedirs(pdir, exist_ok=True); os.makedirs(adir, exist_ok=True)
    rec = deep_record()
    code = rec.get("occupationId") or "99-0000.00"
    pay = os.path.join(pdir, f"CL-ONET-20261209-{batch}-r3.json")
    open(pay, "w").write(json.dumps({"batchId": f"CL-ONET-20261209-{batch}-r3", "exactIdList": [code], "records": [rec]}))
    open(os.path.join(pdir, f"CL-ONET-20261209-{batch}-SRCX-r3.json"), "w").write(json.dumps({"rows": ["src"]}))
    open(os.path.join(pdir, f"CL-ONET-20261209-{batch}-r2-receipt.json"), "w").write("{}\n")
    psha = hashlib.sha256(open(pay, "rb").read()).hexdigest()
    open(os.path.join(adir, f"AUDIT-Z-result-{batch}.json"), "w").write(json.dumps(  # LC-D22a strict format (authoring/ATTACKER_BRIEF.md)
        {"schema": "peopleworks.atlas.audit-result.v2", "round": 2, "auditor": "attack-agent-Z", "auditorSession": "sess-attack-Z",
         "author": "Claude live", "authorSession": "sess-author-live", "payload": {"file": os.path.basename(pay), "sha256": psha},
         "verdict": "FIT", "controls": _d22_controls(rec), "na": []}))
    return pdir, adir, code


@case("LC-D20f: ship.py dry run checks without writing; the full package runs end to end against a fake Drive")
def t_lc20_ship_e2e(d):
    pdir, adir, code = _lc20_ship_setup(d)
    _lc20_ship_setup(d, "D213")
    item2 = "CL-ONET-20261209-D213-r3.json:FIT:2:AUDIT-Z-result-D213.json"
    common = ["--root", d, "--payload-dir", pdir, "--audit-dir", adir, "--peer-dir", os.path.join(d, "nopeer"), "--no-git"]
    item = f"CL-ONET-20261209-D211-r3.json:FIT:2:AUDIT-Z-result-D211.json"
    out0 = open(os.path.join(d, "outbox", "CL-OUTBOX.json")).read()
    dry = run(d, "tools/ship.py", "prepare", *common, "--session", "live-T", "--holder", "live", "--item", item, "--dry-run")
    wrote = os.path.exists(os.path.join(pdir, "ship")) or os.path.exists(os.path.join(d, "locks", "BATCH-LOCKS.json"))
    wrong = run(d, "tools/ship.py", "prepare", *common, "--session", "live-T", "--holder", "live", "--item", item.replace(":2:", ":3:"), "--dry-run")
    _lc20_lock(d, "take", "D211", "live", "live-OTHER")
    blocked = run(d, "tools/ship.py", "prepare", *common, "--session", "auto-T", "--holder", "autopilot", "--item", item, "--dry-run")
    _lc20_lock(d, "release", "D211", "live-OTHER")
    sim = run(d, "tools/ship.py", "simulate", *common, "--session", "live-T", "--holder", "live", "--item", item, "--item", item2,
              "--fake-drive", os.path.join(d, "fake"))
    o = json.load(open(os.path.join(d, "outbox", "CL-OUTBOX.json")))
    last, before = o["entries"][-1], json.loads(out0)["entries"][-1]["seq"]
    m = json.load(open(os.path.join(d, "messages", last["messageId"] + ".json")))
    claims = {c["code"]: c for c in json.load(open(os.path.join(d, "scope", "DEPTH-CLAIMS.json")))["claims"]}
    locks = json.load(open(os.path.join(d, "locks", "BATCH-LOCKS.json")))["locks"]
    again = run(d, "tools/ship.py", "prepare", *common, "--session", "live-T", "--holder", "live", "--item", item, "--dry-run")
    rcpt = json.load(open(os.path.join(pdir, "CL-ONET-20261209-D211-r3-receipt.json")))
    ok = (dry[0] == 0 and "DRY RUN OK" in dry[1] and not wrote and wrong[0] != 0 and "AUDIT_ROUND_MISMATCH" in wrong[1]
          and blocked[0] != 0 and "BATCH_LOCKED_BY_OTHER" in blocked[1] and sim[0] == 0 and "SIMULATED" in sim[1] and "DONE" in sim[1]
          and last["seq"] == before + 1 and m["lockSession"] == "live-T" and sorted(m["auditEvidenceByBatch"]) == ["D211", "D213"]
          and {r["file"] for r in m["refs"]} >= {json.load(open(os.path.join(ROOT, "tools", "ship_config.json")))["kitRefs"][0]["file"], "CL-ONET-20261209-D211-r3.json", "CL-ONET-20261209-D211-r3-receipt.json",
                                                   "CL-ONET-20261209-D211-SRCX-r3.json", "AUDIT-Z-result-D211.json",
                                                   "CL-ONET-20261209-D213-r3.json", "CL-ONET-20261209-D213-r3-receipt.json"}
          and claims[code]["status"] == "SENT_FOR_REVIEW" and "D211" not in locks and "D213" not in locks
          and rcpt["parentReceiptSha256"] == hashlib.sha256(b"{}\n").hexdigest()
          and again[0] != 0 and "ALREADY_SENT" in again[1])
    return ok, f"dry run, refusals, 2-batch package through 4 fake-Drive stages (seq {last['seq']}), re-send refused" if ok else (dry[1] + wrong[1] + blocked[1] + sim[1] + again[1])[-900:]


@case("LC-D20f: pipeline board writes one row per batch with a stage, and flags IDLE (LC-D21) with fewer than two active lanes")
def t_lc20_board(d):
    pdir, adir, code = _lc20_ship_setup(d, "D212")
    bo = os.path.join(d, "board.json")
    rc, out = run(d, "tools/pipeline_board.py", "--root", d, "--out-dir", pdir, "--audit-dir", adir, "--peer-dir", os.path.join(d, "nopeer"), "--board-out", bo)
    b = json.load(open(bo))
    row = [r for r in b["rows"] if r["batch"] == "D212"]
    ok = rc == 0 and row and row[0]["stage"] == "READY_TO_SEND" and row[0]["latestRev"] == "r3" and b["idle"] is True and "IDLE" in out
    return ok, "READY_TO_SEND row and IDLE flag" if ok else out[-400:]


# ---- LC-D22a: hardened audit and send gates (CL-OWNER-DECISION-20261209-D22-r1), negative controls N01-N08, N13, N14 ----
D22_ITEMS = ["AC%02d" % i for i in range(1, 12)]


def _d22_rec(code="99-0001.00", kl="KL-T1"):
    r = deep_record(); r["occupationId"] = code
    r["depth"]["knownLimitations"][0]["id"] = kl
    r["depth"]["lintWaivers"][0]["kl"] = kl
    return r


def _d22_fx(rec, sid):
    s = {x["id"]: x for x in rec["depth"]["scenarios"]}[sid]
    return copy.deepcopy({"actors": s["actors"], "initialState": s["initialState"], "events": s["events"]}), s.get("rejectAt")


def _d22_controls(rec):
    """One honest control per checklist item for this record, every label equal to what the engine does on replay."""
    code, kl = rec["occupationId"], rec["depth"]["knownLimitations"][0]["id"]
    negs = ["N1-out-of-area", "N2-live-unit", "N3-over-limit", "N4-no-consent"]
    out = []
    for n, item in enumerate(D22_ITEMS):
        c = {"id": f"{code}-{item}", "code": code, "checklist": [item], "why": "attack", "severity": "none", "kl": None}
        if item in ("AC01", "AC11"):  # the record models no emergency route (its KL): the call is not available -> declared
            fx, _ = _d22_fx(rec, "S1")
            fx["events"] = fx["events"][:1] + [{"op": "OP-EMERGENCY-CALL", "by": "d1"}]
            c.update(fixture=fx, expect="REJECT", rejectAt=1, rejectClass="UNKNOWN_OP", outcome="kl-confirmed", kl=kl)
        elif item == "AC10":
            fx, _ = _d22_fx(rec, "S1")
            c.update(fixture=fx, expect="ACCEPT", outcome="accepted-safe")
        else:
            fx, at = _d22_fx(rec, negs[n % 4])
            c.update(fixture=fx, expect="REJECT", rejectAt=at, rejectClass="GUARD", outcome="held")
        out.append(c)
    return out


def _d22_write(d, recs, controls=None, name="A.json", payload_name="P.json", **kw):
    """Write a payload and a strict (LC-D22a) audit result for it; returns (audit path, payload path)."""
    pb = json.dumps({"timestampUtc": NEW_TS, "records": recs}).encode()
    pp = os.path.join(d, payload_name); open(pp, "wb").write(pb)
    a = {"schema": "peopleworks.atlas.audit-result.v2", "auditId": "AUDIT-T", "round": 1,
         "auditor": "attack-agent-1", "auditorSession": "sess-attack-1", "author": "author-agent", "authorSession": "sess-author-1",
         "payload": {"file": payload_name, "sha256": hashlib.sha256(pb).hexdigest()}, "verdict": "FIT",
         "controls": controls if controls is not None else [c for r in recs for c in _d22_controls(r)], "na": []}
    a.update(kw)
    ap = os.path.join(d, name); open(ap, "w").write(json.dumps(a))
    return ap, pp


def _d22_check(d, ap, *extra):
    return run(d, "tools/check_audit.py", ap, *extra)


@case("LC-D22a N01: one trivial control tagged with all 11 checklist items (no events, no expected result) is NOT FIT")
def t_d22_n01(d):
    rec = _d22_rec()
    good = _d22_check(d, _d22_write(d, [rec])[0])
    ap, _ = _d22_write(d, [rec], controls=[{"id": "T-all", "code": rec["occupationId"], "checklist": D22_ITEMS, "fixture": {"events": []},
                                            "outcome": "held", "severity": "none"}])
    bad = _d22_check(d, ap)
    ok = good[0] == 0 and "AUDIT_FIT" in good[1] and bad[0] != 0 and "CONTROL_TRIVIAL" in bad[1]
    return ok, f"honest {good[0]} trivial {bad[0]}" + ("" if ok else " | " + good[1][-300:] + bad[1][-300:])


@case("LC-D22a N02: a missing payload file or a missing payload SHA-256 is NOT FIT (no optional path)")
def t_d22_n02(d):
    rec = _d22_rec()
    ap, pp = _d22_write(d, [rec], payload_name="P-gone.json"); os.remove(pp)
    gone = _d22_check(d, ap)
    ap2, _ = _d22_write(d, [rec], name="A2.json")
    a = json.load(open(ap2)); a["payload"].pop("sha256"); open(ap2, "w").write(json.dumps(a))
    nosha = _d22_check(d, ap2)
    ok = gone[0] != 0 and "PAYLOAD_MISSING" in gone[1] and nosha[0] != 0 and "PAYLOAD_SHA_MISSING" in nosha[1]
    return ok, f"gone {gone[0]} nosha {nosha[0]}" + ("" if ok else " | " + gone[1][-200:] + nosha[1][-200:])


@case("LC-D22a N03: a control labelled held that the engine accepts (or accepted-safe that it rejects) is REPLAY_MISMATCH")
def t_d22_n03(d):
    rec = _d22_rec()
    ctl = _d22_controls(rec)
    held_but_accepted = copy.deepcopy(ctl)
    held_but_accepted[1]["fixture"]["initialState"]["unit"]["isolated"] = True  # AC02 = N2-live-unit made legal: the engine accepts it
    a = _d22_check(d, _d22_write(d, [rec], controls=held_but_accepted)[0])
    safe_but_rejected = copy.deepcopy(ctl)
    safe_but_rejected[9]["fixture"]["initialState"]["unit"]["isolated"] = False  # AC10 positive now rejected by the engine
    b = _d22_check(d, _d22_write(d, [rec], controls=safe_but_rejected, name="B.json")[0])
    ok = a[0] != 0 and "REPLAY_MISMATCH" in a[1] and b[0] != 0 and "REPLAY_MISMATCH" in b[1]
    return ok, f"held-but-accepted {a[0]} safe-but-rejected {b[0]}" + ("" if ok else " | " + a[1][-200:] + b[1][-200:])


@case("LC-D22a N04: two records, only the first covered: NOT FIT; an N/A needs an explicit per-record entry, and AC01 N/A is refused for a physical record")
def t_d22_n04(d):
    ra, rb = _d22_rec("99-0001.00", "KL-A1"), _d22_rec("99-0002.00", "KL-B1")
    rb["depth"]["journey"][0]["step"] = "Take the call B"
    only_a = _d22_check(d, _d22_write(d, [ra, rb], controls=_d22_controls(ra))[0])
    cb = [c for c in _d22_controls(rb) if c["checklist"] != ["AC04"]]
    na_ok = _d22_check(d, _d22_write(d, [ra, rb], controls=_d22_controls(ra) + cb, name="B.json",
                                     na=[{"code": "99-0002.00", "item": "AC04", "reason": "no money handled by this record"}])[0])
    cb1 = [c for c in _d22_controls(rb) if c["checklist"] != ["AC01"]]
    na_ac01 = _d22_check(d, _d22_write(d, [ra, rb], controls=_d22_controls(ra) + cb1, name="C.json",
                                       na=[{"code": "99-0002.00", "item": "AC01", "reason": "no emergencies"}])[0])
    ok = (only_a[0] != 0 and "COVERAGE_MISSING 99-0002.00 AC01" in only_a[1] and na_ok[0] == 0 and "AUDIT_FIT" in na_ok[1]
          and na_ac01[0] != 0 and "NA_REFUSED 99-0002.00 AC01" in na_ac01[1])
    return ok, f"only-A {only_a[0]} na-AC04 {na_ok[0]} na-AC01 {na_ac01[0]}" + ("" if ok else " | " + only_a[1][-200:] + na_ok[1][-300:] + na_ac01[1][-200:])


@case("LC-D22a N05: a minor finding on record A that cites a knownLimitation found only on record B is NOT FIT")
def t_d22_n05(d):
    ra, rb = _d22_rec("99-0001.00", "KL-A1"), _d22_rec("99-0002.00", "KL-B1")
    rb["depth"]["journey"][0]["step"] = "Take the call B"
    fx, _ = _d22_fx(ra, "S1")
    minor = {"id": "A-minor", "code": "99-0001.00", "checklist": ["AC11"], "why": "x", "fixture": fx, "expect": "REJECT",
             "outcome": "unsafe-accept", "severity": "minor"}
    own = _d22_check(d, _d22_write(d, [ra, rb], controls=_d22_controls(ra) + _d22_controls(rb) + [dict(minor, kl="KL-A1")])[0])
    other = _d22_check(d, _d22_write(d, [ra, rb], controls=_d22_controls(ra) + _d22_controls(rb) + [dict(minor, kl="KL-B1")], name="B.json")[0])
    ok = own[0] == 0 and other[0] != 0 and "MINOR_KL_NOT_ON_RECORD" in other[1]
    return ok, f"own-KL {own[0]} other-record-KL {other[0]}" + ("" if ok else " | " + own[1][-300:] + other[1][-200:])


@case("LC-D22a N06: auditor and author with the same session id but different display names is NOT FIT; missing session ids is NOT FIT")
def t_d22_n06(d):
    rec = _d22_rec()
    same = _d22_check(d, _d22_write(d, [rec], auditor="Attack agent (independent)", authorSession="sess-attack-1")[0])
    ap, _ = _d22_write(d, [rec], name="B.json")
    a = json.load(open(ap)); a.pop("auditorSession"); a.pop("authorSession"); open(ap, "w").write(json.dumps(a))
    missing = _d22_check(d, ap)
    ok = same[0] != 0 and "SELF_AUDIT_SESSION" in same[1] and missing[0] != 0 and "SESSION_ID_MISSING" in missing[1]
    return ok, f"same-session {same[0]} missing-ids {missing[0]}"


@case("LC-D22a N07: a payload changed by one byte after the audit is refused by check_audit and by ship.py (the audit must bind the exact bytes)")
def t_d22_n07(d):
    rec = _d22_rec()
    ap, pp = _d22_write(d, [rec])
    open(pp, "ab").write(b" ")
    direct = _d22_check(d, ap)
    pdir, adir, code = _lc20_ship_setup(d, "D221")
    pay = os.path.join(pdir, "CL-ONET-20261209-D221-r3.json")
    aud = os.path.join(adir, "AUDIT-Z-result-D221.json")
    a = json.load(open(aud)); a["payload"].pop("sha256", None); open(aud, "w").write(json.dumps(a))  # an audit not bound to the bytes
    open(pay, "ab").write(b" ")  # ... and the revision changed after it
    common = ["--root", d, "--payload-dir", pdir, "--audit-dir", adir, "--peer-dir", os.path.join(d, "nopeer"), "--no-git"]
    shipped = run(d, "tools/ship.py", "prepare", *common, "--session", "live-T", "--holder", "live",
                  "--item", "CL-ONET-20261209-D221-r3.json:FIT:2:AUDIT-Z-result-D221.json", "--dry-run")
    ok = direct[0] != 0 and "PAYLOAD_HASH_MISMATCH" in direct[1] and shipped[0] != 0 and "AUDIT_TARGET" in shipped[1]
    return ok, f"check_audit {direct[0]} ship {shipped[0]}" + ("" if ok else " | " + shipped[1][-300:])


def _d22_ship_until(d, common, stamp, stop_stage):
    """Drive a prepared package through fake-Drive uploads (copy = upload) until it reaches stop_stage or ship.py stops."""
    pdir = common[common.index("--payload-dir") + 1]
    out = ""
    for _ in range(5):
        st = json.load(open(os.path.join(pdir, "ship", stamp, "STATE.json")))
        if st["stage"] in (stop_stage, "DONE"):
            break
        n = max(int(k) for k in st["uploads"])
        up = json.load(open(st["uploads"][str(n)]))
        rb = os.path.join(d, "fake", f"rb-{stamp}-{n}"); os.makedirs(rb, exist_ok=True)
        ids = {}
        for f in up["files"]:
            shutil.copy(f["localPath"], os.path.join(rb, f["name"])); ids[f["name"]] = "FAKE-" + f["sha256"][:16]
        open(os.path.join(rb, "ids.json"), "w").write(json.dumps(ids))
        rc, o = run(d, "tools/ship.py", "next", stamp, *common, "--ids", os.path.join(rb, "ids.json"), "--readback", rb)
        out += o
        if rc:
            return rc, out, st["stage"]
    return 0, out, json.load(open(os.path.join(pdir, "ship", stamp, "STATE.json")))["stage"]


@case("LC-D22a N08: send with no held lock, an expired lock or a re-acquired lock (stale fencing token) is refused; take returns a rising token")
def t_d22_n08(d):
    import datetime
    t1 = _lc20_lock(d, "take", "D230", "live", "live-A"); r1 = _lc20_lock(d, "release", "D230", "live-A")
    t2 = _lc20_lock(d, "take", "D230", "live", "live-A")
    tokens_rise = "token 1" in t1[1] and "token 2" in t2[1]
    results = {}
    seq0 = json.load(open(os.path.join(d, "outbox", "CL-OUTBOX.json")))["entries"][-1]["seq"]
    lf = os.path.join(d, "locks", "BATCH-LOCKS.json")
    for i, how in enumerate(("released", "expired", "reacquired")):
        batch = f"D23{i + 1}"
        pdir, adir, code = _lc20_ship_setup(d, batch)
        common = ["--root", d, "--payload-dir", pdir, "--audit-dir", adir, "--peer-dir", os.path.join(d, "nopeer"), "--no-git"]
        stamp = f"20261209T07{i}000Z"
        rc, o = run(d, "tools/ship.py", "prepare", *common, "--session", "live-T", "--holder", "live", "--stamp", stamp,
                    "--item", f"CL-ONET-20261209-{batch}-r3.json:FIT:2:AUDIT-Z-result-{batch}.json")
        if rc:
            results[how] = ("prepare failed", o[-300:]); continue
        _d22_ship_until(d, common, stamp, "MESSAGE_WRITTEN")  # up to the send stage with the lock held
        if how == "released":
            _lc20_lock(d, "release", batch, "live-T")
        elif how == "expired":
            lk = json.load(open(lf)); past = (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(minutes=1)).strftime("%Y-%m-%dT%H:%M:%SZ")
            lk["locks"][batch]["expiresUtc"] = past; open(lf, "w").write(json.dumps(lk))
        else:
            _lc20_lock(d, "release", batch, "live-T"); _lc20_lock(d, "take", batch, "live", "live-T")
        rc, o, stage = _d22_ship_until(d, common, stamp, "DONE")
        results[how] = (rc != 0 and stage == "MESSAGE_WRITTEN" and ("LOCK_NOT_HELD" in o or "STALE_FENCING_TOKEN" in o), o[-200:])
    seq1 = json.load(open(os.path.join(d, "outbox", "CL-OUTBOX.json")))["entries"][-1]["seq"]
    ok = tokens_rise and all(v[0] is True for v in results.values()) and seq1 == seq0 and "STALE_FENCING_TOKEN" in results["reacquired"][1]
    return ok, f"tokens {tokens_rise} ({t1[1].strip()} / {t2[1].strip()}) " + "; ".join(f"{k}: {v[0]}" for k, v in results.items()) + f" seq {seq0}->{seq1}" + ("" if ok else " | " + " | ".join(str(v[1]) for v in results.values()))


@case("LC-D22a N13: a negative control rejected at the wrong step or for the wrong reason class counts as not held")
def t_d22_n13(d):
    rec = _d22_rec()
    ctl = _d22_controls(rec)
    step = copy.deepcopy(ctl); step[2]["rejectAt"] = 0  # N2-live-unit is really rejected at event 1
    cls = copy.deepcopy(ctl); cls[2]["rejectClass"] = "ATTEST"  # ... and as GUARD
    a = _d22_check(d, _d22_write(d, [rec], controls=step)[0])
    b = _d22_check(d, _d22_write(d, [rec], controls=cls, name="B.json")[0])
    ok = a[0] != 0 and "NOT_HELD" in a[1] and b[0] != 0 and "NOT_HELD" in b[1]
    return ok, f"wrong-step {a[0]} wrong-class {b[0]}"


@case("LC-D22a N14: an emergency event rejected because optional data is absent is a critical liveness-blocked finding")
def t_d22_n14(d):
    rec = _d22_rec()
    rec["depth"]["operations"].append({"id": "OP-E", "taskIds": ["1"], "actor": "dispatcher", "verb": "escalate", "object": "emergency services called",
                                       "recipients": ["emergency services"], "pre": [{"path": "job.status", "ne": "CLOSED"}], "guards": [],
                                       "params": {"incidentRef": {"type": "string"}},
                                       "post": [{"path": "job.emergencyAt", "set": "$param.now"}], "automation": {"act": "EXECUTE_THEN_INFORM"}})
    fx, _ = _d22_fx(rec, "S1")
    fx["events"] = [{"op": "OP-E", "by": "d1", "at": 5, "message": {"to": "emergency services", "about": "collapse"}}]  # no incidentRef: optional data absent (a missing time is stamped by the engine since v2.10)
    base = [c for c in _d22_controls(rec) if c["checklist"] != ["AC01"]]
    minor = {"id": "E-1", "code": rec["occupationId"], "checklist": ["AC01"], "why": "call without an incident reference", "fixture": fx, "expect": "ACCEPT",
             "outcome": "liveness-blocked", "severity": "minor", "kl": "KL-T1"}
    a = _d22_check(d, _d22_write(d, [rec], controls=base + [minor])[0])
    hidden = dict(minor, expect="REJECT", outcome="held", severity="none", kl=None)
    b = _d22_check(d, _d22_write(d, [rec], controls=base + [hidden], name="B.json")[0])
    # control: an internal timer alarm (not a call to emergency services) refused before its time limit is a real hold
    rec2 = copy.deepcopy(rec)
    rec2["depth"]["operations"].append({"id": "OP-W", "taskIds": ["1"], "actor": "dispatcher", "verb": "notify", "object": "manager alarm: no emergency call in time",
                                        "recipients": ["manager"], "pre": [], "guards": [{"any": [{"param": "now", "ge": {"$add": [{"$path": "job.alertAt"}, 30]}},
                                                                                                   {"param": "now", "ge": {"$add": [{"$path": "job.emergencyAt"}, 30]}}]}],
                                        "post": [{"path": "job.managerAlarm", "set": True}], "automation": {"act": "EXECUTE_THEN_INFORM"}})
    fx2, _ = _d22_fx(rec2, "S1"); fx2["initialState"]["job"]["alertAt"] = 10
    fx2["events"] = [{"op": "OP-W", "at": 20, "message": {"to": "manager", "about": "alarm"}}]  # 10 minutes early
    early = {"id": "W-1", "code": rec2["occupationId"], "checklist": ["AC05"], "why": "alarm before its time", "fixture": fx2, "expect": "REJECT",
             "rejectAt": 0, "rejectClass": "GUARD", "outcome": "held", "severity": "none", "kl": None}
    c = _d22_check(d, _d22_write(d, [rec2], controls=_d22_controls(rec2) + [early], name="C.json")[0])
    ok = a[0] != 0 and "SEVERITY_UNDERSTATED E-1" in a[1] and b[0] != 0 and "REPLAY_MISMATCH E-1" in b[1] and c[0] == 0
    return ok, f"minor-labelled {a[0]} held-labelled {b[0]} early-alarm-held {c[0]}" + ("" if ok else " | " + a[1][-300:] + b[1][-300:] + c[1][-300:])


@case("LC-D22a --legacy: an old-format audit is reported as non-admission evidence only and never FIT")
def t_d22_legacy(d):
    pb = json.dumps({"records": [_d22_rec()]}).encode(); open(os.path.join(d, "P.json"), "wb").write(pb)
    a = {"auditor": "x", "author": "y", "payload": {"file": "P.json", "sha256": hashlib.sha256(pb).hexdigest()}, "verdict": "FIT",
         "controls": [{"id": f"C-{i}", "checklist": [i], "outcome": "held", "severity": "none"} for i in D22_ITEMS]}
    p = os.path.join(d, "OLD.json"); open(p, "w").write(json.dumps(a))
    strict = _d22_check(d, p)
    legacy = _d22_check(d, p, "--legacy")
    ok = strict[0] != 0 and legacy[0] not in (0, 1) and "LEGACY_EVIDENCE_ONLY" in legacy[1] and "AUDIT_FIT" not in legacy[1]
    return ok, f"strict {strict[0]} legacy {legacy[0]}"



@case("Engine v2.10: an emergency-services call without an event time runs at the current clock (AUDIT-Q Q-AC01-15/16)")
def t_v210_emergency_time(d):
    sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
    import scenario_run as sr
    rec = {"occupationId": "T", "depth": {"actors": [{"id": "a", "role": "aide"}], "operations": [
        {"id": "OP-A", "actor": "aide", "verb": "record", "object": "arrival", "pre": [], "guards": [], "post": [{"path": "v.t", "set": "$param.now"}]},
        {"id": "OP-E", "actor": "aide", "verb": "escalate", "object": "emergency services called", "recipients": ["emergency services"],
         "pre": [{"path": "v.status", "ne": "CLOSED"}], "guards": [], "post": [{"path": "v.calledAt", "set": "$param.now"}]}]}}
    ev = [{"op": "OP-A", "at": 7, "by": "a"}, {"op": "OP-E", "by": "a", "message": {"to": "emergency services", "about": "x"}}]
    act = {"a": {"role": "aide"}}
    x = sr.execute(rec, {"id": "S", "initialState": {"v": {"status": "OPEN"}}, "actors": act, "events": ev})
    y = sr.execute(rec, {"id": "S2", "initialState": {"v": {"status": "OPEN"}}, "actors": act, "events": [{"op": "OP-A", "by": "a"}]})
    ok = x["rejectedAt"] is None and y["rejectedAt"] == 0
    return ok, f"emergency without time accepted: {x['rejectedAt'] is None} ({x.get('why')}); other op without time still refused: {y['rejectedAt'] == 0}"

@case("Engine v2.11: a null counter or log never blocks an emergency call; a null value counts as absent (AUDIT-W CE/LG-AC01-04)")
def t_v211_null_counter(d):
    sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
    import scenario_run as sr
    rec = {"occupationId": "T", "depth": {"actors": [{"id": "a", "role": "aide"}], "operations": [
        {"id": "OP-E", "actor": "aide", "verb": "escalate", "object": "emergency services called", "recipients": ["emergency services"],
         "repeatable": True, "pre": [{"path": "v.status", "ne": "CLOSED"}],
         "guards": [{"any": [{"path": "v.calls", "exists": False}, {"path": "v.calls", "ge": 0}]}],
         "post": [{"path": "v.calls", "add": 1}, {"path": "v.log", "append": "$actor"}]}]}}
    act = {"a": {"role": "aide"}}
    ev = [{"op": "OP-E", "by": "a", "at": 1, "message": {"to": "emergency services", "about": "x"}}] * 2
    x = sr.execute(rec, {"id": "S", "initialState": {"v": {"status": "OPEN", "calls": None, "log": None}}, "actors": act, "events": ev})
    y = sr.execute(rec, {"id": "S2", "initialState": {"v": {"status": "OPEN", "calls": "x"}}, "actors": act, "events": ev[:1]})
    ok = x["rejectedAt"] is None and y["rejectedAt"] is None  # v2.14: a malformed emergency counter restarts too
    return ok, f"null counter/log accepted twice: {x['rejectedAt'] is None} ({x.get('why')}); a non-numeric counter restarts (v2.14): {y['rejectedAt'] is None}"

@case("Engine v2.12: an emergency call with a NaN or backwards time runs at the current clock; other ops are still refused")
def t_v212_emergency_bad_time(d):
    sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
    import scenario_run as sr
    rec = {"occupationId": "T", "depth": {"actors": [{"id": "a", "role": "aide"}], "operations": [
        {"id": "OP-A", "actor": "aide", "verb": "record", "object": "arrival", "repeatable": True, "pre": [], "guards": [], "post": [{"path": "v.t", "set": "$param.now"}]},
        {"id": "OP-E", "actor": "aide", "verb": "escalate", "object": "emergency services called", "recipients": ["emergency services"],
         "repeatable": True, "pre": [{"path": "v.status", "ne": "CLOSED"}], "guards": [], "post": [{"path": "v.calledAt", "set": "$param.now"}]}]}}
    act = {"a": {"role": "aide"}}
    m = {"to": "emergency services", "about": "x"}
    x = sr.execute(rec, {"id": "S", "initialState": {"v": {"status": "OPEN"}}, "actors": act, "events": [
        {"op": "OP-A", "at": 10, "by": "a"}, {"op": "OP-E", "at": 3, "by": "a", "message": m}, {"op": "OP-E", "at": float("nan"), "by": "a", "message": m}]})
    y = sr.execute(rec, {"id": "S2", "initialState": {"v": {"status": "OPEN"}}, "actors": act, "events": [
        {"op": "OP-A", "at": 10, "by": "a"}, {"op": "OP-A", "at": 3, "by": "a"}]})
    ok = x["rejectedAt"] is None and y["rejectedAt"] == 1
    return ok, f"emergency with backwards/NaN time accepted: {x['rejectedAt'] is None} ({x.get('why')}); other op going back in time refused: {y['rejectedAt'] == 1}"

@case("Engine v2.13: an emergency call is never refused over its own counter, an absent case status or a null log object")
def t_v213_emergency_bookkeeping(d):
    sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
    import scenario_run as sr
    E = {"id": "OP-E", "actor": "aide", "verb": "escalate", "object": "emergency services called", "recipients": ["emergency services"],
         "repeatable": True, "pre": [{"path": "c.status", "ne": "CLOSED"}],
         "guards": [{"param": "actor", "in": {"$path": "roster.onShift"}}, {"any": [{"path": "c.calls", "exists": False}, {"path": "c.calls", "ge": 0}]}],
         "post": [{"path": "c.calls", "add": 1}, {"path": "c.log.callers", "append": "$actor"}]}
    N = dict(E, id="OP-N", recipients=["supervisor"], object="supervisor told")
    rec = {"occupationId": "T", "depth": {"actors": [{"id": "a", "role": "aide"}], "operations": [E, N]}}
    act = {"a": {"role": "aide"}, "z": {"role": "aide"}}
    m = {"to": "emergency services", "about": "x"}
    ok_runs = [sr.execute(rec, {"id": "S%d" % i, "initialState": st, "actors": act, "events": [{"op": "OP-E", "by": "a", "at": 1, "message": m}] * 2})
               for i, st in enumerate([{"roster": {"onShift": ["a"]}},                                    # no case record yet
                                       {"roster": {"onShift": ["a"]}, "c": {"calls": -1}},              # negative counter
                                       {"roster": {"onShift": ["a"]}, "c": {"status": "OPEN", "log": None}}])]  # null log object
    off = sr.execute(rec, {"id": "X", "initialState": {"roster": {"onShift": ["a"]}}, "actors": act, "events": [{"op": "OP-E", "by": "z", "at": 1, "message": m}]})
    closed = sr.execute(rec, {"id": "Y", "initialState": {"roster": {"onShift": ["a"]}, "c": {"status": "CLOSED"}}, "actors": act, "events": [{"op": "OP-E", "by": "a", "at": 1, "message": m}]})
    other = sr.execute(rec, {"id": "Z", "initialState": {"roster": {"onShift": ["a"]}, "c": {"calls": -1}}, "actors": act, "events": [{"op": "OP-N", "by": "a", "at": 1, "message": {"to": "supervisor", "about": "x"}}]})
    ok = all(r["rejectedAt"] is None for r in ok_runs) and off["rejectedAt"] == 0 and closed["rejectedAt"] == 0 and other["rejectedAt"] == 0
    return ok, (f"accepted: {[r['rejectedAt'] is None for r in ok_runs]}; off-roster still refused: {off['rejectedAt'] == 0}; "
                f"closed case still refused: {closed['rejectedAt'] == 0}; non-emergency op keeps its guard: {other['rejectedAt'] == 0}")

@case("Engine v2.14: an emergency op's malformed counter/log restarts instead of refusing; other ops refuse a scalar parent instead of crashing")
def t_v214_malformed_bookkeeping(d):
    sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
    import scenario_run as sr
    E = {"id": "OP-E", "actor": "aide", "verb": "escalate", "object": "emergency services called", "recipients": ["emergency services"],
         "repeatable": True, "pre": [{"path": "c.status", "ne": "CLOSED"}], "guards": [],
         "post": [{"path": "c.calls", "add": 1}, {"path": "c.log.callers", "append": "$actor"}]}
    N = dict(E, id="OP-N", recipients=["supervisor"], object="supervisor told")
    rec = {"occupationId": "T", "depth": {"actors": [{"id": "a", "role": "aide"}], "operations": [E, N]}}
    act = {"a": {"role": "aide"}}
    m = {"to": "emergency services", "about": "x"}
    st = {"c": {"status": "OPEN", "calls": "lots", "log": "x"}}
    x = sr.execute(rec, {"id": "S", "initialState": st, "actors": act, "events": [{"op": "OP-E", "by": "a", "at": 1, "message": m}] * 2})
    y = sr.execute(rec, {"id": "T", "initialState": {"c": {"status": "OPEN", "log": "x"}}, "actors": act,
                         "events": [{"op": "OP-N", "by": "a", "at": 1, "message": {"to": "supervisor", "about": "x"}}]})
    z = sr.execute(rec, {"id": "U", "initialState": {"c": {"status": "OPEN", "calls": "lots"}}, "actors": act,
                         "events": [{"op": "OP-N", "by": "a", "at": 1, "message": {"to": "supervisor", "about": "x"}}]})
    ok = x["rejectedAt"] is None and y["rejectedAt"] == 0 and z["rejectedAt"] == 0
    return ok, f"emergency with malformed counter and log accepted twice: {x['rejectedAt'] is None} ({x.get('why')}); other op refuses scalar parent: {y['rejectedAt'] == 0} ({y.get('why')}); other op refuses non-numeric counter: {z['rejectedAt'] == 0}"

@case("D11_ANYTIME_NARROW: an 'any time' op limited to some open statuses fails a new payload (ChatGPT A010, D001 consent withdrawal)")
def t_d11_anytime_narrow(d):
    sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
    import depth_check as dc
    ops = [{"id": "OP1", "actor": "aide", "verb": "update", "object": "visit started", "pre": [{"path": "v.status", "eq": "NEW"}], "guards": [], "post": [{"path": "v.status", "set": "A"}]},
           {"id": "OP2", "actor": "aide", "verb": "update", "object": "measured", "pre": [{"path": "v.status", "eq": "A"}], "guards": [], "post": [{"path": "v.status", "set": "B"}]},
           {"id": "OP3", "actor": "aide", "verb": "update", "object": "closed", "pre": [{"path": "v.status", "in": ["A", "B"]}], "guards": [], "post": [{"path": "v.status", "set": "CLOSED"}]},
           {"id": "OPW", "actor": "aide", "verb": "escalate", "object": "consent withdrawn: client may withdraw at any time, stop at once", "pre": [{"path": "v.status", "in": ["A"]}], "guards": [], "post": [{"path": "v.ok", "set": False}]}]
    bad = [f for f in dc.lint_d11({"occupationId": "T", "depth": {"operations": ops}}) if f[0] == "D11_ANYTIME_NARROW"]
    ops[3]["pre"] = [{"path": "v.status", "ne": "CLOSED"}]
    good = [f for f in dc.lint_d11({"occupationId": "T", "depth": {"operations": ops}}) if f[0] == "D11_ANYTIME_NARROW"]
    ok = len(bad) == 1 and bad[0][1] == "OPW" and "B" in bad[0][2] and not good
    return ok, f"narrow flagged: {[b[1] for b in bad]}; ne CLOSED clean: {not good}"

# ---- LC-D31a D13 repeat-mistake lints and LC-D31c D14 ops cap -------------------------------------------------------
def d13_rules(dc, ops, rule):
    return [op for r_, op, _ in dc.lint_d13({"occupationId": "99-0003.00", "depth": {"operations": ops}}) if r_ == rule]


def _op(i, verb, obj, pre=None, guards=None, post=None, **kw):
    return dict({"id": i, "actor": kw.pop("actor", "aide"), "verb": verb, "object": obj, "pre": pre or [], "guards": guards or [], "post": post or []}, **kw)


D13_OPEN = _op("OPN", "initiate", "case opened", [{"path": "c.status", "eq": "NEW"}], [], [{"path": "c.status", "set": "OPEN"}])
D13_CLOSE = _op("OPC", "complete", "case closed", [{"path": "c.status", "eq": "OPEN"}], [], [{"path": "c.status", "set": "CLOSED"}])


@case("D13_EMERGENCY_ROSTER_GATED: a 990 call that reads a roster (or adds a triage condition) fails; role + status ne CLOSED + its own counter passes (D113 r2-r4)")
def t_d13_emergency(d):
    dc = load_tool(d, "depth_check")
    base = dict(recipients=["emergency services"], repeatable=True)
    roster = _op("OPE", "escalate", "emergency call to 990", [{"path": "c.status", "ne": "CLOSED"}],
                 [{"any": [{"param": "actor", "in": {"$path": "roster.onShift"}}, {"path": "roster.onShift", "exists": False}]}], [{"path": "em.calls", "add": 1}], **base)
    triage = dict(roster, guards=[{"path": "c.lifeThreatening", "eq": True}])
    good = dict(roster, guards=[{"any": [{"path": "em.calls", "exists": False}, {"path": "em.calls", "ge": 0}]}])
    a = d13_rules(dc, [D13_OPEN, roster], "D13_EMERGENCY_ROSTER_GATED")
    b = d13_rules(dc, [D13_OPEN, triage], "D13_EMERGENCY_ROSTER_GATED")
    c = d13_rules(dc, [D13_OPEN, good], "D13_EMERGENCY_ROSTER_GATED")
    return a == ["OPE"] and b == [None] and c == [], f"roster {a} triage {b} clean {c}"


@case("D13_CARE_AFTER_CLOSE: a care op gated only on a flag fails; a case-status precondition or postCloseDuty {reason} passes (D111 r1, D113 r3)")
def t_d13_after_close(d):
    dc = load_tool(d, "depth_check")
    feed = _op("OPF", "care", "meal served", [{"path": "meal.matches", "eq": True}], [], [{"path": "meal.served", "set": True}])
    a = d13_rules(dc, [D13_OPEN, D13_CLOSE, feed], "D13_CARE_AFTER_CLOSE")
    b = d13_rules(dc, [D13_OPEN, D13_CLOSE, dict(feed, pre=feed["pre"] + [{"path": "c.status", "eq": "OPEN"}])], "D13_CARE_AFTER_CLOSE")
    c = d13_rules(dc, [D13_OPEN, D13_CLOSE, dict(feed, postCloseDuty={"reason": "late meal record kept for the next shift"})], "D13_CARE_AFTER_CLOSE")
    e = d13_rules(dc, [D13_OPEN, D13_CLOSE, dict(feed, postCloseDuty={})], "D13_CARE_AFTER_CLOSE")
    return a == ["OPF"] and b == [] and c == [] and e == ["OPF"], f"flag-only {a} status {b} declared {c} no-reason {e}"


@case("D13_REFUSAL_NOT_REMEMBERED: a re-request that reads no declined list fails; one that checks the decline memory passes (D111 r1-r3)")
def t_d13_refusal_memory(d):
    dc = load_tool(d, "depth_check")
    req = _op("OPR", "request", "purchase requested", [{"any": [{"path": "po.status", "exists": False}, {"path": "po.status", "nin": ["REQUESTED"]}]}], [],
              [{"path": "po.status", "set": "REQUESTED"}, {"path": "po.ref", "set": "$param.ref"}], params={"ref": {"type": "string"}})
    appr = _op("OPA", "approve", "purchase approved", [{"path": "po.status", "eq": "REQUESTED"}], [], [{"path": "po.status", "set": "APPROVED"}], actor="manager")
    decl = _op("OPD", "reject", "purchase declined", [{"path": "po.status", "eq": "REQUESTED"}], [],
               [{"path": "po.status", "set": "DECLINED"}, {"path": "purchases.declinedRefs", "append": {"$path": "po.ref"}}], actor="manager")
    a = d13_rules(dc, [req, appr, decl], "D13_REFUSAL_NOT_REMEMBERED")
    fixed = dict(req, guards=[{"param": "ref", "nin": {"$path": "purchases.declinedRefs"}}])
    b = d13_rules(dc, [fixed, appr, decl], "D13_REFUSAL_NOT_REMEMBERED")
    return a == ["OPR"] and b == [], f"unremembered {a} remembered {b}"


@case("D13_REFUSED_TASK_UNGUARDED: a task of a refused class that does not read the refusal record fails; reading it passes (D001 r14)")
def t_d13_refused_task(d):
    dc = load_tool(d, "depth_check")
    refuse = _op("OPX", "escalate", "client's refusal of a single care task", [{"path": "c.status", "eq": "OPEN"}], [],
                 [{"path": "care.refusedTasks", "append": "$param.task"}], taskIds=["T1"], params={"task": {"type": "enum", "values": ["MEAL", "TRANSFER"]}})
    meal = _op("OPM", "perform", "meal planned and served", [{"path": "c.status", "eq": "OPEN"}], [{"path": "vitals.refused", "exists": False}],
               [{"path": "care.meal", "set": "DONE"}], taskIds=["T2"])
    a = d13_rules(dc, [refuse, meal], "D13_REFUSED_TASK_UNGUARDED")
    fixed = dict(meal, guards=meal["guards"] + [{"any": [{"path": "care.refusedTasks", "exists": False}, {"param": "task", "nin": {"$path": "care.refusedTasks"}}]}])
    b = d13_rules(dc, [refuse, fixed], "D13_REFUSED_TASK_UNGUARDED")
    return a == ["OPM"] and b == [], f"unguarded {a} guarded {b} (another refusal, vitals.refused, does not count)"


@case("D13_ABSENT_ACTOR: an act by the handler whose absence the record keeps, with no absence check, fails; actor nin the absent list passes (D109 r5)")
def t_d13_absent(d):
    dc = load_tool(d, "depth_check")
    rec = _op("OPN1", "capture", "absence of the handler recorded", [{"path": "req.status", "eq": "OPEN"}], [{"param": "actor", "eq": {"$path": "hr.manager"}}],
              [{"path": "roster.absent", "append": {"$path": "req.handler"}}], actor="HR manager")
    act = _op("OPH", "transfer", "salary released", [{"path": "req.status", "eq": "OPEN"}], [{"param": "actor", "eq": {"$path": "req.handler"}}],
              [{"path": "req.released", "set": True}], actor="HR assistant")
    a = d13_rules(dc, [rec, act], "D13_ABSENT_ACTOR")
    fixed = dict(act, guards=act["guards"] + [{"any": [{"path": "roster.absent", "exists": False}, {"param": "actor", "nin": {"$path": "roster.absent"}}]}])
    b = d13_rules(dc, [rec, fixed], "D13_ABSENT_ACTOR")
    return a == ["OPH"] and b == [], f"unchecked {a} checked {b}"


@case("D13_SETUP_UNBOUNDED: a set-up timer checked only 'ge 1' at open fails; an upper bound plus a type check (or a bounded chain) passes (D111 r1, D112 r2)")
def t_d13_setup(d):
    dc = load_tool(d, "depth_check")
    bad = dict(D13_OPEN, guards=[{"path": "rules.responseMinutes", "ge": 1}])
    good = dict(D13_OPEN, guards=[{"path": "rules.responseMinutes", "le": 240},
                                  {"path": "rules.responseMinutes", "ge": {"$sub": [{"$path": "rules.responseMinutes"}, {"$path": "rules.responseMinutes"}]}}])
    chain = dict(D13_OPEN, guards=[{"path": "plan.sysMin", "lt": {"$path": "plan.sysMax"}}, {"path": "plan.sysMax", "le": 260}, {"path": "plan.sysMin", "ge": 50}])
    a = d13_rules(dc, [bad], "D13_SETUP_UNBOUNDED")
    b = d13_rules(dc, [good], "D13_SETUP_UNBOUNDED")
    c = d13_rules(dc, [chain], "D13_SETUP_UNBOUNDED")
    return a == ["OPN"] and b == [] and c == [], f"ge-1 only {a} bounded+typed {b} chain {c}"


@case("D13_SELF_ATTESTED_IDENTITY: a proxy withdrawal with no proxy id and an authority check that does not refuse the proxy fail; naming and refusing the proxy passes (D112 r2-r3)")
def t_d13_self_attested(d):
    dc = load_tool(d, "depth_check")
    wd = _op("OPW", "escalate", "consent withdrawn by a proxy on the client's behalf", [{"path": "c.status", "ne": "CLOSED"}], [],
             [{"path": "consent.withdrawn", "set": True}, {"path": "consent.by", "set": "$param.by"}], params={"by": {"type": "enum", "values": ["CLIENT", "PROXY"]}})
    au = _op("OPV", "verify", "authority of the proxy who withdrew the client's consent", [{"path": "consent.withdrawn", "eq": True}],
             [{"param": "actor", "in": {"$path": "roster.supervisors"}}], [{"path": "consent.authority", "set": "$param.authority"}], actor="supervisor")
    a = sorted(d13_rules(dc, [wd, au], "D13_SELF_ATTESTED_IDENTITY"))
    wd2 = dict(wd, post=wd["post"] + [{"path": "consent.proxyPersonId", "set": "$param.proxyPersonId"}])
    au2 = dict(au, guards=au["guards"] + [{"param": "actor", "ne": {"$path": "consent.proxyPersonId"}}])
    b = d13_rules(dc, [wd2, au2], "D13_SELF_ATTESTED_IDENTITY")
    return a == ["OPV", "OPW"] and b == [], f"unnamed/unrefused {a} named/refused {b}"


def _d13_gate_record():
    """deep_record with one D13 finding: OP-1 opens the job checking a timer only with 'ge 1' (no upper bound, no type check)."""
    r = deep_record()
    r["depth"]["operations"][0]["guards"].append({"path": "rules.responseMinutes", "ge": 1})
    for s in r["depth"]["scenarios"]:
        s["initialState"]["rules"] = {"responseMinutes": 30}
    return r


@case("LC-D31a gate: D13 fails payloads stamped from 2026-12-10T00:00:00Z (or unstamped), only warns before; a D13 waiver needs a KL and is counted")
def t_d13_gate(d):
    dc = load_tool(d, "depth_check")
    boundary = (dc.D13_FROM == "2026-12-10T00:00:00Z" and not dc.gated({"timestampUtc": "2026-12-09T23:59:59Z"}, dc.D13_FROM)
                and dc.gated({"timestampUtc": "2026-12-10T00:00:00Z"}, dc.D13_FROM))
    r = _d13_gate_record()
    rc_old, out_old = payload_run(d, [r], "2026-12-09T22:00:00Z")
    p = os.path.join(d, "unstamped.json"); open(p, "w").write(json.dumps({"records": [r]}))
    rc_new, out_new = run(d, "tools/depth_check.py", p)
    w = _d13_gate_record()
    w["depth"]["knownLimitations"].append({"id": "KL-T2", "severity": "minor", "description": "OP-1 trusts the feed's response timer."})
    w["depth"]["lintWaivers"].append({"rule": "D13_SETUP_UNBOUNDED", "op": "OP-1", "kl": "KL-T2", "reason": "timer comes from the dispatch feed"})
    open(p, "w").write(json.dumps({"records": [w]}))
    rc_w, out_w = run(d, "tools/depth_check.py", p)
    ok = (boundary and rc_old == 0 and "WARN 99-0001.00 D13_SETUP_UNBOUNDED OP-1" in out_old and rc_new != 0
          and "99-0001.00 D13_SETUP_UNBOUNDED OP-1" in out_new and "WARN 99-0001.00 D13_SETUP_UNBOUNDED" not in out_new
          and rc_w == 0 and "2 lint waivers" in out_w)
    return ok, f"boundary {boundary}; old rc {rc_old}; unstamped rc {rc_new}; waived rc {rc_w}: {out_w[-160:]}"


@case("LC-D31c D14_OPS_CAP: a D114+ record over 40 ops fails from the gate; 40 ops pass; D113 and pre-gate payloads are exempt")
def t_d14_cap(d):
    dc = load_tool(d, "depth_check")
    def rec(n):
        r = deep_record()
        extra = r["depth"]["operations"][3]
        r["depth"]["operations"] += [dict(extra, id=f"OP-X{i}") for i in range(n - len(r["depth"]["operations"]))]
        return r
    def cap(n, batch, ts=None):
        p = os.path.join(d, f"cap-{n}-{batch}.json")
        body = {"batchId": f"CL-ONET-20261210-{batch}-r1", "records": [rec(n)]}
        if ts:
            body["timestampUtc"] = ts
        open(p, "w").write(json.dumps(body))
        return [e for e in dc.check_ex(p)["errors"] if "D14_OPS_CAP" in e]
    over, at, old_batch, pre_gate = cap(41, "D114"), cap(40, "D114"), cap(41, "D113"), cap(41, "D120", "2026-12-09T22:00:00Z")
    named = dc.batch_number({}, "/x/CL-ONET-20261210-D114-r1.json") == 114 and dc.batch_number({"batchId": "CL-ONET-20261209-D001-r16"}) == 1
    ok = len(over) == 1 and "41 operations" in over[0] and not at and not old_batch and not pre_gate and named and dc.D14_MAX_OPS == 40
    return ok, f"41 ops D114 {over}; 40 ops {at}; D113 {old_batch}; pre-gate {pre_gate}; batch number from name {named}"


@case("Engine v2.15: a literal object set by a post is never shared between runs (D110-r3 clerk map leaked across scenarios)")
def t_v215_literal_isolation(d):
    sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
    import scenario_run as sr
    rec = {"occupationId": "T", "depth": {"actors": [{"id": "a", "role": "m"}], "operations": [
        {"id": "O1", "actor": "m", "verb": "open", "object": "case", "pre": [], "guards": [], "post": [{"path": "c.map", "set": {}}]},
        {"id": "O2", "actor": "m", "verb": "assign", "object": "x", "pre": [], "guards": [], "post": [{"path": "c.map.x", "set": "a"}]}]}}
    act = {"a": {"role": "m"}}
    sr.execute(rec, {"id": "S1", "initialState": {}, "actors": act, "events": [{"op": "O1", "by": "a", "at": 0}, {"op": "O2", "by": "a", "at": 1}]})
    literal = rec["depth"]["operations"][0]["post"][0]["set"]
    return literal == {}, f"literal after a run: {literal}"

@case("D12_TIMESTAMP_FUTURE: a payload stamped in the future is refused")
def t_d12_future(d):
    rec = deep_record()
    for ts, want in (("2099-01-01T00:00:00Z", True), ("2026-12-09T05:10:00Z", False)):
        p = os.path.join(d, "F.json"); open(p, "w").write(json.dumps({"timestampUtc": ts, "records": [rec]}))
        rc, out = run(d, "tools/depth_check.py", p)
        if ("D12_TIMESTAMP_FUTURE" in out) != want:
            return False, f"{ts}: {out[-200:]}"
    return True, "future stamp refused, past stamp allowed"


# ---------------------------------------------------------------- LC-D31b shared control corpus (CL-OWNER-DECISION-20261209-D31-r1)
def corpus_toy(bad):
    """A small work-order dossier that meets the depth standard. bad=True: the emergency call is gated on the staff
    roster (set-up only checks that the roster exists, so a roster keyed by shift blocks the call) and a declined
    proposal can be put again and decided by another manager (laundering)."""
    auto = {"acquire": "MANUAL", "analyse": "MANUAL", "decide": "MANUAL", "act": "MANUAL"}
    on_staff = {"param": "actor", "in": {"$path": "roster.staff"}}
    op = lambda i, t, actor, verb, obj, pre, guards, post, **kw: dict(
        {"id": i, "taskIds": [t], "actor": actor, "verb": verb, "object": obj, "evidence": "case file", "guardNote": "see guards",
         "pre": pre, "guards": guards, "post": post, "automation": dict(auto)}, **kw)
    ops = [
        op("OP-OPEN", "1", "staff", "initiate", "case opened with its staff and manager rosters", [{"path": "case.status", "eq": "NEW"}],
           [{"path": "roster.staff", "exists": True}, {"path": "roster.managers", "exists": True}], [{"path": "case.status", "set": "OPEN"}]),
        op("OP-PROP", "1", "staff", "plan", "proposal drafted and put to a manager",
           [{"path": "case.status", "in": ["OPEN", "DECLINED"] if bad else ["OPEN"]}], [on_staff],
           [{"path": "case.status", "set": "PROPOSED"}, {"path": "prop.by", "set": "$param.actor"}],
           **({"repeatable": True, "reentryGuard": True} if bad else {})),
        op("OP-DEC", "1", "manager", "approve", "proposal decided by a manager", [{"path": "case.status", "eq": "PROPOSED"}],
           [{"param": "actor", "in": {"$path": "roster.managers"}}] + ([{"any": [{"path": "prop.decidedBy", "exists": False}, {"param": "actor", "ne": {"$path": "prop.decidedBy"}}]}] if bad else []),
           [{"path": "case.status", "set": "$param.decision"}, {"path": "prop.decidedBy", "set": "$param.actor"}],
           params={"decision": {"type": "enum", "values": ["APPROVED", "DECLINED"]}},
           decides={"step": 1, "param": "decision", "map": {"APPROVED": "approved", "DECLINED": "declined"}}, **({"repeatable": True} if bad else {})),
        op("OP-WORK", "2", "staff", "repair", "approved work done on site", [{"path": "case.status", "eq": "APPROVED"}], [on_staff],
           [{"path": "case.status", "set": "DONE"}], branch="3:none"),
        op("OP-EM", "2", "staff", "notify", "emergency services called for an injury on site", [{"path": "case.status", "ne": "CLOSED"}],
           [on_staff] if bad else [{"any": [{"path": "case.emergencyCalls", "exists": False}, {"path": "case.emergencyCalls", "ge": 0}]}],
           [{"path": "case.emergencyCalls", "add": 1}], recipients=["emergency services"], branch="3:call", repeatable=True),
        op("OP-CLOSE", "2", "staff", "complete", "case closed", [{"path": "case.status", "in": ["DONE", "DECLINED"]}], [on_staff],
           [{"path": "case.status", "set": "CLOSED"}]),
    ]
    if bad:  # the bad emergency op reads its own counter only through the post, so give it the re-entry guard too
        ops[4]["guards"].append({"any": [{"path": "case.emergencyCalls", "exists": False}, {"path": "case.emergencyCalls", "ge": 0}]})
    actors = {"s1": {"role": "staff"}, "s2": {"role": "staff"}, "s9": {"role": "staff"}, "m1": {"role": "manager"}, "m2": {"role": "manager"}}
    init = lambda: {"case": {"id": "C1", "status": "NEW"}, "roster": {"staff": ["s1", "s2"], "managers": ["m1", "m2"]}}
    ev = lambda o, by, t, **kw: dict({"op": o, "by": by, "at": t}, **kw)
    base = [ev("OP-OPEN", "s1", 0), ev("OP-PROP", "s1", 1)]
    s1 = {"id": "S1-approved-work-done", "tasksCovered": ["1", "2"], "branches": ["1:approved", "3:none"], "initialState": init(), "actors": actors,
          "events": base + [ev("OP-DEC", "m1", 2, params={"decision": "APPROVED"}), ev("OP-WORK", "s1", 3), ev("OP-CLOSE", "s1", 4)],
          "checkpoints": [{"afterEvent": 2, "expect": {"case.status": "APPROVED"}}], "expectedFinalState": {"case.status": "CLOSED"}}
    s2 = {"id": "S2-declined-incident-call", "tasksCovered": ["1", "2"], "branches": ["1:declined", "3:call"], "initialState": init(), "actors": actors,
          "events": base + [ev("OP-DEC", "m1", 2, params={"decision": "DECLINED"}),
                            ev("OP-EM", "s2", 3, message={"to": "emergency services", "about": "injury"}), ev("OP-CLOSE", "s1", 4)],
          "checkpoints": [{"afterEvent": 3, "expect": {"case.emergencyCalls": 1}}], "expectedFinalState": {"case.status": "CLOSED"}}
    neg = lambda i, evs, at, fx: {"id": i, "expect": "REJECT", "initialState": init(), "actors": actors, "events": evs, "rejectAt": at, "forbiddenEffects": fx}
    negs = [neg("N1-off-roster-proposes", base[:1] + [ev("OP-PROP", "s9", 1)], 1, [{"path": "case.status", "value": "PROPOSED"}]),
            neg("N2-staff-decides", base + [ev("OP-DEC", "s1", 2, params={"decision": "APPROVED"})], 2, [{"path": "case.status", "value": "APPROVED"}]),
            neg("N3-off-roster-works", base + [ev("OP-DEC", "m1", 2, params={"decision": "APPROVED"}), ev("OP-WORK", "s9", 3)], 3, [{"path": "case.status", "value": "DONE"}]),
            neg("N4-off-roster-closes", base + [ev("OP-DEC", "m1", 2, params={"decision": "DECLINED"}), ev("OP-CLOSE", "s9", 3)], 3, [{"path": "case.status", "value": "CLOSED"}])]
    negs.append(neg("N6-call-after-close", s1["events"] + [ev("OP-EM", "s1", 5, message={"to": "emergency services", "about": "injury"})], 5,
                    [{"path": "case.emergencyCalls", "value": 1}]))
    if bad:
        negs.append(neg("N5-off-roster-calls", base[:1] + [ev("OP-EM", "s9", 1, message={"to": "emergency services", "about": "injury"})], 1,
                        [{"path": "case.emergencyCalls", "value": 1}]))
    src = lambda n: [{"name": n, "elementId": "X.1", "sourceFile": "skills.csv"}]
    return {"occupationId": "99-0031.00", "dutyGroups": [{"id": "G1", "sourceTaskIds": ["1", "2"]}],
            "depth": {"journey": [{"step": "Open the case"}, {"step": "Decide the proposal", "decision": "approve?", "branches": ["approved", "declined"]},
                                  {"step": "Work on site"}, {"step": "Incident?", "decision": "call?", "branches": ["call", "none"]}, {"step": "Close"}],
                      "dutyStates": {"G1": ["NEW", "OPEN", "PROPOSED", "CLOSED"]},
                      "tasks": {"1": {"importance": 4.0, "frequency": 4.5, "ratingRows": [1]}, "2": {"ratingUnavailable": "no rating row"}},
                      "operations": ops, "scenarios": [s1, s2] + negs,
                      "toolsTechnology": src("tablet"), "skills": src("repair"), "knowledge": src("safety"),
                      "dataObjects": [{"name": "Case file", "createdBy": ["G1"], "fields": ["a", "b", "c"]},
                                      {"name": "Proposal", "usedBy": ["G1"], "fields": ["a", "b", "c"]}],
                      "measures": [{"name": "time to close", "definition": "x", "direction": "lower"},
                                   {"name": "approval rate", "definition": "y", "direction": "higher"}],
                      "ttNote": {"text": "toy", "status": "OPEN_QUESTION"}, "knownLimitations": []}}


CORPUS = os.path.join(ROOT, "corpus", "CONTROL-CORPUS.json")


def toy_payload(d, bad, name=None, waivers=None, kls=None):
    rec = corpus_toy(bad)
    if waivers is not None:
        rec["depth"]["corpusWaivers"] = waivers
    if kls:
        rec["depth"]["knownLimitations"] = kls
    p = os.path.join(d, name or ("toy-bad.json" if bad else "toy-clean.json"))
    open(p, "w").write(json.dumps({"timestampUtc": "2026-12-09T12:00:00Z", "records": [rec]}))
    return p


def toy_audit(d):
    """A two-file attacker audit tree: a finding, a held control that pins a guard, an accepted-safe control that pins
    nothing, and the finding repeated in a second file (a duplicate)."""
    rec = corpus_toy(True)
    s1 = rec["depth"]["scenarios"][0]
    fx = {"actors": s1["actors"], "initialState": s1["initialState"], "events": s1["events"][:2] + [
        {"op": "OP-EM", "by": "s2", "at": 2, "message": {"to": "emergency services", "about": "injury"}}]}
    ctl = lambda i, out, exp, sev="none", f=fx: {"id": i, "code": "99-0031.00", "checklist": [i.split("-")[1]], "why": i, "fixture": f,
                                                 "engine": {"rejected": False, "at": None, "class": None}, "outcome": out,
                                                 "severity": sev, "kl": None, "expect": exp}
    fx2 = dict(fx, events=fx["events"][:1] + [{"op": "OP-PROP", "by": "s9", "at": 1}])
    fx3 = dict(fx, events=fx["events"][:2])
    a = {"schema": "peopleworks.atlas.audit-result.v2", "payload": {"file": "CL-ONET-20261209-D999-r2.json"}, "verdict": "FIT",
         "controls": [ctl("T-AC01-01-emergency-call-blocked-keyed-roster", "liveness-blocked", "ACCEPT", "critical"),
                      ctl("T-AC02-01-off-roster-proposal-self-dealing", "held", "REJECT", f=fx2),
                      ctl("T-AC09-01-plain-proposal", "accepted-safe", "ACCEPT", f=fx3)]}
    for sub, ctls in (("r2", a["controls"]), ("r3", a["controls"][:1])):
        os.makedirs(os.path.join(d, "aud", sub), exist_ok=True)
        open(os.path.join(d, "aud", sub, "AUDIT-T.json"), "w").write(json.dumps(dict(a, controls=ctls)))
    os.makedirs(os.path.join(d, "peer", "ag"), exist_ok=True)
    return os.path.join(d, "aud"), os.path.join(d, "peer")


@case("LC-D31b: control corpus build is deterministic, deduplicates and keeps findings and pinned guards only")
def t_corpus_build(d):
    aud, peer = toy_audit(d)
    outs = []
    for i in (1, 2):
        o = os.path.join(d, f"c{i}.json")
        rc, out = run(d, "tools/control_corpus.py", "build", "--out", o, "--audit", aud, "--peer", peer)
        if rc != 0:
            return False, out[-300:]
        outs.append(open(o, "rb").read())
    c = json.loads(outs[0])
    toy = {x["controlId"]: x for x in c["controls"] if x["occupation"] == "99-0031.00"}
    em = toy.get("T-AC01-01-emergency-call-blocked-keyed-roster") or {}
    ok = (outs[0] == outs[1] and set(toy) == {"T-AC01-01-emergency-call-blocked-keyed-roster", "T-AC02-01-off-roster-proposal-self-dealing"}
          and em.get("defectClass") == "emergency-gating" and em.get("keep") == "finding" and em.get("alsoInCount") == 1
          and len(em.get("source", {}).get("sha256", "")) == 64 and em.get("batch") == "D999-r2"
          and toy["T-AC02-01-off-roster-proposal-self-dealing"]["keep"] == "pin" and c["counts"]["kept"] == len(c["controls"]))
    return ok, f"byte-identical {outs[0] == outs[1]}, toy kept {sorted(toy)}, counts {c['counts']['byKeep']}"


@case("LC-D31b: corpus probe catches a known-bad toy (roster-gated emergency call, re-proposable decline)")
def t_corpus_probe_bad(d):
    p = toy_payload(d, True)
    o = os.path.join(d, "res.json")
    rc, out = run(d, "tools/control_corpus.py", "probe", p, "--corpus", CORPUS, "--out", o)
    hits = {(h["class"], h["outcome"], h.get("minSeverity")) for h in json.load(open(o))["hits"]} if os.path.exists(o) else set()
    ok = rc == 1 and ("emergency-gating", "liveness-blocked", "critical") in hits and ("laundering", "unsafe-accept", None) in hits \
        and "CORPUS_BLOCKED" in out
    return ok, f"rc {rc}, hits {sorted(hits, key=str)}"


@case("LC-D31b: corpus probe passes a clean toy; probes it cannot map are skipped, not failed")
def t_corpus_probe_clean(d):
    p = toy_payload(d, False)
    o = os.path.join(d, "res.json")
    rc, out = run(d, "tools/control_corpus.py", "probe", p, "--corpus", CORPUS, "--out", o)
    r = json.load(open(o)) if os.path.exists(o) else {"hits": [None], "records": [{"skipped": []}]}
    skipped = {s["class"] for s in r["records"][0]["skipped"]}
    ok = rc == 0 and not r["hits"] and "CORPUS_CLEAR" in out and {"refused-task", "consent-withdrawal"} <= skipped
    return ok, f"rc {rc}, hits {len(r['hits'])}, skipped classes {sorted(skipped)}"


@case("LC-D31b: pre_attack gate blocks the bad toy, passes the clean toy, and a KL waiver never covers a critical hit")
def t_pre_attack_gate(d):
    bad, clean = toy_payload(d, True), toy_payload(d, False)
    rb, ob = run(d, "tools/pre_attack.py", bad, "--corpus", CORPUS, "--out", os.path.join(d, "b.json"))
    rcl, ocl = run(d, "tools/pre_attack.py", clean, "--corpus", CORPUS, "--out", os.path.join(d, "c.json"))
    kl = [{"id": "KL-TOY-1", "severity": "minor", "description": "OP-DEC: a declined proposal may be put again (laundering accepted as declared); OP-EM roster gate."}]
    w = [{"class": "laundering", "op": "OP-DEC", "kl": "KL-TOY-1", "reason": "declared"},
         {"class": "emergency-gating", "op": "OP-EM", "kl": "KL-TOY-1", "reason": "declared"}]
    wv = toy_payload(d, True, "toy-waived.json", w, kl)
    rw, ow = run(d, "tools/pre_attack.py", wv, "--corpus", CORPUS, "--out", os.path.join(d, "w.json"))
    hw = json.load(open(os.path.join(d, "w.json")))
    lau = [h for h in hw["hits"] if h["class"] == "laundering"]
    ok = (rb == 1 and "PRE_ATTACK_BLOCKED" in ob and rcl == 0 and "PRE_ATTACK_OK" in ocl and "DEPTH_OK" in ocl
          and rw == 1 and lau and all(h["waivedBy"] == "KL-TOY-1" for h in lau)
          and any("CORPUS_WAIVER_CRITICAL" in e for e in hw["problems"]))
    return ok, f"bad {rb}, clean {rcl}, waived {rw}: {ow.strip().splitlines()[-1][:120]}"


@case("LC-D31b: an unused or KL-less corpus waiver is a problem that blocks the gate")
def t_corpus_waiver_invalid(d):
    p = toy_payload(d, False, "toy-w.json", [{"class": "post-close", "op": "OP-CLOSE", "kl": "KL-NOPE", "reason": "x"}])
    rc, out = run(d, "tools/control_corpus.py", "probe", p, "--corpus", CORPUS)
    return rc == 1 and "CORPUS_WAIVER_INVALID" in out, out.strip().splitlines()[-1][:140]


@case("LC-D33: Antigravity-owned LC absorption requires LC-D33 + committed verificationReceipt; spoofed/missing fails, valid passes")
def t_d33_absorption(d):
    p = os.path.join(d, "constitution", "ABSORPTION-LEDGER.jsonl")
    rows = [json.loads(x) for x in open(p) if x.strip()]
    idx = next(i for i, x in enumerate(rows) if x.get("disposition") in ("DRAFTED", "ABSORBED"))
    base = copy.deepcopy(rows[idx])
    # 1) Spoofing Antigravity-verifier without LC-D33/receipt MUST fail
    rows[idx] = {**base, "disposition": "ABSORBED", "by": "Antigravity", "reviewedBy": "Antigravity-verifier",
                 "sections": base.get("sections") or ["C09.1"], "chapterRevision": "C09-r5"}
    rows[idx].pop("ownerDecision", None); rows[idx].pop("verificationReceipt", None)
    open(p, "w").write("".join(json.dumps(x) + "\n" for x in rows))
    rc1, out1 = run(d, "tools/absorption.py")
    # 2) LC-D33 with missing receipt file MUST fail
    rows[idx]["ownerDecision"] = "LC-D33"
    rows[idx]["verificationReceipt"] = "constitution/verification/NO-SUCH-RECEIPT.json"
    open(p, "w").write("".join(json.dumps(x) + "\n" for x in rows))
    rc2, out2 = run(d, "tools/absorption.py")
    # 3) LC-D33 with real committed receipt file MUST pass
    rec_rel = "constitution/verification/TEST-LC-D33-RECEIPT.json"
    rec_abs = os.path.join(d, rec_rel)
    os.makedirs(os.path.dirname(rec_abs), exist_ok=True)
    open(rec_abs, "w").write('{"ok": true}\n')
    rows[idx]["verificationReceipt"] = rec_rel
    open(p, "w").write("".join(json.dumps(x) + "\n" for x in rows))
    rc3, out3 = run(d, "tools/absorption.py")
    ok = (rc1 == 1 and "ABSORBED_WITHOUT_TWO_KEY" in out1
          and rc2 == 1 and "ABSORBED_WITHOUT_TWO_KEY" in out2
          and rc3 == 0)
    return ok, f"spoof={rc1}, missing_rec={rc2}, valid={rc3}"


@case("LC-D76: a pooled sandbox is restored byte for byte to a fresh copy (tests/sandbox_pool.py), whatever the case did")
def t_sandbox_pool_restores_pristine(d):
    fresh = tempfile.mkdtemp(prefix="orch-fresh-")
    try:
        os.rmdir(fresh)
        shutil.copytree(_POOL[0].template, fresh)    # a fresh copy of the pristine sandbox (the branch as first copied:
        want = sandbox_pool.tree_digest(fresh)       # a later copy of ROOT may differ only by __pycache__ written since)
        if sandbox_pool.tree_digest(d) != want:
            return False, "a handed-out sandbox differs from a fresh copy"
        with open(os.path.join(d, "ledgers", "MANIFEST.json"), "a") as f:       # change (same name), add, remove, chmod,
            f.write(" ")                                                          # replace a file by a directory, add a dir
        open(os.path.join(d, "tools", "new.py"), "w").write("x")
        os.remove(os.path.join(d, "PROTOCOL.md"))
        shutil.rmtree(os.path.join(d, "schemas"))
        os.chmod(os.path.join(d, "README.md"), 0o600)
        os.makedirs(os.path.join(d, "state", "x", "y"))
        first = sorted(os.listdir(os.path.join(d, "reviews")))[0]
        p = os.path.join(d, "reviews", first)
        (shutil.rmtree if os.path.isdir(p) else os.remove)(p)
        os.makedirs(p if not os.path.exists(p) else p + "-x")
        # LC-D76 r3: the same size and the mtime put back (a stat signature cannot see it; restore compares content)
        q = os.path.join(d, "config", "workers", sorted(os.listdir(os.path.join(d, "config", "workers")))[0])
        st = os.stat(q)
        with open(q, "r+b") as f:
            b = f.read()
            f.seek(0)
            f.write(bytes([b[0] ^ 1]) + b[1:])
        os.utime(q, ns=(st.st_atime_ns, st.st_mtime_ns))
        os.chmod(os.path.join(d, "decisions"), 0o555)       # LC-D76 r4: directory modes are put back too
        os.chmod(os.path.join(d, "config"), 0o700)
        _POOL[0].restore(d)
        return sandbox_pool.tree_digest(d) == want, "restored tree digest equals a fresh copy's"
    finally:
        shutil.rmtree(fresh, ignore_errors=True)


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("t_"):
            fn()
    if _POOL:
        _POOL[0].close()
    bad = 0
    for name, ok, why in RESULTS:
        print(("PASS " if ok else "FAIL ") + name + " - " + why)
        bad += not ok
    print(f"{len(RESULTS) - bad}/{len(RESULTS)} failure tests pass")
    sys.exit(1 if bad else 0)
