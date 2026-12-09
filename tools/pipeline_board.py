"""pipeline_board.py - LC-D20f live pipeline board (and the LC-D21 IDLE flag).

One row per depth batch family (Dxxx): occupations, latest revision, stage, when it entered that stage, hours in stage,
next action, lock holder and owner decisions. Writes /home/claude/out/board/pipeline.json and prints a compact table.

Stages: BUILDING | ATTACK_ROUND_n | REPAIR | READY_TO_SEND | IN_REVIEW | HELD | CERTIFIED | WITHDRAWN | OWNER_DECISION,
or UNKNOWN with the reason when the evidence does not settle it. Nothing is guessed: every row lists the evidence used.

Sources: payloads CL-ONET-<date>-Dxxx-rN.json in --out-dir; authoring/batch_dxxxrN.py specs; audit verdicts from
--audit-dir JSON files ({target|targetSha256, verdict, round} at top level or under "summary") and from commit subjects
("AUDIT-X (Dxxx round n, NOT FIT ..."); attack fixtures tests/fixtures/AUDIT-*; messages/ and --peer-dir (REVIEW_REQUEST,
REVIEW_RESULT, HOLD, ACK withdrawals, DECISION_NEEDED); outbox/CL-OUTBOX.json; scope/DEPTH-CLAIMS.json; decisions/;
state/ATLAS-STATE.json (depthCertifiedIds); locks/BATCH-LOCKS.json.

usage: python3 tools/pipeline_board.py [--out-dir DIR] [--audit-dir DIR] [--peer-dir DIR] [--board-out FILE] [--now ISO] [--quiet]
LC-D21: the board flags IDLE when fewer than two lanes are active (BUILDING, ATTACK_ROUND_n or REPAIR)."""
import argparse, datetime, glob, hashlib, json, os, re, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import batch_lock  # noqa: E402

FMT = "%Y-%m-%dT%H:%M:%SZ"
PAYLOAD = re.compile(r"^CL-ONET-(\d{8})-(D\d{3})-r(\d+)\.json$")
ACTIVE_LANES = ("BUILDING", "ATTACK_ROUND", "REPAIR")
FIT_VERDICTS = {"FIT", "OWNER_EXCEPTION"}


def iso(ts):
    return datetime.datetime.fromtimestamp(ts, datetime.timezone.utc).strftime(FMT)


def parse(s):
    return datetime.datetime.strptime(s, FMT).replace(tzinfo=datetime.timezone.utc)


def sha(path):
    return hashlib.sha256(open(path, "rb").read()).hexdigest()


def load_json(p):
    try:
        return json.load(open(p))
    except Exception:  # noqa: BLE001
        return None


def audit_summary(d):
    """{target, targetSha256, verdict, round, exception} from an attack-round result: the LC-D20c format
    (authoring/ATTACKER_BRIEF.md: payload {file, sha256}, verdict, round) or the older {summary: {target, targetSha256, ...}}."""
    if not isinstance(d, dict):
        return None
    if isinstance(d.get("payload"), dict) and "verdict" in d:
        p = d["payload"]
        return {"target": p.get("file") or p.get("path"), "targetSha256": p.get("sha256"), "verdict": d["verdict"],
                "round": d.get("round"), "exception": d.get("exception"), "format": "LC-D20c"}
    s = d.get("summary") if isinstance(d.get("summary"), dict) else d
    if isinstance(s, dict) and "verdict" in s and ("target" in s or "targetSha256" in s):
        return {"target": s.get("target"), "targetSha256": s.get("targetSha256"), "verdict": s["verdict"], "round": s.get("round"),
                "exception": s.get("exception"), "format": "summary"}
    return None


