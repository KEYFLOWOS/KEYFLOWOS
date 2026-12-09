"""ship.py - LC-D20e/f: one command to send the hourly review package (one REVIEW_REQUEST for every batch that passed).

Drive uploads are done by the session (Drive connector); ship.py writes an UPLOAD list for each stage, then verifies
the readback bytes and moves on. Each stage needs the Drive ids of the stage before (refs and the outbox carry them):

  1. prepare   checks (depth_check, check_audit if present, audit file agrees, locks, not already sent / in flight,
               draft message passes check_message) -> <ship-dir>/<stamp>/UPLOAD-1.json   payloads, SRCX, audit files
  2. finish    readback of stage 1 -> receipts (make_receipt.py; parent = the batch's r2 receipt) -> UPLOAD-2.json
  3. message   readback of stage 2 -> ONE REVIEW_REQUEST for all batches (kit refs from ship_config.json, lockSession,
               auditEvidence or auditEvidenceByBatch), check_message with --files-dir -> UPLOAD-3.json
  4. send      readback of stage 3 -> git pull --rebase, re-read the outbox, allocate seq, mark claims SENT_FOR_REVIEW,
               commit and push (retry on a rejected push: the seq is re-allocated, never reused) -> outbox snapshot
               CL-OUTBOX-<stamp>.json -> UPLOAD-4.json
  5. done      readback of the snapshot; release the batch locks.
LC-D22a: prepare records each batch lock's fencing token; message and send (inside the commit transaction, after the pull)
re-verify that this session still holds a live lock with that exact token (LOCK_NOT_HELD / STALE_FENCING_TOKEN otherwise).
A FIT audit must be a result file whose payload.sha256 equals the shipped payload bytes (AUDIT_TARGET_UNBOUND / _MISMATCH).

usage:
  ship.py prepare --session S --holder live|autopilot --item PAYLOAD:VERDICT:ROUND:AUDIT[:EXCEPTION] [--item ...] [--dry-run] [--note TEXT]
  ship.py next STAMP --ids IDS.json --readback DIR      (runs whichever of finish/message/send/done is due)
  ship.py finish|message|send|done STAMP --ids IDS.json --readback DIR
  ship.py status STAMP
  ship.py package-window [--session S] [--now ISO]      what is ready (FIT or owner exception, not yet sent); send now?
  ship.py simulate --fake-drive DIR prepare-args...      every stage end to end against a fake Drive (copy = upload)
common: --root REPO --payload-dir DIR (default /home/claude/out) --ship-dir DIR (default <payload-dir>/ship)
        --audit-dir DIR (default /home/claude/audit) --peer-dir DIR (default /home/claude/peer) --no-git --config FILE
IDS.json: {"<file name>": "<driveId>", ...}; DIR holds the bytes read back from Drive under the same file names.
AUDIT: an audit result file (path, or a name under --audit-dir / tests/fixtures) or a kit ref name from ship_config.json."""
import argparse, datetime, glob, hashlib, json, os, re, shutil, subprocess, sys, tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import batch_lock  # noqa: E402
import pipeline_board  # noqa: E402

FMT = "%Y-%m-%dT%H:%M:%SZ"
PAYLOAD = re.compile(r"^CL-ONET-(\d{8})-(D\d{3})-r(\d+)\.json$")
STAGES = ["PREPARED", "PAYLOADS_VERIFIED", "MESSAGE_WRITTEN", "SENT", "DONE"]


class ShipError(Exception):
    pass


def now_utc():
    return datetime.datetime.now(datetime.timezone.utc).strftime(FMT)


def sha(p):
    return hashlib.sha256(open(p, "rb").read()).hexdigest()


def jdump(obj, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, "w").write(json.dumps(obj, indent=1) + "\n")


class Ctx:
    def __init__(self, a):
        self.root = os.path.abspath(a.root)
        self.payload_dir = os.path.abspath(a.payload_dir)
        self.ship_dir = os.path.abspath(a.ship_dir or os.path.join(self.payload_dir, "ship"))
        self.audit_dir = a.audit_dir
        self.peer_dir = a.peer_dir
        self.cfg = json.load(open(a.config or os.path.join(self.root, "tools", "ship_config.json")))
        self.lock_file = os.path.join(self.root, "locks", "BATCH-LOCKS.json")
        self.git = (not a.no_git) and subprocess.run(["git", "-C", self.root, "rev-parse", "--is-inside-work-tree"],
                                                     capture_output=True, text=True).stdout.strip() == "true"

    def tool(self, name):
        return os.path.join(self.root, "tools", name)


# ---------------------------------------------------------------- git: seq and locks are allocated at commit time
def git(ctx, *args, check=True):
    r = subprocess.run(["git", "-C", ctx.root, *args], capture_output=True, text=True)
    if check and r.returncode:
        raise ShipError(f"git {' '.join(args)}: {r.stderr.strip()[:300]}")
    return r


