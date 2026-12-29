"""atlas_progress.py - LC-D71a running progress counter -> state/PROGRESS.json + state/PROGRESS.md

Owner, live 2026-12-24 (decisions/CL-OWNER-DECISION-20261225-D71-r1.json): "establish a running counter and percantage".
Every number is computed here from branch data by replaying the ledgers with tools/atlas_state.py (never typed); every
figure carries its definition. Deterministic: no wall clock, no network, no git; the same branch gives the same bytes.

usage:  python3 tools/atlas_progress.py                     # write state/PROGRESS.json and state/PROGRESS.md
        python3 tools/atlas_progress.py --check             # exit 1 if either committed file differs (PROGRESS_STALE)
        python3 tools/atlas_progress.py --state-dir DIR     # read/write DIR instead of state/ (tests)

Inputs (all on the branch):
  ledgers/MANIFEST.json + ledgers/*.json   replayed by atlas_state.replay; one snapshot after every ledger (history)
  research/RP-DOSSIER-PURPOSE/relevance.csv rows with universe ONET = the O*NET universe of v1
  research/RP-DOSSIER-PURPOSE/globals.json  the global labels that are on the branch
  scope/V1-SCOPE-EXCLUSIONS.json            (pinned in atlas_state) LC-D69c exclusions
  scope/CL-GLOBAL-TITLES-D69-r5.json        (pinned in atlas_state) LC-D69a/g queue: method and needsDossier per label
  scope/CL-DEPTH-REOPEN-D69-r1.json         (pinned in atlas_state) the 14 LC-D69b depth codes, batches and sectors
  decisions/CL-OWNER-DECISION-20261218-D65-r1.json  the owner's target ("2,000 dossiers"), parsed from the verbatim answer
"""
import csv, json, os, re, sys
from datetime import datetime, timedelta, timezone

TOOLS = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, TOOLS)
import atlas_state  # noqa: E402

ROOT = atlas_state.ROOT
P = atlas_state.P
SCHEMA = "peopleworks.atlas.progress.v1"
TARGET_DECISION = ("decisions", "CL-OWNER-DECISION-20261218-D65-r1.json")
RELEVANCE = ("research", "RP-DOSSIER-PURPOSE", "relevance.csv")
GLOBALS = ("research", "RP-DOSSIER-PURPOSE", "globals.json")
KINDS = ("breadthV1", "lean", "depth", "noTaskAlias", "globalAlias")


def pct(n, d):
    return round(100.0 * n / d, 4) if d else None


def fig(value, definition, denominator=None, **extra):
    """One reported figure: value, optional denominator and percent, its definition, and any extra fields."""
    f = {"value": value}
    if denominator is not None:
        f["denominator"] = denominator
        f["percent"] = pct(value, denominator)
    f["definition"] = definition
    f.update(extra)
    return f


def norm_ts(ts):
    """Any ISO-8601 ledger timestamp -> 'YYYY-MM-DDTHH:MM:SSZ' (UTC), or None."""
    if not isinstance(ts, str) or not ts.strip():
        return None
    try:
        t = datetime.fromisoformat(ts.strip().replace("Z", "+00:00"))
    except ValueError:
        return None
    if t.tzinfo is None:
        t = t.replace(tzinfo=timezone.utc)
    return t.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def parse_ts(s):
    return datetime.strptime(s, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)


# --------------------------------------------------------------------------------------------- collection (replay)

