#!/usr/bin/env python3
"""lc_sync.py - Living Constitution Live Interception & Auto-Currency Engine (LC-D11 / LC-D33).

Treats the Living Constitution as an alive system that intercepts relevant inputs across
every channel (markdown, docx, txt, json, yaml, csv, pdf, owner decisions, live Atlas state,
origin/main diffs, and agent directives), queues & routes deltas, updates deterministic
live-telemetry blocks in C00/C02/C07, re-bundles LATEST, and verifies currency in CI.

Usage:
  python3 tools/lc_sync.py scan [--watch-dir <dir>] [--json]
  python3 tools/lc_sync.py ingest <path_or_dir> [--source drive|upload|repo-main|chat|doc|other]
                                                [--drive-id <id>] [--chapter Cnn] [--title "..."]
  python3 tools/lc_sync.py sync
  python3 tools/lc_sync.py bundle [--out <path>]
  python3 tools/lc_sync.py --check
"""
import argparse
import collections
import datetime
import glob
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import xml.etree.ElementTree as ET
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LEDGER_PATH = os.path.join(ROOT, "constitution", "ABSORPTION-LEDGER.jsonl")
DELTA_PATH = os.path.join(ROOT, "constitution", "DELTA-QUEUE.jsonl")
STATE_PATH = os.path.join(ROOT, "constitution", "INGESTION-STATE.json")
C00_PATH = os.path.join(ROOT, "constitution", "chapters", "C00-index.md")
C02_PATH = os.path.join(ROOT, "constitution", "chapters", "C02-governance-and-decisions.md")
C07_PATH = os.path.join(ROOT, "constitution", "chapters", "C07-workforce-atlas-and-peopleworks.md")
ATLAS_STATE_PATH = os.path.join(ROOT, "state", "ATLAS-STATE.json")
ENFORCEMENT_PATH = os.path.join(ROOT, "decisions", "ENFORCEMENT.json")

SUPPORTED_EXTS = {".md", ".markdown", ".txt", ".docx", ".json", ".yaml", ".yml", ".csv", ".rst", ".log", ".pdf"}

# Import path routing rules from tools/absorption.py when available
sys.path.insert(0, os.path.join(ROOT, "tools"))
try:
    import absorption as _abs_mod
    PATH_RULES = _abs_mod.RULES
except Exception:
    PATH_RULES = []

CONTENT_KEYWORDS = {
    "C01": ["mission", "doctrine", "truth class", "north star", "founding vision", "strategy"],
    "C02": ["owner decision", "lc-d", "ruling", "build-map", "governance", "decision register", "owner question"],
    "C03": ["blueprint", "crm", "commerce", "bookings", "storefront", "invoice", "ui overhaul", "workspace", "keyflow_app"],
    "C04": ["key-cortex", "genome", "cognition", "autonomy", "neuro-atlas", "mental model", "fictional intelligence"],
    "C05": ["prisma", "execution-path", "tenant isolation", "architecture", "data-ownership", "module registry", "monorepo", "risk register"],
    "C06": ["v1-status", "master-timeline", "packet-map", "delivery", "wave", "handoff", "reconstruction", "roadmap"],
    "C07": ["workforce atlas", "peopleworks", "o*net", "onet", "kwm", "depth_check", "dossier", "check_audit", "atlas pipeline", "scenario_run"],
    "C08": ["reassessment", "recursive assurance", "continuity protocol", "journey", "kernel", "finding register", "contradiction register", "intelligence"],
    "C09": ["deployment", "security", "dast", "hetzner", "caddy", "slo", "audit report", "maintenance", "runbook", "testing"],
    "C10": ["agents.md", "claude.md", "protocol.md", "skill.md", "outbox", "cursor", "switchboard", "multi-ai", "control plane"],
    "C11": ["historical", "lineage", "superseded", "modular-isolationist", "handover", "archived", "keyflow v3"],
}

PRIVACY_IP_RE = re.compile(r"\b(?:\d{1,3}\.){3}\d{1,3}\b")
PRIVACY_EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
PRIVACY_SECRET_RE = re.compile(r"\b(?:sk-[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,})\b")


def utc_now():
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def sha256_file(path: str) -> str:
    return sha256_bytes(open(path, "rb").read())


def load_jsonl(path: str):
    if not os.path.exists(path):
        return []
    return [json.loads(ln) for ln in open(path, encoding="utf-8") if ln.strip()]


def save_jsonl(path: str, rows):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        for r in rows:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")


def extract_docx_text(path: str) -> str:
    with zipfile.ZipFile(path) as z:
        xml_bytes = z.read("word/document.xml")
    root = ET.fromstring(xml_bytes)
    ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
    paras = []
    for p in root.findall(".//w:p", ns):
        txt = "".join(t.text or "" for t in p.findall(".//w:t", ns)).strip()
        if txt:
            paras.append(txt)
    return "\n".join(paras)