def check_audit(root, audit_path, payload_path):
    """(ok, line) from tools/check_audit.py (LC-D20c), or (None, reason) when the script is not on the branch."""
    script = os.path.join(root, "tools", "check_audit.py")
    if not os.path.exists(script):
        return None, "tools/check_audit.py not present"
    r = subprocess.run([sys.executable, "-I", script, audit_path, "--payload", payload_path], capture_output=True, text=True)
    lines = (r.stdout + r.stderr).strip().splitlines()
    return r.returncode == 0, (lines[-1] if lines else f"rc={r.returncode}")


def norm_verdict(v):
    v = str(v or "").upper().replace("-", "_").replace(" ", "_")
    return "NOT_FIT" if v in ("NOT_FIT", "NOTFIT", "UNFIT") else v


# ---------------------------------------------------------------- collectors
def collect_payloads(out_dir):
    fam = {}
    for p in glob.glob(os.path.join(out_dir, "CL-ONET-*-D*-r*.json")):
        m = PAYLOAD.match(os.path.basename(p))
        if m:
            fam.setdefault(m.group(2), {})[int(m.group(3))] = {"path": p, "file": os.path.basename(p), "mtime": iso(os.path.getmtime(p))}
    return fam


def collect_specs(root):
    out = {}
    for p in glob.glob(os.path.join(root, "authoring", "batch_d*.py")):
        m = re.match(r"batch_d(\d{3})(?:r(\d+))?\.py$", os.path.basename(p))
        if m:
            out.setdefault("D" + m.group(1), {})[int(m.group(2) or 1)] = {"file": os.path.relpath(p, root), "mtime": iso(os.path.getmtime(p))}
    return out


def collect_messages(root, peer_dir):
    seen = {}
    paths = glob.glob(os.path.join(root, "messages", "MSG-*.json"))
    if peer_dir and os.path.isdir(peer_dir):
        paths += glob.glob(os.path.join(peer_dir, "**", "*.json"), recursive=True)
    for p in paths:
        m = load_json(p)
        if isinstance(m, dict) and m.get("schema") == "peopleworks.atlas.message.v1" and m.get("messageId"):
            seen.setdefault(m["messageId"], m)
    return sorted(seen.values(), key=lambda m: m["timestampUtc"])


def batch_revs_in(m):
    """{(Dxxx, rev)} named by a message's payload refs and by 'Dxxx-rN' tokens in its summary."""
    out = set()
    for r in m.get("refs", []):
        mm = PAYLOAD.match(r["file"])
        if mm:
            out.add((mm.group(2), int(mm.group(3))))
    for b, rv in re.findall(r"\b(D\d{3})-r(\d+)\b", m.get("summary", "")):
        out.add((b, int(rv)))
    return out


def withdrawn_in(m):
    """Batch revisions a Claude message withdraws: tokens in the clause that says WITHDRAWN/withdraw."""
    out = set()
    for clause in m.get("summary", "").split(";"):
        out |= {(b, int(rv)) for b, rv in re.findall(r"\b(D\d{3})-r(\d+)\b(?=[^;]{0,80}?withdrawn)", clause, re.I)}
    return out