def collect():
    """Replay every ledger with tools/atlas_state.py and snapshot the coverage sets after each one. atlas_state's own
    apply_galias (called at the end of every ordinary ledger) and apply_freeze (freeze ledgers) are wrapped for the
    duration of the replay only; the replay itself is unchanged. Returns the raw inputs for compute()."""
    man = atlas_state.load_manifest()
    alias = {"codes": {}, "own": set()}
    galias = {"labels": {}, "own": set()}
    bids = man["baseline"].get("ids") or {}
    baseline_ids = set(bids.get("canonical") or []) | set(bids.get("globalResolution") or [])
    excl = atlas_state.v1_exclusions() or {}
    snaps, live = {}, {}

    def snap(fname):
        a, lean, depth = live["admitted"], live["lean"], live["depth"]
        snaps[fname] = {
            "breadthV1": baseline_ids | set(a),
            "lean": set(lean),
            "depth": set(depth),
            "noTaskAlias": set(atlas_state.alias_holding(alias, lean, depth)),
            "globalAlias": set(atlas_state.galias_holding(galias, a, lean, depth, baseline_ids, excl)),
            "depthLedger": dict(depth),
        }

    orig_g, orig_f = atlas_state.apply_galias, atlas_state.apply_freeze

    def hook_g(fname, d, g, admitted, lean, depth, *rest):
        orig_g(fname, d, g, admitted, lean, depth, *rest)
        live.update(admitted=admitted, lean=lean, depth=depth)
        snap(fname)

    def hook_f(fname, d, depth, *rest):
        n = orig_f(fname, d, depth, *rest)
        if live:
            snap(fname)
        return n

    atlas_state.apply_galias, atlas_state.apply_freeze = hook_g, hook_f
    try:
        admitted, count, history, errors, _w, depth, _fr, lean = atlas_state.replay(man, alias, galias)
    finally:
        atlas_state.apply_galias, atlas_state.apply_freeze = orig_g, orig_f
    ledgers = []
    for e in man["order"]:
        raw, d = atlas_state.load_json(P("ledgers", e["file"]))
        ledgers.append({"file": e["file"], "timestampUtc": norm_ts((d or {}).get("timestampUtc"))})
    with open(P(*RELEVANCE), newline="", encoding="utf-8") as f:
        onet_universe = sorted({r["code"] for r in csv.DictReader(f) if r.get("universe") == "ONET"})
    with open(P(*GLOBALS), encoding="utf-8") as f:
        globals_on_branch = sorted({x["id"] for x in json.load(f) if isinstance(x, dict) and x.get("id")})
    ingest = atlas_state.ingest_mod()  # LC-D72j: labels brought onto the branch by classification records (scope/ingest/)
    ingested = ingest.on_branch_ids(ROOT) if ingest else []
    ingest_q = {k: {"method": v.get("method"), "needsDossier": v.get("needsDossier")} for k, v in (ingest.entries(ROOT) if ingest else {}).items()}
    with open(P(*TARGET_DECISION), encoding="utf-8") as f:
        dec = json.load(f)
    # the depth ledger of each D69 code, to tell a certificate of its D69 batch from an older one
    d69 = atlas_state.lc_d69_scope() or {}
    depth_batch = {}
    for code, lf in depth.items():
        _, ld = atlas_state.load_json(P("ledgers", lf))
        for x in (ld or {}).get("depthCertified") or []:
            if x.get("id") == code:
                depth_batch[code] = x.get("authorBatch")
    import bottleneck_engine as be  # lazy, as before; one engine collection serves the velocity and workforce blocks
    _be = be.collect()
    return {
        "denominatorV1": man["denominators"]["v1"],
        "baselineIds": sorted(baseline_ids),
        "exclusions": sorted(excl),
        "onetUniverse": onet_universe,
        "globalsOnBranch": sorted(set(globals_on_branch) | set(ingested)),
        "ingestedOnBranch": ingested,
        "ingestQueue": ingest_q,
        "queue": {k: {"method": v.get("method"), "needsDossier": v.get("needsDossier")} for k, v in (atlas_state.global_queue() or {}).items()},
        "d69Scope": [{"batch": b.get("batch"), "codes": [{"onetCode": c.get("onetCode"), "title": c.get("title"), "sectors": c.get("sectors") or []}
                                                        for c in b.get("codes") or []]} for b in d69.get("batches") or []],
        "depthBatch": depth_batch,
        "targetDecision": {"file": "/".join(TARGET_DECISION), "alias": dec.get("alias"),
                           "verbatim": [a.get("verbatim") for a in dec.get("ownerAnswers") or []]},
        "ledgers": ledgers,
        "snapshots": snaps,
        "final": {"breadthV1": baseline_ids | set(admitted), "lean": set(lean), "depth": set(depth),
                  "noTaskAlias": set(atlas_state.alias_holding(alias, lean, depth)),
                  "globalAlias": set(atlas_state.galias_holding(galias, admitted, lean, depth, baseline_ids, excl))},
        "replayErrors": list(errors),
        "velocity": velocity_snapshot(_be),
        "workforce": _be["workforce"],  # LC-D76: the engine's own workforce.snapshot(ROOT), computed once (same root, deterministic)
    }