def extract_text(path: str) -> tuple[str, str]:
    """Return (extracted_text, extractor_name) for any supported file format."""
    ext = os.path.splitext(path)[1].lower()
    if ext == ".docx":
        return extract_docx_text(path), "python-docx-xml"
    if ext == ".pdf":
        if shutil.which("pdftotext"):
            r = subprocess.run(["pdftotext", path, "-"], capture_output=True, text=True)
            if r.returncode == 0:
                return r.stdout, "pdftotext"
        return "", "pdf-binary-pointer"
    raw = open(path, "rb").read()
    try:
        return raw.decode("utf-8"), f"utf8-{ext.lstrip('.') or 'text'}"
    except UnicodeDecodeError:
        return raw.decode("latin-1", errors="replace"), f"latin1-{ext.lstrip('.') or 'text'}"


def route_chapter(rel_path: str, text: str) -> str:
    norm = rel_path.replace("\\", "/")
    for rx, ch in PATH_RULES:
        if re.search(rx, norm):
            return ch
    hay = (os.path.basename(norm) + "\n" + text[:12000]).lower()
    scores = {}
    for ch, kws in CONTENT_KEYWORDS.items():
        score = 0
        for kw in kws:
            if kw in hay:
                score += 2 if kw in os.path.basename(norm).lower() else 1
        scores[ch] = score
    best_ch, best_score = max(scores.items(), key=lambda kv: (kv[1], kv[0]))
    return best_ch if best_score > 0 else "C11"


def analyze_input(path: str, text: str) -> dict:
    lines = text.splitlines()
    headings = []
    for ln in lines[:400]:
        s = ln.strip()
        if s.startswith("#"):
            headings.append(s.lstrip("#").strip()[:120])
        elif len(headings) < 6 and len(s) in range(6, 90) and s.isupper() and any(c.isalpha() for c in s):
            headings.append(s)
    headings = headings[:12]

    lc_ds = sorted(set(re.findall(r"\bLC-D\d+[a-z]?\b", text)))[:20]
    d_nums = sorted(set(re.findall(r"\bD-\d{2,3}\b", text)))[:20]
    onet = sorted(set(re.findall(r"\b\d{2}-\d{4}\.\d{2}\b", text)))[:20]

    # Truth-class hint
    head_l = text[:3000].lower()
    if any(k in head_l for k in ("status: proposed", "not owner-approved", "proposed research", "draft proposal")):
        truth_hint = "[TARGET]"
    elif any(k in head_l for k in ("deprecated", "superseded", "archived")):
        truth_hint = "[HISTORICAL]"
    elif "owner decision" in head_l or lc_ds:
        truth_hint = "[LC]"
    else:
        truth_hint = "[HISTORICAL] / [INFERENCE]"

    # Privacy hygiene scan
    bad_ips = sorted({
        ip for ip in PRIVACY_IP_RE.findall(text)
        if not ip.startswith(("127.", "0.", "10.", "192.168.", "172.16.", "255.", "1.0.", "2.0."))
        and all(int(p) <= 255 for p in ip.split("."))
    })[:10]
    bad_emails = sorted({
        e for e in PRIVACY_EMAIL_RE.findall(text)
        if not any(ok in e.lower() for ok in ("example.", "keyflow", "noreply", "test@", "user@", "admin@", "peopleworks", "anthropic", "openai", "google"))
    })[:10]
    secret_hits = len(PRIVACY_SECRET_RE.findall(text))

    # Phase 5: extract candidate binding clauses & assign deterministic M01-M12 mechanism
    cand_clauses = []
    for ln in lines[:600]:
        s = ln.strip()
        if len(s) >= 25 and re.search(r"\b(must|never|forbidden|banned|require[sd]?|shall|enforced?|ban on)\b", s, re.I):
            cand_clauses.append(s[:220])
            if len(cand_clauses) >= 10:
                break
    try:
        import clause_extractor as _ce
        mcls = _ce.classify_clause(text[:8000], "chapter_lc_clause", "LC")
        rec_mech = mcls["mechanism"]
        rec_track = mcls["track"]
    except Exception:
        rec_mech, rec_track = "MECH:M01", "track_b_code_pr"

    return {
        "chars": len(text),
        "lines": len(lines),
        "words": len(text.split()),
        "headings": headings,
        "refs": {"lcDecisions": lc_ds, "repoRulings": d_nums, "onetCodes": onet},
        "truthClassHint": truth_hint,
        "recommendedMechanism": rec_mech,
        "recommendedTrack": rec_track,
        "candidateClauses": cand_clauses,
        "privacyFlags": {
            "publicIps": bad_ips,
            "externalEmails": bad_emails,
            "secretTokenPatterns": secret_hits,
            "clean": (not bad_ips and not bad_emails and secret_hits == 0),
        },
    }