def collect_audits(audit_dir, payloads, root):
    """[{batch, rev|None, round|None, verdict, file, atUtc, source}] from audit JSON summaries and commit subjects."""
    out = []
    by_sha = {}
    for b, revs in payloads.items():
        for rv, info in revs.items():
            if os.path.getsize(info["path"]) < 50_000_000:
                by_sha[sha(info["path"])] = (b, rv)
    if audit_dir and os.path.isdir(audit_dir):
        for p in glob.glob(os.path.join(audit_dir, "**", "*.json"), recursive=True):
            s = audit_summary(load_json(p))
            if not s:
                continue
            hit = by_sha.get(s.get("targetSha256"))
            if not hit:
                mm = PAYLOAD.match(os.path.basename(str(s.get("target", ""))))
                hit = (mm.group(2), int(mm.group(3))) if mm else None
            if hit:
                out.append({"batch": hit[0], "rev": hit[1], "round": s.get("round"), "verdict": norm_verdict(s["verdict"]),
                            "exception": s.get("exception"), "file": os.path.relpath(p, audit_dir), "path": p,
                            "sha256": sha(p), "atUtc": iso(os.path.getmtime(p)), "source": "audit-file", "format": s["format"],
                            "shaMatches": s.get("targetSha256") in by_sha if s.get("targetSha256") else None})
    try:
        log = subprocess.run(["git", "-C", root, "log", "--format=%cI%x09%s", "-400"], capture_output=True, text=True, timeout=20).stdout
    except Exception:  # noqa: BLE001
        log = ""
    for line in log.splitlines():
        if "\t" not in line:
            continue
        when, subj = line.split("\t", 1)
        at = datetime.datetime.fromisoformat(when).astimezone(datetime.timezone.utc).strftime(FMT)
        for name, b, rnd, verdict in re.findall(r"(AUDIT-[A-Z0-9-]+) \((D\d{3}) round (\d+)[,:]? (NOT FIT|FIT)", subj):
            out.append({"batch": b, "rev": None, "round": int(rnd), "verdict": norm_verdict(verdict), "file": name, "atUtc": at, "source": "commit"})
        for b, rv, rnd in re.findall(r"\b(D\d{3})-r(\d+) FIT at round (\d+)", subj):
            out.append({"batch": b, "rev": int(rv), "round": int(rnd), "verdict": "FIT", "file": None, "atUtc": at, "source": "commit"})
    # commit audits name no revision: bind each to the newest payload revision written before the commit
    for a in out:
        if a["rev"] is None and a["batch"] in payloads:
            older = [rv for rv, i in payloads[a["batch"]].items() if i["mtime"] <= a["atUtc"]]
            a["rev"] = max(older) if older else None
    return out


def collect_fixtures(root, code_to_batch):
    out = {}
    for p in glob.glob(os.path.join(root, "tests", "fixtures", "*.json")):
        d = load_json(p)
        if isinstance(d, list):
            codes = {x.get("code") for x in d if isinstance(x, dict)}
            for b in {code_to_batch[c] for c in codes if c in code_to_batch}:
                out.setdefault(b, []).append({"file": os.path.basename(p), "attacks": len(d), "atUtc": iso(os.path.getmtime(p))})
    return out


def collect_decisions(root):
    out = {}
    for p in sorted(glob.glob(os.path.join(root, "decisions", "CL-OWNER-*.json"))):
        s = open(p).read()
        d = load_json(p) or {}
        for b in set(re.findall(r"\bD\d{3}\b", s)):
            out.setdefault(b, []).append({"alias": d.get("alias") or os.path.basename(p), "atUtc": d.get("timestampUtc", ""),
                                          "exception": bool(re.search(r"exception|round", s, re.I))})
    return out