def git_txn(ctx, paths, message, mutate, attempts=3):
    """Pull --rebase, run mutate() on the fresh files, commit only `paths`, push. On a rejected push the commit is undone,
    the mutated files are restored to upstream, and mutate() runs again on the newer upstream (so an outbox seq or a
    lock is decided on what is actually on the branch). Without git, mutate() runs once on the local files."""
    if not ctx.git:
        return mutate()
    for i in range(attempts):
        git(ctx, "pull", "--rebase", "--autostash")
        result = mutate()
        git(ctx, "add", "--", *paths)
        if git(ctx, "diff", "--cached", "--quiet", "--", *paths, check=False).returncode == 0:
            return result
        git(ctx, "commit", "-m", message, "--", *paths)
        if git(ctx, "push", check=False).returncode == 0:
            return result
        git(ctx, "reset", "--soft", "HEAD~1")
        tracked = [p for p in paths if git(ctx, "cat-file", "-e", f"HEAD:{os.path.relpath(p, ctx.root)}", check=False).returncode == 0]
        if tracked:
            git(ctx, "checkout", "HEAD", "--", *tracked)
        print(f"push rejected (attempt {i + 1}); re-reading upstream and retrying")
    raise ShipError("push rejected 3 times; nothing allocated. Re-run the same stage.")


# ---------------------------------------------------------------- inputs
def find_srcx(payload):
    d, n = os.path.dirname(payload), os.path.basename(payload)
    m = PAYLOAD.match(n)
    for ext in (".json", ".csv"):
        p = os.path.join(d, f"CL-ONET-{m.group(1)}-{m.group(2)}-SRCX-r{m.group(3)}{ext}")
        if os.path.exists(p):
            return p
    raise ShipError(f"SRCX_MISSING: no CL-ONET-{m.group(1)}-{m.group(2)}-SRCX-r{m.group(3)}.json/.csv beside {n}")


def resolve_audit(ctx, spec, payload_sha, verdict, rnd, parent_shas=(), exception=None):
    kit = {r["file"]: r for r in ctx.cfg["kitRefs"]}
    if spec in kit:
        if verdict == "FIT":  # LC-D22a N07: a FIT claim must be bound to the exact payload bytes by an audit result file
            raise ShipError(f"AUDIT_TARGET_UNBOUND: {spec} is a kit reference, not an audit result bound to payload sha {payload_sha[:12]}")
        return {"file": spec, "sha256": kit[spec]["sha256"], "path": None, "upload": False, "auditor": None}
    path = spec if os.path.isfile(spec) else None
    for base in ([ctx.audit_dir] if ctx.audit_dir else []) + [os.path.join(ctx.root, "tests", "fixtures")]:
        if not path and base and os.path.isdir(base):
            hits = glob.glob(os.path.join(base, "**", os.path.basename(spec)), recursive=True)
            path = hits[0] if hits else None
    if not path:
        raise ShipError(f"AUDIT_FILE_NOT_FOUND: {spec}")
    try:
        raw = json.load(open(path))
        s = pipeline_board.audit_summary(raw)
    except Exception:  # noqa: BLE001
        raw, s = None, None
    if not s and verdict == "FIT":
        raise ShipError(f"AUDIT_TARGET_UNBOUND: {os.path.basename(path)} is not a readable audit result with a payload sha256")
    if s and verdict == "FIT" and not s.get("targetSha256"):  # LC-D22a N07: the audit must name the exact bytes it attacked
        raise ShipError(f"AUDIT_TARGET_UNBOUND: {os.path.basename(path)} has no payload.sha256; it cannot prove it attacked {payload_sha[:12]}")
    if s:
        v = pipeline_board.norm_verdict(s["verdict"])
        # an OWNER_EXCEPTION claim may carry evidence that scores FIT (a re-score of the earlier round against the repaired
        # revision is not a new independent round, so the weaker exception is the honest claim); the reverse is refused
        if v != verdict and not (verdict == "OWNER_EXCEPTION" and v == "FIT") \
                and not (verdict == "OWNER_EXCEPTION" and exception == "LC-D24" and v == "NOT_FIT"):
            # LC-D24: the owner sends a batch whose final audit was NOT_FIT; its findings travel as openFindings
            raise ShipError(f"AUDIT_FILE_DISAGREES: {os.path.basename(path)} says {v}, the package claims {verdict}")
        if s.get("targetSha256") and s["targetSha256"] != payload_sha and not (
                verdict == "OWNER_EXCEPTION" and exception == "LC-D24" and s["targetSha256"] in parent_shas):
            # LC-D24: the final audit attacked the revision before the last repair; the repair itself is listed as an
            # open finding (not independently re-attacked), never claimed as passing
            raise ShipError(f"AUDIT_TARGET_MISMATCH: {os.path.basename(path)} attacked sha {s['targetSha256'][:12]}, payload is {payload_sha[:12]}")
        if isinstance(s.get("round"), int) and s["round"] != rnd and exception != "LC-D24":
            raise ShipError(f"AUDIT_ROUND_MISMATCH: {os.path.basename(path)} is round {s['round']}, the package claims {rnd}")
    return {"file": os.path.basename(path), "sha256": sha(path), "path": os.path.abspath(path), "upload": True,
            "auditor": raw.get("auditor") if isinstance(raw, dict) else None}


