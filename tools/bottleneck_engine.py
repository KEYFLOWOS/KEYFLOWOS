"""bottleneck_engine.py - LC-D71b DOSSIER-BOTTLENECK-OS: the atlas counterpart of BOTTLENECK-OS-01 for the dossier workflow.

Owner, live 2026-12-24/25 (decisions/CL-OWNER-DECISION-20261225-D71-r1.json): "establish an engine like the bottleneck
engine to keep improving on our limits in this worlflow"; the model is Antigravity's BOTTLENECK-OS-01, built while fixing
the merge queue (product main: scripts/ci/bottleneck-os-engine.mjs, scripts/ci/otava-change-point.mjs,
architecture/os/state/BOTTLENECK_LEDGER.json, .github/workflows/bottleneck-os-gate.yml). Same components, same reading:
  1. Little's law on the depth pipeline (WIP batches = throughput x lead time), from ledger and review timestamps.
  2. Goldratt constraint, robust: the binding stage = the largest p75 per-batch load (non-outlier measured waits + priced
     rework cycles); negative waits are data errors (reported, never counted); waits beyond Tukey's far-out fence are
     reported as outliers, never summed into the constraint; a measured-only ranking is shown beside it.
  3. Change points (tools/dossier_change_point.py, the otava counterpart): Welch/Student-t on per-batch series, and the
     before/after test of every adopted countermeasure; SPRT ranks recurring defect patterns (the flake-waste analogue).
  4. MAPE-K autonomy tiers for countermeasures: TIER_0 auto-safe (warnings, reports), TIER_1 verify-gated (the
     coordinator adopts in a reviewed commit), TIER_2 human fence (owner only, never executable here). The fence is
     derived from code (fence_paths: everything prepush/CI/PROTOCOL/ENFORCEMENT name, their imports, decisions/,
     scope/, schemas/, corpus/, ledgers/, this engine's own config files); TIER_0 is an explicit allowlist of
     report-only outputs; a 3-strike breaker sends an adopted countermeasure that worsened its metric in 3
     batches back to PROPOSED (reported; the append-only file is never edited by the engine).
  5. Monotonic velocity bounds (anti-loosening) on config/DOSSIER-BOTTLENECK-LEDGER.json, pinned: boundHistory[0],
     direction and target per metric must match LEDGER_BASELINE (sha256-pinned below); a ceiling only tightens (a floor
     only rises), the direction never flips and a target never loosens unless a decision file in decisions/ names the
     metric and the new value; --verify-ledger also requires the git base version's history (and countermeasure
     events) to be a prefix of the current one; latestMeasured must equal the value recomputed from branch evidence;
     a measured value past its bound fails.
The engine recommends; it never edits tools, gates, briefs, rules or countermeasures (LC-D40b). The one file it writes
outside state/ is the latestMeasured block of the ledger (--update-measured), which is measurement, not a bound.

usage:  python3 tools/bottleneck_engine.py                    # write state/BOTTLENECKS.json and state/BOTTLENECKS.md
        python3 tools/bottleneck_engine.py --check            # exit 1 if either is stale (BOTTLENECKS_STALE)
        python3 tools/bottleneck_engine.py --update-measured  # rewrite latestMeasured in the ledger from branch evidence
        python3 tools/bottleneck_engine.py --verify-ledger [--base REF]  # pinned bounds, anti-loosening, append-only vs git base,
                                                              # measured == recomputed, derived tier fence
        python3 tools/bottleneck_engine.py --summary          # JSON summary (CI step summary), no files written
        python3 tools/bottleneck_engine.py --state-dir DIR    # read/write DIR instead of state/ (tests)
        python3 tools/bottleneck_engine.py --git              # also print git-log evidence; never written to state/

Pipelines (PROTOCOL 20, LEAN_BRIEF, LC-D66a/LC-D69g):
  depth   author -> pre-attack checks -> attack A1..A3 -> repair -> review keys (rounds) -> delta re-checks -> record -> push
  lean    author -> lean_check -> review -> record
  alias   map -> review rounds -> record
Evidence: ledgers/ (MANIFEST order, timestampUtc), reviews/LC-D36, reviews/attacks, reviews/LEAN, scope/ alias maps.
Determinism: git history is not read into derived files (CI checks out one commit, and the recording commit would change
them); --git prints it separately.
"""
import glob, hashlib, json, math, os, re, statistics, subprocess, sys
from datetime import datetime, timedelta, timezone

TOOLS = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, TOOLS)
import atlas_state  # noqa: E402
import dossier_change_point as cpd  # noqa: E402

ROOT = atlas_state.ROOT
SCHEMA = "peopleworks.atlas.bottlenecks.v1"
LEDGER_SCHEMA = "peopleworks.atlas.dossier-bottleneck-ledger.v1"
RULES = ("config", "bottleneck-rules.json")
CMS = ("config", "bottleneck-countermeasures.json")
LEDGER = ("config", "DOSSIER-BOTTLENECK-LEDGER.json")
MODEL = "BOTTLENECK-OS-01 (Antigravity; product main scripts/ci/bottleneck-os-engine.mjs + scripts/ci/otava-change-point.mjs)"
WINDOW_FROM = atlas_state.LC_D68_FROM
DEPTH_STAGES = ("author", "pre_attack", "attack", "repair", "review", "delta", "record", "push")
FINDING_OUTCOMES = ("unsafe-accept", "liveness-blocked")
SEV_ORDER = ("critical", "major", "moderate", "minor", "backlog", "info", "unrated")
TIERS = ("TIER_0_AUTO_SAFE", "TIER_1_VERIFY_GATED", "TIER_2_HUMAN_FENCE")
MAX_STRIKES = 3
RECENT_BATCHES = 7  # ledger metrics read the latest 7 recorded depth batches (the size of the D69 programme)
# Pinned baseline of config/DOSSIER-BOTTLENECK-LEDGER.json (LC-D71b r1): per metric the direction, the initial bound
# (boundHistory[0]) and the initial target. --verify-ledger fails if the ledger's history no longer starts here, if a
# direction flips or a bound/target loosens without a decision file naming the metric and the new value. The hash makes
# a silent edit of this table fail too (and this file is inside the TIER_2 fence).
LEDGER_BASELINE = {
    "agents_lost_to_restarts": {"direction": "max", "bound": 2, "target": 0},
    "attack_rounds_per_batch": {"direction": "max", "bound": 3, "target": 2},
    "depth_batches_per_day": {"direction": "min", "bound": 0, "target": 2},
    "findings_per_batch_critical": {"direction": "max", "bound": 3, "target": 0},
    "findings_per_batch_major": {"direction": "max", "bound": 15, "target": 4},
    "findings_per_batch_moderate": {"direction": "max", "bound": 30, "target": 10},
    "hours_first_review_to_ledger_p50": {"direction": "max", "bound": 6, "target": 1},
    "hours_first_review_to_ledger_p95": {"direction": "max", "bound": 48, "target": 4},
    "lean_dossiers_per_day": {"direction": "min", "bound": 0, "target": 60},
    "recorder_stops_per_batch": {"direction": "max", "bound": 1, "target": 0},
    "review_rounds_per_batch_max": {"direction": "max", "bound": 5, "target": 3},
    "revisions_per_batch_p50": {"direction": "max", "bound": 6, "target": 3},
    "test_hermeticity_fixes_per_week": {"direction": "max", "bound": 3, "target": 0},
}
LEDGER_BASELINE_SHA256 = "c17c31bdc095aabc28af0c99ee977d662c4222deef80802535876bfe60c9e8de"
REQUIRED_METRICS = tuple(sorted(LEDGER_BASELINE))
# LC-D71c (owner, live 2026-12-27: "Flag only (Recommended)"; coordinator reading r4): EVERY measured ceiling or floor
# of the ledger is REPORT-ONLY, the time/throughput limits (waits, per-day and per-week rates) and the count ceilings
# alike (findings, revisions, attack and review rounds per batch, recorder stops, agents lost). A breach is listed
# (status BREACH) in state/BOTTLENECKS.* and state/PROGRESS.* and never fails --verify-ledger, prepush or CI.
# The real gates stay where they already are and are untouched (e.g. the LC-D50c review-round limit, enforced by
# tools/atlas_state.py: ownerDecision from round 6). Every structural ledger check stays blocking: the pinned baseline,
# append-only history, no loosening or flip without a decision file, fence derivation, latestMeasured and --check
# staleness.
REPORT_ONLY_METRICS = ("agents_lost_to_restarts", "attack_rounds_per_batch", "depth_batches_per_day",
                       "findings_per_batch_critical", "findings_per_batch_major", "findings_per_batch_moderate",
                       "hours_first_review_to_ledger_p50", "hours_first_review_to_ledger_p95", "lean_dossiers_per_day",
                       "recorder_stops_per_batch", "review_rounds_per_batch_max", "revisions_per_batch_p50",
                       "test_hermeticity_fixes_per_week")


def report_only(metric):
    """LC-D71c: a measured bound of the ledger never blocks; the pinned 13 and any metric added later (which itself
    needs a decision file, UNPINNED_METRIC) are flag-only."""
    return True


# The 8 countermeasure events seeded with LC-D71 (D311-D313 author lessons): append-only, sha256 of their canonical JSON.
CMS_SEED_EVENTS = 8
CMS_SEED_SHA256 = "a3999c6ad12be3e43c2dc04b22cd25ad29477ce525701c6d81b0c874bed85621"
_SEV = re.compile(r"\((critical|major|serious|moderate|minor|high|medium|low)\b", re.I)
_TAG = re.compile(r"\[(REGRESSION|CRITICAL|SWEEP)[^\]]*\]")
_AC = re.compile(r"\bAC\d{2}\b")
AUDIT_RE = re.compile(r"^AUDIT-A([1-3])-(D\d{3})-r(\d+)\.json$")
REVIEW_RE = re.compile(r"^REVIEW-(D\d{3})-r(\d+)-reviewer-([a-z0-9-]+)\.json$")


def load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def parse(ts):
    try:
        t = datetime.fromisoformat(str(ts).strip().replace("Z", "+00:00"))
    except ValueError:
        return None
    return (t if t.tzinfo else t.replace(tzinfo=timezone.utc)).astimezone(timezone.utc)


def ts_min(a, b):
    ta, tb = parse(a) if a else None, parse(b) if b else None
    return round((tb - ta).total_seconds() / 60.0, 1) if ta and tb else None


def pctl(xs, q):
    """Nearest-rank percentile (deterministic, no interpolation)."""
    xs = sorted(xs)
    return xs[max(0, math.ceil(q / 100.0 * len(xs)) - 1)] if xs else None


def norm_sev(s):
    s = str(s or "").lower()
    return {"serious": "major", "high": "major", "medium": "moderate", "low": "minor", "none": "unrated", "": "unrated"}.get(s, s if s in SEV_ORDER else "unrated")


def text_of(x):
    if isinstance(x, str):
        return x
    if isinstance(x, dict):
        return " ".join(str(x.get(k) or "") for k in ("severity", "check", "text", "detail", "reason", "why", "id", "path") if x.get(k))
    return json.dumps(x, ensure_ascii=False)


# --------------------------------------------------------------------------------------------- rules and tiers