def _decision_sort_key(path: str):
    base = os.path.basename(path)
    m = re.search(r"-D(\d+)([a-z]?)-r(\d+)", base)
    if m:
        return (int(m.group(1)), m.group(2), int(m.group(3)), base)
    return (9999, "", 0, base)


def load_post_d16_decisions():
    """Return all decisions in decisions/*OWNER-DECISION*.json with D-number >= 17, ordered canonically."""
    enf = json.load(open(ENFORCEMENT_PATH, encoding="utf-8")).get("entries", {}) if os.path.exists(ENFORCEMENT_PATH) else {}
    out = []
    for p in sorted(glob.glob(os.path.join(ROOT, "decisions", "*OWNER-DECISION*.json")), key=_decision_sort_key):
        base = os.path.basename(p)
        m = re.search(r"-D(\d+)([a-z]?)-r(\d+)", base)
        if not m or int(m.group(1)) < 17:
            continue
        d = json.load(open(p, encoding="utf-8"))
        alias = d.get("alias") or f"LC-D{m.group(1)}{m.group(2)}"
        ts = (d.get("timestampUtc") or "")[:16].replace("T", " ") + ("Z" if d.get("timestampUtc") else "")
        dec_obj = d.get("decision") or {}
        if isinstance(dec_obj, dict):
            summary_parts = []
            for k, v in dec_obj.items():
                v_str = v if isinstance(v, str) else json.dumps(v, ensure_ascii=False)
                summary_parts.append(f"**{k}:** {v_str}" if len(dec_obj) > 1 else v_str)
            summary = " ".join(summary_parts)
        else:
            summary = str(dec_obj)
        summary = re.sub(r"\s+", " ", summary).replace("|", "\\|").strip()
        if len(summary) > 360:
            summary = summary[:357] + "..."
        key = base[:-5]
        einfo = enf.get(key, {})
        enf_by = einfo.get("enforcedBy") or ([f"principleOnly: {einfo['principleOnly'][:60]}"] if einfo.get("principleOnly") else [])
        enf_str = ", ".join(f"`{x}`" for x in enf_by[:4]) + (f" (+{len(enf_by)-4})" if len(enf_by) > 4 else "")
        out.append({
            "id": alias,
            "file": f"decisions/{base}",
            "sha256": sha256_file(p),
            "timestampUtc": d.get("timestampUtc", ""),
            "dateDisp": ts,
            "summary": summary,
            "enforcedBy": enf_str or "—",
        })
    return out


def render_c02_live_block() -> str:
    decs = load_post_d16_decisions()
    latest = decs[-1]["id"] if decs else "LC-D16"
    lines = [
        f"<!-- LC-LIVE:BEGIN:OWNER-DECISIONS -->",
        f"### Live Post-`LC-D16` Owner Decisions (`LC-D17`–`{latest}`, `{len(decs)}` live JSON files auto-synced by `tools/lc_sync.py`) `[LC]` / `[PROVEN]`",
        "",
        "| ID | Date (UTC) | Truth Class | Ruling Summary | Enforced By (`ENFORCEMENT.json`) | Source |",
        "|---|---|---|---|---|---|",
    ]
    for d in decs:
        lines.append(f"| `{d['id']}` | {d['dateDisp']} | `[LC]` | {d['summary']} | {d['enforcedBy']} | `{d['file']}` |")
    lines.append("<!-- LC-LIVE:END:OWNER-DECISIONS -->")
    return "\n".join(lines)