def workforce_snapshot():
    """LC-D72g: registered workers, per-worker throughput, open/stale leases and queue depth (tools/workforce.py)."""
    import workforce  # lazy, like the engine block below
    return workforce.snapshot(ROOT)


def velocity_snapshot(data=None):
    """LC-D71c: the bottleneck engine's breach rows (report-only time/throughput limits and any blocking count breach),
    shown in the counter so a breach is seen where progress is read. Never a counter error."""
    import bottleneck_engine as be  # lazy: the engine is only needed for this block
    data = data if data is not None else be.collect()
    batches = be.window_batches(data)
    measured = be.measure(data, batches)
    lg = data.get("ledger") or {}
    return {"breaches": be.velocity_breaches(lg, measured, batches),
            "reportOnly": [m for m in sorted(lg.get("metrics") or {}) if be.report_only(m)]}


# --------------------------------------------------------------------------------------------- pure counter math

def parse_target(verbatims):
    """The owner's dossier target from the D65 verbatim answer ('We have 2,000 dossiers to complete'), or None."""
    for v in verbatims:
        m = re.search(r"(\d{1,3}(?:,\d{3})+|\d+)\s+dossiers", str(v or ""))
        if m:
            return int(m.group(1).replace(",", ""))
    return None


def union(sets):
    out = set()
    for s in sets:
        out |= s
    return out


def series_point(file, ts, s, excl):
    anyc = union(s[k] for k in KINDS)
    return {"file": file, "timestampUtc": ts, "anyCoverage": len(anyc), "anyCoverageInScope": len(anyc - excl),
            "breadthV1": len(s["breadthV1"]), "lean": len(s["lean"]), "depth": len(s["depth"]),
            "noTaskAlias": len(s["noTaskAlias"]), "globalAlias": len(s["globalAlias"])}


def build_history(data):
    """One point before the first ledger (baseline only) and one after every ledger, in MANIFEST order; a ledger the
    replay snapshots nothing for (a duplicate ledger, a refused freeze) carries the previous point forward."""
    excl = set(data["exclusions"])
    base = set(data["baselineIds"])
    cur = {"breadthV1": base, "lean": set(), "depth": set(), "noTaskAlias": set(), "globalAlias": set()}
    first_ts = next((l["timestampUtc"] for l in data["ledgers"] if l["timestampUtc"]), None)
    pts = [series_point("BASELINE", first_ts, cur, excl)]
    last_ts = first_ts
    for l in data["ledgers"]:
        cur = data["snapshots"].get(l["file"], cur)
        ts = l["timestampUtc"] or last_ts
        last_ts = max(last_ts or ts, ts) if ts else last_ts
        pts.append(series_point(l["file"], ts, cur, excl))
    return pts


def value_at(pts, when, key):
    """The figure as it stood at time `when`: the last point whose timestamp is at or before it (in MANIFEST order,
    the latest such point), else the baseline point."""
    v = pts[0][key]
    for p in pts:
        if p["timestampUtc"] and p["timestampUtc"] <= when:
            v = p[key]
    return v