# TIER_2 human fence, derived from code (never a hand list): every file tools/prepush.sh, a CI workflow or PROTOCOL.md
# names, every file decisions/ENFORCEMENT.json names as enforcing a decision, and the local tools those import
# (transitively), plus the fixed roots below. config/bottleneck-rules.json may ADD targets (extraTargets); it cannot remove any.
FENCE_SOURCES = ("tools/prepush.sh", "PROTOCOL.md", ".github/workflows/*.yml", "decisions/ENFORCEMENT.json (enforcedBy)")
FENCE_FIXED = ("PROTOCOL.md", "decisions/", "scope/", "schemas/", "corpus/", "ledgers/", ".github/workflows/", "tools/prepush.sh",
               "config/bottleneck-", "config/DOSSIER-BOTTLENECK-LEDGER.json", "REVIEWER_BRIEF")
# Floor the derivation must always reach (tests assert it; a missing one is a FENCE_INCOMPLETE error).
FENCE_REQUIRED = ("tools/atlas_state.py", "tools/depth_check.py", "tools/lean_check.py", "tools/lane_check.py", "tools/review_lint.py",
                  "tools/pre_attack.py", "tools/check_review.py", "tools/check_audit.py", "tools/scenario_run.py", "tools/prepush.sh",
                  "tools/bottleneck_engine.py", "tools/dossier_change_point.py", "tools/atlas_progress.py", "PROTOCOL.md", "decisions/",
                  "scope/", "schemas/", "config/bottleneck-rules.json", "config/bottleneck-countermeasures.json",
                  "config/DOSSIER-BOTTLENECK-LEDGER.json", "corpus/", "ledgers/", "authoring/LEAN_BRIEF.md", "authoring/REVIEWER_BRIEF.md",
                  "authoring/ATTACKER_BRIEF.md")
# Briefs (r3): every file on the branch whose name contains BRIEF is fenced whole (fence_paths walks the tree), and so is
# any countermeasure naming a brief (LEAN_BRIEF, AUTHOR_BRIEF, REVIEWER_BRIEF, RECORDER_BRIEF, ATTACKER_BRIEF, "recorder
# brief", ...) whether or not that brief is a file on the branch yet. PROTOCOL is fenced as a whole document: any mention
# of it (PROTOCOL.md, "PROTOCOL 20", "the protocol") in the target or the action.
FENCE_NAME_RX = (r"(?<![A-Za-z])brief", r"\bprotocol\b")
# Classification by WHAT a countermeasure changes, whatever its file (r3): anything that alters review keys, review counts,
# attack rounds, admission/certification rules, denominators/universe or decisions, or that changes, skips or loosens a
# gate, is TIER_2. Matched case-insensitively in the target AND the action; no escape clause.
FENCE_ACTION_RX = (r"\bPROTOCOL\b", r"\bdecisions?\b", r"\bENFORCEMENT\b", r"\bdenominators?\b", r"\bpin (it|the class|a hash|the sha)",
                   r"\bfail(s|ing)? (DEPTH_OK|LEAN_OK|CI|prepush|the gate|the check)", r"\bblock(s|ing)? on\b",
                   r"\bturn (the|a|this|that) (lint )?warning into\b", r"\b(into|as) a (hard )?(rejection|refusal|gate)\b", r"\btier table\b",
                   r"\bvelocity bound", r"\b(raise|lower|loosen|relax|widen)\w* (the |a |its )?(ceiling|floor|bound|target)", r"\bschema\b",
                   # review keys and review counts
                   r"\breview(?:er)?[- ]?keys?\b", r"\bkeys? (?:instead|rather)\b", r"\b(?:one|single|two|second|third|fewer|more|extra|another|no)\s+(?:independent\s+)?(?:reviewers?|review keys?|keys?)\b",
                   r"\b(?:review|reviewer|attack|delta|repair|recorder)\s+(?:rounds?|counts?|cycles? limit|quorum)\b", r"\bquorum\b", r"\bround (?:limit|cap)\b",
                   r"\brounds? (?:above|beyond|over|past) \d", r"\btwo-key\b",
                   # attack rounds
                   r"\battack(?:er)?s?\b[^.;]{0,40}\b(?:rounds?|A[1-3]|fewer|skip\w*|drop\w*|waiv\w*)\b", r"\bA[1-3]\s*(?:\.\.|-|to|/)\s*A[1-3]\b", r"\b(?:skip|drop|waive|omit|remove|merge)\w*\s+(?:the\s+)?A[1-3]\b",
                   # skipping or loosening a gate or check
                   r"\b(?:skip|drop|waive|bypass|omit|remove|disable|relax|shorten|merge|combine|suspend)\w*\s+(?:the\s+|a\s+|an\s+|one\s+|any\s+)?(?:[\w-]+\s+)?(?:re-?checks?|reviews?|reviewers?|attacks?|keys?|gates?|checks?|lints?|rounds?|probes?|tests?|recording|recorder)\b",
                   # admission and certification rules
                   r"\badmi(?:t|ts|tted|tting|ssions?)\b", r"\bcertif(?:y|ies|ied|ying|ications?)\b", r"\b(?:accept(?:ance)?|pass)\s+(?:criteria|rules?|threshold|bar)\b",
                   # denominators and the universe
                   r"\buniverse\b", r"\b(?:in|out of)[- ]scope\b", r"\b(?:shrink|expand|narrow|widen|change|exclude)\w*\s+(?:the\s+)?(?:scope|v1|count|counting)\b",
                   r"(?<![\d,])(?:2,?191|2,?211|1,?195|996)(?![\d,])", r"\bcounting rules?\b", r"\bexclusions?\b",
                   # decisions and rulings
                   r"\bruling\b", r"\bowner (?:approval|decision|ruling|answer)\b")
# TIER_0 (auto-safe) is an explicit allowlist: report-only outputs. Anything else is TIER_1 or TIER_2.
TIER0_ALLOWLIST = ("state/BOTTLENECKS.md", "state/BOTTLENECKS.json", "state/PROGRESS.md", "state/PROGRESS.json")
_PATH_RX = re.compile(r"\b((?:tools|tests|evals)/[A-Za-z0-9_./-]+\.(?:py|sh|json))")
_IMPORT_RX = re.compile(r"^\s*(?:from\s+tools\s+import\s+([\w, ]+)|from\s+(?:tools\.)?(\w+)\s+import|import\s+([\w., ]+))", re.M)


def _enforced_by(x, out):
    if isinstance(x, dict):
        for k, v in x.items():
            if k == "enforcedBy" and isinstance(v, list):
                out.update(str(p).split(":")[0].split(" ")[0] for p in v if isinstance(p, str))
            else:
                _enforced_by(v, out)
    elif isinstance(x, list):
        for v in x:
            _enforced_by(v, out)


def brief_files(root):
    """Every file under root (not .git) whose name contains BRIEF, any case: briefs are fenced whole wherever they live."""
    out = []
    for d, dirs, files in os.walk(root):
        dirs[:] = sorted(x for x in dirs if x != ".git")
        out += [os.path.relpath(os.path.join(d, f), root).replace(os.sep, "/") for f in files if "BRIEF" in f.upper()]
    return sorted(out)


def fence_paths(root=None, extra=()):
    """The TIER_2 fence: sorted paths/prefixes, derived from the files that define the gates (see FENCE_SOURCES)."""
    root = root or ROOT
    R = lambda p: os.path.join(root, p)
    seed = set()
    for s in ["tools/prepush.sh", "PROTOCOL.md"] + sorted(os.path.relpath(p, root) for p in glob.glob(R(".github/workflows/*.yml"))):
        if os.path.isfile(R(s)):
            with open(R(s), encoding="utf-8") as f:
                seed |= set(_PATH_RX.findall(f.read()))
    if os.path.isfile(R("decisions/ENFORCEMENT.json")):
        _enforced_by(load(R("decisions/ENFORCEMENT.json")), seed)
    seed = {p for p in seed if os.path.isfile(R(p)) and not p.startswith(("state/", "constitution/"))}
    seed |= set(brief_files(root))
    todo = sorted(p for p in seed if p.endswith(".py"))
    while todo:
        with open(R(todo.pop()), encoding="utf-8") as f:
            txt = f.read()
        for grp in _IMPORT_RX.findall(txt):
            for n in re.split(r"[,\s]+", " ".join(grp)):
                n = n.split(".")[-1] if n.startswith("tools.") else n.split(".")[0]
                q = f"tools/{n}.py"
                if n and q not in seed and os.path.isfile(R(q)):
                    seed.add(q)
                    todo.append(q)
    return sorted(seed | set(FENCE_FIXED) | {str(x) for x in extra if x})


def load_rules(root=None):
    raw = load(os.path.join(root or ROOT, *RULES))
    pats = [{"id": p["id"], "label": p["label"], "process": bool(p.get("process")), "rx": [re.compile(r, re.I) for r in p["regex"]],
             "countermeasures": p.get("countermeasures") or []} for p in raw["patterns"]]
    paths = fence_paths(root, (raw.get("tier2Fence") or {}).get("extraTargets") or [])
    stems = sorted({os.path.splitext(os.path.basename(p))[0] for p in paths if p.endswith((".py", ".sh")) and "_" in os.path.basename(p)})
    fence = {"paths": paths, "stems": stems, "nameRegex": list(FENCE_NAME_RX), "actionRegex": list(FENCE_ACTION_RX)}
    return {"patterns": pats, "fence": fence, "stage": raw.get("stageCountermeasures") or {}}


def classify(text, rules, process_only=False):
    hit = [r["id"] for r in rules["patterns"] if (r["process"] or not process_only) and any(x.search(text or "") for x in r["rx"])]
    return hit or ([] if process_only else ["UNCLASSIFIED"])


def fenced(c, fence):
    """True if the countermeasure touches the TIER_2 human fence: by WHICH file (a fenced path, gate name, brief or the
    protocol in its target or action) or by WHAT it changes (review keys/counts, attack rounds, admission/certification,
    denominators, decisions, skipping or loosening a gate: FENCE_ACTION_RX, in the target or the action)."""
    tgt, act = str(c.get("target") or ""), str(c.get("action") or "")
    both = tgt + " \n " + act
    return any(p in both for p in fence.get("paths") or []) or \
        any(re.search(r"\b" + re.escape(s) + r"\b", both) for s in fence.get("stems") or []) or \
        any(re.search(rx, both, re.I) for rx in list(fence.get("nameRegex") or FENCE_NAME_RX) + list(fence.get("actionRegex") or []))


def tier_errors(rules):
    errs = []
    missing = [p for p in FENCE_REQUIRED if p not in (rules["fence"].get("paths") or [])]
    if missing:
        errs.append(f"FENCE_INCOMPLETE: the derived TIER_2 fence misses {', '.join(missing)}")
    for c in [c for p in rules["patterns"] for c in p["countermeasures"]] + [c for v in rules.get("stage", {}).values() for c in v]:
        if c.get("tier") not in TIERS:
            errs.append(f"TIER_MISSING {c.get('id')}: tier must be one of {', '.join(TIERS)}")
        elif fenced(c, rules["fence"]) and c["tier"] != "TIER_2_HUMAN_FENCE":
            errs.append(f"TIER_FENCE_VIOLATION {c.get('id')}: touches a gate/standard/decision/denominator ({c.get('target')}) but is declared {c['tier']}")
        elif c["tier"] == "TIER_0_AUTO_SAFE" and str(c.get("target") or "") not in TIER0_ALLOWLIST:
            errs.append(f"TIER0_NOT_ALLOWLISTED {c.get('id')}: TIER_0 only for report-only targets {', '.join(TIER0_ALLOWLIST)}")
    return errs


# --------------------------------------------------------------------------------------------- evidence collection