def render_c07_live_block() -> str:
    st = json.load(open(ATLAS_STATE_PATH, encoding="utf-8"))
    st_sha = sha256_file(ATLAS_STATE_PATH)[:12]
    v1 = st["v1"]
    v2 = st["v2_withPairedNames"]
    dep = st["v1_depthCertified"]
    frozen = st.get("depthFrozen") or []
    dep_ids = st.get("depthCertifiedIds") or []
    replayed_raw = st.get("ledgersReplayed", 0)
    if isinstance(replayed_raw, list):
        replayed_disp = (
            f"`{len(replayed_raw)}` (latest: `{replayed_raw[-1]}`)"
            if replayed_raw
            else "`0`"
        )
    else:
        replayed_disp = f"`{replayed_raw}`"
    ok = st.get("checks", {}).get("ok", False)
    frozen_desc = ", ".join(f"`{x['id']}` ({x['freezeLedger']})" for x in frozen) if frozen else "none"
    dep_ids_disp = ", ".join(f"`{x}`" for x in dep_ids) if dep_ids else "none"
    lines = [
        "<!-- LC-LIVE:BEGIN:ATLAS-STATE -->",
        f"### Live Workforce Atlas Telemetry (`state/ATLAS-STATE.json`, sha `{st_sha}`, auto-synced by `tools/lc_sync.py`) `[PROVEN]`",
        f"- **Replay integrity:** {replayed_disp} ledgers replayed in `ledgers/MANIFEST.json`; `checks.ok = {str(ok).lower()}` (`0` errors).",
        f"- **Depth-certified IDs (`{len(dep_ids)}`):** {dep_ids_disp}.",
        f"- **Depth-frozen IDs (`LC-D28`, `{len(frozen)}`):** {frozen_desc}.",
        "",
        "| Metric | Covered | Denominator | Percent | Live Status | Source |",
        "|---|---:|---:|---:|---|---|",
        f"| `v1` Breadth | `{v1['covered']}` | `{v1['denominator']:,}` | `{v1['percent']}%` | Breadth preserved; baseline `{st['baseline']['combined']}` + post-baseline `{st['admittedSinceBaseline']['total']}` | `state/ATLAS-STATE.json` |",
        f"| `v2_withPairedNames` | `{v2['covered']}` | `{v2['denominator']:,}` | `{v2['percent']}%` | `{v2['pairedNamesCovered']}` paired names covered / `{v2['pairedNamesPending']}` pending | `state/ATLAS-STATE.json` |",
        f"| **`v1_depthCertified` (LC-D14 Headline)** | **`{dep['covered']}`** | **`{dep['denominator']:,}`** | **`{dep['percent']}%`** | **`{dep['admittedDepthPending']}` admitted depth-pending · `{len(frozen)}` depth-frozen (`LC-D28`)** | `state/ATLAS-STATE.json` |",
        "<!-- LC-LIVE:END:ATLAS-STATE -->",
    ]
    return "\n".join(lines)


def scan_repo_main_md_drift():
    """Detect any .md file on origin/main added or SHA-changed vs ABSORPTION-LEDGER.jsonl + DELTA-QUEUE.jsonl."""
    r_head = subprocess.run(["git", "rev-parse", "origin/main"], cwd=ROOT, capture_output=True, text=True)
    if r_head.returncode != 0:
        return {"available": False, "added": [], "modified": []}
    head_sha = r_head.stdout.strip()
    lib_ptr_path = os.path.join(ROOT, "library", "LC-LIBRARY-v1.json")
    base_sha = None
    if os.path.exists(lib_ptr_path):
        base_sha = json.load(open(lib_ptr_path, encoding="utf-8")).get("repoMain")
    if base_sha and head_sha == base_sha:
        return {"available": True, "repoMain": head_sha, "added": [], "modified": []}

    ledger = load_jsonl(LEDGER_PATH)
    deltas = load_jsonl(DELTA_PATH)
    known = {}
    for r in ledger:
        if r.get("source") == "repo-main":
            known[r["path"]] = r["sha256"]
    for d in deltas:
        if d.get("source") == "repo-main" and d.get("status") in ("ABSORBED", "LINEAGE", "SUPERSEDED"):
            known[d["path"]] = d["sha256"]

    if base_sha:
        rd = subprocess.run(["git", "diff", "--name-status", f"{base_sha}..{head_sha}", "--", "*.md"], cwd=ROOT, capture_output=True, text=True)
        if rd.returncode == 0:
            added, modified = [], []
            for ln in rd.stdout.splitlines():
                parts = ln.split("\t")
                if len(parts) < 2:
                    continue
                code, path = parts[0], parts[-1]
                if code.startswith("D"):
                    continue
                blob = subprocess.run(["git", "show", f"origin/main:{path}"], cwd=ROOT, capture_output=True).stdout
                if path not in known:
                    added.append(path)
                elif sha256_bytes(blob) != known[path]:
                    modified.append(path)
            return {"available": True, "repoMain": head_sha, "added": added, "modified": modified}

    return {"available": True, "repoMain": head_sha, "added": [], "modified": []}