def parse_item(ctx, spec, auditor):
    parts = spec.split(":")
    if len(parts) not in (4, 5, 6):
        raise ShipError(f"--item wants PAYLOAD:VERDICT:ROUND:AUDIT[:EXCEPTION[:OPEN_FINDINGS.json]], got {spec}")
    payload, verdict, rnd, audit = parts[:4]
    exception = parts[4] if len(parts) >= 5 else None
    findings_path = parts[5] if len(parts) == 6 else None
    if not os.path.isabs(payload) and not os.path.exists(payload):
        payload = os.path.join(ctx.payload_dir, payload)
    payload = os.path.abspath(payload)
    m = PAYLOAD.match(os.path.basename(payload))
    if not (m and os.path.isfile(payload)):
        raise ShipError(f"PAYLOAD_NOT_FOUND or bad name (CL-ONET-<date>-Dxxx-rN.json): {payload}")
    verdict = verdict.upper()
    if verdict not in ("FIT", "OWNER_EXCEPTION"):
        raise ShipError(f"VERDICT must be FIT or OWNER_EXCEPTION, got {verdict}")
    psha = sha(payload)
    parents = []
    if exception == "LC-D24":  # every earlier revision of the same batch beside the payload
        for q in glob.glob(os.path.join(os.path.dirname(payload), f"CL-ONET-{m.group(1)}-{m.group(2)}-r*.json")):
            mq = PAYLOAD.match(os.path.basename(q))
            if mq and int(mq.group(3)) < int(m.group(3)):
                parents.append(sha(q))
    a = resolve_audit(ctx, audit, psha, verdict, int(rnd), tuple(parents), exception)
    d = json.load(open(payload))
    ev = {"verdict": verdict, "round": int(rnd), "file": a["file"], "sha256": a["sha256"], "auditor": a["auditor"] or auditor}
    if exception:
        ev["exception"] = exception
    if findings_path:
        of = json.load(open(findings_path))
        if not (isinstance(of, list) and of and all(isinstance(x, str) and x.strip() for x in of)):
            raise ShipError(f"OPEN_FINDINGS_INVALID: {findings_path} must be a non-empty list of strings")
        ev["openFindings"] = of
    elif exception == "LC-D24":
        raise ShipError("LC-D24 items need an OPEN_FINDINGS.json (6th field) listing every remaining gap")
    return {"batch": m.group(2), "batchId": os.path.basename(payload)[:-5], "rev": int(m.group(3)),
            "payload": payload, "payloadSha256": psha, "srcx": find_srcx(payload), "audit": a, "evidence": ev,
            "ids": d.get("exactIdList") or [r.get("occupationId") for r in d.get("records", [])],
            "occupations": [f"{r.get('occupationId')} {r.get('title')}" for r in d.get("records", [])]}


# ---------------------------------------------------------------- message
def build_message(ctx, st, ts, refs_drive):
    mid_base = "MSG-Claude-" + ts.replace("-", "").replace(":", "")
    n = 1
    while os.path.exists(os.path.join(ctx.root, "messages", f"{mid_base}-{n:03d}.json")):
        n += 1
    mid = f"{mid_base}-{n:03d}"
    refs = [{"file": r["file"], "sha256": r["sha256"], "driveId": r["driveId"]} for r in ctx.cfg["kitRefs"]]
    for it in st["items"]:
        names = [os.path.basename(it["payload"]), it["batchId"] + "-receipt.json", os.path.basename(it["srcx"])]
        if it["audit"]["upload"]:
            names.append(it["audit"]["file"])
        for nm in names:
            if nm not in [r["file"] for r in refs]:
                refs.append({"file": nm, "sha256": refs_drive[nm]["sha256"], "driveId": refs_drive[nm]["driveId"]})
    lines = []
    for it in st["items"]:
        ev = it["evidence"]
        how = f"FIT at attack round {ev['round']}" if ev["verdict"] == "FIT" else f"owner exception {ev.get('exception')}"
        if ev["verdict"] == "FIT" and ev.get("exception"):
            how += f" (exception {ev['exception']})"
        lines.append(f"{it['batchId'].split('-', 3)[-1]} ({len(it['ids'])} occ: {', '.join(it['ids'])}): {how}, audit {ev['file']}, {it['depthOk']}")
    head = (f"LC-D20e hourly review package: {len(st['items'])} depth batch{'es' if len(st['items']) > 1 else ''} in one request. "
            "Please replay each with the kit and review each batch on its own (one verdict per batch; a HOLD on one does not hold the others). ")
    summary = head + " | ".join(lines) + (f" | {st['note']}" if st.get("note") else "")
    if len(summary) > 1500:
        summary = summary[:1480] + " ...(see refs)"
    m = {"schema": "peopleworks.atlas.message.v1", "messageId": mid, "type": "REVIEW_REQUEST", "from": "Claude", "to": ctx.cfg["to"],
         "timestampUtc": ts, "inReplyTo": None, "refs": refs, "summary": summary, "needsAck": True, "lockSession": st["session"]}
    if len(st["items"]) == 1:
        m["auditEvidence"] = st["items"][0]["evidence"]
    else:
        m["auditEvidenceByBatch"] = {it["batch"]: it["evidence"] for it in st["items"]}
    return m


def run_check_message(ctx, msg_path, files_dir=None):
    args = [sys.executable, ctx.tool("check_message.py"), msg_path] + (["--files-dir", files_dir] if files_dir else [])
    r = subprocess.run(args, capture_output=True, text=True)
    return r.returncode, (r.stdout + r.stderr).strip()