def collect(root=None):
    root = root or ROOT
    R = lambda *a: os.path.join(root, *a)
    man = load(R("ledgers", "MANIFEST.json"))
    records, lean_entries, alias_ledgers = {}, [], []
    for e in man["order"]:
        try:
            d = load(R("ledgers", e["file"]))
        except (OSError, ValueError):
            continue
        ts = d.get("timestampUtc")
        for x in d.get("depthCertified") or []:
            m = atlas_state.BATCH_CANON.fullmatch(str(x.get("authorBatch") or ""))
            if x.get("program") != "LC-D36" or not m:
                continue
            b = records.setdefault(m.group(2), {"batch": m.group(2), "ledger": e["file"], "ledgerTs": ts, "finalRev": int(m.group(3)),
                                                "reviewRound": 0, "ownerDecision": None, "codes": []})
            b["codes"].append(x.get("id"))
            b["reviewRound"] = max(b["reviewRound"], int(x.get("reviewRound") or 1))
            b["ownerDecision"] = b["ownerDecision"] or x.get("ownerDecision")
        for x in d.get("leanCertified") or []:
            lean_entries.append({"ledger": e["file"], "ts": ts, "id": x.get("id"), "supersedes": bool(x.get("supersedes"))})
        blocks = [(k, d[k]) for k in ("aliasCovered", "globalAliasCovered") if isinstance(d.get(k), dict)]
        blocks += [("globalAliasCovered", b) for b in (d.get("globalAliasCoveredBatches") or []) if isinstance(b, dict)]  # LC-D76a
        for k, b in blocks:
            alias_ledgers.append({"ledger": e["file"], "ts": ts, "kind": k, "map": b.get("mapFile"),
                                  "entries": len(b.get("codes") or b.get("labels") or [])})
    audits = []
    for f in sorted(glob.glob(R("reviews", "attacks", "AUDIT-A*-D*-r*.json"))):
        m = AUDIT_RE.match(os.path.basename(f))
        if not m:
            continue
        d = load(f)
        fs = [{"id": c.get("id"), "severity": norm_sev(c.get("severity")), "outcome": c.get("outcome"),
               "tags": sorted(set(c.get("checklist") or [])), "text": f"{c.get('id') or ''} {c.get('why') or ''}"}
              for c in d.get("controls") or [] if c.get("outcome") in FINDING_OUTCOMES]
        audits.append({"file": os.path.basename(f), "round": int(m.group(1)), "batch": m.group(2), "rev": int(m.group(3)),
                       "verdict": d.get("verdict"), "controls": len(d.get("controls") or []), "findings": fs})
    reviews = []
    for f in sorted(glob.glob(R("reviews", "LC-D36", "REVIEW-D*-r*-reviewer-*.json"))):
        m = REVIEW_RE.match(os.path.basename(f))
        d = load(f) if m else None
        if not isinstance(d, dict):
            continue
        holds = []
        for h in d.get("holdReasons") or []:
            t = text_of(h)
            sev = norm_sev(h.get("severity")) if isinstance(h, dict) and h.get("severity") else norm_sev((_SEV.search(t) or [None, None])[1])
            if "[CRITICAL]" in t:
                sev = "critical"
            holds.append({"severity": sev, "tags": sorted(set(_AC.findall(t)) | {g.split(":")[0] for g in _TAG.findall(t)}), "text": t})
        backlog = [{"severity": norm_sev(b.get("severity") if isinstance(b, dict) else None), "tags": sorted(set(_AC.findall(text_of(b)))),
                    "text": text_of(b)} for b in d.get("backlogFindings") or []]
        notes = [str(n) for k in ("notes", "holdFixes") for n in (d.get(k) if isinstance(d.get(k), list) else [d.get(k)]) if n]
        reviews.append({"file": os.path.basename(f), "batch": m.group(1), "rev": int(m.group(2)), "key": m.group(3),
                        "delta": bool(d.get("delta")), "ts": d.get("timestampUtc"), "round": d.get("reviewRound"),
                        "result": d.get("result"), "holds": holds, "backlog": backlog, "notes": notes})
    lean_reviews = []
    for f in sorted(glob.glob(R("reviews", "LEAN", "*.json"))):
        try:
            d = load(f)
        except (OSError, ValueError):
            continue
        if not isinstance(d, dict):
            continue
        name = os.path.basename(f)
        hold = d.get("result") == "HOLD"
        items = d.get("holds") if d.get("holds") else (d.get("findings") if hold else [])
        lean_reviews.append({"file": name, "result": d.get("result"), "alias": "ALIAS" in name.upper(),
                             "ts": d.get("timestampUtc") or d.get("reviewedUtc"),
                             "holds": [text_of(h) for h in items or []] if hold else [],
                             "notes": [text_of(n) for n in (d.get("notes") if isinstance(d.get("notes"), list) else [d.get("notes")]) if n] + ([text_of(x) for x in (d.get("findings") or [])] if not hold else [])})
    return {"records": records, "audits": audits, "reviews": reviews, "leanEntries": lean_entries, "leanReviews": lean_reviews,
            "aliasLedgers": alias_ledgers, "aliasMaps": sorted(os.path.basename(f) for f in glob.glob(R("scope", "*ALIASES*-r*.json"))),
            "countermeasures": load(R(*CMS)), "rules": load_rules(root), "ledger": load(R(*LEDGER)) if os.path.exists(R(*LEDGER)) else None,
            "root": root, "workforce": workforce_snapshot(root)}


def workforce_snapshot(root):
    """LC-D72g: per-worker throughput, open/stale leases and queue depth (tools/workforce.py); report-only."""
    import workforce  # noqa: E402
    return workforce.snapshot(root)


# --------------------------------------------------------------------------------------------- depth analysis

def batch_view(b, audits, reviews):
    """Each revision after the first attacked one has one cause: a NOT_FIT attack round (attack), a HOLD at the first
    two-key review revision (review), a HOLD at a later one (delta), or both keys passing and the batch reopened anyway
    (record: recorder stop or ruling after the keys); anything else is repair."""
    au = sorted([a for a in audits if a["batch"] == b["batch"]], key=lambda a: (a["round"], a["rev"]))
    rv = [r for r in reviews if r["batch"] == b["batch"]]
    revs = sorted({r["rev"] for r in rv})
    final = b.get("finalRev") or max([r["rev"] for r in rv] + [a["rev"] for a in au] + [0])
    start = min([a["rev"] for a in au] + revs) if (au or revs) else final
    cyc = {s: 0 for s in DEPTH_STAGES}
    events, gaps, timing_errors = [], {"review": [], "delta": [], "record": []}, []

    def gap(stage, a, b, what):
        """A wait in minutes from a to b; a negative wait is a data error (reported, never counted)."""
        v = ts_min(a, b)
        if v is not None and v < 0:
            timing_errors.append({"batch": b_name, "stage": stage, "minutes": v, "from": a, "to": b,
                                  "error": f"NEGATIVE_WAIT: {what} ends before it starts (excluded from every sum, median and percentile)"})
            return None
        return v
    b_name = b["batch"]
    for a in au:
        if a["verdict"] == "NOT_FIT" and a["rev"] < final:
            cyc["attack"] += 1
            events.append({"stage": "attack", "rev": a["rev"], "source": f"A{a['round']}", "findings": a["findings"]})
    for i, r in enumerate(revs):
        if r >= final:
            continue
        at = [x for x in rv if x["rev"] == r]
        hold = [x for x in at if x["result"] == "HOLD"]
        st = ("review" if i == 0 else "delta") if hold else "record"
        cyc[st] += 1
        events.append({"stage": st, "rev": r, "source": "review" if hold else "post-pass reopen", "findings": [h for x in hold for h in x["holds"]]})
        here = [x["ts"] for x in at if x["ts"]]
        nxt = [x["ts"] for x in rv if i + 1 < len(revs) and x["rev"] == revs[i + 1] and x["ts"]]
        if here and nxt:
            g = gap(st, max(here), max(nxt), f"r{r} keys to r{revs[i + 1]} keys")
            if g is not None:
                gaps[st].append(g)
    cyc["repair"] = max(0, (final - start) - sum(cyc[s] for s in ("attack", "review", "delta", "record")))
    fin_ts = [x["ts"] for x in rv if x["rev"] == final and x["ts"]]
    first_ts = min([x["ts"] for x in rv if x["ts"]], default=None, key=lambda t: parse(t) or datetime.max.replace(tzinfo=timezone.utc))
    record_wait = gap("record", max(fin_ts), b["ledgerTs"], f"last key at r{final} to the ledger") if fin_ts and b.get("ledgerTs") else None
    if record_wait is not None:
        gaps["record"].append(record_wait)
    lead = gap("leadTime", first_ts, b["ledgerTs"], "first two-key review to the ledger") if first_ts and b.get("ledgerTs") else None
    findings = [f for a in au for f in a["findings"]] + [h for x in rv for h in x["holds"]] + [k for x in rv for k in x["backlog"]]
    sev, tags = {}, {}
    for f in findings:
        sev[f["severity"]] = sev.get(f["severity"], 0) + 1
        for t in f["tags"]:
            tags[t] = tags.get(t, 0) + 1
    return {
        "batch": b["batch"], "status": "RECORDED" if b.get("ledger") else "OPEN", "ledger": b.get("ledger"), "ledgerTs": b.get("ledgerTs"),
        "codes": b.get("codes") or [], "startRev": start, "finalRev": final, "revisions": final - start,
        "attackRounds": len(au), "attackVerdicts": [f"A{a['round']}:{a['verdict']}" for a in au],
        "reviewFiles": len(rv), "reviewRound": b.get("reviewRound") or max([x["round"] or 0 for x in rv] + [0]),
        "ownerDecision": b.get("ownerDecision"),
        "holdReviews": sum(1 for x in rv if x["result"] == "HOLD"), "deltaRevisions": len({x["rev"] for x in rv if x["delta"]}),
        "cycles": cyc, "events": events,
        "findings": {"total": len(findings), "attack": sum(len(a["findings"]) for a in au), "reviewHolds": sum(len(x["holds"]) for x in rv),
                     "reviewBacklog": sum(len(x["backlog"]) for x in rv), "bySeverity": {k: sev[k] for k in SEV_ORDER if k in sev},
                     "byTag": {k: tags[k] for k in sorted(tags)}},
        "minutes": {"firstReviewTs": first_ts, "firstReviewToLedger": lead, "recordWait": record_wait, "gaps": gaps},
        "timingErrors": timing_errors,
        "ownerDecisionNeeded": [s for s in (
            f"review round {b.get('reviewRound')} > 5 (LC-D50c): {b.get('ownerDecision') or 'NO ownerDecision'}" if (b.get("reviewRound") or 0) > 5 else None,
            "critical hold (owner, LC-D38c)" if any(h["severity"] == "critical" for x in rv for h in x["holds"]) else None) if s],
    }


def window_batches(data):
    recs = dict(data["records"])
    for a in data["audits"] + data["reviews"]:
        if a["batch"] not in recs and a["batch"] >= "D301":
            recs[a["batch"]] = {"batch": a["batch"], "ledger": None, "ledgerTs": None, "finalRev": None, "reviewRound": 0, "ownerDecision": None, "codes": []}
    win = sorted((b for b in recs.values() if b["ledgerTs"] is None or b["ledgerTs"] >= WINDOW_FROM), key=lambda b: (b["ledgerTs"] or "9999", b["batch"]))
    return [batch_view(b, data["audits"], data["reviews"]) for b in win]