def compute(data):
    excl = set(data["exclusions"])
    v1d = data["denominatorV1"]
    in_scope_d = v1d - len(excl)
    onet = set(data["onetUniverse"])
    onet_in = onet - excl
    global_total = v1d - len(onet)
    fin = data["final"]
    anyc = union(fin[k] for k in KINDS)
    any_in = anyc - excl
    errors = list(data.get("replayErrors") or [])
    out_of_universe = sorted(i for i in anyc if not i.startswith("PW-") and i not in onet)
    if out_of_universe:
        errors.append(f"PROGRESS_OUTSIDE_UNIVERSE: {len(out_of_universe)} covered O*NET ids are not in {'/'.join(RELEVANCE)}: {out_of_universe[:5]}")

    # --- kinds, overlaps and exclusive contributions
    kind_def = {
        "breadthV1": "v1 breadth: the 134 baseline records plus every breadth-admitted id still admitted after replay (atlas_state v1.covered)",
        "lean": "LC-D52a lean dossiers certified after replay (atlas_state v1_leanCertified)",
        "depth": "LC-D14 depth-certified records after replay (atlas_state v1_depthCertified)",
        "noTaskAlias": "LC-D66a aliases of no-task O*NET codes to a certified sibling that still hold (atlas_state v1_aliasCovered); not dossiers",
        "globalAlias": "LC-D69g aliases of global labels to the certified O*NET code they equal or narrow that still hold (atlas_state v1_globalAliasCovered); not dossiers",
    }
    kinds = {}
    for k in KINDS:
        others = union(fin[o] for o in KINDS if o != k)
        kinds[k] = fig(len(fin[k]), kind_def[k], v1d, inScope=len(fin[k] - excl), onlyThisKind=len(fin[k] - others),
                       alsoCoveredByAnotherKind=len(fin[k] & others), additive="NOT_ADDITIVE")
    kind_sum = sum(len(fin[k]) for k in KINDS)
    overlaps = {f"{a}&{b}": len(fin[a] & fin[b]) for i, a in enumerate(KINDS) for b in KINDS[i + 1:] if fin[a] & fin[b]}
    dossier_backed = fin["breadthV1"] | fin["lean"] | fin["depth"]

    # --- by source
    onet_cov = anyc & onet_in
    g_ids = {i for i in anyc if i.startswith("PW-")}
    on_branch = set(data["globalsOnBranch"])
    q_d69 = data["queue"]
    q = dict(data.get("ingestQueue") or {}, **q_d69)  # LC-D72j: reviewed ingest labels classify like queue labels
    g_unc = sorted(on_branch - g_ids)
    needs_dossier = [i for i in g_unc if (q.get(i) or {}).get("needsDossier") is True]
    needs_review = [i for i in g_unc if (q.get(i) or {}).get("method") == "NEEDS_REVIEW"]
    other_unc = [i for i in g_unc if i not in set(needs_dossier) | set(needs_review)]
    known = on_branch | g_ids
    not_on_branch = global_total - len(known)
    split = {
        "covered": fig(len(g_ids), "distinct global labels (PW-DISC ids) with any coverage: breadth (incl. the baseline's global resolutions), lean or global alias", global_total),
        "needsDossierUncovered": fig(len(needs_dossier), "labels on the branch with NO coverage of any kind that the pinned LC-D69 queue marks needsDossier; NOT the whole needs-dossier queue (see needsDossierQueue below: queued labels without their own lean dossier are mostly already counted as covered through breadth)", global_total),
        "needsReview": fig(len(needs_review), "labels on the branch, not covered, with queue method NEEDS_REVIEW (neither alias nor dossier until reviewed)", global_total),
        "otherOnBranchUncovered": fig(len(other_unc), "labels on the branch, not covered, that are neither needs-dossier nor needs-review (e.g. an ALIAS label not yet recorded)", global_total),
        "notYetOnBranch": fig(not_on_branch, f"1,195 global labels minus every label on the branch ({'/'.join(GLOBALS)}, LC-D72j ingest records scope/ingest/, plus covered ids not listed there): their titles are not on the branch yet", global_total,
                              globalsJsonLabels=len(on_branch - set(data.get("ingestedOnBranch") or [])),
                              ingestRecordLabels=len(data.get("ingestedOnBranch") or []), coveredIdsNotInGlobalsJson=len(g_ids - on_branch)),
    }
    split_sum = sum(split[k]["value"] for k in split)
    if not_on_branch < 0 or split_sum != global_total:
        errors.append(f"PROGRESS_GLOBAL_SPLIT: parts sum to {split_sum}, not {global_total}")
    # The needs-dossier queue, split into mutually exclusive parts that must sum to the queue (no part is a subset of
    # another, so the figure cannot be misread as "only N queued labels lack a dossier").
    q_nd = sorted(i for i, v in q_d69.items() if (v or {}).get("needsDossier") is True)  # the pinned LC-D69 queue only
    nd_lean = [i for i in q_nd if i in fin["lean"]]
    nd_breadth = [i for i in q_nd if i not in fin["lean"] and i in fin["breadthV1"]]
    nd_alias = [i for i in q_nd if i not in fin["lean"] and i not in fin["breadthV1"] and i in anyc]
    nd_unc = [i for i in q_nd if i not in anyc]
    nd_parts = {
        "leanDossier": fig(len(nd_lean), "queued needs-dossier labels that now have their own lean dossier (queue item done)", len(q_nd)),
        "breadthCoveredNoLeanDossier": fig(len(nd_breadth), "queued needs-dossier labels already counted in any coverage through breadth v1 (baseline or admitted record), still without their own lean dossier: counted as covered, still queued", len(q_nd)),
        "otherCoverageNoDossier": fig(len(nd_alias), "queued needs-dossier labels covered only by another kind (e.g. an alias), without breadth or lean", len(q_nd)),
        "uncovered": fig(len(nd_unc), "queued needs-dossier labels with no coverage of any kind (equals Global: needsDossierUncovered when every queued label is on the branch)", len(q_nd)),
    }
    nd_sum = sum(v["value"] for v in nd_parts.values())
    if nd_sum != len(q_nd):
        errors.append(f"PROGRESS_QUEUE_SPLIT: needs-dossier parts sum to {nd_sum}, not {len(q_nd)}")
    nd_queue = {"queued": fig(len(q_nd), "labels the pinned LC-D69 global-titles queue marks needsDossier (each still needs its own lean dossier unless leanDossier below)"),
                "parts": nd_parts,
                "reading": f"queued {len(q_nd):,} = {len(nd_lean):,} with a lean dossier + {len(nd_breadth):,} already counted via breadth (no lean dossier yet) + "
                           f"{len(nd_alias):,} covered by another kind + {len(nd_unc):,} uncovered; the parts are mutually exclusive and sum to the queue"}

    # --- target
    target = parse_target(data["targetDecision"]["verbatim"])
    if target is None:
        errors.append(f"PROGRESS_TARGET_MISSING: no 'N dossiers' in {data['targetDecision']['file']}")
    tgt = None
    if target:
        tgt = {
            "target": target,
            "targetSource": f"{data['targetDecision']['alias']} ({data['targetDecision']['file']}), owner verbatim: \"{data['targetDecision']['verbatim'][0]}\"",
            "reading": "LC-D65c reads the owner's '100% dossiers made' as full coverage, so the primary figure is distinct jobs with any coverage; dossier-backed (aliases left out) is shown beside it",
            "anyCoverage": fig(len(anyc), "distinct jobs with any coverage (see anyCoverage) against the owner's target", target,
                               remaining=max(0, target - len(anyc)), reached=len(anyc) >= target),
            "dossierBacked": fig(len(dossier_backed), "distinct jobs with a breadth, lean or depth record (no alias-only jobs) against the owner's target", target,
                                 remaining=max(0, target - len(dossier_backed)), reached=len(dossier_backed) >= target),
        }

    # --- D69 depth programme
    d69_rows, sectors = [], {}
    for b in data["d69Scope"]:
        for c in b["codes"]:
            code = c["onetCode"]
            got = data["depthBatch"].get(code) or ""
            m = atlas_state.BATCH_CANON.fullmatch(got)
            ok = code in fin["depth"] and bool(m) and m.group(2) == b["batch"]
            d69_rows.append({"batch": b["batch"], "onetCode": code, "title": c.get("title"), "sectors": c["sectors"],
                             "certified": ok, "certifiedBy": got if ok else None})
            for s in c["sectors"]:
                sectors.setdefault(s, {"certified": 0, "codes": 0})
                sectors[s]["codes"] += 1
                sectors[s]["certified"] += 1 if ok else 0
    n_cert = sum(1 for r in d69_rows if r["certified"])
    d69 = {
        "certified": fig(n_cert, "codes of the pinned LC-D69b scope whose current depth certificate comes from their own D69 batch (authorBatch Dnnn of the scope)", len(d69_rows)),
        "bySector": {s: fig(v["certified"], f"certified D69 codes listed under sector '{s}' (scope sectors field; a code with several sectors counts in each)", v["codes"]) for s, v in sorted(sectors.items())},
        "codes": d69_rows,
    }

    # --- history and deltas
    pts = build_history(data)
    latest = max((p["timestampUtc"] for p in pts if p["timestampUtc"]), default=None)
    deltas = {}
    if latest:
        for label, hrs in (("last24h", 24), ("last7d", 168)):
            since = (parse_ts(latest) - timedelta(hours=hrs)).strftime("%Y-%m-%dT%H:%M:%SZ")
            deltas[label] = {"from": since, "to": latest,
                             "definition": f"figure at the latest ledger timestamp minus the figure as it stood {hrs} h earlier (the last ledger at or before then); relative to ledger time, never the wall clock",
                             **{k: pts[-1][k] - value_at(pts, since, k) for k in ("anyCoverage", "anyCoverageInScope", "breadthV1", "lean", "depth", "noTaskAlias", "globalAlias")}}
    daily = {}
    for p in pts:
        if p["timestampUtc"]:
            daily[p["timestampUtc"][:10]] = {k: v for k, v in p.items() if k != "file"} | {"lastLedger": p["file"]}
    if pts[-1] != series_point(pts[-1]["file"], pts[-1]["timestampUtc"], fin, excl):
        errors.append("PROGRESS_HISTORY_FINAL: the last history point differs from the final replay")

    return {
        "schema": SCHEMA,
        "generatedBy": "tools/atlas_progress.py (LC-D71a; deterministic replay of the branch via tools/atlas_state.py; never typed)",
        "asOfLedger": {"file": pts[-1]["file"], "timestampUtc": latest},
        "universe": {
            "v1": fig(v1d, "recorded v1 denominator (ledgers/MANIFEST.json denominators.v1, never rewritten)"),
            "v1InScope": fig(in_scope_d, "v1 minus the LC-D69c exclusions (scope/V1-SCOPE-EXCLUSIONS.json)", excluded=len(excl)),
            "onet": fig(len(onet), f"O*NET codes of the v1 universe (rows with universe ONET in {'/'.join(RELEVANCE)})"),
            "onetInScope": fig(len(onet_in), "O*NET universe minus the LC-D69c exclusions"),
            "global": fig(global_total, "global labels of v1 = v1 denominator minus the O*NET universe"),
        },
        "anyCoverage": {
            "all": fig(len(anyc), "distinct jobs (O*NET codes and PW-DISC labels) covered by at least one kind: breadth v1 (baseline + admitted), lean, depth, LC-D66a no-task alias or LC-D69g global alias; each job once", v1d),
            "inScope": fig(len(any_in), "the same, without the LC-D69c excluded codes", in_scope_d),
            "uncoveredInScope": fig(in_scope_d - len(any_in), "in-scope v1 jobs with no coverage of any kind", in_scope_d),
        },
        "byKind": {
            "note": "Each kind counts its own ids; one job can hold several kinds (e.g. a breadth record that is also lean-certified). The kinds are NOT additive: their sum overstates coverage. Use anyCoverage for the distinct total.",
            "sumOfKinds": fig(kind_sum, "plain sum of the five kind figures; NOT a coverage figure (double counts jobs held by several kinds)", additive="NOT_ADDITIVE"),
            "doubleCounted": fig(kind_sum - len(anyc), "sumOfKinds minus anyCoverage: how many job-kind pairs the plain sum counts twice or more"),
            "kinds": kinds,
            "pairwiseOverlaps": overlaps,
        },
        "bySource": {
            "onetInScope": fig(len(onet_cov), "in-scope O*NET codes with any coverage", len(onet_in)),
            "onetInScopeUncovered": sorted(onet_in - anyc),
            "global": split,
            "globalNote": "The five global parts are mutually exclusive and sum to the 1,195 global labels (PROGRESS_GLOBAL_SPLIT otherwise)",
            "needsDossierQueue": nd_queue,
        },
        "target": tgt,
        "depthProgrammeD69": d69,
        "deltas": deltas,
        "history": {
            "definition": "one point before the first ledger (baseline records only) and one after each ledger in ledgers/MANIFEST.json order, stamped with the ledger's own timestampUtc (normalised to UTC); figures as defined above",
            "points": len(pts),
            "daily": [daily[k] for k in sorted(daily)],
            "series": pts,
        },
        "velocityLimits": {
            "definition": "metrics of config/DOSSIER-BOTTLENECK-LEDGER.json whose value (recomputed from branch evidence by tools/bottleneck_engine.py) is past its ceiling or floor; batch = the recorded batches past the bound where the metric is per batch",
            "rule": "LC-D71c (owner, live 2026-12-27: Flag only): every measured limit of the ledger, time, throughput and count ceilings alike, is REPORT-ONLY; a breach is flagged here and in state/BOTTLENECKS for us to fix and never fails prepush, CI or this counter's checks",
            "reportOnlyMetrics": (data.get("velocity") or {}).get("reportOnly") or [],
            "breaches": (data.get("velocity") or {}).get("breaches") or [],
        },
        "workforce": data.get("workforce"),
        "checks": {"errors": errors, "ok": not errors},
    }


