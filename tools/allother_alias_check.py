#!/usr/bin/env python3
"""LC-D66a (owner 2026-12-22 live): deterministic validator for the O*NET 'All Other' alias map, r3.

Schema: peopleworks.atlas.onet-allother-alias-map.v1   (stdlib only, no model judgement)

  python3 allother_alias_check.py <alias_map.json> <atlas_root> [--onet <O*NET 31 csv dir>]

r2 closed the gaps found by the review of r1 (REVIEW-...-r1.json; r1's validator is kept as allother_alias_check_r1.py).
r3 adds the cheap hardening asked for after the review of r2 (REVIEW-...-r2.json): candidateCount is an int; a
JUDGEMENT entry has runners-up; relationDefinition, the pinned overrides' texts, the pending reason and pendingNote
are pinned word for word; ONLY_CANDIDATE reasons start with a fixed checkable template; a v1ScopeNote's status
equals its follow-up's status in V1-SCOPE-EXCLUSIONS.json; a runner-up labelled 'related' must be in O*NET
related_occupations and its relatedOccupationsRank, if given, must match.
LIMIT: the truth of free reason text (every JUDGEMENT reason and the tail of a templated one) is checked only by
review, not by this validator.

Checks:
  1. schema; ownerDecision LC-D66a; decisionFile is exactly decisions/CL-OWNER-DECISION-20261222-D66-r1.json, exists,
     and its decision block carries LC-D66a.
  2. The map holds exactly the codes tools/lean_queue.py currently serves (93), each once.
  3. Each code has zero O*NET task statements and taskCount 0; titles (code, canonical, runners-up) match
     occupation_data.csv; relevanceTier/relevanceScore match relevance.csv; the code is in tierCAll.
  4. Each canonical code is lean- or depth-certified in state/ATLAS-STATE.json and canonicalStatus says which.
     canonicalLedger is in ledgers/MANIFEST.json with a matching sha256, its own leanCertified/depthCertified list
     names the code, and it is the ledger that tools/atlas_state.py's own replay (lean_errors and supersedes
     included) credits with the certificate.
  5. Nearness. socLevel agrees with the prefixes (detailed = first 6 chars, broad = 5, minor = 4, related = O*NET
     related_occupations). Nothing certified may exist at a narrower level, except for the overrides pinned in
     PINNED_OVERRIDES below. A pinned override must also appear in the map's permittedLevelOverrides with the same
     terms, and its condition is checked: the skipped level holds exactly the one named certified code, that code
     is runnersUp[0], nothing certified exists at the detailed level, and the canonical is in the SOC minor group.
     Any other levelOverride fails. Inside the chosen level, a certified O*NET specialty of the same SOC code (same
     first 7 chars) must be taken when one exists, and a better related_occupations rank may not be passed over.
  6. candidateCount equals the number of certified candidates the choice was made among: the same-code specialties
     when any exist, otherwise every certified code at the chosen level. reasonBasis is ONLY_CANDIDATE when that
     count is 1, JUDGEMENT when it is more than 1, and PINNED_OVERRIDE for a pinned override.
  7. semanticRelation is fixed by the map's relationDefinition: "broader" when the canonical is an O*NET specialty
     of the same SOC code (the residual code contains it); "sibling" when it is a different SOC code (the residual
     'All Other' code excludes separately listed occupations, so the two sit side by side). Nothing else is allowed.
  8. reason is exactly one sentence that names the canonical title verbatim. A JUDGEMENT reason starts with
     "Judgement:", and only a JUDGEMENT reason may say "most general" or "general case". No reason may use the
     word "largest" (no employment data is in the basis).
  9. runnersUp: at most 3, distinct, not the code or the canonical, certified; each runner-up's title, socLevel and
     canonicalStatus are correct.
 10. PENDING_CANONICAL only when nothing certified exists in the minor group and no related certified code exists.
     Its canonical fields are null. pendingNote appears on a pending entry exactly when its title lacks 'All Other'.
 11. v1 scope. An entry whose code or canonical is named in V1-SCOPE-EXCLUSIONS.json excludedOccupations carries a
     v1ScopeNote with that follow-up and inference false. An entry that falls under a ruling only by inference
     (FOLLOWUP_PREFIXES) carries a v1ScopeNote with inference true and a non-empty basis. Any v1ScopeNote names a
     known follow-up.
 12. Every field of counts equals compute_counts(aliases): the same keys and the same values.
Prints ALIAS_OK ... or ALIAS_BAD with one reason per line. Exit 0 / 1.

Recorded mode (CI, tools/prepush.sh; added when the validator was committed to the atlas):
  python3 tools/allother_alias_check.py --recorded [atlas_root]
Checks every map named by an aliasCovered block of a ledger in ledgers/MANIFEST.json. The authoring checks above need
the O*NET CSVs and the pre-recording state (the queue still serving the 93 codes, the canonical's latest ledger), so
they hold only when a map is written; after recording, state moves on by design. Recorded mode checks what must stay
true: schema, decision, status REVIEWED, a string authorSession, the pinned definitions and override texts, every
code once and in scope/ONET-NOTASK-CODES-31.json with its title (zero O*NET task statements), taskCount 0, the
pending rules, socLevel and semanticRelation by prefix, reason form and basis labels, runners-up form, and counts.
Canonical, canonicalLedger and certification are checked by tools/atlas_state.py when the ledger is replayed.
Prints ALIAS_RECORDED_OK maps=N or ALIAS_RECORDED_BAD. Exit 0 / 1.
"""
import csv
import hashlib
import importlib.util
import json
import os
import re
import sys
from collections import Counter