def little(batches):
    """Little's law L = lambda * W over the recorded window: lambda = recorded batches / span (first review of the
    first batch to the last ledger), W = mean first-review-to-ledger lead time; observed L = time-averaged number of
    batches between first review and ledger."""
    rec = [b for b in batches if b["status"] == "RECORDED" and b["minutes"]["firstReviewTs"] and b["minutes"]["firstReviewToLedger"] is not None]
    if len(rec) < 2:
        return None
    t0 = min(parse(b["minutes"]["firstReviewTs"]) for b in rec)
    t1 = max(parse(b["ledgerTs"]) for b in rec)
    span_h = (t1 - t0).total_seconds() / 3600.0
    lead = [b["minutes"]["firstReviewToLedger"] / 60.0 for b in rec]
    lam = len(rec) / span_h if span_h > 0 else None
    w = sum(lead) / len(lead)
    obs = sum(lead) / span_h if span_h > 0 else None
    return {"rule": "Little (1961): L = lambda x W; interval = first two-key review to ledger (the claim and r1 authoring times are not on the branch)",
            "batches": len(rec), "spanHours": round(span_h, 2), "throughputBatchesPerHour": round(lam, 4) if lam else None,
            "throughputBatchesPerDay": round(lam * 24, 3) if lam else None, "leadTimeHoursMean": round(w, 2),
            "leadTimeHoursP50": round(pctl(lead, 50), 2), "leadTimeHoursP95": round(pctl(lead, 95), 2),
            "wipPredicted": round(lam * w, 3) if lam else None, "wipObserved": round(obs, 3) if obs else None,
            "note": "with every interval inside the span, predicted and observed WIP agree by construction; a gap shows batches open past the span"}


def measure(data, batches=None):
    """latestMeasured for every ledger metric, recomputed from branch evidence. Depth metrics read the latest
    RECENT_BATCHES recorded batches; per-day rates read the 7 days of ledger time before the latest ledger."""
    batches = batches if batches is not None else window_batches(data)
    rec = [b for b in batches if b["status"] == "RECORDED"][-RECENT_BATCHES:]
    n = len(rec) or 1
    leads = [b["minutes"]["firstReviewToLedger"] / 60.0 for b in rec if b["minutes"]["firstReviewToLedger"] is not None]
    allts = [e["ts"] for e in data["leanEntries"] if e["ts"]] + [b["ledgerTs"] for b in batches if b["ledgerTs"]]
    latest = max((parse(t) for t in allts if parse(t)), default=None)
    since = latest - timedelta(days=7) if latest else None
    in7 = lambda t: bool(latest and parse(t) and since < parse(t) <= latest)
    herm = [r for r in data["leanReviews"] if "HERMETIC" in r["file"].upper() or any("hermetic" in x.lower() for x in r["notes"] + r["holds"])]
    herm += [r for r in data["reviews"] if any("hermetic" in x.lower() for x in r["notes"])]
    first_all = min((parse(t) for t in allts if parse(t)), default=None)
    weeks = max(1.0, (latest - first_all).total_seconds() / 604800.0) if latest and first_all else 1.0
    no_owner = [b["reviewRound"] for b in rec if not b["ownerDecision"]]
    sev = lambda k: round(sum(b["findings"]["bySeverity"].get(k, 0) for b in rec) / n, 2)
    return {
        "attack_rounds_per_batch": pctl([b["attackRounds"] for b in rec], 50),
        "review_rounds_per_batch_max": max(no_owner) if no_owner else None,
        "revisions_per_batch_p50": pctl([b["revisions"] for b in rec], 50),
        "hours_first_review_to_ledger_p50": round(pctl(leads, 50), 2) if leads else None,
        "hours_first_review_to_ledger_p95": round(pctl(leads, 95), 2) if leads else None,
        "findings_per_batch_critical": sev("critical"),
        "findings_per_batch_major": sev("major"),
        "findings_per_batch_moderate": sev("moderate"),
        "recorder_stops_per_batch": round(sum(b["cycles"]["record"] for b in rec) / n, 2),
        "test_hermeticity_fixes_per_week": round(len({r["file"] for r in herm}) / weeks, 2),
        "agents_lost_to_restarts": None,
        "lean_dossiers_per_day": round(sum(1 for e in data["leanEntries"] if in7(e["ts"]) and not e["supersedes"]) / 7.0, 2),
        "depth_batches_per_day": round(sum(1 for b in batches if b["ledgerTs"] and in7(b["ledgerTs"])) / 7.0, 2),
    }


# --------------------------------------------------------------------------------------------- ledger: bounds and anti-loosening

def canon(x):
    return json.dumps(x, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def sha256_of(x):
    return hashlib.sha256(canon(x).encode("utf-8")).hexdigest()


def num_str(v):
    return str(int(v)) if isinstance(v, (int, float)) and not isinstance(v, bool) and float(v).is_integer() else str(v)


def decision_names(root, dec, metric, value):
    """True if decisions/<dec>.json exists and its text names the metric and the new value (as a standalone number)."""
    dec = str(dec or "")
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]*", dec):
        return False
    p = os.path.join(root, "decisions", dec + ".json")
    if not os.path.isfile(p):
        return False
    with open(p, encoding="utf-8") as f:
        txt = f.read()
    return metric in txt and re.search(r"(?<![\w.])" + re.escape(num_str(value)) + r"(?![\w]|\.\d)", txt) is not None


def _looser(d, new, old):
    return (new > old) if d == "max" else (new < old)


def verify_ledger(ledger, measured, root=None, rules=None):
    """BOTTLENECK-OS-01 evaluateVelocityBounds + verifyBottleneckLedgerFile, for the dossier ledger, with the bounds
    pinned: boundHistory[0], direction and target of every metric must match LEDGER_BASELINE (sha256-pinned in this
    file); any later step that loosens a bound, flips the direction or loosens the target needs a decision file in
    decisions/ that names the metric and the new value. Append-only against git history: verify_against_base()."""
    root = root or ROOT
    errs, tight = [], []
    if sha256_of(LEDGER_BASELINE) != LEDGER_BASELINE_SHA256:
        errs.append(f"LEDGER_BASELINE_TAMPERED: LEDGER_BASELINE in tools/bottleneck_engine.py no longer hashes to {LEDGER_BASELINE_SHA256}")
    if not isinstance(ledger, dict) or ledger.get("schema") != LEDGER_SCHEMA:
        return errs + [f"LEDGER_SCHEMA: {'/'.join(LEDGER)} must have schema {LEDGER_SCHEMA}"], []
    mets = ledger.get("metrics") or {}
    for m in REQUIRED_METRICS:
        if m not in mets:
            errs.append(f"LEDGER_METRIC_MISSING {m}")
    lm = ledger.get("latestMeasured") or {}
    for m, spec in sorted(mets.items()):
        base = LEDGER_BASELINE.get(m)
        hist = spec.get("boundHistory") or []
        if not hist or not all(isinstance(h, dict) and isinstance(h.get("value"), (int, float)) and not isinstance(h.get("value"), bool) for h in hist):
            errs.append(f"BOUND_HISTORY {m}: boundHistory must be a non-empty list of entries with a numeric value")
            continue
        # direction: pinned at the baseline; an entry may carry "direction" only with a decision naming metric + value
        d_eff = base["direction"] if base else hist[0].get("direction") or spec.get("direction")
        if base is None and not decision_names(root, hist[0].get("decision"), m, hist[0]["value"]):
            errs.append(f"UNPINNED_METRIC {m}: a metric added after the baseline needs boundHistory[0] naming a decision file that names {m} and {num_str(hist[0]['value'])}")
        if base is not None:
            if hist[0]["value"] != base["bound"] or hist[0].get("direction", base["direction"]) != base["direction"]:
                errs.append(f"BOUND_HISTORY_REWRITTEN {m}: boundHistory[0] is {hist[0].get('direction', base['direction'])} {num_str(hist[0]['value'])}, "
                            f"pinned baseline is {base['direction']} {num_str(base['bound'])} (past bounds are append-only)")
        for a, b in zip(hist, hist[1:]):
            nd = b.get("direction", d_eff)
            if nd != d_eff:
                if not decision_names(root, b.get("decision"), m, b["value"]):
                    errs.append(f"DIRECTION_FLIP_FORBIDDEN {m}: {d_eff} -> {nd} needs a decision file in decisions/ that names {m} and {num_str(b['value'])}")
                d_eff = nd
                continue
            if _looser(d_eff, b["value"], a["value"]) and not decision_names(root, b.get("decision"), m, b["value"]):
                errs.append(f"VELOCITY_BOUND_LOOSENING_FORBIDDEN {m}: {num_str(a['value'])} -> {num_str(b['value'])} needs a decision file in decisions/ that names {m} and {num_str(b['value'])}")
        d = spec.get("direction")
        if d != d_eff:
            errs.append(f"DIRECTION_FLIP_FORBIDDEN {m}: direction {d} differs from the pinned/authorised {d_eff}")
        bound = spec.get("ceiling") if d == "max" else spec.get("floor") if d == "min" else None
        tgt = spec.get("target")
        if d not in ("max", "min") or not isinstance(bound, (int, float)) or isinstance(bound, bool):
            errs.append(f"INVALID_BOUND {m}: direction max needs a numeric ceiling, min a numeric floor")
            continue
        if hist[-1]["value"] != bound:
            errs.append(f"BOUND_HISTORY {m}: boundHistory must end with the current bound {num_str(bound)}")
        if isinstance(tgt, (int, float)) and ((d == "max" and tgt > bound) or (d == "min" and tgt < bound)):
            errs.append(f"TARGET_LOOSER_THAN_BOUND {m}: target {tgt} vs {'ceiling' if d == 'max' else 'floor'} {bound}")
        if base is not None and base.get("target") is not None and d == base["direction"]:
            if tgt is None or not isinstance(tgt, (int, float)) or _looser(d, tgt, base["target"]):
                if not (tgt is not None and decision_names(root, spec.get("targetDecision"), m, tgt)):
                    errs.append(f"TARGET_LOOSENING_FORBIDDEN {m}: target {tgt} is looser than the pinned {num_str(base['target'])}; "
                                f"needs targetDecision naming a decision file in decisions/ that names {m} and the new target")
        if m not in measured:
            continue
        val = measured[m]
        if lm.get(m, "MISSING") != val:
            errs.append(f"LATEST_MEASURED_STALE {m}: ledger says {lm.get(m, 'nothing')}, branch evidence gives {val} (run --update-measured)")
        if val is None:
            if not spec.get("unmeasuredReason"):
                errs.append(f"UNMEASURED {m}: no branch evidence and no unmeasuredReason")
            continue
        if (d == "max" and val > bound) or (d == "min" and val < bound):
            pass  # LC-D71c: every breach (time, throughput and count) is a BREACH row from velocity_breaches(), never an error
        else:
            cand = round(val * 1.1, 3) if d == "max" else round(val * 0.9, 3)
            better = cand < bound if d == "max" else cand > bound
            within = tgt is None or (cand >= tgt if d == "max" else cand <= tgt)
            if better and within:
                tight.append({"metric": m, "current": bound, "suggested": cand, "measured": val,
                              "rule": "1.10 x measured (0.90 x for a floor), bounded by the target; a coordinator commit with boundHistory applies it"})
    if rules is not None:
        errs += tier_errors(rules)
    return errs, tight