# ---------------------------------------------------------------- stage helpers
def state_path(ctx, stamp):
    return os.path.join(ctx.ship_dir, stamp, "STATE.json")


def load_state(ctx, stamp):
    p = state_path(ctx, stamp)
    if not os.path.exists(p):
        raise ShipError(f"no package {stamp} in {ctx.ship_dir}")
    return json.load(open(p))


def save_state(ctx, st):
    jdump(st, state_path(ctx, st["stamp"]))


def write_upload(ctx, st, n, files, note):
    up = {"schema": "peopleworks.atlas.ship-upload.v1", "stamp": st["stamp"], "stage": n, "driveFolderId": ctx.cfg["driveFolderId"],
          "note": note, "files": [{"name": os.path.basename(p), "localPath": p, "sha256": sha(p), "bytes": os.path.getsize(p), "role": role}
                                  for p, role in files]}
    p = os.path.join(ctx.ship_dir, st["stamp"], f"UPLOAD-{n}.json")
    jdump(up, p)
    st["uploads"][str(n)] = p
    print(f"UPLOAD stage {n} -> Drive folder {ctx.cfg['driveFolderId']}: {p}")
    for f in up["files"]:
        print(f"   {f['role']:<9} {f['name']}  {f['bytes']} B  sha256 {f['sha256']}")
    return up


def verify_stage(ctx, st, n, ids_path, rb_dir):
    """Readback bytes == local bytes == the sha listed when the stage was written. Records driveIds."""
    up = json.load(open(st["uploads"][str(n)]))
    ids = json.load(open(ids_path))
    if isinstance(ids, list):
        ids = {x.get("name") or x.get("file"): x.get("driveId") or x.get("id") for x in ids}
    bad = []
    for f in up["files"]:
        did = ids.get(f["name"])
        rb = os.path.join(rb_dir, f["name"])
        if not did:
            bad.append(f"NO_DRIVE_ID {f['name']}")
            continue
        if not os.path.exists(rb):
            bad.append(f"NO_READBACK {f['name']}")
            continue
        if sha(rb) != f["sha256"] or os.path.getsize(rb) != f["bytes"]:
            bad.append(f"READBACK_MISMATCH {f['name']}")
        if sha(f["localPath"]) != f["sha256"]:
            bad.append(f"LOCAL_CHANGED_SINCE_LISTED {f['name']}")
        st["drive"][f["name"]] = {"driveId": did, "sha256": f["sha256"], "readback": os.path.abspath(rb)}
    if bad:
        raise ShipError("stage %d readback failed: %s" % (n, "; ".join(bad)))
    print(f"stage {n}: {len(up['files'])} file(s) read back byte-exact")


def parent_receipt(ctx, batch, rev):
    want = ctx.cfg.get("receiptParentRevision", 2)
    rs = {}
    for p in glob.glob(os.path.join(ctx.payload_dir, f"CL-ONET-*-{batch}-r*-receipt.json")):
        m = re.search(rf"-{batch}-r(\d+)-receipt\.json$", p)
        if m and int(m.group(1)) < rev:
            rs[int(m.group(1))] = p
    if want in rs:
        return sha(rs[want]), f"r{want} receipt {os.path.basename(rs[want])}"
    if rs:
        k = max(rs)
        return sha(rs[k]), f"no r{want} receipt; newest earlier receipt {os.path.basename(rs[k])}"
    return None, f"no earlier receipt for {batch}: parent null"