SCHEMA = "peopleworks.atlas.onet-allother-alias-map.v1"
DECISION_FILE = "decisions/CL-OWNER-DECISION-20261222-D66-r1.json"
DEFAULT_ONET = "/tmp/claude-0/onet31/db_31_0_csv"
LEVELS = (("detailed", 6), ("broad", 5), ("minor", 4))
STATUSES = {"CERTIFIED_LEAN", "CERTIFIED_DEPTH", "PENDING_CANONICAL"}
BASES = {"ONLY_CANDIDATE", "JUDGEMENT", "PINNED_OVERRIDE"}
# The only level overrides allowed: code -> (canonical, skipped prefix, the one certified code at that prefix).
PINNED_OVERRIDES = {
    "43-9199.00": ("43-9061.00", "43-91", "43-9111.00"),
    "53-7199.00": ("53-7062.00", "53-71", "53-7121.00"),
}
# Texts pinned word for word (r3), so they cannot be rewritten without changing this validator.
PINNED_OVERRIDE_TEXT = {
    "43-9199.00": {
        "condition": "The broad step (first 5 characters 43-91) holds exactly one certified code, 43-9111.00 Statistical Assistants; nothing certified shares 43-919x; the canonical is in the same SOC minor group 43-9000; 43-9111.00 is listed as runnersUp[0].",
        "levelOverride": "The rule's broad step (prefix 43-91) yields only 43-9111 Statistical Assistants, a narrow specialty; the 5-character prefix is not a real SOC level (43-9061 and 43-9111 sit in the same SOC minor group 43-9000), so the minor-group general case 43-9061 Office Clerks, General is taken instead and 43-9111 is listed as the first runner-up.",
        "reason": "Under the pinned override the broad step (prefix 43-91) holds only 43-9111.00 Statistical Assistants, a narrow specialty, so Office Clerks, General is taken from the same SOC minor group 43-9000.",
    },
    "53-7199.00": {
        "condition": "The broad step (first 5 characters 53-71) holds exactly one certified code, 53-7121.00 Tank Car, Truck, and Ship Loaders; nothing certified shares 53-719x; the canonical is in the same SOC minor group 53-7000; 53-7121.00 is listed as runnersUp[0].",
        "levelOverride": "The rule's broad step (prefix 53-71) yields only 53-7121 Tank Car, Truck, and Ship Loaders, a narrow specialty; the 5-character prefix is not a real SOC level (53-7062 and 53-7121 sit in the same SOC minor group 53-7000), so the minor-group general case 53-7062 is taken instead and 53-7121 is listed as the first runner-up.",
        "reason": "Under the pinned override the broad step (prefix 53-71) holds only 53-7121.00 Tank Car, Truck, and Ship Loaders, a narrow specialty, so Laborers and Freight, Stock, and Material Movers, Hand is taken from the same SOC minor group 53-7000.",
    },
}
RELATION_DEFINITION = {
    "broader": "The canonical is an O*NET specialty of the same SOC code (same first 7 characters, e.g. 13-1199.04 under 13-1199.00); the residual 'All Other' code contains it and covers more.",
    "sibling": "The canonical is a different SOC code in the same SOC group; SOC residual 'All Other' codes exclude the separately listed occupations, so the two sit side by side and the canonical stands in for the residual by resemblance.",
}
PENDING_REASON = "No code in the military major group 55 is lean- or depth-certified and O*NET 31 lists no related occupations for this code, so no sibling exists under the rule."
PENDING_NOTE = "Not an 'All Other' code: a specific military occupation that O*NET publishes without task statements."
PENDING_PREFIX = "55-"
# Codes that fall under a v1 ruling by inference only (the exclusions file names 41-2012.00 alone).
FOLLOWUP_PREFIXES = {"FU-ATLAS-GAMING-SCOPE": ("39-301", "43-3041")}