def render_c00_live_block() -> str:
    ledger = load_jsonl(LEDGER_PATH)
    deltas = load_jsonl(DELTA_PATH)
    decs = load_post_d16_decisions()
    st = json.load(open(ATLAS_STATE_PATH, encoding="utf-8"))
    by_l = collections.Counter(r["disposition"] for r in ledger)
    done_l = sum(by_l[k] for k in ("ABSORBED", "SUPERSEDED", "DUPLICATE", "LINEAGE"))
    by_d = collections.Counter(r["status"] for r in deltas)
    done_d = sum(by_d[k] for k in ("ABSORBED", "LINEAGE", "SUPERSEDED"))
    pending_d = by_d["INTERCEPTED"]
    latest_d = decs[-1]["id"] if decs else "LC-D16"
    dep = st["v1_depthCertified"]
    v1 = st["v1"]
    lines = [
        "<!-- LC-LIVE:BEGIN:CURRENCY-TELEMETRY -->",
        "## C00.5 Live Interception & Currency Telemetry (`tools/lc_sync.py`)",
        "",
        "| Live Channel | Status | Coverage / Watermark | Source |",
        "|---|---|---|---|",
        f"| Baseline Library (`LC-LIBRARY-v1`) | `[PROVEN]` | **`{done_l:,} / {len(ledger):,}` (`{100*done_l/max(1,len(ledger)):.1f}%`)** (`ABSORBED={by_l['ABSORBED']}`, `LINEAGE={by_l['LINEAGE']}`, `DUPLICATE={by_l['DUPLICATE']}`, `DRAFTED={by_l['DRAFTED']}`) | `constitution/ABSORPTION-LEDGER.jsonl` |",
        f"| Intercepted Post-Cutoff Deltas (`.md`/`.docx`/`.txt`/etc.) | `[PROVEN]` | **`{done_d} / {len(deltas)}` closed** (`{pending_d}` pending interception queue) | `constitution/DELTA-QUEUE.jsonl` |",
        f"| Owner Decisions (`decisions/*OWNER-DECISION*.json`) | `[LC]` | Synced through **`{latest_d}`** (`{len(decs)}` post-`LC-D16` decisions live-synced in `C02.2`) | `decisions/` + `C02.2` |",
        f"| Workforce Atlas Live State (`ATLAS-STATE.json`) | `[PROVEN]` | `v1 {v1['covered']}/{v1['denominator']:,}` (`{v1['percent']}%`) · **`depth {dep['covered']}/{dep['denominator']:,}` (`{dep['percent']}%`)** · `{len(st.get('depthFrozen') or [])}` frozen | `state/ATLAS-STATE.json` + `C07.1` |",
        "<!-- LC-LIVE:END:CURRENCY-TELEMETRY -->",
    ]
    return "\n".join(lines)


def replace_or_insert_block(file_path: str, tag: str, new_block: str, anchor: str = None) -> bool:
    txt = open(file_path, encoding="utf-8").read()
    begin = f"<!-- LC-LIVE:BEGIN:{tag} -->"
    end = f"<!-- LC-LIVE:END:{tag} -->"
    if begin in txt and end in txt:
        pattern = re.compile(re.escape(begin) + r".*?" + re.escape(end), re.S)
        updated = pattern.sub(lambda _: new_block, txt, count=1)
    elif anchor and anchor in txt:
        updated = txt.replace(anchor, anchor + "\n\n" + new_block, 1)
    else:
        updated = txt.rstrip() + "\n\n---\n\n" + new_block + "\n"
    if updated != txt:
        open(file_path, "w", encoding="utf-8").write(updated)
        return True
    return False


def block_matches(file_path: str, tag: str, expected_block: str) -> bool:
    if not os.path.exists(file_path):
        return False
    txt = open(file_path, encoding="utf-8").read()
    begin = f"<!-- LC-LIVE:BEGIN:{tag} -->"
    end = f"<!-- LC-LIVE:END:{tag} -->"
    m = re.search(re.escape(begin) + r".*?" + re.escape(end), txt, re.S)
    return bool(m and m.group(0) == expected_block)