# --------------------------------------------------------------------------------------------- rendering

def md_fig(f):
    if f.get("denominator") is None:
        return f"{f['value']:,}"
    return f"{f['value']:,} / {f['denominator']:,} ({f['percent']:.2f}%)"


def render_md(r):
    L = ["# KEYFLOW Workforce Atlas: running progress counter (LC-D71a)", "",
         f"Generated by `tools/atlas_progress.py` from the branch (ledger replay via `tools/atlas_state.py`); as of ledger "
         f"`{r['asOfLedger']['file']}` ({r['asOfLedger']['timestampUtc']}). Do not edit: `tools/prepush.sh` regenerates it and "
         f"`--check` fails when it is stale.", "", "## Headline", "",
         "| Figure | Value | Definition |", "|---|---|---|"]
    a = r["anyCoverage"]
    L.append(f"| Any coverage, all v1 | {md_fig(a['all'])} | {a['all']['definition']} |")
    L.append(f"| Any coverage, in scope | {md_fig(a['inScope'])} | {a['inScope']['definition']} |")
    if r["target"]:
        t = r["target"]
        L.append(f"| Toward the owner's {t['target']:,} (any coverage) | {md_fig(t['anyCoverage'])}, remaining {t['anyCoverage']['remaining']:,} | {t['anyCoverage']['definition']} |")
        L.append(f"| Toward the owner's {t['target']:,} (dossier-backed) | {md_fig(t['dossierBacked'])}, remaining {t['dossierBacked']['remaining']:,} | {t['dossierBacked']['definition']} |")
    d = r["depthProgrammeD69"]["certified"]
    L.append(f"| D69 depth programme | {md_fig(d)} | {d['definition']} |")
    L += ["", f"Target source: {r['target']['targetSource'] if r['target'] else 'missing'}.", "",
          "## By kind (NOT additive)", "", r["byKind"]["note"], "",
          "| Kind | Covered / v1 | In scope | Only this kind | Also another kind | Definition |", "|---|---|---|---|---|---|"]
    for k, f in r["byKind"]["kinds"].items():
        L.append(f"| {k} | {md_fig(f)} | {f['inScope']:,} | {f['onlyThisKind']:,} | {f['alsoCoveredByAnotherKind']:,} | {f['definition']} |")
    L += ["", f"Sum of kinds {r['byKind']['sumOfKinds']['value']:,} (NOT a coverage figure) = any coverage "
              f"{r['anyCoverage']['all']['value']:,} + {r['byKind']['doubleCounted']['value']:,} job-kind pairs counted more than once.", "",
          "## By source", "", "| Source | Value | Definition |", "|---|---|---|"]
    s = r["bySource"]
    L.append(f"| O*NET in scope | {md_fig(s['onetInScope'])} | {s['onetInScope']['definition']} |")
    for k, f in s["global"].items():
        L.append(f"| Global: {k} | {md_fig(f)} | {f['definition']} |")
    L.append("")
    L.append(s["globalNote"] + ".")
    nq = s["needsDossierQueue"]
    L += ["", f"Needs-dossier queue: {nq['reading']}.", "", "| Queue part | Value | Definition |", "|---|---|---|",
          f"| Queued needs-dossier (all) | {md_fig(nq['queued'])} | {nq['queued']['definition']} |"]
    for k, f in nq["parts"].items():
        L.append(f"| Queue: {k} | {md_fig(f)} | {f['definition']} |")
    if s["onetInScopeUncovered"]:
        L.append(f"\nIn-scope O*NET codes with no coverage: {', '.join(s['onetInScopeUncovered'])}.")
    L += ["", "## D69 depth programme by sector (NOT additive)", "", "A code listed under several sectors counts in each, so the sector rows can sum to more than the programme total.", "",
          "| Sector | Certified / codes |", "|---|---|"]
    for sec, f in r["depthProgrammeD69"]["bySector"].items():
        L.append(f"| {sec} | {md_fig(f)} |")
    L += ["", "| Batch | Code | Title | Certified by |", "|---|---|---|---|"]
    for c in r["depthProgrammeD69"]["codes"]:
        L.append(f"| {c['batch']} | {c['onetCode']} | {c['title'] or ''} | {c['certifiedBy'] or 'not yet'} |")
    L += ["", "## Running counter", ""]
    for lab, dl in r["deltas"].items():
        L.append(f"- {lab} ({dl['from']} to {dl['to']}): any coverage {dl['anyCoverage']:+,}, lean {dl['lean']:+,}, depth {dl['depth']:+,}, "
                 f"breadth v1 {dl['breadthV1']:+,}, no-task alias {dl['noTaskAlias']:+,}, global alias {dl['globalAlias']:+,}. {dl['definition']}.")
    L += ["", r["history"]["definition"] + "; the table keeps the last point of each UTC day (full series in PROGRESS.json).", "",
          "| Date (UTC) | Any coverage | In scope | Breadth v1 | Lean | Depth | No-task alias | Global alias | Last ledger |",
          "|---|---|---|---|---|---|---|---|---|"]
    for p in r["history"]["daily"]:
        L.append(f"| {p['timestampUtc'][:10]} | {p['anyCoverage']:,} | {p['anyCoverageInScope']:,} | {p['breadthV1']:,} | {p['lean']:,} | {p['depth']:,} | "
                 f"{p['noTaskAlias']:,} | {p['globalAlias']:,} | {p['lastLedger']} |")
    v = r["velocityLimits"]
    L += ["", "## Workflow limits (LC-D71c, report-only)", "", f"{v['rule']}. Definition: {v['definition']}.", ""]
    if v["breaches"]:
        L += ["| Status | Metric | Value | Ceiling / floor | Batch | Enforcement |", "|---|---|---|---|---|---|"]
        L += [f"| {x['status']} | {x['metric']} | {x['value']} | {('<= ' + str(x['ceiling'])) if x['ceiling'] is not None else ('>= ' + str(x['floor']))} | {x['batch'] or '-'} | {x['enforcement']} |" for x in v["breaches"]]
    else:
        L.append("No breach: every measured workflow metric is within its bound.")
    if r.get("workforce"):
        import workforce
        L += [""] + workforce.md(r["workforce"])
    L += ["", f"Checks: {'OK' if r['checks']['ok'] else 'ERRORS: ' + '; '.join(r['checks']['errors'])}", ""]
    return "\n".join(L)