def read_csv(path):
    with open(path, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def load_tool(root, name):
    """Load an atlas tool from <root>/tools without writing bytecode into the clone."""
    sys.dont_write_bytecode = True
    spec = importlib.util.spec_from_file_location("atlas_" + name, os.path.join(root, "tools", name + ".py"))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def level_of(code, canon):
    for name, n in LEVELS:
        if code[:n] == canon[:n]:
            return name
    return "related"


def relation_of(code, canon):
    return "broader" if canon[:7] == code[:7] else "sibling"


def compute_counts(aliases):
    lv = [a.get("socLevel") for a in aliases]
    return {
        "total": len(aliases),
        "bySocLevel": dict(sorted(Counter(str(x) for x in lv).items())),
        "byRuleStep": {"1_detailed": lv.count("detailed"), "2_broad": lv.count("broad"),
                       "3_minor": lv.count("minor"), "4_related": lv.count("related"), "none_pending": lv.count(None)},
        "byStatus": dict(sorted(Counter(a.get("canonicalStatus") for a in aliases).items())),
        "byRelation": dict(sorted(Counter(str(a.get("semanticRelation")) for a in aliases).items())),
        "byReasonBasis": dict(sorted(Counter(str(a.get("reasonBasis")) for a in aliases).items())),
        "sameSocCodeSpecialty": sum(1 for a in aliases if a.get("canonicalOnetCode")
                                    and a["canonicalOnetCode"][:7] == a.get("onetCode", "")[:7]),
        "levelOverrides": sum(1 for a in aliases if a.get("levelOverride")),
        "v1ScopeFlagged": sum(1 for a in aliases if a.get("v1ScopeNote")),
        "allOtherTitles": sum(1 for a in aliases if "All Other" in str(a.get("title"))),
        "notAllOtherTitles": sum(1 for a in aliases if "All Other" not in str(a.get("title"))),
    }


def one_sentence(text):
    t = (text or "").strip()
    return bool(t) and t[-1] == "." and not re.search(r"[.!?]\s+\S", t[:-1]) and "e.g." not in t


def check(doc, root, onet):
    errs = []
    E = errs.append
    if doc.get("schema") != SCHEMA:
        E(f"BAD_SCHEMA {doc.get('schema')!r}")
    if doc.get("ownerDecision") != "LC-D66a":
        E("BAD_DECISION ownerDecision must be LC-D66a")
    if doc.get("decisionFile") != DECISION_FILE:
        E(f"DECISION_FILE {doc.get('decisionFile')!r} must be {DECISION_FILE}")
    else:
        dp = os.path.join(root, DECISION_FILE)
        if not os.path.exists(dp) or "LC-D66a" not in (json.load(open(dp, encoding="utf-8")).get("decision") or {}):
            E(f"DECISION_FILE_MISSING_OR_WRONG {DECISION_FILE}")

    titles = {r["O*NET-SOC Code"]: r["Title"] for r in read_csv(os.path.join(onet, "occupation_data.csv"))}
    ntask = Counter(r["O*NET-SOC Code"] for r in read_csv(os.path.join(onet, "task_statements.csv")))
    related = {}
    for r in read_csv(os.path.join(onet, "related_occupations.csv")):
        related.setdefault(r["O*NET-SOC Code"], {})[r["Related O*NET-SOC Code"]] = int(r["Index"])
    relv = {r["code"]: r for r in read_csv(os.path.join(root, "research", "RP-DOSSIER-PURPOSE", "relevance.csv"))
            if r["universe"] == "ONET"}
    state = json.load(open(os.path.join(root, "state", "ATLAS-STATE.json"), encoding="utf-8"))
    if not (state.get("checks") or {}).get("ok", False):
        E("STATE_NOT_OK state/ATLAS-STATE.json records replay errors")
    lean = set(state.get("leanCertifiedIds") or [])
    depth = set(state.get("depthCertifiedIds") or [])
    cert = lean | depth
    excl = json.load(open(os.path.join(root, "scope", "V1-SCOPE-EXCLUSIONS.json"), encoding="utf-8"))
    excl_occ = excl.get("excludedOccupations") or {}
    excl_fu = excl.get("excludedFollowUps") or {}

    # ledgers: manifest hashes, raw lists, and atlas_state's own replay (lean_errors, supersedes, freezes)
    man = json.load(open(os.path.join(root, "ledgers", "MANIFEST.json"), encoding="utf-8"))
    man_sha = {e["file"]: e["sha256"] for e in man["order"]}
    ledger_docs = {}
    for f in man_sha:
        raw = open(os.path.join(root, "ledgers", f), "rb").read()
        ledger_docs[f] = (hashlib.sha256(raw).hexdigest(), json.loads(raw))
    st_mod = load_tool(root, "atlas_state")
    rp = st_mod.replay(st_mod.load_manifest())
    replay_depth, replay_lean = rp[5], rp[7]
    if set(replay_lean) != lean or set(replay_depth) != depth:
        E("STATE_DIFFERS_FROM_REPLAY state/ATLAS-STATE.json is stale; run tools/atlas_state.py")

    lq = load_tool(root, "lean_queue")
    done, alloc, _x, _r = lq.load()
    queue = lq.queue(done, alloc)
    tier_c_all = set(alloc["newDossiers"]["Claude"].get("tierCAll") or [])

    # map-level definitions that the checks rely on
    if doc.get("relationDefinition") != RELATION_DEFINITION:
        E("RELATION_DEFINITION must be the pinned definitions of 'broader' and 'sibling', word for word")
    plo = doc.get("permittedLevelOverrides")
    if not isinstance(plo, dict) or set(plo) != set(PINNED_OVERRIDES):
        E(f"PERMITTED_OVERRIDES must pin exactly {sorted(PINNED_OVERRIDES)}")
        plo = plo if isinstance(plo, dict) else {}
    for c, (k, pref, skipped) in PINNED_OVERRIDES.items():
        p = plo.get(c) or {}
        if (p.get("canonical"), p.get("skippedPrefix"), p.get("skippedCertified")) != (k, pref, [skipped]) \
                or p.get("condition") != PINNED_OVERRIDE_TEXT[c]["condition"]:
            E(f"PERMITTED_OVERRIDE_TERMS {c}: must state canonical {k}, skippedPrefix {pref}, "
              f"skippedCertified [{skipped}] and a condition")

    aliases = doc.get("aliases")
    if not isinstance(aliases, list):
        return errs + ["NO_ALIAS_LIST"]
    seen = Counter(a.get("onetCode") for a in aliases)
    for c, n in seen.items():
        if n > 1:
            E(f"DUPLICATE {c} appears {n} times")
    if sorted(set(seen) - set(queue)):
        E(f"NOT_IN_QUEUE {sorted(set(seen) - set(queue))}")
    if sorted(set(queue) - set(seen)):
        E(f"MISSING_FROM_MAP {sorted(set(queue) - set(seen))}")
    if len(queue) != 93:
        E(f"QUEUE_SIZE lean_queue serves {len(queue)} codes, LC-D66a covers 93")

    for a in aliases:
        c = a.get("onetCode")
        k = a.get("canonicalOnetCode")
        st = a.get("canonicalStatus")
        if c not in titles:
            E(f"UNKNOWN_CODE {c}")
            continue
        if ntask.get(c, 0) != 0:
            E(f"HAS_TASKS {c}: {ntask[c]} O*NET task statements")
        if a.get("taskCount") != 0:
            E(f"TASKCOUNT {c}: taskCount must be 0")
        if a.get("title") != titles[c]:
            E(f"TITLE_MISMATCH {c}: {a.get('title')!r} != {titles[c]!r}")
        if c not in tier_c_all:
            E(f"NOT_TIER_C_ALL {c}")
        rv = relv.get(c)
        if not rv or a.get("relevanceTier") != rv["tier"] or a.get("relevanceScore") != float(rv["score"]):
            E(f"RELEVANCE_MISMATCH {c}")
        reason = str(a.get("reason") or "")
        if not one_sentence(reason):
            E(f"REASON_NOT_ONE_SENTENCE {c}")
        if re.search(r"\blargest\b", reason, re.I):
            E(f"REASON_UNSUPPORTED {c}: 'largest' is an employment claim with no basis in the inputs")

        # v1 scope
        note = a.get("v1ScopeNote")
        named = {excl_occ[x].get("followUp") for x in (c, k) if x and x in excl_occ}
        inferred = {fu for fu, prefs in FOLLOWUP_PREFIXES.items()
                    for x in (c, k) if x and any(x.startswith(p) for p in prefs)} - named
        if named or inferred:
            if not isinstance(note, dict) or note.get("followUp") not in (named | inferred):
                E(f"V1_SCOPE_UNFLAGGED {c}: falls in v1-excluded area {sorted(named | inferred)}")
            elif note.get("inference") is not (not named) or not str(note.get("basis") or "").strip():
                E(f"V1_SCOPE_BASIS {c}: v1ScopeNote needs a basis and inference={not named}")
        if note is not None and (not isinstance(note, dict) or note.get("followUp") not in excl_fu):
            E(f"V1_SCOPE_BAD_NOTE {c}: v1ScopeNote must name a follow-up in V1-SCOPE-EXCLUSIONS.json")
        elif note is not None and note.get("status") != (excl_fu[note["followUp"]] or {}).get("status"):
            E(f"V1_SCOPE_STATUS {c}: v1ScopeNote status {note.get('status')!r} != "
              f"{(excl_fu[note['followUp']] or {}).get('status')!r} in V1-SCOPE-EXCLUSIONS.json")

        rel_c = related.get(c, {})
        minor_cands = sorted(x for x in cert if x[:4] == c[:4] and x != c)
        rel_cert = sorted((i, x) for x, i in rel_c.items() if x in cert)

        if st not in STATUSES:
            E(f"BAD_STATUS {c}: {st!r}")
            continue
        if st == "PENDING_CANONICAL":
            if minor_cands or rel_cert:
                E(f"PENDING_BUT_SIBLING_EXISTS {c}: {(minor_cands + [x for _, x in rel_cert])[:3]}")
            for f in ("canonicalOnetCode", "canonicalTitle", "canonicalLedger", "socLevel", "semanticRelation",
                      "reasonBasis", "candidateCount", "levelOverride"):
                if a.get(f) is not None:
                    E(f"PENDING_FIELD_SET {c}: {f} must be null or absent")
            if a.get("runnersUp"):
                E(f"PENDING_RUNNERS_UP {c}")
            if bool(a.get("pendingNote")) != ("All Other" not in titles[c]):
                E(f"PENDING_NOTE {c}: pendingNote appears exactly when the title lacks 'All Other'")
            elif a.get("pendingNote") and a["pendingNote"] != PENDING_NOTE:
                E(f"PENDING_NOTE_TEXT {c}: pendingNote must be the pinned text")
            if not c.startswith(PENDING_PREFIX) or reason != PENDING_REASON:
                E(f"PENDING_REASON {c}: the pinned pending reason holds only for 55-xxxx codes and must be used word for word")
            continue
        if a.get("pendingNote"):
            E(f"PENDING_NOTE_ON_MAPPED {c}")

        # certified canonical
        if not k or k not in titles:
            E(f"BAD_CANONICAL {c}: {k!r}")
            continue
        if k == c or k in seen:
            E(f"CANONICAL_IS_ALIAS {c}: {k}")
        if a.get("canonicalTitle") != titles[k]:
            E(f"CANONICAL_TITLE_MISMATCH {c}: {a.get('canonicalTitle')!r} != {titles[k]!r}")
        if titles[k] not in reason:
            E(f"REASON_DOES_NOT_NAME_CANONICAL {c}: reason must name {titles[k]!r}")
        actual = "CERTIFIED_LEAN" if k in lean else ("CERTIFIED_DEPTH" if k in depth else "PENDING_CANONICAL")
        if st != actual:
            E(f"STATUS_DRIFT {c} ({k}): declared {st}, state says {actual}")
            continue
        lf = a.get("canonicalLedger")
        want_lf = (replay_lean if st == "CERTIFIED_LEAN" else replay_depth).get(k)
        if lf not in ledger_docs:
            E(f"LEDGER_NOT_IN_MANIFEST {c}: {lf!r}")
        else:
            got_sha, ld = ledger_docs[lf]
            if got_sha != man_sha[lf]:
                E(f"LEDGER_HASH {c}: {lf} sha256 differs from MANIFEST")
            key = "leanCertified" if st == "CERTIFIED_LEAN" else "depthCertified"
            if k not in {x.get("id") for x in ld.get(key) or []}:
                E(f"LEDGER_DOES_NOT_CERTIFY {c}: {lf} does not list {k} in {key}")
            if lf != want_lf:
                E(f"LEDGER_NOT_LATEST {c}: atlas_state replay credits {k} to {want_lf}, entry cites {lf}")

        lvl = level_of(c, k)
        if a.get("socLevel") != lvl:
            E(f"SOCLEVEL_MISMATCH {c}->{k}: declared {a.get('socLevel')!r}, prefixes say {lvl!r}")
        if lvl == "related" and k not in rel_c:
            E(f"RELATED_NOT_RELATED {c}->{k}")
        if a.get("relatedOccupationsRank") != rel_c.get(k):
            E(f"RELATED_RANK_MISMATCH {c}->{k}: declared {a.get('relatedOccupationsRank')!r}, O*NET {rel_c.get(k)!r}")

        # nearness, with pinned overrides only
        ov = str(a.get("levelOverride") or "").strip()
        pinned = PINNED_OVERRIDES.get(c)
        ru = a.get("runnersUp") or []
        if ov and not pinned:
            E(f"OVERRIDE_NOT_PERMITTED {c}: only {sorted(PINNED_OVERRIDES)} may carry a levelOverride")
        if pinned:
            pk, pref, skipped = pinned
            at_skipped = sorted(x for x in cert if x[:len(pref)] == pref and x != c)
            at_detailed = sorted(x for x in cert if x[:6] == c[:6] and x != c)
            if a.get("levelOverride") != PINNED_OVERRIDE_TEXT[c]["levelOverride"] or reason != PINNED_OVERRIDE_TEXT[c]["reason"]:
                E(f"OVERRIDE_TEXT {c}: levelOverride and reason must be the pinned texts")
            if not ov or k != pk or lvl != "minor":
                E(f"OVERRIDE_TERMS {c}: pinned override is {c}->{pk} at minor level with levelOverride text")
            if at_skipped != [skipped]:
                E(f"OVERRIDE_CONDITION_FAILS {c}: skipped level {pref} holds {at_skipped}, condition needs [{skipped}]")
            if at_detailed:
                E(f"OVERRIDE_CONDITION_FAILS {c}: certified at detailed level {at_detailed[:3]}")
            if not ru or ru[0].get("onetCode") != skipped:
                E(f"OVERRIDE_RUNNER_UP {c}: runnersUp[0] must be the skipped {skipped}")
        else:
            for name, n in LEVELS:
                if name == lvl:
                    break
                closer = sorted(x for x in cert if x[:n] == c[:n] and x != c)
                if closer:
                    E(f"CLOSER_SIBLING_SKIPPED {c}->{k} ({lvl}): certified at {name} level: {closer[:3]}")
                    break
        if lvl == "related":
            pool = [x for _, x in rel_cert]
            if pool and pool[0] != k:
                E(f"BETTER_RELATED_SKIPPED {c}->{k}: {pool[0]} ranks higher")
        else:
            n = dict(LEVELS)[lvl]
            same_level = sorted(x for x in cert if x[:n] == c[:n] and x != c)
            same_code = [x for x in same_level if x[:7] == c[:7]]
            pool = same_code or same_level
            if same_code and k not in same_code:
                E(f"SAME_SOC_SPECIALTY_SKIPPED {c}->{k}: certified specialty of the same SOC code {same_code[:3]}")
            ranked = sorted((rel_c[x], x) for x in pool if x in rel_c)
            if ranked and (k not in rel_c or rel_c[k] > ranked[0][0]):
                E(f"RELATED_PREFERENCE_SKIPPED {c}->{k}: {ranked[0][1]} is related_occupations rank {ranked[0][0]}")
        cc = a.get("candidateCount")
        if type(cc) is not int:
            E(f"CANDIDATE_COUNT_TYPE {c}: candidateCount must be an int, got {type(cc).__name__}")
        elif cc != len(pool):
            E(f"CANDIDATE_COUNT {c}: declared {a.get('candidateCount')!r}, actual {len(pool)}")
        basis = a.get("reasonBasis")
        want_basis = "PINNED_OVERRIDE" if pinned else ("ONLY_CANDIDATE" if len(pool) == 1 else "JUDGEMENT")
        if basis != want_basis:
            E(f"REASON_BASIS {c}: declared {basis!r}, candidates say {want_basis}")
        if basis == "ONLY_CANDIDATE":
            tmpl = (f"{titles[k]} is the only certified O*NET specialty of the same SOC code {c[:7]}" if k[:7] == c[:7]
                    else f"{titles[k]} is the only certified code in {c[:dict(LEVELS).get(lvl, 7)]}"
                         f"{'x' * (7 - dict(LEVELS).get(lvl, 7))}")
            if not reason.startswith(tmpl):
                E(f"REASON_TEMPLATE {c}: an ONLY_CANDIDATE reason starts with {tmpl!r}")
        if len(pool) > 1 and not ru:
            E(f"RUNNERS_UP_MISSING {c}: {len(pool)} candidates but no runners-up")
        if basis == "JUDGEMENT" and not reason.startswith("Judgement:"):
            E(f"REASON_JUDGEMENT_UNLABELLED {c}: a JUDGEMENT reason starts with 'Judgement:'")
        if basis != "JUDGEMENT" and re.search(r"most general|general case|^Judgement", reason, re.I):
            E(f"REASON_UNLABELLED_CLAIM {c}: 'most general'/'general case' only in a labelled judgement")

        # relation by definition
        if a.get("semanticRelation") != relation_of(c, k):
            E(f"RELATION {c}->{k}: declared {a.get('semanticRelation')!r}, definition gives {relation_of(c, k)!r}")

        # runners-up
        if len(ru) > 3:
            E(f"TOO_MANY_RUNNERS_UP {c}: {len(ru)}")
        ru_codes = [r.get("onetCode") for r in ru]
        if len(set(ru_codes)) != len(ru_codes) or k in ru_codes or c in ru_codes:
            E(f"RUNNERS_UP_DUPLICATE {c}")
        for r in ru:
            rc = r.get("onetCode")
            if rc not in cert:
                E(f"RUNNER_UP_UNCERTIFIED {c}: {rc}")
                continue
            if r.get("title") != titles.get(rc):
                E(f"RUNNER_UP_TITLE {c}: {rc}")
            if r.get("socLevel") == "related" and rc not in rel_c:
                E(f"RUNNER_UP_NOT_RELATED {c}: {rc} labelled 'related' but not in O*NET related_occupations for {c}")
            if "relatedOccupationsRank" in r and r["relatedOccupationsRank"] != rel_c.get(rc):
                E(f"RUNNER_UP_RELATED_RANK {c}: {rc} declared {r['relatedOccupationsRank']!r}, O*NET {rel_c.get(rc)!r}")
            if r.get("socLevel") != level_of(c, rc):
                E(f"RUNNER_UP_LEVEL {c}: {rc} declared {r.get('socLevel')!r}, prefixes say {level_of(c, rc)!r}")
            rst = "CERTIFIED_LEAN" if rc in lean else "CERTIFIED_DEPTH"
            if r.get("canonicalStatus") != rst:
                E(f"RUNNER_UP_STATUS {c}: {rc} declared {r.get('canonicalStatus')!r}, state says {rst}")

    counts = doc.get("counts")
    want = compute_counts(aliases)
    if not isinstance(counts, dict):
        E("COUNTS_MISSING")
    else:
        for key in sorted(set(counts) | set(want)):
            if counts.get(key) != want.get(key):
                E(f"COUNT_{key} declared {counts.get(key)!r}, entries give {want.get(key)!r}")
    if want["levelOverrides"] != len(PINNED_OVERRIDES):
        E(f"OVERRIDE_COUNT {want['levelOverrides']} entries carry levelOverride, {len(PINNED_OVERRIDES)} are pinned")
    return errs


def check_recorded(doc, root):
    """Recorded-mode checks for one map: no O*NET CSVs and no current certification state needed."""
    errs = []
    E = errs.append
    if not isinstance(doc, dict):
        return ["NOT_AN_OBJECT"]
    if doc.get("schema") != SCHEMA:
        E(f"BAD_SCHEMA {doc.get('schema')!r}")
    if doc.get("ownerDecision") != "LC-D66a":
        E("BAD_DECISION ownerDecision must be LC-D66a")
    dp = os.path.join(root, DECISION_FILE)
    if doc.get("decisionFile") != DECISION_FILE or not os.path.exists(dp) \
            or "LC-D66a" not in (json.load(open(dp, encoding="utf-8")).get("decision") or {}):
        E(f"DECISION_FILE must be {DECISION_FILE} and carry LC-D66a")
    if doc.get("status") != "REVIEWED":
        E(f"STATUS {doc.get('status')!r}: a recorded map is REVIEWED")
    if not isinstance(doc.get("authorSession"), str) or not doc["authorSession"].strip():
        E("AUTHOR_SESSION missing")
    if doc.get("relationDefinition") != RELATION_DEFINITION:
        E("RELATION_DEFINITION must be the pinned definitions, word for word")
    plo = doc.get("permittedLevelOverrides") if isinstance(doc.get("permittedLevelOverrides"), dict) else {}
    if set(plo) != set(PINNED_OVERRIDES):
        E(f"PERMITTED_OVERRIDES must pin exactly {sorted(PINNED_OVERRIDES)}")
    for c, (k, pref, skipped) in PINNED_OVERRIDES.items():
        q = plo.get(c) or {}
        if (q.get("canonical"), q.get("skippedPrefix"), q.get("skippedCertified")) != (k, pref, [skipped]) \
                or q.get("condition") != PINNED_OVERRIDE_TEXT[c]["condition"]:
            E(f"PERMITTED_OVERRIDE_TERMS {c}")
    nt = json.load(open(os.path.join(root, "scope", "ONET-NOTASK-CODES-31.json"), encoding="utf-8"))
    titles = {x["onetCode"]: x["title"] for x in nt.get("codes") or []}
    aliases = doc.get("aliases")
    if not isinstance(aliases, list) or not all(isinstance(a, dict) for a in aliases):
        return errs + ["NO_ALIAS_LIST"]
    seen = Counter(a.get("onetCode") for a in aliases)
    for c, n in seen.items():
        if n > 1:
            E(f"DUPLICATE {c} appears {n} times")
    for a in aliases:
        c, k, st = a.get("onetCode"), a.get("canonicalOnetCode"), a.get("canonicalStatus")
        reason = str(a.get("reason") or "")
        if c not in titles:
            E(f"NOT_NOTASK {c!r}: not in scope/ONET-NOTASK-CODES-31.json")
            continue
        if a.get("title") != titles[c]:
            E(f"TITLE_MISMATCH {c}")
        if a.get("taskCount") != 0:
            E(f"TASKCOUNT {c}: taskCount must be 0")
        if not one_sentence(reason):
            E(f"REASON_NOT_ONE_SENTENCE {c}")
        if re.search(r"\blargest\b", reason, re.I):
            E(f"REASON_UNSUPPORTED {c}")
        if st not in STATUSES:
            E(f"BAD_STATUS {c}: {st!r}")
            continue
        if st == "PENDING_CANONICAL":
            for f in ("canonicalOnetCode", "canonicalTitle", "canonicalLedger", "socLevel", "semanticRelation",
                      "reasonBasis", "candidateCount", "levelOverride"):
                if a.get(f) is not None:
                    E(f"PENDING_FIELD_SET {c}: {f}")
            if a.get("runnersUp"):
                E(f"PENDING_RUNNERS_UP {c}")
            if bool(a.get("pendingNote")) != ("All Other" not in titles[c]) or (a.get("pendingNote") and a["pendingNote"] != PENDING_NOTE):
                E(f"PENDING_NOTE {c}")
            if not c.startswith(PENDING_PREFIX) or reason != PENDING_REASON:
                E(f"PENDING_REASON {c}")
            continue
        if a.get("pendingNote"):
            E(f"PENDING_NOTE_ON_MAPPED {c}")
        if not isinstance(k, str) or not re.match(r"^\d{2}-\d{4}\.\d{2}$", k) or k == c or k in seen:
            E(f"BAD_CANONICAL {c}: {k!r}")
            continue
        if not str(a.get("canonicalLedger") or "").strip():
            E(f"CANONICAL_LEDGER_MISSING {c}")
        kt = str(a.get("canonicalTitle") or "")
        if not kt or kt not in reason:
            E(f"REASON_DOES_NOT_NAME_CANONICAL {c}")
        lvl = level_of(c, k)
        if a.get("socLevel") != lvl:
            E(f"SOCLEVEL_MISMATCH {c}->{k}: declared {a.get('socLevel')!r}, prefixes say {lvl!r}")
        if a.get("semanticRelation") != relation_of(c, k):
            E(f"RELATION {c}->{k}")
        pinned = PINNED_OVERRIDES.get(c)
        if a.get("levelOverride") and not pinned:
            E(f"OVERRIDE_NOT_PERMITTED {c}")
        basis = a.get("reasonBasis")
        if pinned:
            ru0 = (a.get("runnersUp") or [{}])[0]
            if (k, lvl, basis) != (pinned[0], "minor", "PINNED_OVERRIDE") or ru0.get("onetCode") != pinned[2] \
                    or a.get("levelOverride") != PINNED_OVERRIDE_TEXT[c]["levelOverride"] or reason != PINNED_OVERRIDE_TEXT[c]["reason"]:
                E(f"OVERRIDE_TERMS {c}")
        cc = a.get("candidateCount")
        if type(cc) is not int or cc < 1:
            E(f"CANDIDATE_COUNT {c}")
        elif not pinned and basis != ("ONLY_CANDIDATE" if cc == 1 else "JUDGEMENT"):
            E(f"REASON_BASIS {c}: declared {basis!r} for candidateCount {cc}")
        if basis == "ONLY_CANDIDATE":
            tmpl = (f"{kt} is the only certified O*NET specialty of the same SOC code {c[:7]}" if k[:7] == c[:7]
                    else f"{kt} is the only certified code in {c[:dict(LEVELS).get(lvl, 7)]}{'x' * (7 - dict(LEVELS).get(lvl, 7))}")
            if not reason.startswith(tmpl):
                E(f"REASON_TEMPLATE {c}")
        if (basis == "JUDGEMENT") != reason.startswith("Judgement:"):
            E(f"REASON_JUDGEMENT_LABEL {c}")
        if basis != "JUDGEMENT" and re.search(r"most general|general case", reason, re.I):
            E(f"REASON_UNLABELLED_CLAIM {c}")
        ru = a.get("runnersUp") or []
        ru_codes = [r.get("onetCode") if isinstance(r, dict) else None for r in ru]
        if len(ru) > 3 or len(set(ru_codes)) != len(ru_codes) or k in ru_codes or c in ru_codes or None in ru_codes:
            E(f"RUNNERS_UP {c}")
        if isinstance(cc, int) and cc > 1 and not ru:
            E(f"RUNNERS_UP_MISSING {c}")
    counts = doc.get("counts")
    want = compute_counts(aliases)
    if not isinstance(counts, dict) or any(counts.get(x) != want.get(x) for x in set(counts) | set(want)):
        E("COUNTS do not match the entries")
    if want["levelOverrides"] != len(PINNED_OVERRIDES):
        E("OVERRIDE_COUNT")
    return errs


def recorded_maps(root):
    """Every mapFile named by an aliasCovered block of a manifest ledger, in manifest order, once each."""
    out = []
    for e in json.load(open(os.path.join(root, "ledgers", "MANIFEST.json"), encoding="utf-8"))["order"]:
        d = json.load(open(os.path.join(root, "ledgers", e["file"]), encoding="utf-8"))
        b = d.get("aliasCovered") if isinstance(d, dict) else None
        if isinstance(b, dict) and isinstance(b.get("mapFile"), str) and b["mapFile"] not in out:
            out.append(b["mapFile"])
    return out


def main_recorded(argv):
    root = os.path.abspath(argv[0] if argv else os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    bad = []
    maps = recorded_maps(root)
    for mf in maps:
        p = os.path.realpath(os.path.join(root, mf))
        if not p.startswith(os.path.realpath(os.path.join(root, "scope")) + os.sep) or not os.path.isfile(p):
            bad.append(f"{mf}: MAP_FILE not a file under scope/")
            continue
        try:
            doc = json.load(open(p, encoding="utf-8"))
        except ValueError:
            bad.append(f"{mf}: NOT_JSON")
            continue
        bad += [f"{mf}: {e}" for e in check_recorded(doc, root)]
    if bad:
        print("ALIAS_RECORDED_BAD\n  " + "\n  ".join(bad))
        return 1
    print(f"ALIAS_RECORDED_OK maps={len(maps)}" + (" " + " ".join(maps) if maps else ""))
    return 0


def main(argv):
    if "--recorded" in argv:
        return main_recorded([x for x in argv if x != "--recorded"])
    onet = DEFAULT_ONET
    if "--onet" in argv:
        i = argv.index("--onet")
        onet = argv[i + 1]
        argv = argv[:i] + argv[i + 2:]
    if len(argv) != 2:
        print("usage: allother_alias_check.py <alias_map.json> <atlas_root> [--onet DIR]", file=sys.stderr)
        return 2
    path, root = argv
    doc = json.load(open(path, encoding="utf-8"))
    errs = check(doc, os.path.abspath(root), onet)
    if errs:
        print(f"ALIAS_BAD {path}")
        for e in errs:
            print("  " + e)
        return 1
    c = doc["counts"]
    print(f"ALIAS_OK {path} total={c['total']} bySocLevel={json.dumps(c['bySocLevel'], sort_keys=True)} "
          f"byStatus={json.dumps(c['byStatus'], sort_keys=True)} byRelation={json.dumps(c['byRelation'], sort_keys=True)}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