# ---------------------------------------------------------------- stage logic
def build(root=ROOT, out_dir="/home/claude/out", audit_dir="/home/claude/audit", peer_dir="/home/claude/peer", now=None):
    now = now or datetime.datetime.now(datetime.timezone.utc).strftime(FMT)
    payloads = collect_payloads(out_dir)
    specs = collect_specs(root)
    msgs = collect_messages(root, peer_dir)
    outbox = load_json(os.path.join(root, "outbox", "CL-OUTBOX.json")) or {"entries": []}
    seq_of = {e["messageId"]: e["seq"] for e in outbox.get("entries", [])}
    claims = (load_json(os.path.join(root, "scope", "DEPTH-CLAIMS.json")) or {}).get("claims", [])
    state = load_json(os.path.join(root, "state", "ATLAS-STATE.json")) or {}
    certified = set(state.get("depthCertifiedIds") or [])
    locks = batch_lock.load(os.path.join(root, "locks", "BATCH-LOCKS.json"))
    decisions = collect_decisions(root)
    audits = collect_audits(audit_dir, payloads, root)

    occ, code_to_batch = {}, {}
    for b, revs in payloads.items():
        d = load_json(revs[max(revs)]["path"]) or {}
        occ[b] = [{"code": r.get("occupationId"), "title": r.get("title")} for r in d.get("records", [])] or \
                 [{"code": c, "title": None} for c in d.get("exactIdList", [])]
        for o in occ[b]:
            code_to_batch[o["code"]] = b
    for c in claims:
        mm = re.search(r"-(D\d{3})-r\d+$", c.get("batch") or "")
        if mm:
            code_to_batch.setdefault(c["code"], mm.group(1))
            if mm.group(1) not in occ:
                occ.setdefault(mm.group(1), []).append({"code": c["code"], "title": None})
    fixtures = collect_fixtures(root, code_to_batch)

    sent, results, withdrawn, dneeded = {}, {}, {}, {}
    for m in msgs:
        brs = batch_revs_in(m)
        if m["from"] == "Claude" and m["type"] == "REVIEW_REQUEST":
            for r in m.get("refs", []):
                mm = PAYLOAD.match(r["file"])
                if mm:
                    sent.setdefault((mm.group(2), int(mm.group(3))), []).append({"messageId": m["messageId"], "atUtc": m["timestampUtc"], "seq": seq_of.get(m["messageId"])})
        if m["from"] == "Claude":
            for br in withdrawn_in(m):
                withdrawn.setdefault(br, []).append({"messageId": m["messageId"], "atUtc": m["timestampUtc"]})
        if m["from"] == "Claude" and m["type"] == "DECISION_NEEDED":
            for b in set(re.findall(r"\bD\d{3}\b", m.get("summary", ""))):
                dneeded.setdefault(b, []).append({"messageId": m["messageId"], "atUtc": m["timestampUtc"]})
        if m["from"] != "Claude" and m["type"] in ("REVIEW_RESULT", "HOLD"):
            for br in brs:
                results.setdefault(br, []).append({"messageId": m["messageId"], "from": m["from"], "verdict": m.get("verdict") or "HOLD", "atUtc": m["timestampUtc"]})

    families = sorted(set(payloads) | {b for b, _ in sent} | {c.get("batch", "")[-8:-4] for c in claims if re.search(r"-D\d{3}-r\d+$", c.get("batch") or "")})
    families = [b for b in families if re.match(r"^D\d{3}$", b)]
    rows = []
    for b in families:
        revs = payloads.get(b, {})
        sent_revs = [rv for (bb, rv) in sent if bb == b]
        latest = max(list(revs) + sent_revs) if (revs or sent_revs) else None
        spec_revs = specs.get(b, {})
        evidence, stage, since, nxt, reason = [], None, None, None, None
        fam_audits = sorted([a for a in audits if a["batch"] == b], key=lambda a: a["atUtc"])
        r_audits = [a for a in fam_audits if a["rev"] == latest]
        rounds = [a["round"] for a in fam_audits if isinstance(a.get("round"), int)]
        ids = [o["code"] for o in occ.get(b, []) if o.get("code")]
        lk = locks.get(b)
        lk = lk if batch_lock.active(lk, now) else None
        dec = decisions.get(b, [])
        exc = [d["alias"] for d in dec if d["exception"]]
        r_sent = sorted(sent.get((b, latest), []), key=lambda x: x["atUtc"])
        r_wd = sorted(withdrawn.get((b, latest), []), key=lambda x: x["atUtc"])
        r_res = sorted(results.get((b, latest), []), key=lambda x: x["atUtc"])
        newer_spec = max((rv for rv in spec_revs if latest is None or rv > latest), default=None)
        if latest is not None and latest not in revs:
            evidence.append(f"payload r{latest} not found in {out_dir} (known only from messages/claims)")
        if r_sent:
            evidence.append("sent " + ", ".join(f"{s['messageId']} (seq {s['seq']})" for s in r_sent))
        if r_audits:
            evidence += [f"audit {a['file'] or ''} round {a.get('round')} {a['verdict']} ({a['source']})" for a in r_audits]
        if fixtures.get(b):
            evidence.append("attack fixtures: " + ", ".join(f"{f['file']}({f['attacks']})" for f in fixtures[b]))
        pend_dec = [d for d in dneeded.get(b, []) if d["atUtc"] > max([x["atUtc"] for x in dec] + [revs.get(latest, {}).get("mtime", "")])]

        if ids and all(i in certified for i in ids):
            stage, since, nxt = "CERTIFIED", None, "none (depth-certified in state)"
            reason = None
        elif r_sent and r_wd and r_wd[-1]["atUtc"] >= r_sent[-1]["atUtc"]:
            stage, since = "WITHDRAWN", r_wd[-1]["atUtc"]
            nxt = f"repair as r{latest + 1}" if newer_spec is None else f"finish r{newer_spec} ({spec_revs[newer_spec]['file']})"
            evidence.append("withdrawn by " + r_wd[-1]["messageId"])
            if newer_spec is not None:
                stage, since = "BUILDING", spec_revs[newer_spec]["mtime"]
                evidence.append(f"r{latest} withdrawn ({r_wd[-1]['messageId']}); spec {spec_revs[newer_spec]['file']}")
        elif r_sent:
            holds = [r for r in r_res if r["atUtc"] >= r_sent[-1]["atUtc"] and r["verdict"] in ("HOLD", "MIXED")]
            passes = [r for r in r_res if r["atUtc"] >= r_sent[-1]["atUtc"] and r["verdict"] == "PASS"]
            if holds:
                stage, since = "HELD", holds[-1]["atUtc"]
                nxt = f"repair per {holds[-1]['from']} HOLD {holds[-1]['messageId']}" + (f"; spec r{newer_spec} exists" if newer_spec else "")
                if newer_spec is not None:
                    stage, since = "BUILDING", spec_revs[newer_spec]["mtime"]
                    evidence.append(f"r{latest} HELD by {holds[-1]['messageId']}")
            else:
                stage, since = "IN_REVIEW", r_sent[-1]["atUtc"]
                nxt = "await REVIEW_RESULT from ChatGPT and Antigravity" + (f" ({len(passes)} PASS so far, not yet certified in state)" if passes else "")
        elif newer_spec is not None:
            stage, since = "BUILDING", spec_revs[newer_spec]["mtime"]
            nxt = f"build r{newer_spec} from {spec_revs[newer_spec]['file']}, depth_check, then attack round {max(rounds, default=0) + 1}"
            if r_audits:
                evidence.append(f"r{latest} last audit {r_audits[-1]['verdict']}")
        elif pend_dec:
            stage, since = "OWNER_DECISION", pend_dec[-1]["atUtc"]
            nxt = f"owner answers {pend_dec[-1]['messageId']}"
        elif r_audits and r_audits[-1]["verdict"] in FIT_VERDICTS:
            a = r_audits[-1]
            ok, line = (None, "")
            if a.get("path") and a.get("format") == "LC-D20c" and latest in revs:
                ok, line = check_audit(root, a["path"], revs[latest]["path"])
                evidence.append(f"check_audit: {line}")
            if ok is False:
                stage, since = "UNKNOWN", a["atUtc"]
                reason = f"{a['file']} claims {a['verdict']} but check_audit.py refuses it ({line})"
                nxt = "re-run or complete the attack round until check_audit.py prints AUDIT_FIT"
            else:
                stage, since = "READY_TO_SEND", a["atUtc"]
                nxt = "ship in the next hourly package (tools/ship.py package-window)"
        elif r_audits and r_audits[-1]["verdict"] == "NOT_FIT":
            a = r_audits[-1]
            stage, since = "REPAIR", a["atUtc"]
            nxt = f"repair r{latest} findings of {a['file']} (round {a.get('round')}) as r{latest + 1}"
            if (a.get("round") or 0) >= 3 and not exc:
                nxt += "; after 3 rounds LC-D19 needs DECISION_NEEDED to the owner"
        elif latest is not None and latest in revs and fam_audits:
            n = max(rounds, default=0) + 1
            stage, since = f"ATTACK_ROUND_{n}", revs[latest]["mtime"]
            nxt = f"independent non-author attack round {n} on r{latest}"
        else:
            stage = "UNKNOWN"
            reason = (f"no audit verdict for r{latest} in the audit dir or commit log, not sent, no newer spec"
                      if latest is not None else "no payload, message or claim names a revision")
            nxt = "record the attack round result (audit JSON with target, verdict, round) or send/withdraw"
        if lk and lk.get("session"):
            evidence.append(f"lock {lk['holder']} {lk['session']} until {lk['expiresUtc']}")
        hours = round((parse(now) - parse(since)).total_seconds() / 3600, 1) if since else None
        rows.append({"batch": b, "occupations": occ.get(b, []), "latestRev": f"r{latest}" if latest is not None else None,
                     "latestPayload": revs.get(latest, {}).get("file"), "stage": stage, "unknownReason": reason,
                     "lastChangeUtc": since, "hoursInStage": hours, "nextAction": nxt,
                     "ownerException": exc[-1] if exc else None, "decisions": [d["alias"] for d in dec],
                     "lock": lk, "attackRoundsSeen": sorted(set(rounds)), "evidence": evidence})
    active_lanes = [r["batch"] for r in rows if r["stage"].startswith(ACTIVE_LANES)]
    return {"schema": "peopleworks.atlas.pipeline-board.v1", "generatedUtc": now,
            "sources": {"root": root, "outDir": out_dir, "auditDir": audit_dir, "peerDir": peer_dir},
            "activeLanes": active_lanes, "idle": len(active_lanes) < 2,
            "idleRule": "LC-D21: at least two lanes BUILDING, ATTACK_ROUND_n or REPAIR; IDLE means start new lanes from the next unclaimed O*NET 31.0 codes (1-2 occupations per batch)",
            "rows": rows}