# ---------------------------------------------------------------- commands
def cmd_prepare(ctx, a):
    session, holder = a.session, a.holder
    items = [parse_item(ctx, s, a.auditor or ctx.cfg["defaultAuditor"]) for s in a.item]
    bs = [it["batch"] for it in items]
    if len(set(bs)) != len(bs):
        raise ShipError(f"DUPLICATE_BATCH in package: {bs}")
    problems = []
    for it in items:
        r = subprocess.run([sys.executable, "-I", ctx.tool("depth_check.py"), it["payload"]], capture_output=True, text=True)
        line = next((ln for ln in r.stdout.splitlines() if ln.startswith(("DEPTH_OK", "DEPTH_FAIL"))), r.stdout.strip()[:200])
        it["depthOk"] = "DEPTH_OK" if r.returncode == 0 and line.startswith("DEPTH_OK") else None
        print(f"depth_check {it['batch']}: {line}")
        if not it["depthOk"]:
            problems.append(f"DEPTH_CHECK_FAILED {it['batchId']}: {(r.stdout + r.stderr).strip()[-300:]}")
        ca = ctx.cfg.get("checkAudit", {})
        cap = os.path.join(ctx.root, ca.get("script", "tools/check_audit.py"))
        if os.path.exists(cap) and it["audit"]["path"]:
            args = [x.format(audit=it["audit"]["path"], payload=it["payload"]) for x in ca.get("args", ["{audit}", "--payload", "{payload}"])]
            r = subprocess.run([sys.executable, "-I", cap, *args], capture_output=True, text=True)
            print(f"check_audit {it['batch']}: rc={r.returncode} {(r.stdout + r.stderr).strip().splitlines()[-1:] or ''}")
            lcd24 = it["evidence"].get("exception") == "LC-D24" and it["evidence"].get("openFindings")
            if r.returncode and not lcd24:
                problems.append(f"CHECK_AUDIT_FAILED {it['batchId']}: {(r.stdout + r.stderr).strip()[-300:]}")
            elif r.returncode:  # LC-D24: the owner sends it with every remaining gap listed; the audit stays NOT_FIT
                print(f"  LC-D24 {it['batch']}: final audit NOT_FIT on the parent revision; {len(it['evidence']['openFindings'])} open findings listed")
        elif not os.path.exists(cap):
            print(f"check_audit {it['batch']}: skipped ({os.path.relpath(cap, ctx.root)} not present)")
        ok, lk = batch_lock.check(it["batch"], session, path=ctx.lock_file)
        if not ok:
            problems.append(f"BATCH_LOCKED_BY_OTHER {it['batch']}: {lk['holder']} {lk['session']} until {lk['expiresUtc']}")
    # never send what was sent, and never two packages for one batch at once (tonight's collision)
    sent_files = {}
    for p in glob.glob(os.path.join(ctx.root, "messages", "MSG-Claude-*.json")):
        m = json.load(open(p))
        if m.get("type") == "REVIEW_REQUEST":
            for r in m.get("refs", []):
                sent_files.setdefault(r["file"], m["messageId"])
                sent_files.setdefault(r["sha256"], m["messageId"])
    for it in items:
        n = os.path.basename(it["payload"])
        if n in sent_files or it["payloadSha256"] in sent_files:
            problems.append(f"ALREADY_SENT {n} in {sent_files.get(n) or sent_files.get(it['payloadSha256'])}")
    for sp in glob.glob(os.path.join(ctx.ship_dir, "*", "STATE.json")):
        o = json.load(open(sp))
        if o.get("stage") not in ("DONE", "ABANDONED") and set(bs) & {x["batch"] for x in o["items"]}:
            problems.append(f"IN_FLIGHT {sorted(set(bs) & {x['batch'] for x in o['items']})} in package {o['stamp']} ({o['stage']}, session {o['session']})")
    # shift-left: the request we will send must already pass check_message (audit-evidence and lock rules)
    st = {"schema": "peopleworks.atlas.ship-state.v1", "stamp": a.stamp or now_utc().replace("-", "").replace(":", ""), "session": session,
          "holder": holder, "note": a.note, "stage": "PREPARED", "createdUtc": now_utc(), "items": items, "uploads": {}, "drive": {}, "history": []}
    fake = {}
    for it in items:
        for nm, s in ((os.path.basename(it["payload"]), it["payloadSha256"]), (it["batchId"] + "-receipt.json", "0" * 64),
                      (os.path.basename(it["srcx"]), sha(it["srcx"])), (it["audit"]["file"], it["audit"]["sha256"])):
            fake[nm] = {"sha256": s, "driveId": "PENDING"}
    tmp = tempfile.mkdtemp(prefix="ship-precheck-")
    try:
        draft = build_message(ctx, st, now_utc(), fake)
        dp = os.path.join(tmp, draft["messageId"] + ".json")
        jdump(draft, dp)
        rc, out = run_check_message(ctx, dp)
        print("check_message (draft): " + (out.splitlines()[0] if out else ""))
        if rc:
            problems.append("DRAFT_MESSAGE_INVALID: " + " | ".join(out.splitlines()[1:])[:600])
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    if problems:
        raise ShipError("NOT READY:\n  " + "\n  ".join(problems))
    if a.dry_run:
        print(f"DRY RUN OK: {len(items)} batch(es) {bs} would ship as one REVIEW_REQUEST; nothing written, no lock taken")
        for it in items:
            print(f"   would upload {os.path.basename(it['payload'])}, {os.path.basename(it['srcx'])}" + (f", {it['audit']['file']}" if it["audit"]["upload"] else ""))
        return 0

    def take_locks():
        for it in items:
            ok, msg = batch_lock.take(it["batch"], holder, session, a.ttl_min, path=ctx.lock_file)
            if not ok:
                raise ShipError(msg)
            it["lockToken"] = batch_lock.token_of(it["batch"], session, path=ctx.lock_file)  # LC-D22a fencing token
            print(msg)
    git_txn(ctx, [ctx.lock_file], f"LC-D20a: {holder} session {session} locks {', '.join(bs)} for review package {st['stamp']}", take_locks)
    files = []
    for it in items:
        files += [(it["payload"], "payload"), (it["srcx"], "srcx")]
        if it["audit"]["upload"]:
            files.append((it["audit"]["path"], "audit"))
    write_upload(ctx, st, 1, files, "upload payloads, source extracts and audit files; then: ship.py next STAMP --ids IDS.json --readback DIR")
    st["history"].append({"stage": "PREPARED", "atUtc": now_utc()})
    save_state(ctx, st)
    ctx.last_stamp = st["stamp"]
    print(f"PREPARED {st['stamp']}  ({os.path.join(ctx.ship_dir, st['stamp'])})")
    return 0