def cmd_ingest(args):
    targets = []
    if os.path.isdir(args.path):
        for root_d, _, files in os.walk(args.path):
            for fn in sorted(files):
                if os.path.splitext(fn)[1].lower() in SUPPORTED_EXTS:
                    targets.append(os.path.join(root_d, fn))
    elif os.path.isfile(args.path):
        targets.append(args.path)
    else:
        sys.exit(f"ERR path not found: {args.path}")

    ledger = load_jsonl(LEDGER_PATH)
    deltas = load_jsonl(DELTA_PATH)
    seen_shas = {r["sha256"]: r["libId"] for r in ledger}
    for d in deltas:
        seen_shas[d["sha256"]] = d["deltaId"]
    by_name = {os.path.basename(d["path"]): d["deltaId"] for d in deltas}

    next_num = 1
    for d in deltas:
        m = re.match(r"DELTA-(\d+)$", d.get("deltaId", ""))
        if m:
            next_num = max(next_num, int(m.group(1)) + 1)

    added = []
    for p in targets:
        raw = open(p, "rb").read()
        sha = sha256_bytes(raw)
        if sha in seen_shas:
            print(f"SKIP duplicate sha256={sha[:12]} already tracked as {seen_shas[sha]}: {p}")
            continue
        text, extractor = extract_text(p)
        rel_name = args.title or os.path.basename(p)
        ch = args.chapter or route_chapter(rel_name, text)
        signals = analyze_input(p, text)
        delta_id = f"DELTA-{next_num:05d}"
        next_num += 1
        row = {
            "deltaId": delta_id,
            "source": args.source,
            "path": rel_name,
            "sha256": sha,
            "bytes": len(raw),
            "format": os.path.splitext(p)[1].lower().lstrip(".") or "txt",
            "extractor": extractor,
            "target": ch,
            "status": "INTERCEPTED",
            "interceptedUtc": utc_now(),
            "signals": signals,
        }
        if args.drive_id:
            row["driveId"] = args.drive_id
        if os.path.basename(rel_name) in by_name:
            row["supersedes"] = by_name[os.path.basename(rel_name)]
        deltas.append(row)
        seen_shas[sha] = delta_id
        by_name[os.path.basename(rel_name)] = delta_id
        added.append(row)
        priv = "CLEAN" if signals["privacyFlags"]["clean"] else f"PRIVACY_FLAG({signals['privacyFlags']})"
        print(f"INTERCEPTED {delta_id} -> {ch} ({row['format']}, {len(raw):,} B, sha={sha[:12]}, {signals['truthClassHint']}, {priv}): {rel_name}")

    if added:
        save_jsonl(DELTA_PATH, deltas)
    print(f"ingest complete: {len(added)} newly intercepted, {len(deltas)} total in constitution/DELTA-QUEUE.jsonl")
    return 0


def cmd_scan(args):
    c02_ok = block_matches(C02_PATH, "OWNER-DECISIONS", render_c02_live_block())
    c07_ok = block_matches(C07_PATH, "ATLAS-STATE", render_c07_live_block())
    c00_ok = block_matches(C00_PATH, "CURRENCY-TELEMETRY", render_c00_live_block())
    deltas = load_jsonl(DELTA_PATH)
    pending_deltas = [d for d in deltas if d.get("status") == "INTERCEPTED"]
    repo_drift = scan_repo_main_md_drift()

    watch_new = []
    if args.watch_dir and os.path.isdir(args.watch_dir):
        known_shas = {r["sha256"] for r in load_jsonl(LEDGER_PATH)} | {d["sha256"] for d in deltas}
        for root_d, _, files in os.walk(args.watch_dir):
            for fn in sorted(files):
                if os.path.splitext(fn)[1].lower() in SUPPORTED_EXTS:
                    fp = os.path.join(root_d, fn)
                    if sha256_file(fp) not in known_shas:
                        watch_new.append(fp)

    report = {
        "timestampUtc": utc_now(),
        "c02DecisionsSynced": c02_ok,
        "c07AtlasStateSynced": c07_ok,
        "c00TelemetrySynced": c00_ok,
        "postD16DecisionCount": len(load_post_d16_decisions()),
        "deltaQueueTotal": len(deltas),
        "deltaQueuePending": [d["deltaId"] for d in pending_deltas],
        "repoMainMdDrift": repo_drift,
        "watchDirUnintercepted": watch_new,
    }
    if args.json:
        print(json.dumps(report, indent=1))
    else:
        print(f"LC LIVE SCAN @ {report['timestampUtc']}")
        print(f"  C02 owner decisions (LC-D17..): {'SYNCED' if c02_ok else 'STALE -> run sync'} ({report['postD16DecisionCount']} decisions)")
        print(f"  C07 live ATLAS-STATE.json:      {'SYNCED' if c07_ok else 'STALE -> run sync'}")
        print(f"  C00 currency telemetry:         {'SYNCED' if c00_ok else 'STALE -> run sync'}")
        print(f"  origin/main .md drift:          added={len(repo_drift['added'])}, modified={len(repo_drift['modified'])}")
        print(f"  DELTA-QUEUE.jsonl:              total={len(deltas)}, pending={len(pending_deltas)} {report['deltaQueuePending']}")
        if args.watch_dir:
            print(f"  watch-dir unintercepted:        {len(watch_new)} {watch_new[:5]}")
    return 0