def velocity_breaches(ledger, measured, batches):
    """Every metric whose measured value is past its bound, as report rows (status BREACH, metric, value, ceiling or
    floor, batch). LC-D71c: every metric is report-only, so a breach appears only here, never as a verify_ledger error."""
    rec = [b for b in (batches or []) if b.get("status") == "RECORDED"][-RECENT_BATCHES:]
    rows = []
    for m, spec in sorted(((ledger or {}).get("metrics") or {}).items()):
        d = spec.get("direction")
        bound = spec.get("ceiling") if d == "max" else spec.get("floor") if d == "min" else None
        val = (measured or {}).get(m)
        if not isinstance(bound, (int, float)) or isinstance(bound, bool) or not isinstance(val, (int, float)) or isinstance(val, bool):
            continue
        past = (lambda x: x > bound) if d == "max" else (lambda x: x < bound)
        if not past(val):
            continue
        if m.startswith("hours_first_review_to_ledger"):
            hit = [b["batch"] for b in rec if b["minutes"].get("firstReviewToLedger") is not None and past(b["minutes"]["firstReviewToLedger"] / 60.0)]
            window = f"latest {len(rec)} recorded depth batches ({', '.join(b['batch'] for b in rec)})"
        elif m.endswith("_per_day"):
            hit, window = [], "the 7 days of ledger time before the latest ledger entry"
        elif m.endswith("_per_week"):
            hit, window = [], "ledger time from the first to the latest ledger entry"
        else:
            hit, window = [], f"latest {len(rec)} recorded depth batches ({', '.join(b['batch'] for b in rec)})"
        rows.append({"status": "BREACH", "metric": m, "value": val, "ceiling": bound if d == "max" else None,
                     "floor": bound if d == "min" else None, "unit": spec.get("unit"),
                     "batch": ", ".join(hit) if hit else None, "batches": hit, "window": window,
                     "enforcement": "REPORT_ONLY (LC-D71c: flagged for us to fix; never fails prepush or CI)"})
    return rows


def countermeasure_errors(cms):
    """config/bottleneck-countermeasures.json is append-only: the seeded events are sha256-pinned here; later events are
    checked against git history by verify_against_base()."""
    ev = (cms or {}).get("events") or []
    if len(ev) < CMS_SEED_EVENTS or sha256_of(ev[:CMS_SEED_EVENTS]) != CMS_SEED_SHA256:
        return [f"COUNTERMEASURES_HISTORY_EDITED: the first {CMS_SEED_EVENTS} events of {'/'.join(CMS)} no longer hash to the pinned {CMS_SEED_SHA256[:12]} (append-only)"]
    return []


def git_show(root, ref, rel):
    try:
        r = subprocess.run(["git", "show", f"{ref}:{rel}"], cwd=root, capture_output=True, text=True, timeout=20)
    except (OSError, subprocess.SubprocessError):
        return None
    if r.returncode != 0:
        return None
    try:
        return json.loads(r.stdout)
    except ValueError:
        return None


def ref_exists(root, ref):
    try:
        r = subprocess.run(["git", "rev-parse", "--verify", "--quiet", f"{ref}^{{commit}}"], cwd=root, capture_output=True, text=True, timeout=20)
    except (OSError, subprocess.SubprocessError):
        return False
    return r.returncode == 0


def history_vs_base(ledger, base_ledger, cms=None, base_cms=None):
    """Append-only against a base version (git history): every base boundHistory must be a prefix of the current one,
    the direction must not change without a new authorised history entry, and base countermeasure events must be a prefix."""
    errs = []
    if isinstance(base_ledger, dict):
        cur = (ledger or {}).get("metrics") or {}
        for m, bspec in sorted((base_ledger.get("metrics") or {}).items()):
            if m not in cur:
                errs.append(f"LEDGER_METRIC_REMOVED {m}: present in the base ledger")
                continue
            bh, ch = bspec.get("boundHistory") or [], cur[m].get("boundHistory") or []
            if ch[:len(bh)] != bh:
                errs.append(f"BOUND_HISTORY_EDITED {m}: the base boundHistory ({len(bh)} entries) is not a prefix of the current one (append-only)")
            if bspec.get("direction") != cur[m].get("direction") and not any("direction" in h for h in ch[len(bh):]):
                errs.append(f"DIRECTION_FLIP_FORBIDDEN {m}: {bspec.get('direction')} -> {cur[m].get('direction')} without a new authorised boundHistory entry")
    if isinstance(base_cms, dict):
        be_, ce = base_cms.get("events") or [], (cms or {}).get("events") or []
        if ce[:len(be_)] != be_:
            errs.append(f"COUNTERMEASURES_HISTORY_EDITED: the base events ({len(be_)}) are not a prefix of the current ones (append-only)")
    return errs


def verify_against_base(root=None, refs=None):
    """Compare the working ledger and countermeasures with the first available base ref (default: $LEDGER_BASE_REF,
    origin/atlas-coordination, HEAD). Returns (ref or None, errors). Not part of the derived files (git is not read
    into state/)."""
    root = root or ROOT
    explicit = refs[0] if refs else os.environ.get("LEDGER_BASE_REF") or None
    refs = refs or [r for r in (os.environ.get("LEDGER_BASE_REF"), "origin/atlas-coordination", "HEAD") if r]
    cur_l, cur_c = load(os.path.join(root, *LEDGER)), load(os.path.join(root, *CMS))
    if explicit and not ref_exists(root, explicit):
        # an explicitly requested base (--base or $LEDGER_BASE_REF, e.g. CI's PR base) that git cannot read is an error,
        # never a silent fallback to another ref (which could be HEAD, i.e. the commit compared with itself)
        return explicit, [f"BASE_REF_UNREADABLE: the requested base {explicit} is not a commit git can read (fetch it, or unset LEDGER_BASE_REF)"]
    for ref in ([explicit] if explicit else refs):
        bl = git_show(root, ref, "/".join(LEDGER))
        if bl is not None:
            return ref, history_vs_base(cur_l, bl, cur_c, git_show(root, ref, "/".join(CMS)))
    return None, []


# --------------------------------------------------------------------------------------------- analysis

def stage_loads(batches):
    # Goldratt: stage load, robust. Method (stated in BOTTLENECKS.md):
    #  1. negative waits are data errors (batch_view): reported in timingErrors, never counted;
    #  2. outliers: pooled positive measured waits (review, delta, record) above Tukey's far-out fence Q3 + 3 x IQR
    #     (nearest-rank quartiles) are reported separately and left out of every load figure;
    #  3. per batch and stage: load = its non-outlier measured waits + its unmeasured rework cycles x the median measured
    #     repair + re-review cycle (non-outlier review/delta waits);
    #  4. the binding stage is the one with the largest p75 per-batch load (ties: median, trimmed total, cycles, name);
    #     raw totals with the outliers are reported beside it, never used to name it.
    pooled = sorted(g for b in batches for st in ("review", "delta", "record") for g in b["minutes"]["gaps"][st] if g is not None and g > 0)
    q1, q3 = (pctl(pooled, 25), pctl(pooled, 75)) if pooled else (None, None)
    fence_hi = round(q3 + 3 * (q3 - q1), 1) if pooled else None
    is_out = lambda g: fence_hi is not None and g > fence_hi
    outliers = [{"batch": b["batch"], "stage": st, "minutes": g} for b in batches for st in ("review", "delta", "record")
                for g in b["minutes"]["gaps"][st] if g is not None and is_out(g)]
    timing_errors = [e for b in batches for e in b["timingErrors"]]
    cyc_min = sorted(g for b in batches for st in ("review", "delta") for g in b["minutes"]["gaps"][st] if g is not None and not is_out(g))
    cycle_minutes = round(statistics.median(cyc_min), 1) if cyc_min else None
    stages = {}
    evidence = {"attack": "NOT_FIT attack rounds followed by a repair revision (audits carry no timestamps: each priced at the median measured repair + re-review cycle)",
                "review": "HOLD at the first two-key review revision; gap = latest key at that revision to latest key at the next",
                "delta": "HOLD at a later (delta) review revision; gap as for review",
                "record": "revisions opened after both keys passed (recorder stop or ruling) plus the wait from the last key to the ledger",
                "repair": "revisions not explained by an attack, review or record cause",
                "author": "no branch timestamp for r1 authoring or the claim (see --git)",
                "pre_attack": "a PRE_ATTACK_BLOCKED run leaves no branch file; reviews quote PRE_ATTACK_OK only",
                "push": "git only (see --git)"}
    for st in DEPTH_STAGES:
        per_batch, raw_tot, trim_tot, est_tot, n_meas, n_out = {}, 0.0, 0.0, 0.0, 0, 0
        for b in batches:
            gl = [g for g in (b["minutes"]["gaps"].get(st) or []) if g is not None]
            ok = [g for g in gl if not is_out(g)]
            neg = sum(1 for e in b["timingErrors"] if e["stage"] == st)
            c = b["cycles"][st]
            unmeasured = max(0, c - len(gl)) if st in ("review", "delta") else (c if st in ("attack", "repair") else 0)
            est = unmeasured * cycle_minutes if cycle_minutes else 0.0
            per_batch[b["batch"]] = round(sum(ok) + est, 1)
            raw_tot += sum(gl) + est
            trim_tot += sum(ok) + est
            est_tot += est
            n_meas += len(gl)
            n_out += len(gl) - len(ok)
        vals = [per_batch[b["batch"]] for b in batches]
        meas_only = [round(sum(g for g in (b["minutes"]["gaps"].get(st) or []) if g is not None and not is_out(g)), 1) for b in batches]
        stages[st] = {"reworkCycles": sum(b["cycles"][st] for b in batches), "measuredGaps": n_meas, "outlierGaps": n_out,
                      "estimatedMinutes": round(est_tot, 1),
                      "perBatchMedianMinutes": round(statistics.median(vals), 1) if vals else 0.0,
                      "perBatchP75Minutes": pctl(vals, 75) if vals else 0.0,
                      "trimmedTotalMinutes": round(trim_tot, 1), "rawTotalMinutesWithOutliers": round(raw_tot, 1),
                      "loadMinutes": pctl(vals, 75) if vals else 0.0,
                      "measuredOnlyPerBatchP75Minutes": pctl(meas_only, 75) if meas_only else 0.0,
                      "measuredShare": round((trim_tot - est_tot) / trim_tot, 3) if trim_tot else None,
                      "perBatch": per_batch, "evidence": evidence[st]}
    rank = lambda s: (stages[s]["perBatchP75Minutes"], stages[s]["perBatchMedianMinutes"], stages[s]["trimmedTotalMinutes"], stages[s]["reworkCycles"], s)
    constraint = max(DEPTH_STAGES, key=rank)
    measured_constraint = max(DEPTH_STAGES, key=lambda s: (stages[s]["measuredOnlyPerBatchP75Minutes"], stages[s]["trimmedTotalMinutes"] - stages[s]["estimatedMinutes"], s))
    timing = {"method": ["negative waits are data errors: reported here, excluded from every figure",
                         f"outliers: pooled positive measured waits above Tukey's far-out fence Q3 + 3 x IQR = {fence_hi} min (Q1 {q1}, Q3 {q3}, nearest rank, n={len(pooled)}); reported, excluded from loads",
                         "per-batch stage load = non-outlier measured waits + unmeasured rework cycles x median non-outlier repair + re-review cycle",
                         "binding stage = largest p75 per-batch load (ties: median, trimmed total, cycles, name); raw totals with outliers shown beside, never used to name it"],
              "outlierFenceMinutes": fence_hi, "outliers": outliers, "timingErrors": timing_errors,
              "ranking": [{"stage": s, "perBatchP75Minutes": stages[s]["perBatchP75Minutes"], "perBatchMedianMinutes": stages[s]["perBatchMedianMinutes"],
                           "trimmedTotalMinutes": stages[s]["trimmedTotalMinutes"], "rawTotalMinutesWithOutliers": stages[s]["rawTotalMinutesWithOutliers"]}
                          for s in sorted(DEPTH_STAGES, key=rank, reverse=True)]}

    return {"stages": stages, "constraint": constraint, "measuredConstraint": measured_constraint, "cycleMinutes": cycle_minutes,
            "timing": timing, "runnerUp": sorted(DEPTH_STAGES, key=rank, reverse=True)[1]}