def cmd_finish(ctx, st, a):
    verify_stage(ctx, st, 1, a.ids, a.readback)
    files = []
    for it in st["items"]:
        nm = os.path.basename(it["payload"])
        parent, why = parent_receipt(ctx, it["batch"], it["rev"])
        it["receiptParent"] = {"sha256": parent, "rule": why}
        idf = os.path.join(ctx.ship_dir, st["stamp"], f"{it['batchId']}-ids.json")
        jdump(it["ids"], idf)
        out = os.path.join(ctx.ship_dir, st["stamp"], it["batchId"] + "-receipt.json")
        r = subprocess.run([sys.executable, ctx.tool("make_receipt.py"), it["payload"], st["drive"][nm]["readback"], st["drive"][nm]["driveId"],
                            idf, parent or "null", ctx.cfg["receiptStage"], out], capture_output=True, text=True)
        if r.returncode:
            raise ShipError(f"make_receipt {it['batchId']}: {(r.stdout + r.stderr).strip()}")
        print(f"receipt {os.path.basename(out)} (parent: {why})")
        canon = os.path.join(ctx.payload_dir, os.path.basename(out))
        if not os.path.exists(canon):
            shutil.copy(out, canon)
        files.append((out, "receipt"))
    write_upload(ctx, st, 2, files, "upload receipts; then ship.py next")
    st["stage"] = "PAYLOADS_VERIFIED"


def cmd_message(ctx, st, a):
    verify_stage(ctx, st, 2, a.ids, a.readback)
    for it in st["items"]:  # locks still ours?
        ok, lk = batch_lock.check(it["batch"], st["session"], path=ctx.lock_file)
        if not ok:
            raise ShipError(f"BATCH_LOCKED_BY_OTHER {it['batch']}: {lk['holder']} {lk['session']} took it; stop (LC-D20a)")
    verify_locks(ctx, st)
    ts = now_utc()
    m = build_message(ctx, st, ts, st["drive"])
    files_dir = os.path.join(ctx.ship_dir, st["stamp"], "files")
    os.makedirs(files_dir, exist_ok=True)
    for nm, d in st["drive"].items():
        shutil.copy(d["readback"], os.path.join(files_dir, nm))
    for r in ctx.cfg["kitRefs"]:
        if r.get("localPath") and os.path.exists(r["localPath"]):
            shutil.copy(r["localPath"], os.path.join(files_dir, r["file"]))
    p = os.path.join(ctx.root, "messages", m["messageId"] + ".json")
    bb = json.dumps(m, indent=1).encode()
    open(p, "wb").write(bb)
    rc, out = run_check_message(ctx, p, files_dir)
    print(out)
    if rc:
        os.remove(p)
        raise ShipError("REVIEW_REQUEST failed check_message; message removed, stage unchanged")
    st["message"] = {"messageId": m["messageId"], "path": p, "sha256": hashlib.sha256(bb).hexdigest(), "timestampUtc": ts}
    write_upload(ctx, st, 3, [(p, "message")], "upload the REVIEW_REQUEST; then ship.py next (allocates the outbox seq at commit time)")
    st["stage"] = "MESSAGE_WRITTEN"


def verify_locks(ctx, st):
    """LC-D22a N08: this session holds a live lock on every batch, with the fencing token it got at prepare."""
    bad = []
    for it in st["items"]:
        ok, msg = batch_lock.verify(it["batch"], st["session"], it.get("lockToken"), path=ctx.lock_file)
        if not ok:
            bad.append(msg)
    if bad:
        raise ShipError("; ".join(bad) + " - nothing sent; take the lock again and re-run prepare")


def cmd_send(ctx, st, a):
    verify_stage(ctx, st, 3, a.ids, a.readback)
    mid, msg_name = st["message"]["messageId"], os.path.basename(st["message"]["path"])
    outbox_p = os.path.join(ctx.root, "outbox", "CL-OUTBOX.json")
    claims_p = os.path.join(ctx.root, "scope", "DEPTH-CLAIMS.json")
    by = f"Claude ({st['holder']})"

    def allocate():
        verify_locks(ctx, st)  # LC-D22a: fencing token re-checked at commit time, on the lock file as it is on the branch now
        o = json.load(open(outbox_p))  # re-read after pull --rebase: the seq is decided on the branch as it is now
        prior = [e for e in o["entries"] if e["messageId"] == mid]
        if prior:
            return prior[0]["seq"]
        seq = max([e["seq"] for e in o["entries"]] or [0]) + 1
        o["entries"].append({"seq": seq, "messageId": mid, "type": "REVIEW_REQUEST", "to": ctx.cfg["to"],
                             "driveId": st["drive"][msg_name]["driveId"], "sha256": st["message"]["sha256"]})
        o["updatedUtc"] = now_utc()
        jdump(o, outbox_p)
        c = json.load(open(claims_p))
        for it in st["items"]:
            have = {x["code"] for x in c["claims"]}
            for x in c["claims"]:
                if x["code"] in it["ids"]:
                    x["status"] = "SENT_FOR_REVIEW"; x["batch"] = it["batchId"]; x.pop("until", None)
            for code in sorted(set(it["ids"]) - have):
                c["claims"].append({"code": code, "by": by, "batch": it["batchId"], "status": "SENT_FOR_REVIEW"})
        jdump(c, claims_p)
        return seq
    paths = [outbox_p, claims_p, st["message"]["path"]] + ([ctx.lock_file] if os.path.exists(ctx.lock_file) else [])
    seq = git_txn(ctx, paths, f"LC-D20e review package {st['stamp']}: {mid} ({', '.join(it['batchId'] for it in st['items'])}); outbox seq allocated at commit", allocate)
    snap = os.path.join(ctx.ship_dir, st["stamp"], f"CL-OUTBOX-{now_utc().replace('-', '').replace(':', '')}.json")
    shutil.copy(outbox_p, snap)
    st["outbox"] = {"seq": seq, "snapshot": snap}
    print(f"outbox seq {seq} -> {mid}; claims SENT_FOR_REVIEW for {sum(len(it['ids']) for it in st['items'])} occupation(s)")
    write_upload(ctx, st, 4, [(snap, "snapshot")], "upload the outbox snapshot (new file, never overwrite an old one); then ship.py next")
    st["stage"] = "SENT"