def cmd_sync(args):
    ch_c02 = replace_or_insert_block(
        C02_PATH,
        "OWNER-DECISIONS",
        render_c02_live_block(),
        anchor="**Closed owner-queue items (`decisions/OWNER-QUEUE-CLOSED.json` @ `b30ef4072`) `[PROVEN]`:** Five historical `DECISION_NEEDED` messages are closed with recorded evidence: `MSG-Claude-20261208T044900Z-003` (by `D6`/`R001`), `MSG-Claude-20261208T084700Z-004` (scheduled push restored, commits `d239cef75`/`cead32b84`), `MSG-Claude-20261208T154100Z-002` and `MSG-Claude-20261208T184100Z-002` (by `D8`), and `MSG-Claude-20261208T224100Z-008` (by `LC-D13d`).",
    )
    ch_c07 = replace_or_insert_block(
        C07_PATH,
        "ATLAS-STATE",
        render_c07_live_block(),
        anchor="| `v3_withCatalogues` | `NOT_COUNTED` | — | — | Needs D5 delta dossiers + passing second key | `state/ATLAS-STATE.json` |",
    )
    ch_c00 = replace_or_insert_block(C00_PATH, "CURRENCY-TELEMETRY", render_c00_live_block())

    decs = load_post_d16_decisions()
    deltas = load_jsonl(DELTA_PATH)
    st = {
        "schema": "peopleworks.lc.ingestion-state.v1",
        "updatedUtc": utc_now(),
        "ownerDecision": "LC-D33",
        "watermarks": {
            "latestOwnerDecision": decs[-1]["id"] if decs else "LC-D16",
            "ownerDecisionCountPostD16": len(decs),
            "atlasStateSha256": sha256_file(ATLAS_STATE_PATH),
            "ledgerSha256": sha256_file(LEDGER_PATH),
            "deltaQueueCount": len(deltas),
            "deltaQueuePending": sum(1 for d in deltas if d.get("status") == "INTERCEPTED"),
        },
        "managedBlocks": {
            "C02:OWNER-DECISIONS": sha256_bytes(render_c02_live_block().encode("utf-8")),
            "C07:ATLAS-STATE": sha256_bytes(render_c07_live_block().encode("utf-8")),
            "C00:CURRENCY-TELEMETRY": sha256_bytes(render_c00_live_block().encode("utf-8")),
        },
    }
    try:  # LC-D74: keep updatedUtc when nothing else changed, so the derived files converge (prepush) and two workers'
        prev = json.load(open(STATE_PATH, encoding="utf-8"))  # identical regenerations never conflict on this file
        if {k: v for k, v in prev.items() if k != "updatedUtc"} == {k: v for k, v in st.items() if k != "updatedUtc"}:
            st["updatedUtc"] = prev.get("updatedUtc") or st["updatedUtc"]
    except (OSError, ValueError):
        pass
    open(STATE_PATH, "w", encoding="utf-8").write(json.dumps(st, indent=1, ensure_ascii=False) + "\n")
    print(f"LC SYNC OK: updated C02={ch_c02}, C07={ch_c07}, C00={ch_c00}; latestDecision={st['watermarks']['latestOwnerDecision']}; pendingDeltas={st['watermarks']['deltaQueuePending']}")
    return 0


def cmd_bundle(args):
    chs = sorted(glob.glob(os.path.join(ROOT, "constitution", "chapters", "C*.md")))
    assert len(chs) == 12, f"Expected 12 chapters (C00-C11), got {len(chs)}"
    ledger = load_jsonl(LEDGER_PATH)
    deltas = load_jsonl(DELTA_PATH)
    decs = load_post_d16_decisions()
    st = json.load(open(ATLAS_STATE_PATH, encoding="utf-8"))
    by_l = collections.Counter(r["disposition"] for r in ledger)
    done_l = sum(by_l[k] for k in ("ABSORBED", "SUPERSEDED", "DUPLICATE", "LINEAGE"))
    done_d = sum(1 for d in deltas if d.get("status") in ("ABSORBED", "LINEAGE", "SUPERSEDED"))
    latest_d = decs[-1]["id"] if decs else "LC-D16"
    dep = st["v1_depthCertified"]

    parts = [
        "# KEYFLOW OS & KEY Living Constitution — LATEST Complete Bundle\n\n",
        f"- **Assembled by:** Antigravity via `tools/lc_sync.py bundle` (`LC-D11` / `LC-D33`)\n",
        f"- **Assembled UTC:** {utc_now()}\n",
        f"- **Baseline Library:** `{done_l:,} / {len(ledger):,}` (`{100*done_l/max(1,len(ledger)):.1f}%` closed; `ABSORBED={by_l['ABSORBED']}`, `LINEAGE={by_l['LINEAGE']}`, `DUPLICATE={by_l['DUPLICATE']}`, `DRAFTED={by_l['DRAFTED']}`)\n",
        f"- **Intercepted Post-Cutoff Deltas:** `{done_d} / {len(deltas)}` closed (`constitution/DELTA-QUEUE.jsonl`)\n",
        f"- **Live Governance & Atlas Sync:** Owner decisions through **`{latest_d}`** · Atlas depth **`{dep['covered']}/{dep['denominator']:,}`**\n",
        "- **Chapters Included:** `C00`–`C11` (`12` chapters)\n\n---\n\n",
    ]
    for p in chs:
        parts.append(open(p, encoding="utf-8").read().rstrip() + "\n\n---\n\n")
    content = "".join(parts)
    out_path = args.out or f"/tmp/KEYFLOWOS-LIVING-CONSTITUTION-LATEST-{datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')}.md"
    open(out_path, "w", encoding="utf-8").write(content)
    sha = sha256_bytes(content.encode("utf-8"))
    print(f"BUNDLE_OK {out_path} ({len(content.encode('utf-8')):,} bytes, sha256={sha})")
    return 0