def analyse(data):
    rules = data["rules"]
    rid = [r["id"] for r in rules["patterns"]] + ["UNCLASSIFIED"]
    batches = window_batches(data)
    names = [b["batch"] for b in batches]
    rec_names = [b["batch"] for b in batches if b["status"] == "RECORDED"]
    pat = {p: {"findings": 0, "bySource": {}, "bySeverity": {}, "batches": {}} for p in rid}
    per_batch_pat = {n: {} for n in names}

    def add(p, src, sev, batch):
        e = pat[p]
        e["findings"] += 1
        e["bySource"][src] = e["bySource"].get(src, 0) + 1
        e["bySeverity"][sev] = e["bySeverity"].get(sev, 0) + 1
        e["batches"][batch] = e["batches"].get(batch, 0) + 1
        per_batch_pat[batch][p] = per_batch_pat[batch].get(p, 0) + 1
    for a in data["audits"]:
        if a["batch"] in per_batch_pat:
            for f in a["findings"]:
                f["patterns"] = classify(f["text"], rules)
                for p in f["patterns"]:
                    add(p, "attack", f["severity"], a["batch"])
    process = {}
    for r in data["reviews"]:
        if r["batch"] not in per_batch_pat:
            continue
        for src, items in (("reviewHold", r["holds"]), ("reviewBacklog", r["backlog"])):
            for f in items:
                f["patterns"] = classify(f["text"], rules)
                for p in f["patterns"]:
                    add(p, src, f["severity"], r["batch"])
        for n in r["notes"]:
            for p in classify(n, rules, process_only=True):
                process.setdefault(p, {"notes": 0, "batches": {}})
                process[p]["notes"] += 1
                process[p]["batches"][r["batch"]] = process[p]["batches"].get(r["batch"], 0) + 1

    sl = stage_loads(batches)
    stages, constraint, cycle_minutes = sl["stages"], sl["constraint"], sl["cycleMinutes"]

    # rework share per pattern
    share = {p: 0.0 for p in rid}
    for b in batches:
        for ev in b["events"]:
            counts = {}
            for f in ev["findings"]:
                for p in f.get("patterns") or classify(f["text"], rules):
                    counts[p] = counts.get(p, 0) + 1
            tot = sum(counts.values())
            for p, c in counts.items():
                share[p] += c / tot
    nb = max(1, len(rec_names))

    # change points on per-batch series (recorded batches, ledger order)
    cp_cfg = ((data.get("ledger") or {}).get("changePoint") or {})
    kw = {k: cp_cfg[k] for k in ("max_p", "weak_p", "min_magnitude", "min_segment") if k in cp_cfg}
    rec_b = [b for b in batches if b["status"] == "RECORDED"]
    series = {"findingsPerBatch": [b["findings"]["total"] for b in rec_b], "revisionsPerBatch": [b["revisions"] for b in rec_b],
              "attackFindingsPerBatch": [b["findings"]["attack"] for b in rec_b]}
    change_points = {k: dict(cpd.detect_change_points(v, **kw), batches=[b["batch"] for b in rec_b], series=v) for k, v in series.items()}

    # countermeasures: status, effect (Welch before/after), 3-strike breaker, tiers
    latest = {}
    for ev in data["countermeasures"].get("events") or []:
        latest[ev["countermeasureId"]] = ev
    cm_tier = {c["id"]: c.get("tier") for p in rules["patterns"] for c in p["countermeasures"]}
    vals = lambda p, bl: [per_batch_pat[n].get(p, 0) for n in bl if n in rec_names]
    effects = []
    for cid in sorted(latest):
        ev = latest[cid]
        m, p = ev.get("measure") or {}, ev.get("pattern")
        bl = [n for n in m.get("before") or [] if n in rec_names]
        al = [n for n in m.get("after") or [] if n in rec_names]
        bv, av = vals(p, bl), vals(p, al)
        test = cpd.welch(bv, av) if bv and av else None
        bmean = (sum(bv) / len(bv)) if bv else None
        strikes = [n for n, v in zip(al, av) if bmean is not None and v > bmean]
        status = ev.get("status")
        if status == "ADOPTED" and len(strikes) >= MAX_STRIKES:
            status = "BREAKER_TRIPPED_REVERT_TO_PROPOSED"
        elif status == "ADOPTED" and av and bv:
            status = "MEASURED"
        effects.append({"countermeasureId": cid, "pattern": p, "tier": cm_tier.get(cid), "recordedStatus": ev.get("status"), "status": status,
                        "date": ev.get("date"), "adoptedIn": (ev.get("adoptedIn") or {}).get("commit"),
                        "before": {"batches": bl, "values": bv, "findingsPerBatch": round(bmean, 2) if bmean is not None else None},
                        "after": {"batches": al, "values": av, "findingsPerBatch": round(sum(av) / len(av), 2) if av else None},
                        "welch": test, "strikes": strikes, "maxStrikes": MAX_STRIKES})

    # ranking: top 5 patterns with SPRT, next improvements by expected minutes saved
    by_id = {r["id"]: r for r in rules["patterns"]}

    def rec_for(p):
        for c in by_id[p]["countermeasures"]:
            st = next((e["status"] for e in effects if e["countermeasureId"] == c["id"]), None)
            if st in (None, "PROPOSED", "BREAKER_TRIPPED_REVERT_TO_PROPOSED"):
                t = "TIER_2_HUMAN_FENCE" if fenced(c, rules["fence"]) else c.get("tier")
                return dict(c, tier=t, status="PROPOSED", executable=t != "TIER_2_HUMAN_FENCE",
                            adoption={"TIER_0_AUTO_SAFE": "AUTO_READY (warning/report only; record ADOPTED with its commit)",
                                      "TIER_1_VERIFY_GATED": "PR_REQUIRED (coordinator adopts in a reviewed commit)",
                                      "TIER_2_HUMAN_FENCE": "OWNER_ONLY (human fence)"}.get(t))
        return None
    ranked = sorted((p for p in rid if p != "UNCLASSIFIED" and pat[p]["findings"]), key=lambda p: (-pat[p]["findings"], -len(pat[p]["batches"]), p))
    top = [{"pattern": p, "label": by_id[p]["label"], "findings": pat[p]["findings"], "batchesHit": len(pat[p]["batches"]),
            "batches": sorted(pat[p]["batches"]), "sprt": cpd.sprt_recurrence(sum(1 for n in rec_names if per_batch_pat[n].get(p)), len(rec_names)),
            "bySeverity": {k: pat[p]["bySeverity"][k] for k in SEV_ORDER if k in pat[p]["bySeverity"]},
            "adoptedCountermeasures": [e["countermeasureId"] for e in effects if e["pattern"] == p and e["recordedStatus"] == "ADOPTED"],
            "recommendation": rec_for(p)} for p in ranked[:5]]
    nxt = []
    for p in rid:
        c = rec_for(p) if p != "UNCLASSIFIED" and share.get(p) else None
        if c:
            cpb = share[p] / nb
            nxt.append({"pattern": p, "countermeasure": c["id"], "target": c["target"], "tier": c["tier"], "adoption": c["adoption"],
                        "action": c["action"], "status": "PROPOSED", "reworkCyclesPerBatch": round(cpb, 3),
                        "expectedMinutesSavedPerBatch": round(cpb * cycle_minutes, 1) if cycle_minutes else None})
    for p, e in sorted(process.items()):
        c = rec_for(p)
        if c and not any(x["pattern"] == p for x in nxt):
            nxt.append({"pattern": p, "countermeasure": c["id"], "target": c["target"], "tier": c["tier"], "adoption": c["adoption"],
                        "action": c["action"], "status": "PROPOSED", "reworkCyclesPerBatch": 0.0, "expectedMinutesSavedPerBatch": 0.0,
                        "note": f"process friction: {e['notes']} review notes in {len(e['batches'])} batches; no rework cycle attributed"})
    nxt.sort(key=lambda x: (-(x["expectedMinutesSavedPerBatch"] or 0), -x["reworkCyclesPerBatch"], x["pattern"]))
    return {"batches": batches, "pat": pat, "process": process, "stages": stages, "constraint": constraint, "cycleMinutes": cycle_minutes, "timing": sl["timing"], "measuredConstraint": sl["measuredConstraint"], "runnerUp": sl["runnerUp"],
            "top": top, "next": nxt, "effects": effects, "share": share, "nb": nb, "changePoints": change_points}


def lean_alias(data, rules):
    le = data["leanEntries"]
    days = {}
    for e in le:
        if e["ts"]:
            days[e["ts"][:10]] = days.get(e["ts"][:10], 0) + 1
    lr = [r for r in data["leanReviews"] if not r["alias"]]
    holds = [r for r in lr if r["result"] == "HOLD"]
    lp = {}
    for r in holds:
        for t in r["holds"]:
            for p in classify(t, rules):
                lp[p] = lp.get(p, 0) + 1
    ar = [r for r in data["leanReviews"] if r["alias"]]
    return {"lean": {"stages": ["author", "lean_check", "review", "record"], "certificates": len(le),
                     "supersedingRevisions": sum(1 for e in le if e["supersedes"]), "reviews": len(lr), "holdReviews": len(holds),
                     "passReviews": sum(1 for r in lr if r["result"] == "PASS"),
                     "holdsPerCertificate": round(len(holds) / len(le), 3) if le else None,
                     "certificatesPerDay": {k: days[k] for k in sorted(days)},
                     "holdPatterns": {k: lp[k] for k in sorted(lp, key=lambda k: (-lp[k], k))},
                     "note": "lean review files carry no timestamps, so lean stage times are not measured; holds per certificate is the lean rework rate"},
            "alias": {"stages": ["map", "review rounds", "record"], "maps": data["aliasMaps"],
                      "mapReviews": [{"file": r["file"], "result": r["result"]} for r in ar],
                      "mapReviewHolds": sum(1 for r in ar if r["result"] == "HOLD"), "recordings": data["aliasLedgers"]}}