def cmd_done(ctx, st, a):
    verify_stage(ctx, st, 4, a.ids, a.readback)
    if not a.keep_locks:
        def rel():
            for it in st["items"]:
                print(batch_lock.release(it["batch"], st["session"], path=ctx.lock_file)[1])
        git_txn(ctx, [ctx.lock_file], f"LC-D20a: release {', '.join(it['batch'] for it in st['items'])} after package {st['stamp']}", rel)
    st["stage"] = "DONE"
    print(f"DONE {st['stamp']}: {st['message']['messageId']} outbox seq {st['outbox']['seq']}")


HANDLERS = {"PREPARED": cmd_finish, "PAYLOADS_VERIFIED": cmd_message, "MESSAGE_WRITTEN": cmd_send, "SENT": cmd_done}
NAMED = {"finish": "PREPARED", "message": "PAYLOADS_VERIFIED", "send": "MESSAGE_WRITTEN", "done": "SENT"}


def cmd_step(ctx, a, name=None):
    st = load_state(ctx, a.stamp)
    if name and st["stage"] != NAMED[name]:
        raise ShipError(f"package {a.stamp} is at {st['stage']}; `{name}` runs at {NAMED[name]} (use `next`)")
    if st["stage"] not in HANDLERS:
        print(f"package {a.stamp} is {st['stage']}; nothing to do"); return 0
    HANDLERS[st["stage"]](ctx, st, a)
    st["history"].append({"stage": st["stage"], "atUtc": now_utc()})
    save_state(ctx, st)
    return 0


# ---------------------------------------------------------------- package window (LC-D20e timing)
def peer_last_seen(ctx):
    last = {}
    paths = glob.glob(os.path.join(ctx.peer_dir, "**", "*.json"), recursive=True) if ctx.peer_dir and os.path.isdir(ctx.peer_dir) else []
    for p in paths:
        try:
            d = json.load(open(p))
        except Exception:  # noqa: BLE001
            continue
        if not isinstance(d, dict):
            continue
        who = d.get("from") if d.get("schema") == "peopleworks.atlas.message.v1" else (d.get("worker") if "entries" in d else None)
        ts = d.get("timestampUtc") if d.get("schema") == "peopleworks.atlas.message.v1" else d.get("updatedUtc")
        if who in ctx.cfg["reviewWindow"]["peers"] and ts and ts > last.get(who, ""):
            last[who] = ts
    for p in glob.glob(os.path.join(ctx.root, "messages", "MSG-*.json")):
        m = re.match(r"MSG-(ChatGPT|Antigravity)-(\d{8})T(\d{6})Z", os.path.basename(p))
        if m and m.group(1) in ctx.cfg["reviewWindow"]["peers"]:
            ts = datetime.datetime.strptime(m.group(2) + m.group(3), "%Y%m%d%H%M%S").strftime(FMT)
            if ts > last.get(m.group(1), ""):
                last[m.group(1)] = ts
    return last


def cmd_window(ctx, a):
    now = a.now or now_utc()
    nowd = pipeline_board.parse(now)
    board = pipeline_board.build(ctx.root, ctx.payload_dir, ctx.audit_dir, ctx.peer_dir, now)
    ready = [r for r in board["rows"] if r["stage"] == "READY_TO_SEND"]
    if a.session:
        locked = [r for r in ready if r["lock"] and r["lock"]["session"] != a.session]
        ready = [r for r in ready if r not in locked]
    else:
        locked = []
    rw = ctx.cfg["reviewWindow"]
    last = peer_last_seen(ctx)
    runs = {}
    for p in rw["peers"]:
        minute = pipeline_board.parse(last[p]).minute if p in last else rw["defaultPeerRunMinute"]
        nxt = nowd.replace(minute=minute, second=0)
        if nxt <= nowd:
            nxt += datetime.timedelta(hours=1)
        runs[p] = {"lastSeenUtc": last.get(p), "runMinute": minute, "assumed": p not in last, "nextRunUtc": nxt.strftime(FMT)}
    first = min(runs.values(), key=lambda r: r["nextRunUtc"])
    nr = pipeline_board.parse(first["nextRunUtc"])
    opens = nr - datetime.timedelta(minutes=rw["minutesBeforePeerRun"])
    in_window = opens <= nowd < nr
    print(f"now {now}")
    for p, r in runs.items():
        print(f"  {p:<11} last seen {r['lastSeenUtc'] or '-':<20} runs ~:{r['runMinute']:02d}{' (default, no peer data)' if r['assumed'] else ''}  next {r['nextRunUtc']}")
    print(f"send window {opens.strftime(FMT)} .. {first['nextRunUtc']}  ({rw['minutesBeforePeerRun']} min before the next reviewer run)")
    print(f"ready ({len(ready)}):" + ("" if ready else " none"))
    for r in ready:
        print(f"  {r['batch']} {r['latestPayload']}  {r['evidence'][0] if r['evidence'] else ''}")
    for r in locked:
        print(f"  (skipped, locked by {r['lock']['holder']} {r['lock']['session']}) {r['batch']}")
    pending = [r for r in board["rows"] if r["stage"].startswith(("ATTACK_ROUND", "REPAIR", "BUILDING"))]
    if pending:
        print("not ready: " + ", ".join(f"{r['batch']} {r['stage']}" for r in pending))
    verdict = ("SEND_NOW" if in_window else f"WAIT until {opens.strftime(FMT)}") if ready else "NOTHING_READY"
    print(verdict)
    return 0