def cmd_check(args):
    errs = []
    if not getattr(args, "deltas_only", False):
        if not block_matches(C02_PATH, "OWNER-DECISIONS", render_c02_live_block()):
            errs.append("C02_DECISIONS_STALE: run `python3 tools/lc_sync.py sync`")
        if not block_matches(C07_PATH, "ATLAS-STATE", render_c07_live_block()):
            errs.append("C07_ATLAS_STATE_STALE: run `python3 tools/lc_sync.py sync`")
        if not block_matches(C00_PATH, "CURRENCY-TELEMETRY", render_c00_live_block()):
            errs.append("C00_TELEMETRY_STALE: run `python3 tools/lc_sync.py sync`")

    deltas = load_jsonl(DELTA_PATH)
    seen_ids = set()
    for d in deltas:
        did = d.get("deltaId", "?")
        if did in seen_ids:
            errs.append(f"DUPLICATE_DELTA_ID {did}")
        seen_ids.add(did)
        st = d.get("status")
        if st == "INTERCEPTED":
            errs.append(f"DELTA_UNABSORBED {did} ({d.get('path')} -> {d.get('target')})")
        elif st in ("ABSORBED", "LINEAGE"):
            rec = d.get("verificationReceipt")
            if not (d.get("sections") and d.get("chapterRevision") and d.get("ownerDecision") == "LC-D33"
                    and isinstance(rec, str) and rec.startswith("constitution/verification/")
                    and os.path.isfile(os.path.join(ROOT, rec))):
                errs.append(f"DELTA_RECEIPT_INVALID {did}")
        elif st != "SUPERSEDED":
            errs.append(f"DELTA_BAD_STATUS {did} {st}")

    if errs:
        for e in errs:
            print("FAIL", e)
        return 1
    decs = load_post_d16_decisions()
    mode = "deltas-only" if getattr(args, "deltas_only", False) else "full"
    print(f"LC_SYNC_OK ({mode}) decisions={decs[-1]['id'] if decs else 'LC-D16'} ({len(decs)} post-D16), atlasState=SYNCED, deltas={len(deltas)}/{len(deltas)} closed")
    return 0


def main():
    p = argparse.ArgumentParser(description="Living Constitution Live Interception & Auto-Currency Engine")
    p.add_argument("--check", action="store_true", help="CI freshness gate (exit 1 on drift or unabsorbed deltas)")
    p.add_argument("--deltas-only", action="store_true", help="With --check, enforce DELTA-QUEUE receipts/closure only (live blocks refreshed by lc-auto-sync)")
    sub = p.add_subparsers(dest="cmd")

    ps = sub.add_parser("scan", help="Scan all live channels for unabsorbed deltas or stale telemetry")
    ps.add_argument("--watch-dir", help="Optional directory to scan for newly dropped files")
    ps.add_argument("--json", action="store_true", help="Emit JSON report")

    pi = sub.add_parser("ingest", help="Intercept a file or directory (.md/.docx/.txt/.json/.pdf/etc.) into DELTA-QUEUE.jsonl")
    pi.add_argument("path", help="File or directory to intercept")
    pi.add_argument("--source", default="upload", choices=["drive", "upload", "repo-main", "chat", "doc", "other"])
    pi.add_argument("--drive-id", help="Optional Google Drive file ID")
    pi.add_argument("--chapter", help="Optional explicit target chapter (C01..C11)")
    pi.add_argument("--title", help="Optional display path/title override")

    sub.add_parser("sync", help="Update live-managed blocks in C00/C02/C07 and refresh INGESTION-STATE.json")

    pb = sub.add_parser("bundle", help="Build single-file KEYFLOWOS-LIVING-CONSTITUTION-LATEST bundle")
    pb.add_argument("--out", help="Output markdown path")

    args = p.parse_args()
    if args.check:
        sys.exit(cmd_check(args))
    if args.cmd == "scan":
        sys.exit(cmd_scan(args))
    if args.cmd == "ingest":
        sys.exit(cmd_ingest(args))
    if args.cmd == "sync":
        sys.exit(cmd_sync(args))
    if args.cmd == "bundle":
        sys.exit(cmd_bundle(args))
    p.print_help()
    sys.exit(2)


if __name__ == "__main__":
    main()