def outputs(r):
    return {"PROGRESS.json": json.dumps(r, indent=1, ensure_ascii=False, sort_keys=False) + "\n", "PROGRESS.md": render_md(r)}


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
    sd = argv[argv.index("--state-dir") + 1] if "--state-dir" in argv else P("state")
    r = compute(collect())
    outs = outputs(r)
    for e in r["checks"]["errors"]:
        print("ERROR", e)
    if "--check" in argv:
        stale = stale_files(outs, sd)
        if stale:
            print(f"PROGRESS_STALE: {', '.join(stale)} differ from the replay; run tools/atlas_progress.py and commit")
            return 1
    else:
        for n, body in outs.items():
            with open(os.path.join(sd, n), "w", encoding="utf-8") as f:
                f.write(body)
    a, t = r["anyCoverage"]["all"], r["target"] or {}
    print(f"PROGRESS any {a['value']}/{a['denominator']} ({a['percent']}%)  in-scope {r['anyCoverage']['inScope']['value']}/{r['anyCoverage']['inScope']['denominator']}  "
          f"target {t.get('target')} remaining {(t.get('anyCoverage') or {}).get('remaining')}  D69 {r['depthProgrammeD69']['certified']['value']}/{r['depthProgrammeD69']['certified']['denominator']}  "
          f"errors {len(r['checks']['errors'])}")
    return 0 if r["checks"]["ok"] else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