# ---------------------------------------------------------------- fake Drive (tests and rehearsal)
def fake_upload(ctx, upload_path, drive_dir, rb_dir):
    up = json.load(open(upload_path))
    os.makedirs(drive_dir, exist_ok=True); os.makedirs(rb_dir, exist_ok=True)
    ids = {}
    for f in up["files"]:
        did = "FAKE-" + f["sha256"][:16]
        shutil.copy(f["localPath"], os.path.join(drive_dir, did))
        shutil.copy(os.path.join(drive_dir, did), os.path.join(rb_dir, f["name"]))
        ids[f["name"]] = did
    p = os.path.join(rb_dir, "ids.json")
    jdump(ids, p)
    return p


def cmd_simulate(ctx, a):
    rc = cmd_prepare(ctx, a)
    if rc or a.dry_run:
        return rc
    stamp = ctx.last_stamp
    st = load_state(ctx, stamp)
    while st["stage"] in HANDLERS:
        n = max(int(k) for k in st["uploads"])
        rb = os.path.join(a.fake_drive, f"readback-{stamp}-{n}")
        ids = fake_upload(ctx, st["uploads"][str(n)], os.path.join(a.fake_drive, "drive"), rb)
        ns = argparse.Namespace(stamp=stamp, ids=ids, readback=rb, keep_locks=a.keep_locks)
        cmd_step(ctx, ns)
        st = load_state(ctx, stamp)
    print(f"SIMULATED {stamp}: {st['stage']}")
    return 0


def main(argv=None):
    common = argparse.ArgumentParser(add_help=False)
    common.add_argument("--root", default=ROOT)
    common.add_argument("--payload-dir", default="/home/claude/out")
    common.add_argument("--ship-dir", default=None)
    common.add_argument("--audit-dir", default="/home/claude/audit")
    common.add_argument("--peer-dir", default="/home/claude/peer")
    common.add_argument("--config", default=None)
    common.add_argument("--no-git", action="store_true", help="do not pull/commit/push (the outbox seq is then only as safe as the local file)")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)

    def prep_args(p):
        p.add_argument("--session", required=True)
        p.add_argument("--holder", required=True, choices=batch_lock.HOLDERS)
        p.add_argument("--item", action="append", required=True)
        p.add_argument("--auditor", default=None)
        p.add_argument("--note", default=None)
        p.add_argument("--stamp", default=None)
        p.add_argument("--ttl-min", type=int, default=120)
        p.add_argument("--dry-run", action="store_true")
    prep_args(sub.add_parser("prepare", parents=[common]))
    sim = sub.add_parser("simulate", parents=[common]); prep_args(sim)
    sim.add_argument("--fake-drive", required=True); sim.add_argument("--keep-locks", action="store_true")
    for name in ("next", "finish", "message", "send", "done"):
        p = sub.add_parser(name, parents=[common])
        p.add_argument("stamp"); p.add_argument("--ids", required=True); p.add_argument("--readback", required=True)
        p.add_argument("--keep-locks", action="store_true")
    p = sub.add_parser("status", parents=[common]); p.add_argument("stamp")
    p = sub.add_parser("package-window", parents=[common]); p.add_argument("--session", default=None); p.add_argument("--now", default=None)
    a = ap.parse_args(argv)
    ctx = Ctx(a)
    try:
        if a.cmd == "prepare":
            return cmd_prepare(ctx, a)
        if a.cmd == "simulate":
            return cmd_simulate(ctx, a)
        if a.cmd == "next":
            return cmd_step(ctx, a)
        if a.cmd in NAMED:
            return cmd_step(ctx, a, a.cmd)
        if a.cmd == "status":
            st = load_state(ctx, a.stamp)
            print(json.dumps({k: st[k] for k in ("stamp", "stage", "session", "holder", "history")}, indent=1)); return 0
        if a.cmd == "package-window":
            return cmd_window(ctx, a)
    except ShipError as e:
        print(f"SHIP STOPPED: {e}")
        return 1
    return 2


if __name__ == "__main__":
    sys.exit(main())