def table(board):
    lines = [f"{'batch':<5} {'rev':<4} {'stage':<15} {'since (UTC)':<17} {'h':>5}  {'lock':<10} occupations / next action"]
    for r in board["rows"]:
        occ = "; ".join(f"{o['code']} {(o['title'] or '')[:28]}" for o in r["occupations"][:3]) + (f" +{len(r['occupations']) - 3}" if len(r["occupations"]) > 3 else "")
        lk = (r["lock"] or {}).get("holder") or "-"
        since = (r["lastChangeUtc"] or "-")[5:16].replace("T", " ")
        h = "-" if r["hoursInStage"] is None else f"{r['hoursInStage']:.1f}"
        lines.append(f"{r['batch']:<5} {r['latestRev'] or '-':<4} {r['stage']:<15} {since:<17} {h:>5}  {lk:<10} {occ}")
        lines.append(f"{'':<50}-> {r['nextAction']}" + (f"  [UNKNOWN: {r['unknownReason']}]" if r["unknownReason"] else "")
                     + (f"  [exception {r['ownerException']}]" if r["ownerException"] else ""))
    lines.append(f"active lanes: {len(board['activeLanes'])} {board['activeLanes']}" + ("  ** IDLE (LC-D21): start new lanes **" if board["idle"] else ""))
    return "\n".join(lines)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--root", default=ROOT)
    ap.add_argument("--out-dir", default="/home/claude/out")
    ap.add_argument("--audit-dir", default="/home/claude/audit")
    ap.add_argument("--peer-dir", default="/home/claude/peer")
    ap.add_argument("--board-out", default=None, help="default <out-dir>/board/pipeline.json")
    ap.add_argument("--now", default=None)
    ap.add_argument("--quiet", action="store_true")
    a = ap.parse_args(argv)
    board = build(a.root, a.out_dir, a.audit_dir, a.peer_dir, a.now)
    out = a.board_out or os.path.join(a.out_dir, "board", "pipeline.json")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    open(out, "w").write(json.dumps(board, indent=1) + "\n")
    if not a.quiet:
        print(table(board))
        print(f"board: {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