def compute(data):
    a = analyse(data)
    la = lean_alias(data, data["rules"])
    batches = a["batches"]
    measured = measure(data, batches)
    lerrs, tight = verify_ledger(data.get("ledger"), measured, data.get("root"), data["rules"])
    lerrs += countermeasure_errors(data.get("countermeasures"))
    lg = data.get("ledger") or {}
    bounds = []
    for m, spec in sorted((lg.get("metrics") or {}).items()):
        d = spec.get("direction")
        bounds.append({"metric": m, "unit": spec.get("unit"), "direction": d, "bound": spec.get("ceiling") if d == "max" else spec.get("floor"),
                       "target": spec.get("target"), "measured": measured.get(m), "ownerWave": spec.get("ownerWave"),
                       "enforcement": "REPORT_ONLY" if report_only(m) else "BLOCKING"})
    breaches = velocity_breaches(lg, measured, batches)
    c = a["constraint"]
    st_cm = []
    for x in (data["rules"].get("stage") or {}).get(c) or []:
        t = "TIER_2_HUMAN_FENCE" if fenced(x, data["rules"]["fence"]) else x.get("tier")
        st_cm.append(dict(x, tier=t, status="PROPOSED", executable=t != "TIER_2_HUMAN_FENCE"))
    return {
        "workforce": data.get("workforce"),
        "schema": SCHEMA,
        "generatedBy": "tools/bottleneck_engine.py (LC-D71b DOSSIER-BOTTLENECK-OS; deterministic, branch evidence only; recommends, never changes tools or gates)",
        "model": MODEL,
        "window": {"rule": f"LC-D36 depth batches recorded at or after the LC-D68a reopening ({WINDOW_FROM}) plus D301+ batches with attacks or reviews but no ledger yet",
                   "batches": [b["batch"] for b in batches], "recorded": a["nb"]},
        "constraint": {"stage": c, "loadMinutes": a["stages"][c]["loadMinutes"], "perBatchP75Minutes": a["stages"][c]["perBatchP75Minutes"],
                       "perBatchMedianMinutes": a["stages"][c]["perBatchMedianMinutes"], "trimmedTotalMinutes": a["stages"][c]["trimmedTotalMinutes"],
                       "rawTotalMinutesWithOutliers": a["stages"][c]["rawTotalMinutesWithOutliers"], "reworkCycles": a["stages"][c]["reworkCycles"],
                       "measuredShare": a["stages"][c]["measuredShare"],
                       "measuredOnly": {"stage": a["measuredConstraint"], "perBatchP75Minutes": a["stages"][a["measuredConstraint"]]["measuredOnlyPerBatchP75Minutes"],
                                        "rule": "the same ranking on measured (timestamped, non-outlier) waits only, without priced cycles"},
                       "recommendations": st_cm, "runnerUp": a["runnerUp"],
                       "rule": "Goldratt TOC, robust: the binding stage is the one with the largest p75 per-batch load (load = non-outlier measured waits + unmeasured rework cycles x median non-outlier repair + re-review cycle; ties: median, trimmed total, cycles, name); negative waits are data errors and outliers are reported separately, never summed into the constraint"},
        "timing": a["timing"],
        "littlesLaw": little(batches),
        "depth": {"stages": list(DEPTH_STAGES), "stageLoad": a["stages"], "reworkCyclesTotal": sum(s["reworkCycles"] for s in a["stages"].values()),
                  "cycleMinutesMedian": a["cycleMinutes"],
                  "batches": [{k: v for k, v in b.items() if k != "events"} for b in batches],
                  "ownerDecisionsNeeded": [{"batch": b["batch"], "why": w} for b in batches for w in b["ownerDecisionNeeded"]],
                  "recorderStops": [{"batch": b["batch"], "cycles": b["cycles"]["record"]} for b in batches if b["cycles"]["record"]]},
        "changePoints": a["changePoints"],
        "velocityBounds": {"ledger": "/".join(LEDGER), "ok": not lerrs, "errors": lerrs, "bounds": bounds, "tighteningCandidates": tight,
                           "breaches": breaches,
                           "enforcement": {"reportOnly": [m for m in sorted((lg.get("metrics") or {})) if report_only(m)],
                                           "rule": "LC-D71c (owner, live 2026-12-27: Flag only; it covers every measured metric ceiling or floor in this ledger, not only time): time and throughput limits (waits, per-day and per-week rates) and count ceilings (findings, revisions, attack and review rounds per batch, recorder stops, agents lost) are all FLAG-ONLY: a breach is listed here and in state/PROGRESS (status BREACH) and never fails --verify-ledger, prepush or CI. Real gates stay where they already are and are untouched (e.g. the LC-D50c review-round limit, enforced by tools/atlas_state.py). Structural ledger checks stay blocking: ledger integrity (pinned baseline, schema, required metrics), append-only history, any loosening or direction flip without a decision file, the fence derivation, latestMeasured and --check staleness"},
                           "pinning": {"baselineSha256": LEDGER_BASELINE_SHA256, "countermeasureSeedSha256": CMS_SEED_SHA256,
                                       "rule": "boundHistory[0], direction and target of every metric must match LEDGER_BASELINE (sha256-pinned in tools/bottleneck_engine.py); a later step that loosens a bound, flips the direction or loosens the target needs a decision file in decisions/ naming the metric and the new value; --verify-ledger also checks that the base version's boundHistory and countermeasure events (git: $LEDGER_BASE_REF or --base, which must be readable (BASE_REF_UNREADABLE), else origin/atlas-coordination, else HEAD) are a prefix of the current ones (append-only)"}},
        "tier2Fence": {"derivedFrom": list(FENCE_SOURCES) + ["their local imports (transitive)", "fixed roots: " + ", ".join(FENCE_FIXED)],
                       "tier0Allowlist": list(TIER0_ALLOWLIST), "nameRegex": list(FENCE_NAME_RX), "actionRegex": list(FENCE_ACTION_RX),
                       "rule": "TIER_2 by WHICH file (fenced path, gate stem, any *BRIEF* file or brief name, PROTOCOL as a whole) or by WHAT it changes (review keys/counts, attack rounds, admission/certification, denominators/universe, decisions, skipping or loosening a gate), matched in target and action", "paths": data["rules"]["fence"]["paths"]},
        "patterns": {"rulesFile": "/".join(RULES), "note": "a finding can match several patterns: counts are per pattern and NOT additive",
                     "counts": {p: {"findings": v["findings"], "batchesHit": len(v["batches"]), "batches": {k: v["batches"][k] for k in sorted(v["batches"])},
                                    "bySource": {k: v["bySource"][k] for k in sorted(v["bySource"])},
                                    "bySeverity": {k: v["bySeverity"][k] for k in SEV_ORDER if k in v["bySeverity"]},
                                    "reworkCycleShare": round(a["share"].get(p, 0.0), 3)} for p, v in a["pat"].items() if v["findings"]},
                     "processFriction": {p: {"notes": v["notes"], "batches": {k: v["batches"][k] for k in sorted(v["batches"])}} for p, v in sorted(a["process"].items())},
                     "top5": a["top"]},
        "countermeasures": {"file": "/".join(CMS), "rule": f"append-only by the coordinator/owner; latest event per id wins; ADOPTED with before and after batches is MEASURED (Welch test, observational, not proof of cause); {MAX_STRIKES} after-batches worse than the before mean trip the breaker (reported as reverted to PROPOSED; the file is not edited)",
                            "effects": a["effects"]},
        "nextImprovements": {"rule": f"one PROPOSED countermeasure per pattern (the first not adopted), ordered by expected minutes saved per batch = the pattern's share of rework cycles (each cycle split by its findings' patterns) / {a['nb']} recorded batches x median cycle minutes; TIER_2 items are never executable here",
                             "items": a["next"][:8]},
        "lean": la["lean"], "alias": la["alias"],
        "limits": ["Attack audits, payloads, claims and r1 authoring carry no timestamps on the branch: attack and repair time is priced, not measured; lead time starts at the first two-key review.",
                   "Kingman's G/G/c wait is not computed: the branch has no service-time evidence for the recorder or the reviewers.",
                   "agents_lost_to_restarts has no branch evidence (sessions are not logged on the branch); it stays UNMEASURED until a ledger field records it.",
                   "Git history (commit times, recorder refusals in commit messages, pushes) is not read into this file; --git prints it.",
                   "Pattern rules are keyword matches over reviewer and attacker text (config/bottleneck-rules.json); a reworded finding can move between patterns."],
    }


# --------------------------------------------------------------------------------------------- rendering

def render_md(r):
    d, c, L0 = r["depth"], r["constraint"], r["littlesLaw"] or {}
    L = ["# KEYFLOW Workforce Atlas: DOSSIER-BOTTLENECK-OS (LC-D71b)", "",
         f"Atlas counterpart of {r['model']}. Generated by `tools/bottleneck_engine.py` from branch evidence; recommendations only "
         "(adopting one is a coordinator/owner action in `config/bottleneck-countermeasures.json`). Do not edit: `tools/prepush.sh` regenerates it.", "",
         f"Window: {r['window']['rule']}: {', '.join(r['window']['batches'])} ({r['window']['recorded']} recorded).", "",
         "## Goldratt constraint", "",
         f"**Binding stage: {c['stage']}**, p75 per-batch load {c['perBatchP75Minutes']:,.0f} min (median {c['perBatchMedianMinutes']:,.0f}; trimmed total "
         f"{c['trimmedTotalMinutes']:,.0f}; raw total with outliers {c['rawTotalMinutesWithOutliers']:,.0f}), {c['reworkCycles']} rework cycles. "
         f"Median non-outlier repair + re-review cycle: {d['cycleMinutesMedian']} min. Runner-up: {c['runnerUp']}. "
         f"Measured share of its load: {'n/a' if c['measuredShare'] is None else format(c['measuredShare'] * 100, '.0f') + '%'} (the rest is priced rework cycles). "
         f"On measured waits only the binding stage is {c['measuredOnly']['stage']} (p75 {c['measuredOnly']['perBatchP75Minutes']:,.0f} min/batch).", ""] + \
        [f"- Constraint countermeasure {x['id']} [{x['tier']}] (PROPOSED) -> {x['target']}: {x['action']}" for x in c.get("recommendations") or []] + ["",
         "### Method (timing)", ""] + [f"{i}. {m}" for i, m in enumerate(r["timing"]["method"], 1)] + ["",
         "| Stage | Rework cycles | Measured waits (outliers) | Priced min | p75 / batch | Median / batch | Trimmed total | Raw total incl. outliers | Evidence |",
         "|---|---|---|---|---|---|---|---|---|"]
    for s, v in d["stageLoad"].items():
        L.append(f"| {s} | {v['reworkCycles']} | {v['measuredGaps']} ({v['outlierGaps']}) | {v['estimatedMinutes']:,.0f} | {v['perBatchP75Minutes']:,.0f} | "
                 f"{v['perBatchMedianMinutes']:,.0f} | {v['trimmedTotalMinutes']:,.0f} | {v['rawTotalMinutesWithOutliers']:,.0f} | {v['evidence']} |")
    tm = r["timing"]
    L += ["", "Outliers (reported, not in any load): " + ("; ".join(f"{o['batch']} {o['stage']} {o['minutes']:,.1f} min" for o in tm["outliers"]) or "none") + ".",
          "", "Timing data errors (excluded): " + ("; ".join(f"{e['batch']} {e['stage']} {e['minutes']} min ({e['from']} -> {e['to']})" for e in tm["timingErrors"]) or "none") + "."]
    if L0:
        L += ["", f"Little's law: {L0['batches']} batches over {L0['spanHours']} h, throughput {L0['throughputBatchesPerDay']} batches/day, lead time mean {L0['leadTimeHoursMean']} h "
                  f"(p50 {L0['leadTimeHoursP50']}, p95 {L0['leadTimeHoursP95']}), WIP predicted {L0['wipPredicted']} vs observed {L0['wipObserved']}. {L0['rule']}."]
    vb = r["velocityBounds"]
    L += ["", f"## Velocity bounds ({vb['ledger']}): {'PASS' if vb['ok'] else 'FAIL'}", "",
          "| Metric | Unit | Bound | Target | Measured | Enforcement | Owner wave |", "|---|---|---|---|---|---|---|"]
    for b in vb["bounds"]:
        L.append(f"| {b['metric']} | {b['unit']} | {'<=' if b['direction'] == 'max' else '>='} {b['bound']} | {b['target']} | {b['measured'] if b['measured'] is not None else 'UNMEASURED'} | {b['enforcement']} | {b['ownerWave']} |")
    L += ["", f"Enforcement: {vb['enforcement']['rule']}.", "", "### Breaches (status BREACH)", ""]
    if vb["breaches"]:
        L += ["| Status | Metric | Value | Ceiling / floor | Batch | Window | Enforcement |", "|---|---|---|---|---|---|---|"]
        L += [f"| {x['status']} | {x['metric']} | {x['value']} | {('<= ' + str(x['ceiling'])) if x['ceiling'] is not None else ('>= ' + str(x['floor']))} | {x['batch'] or '-'} | {x['window']} | {x['enforcement']} |" for x in vb["breaches"]]
    else:
        L.append("None: every measured value is within its bound.")
    for e in vb["errors"]:
        L.append(f"\n- ERROR {e}")
    L += ["", f"Pinning: {vb['pinning']['rule']}. Baseline sha256 {vb['pinning']['baselineSha256']}; countermeasure seed sha256 {vb['pinning']['countermeasureSeedSha256']}."]
    tf = r["tier2Fence"]
    L += ["", f"TIER_2 human fence ({len(tf['paths'])} paths/prefixes) derived from: {'; '.join(tf['derivedFrom'])}. Plus every file whose name contains BRIEF ({', '.join(p for p in tf['paths'] if 'BRIEF' in p.upper() and '/' in p)}). {tf['rule']}. TIER_0 only for: {', '.join(tf['tier0Allowlist'])}. Full list in BOTTLENECKS.json (tier2Fence.paths)."]
    if vb["tighteningCandidates"]:
        L += ["", "Tightening candidates (anti-loosening: bounds only tighten): " + "; ".join(f"{t['metric']} {t['current']} -> {t['suggested']}" for t in vb["tighteningCandidates"]) + "."]
    L += ["", "## Top 5 recurring defect patterns", "", "| # | Pattern | Findings | Batches | SPRT | Adopted | Recommended (PROPOSED) |", "|---|---|---|---|---|---|---|"]
    for i, t in enumerate(r["patterns"]["top5"], 1):
        rc = t["recommendation"]
        L.append(f"| {i} | {t['pattern']}: {t['label']} | {t['findings']} | {t['batchesHit']} | {t['sprt']['sprtDecision']} ({t['sprt']['hits']}/{t['sprt']['trials']}) | "
                 f"{', '.join(t['adoptedCountermeasures']) or '-'} | {(rc['id'] + ' [' + rc['tier'] + '] -> ' + rc['target'] + ': ' + rc['action']) if rc else 'all listed countermeasures adopted'} |")
    L += ["", f"Counts are per pattern and not additive ({r['patterns']['rulesFile']}).", "",
          "## Next improvements (ordered by expected time saved)", "", r["nextImprovements"]["rule"] + ".", "",
          "| # | Countermeasure | Tier / adoption | Target | Pattern | Cycles/batch | Min saved/batch |", "|---|---|---|---|---|---|---|"]
    for i, n in enumerate(r["nextImprovements"]["items"], 1):
        L.append(f"| {i} | {n['countermeasure']}: {n['action']}{' (' + n['note'] + ')' if n.get('note') else ''} | {n['tier']} / {n['adoption']} | {n['target']} | {n['pattern']} | {n['reworkCyclesPerBatch']} | {n['expectedMinutesSavedPerBatch']} |")
    L += ["", "## Adopted countermeasures: measured effect, 3-strike breaker", "", r["countermeasures"]["rule"] + ".", "",
          "| Countermeasure | Pattern | Status | Before /batch | After /batch | Welch p | Strikes |", "|---|---|---|---|---|---|---|"]
    for e in r["countermeasures"]["effects"]:
        w = e["welch"] or {}
        L.append(f"| {e['countermeasureId']} | {e['pattern']} | {e['status']} | {e['before']['findingsPerBatch']} ({', '.join(e['before']['batches'])}) | "
                 f"{e['after']['findingsPerBatch']} ({', '.join(e['after']['batches'])}) | {w.get('pValue')} | {len(e['strikes'])}/{e['maxStrikes']} |")
    L += ["", "## Change points (Otava/Welch on per-batch series, ledger order)", ""]
    for k, v in r["changePoints"].items():
        cps = "; ".join(f"at {v['batches'][p['index']]} {p['direction']} {p['beforeMean']} -> {p['afterMean']} (p={p['pValue']})" for p in v["changePoints"]) or "none significant"
        L.append(f"- {k} {v['series']}: {cps} (params {v['params']}).")
    L += ["", "## Depth batches", "", "| Batch | Status | Revisions | Attack | Review | Delta | Record | Repair | Holds | Findings | First review to ledger (min) | Record wait (min) |",
          "|---|---|---|---|---|---|---|---|---|---|---|---|"]
    for b in d["batches"]:
        cy = b["cycles"]
        L.append(f"| {b['batch']} | {b['status']} | r{b['startRev']}->r{b['finalRev']} ({b['revisions']}) | {cy['attack']} | {cy['review']} | {cy['delta']} | {cy['record']} | {cy['repair']} | "
                 f"{b['holdReviews']} | {b['findings']['total']} | {b['minutes']['firstReviewToLedger']} | {b['minutes']['recordWait']} |")
    if d["ownerDecisionsNeeded"]:
        L += ["", "Owner decisions needed: " + "; ".join(f"{o['batch']}: {o['why']}" for o in d["ownerDecisionsNeeded"]) + "."]
    if d["recorderStops"]:
        L += ["", "Reopened after both keys passed (recorder stop or ruling): " + ", ".join(f"{s['batch']} ({s['cycles']})" for s in d["recorderStops"]) + "."]
    pf = r["patterns"]["processFriction"]
    if pf:
        L += ["", "Process friction in review notes: " + "; ".join(f"{p} {v['notes']} notes ({', '.join(v['batches'])})" for p, v in pf.items()) + "."]
    ln, al = r["lean"], r["alias"]
    L += ["", "## Lean pipeline (author -> lean_check -> review -> record)", "",
          f"{ln['certificates']:,} lean certificates ({ln['supersedingRevisions']} superseding revisions); {ln['reviews']:,} reviews, {ln['holdReviews']} HOLD "
          f"({ln['holdsPerCertificate']} holds per certificate). Top hold patterns: " + ", ".join(f"{k} {v}" for k, v in list(ln["holdPatterns"].items())[:5]) + f". {ln['note']}.", "",
          "## Alias pipeline (map -> review rounds -> record)", "",
          f"Maps on the branch: {', '.join(al['maps'])}. Map reviews: " + ", ".join(f"{m['file']} {m['result']}" for m in al["mapReviews"])
          + f" ({al['mapReviewHolds']} HOLD). Recordings: " + ", ".join(f"{x['ledger']} ({x['entries']})" for x in al["recordings"]) + ".", "",
          "## Limits", ""] + [f"- {x}" for x in r["limits"]] + [""]
    if r.get("workforce"):
        import workforce  # noqa: E402
        L += workforce.md(r["workforce"]) + ["", "Workforce reading (LC-D72g): stale leases are free work nobody is doing (take them over); "
                                             "a queue whose READY units outnumber active workers x 2 means the constraint is worker supply, not a pipeline stage.", ""]
    return "\n".join(L)


def outputs(r):
    return {"BOTTLENECKS.json": json.dumps(r, indent=1, ensure_ascii=False) + "\n", "BOTTLENECKS.md": render_md(r)}


def summary(r):
    return {"ok": r["velocityBounds"]["ok"], "model": r["model"], "constraint": r["constraint"], "littlesLaw": r["littlesLaw"],
            "velocityBoundErrors": r["velocityBounds"]["errors"], "breaches": r["velocityBounds"]["breaches"], "top5": [t["pattern"] for t in r["patterns"]["top5"]],
            "nextImprovements": [{k: n[k] for k in ("countermeasure", "tier", "expectedMinutesSavedPerBatch")} for n in r["nextImprovements"]["items"][:5]]}


def git_evidence():
    try:
        out = subprocess.run(["git", "log", "--format=%H%x09%cI%x09%s"], cwd=ROOT, capture_output=True, text=True, timeout=20).stdout
    except (OSError, subprocess.SubprocessError):
        return {"available": False}
    rows = [l.split("\t", 2) for l in out.splitlines() if l.count("\t") >= 2]
    pick = lambda rx: [{"commit": h[:12], "time": t, "subject": s[:160]} for h, t, s in rows if re.search(rx, s, re.I)]
    return {"available": bool(rows), "commits": len(rows), "recorderStopsOrRefusals": pick(r"refus|\bstop\b|blocked|withdraw"),
            "testHermeticity": pick(r"hermetic"), "records": pick(r"\brecord D\d{3}")}


def update_measured(root=None):
    root = root or ROOT
    data = collect(root)
    p = os.path.join(root, *LEDGER)
    lg = load(p)
    lg["latestMeasured"] = measure(data)
    with open(p, "w", encoding="utf-8") as f:
        f.write(json.dumps(lg, indent=1, ensure_ascii=False) + "\n")
    return lg["latestMeasured"]


def stale_files(outs, sd):
    """Names of the derived files in sd that are missing or differ from outs (the --check comparison)."""
    bad = []
    for n, body in outs.items():
        p = os.path.join(sd, n)
        if not os.path.exists(p):
            bad.append(n)
            continue
        with open(p, encoding="utf-8") as f:
            if f.read() != body:
                bad.append(n)
    return bad


def main(argv):
    sd = argv[argv.index("--state-dir") + 1] if "--state-dir" in argv else os.path.join(ROOT, "state")
    if "--update-measured" in argv:
        print("LEDGER_MEASURED " + json.dumps(update_measured(), sort_keys=True))
        return 0
    r = compute(collect())
    if "--verify-ledger" in argv:
        vb = r["velocityBounds"]
        refs = [argv[argv.index("--base") + 1]] if "--base" in argv else None
        ref, berrs = verify_against_base(ROOT, refs)
        errs = vb["errors"] + berrs
        base_note = f"append-only vs {ref}" if ref else "BASE_UNAVAILABLE: no base ref holds the ledger yet; pinned baseline only"
        for x in vb["breaches"]:  # LC-D71c: report-only rows are printed, never counted as errors
            print(f"BREACH {x['metric']} value {x['value']} {'ceiling ' + str(x['ceiling']) if x['ceiling'] is not None else 'floor ' + str(x['floor'])} batch {x['batch'] or '-'}: {x['enforcement']}")
        if not errs:
            print(f"DOSSIER-BOTTLENECK-OS ledger PASS: {len(vb['bounds'])} monotonic velocity metrics verified, pinned baseline {LEDGER_BASELINE_SHA256[:12]}, {base_note} (model {MODEL}).")
            return 0
        print(f"DOSSIER-BOTTLENECK-OS ledger FAIL ({base_note}):\n- " + "\n- ".join(errs))
        return 1
    if "--summary" in argv:
        print(json.dumps(summary(r), indent=1))
        return 0 if r["velocityBounds"]["ok"] else 1
    outs = outputs(r)
    if "--check" in argv:
        stale = stale_files(outs, sd)
        if stale:
            print(f"BOTTLENECKS_STALE: {', '.join(stale)} differ from the engine run; run tools/bottleneck_engine.py and commit")
            return 1
    else:
        for n, body in outs.items():
            with open(os.path.join(sd, n), "w", encoding="utf-8") as f:
                f.write(body)
    if "--git" in argv:
        print(json.dumps(git_evidence(), indent=1))
    c = r["constraint"]
    print(f"BOTTLENECKS constraint {c['stage']} (p75 {c['perBatchP75Minutes']} min/batch, {c['reworkCycles']} cycles)  top: " + ", ".join(t["pattern"] for t in r["patterns"]["top5"])
          + f"  bounds {'PASS' if r['velocityBounds']['ok'] else 'FAIL'}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
