"""atlas_state.py - deterministic replay of every admission / reversal ledger -> state/ATLAS-STATE.json

Every worker runs this instead of counting by hand, so all three derive identical numbers.
Plain code only: no model judgement anywhere in counting.

usage:  python3 tools/atlas_state.py            # replay, write state/ATLAS-STATE.json, exit 1 on any failed check
        python3 tools/atlas_state.py --check    # replay and compare with the committed state file (CI mode)

Inputs (all committed on this branch):
  ledgers/MANIFEST.json   ordered list of ledger files with sha256 + Drive id (append-only)
  ledgers/*.json          byte-exact copies of the Drive ledgers of record
  scope/CL-SCOPE-*.json   paired-name register (scope v2)

Ledger kinds, told apart by their "schema" field:
  admission / reversal ledgers   admitted[], reversed[]/reversals[], depthCertified[]
  depth freeze ledgers (LC-D28)  peopleworks.atlas.depth-freeze-ledger.v1, schemas/depth-freeze.schema.json.
      A freeze moves IDs out of depthCertifiedIds into depthFrozen; breadth (v1/v2) never moves. It is refused
      whole (nothing frozen) on any failed check. It lifts only when a later depthCertified entry for the same
      ID certifies a newer revision of the frozen batch (higher rN, different payload sha256) with a depth
      reviewer and recorder other than the freezing worker. PROTOCOL section 19.
  alias recording (LC-D66a)      aliasCovered {mapFile, mapSha256, review, codes[]}: a code from scope/ONET-NOTASK-CODES-31.json
      counts in aliasCoveredIds / v1_aliasCovered (never in lean or depth) while its canonical stays lean- or depth-certified.
  global-label aliases (LC-D69g) globalAliasCovered {mapFile, mapSha256, review, labels[]}: a global label (PW-DISC id) of the
      pinned queue scope/CL-GLOBAL-TITLES-D69-r5.json with method ALIAS counts once in globalAliasCoveredIds /
      v1_globalAliasCovered (never in breadth, lean, depth or v1_aliasCovered) while its anchor O*NET code stays breadth-,
      lean- or depth-certified.
  paired names (LC-D68b)         a register name counts in v2 when breadth-admitted (old rule), else when its code is in
      leanCertifiedIds, else in aliasCoveredIds; pairedNamesCoveredBy shows which rule counted it. Each name counts once.
"""
import copy, glob, hashlib, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = lambda *a: os.path.join(ROOT, *a)
sha = lambda b: hashlib.sha256(b).hexdigest()


FREEZE_SCHEMA = "peopleworks.atlas.depth-freeze-ledger.v1"
HEX64 = re.compile(r"^[0-9a-f]{64}$")


def batch_rev(b):
    """'CL-ONET-20261209-D108-r6' -> ('CL-ONET-20261209-D108', 6); anything else -> (b, None)."""
    m = re.match(r"^(.+)-r(\d+)$", b or "")
    return (m.group(1), int(m.group(2))) if m else (b, None)


def freeze_shape_errors(d):
    """Required fields of schemas/depth-freeze.schema.json, checked in plain code (no jsonschema dependency)."""
    bad = []
    for k in ("freezeId", "workerName", "parentReceiptSha256", "exactIdList", "frozenBatch", "frozenRevision",
              "frozenPayloadSha256", "evidence"):
        if d.get(k) in (None, "", []):
            bad.append(f"missing {k}")
    if d.get("workerName") not in (None, "Claude", "ChatGPT", "Antigravity"):
        bad.append(f"unknown worker {d.get('workerName')}")
    for k in ("parentReceiptSha256", "frozenPayloadSha256"):
        if d.get(k) and not HEX64.match(str(d[k])):
            bad.append(f"{k} is not a sha256")
    ids = d.get("exactIdList") or []
    if len(ids) != len(set(ids)):
        bad.append("duplicate IDs in exactIdList")
    if d.get("exactIdCount") is not None and d["exactIdCount"] != len(ids):
        bad.append(f"exactIdCount {d['exactIdCount']} != {len(ids)}")
    if d.get("frozenBatch") and batch_rev(d["frozenBatch"])[1] != d.get("frozenRevision"):
        bad.append("frozenRevision does not match the rN of frozenBatch")
    ev = d.get("evidence") or []
    if not isinstance(ev, list) or any(not isinstance(e, dict) or not e.get("file") or not HEX64.match(str(e.get("sha256", "")))
                                      for e in ev):
        bad.append("evidence entries need file and sha256")
    return bad


def load_manifest():
    return json.load(open(P("ledgers", "MANIFEST.json")))


LC_D36_FROM = "2026-12-10T12:00:00Z"
# LC-D37 (owner 2026-12-10 ~08:20 AST): D114-r4 held by both LC-D36 reviewers; repair r5 and re-review, r4 never counts
LC_D36_REVISION_FLOOR = {"D114": 9, "D115": 8, "D116": 7}  # LC-D39: D114 r5 held in round 2; r6 on engine v2.16, review round 3; LC-D38c: D115 r4 held in round 1, automatic r5; LC-D43: D115 r5 held in round 2, r6 round 3; LC-D44: D114 r6 held in round 3, r7 round 4; LC-D38c: D116 r4 held in round 1, automatic r5; LC-D45: D115 r6 held in round 3, r7 round 4; LC-D46: D116 r5 held in round 2, r6 round 3; LC-D47: D114 r7 held on minors only, patch r8 + delta recheck; LC-D48: D115 r7 held in round 4, r8 round 5; LC-D49: D116 r6 held in round 3, r7 round 4; LC-D50b: D114 r9 by chained deltas


_SEV = re.compile(r"\((minor|moderate|major|serious|critical|high|medium|low)\b", re.I)

# LC-D51a (owner 2026-12-11 live): attack audits run before the LC-D36 program never recorded the attacker's model.
# Only these audits, pinned by sha256 and present under reviews/attacks, may carry this marker as auditorModel.
UNRECORDED_MODEL = "UNRECORDED (pre-LC-D36 audit)"
PRE_LC_D36_AUDITS = {
    "5ae7a72df36b92f5ff51738bc6361cd70bd6cbeef07cf8f0d947e2bad865279d": "AUDIT-A3-D114-r3.json",
    "54e1b25580644eae577a55ddcd2438b75b6cd0ecbfaa2177bb5e4233833b549b": "AUDIT-A3-D115-r3.json",
    "91f05a04d5ce72333ab70698cdf6e79f3930fb16a5fec8c1995efc3fa009c452": "AUDIT-A3-D116-r3.json",
}


def lc_d51_audit_errors(fname, i, atk):
    if atk.get("auditorModel") != UNRECORDED_MODEL:
        return []
    want = PRE_LC_D36_AUDITS.get(atk.get("sha256"))
    p = os.path.join(ROOT, "reviews", "attacks", want or "-")
    if not want or os.path.basename(str(atk.get("file") or "")) != want or not os.path.exists(p) or sha(open(p, "rb").read()) != atk["sha256"]:
        return [f"LC_D51_UNRECORDED_MODEL {fname}: {i} the unrecorded-model marker is allowed only for the pinned pre-LC-D36 audits on the branch"]
    return []


def lc_d47_delta_errors(fname, i, r, batch=None):
    """LC-D47/LC-D50 (owner 2026-12-10/11 live): the same reviewer stays with a batch and re-checks only the change.
    A key with delta {priorReview, sha256} is valid if the prior review is on the branch under reviews/LC-D36 with that
    sha256, was written by this same session for the same batch (Dnnn) at an earlier revision, is not critical, and its
    own chain of delta links ends at a full review by this same session. (LC-D47's minor-only limit is widened by
    LC-D50a to any non-critical hold.)"""
    errs, seen, cur, rev_now = [], set(), r.get("delta") or {}, None
    m = re.search(r"-(D\d+)-r(\d+)", str(batch or ""))
    want_b, rev_now = (m.group(1), int(m.group(2))) if m else (None, None)
    first = True
    while True:
        fn, want = str(cur.get("priorReview") or ""), cur.get("sha256")
        p = os.path.join(ROOT, "reviews", "LC-D36", os.path.basename(fn))
        if not fn or not want or not os.path.exists(p) or fn in seen:
            return errs + [f"LC_D47_DELTA_PRIOR_MISSING {fname}: {i} delta key needs priorReview on the branch (reviews/LC-D36) and its sha256"]
        seen.add(fn)
        raw = open(p, "rb").read()
        if sha(raw) != want:
            return errs + [f"LC_D47_DELTA_PRIOR_HASH {fname}: {i} {fn} sha256 differs"]
        pr = json.loads(raw)
        if pr.get("reviewerSession") != r.get("session"):
            errs.append(f"LC_D47_DELTA_OTHER_REVIEWER {fname}: {i} only the reviewer who reviewed before may delta-check ({pr.get('reviewerSession')})")
        if first and pr.get("critical") and not r.get("ownerDecision"):
            errs.append(f"LC_D47_DELTA_AFTER_CRITICAL {fname}: {i} a critical hold goes to the owner")
        pb = re.search(r"(D\d+)-r(\d+)", str(pr.get("batch") or fn))
        if want_b and pb and (pb.group(1) != want_b or int(pb.group(2)) >= rev_now):
            errs.append(f"LC_D50_DELTA_OTHER_BATCH {fname}: {i} {fn} is not an earlier revision of {want_b}")
        first = False
        if not pr.get("delta"):
            return errs
        cur = pr["delta"]

# LC-D52d closed depth admission after D117; LC-D68a (owner 2026-12-22 live) reopens it for the Claude lane only, for
# the 14 pilot codes in a committed scope file pinned here by sha256. Any change to that file grants nothing until this
# pin changes under a new owner ruling.
LC_D52_CLOSED_AFTER = "2026-12-12T01:41:20Z"  # CL-ADMIT-20261212-A014-r1 (D117), the last depth ledger under LC-D52d
LC_D68_FROM = "2026-12-22T21:10:00Z"
LC_D68_DECISION = ("decisions", "CL-OWNER-DECISION-20261222-D68-r1.json")
LC_D68_SCOPE = ("scope", "CL-DEPTH-REOPEN-D68-r1.json")
LC_D68_SCOPE_SHA256 = "ffbdfd8af3e1669ad3a83707fb816ce62bb72708f80469bec93e665494c18e8a"


# LC-D69b (owner 2026-12-23 live): depth stays open for the Claude lane for 14 more codes (D307-D313), pinned the same way.
LC_D69_FROM = "2026-12-23T05:15:00Z"
LC_D69_DECISION = ("decisions", "CL-OWNER-DECISION-20261223-D69-r1.json")
LC_D69_SCOPE = ("scope", "CL-DEPTH-REOPEN-D69-r1.json")
LC_D69_SCOPE_SHA256 = "f0f7f68cfea9b1f5c62115638a0f4fab0f7d0a7281fe7d711c329e6d6feda9ad"


_SCOPE_MEMO = {}  # LC-D76: pinned files read once per replay (filled only while replay() runs; cleared before and after)


def _pinned_scope(path, want):
    fp = P(*path)
    mk = None
    if _SCOPE_MEMO.get("on"):
        # LC-D76 r3: one replay reads each pinned file ONCE (a snapshot), keyed by path and pin only. It used to be keyed by
        # a stat signature (size, mtime_ns, inode), which cannot see a same-size rewrite with the mtime put back; the
        # replay cache re-hashes every input after the replay and keeps nothing if any of them changed meanwhile.
        mk = (fp, want)
        if mk in _SCOPE_MEMO:
            return _SCOPE_MEMO[mk]
    try:
        with open(fp, "rb") as f:
            raw = f.read()
    except OSError:
        return None
    out = json.loads(raw) if sha(raw) == want else None
    if mk is not None:
        _SCOPE_MEMO[mk] = out
    return out


def lc_d68_scope():
    """The pinned LC-D68a scope (batches of codes), or None if the file is missing or altered."""
    return _pinned_scope(LC_D68_SCOPE, LC_D68_SCOPE_SHA256)


def lc_d69_scope():
    """The pinned LC-D69b scope (batches of codes), or None if the file is missing or altered."""
    return _pinned_scope(LC_D69_SCOPE, LC_D69_SCOPE_SHA256)


def reopens():
    """Every depth reopening after LC-D52d, oldest first: tag (error prefix), the depth and breadth decision letters,
    decision time and file, scope path, and the pinned scope (None if missing or altered)."""
    return (
        {"tag": "LC_D68", "depth": "LC-D68a", "btag": "LC_D68F", "breadth": "LC-D68f", "from": LC_D68_FROM,
         "decision": LC_D68_DECISION, "path": LC_D68_SCOPE, "scope": lc_d68_scope()},
        {"tag": "LC_D69", "depth": "LC-D69b", "btag": "LC_D69F", "breadth": "LC-D69f", "from": LC_D69_FROM,
         "decision": LC_D69_DECISION, "path": LC_D69_SCOPE, "scope": lc_d69_scope(), "exclusiveBreadth": True},
    )


# LC-D69c (owner 2026-12-23 live): the 19 military 55-xxxx codes and 41-2012.00 are out of scope for business products.
# They stay in the recorded v1 denominator (2,211, ledgers/MANIFEST.json, never rewritten) and are reported as EXCLUDED
# with their reason in v1_scopeExclusions; v1_inScope is the named figure without them. scope/V1-SCOPE-EXCLUSIONS.json
# (LC-D55b, amended by LC-D69c) is pinned here; a ledger dated from LC-D69 that admits, certifies or aliases an excluded
# code is refused (EXCLUDED_V1).
LC_D69C_EXCLUSIONS = ("scope", "V1-SCOPE-EXCLUSIONS.json")
LC_D69C_EXCLUSIONS_SHA256 = "7687eb80bcacecaa06368a068591db108f42154daa4d756e58933b4a8aceabe6"


def v1_exclusions():
    """code -> {title, followUp, ruling} from the pinned exclusions file, or None if it is missing or altered."""
    sc = _pinned_scope(LC_D69C_EXCLUSIONS, LC_D69C_EXCLUSIONS_SHA256)
    if not isinstance(sc, dict) or not isinstance(sc.get("excludedOccupations"), dict):
        return None
    return sc["excludedOccupations"]


# LC-D69 review r1/r2 (MAJOR 1): D69 rules are judged by MANIFEST position as well as by date. The whole pre-D69
# MANIFEST prefix (660 entries, up to and including CL-ADMIT-20261223-A634-r1) is pinned, in order, in
# scope/LC-D69-MANIFEST-PREFIX.json, whose sha256 is pinned here. At replay the first entries of the MANIFEST must be
# exactly that prefix (file and sha256, same order, none missing, nothing inserted), else D69_PREFIX_MISMATCH. Every
# entry after it is a D69 ledger whatever it says about its date, and it must carry a timestampUtc at or after
# LC_D69_FROM (LC_D69_NO_TIMESTAMP, LC_D69_BACKDATED). The prefix never changes: a later correction of an old ledger
# (a reversal, a superseding revision) is a new ledger appended after it.
LC_D69_PREFIX = ("scope", "LC-D69-MANIFEST-PREFIX.json")
LC_D69_PREFIX_SHA256 = "41a4a61e207069cc08f5ad7fe99b24b48a8f1e34096374181d3d91d308f87bd0"
LC_D69_PREFIX_SCHEMA = "peopleworks.atlas.manifest-prefix-pin.v1"


def prefix_pairs_sha(pairs):
    """sha256 over the ordered (file, sha256) pairs, one 'file sha256' line each."""
    return sha("".join(f"{f} {h}\n" for f, h in pairs).encode())


def prefix_doc(pairs):
    """The prefix pin file for these ordered (file, sha256) pairs (also used by test sandboxes that rewind history)."""
    return {"schema": LC_D69_PREFIX_SCHEMA, "ownerDecision": "LC-D69", "decisionFile": "/".join(LC_D69_DECISION),
            "rule": "The first entryCount entries of ledgers/MANIFEST.json must be exactly these, in this order; every later "
                    "entry is judged under LC-D69 and must be dated from it (tools/atlas_state.py d69_prefix). Never edited: "
                    "corrections to old ledgers are new ledgers appended after the prefix.",
            "entryCount": len(pairs), "lastEntry": pairs[-1][0] if pairs else None, "prefixSha256": prefix_pairs_sha(pairs),
            "entries": [[f, h] for f, h in pairs]}


def d69_prefix(order, errors):
    """Index of the first MANIFEST entry judged under LC-D69 (the pin's length when the prefix matches; the first
    differing entry when it does not; 0 if the pin file is altered). Reports D69_PREFIX_FILE_ALTERED or
    D69_PREFIX_MISMATCH."""
    raw, doc = load_json(P(*LC_D69_PREFIX))
    if raw is None or sha(raw) != LC_D69_PREFIX_SHA256 or not isinstance(doc, dict) or not isinstance(doc.get("entries"), list):
        errors.append(f"D69_PREFIX_FILE_ALTERED: {'/'.join(LC_D69_PREFIX)} is missing or differs from its pinned sha256")
        return 0
    pin = [tuple(x) for x in doc["entries"]]
    if doc.get("entryCount") != len(pin) or doc.get("prefixSha256") != prefix_pairs_sha(pin):
        errors.append(f"D69_PREFIX_FILE_ALTERED: {'/'.join(LC_D69_PREFIX)} entryCount or prefixSha256 disagrees with its entries")
    got = [(e.get("file"), e.get("sha256")) for e in order[:len(pin)]]
    if got != pin:
        k = next((n for n, (a, b) in enumerate(zip(got, pin)) if a != b), min(len(got), len(pin)))
        errors.append(f"D69_PREFIX_MISMATCH: ledgers/MANIFEST.json entry {k} differs from the pinned pre-D69 prefix "
                      f"({len(pin)} entries, {'/'.join(LC_D69_PREFIX)}): inserted, removed, reordered or re-hashed")
        return k  # every entry from the first difference on is judged under LC-D69
    return len(pin)


# LC-D72 (owner 2026-12-27 live): an open, multi-worker dossier programme. From LC-D72 every ledger must come from
# registered workers (config/workers/*.json, tools/worker.py): the MANIFEST prefix before LC-D72 (668 entries, up to and
# including CL-ADMIT-20261225-A643-r1) is pinned like the LC-D69 prefix, so no earlier Claude, ChatGPT or Antigravity
# ledger is judged by it. Each ledger listed after it must be dated from LC_D72_FROM (LC_D72_NO_TIMESTAMP,
# LC_D72_BACKDATED); a ChatGPT or Antigravity ledger needs its seeded registry entry (LC_D72_UNREGISTERED_WORKER); a
# Claude-lane ledger needs every session it names (author, attacker, reviewers, recorder, map sessions) to belong to a
# registered, active Claude worker at the ledger's time (LC_D72_UNREGISTERED_SESSION, LC_D72_NOT_CLAUDE,
# LC_D72_NOT_ACTIVE, LC_D72_NO_RECORDER); and its ledger number (prefix + A<n>) is unused by any earlier ledger
# (LC_D72_SEQ_DUPLICATE: two recorders raced; tools/ledger_seq.py allocates and repairs).
LC_D72_FROM = "2026-12-27T22:34:00Z"
LC_D72_DECISION = ("decisions", "CL-OWNER-DECISION-20261227-D72-r1.json")
LC_D72_PREFIX = ("scope", "LC-D72-MANIFEST-PREFIX.json")
LC_D72_PREFIX_SHA256 = "d0beb8124e8c3f11e323c18c635f8919942fb78ad4e290eaee189991797457a7"
LEDGER_SEQ_RX = re.compile(r"^([A-Z]{2})-[A-Z]+-[0-9]{8}-A([0-9]+)-r[0-9]+\.json$")


def prefix_doc_d72(pairs):
    """The LC-D72 prefix pin file for these ordered (file, sha256) pairs (test sandboxes re-pin with it)."""
    d = prefix_doc(pairs)
    d.update({"ownerDecision": "LC-D72", "decisionFile": "/".join(LC_D72_DECISION),
              "rule": "The first entryCount entries of ledgers/MANIFEST.json must be exactly these, in this order; every later "
                      "entry is judged under LC-D72 (registered workers, ledger numbers unused) and must be dated from it "
                      "(tools/atlas_state.py d72_prefix). Never edited."})
    return d


def d72_prefix(order, errors):
    """Index of the first MANIFEST entry judged under LC-D72 (see d69_prefix)."""
    raw, doc = load_json(P(*LC_D72_PREFIX))
    if raw is None or sha(raw) != LC_D72_PREFIX_SHA256 or not isinstance(doc, dict) or not isinstance(doc.get("entries"), list):
        errors.append(f"D72_PREFIX_FILE_ALTERED: {'/'.join(LC_D72_PREFIX)} is missing or differs from its pinned sha256")
        return 0
    pin = [tuple(x) for x in doc["entries"]]
    if doc.get("entryCount") != len(pin) or doc.get("prefixSha256") != prefix_pairs_sha(pin):
        errors.append(f"D72_PREFIX_FILE_ALTERED: {'/'.join(LC_D72_PREFIX)} entryCount or prefixSha256 disagrees with its entries")
    got = [(e.get("file"), e.get("sha256")) for e in order[:len(pin)]]
    if got != pin:
        k = next((n for n, (a, b) in enumerate(zip(got, pin)) if a != b), min(len(got), len(pin)))
        errors.append(f"D72_PREFIX_MISMATCH: ledgers/MANIFEST.json entry {k} differs from the pinned pre-D72 prefix "
                      f"({len(pin)} entries, {'/'.join(LC_D72_PREFIX)}): inserted, removed, reordered or re-hashed")
        return k
    return len(pin)


# LC-D74 (owner 2026-12-28 01:50 America/Port_of_Spain, live): independence by WORKER IDENTITY. LC-D72 judged
# independence per full session id, so one account (Claude-Gauss) authored, reviewed and repaired under different
# "<root>/<role>-<unit>" sub-session labels. From LC-D74 every pair of roles that must be independent comes from
# DIFFERENT session roots (the part before the first '/') AND, when both roots are registered, from DIFFERENT worker
# entries (tools/worker.py independent): author (and repairer) vs attacker, reviewers and recorder; reviewer key 1 vs key
# 2; attacker vs reviewers and recorder; map/record author vs map reviewer vs recorder. The MANIFEST prefix before LC-D74
# is pinned like the LC-D69/LC-D72 prefixes (scope/LC-D74-MANIFEST-PREFIX.json), so no earlier ledger is judged by it;
# every ledger listed after it is (LC_D74_SAME_WORKER, LC_D74_BACKDATED).
LC_D74_FROM = "2026-12-28T05:50:00Z"
LC_D74_DECISION = ("decisions", "CL-OWNER-DECISION-20261228-D74-r1.json")
LC_D74_PREFIX = ("scope", "LC-D74-MANIFEST-PREFIX.json")
LC_D74_PREFIX_SHA256 = "4fb747f0a4ee9e336f66f7dd31005808a10710e8189d7de3d2884b214c4b6134"


def prefix_doc_d74(pairs):
    """The LC-D74 prefix pin file for these ordered (file, sha256) pairs (test sandboxes re-pin with it)."""
    d = prefix_doc(pairs)
    d.update({"ownerDecision": "LC-D74", "decisionFile": "/".join(LC_D74_DECISION),
              "rule": "The first entryCount entries of ledgers/MANIFEST.json must be exactly these, in this order; every later "
                      "entry is judged under LC-D74 (independent roles come from different session roots and different "
                      "registered workers) and must be dated from it (tools/atlas_state.py d74_prefix). Never edited."})
    return d


def d74_prefix(order, errors):
    """Index of the first MANIFEST entry judged under LC-D74 (see d69_prefix)."""
    raw, doc = load_json(P(*LC_D74_PREFIX))
    if raw is None or sha(raw) != LC_D74_PREFIX_SHA256 or not isinstance(doc, dict) or not isinstance(doc.get("entries"), list):
        errors.append(f"D74_PREFIX_FILE_ALTERED: {'/'.join(LC_D74_PREFIX)} is missing or differs from its pinned sha256")
        return 0
    pin = [tuple(x) for x in doc["entries"]]
    if doc.get("entryCount") != len(pin) or doc.get("prefixSha256") != prefix_pairs_sha(pin):
        errors.append(f"D74_PREFIX_FILE_ALTERED: {'/'.join(LC_D74_PREFIX)} entryCount or prefixSha256 disagrees with its entries")
    got = [(e.get("file"), e.get("sha256")) for e in order[:len(pin)]]
    if got != pin:
        k = next((n for n, (a, b) in enumerate(zip(got, pin)) if a != b), min(len(got), len(pin)))
        errors.append(f"D74_PREFIX_MISMATCH: ledgers/MANIFEST.json entry {k} differs from the pinned pre-D74 prefix "
                      f"({len(pin)} entries, {'/'.join(LC_D74_PREFIX)}): inserted, removed, reordered or re-hashed")
        return k
    return len(pin)


HANDOFF_BATCH_RX = re.compile(r"^[A-Z]{1,3}\d{3}$")


def batch_author_sessions(batch):
    """LC-D74 r2: every author and repair session of a batch, from its hand-offs on the branch
    (wip/<batch>/r<n>/HANDOFF.json, role AUTHOR or REPAIR). A ledger names only the round-1 author; a repairer is known
    from its hand-off, so a reviewer or recorder who repaired the batch (the G013 pattern) is caught by the gate."""
    if not isinstance(batch, str) or not HANDOFF_BATCH_RX.match(batch):
        return []
    out = []
    for p in sorted(glob.glob(P("wip", batch, "r*", "HANDOFF.json"))):
        _r, h = load_json(p)
        if isinstance(h, dict) and h.get("role") in (None, "AUTHOR", "REPAIR") and isinstance(h.get("session"), str) \
                and h["session"].strip() and h["session"] not in out:
            out.append(h["session"])
    return out


def role_sessions(d):
    """[(scope, role, session)] of every role a ledger names, per entry (scope = entry id or the map block): author,
    repair (named in the entry, or any AUTHOR/REPAIR hand-off of its batch on the branch, LC-D74 r2), attacker, reviewer
    key k / reviewer, recorder; map author (and a repaired map's revision-1 author), map reviewer. Used by the LC-D74 gate."""
    out, rec = [], d.get("recorderSession")
    for k in ("admitted", "depthCertified", "leanCertified"):
        for x in d.get(k) or []:
            if not isinstance(x, dict):
                continue
            sc = f"{k}:{x.get('id')}"
            for kk in ("authorSession", "repairSession"):
                if isinstance(x.get(kk), str):
                    out.append((sc, "author", x[kk]))
            for s in x.get("repairSessions") or []:
                if isinstance(s, str):
                    out.append((sc, "author", s))
            for s in batch_author_sessions(x.get("authorBatch") or d.get("batch")):
                out.append((sc, "author", s))
            atk = x.get("attackAudit") if isinstance(x.get("attackAudit"), dict) else {}
            if isinstance(atk.get("auditorSession"), str):
                out.append((sc, "attacker", atk["auditorSession"]))
            for j, r in enumerate(((x.get("keys") or {}).get("depthReviews") or []) if isinstance(x.get("keys"), dict) else [], 1):
                if isinstance(r, dict) and isinstance(r.get("session"), str):
                    out.append((sc, f"reviewer key {j}", r["session"]))
            rv = x.get("review") if isinstance(x.get("review"), dict) else {}
            if isinstance(rv.get("session"), str):
                out.append((sc, "reviewer", rv["session"]))
            if isinstance(rec, str) and any(o[0] == sc for o in out):
                out.append((sc, "recorder", rec))
    blocks = [("aliasCovered", d["aliasCovered"])] if isinstance(d.get("aliasCovered"), dict) else []
    for sc, b in blocks + galias_blocks(d):  # LC-D76a: each ingest batch of a batch ledger is its own scope
        au = b.get("mapAuthorSession")
        if not isinstance(au, str) and isinstance(b.get("mapFile"), str):
            _r, m = load_json(os.path.realpath(P(b["mapFile"])))
            au = (m or {}).get("authorSession") if isinstance(m, dict) else None
        if isinstance(au, str):
            out.append((sc, "map author", au))
        if isinstance(b.get("mapFile"), str):  # LC-D74 r2: a repaired record keeps its revision-1 author
            _r, m = load_json(os.path.realpath(P(b["mapFile"])))
            rp = (m or {}).get("repair") if isinstance(m, dict) else None
            if isinstance(rp, dict) and isinstance(rp.get("revision1AuthorSession"), str):
                out.append((sc, "map author", rp["revision1AuthorSession"]))
        rv = b.get("review") if isinstance(b.get("review"), dict) else {}
        if isinstance(rv.get("session"), str):
            out.append((sc, "map reviewer", rv["session"]))
        if isinstance(rec, str):
            out.append((sc, "recorder", rec))
    return out


def lc_d74_errors(fname, d, reg):
    """LC-D74 gate for a ledger listed after the pinned pre-D74 prefix: dated from LC-D74, and every two different roles
    of one entry (or map block) come from independent workers (tools/worker.py independent)."""
    ts = d.get("timestampUtc")
    errs = []
    if isinstance(ts, str) and ts.strip() and ts < LC_D74_FROM:
        errs.append(f"LC_D74_BACKDATED {fname}: listed after the pinned pre-D74 MANIFEST prefix but dated {ts[:25]}, before LC-D74 ({LC_D74_FROM})")
    wmod, workers = reg
    if wmod is None:
        return errs + [f"LC_D74_REGISTRY_MISSING {fname}: tools/worker.py is needed to judge a ledger from LC-D74"]
    by = {}
    for sc, role, s in role_sessions(d):
        by.setdefault(sc, []).append((role, s))
    seen = set()
    for sc, rs in by.items():
        for i, (ra, sa) in enumerate(rs):
            for rb, sb in rs[i + 1:]:
                if ra == rb or (ra, rb, sa, sb) in seen:
                    continue
                seen.add((ra, rb, sa, sb))
                ok, why = wmod.independent(sa, sb, workers)
                if not ok:
                    errs.append(f"LC_D74_SAME_WORKER {fname}: {sc} {ra} {sa} and {rb} {sb} are one worker ({why}); "
                                "LC-D74: independent roles need different session roots and different registered workers")
    return errs


# LC-D76a (owner, live 2026-12-29 America/Port_of_Spain, in the coordinator session): batch recording. One ledger may
# record up to LC_D76_MAX_BATCHES independently reviewed batches - lean (G*/IL*: leanCertified entries, each naming its
# authorBatch) and ingest (IG*: globalAliasCoveredBatches, a list of globalAliasCovered-shaped blocks whose mapFile is a
# reviewed ingest record). Each batch is at most 2 labels and keeps its own author and reviewer(s); the recorder is
# independent (LC-D74 worker identity) of every author, reviewer and repairer of every batch (role_sessions gives each
# batch its own scope, each including the recorder); every batch is validated on its own, and a ledger with any batch
# error records nothing at all (LC_D76_LEDGER_REFUSED; _replay rolls the whole ledger back).
LC_D76_FROM = "2026-12-29T10:06:00Z"   # upper bound of the owner's live LC-D76 ruling (06:06 America/Port_of_Spain)
LC_D76_DECISION = ("decisions", "CL-OWNER-DECISION-20261229-D76-r1.json")
LC_D76_MAX_BATCHES = 10
GALIAS_BATCHES = "globalAliasCoveredBatches"
INGEST_MAP_RX = re.compile(r"scope/ingest/(IG\d{3})\.json")


def galias_blocks(d):
    """[(scope, block)] of a ledger's global-alias blocks: globalAliasCovered, then each globalAliasCoveredBatches entry
    (scope globalAliasCoveredBatches:<IGnnn>, or :<index> for a malformed one)."""
    out = []
    if isinstance(d.get("globalAliasCovered"), dict):
        out.append(("globalAliasCovered", d["globalAliasCovered"]))
    bs = d.get(GALIAS_BATCHES)
    for n, blk in enumerate(bs if isinstance(bs, list) else []):
        if isinstance(blk, dict):
            m = INGEST_MAP_RX.fullmatch(str(blk.get("mapFile") or ""))
            out.append((f"{GALIAS_BATCHES}:{m.group(1) if m else n}", blk))
    return out


def ledger_batches(d):
    """(lean batches, ingest batches) a ledger records: the distinct authorBatch of its leanCertified entries (the
    top-level batch when none is named), and one per global-alias block (its IG<nnn>, else the block's scope)."""
    xs = [x for x in d.get("leanCertified") or [] if isinstance(x, dict)]
    lean = sorted({x["authorBatch"] for x in xs if isinstance(x.get("authorBatch"), str) and x["authorBatch"].strip()})
    if xs and not lean:
        lean = [str(d.get("batch") or "?")]
    ing = []
    for sc, blk in galias_blocks(d):
        m = INGEST_MAP_RX.fullmatch(str(blk.get("mapFile") or ""))
        ing.append(m.group(1) if m else sc)
    return lean, ing


def is_batch_ledger(d):
    lean, ing = ledger_batches(d)
    return len(lean) + len(ing) > 1 or GALIAS_BATCHES in d


def lc_d76_batch_errors(fname, d):
    """LC-D76 (tooling) / LC-D76a (owner): the batch-record form. One lean ledger may record several independently
    reviewed batches, as the lean lane did before the queue (CL-LEAN A259/A260). In that form (entries of more than one
    batch, or no top-level "batch"), every leanCertified entry names its own authorBatch - the LC-D74 gate reads that
    batch's hand-offs for its authors and repairers, so an unnamed batch would hide them (LC_D76_BATCH_UNNAMED) - and no
    batch has more than 2 labels (LC-D20/LC-D69a; LC_D76_BATCH_SIZE). LC-D76a: at most LC_D76_MAX_BATCHES batches, lean
    and ingest together (LC_D76_BATCH_CAP); globalAliasCoveredBatches (dated from LC-D76a, LC_D76_BEFORE_DECISION) is a
    list of blocks shaped like globalAliasCovered, each recording one reviewed ingest record scope/ingest/IG<nnn>.json
    (LC_D76_INGEST_ONLY), each record once per ledger (LC_D76_BATCH_DUPLICATE). A one-batch ledger is unchanged.
    Independence is judged per batch (lc_d74_errors over role_sessions), so the recorder must be independent of every
    batch it records."""
    errs = []
    lean, ing = ledger_batches(d)
    if len(lean) + len(ing) > LC_D76_MAX_BATCHES:
        errs.append(f"LC_D76_BATCH_CAP {fname}: {len(lean) + len(ing)} batches ({len(lean)} lean, {len(ing)} ingest); one ledger "
                    f"records at most {LC_D76_MAX_BATCHES} (LC-D76a)")
    if GALIAS_BATCHES in d:
        bs = d.get(GALIAS_BATCHES)
        if str(d.get("timestampUtc") or "") < LC_D76_FROM:
            errs.append(f"LC_D76_BEFORE_DECISION {fname}: {GALIAS_BATCHES} is recorded only from LC-D76a ({LC_D76_FROM})")
        if not isinstance(bs, list) or not bs or not all(isinstance(x, dict) for x in bs):
            errs.append(f"LC_D76_BATCH_SHAPE {fname}: {GALIAS_BATCHES} is a non-empty list of globalAliasCovered-shaped blocks")
        else:
            seen = set()
            top = d.get("globalAliasCovered") if isinstance(d.get("globalAliasCovered"), dict) else {}
            if top.get("mapFile"):
                seen.add(top.get("mapFile"))
            for blk in bs:
                mf = str(blk.get("mapFile") or "")
                if not INGEST_MAP_RX.fullmatch(mf):
                    errs.append(f"LC_D76_INGEST_ONLY {fname}: {GALIAS_BATCHES} block {mf or '?'} must name a reviewed ingest record "
                                "scope/ingest/IG<nnn>.json (LC-D76a)")
                elif mf in seen:
                    errs.append(f"LC_D76_BATCH_DUPLICATE {fname}: {mf} recorded twice in one ledger")
                seen.add(mf)
    xs = [x for x in d.get("leanCertified") or [] if isinstance(x, dict)]
    if not xs:
        return errs
    named = {x.get("authorBatch") for x in xs if isinstance(x.get("authorBatch"), str) and x.get("authorBatch").strip()}
    top = d.get("batch") if isinstance(d.get("batch"), str) and d.get("batch").strip() else None
    if top and named <= {top}:
        return errs
    errs += [f"LC_D76_BATCH_UNNAMED {fname}: {x.get('id')} a ledger recording several batches names each entry's authorBatch"
             for x in xs if not (isinstance(x.get("authorBatch"), str) and x.get("authorBatch").strip())]
    per = {}
    for x in xs:
        if isinstance(x.get("authorBatch"), str):
            per.setdefault(x["authorBatch"], set()).add(x.get("id"))
    errs += [f"LC_D76_BATCH_SIZE {fname}: batch {b} has {len(ids)} labels; a batch is at most 2 (LC-D20, LC-D69a)"
             for b, ids in sorted(per.items()) if len(ids) > 2]
    return errs


def d76_errors(root=None):
    """LC-D76a: the decision file must exist, be LC-D76 and carry LC-D76a with this cap (LC_D76_DECISION_MISSING)."""
    _, d = load_json(P(*LC_D76_DECISION) if root is None else os.path.join(root, *LC_D76_DECISION))
    if not isinstance(d, dict) or d.get("alias") != "LC-D76" or "LC-D76a" not in (d.get("decisions") or {}) \
            or d.get("maxBatchesPerLedger") != LC_D76_MAX_BATCHES:
        return [f"LC_D76_DECISION_MISSING {'/'.join(LC_D76_DECISION)}: missing, not LC-D76, or without LC-D76a / maxBatchesPerLedger {LC_D76_MAX_BATCHES}"]
    return []


def ledger_sessions(o, key=None, out=None):
    """Every session id a ledger names: values of keys 'session', '*Session' and '*Sessions', anywhere in it."""
    out = [] if out is None else out
    if isinstance(o, dict):
        for k, v in o.items():
            ledger_sessions(v, k, out)
    elif isinstance(o, list):
        for v in o:
            ledger_sessions(v, key, out)
    elif isinstance(o, str) and key and (key == "session" or key.endswith("Session") or key.endswith("Sessions")) and o.strip():
        out.append(o)
    return out


def d72_registry():
    sys.path.insert(0, os.path.join(ROOT, "tools"))
    try:
        import worker  # noqa: E402
    except ImportError:
        return None, None
    return worker, worker.load_all(ROOT)


def lc_d72_errors(fname, d, seen_seq, reg):
    """LC-D72 gate for a ledger listed after the pinned pre-D72 prefix (see the note above LC_D72_FROM)."""
    errs = []
    ts = d.get("timestampUtc")
    if not isinstance(ts, str) or not ts.strip():
        return [f"LC_D72_NO_TIMESTAMP {fname}: a ledger listed after the pinned pre-D72 MANIFEST prefix needs a timestampUtc"]
    if ts < LC_D72_FROM:
        errs.append(f"LC_D72_BACKDATED {fname}: listed after the pinned pre-D72 MANIFEST prefix but dated {ts[:25]}, before LC-D72 ({LC_D72_FROM})")
    m = LEDGER_SEQ_RX.match(fname)
    if m and (m.group(1), int(m.group(2))) in seen_seq:
        errs.append(f"LC_D72_SEQ_DUPLICATE {fname}: ledger number {m.group(1)} A{m.group(2)} is already used by "
                    f"{seen_seq[(m.group(1), int(m.group(2)))]} (two recorders raced: tools/ledger_seq.py renumbers before push)")
    wmod, workers = reg
    if wmod is None:
        return errs + [f"LC_D72_REGISTRY_MISSING {fname}: tools/worker.py is needed to judge a ledger from LC-D72"]
    wn = d.get("workerName")
    if wn in ("ChatGPT", "Antigravity"):
        if not wmod.active_at(workers.get(wn), ts):
            errs.append(f"LC_D72_UNREGISTERED_WORKER {fname}: {wn} has no active entry in config/workers/ at {ts[:20]}")
        return errs
    if wn != "Claude":
        return errs + [f"LC_D72_UNREGISTERED_WORKER {fname}: workerName {wn!r} is not a registered lane (Claude, ChatGPT, Antigravity)"]
    if not d.get("recorderSession") and d.get("schema") != FREEZE_SCHEMA:
        errs.append(f"LC_D72_NO_RECORDER {fname}: a Claude-lane ledger from LC-D72 names its recorderSession")
    for s in sorted(set(ledger_sessions(d))):
        e = wmod.whois(s, workers)
        if not e:
            errs.append(f"LC_D72_UNREGISTERED_SESSION {fname}: session {s} belongs to no registered worker (tools/worker.py register)")
        elif not wmod.is_claude(e):
            errs.append(f"LC_D72_NOT_CLAUDE {fname}: session {s} belongs to {e.get('name')}, not a Claude worker (Claude-lane roles are Claude-only)")
        elif not wmod.active_at(e, ts):
            errs.append(f"LC_D72_NOT_ACTIVE {fname}: session {s} belongs to {e.get('name')}, not registered and active at {ts[:20]}")
    return errs


def is_d69(d, post):
    """A ledger is judged under LC-D69 if it is listed after the pinned prefix (post) or dated from LC_D69_FROM."""
    return post or (d.get("timestampUtc") or "") >= LC_D69_FROM


def position_errors(fname, d, post):
    if not post:
        return []
    ts = d.get("timestampUtc")
    if not isinstance(ts, str) or not ts.strip():
        return [f"LC_D69_NO_TIMESTAMP {fname}: a ledger listed after the pinned pre-D69 MANIFEST prefix needs a timestampUtc"]
    if ts < LC_D69_FROM:
        return [f"LC_D69_BACKDATED {fname}: listed after the pinned pre-D69 MANIFEST prefix but dated {ts[:25]}, before LC-D69 ({LC_D69_FROM})"]
    return []


def excluded_errors(fname, d, excl, d69=None):
    """LC-D69c: no LC-D69 ledger (is_d69) admits, depth- or lean-certifies, or aliases a v1-excluded code."""
    if not (is_d69(d, False) if d69 is None else d69) or not excl:
        return []
    ids = [x.get("id") for k in ("admitted", "depthCertified", "leanCertified") for x in (d.get(k) or []) if isinstance(x, dict)]
    ac = d.get("aliasCovered") if isinstance(d.get("aliasCovered"), dict) else {}
    ids += [x.get("onetCode") for x in (ac.get("codes") or []) if isinstance(x, dict)]
    for _sc, ga in galias_blocks(d):  # LC-D69g; LC-D76a: every block of a batch ledger
        ids += [x.get("onetCode") for x in (ga.get("labels") or []) if isinstance(x, dict)]
    return [f"EXCLUDED_V1 {fname}: {i} is excluded for v1 ({excl[i].get('followUp')}; LC-D55b/LC-D69c)" for i in ids if isinstance(i, str) and i in excl]


def reopen_match(batch):
    """(reopening, scope batch) for the reopening whose pinned scope lists authorBatch, else (None, None)."""
    for r in reopens():
        sb = lc_d68_batch(r["scope"], batch)
        if sb is not None:
            return r, sb
    return None, None


BATCH_CANON = re.compile(r"((?:CL|CG|AG)-ONET-\d{8})-(D\d{3})-r([1-9]\d*)")  # exact form; matched with fullmatch only


def lc_d68_batch(scope, batch):
    """The scope batch that authorBatch names, or None. A new batch matches CL-ONET-<8 digits>-Dnnn-r<N>; a batch with
    batchBase (D002, the frozen 49-9098.00) matches that exact base at any rN; minRevision is checked by the caller."""
    m = BATCH_CANON.fullmatch(batch) if isinstance(batch, str) else None
    if not scope or not m:
        return None
    for b in scope.get("batches") or []:
        if b.get("batch") != m.group(2):
            continue
        if b.get("batchBase"):
            if f"{m.group(1)}-{m.group(2)}" == b["batchBase"]:
                return b
        elif re.fullmatch(re.escape(scope.get("batchPrefix") or "CL-ONET-") + r"\d{8}", m.group(1)):
            return b
    return None


def lc_d68_gate(fname, d, x):
    """LC-D52d / LC-D68a. An entry is closed if (a) its authorBatch names D118 or later anywhere (unanchored search, as
    before LC-D68), or (b) its ledger is dated after the last D117 ledger and either its authorBatch names any D-batch
    or it is an LC-D36 or Claude-authored entry (so stale numbers, malformed or missing batch names cannot reopen
    depth). A closed entry counts only if its batch is exactly <XX>-ONET-<8 digits>-D<nnn>-r<N> and is a Claude-lane
    LC-D36 entry of a batch in the pinned LC-D68a scope, for a code listed under that batch, at or above its
    minRevision, in a ledger dated at or after the decision, with the decision file on the branch, every review and the
    attack on a claude-* model and no review or recording by another worker. Everything else is refused, whatever
    the lane. Entries that are not closed are untouched (every ledger recorded before LC-D68)."""
    i, b = x.get("id"), x.get("authorBatch")
    bs = b if isinstance(b, str) else ""
    loose = re.search(r"-(D\d+)-r(\d+)", bs)
    ts = d.get("timestampUtc") or ""
    claude_entry = x.get("program") == "LC-D36" or x.get("authorWorker") == "Claude"
    if not ((loose and int(loose.group(1)[1:]) >= 118) or (ts > LC_D52_CLOSED_AFTER and (loose or claude_entry))):
        return []
    m = BATCH_CANON.fullmatch(bs)
    closed = f"LC_D52_DEPTH_CLOSED {fname}: {i} depth admission of occupation dossiers closed after D117; D118+ use the lean format (LC-D52a/d)"
    ro, sb = reopen_match(bs) if m else (None, None)
    if sb is None:
        # LC-D68a, LC-D69b: an altered pin grants nothing and is reported; an intact scope keeps its own batches valid
        for r in reopens():
            if r["scope"] is None:
                return [closed, f"{r['tag']}_SCOPE_ALTERED {fname}: {i} {'/'.join(r['path'])} is missing or differs from its pinned sha256"]
        if not m:
            return [closed + f"; authorBatch {b!r} is not exactly <XX>-ONET-<8 digits>-D<nnn>-r<N>"]
        return [closed + f"; {bs} is not an LC-D68a or LC-D69b batch"]
    tg, dl = ro["tag"], ro["depth"]
    errs = []
    if ts < ro["from"]:
        errs.append(f"{tg}_BEFORE_DECISION {fname}: {i} ledger dated before {dl} ({ro['from']})")
    if not os.path.isfile(P(*ro["decision"])):
        errs.append(f"{tg}_DECISION_MISSING {fname}: {i} {'/'.join(ro['decision'])} is not on the branch")
    if d.get("workerName") != "Claude" or x.get("program") != "LC-D36" or x.get("authorWorker") != "Claude":
        errs.append(f"{tg}_LANE {fname}: {i} {dl} reopens depth for the Claude lane only (workerName and authorWorker Claude, program LC-D36)")
    keys = [r for r in ((x.get("keys") or {}).get("depthReviews") or []) if isinstance(r, dict)]
    atk = x.get("attackAudit") if isinstance(x.get("attackAudit"), dict) else {}
    if (x.get("keys") or {}).get("depthReview") or any(not str(r.get("model") or "").startswith("claude-")
            or r.get("worker") not in (None, "Claude") for r in keys) or not str(atk.get("auditorModel") or "").startswith("claude-"):
        errs.append(f"{tg}_LANE {fname}: {i} every {dl} review key and the attack audit run on a claude-* model, by no other worker")
    if i not in [c.get("onetCode") for c in sb.get("codes") or []]:
        errs.append(f"{tg}_NOT_IN_SCOPE {fname}: {i} is not listed under {dl} batch {sb.get('batch')}")
    if sb.get("minRevision") and int(m.group(3)) < sb["minRevision"]:
        errs.append(f"{tg}_REVISION {fname}: {i} {sb.get('batch')} counts under {dl} only from r{sb['minRevision']}")
    return [closed] + errs if errs else []


def lc_d68_breadth_errors(fname, d, x, reversed_ever):
    """LC-D68f (owner 2026-12-22 live): an admitted (breadth) entry in an LC-D68a batch is allowed only for the 7 pilot
    codes in the scope's breadthAdmissions, recorded with that code's depthCertified entry of the same batch in the same
    ledger. A code reversed earlier carries readmission {reversedIn: the reversal the scope names, which must be its
    latest reversal, authority naming LC-D68f}; this overrides those reversals and no other. Lane, batch, code, date and
    revision are checked by lc_d68_gate. Entries outside LC-D68a batches are untouched."""
    ro, sb = reopen_match(x.get("authorBatch"))  # LC-D69b/f: the same rule for the D69 batches, with LC_D69F_* codes
    if sb is None:
        return []
    scope, tg, dl = ro["scope"], ro["btag"], ro["breadth"]
    i = x.get("id")
    allowed = {e.get("onetCode"): e for e in scope.get("breadthAdmissions") or []}
    if i not in allowed:
        return [f"{tg}_NOT_BREADTH {fname}: {i} {dl} admits breadth only for {sorted(allowed)}"]
    here = [c.get("onetCode") for c in sb.get("codes") or [] if c.get("breadthAdmit") is True]
    if i not in here:  # LC-D69f: only in the batch the scope lists the code under, flagged breadthAdmit
        return [f"{tg}_NOT_BREADTH {fname}: {i} is admitted for breadth only in its own batch; {sb.get('batch')} admits {here}"]
    errs = []
    if not any(y.get("id") == i and y.get("authorBatch") == x.get("authorBatch") for y in d.get("depthCertified") or []):
        errs.append(f"{tg}_BREADTH_WITHOUT_DEPTH {fname}: {i} is admitted only with its depthCertified entry of {x.get('authorBatch')} in the same ledger")
    ra = x.get("readmission")
    if i in reversed_ever:
        last = reversed_ever[i][:-5] if reversed_ever[i].endswith(".json") else reversed_ever[i]
        if not isinstance(ra, dict) or ra.get("reversedIn") != allowed[i].get("reversedIn") or ra.get("reversedIn") != last \
                or dl not in str(ra.get("authority") or ""):
            errs.append(f"{tg}_READMISSION {fname}: {i} needs readmission {{reversedIn: {last}, authority naming {dl}}}")
    elif ra:
        errs.append(f"{tg}_READMISSION {fname}: {i} was never reversed; it carries no readmission")
    return errs


def breadth_outside_errors(fname, d, x, d69=None):
    """LC-D69f (owner 2026-12-23 live, "Yes, add all 9"): from the decision, a code of the scope's breadthAdmissions is
    breadth-admitted only inside its own D69 batch, together with its depth entry; an admission of it anywhere else (any
    program, any worker) is refused (LC_D69F_OUTSIDE_BATCH). Only reopenings marked exclusiveBreadth (LC-D69b) apply."""
    out = []
    for r in reopens():
        sc = r["scope"]
        if not r.get("exclusiveBreadth") or not sc or not ((d.get("timestampUtc") or "") >= r["from"] if d69 is None else d69):
            continue
        if isinstance(x.get("id"), str) and x.get("id") in {e.get("onetCode") for e in sc.get("breadthAdmissions") or []} \
                and lc_d68_batch(sc, x.get("authorBatch")) is None:
            out.append(f"{r['btag']}_OUTSIDE_BATCH {fname}: {x.get('id')} is admitted for breadth only in its {r['depth']} batch, with its depth entry ({r['breadth']})")
    return out


def lc_d36_errors(fname, d, x):
    """LC-D36 (owner 2026-12-10 ~08:00 AST): the all-Claude dossier program. Independence is checked by session id and
    model instead of worker name. A record entry with "program": "LC-D36" must carry authorSession, an attackAudit
    {file, sha256, auditorSession, auditorModel}, and keys.depthReviews: at least two PASS reviews {session, model,
    result, file, sha256}. Every session differs from the author's; no reviewer is the attacker; the two reviewers
    run on different models; the ledger's recorderSession is not the author's. Ledgers dated before LC_D36_FROM may not
    use the program."""
    errs, i = [], x.get("id")
    if (d.get("timestampUtc") or "") < LC_D36_FROM:
        return [f"LC_D36_BEFORE_DECISION {fname}: {i}"]
    au = x.get("authorSession")
    atk = x.get("attackAudit") or {}
    revs = ((x.get("keys") or {}).get("depthReviews")) or []
    rec = d.get("recorderSession")
    if not au or not rec or not atk.get("auditorSession") or not atk.get("sha256") or not atk.get("auditorModel"):
        return [f"LC_D36_FIELDS_MISSING {fname}: {i} needs authorSession, recorderSession and attackAudit with auditorSession, auditorModel, sha256"]
    errs.extend(lc_d51_audit_errors(fname, i, atk))
    if len(revs) < 2 or any(r.get("result") != "PASS" or not r.get("session") or not r.get("model") or not r.get("sha256") for r in revs):
        errs.append(f"LC_D36_REVIEWS {fname}: {i} needs two PASS reviews, each with session, model and sha256")
        return errs
    for r in [r for r in revs if r.get("delta")]:
        errs.extend(lc_d47_delta_errors(fname, i, r, x.get("authorBatch")))
    rs = [r["session"] for r in revs]
    if len(set(rs)) != len(rs):
        errs.append(f"LC_D36_SAME_REVIEWER {fname}: {i}")
    if au in rs or au == atk["auditorSession"]:
        errs.append(f"LC_D36_SELF_REVIEW {fname}: {i} author session {au} attacked or reviewed its own batch")
    if atk["auditorSession"] in rs:
        errs.append(f"LC_D36_ATTACKER_REVIEWED {fname}: {i} the attacker may not hold a review key")
    if len({r["model"] for r in revs}) < 2:
        errs.append(f"LC_D36_SAME_MODEL {fname}: {i} the two reviewers must run on different models")
    if rec == au:
        errs.append(f"LC_D36_SELF_RECORDED {fname}: {i} recorded by its author session")
    # LC-D38c standing rule: review round 1 needs nothing more; round 2 (the one automatic repair after a HOLD) cites the
    # held review and may not follow a critical finding; any later round cites an owner decision file on the branch.
    rr = x.get("reviewRound", 1)
    if rr == 2:
        ph = x.get("priorHold") or {}
        if not ph.get("file") or not ph.get("sha256"):
            errs.append(f"LC_D38_PRIOR_HOLD_MISSING {fname}: {i} review round 2 must cite the held review (priorHold file, sha256)")
        elif ph.get("critical"):
            errs.append(f"LC_D38_CRITICAL_NEEDS_OWNER {fname}: {i} a critical finding goes to the owner, not to an automatic repair")
    elif rr not in (1, 2, 3, 4, 5):  # LC-D50c: repairs run without the owner up to round 5
        od = str(x.get("ownerDecision") or "")
        if not od or not os.path.exists(os.path.join(ROOT, "decisions", od + ".json")):
            errs.append(f"LC_D38_OWNER_DECISION_MISSING {fname}: {i} review round {rr} needs an owner decision recorded on the branch")
    m = re.search(r"-(D\d+)-r(\d+)", str(x.get("authorBatch") or ""))
    errs.extend(lc_d68_gate(fname, d, x))
    if m and m.group(1) in LC_D36_REVISION_FLOOR and int(m.group(2)) < LC_D36_REVISION_FLOOR[m.group(1)]:
        errs.append(f"LC_D37_REVISION {fname}: {i} {m.group(1)} counts under LC-D36 only from r{LC_D36_REVISION_FLOOR[m.group(1)]} (owner decision LC-D37/LC-D38b)")
    return errs


LC_D52_FROM = "2026-12-12T01:30:00Z"


def lean_errors(fname, d, x):
    """LC-D52a (owner 2026-12-12 live): a lean dossier counts once it is LEAN_OK and one independent reviewer passes it.
    Entry: {id, authorSession, payload {file, sha256}, leanCheck "LEAN_OK", review {session, model, result, file,
    sha256}}. The review file lives under reviews/LEAN with that sha256, names the same payload sha256 and reviewer
    session, and says PASS. Reviewer and recorder sessions differ from the author's."""
    i, au, rv, pl = x.get("id"), x.get("authorSession"), x.get("review") or {}, x.get("payload") or {}
    if (d.get("timestampUtc") or "") < LC_D52_FROM:
        return [f"LEAN_BEFORE_DECISION {fname}: {i}"]
    if not au or not d.get("recorderSession") or not pl.get("sha256") or x.get("leanCheck") != "LEAN_OK":
        return [f"LEAN_FIELDS_MISSING {fname}: {i} needs authorSession, recorderSession, payload sha256 and leanCheck LEAN_OK"]
    if rv.get("result") != "PASS" or not rv.get("session") or not rv.get("model"):
        return [f"LEAN_REVIEW {fname}: {i} needs a PASS review with session and model"]
    errs = []
    if rv["session"] == au:
        errs.append(f"LEAN_SELF_REVIEW {fname}: {i}")
    if d.get("recorderSession") == au:
        errs.append(f"LEAN_SELF_RECORDED {fname}: {i}")
    p = os.path.join(ROOT, "reviews", "LEAN", os.path.basename(str(rv.get("file") or "-")))
    if not os.path.exists(p) or sha(open(p, "rb").read()) != rv.get("sha256"):
        errs.append(f"LEAN_REVIEW_FILE {fname}: {i} review file missing from reviews/LEAN or sha256 differs")
    else:
        r = json.loads(open(p, "rb").read())
        if r.get("result") != "PASS" or r.get("reviewerSession") != rv["session"] or (r.get("payload") or {}).get("sha256") != pl["sha256"]:
            errs.append(f"LEAN_REVIEW_MISMATCH {fname}: {i} review file must say PASS by this session for this payload sha256")
    return errs


LC_D66_FROM = "2026-12-22T10:09:00Z"
ALIAS_MAP_SCHEMA = "peopleworks.atlas.onet-allother-alias-map.v1"
NOTASK_FILE = ("scope", "ONET-NOTASK-CODES-31.json")  # tools/onet_notask.py builds it from pinned O*NET 31.0


def same_session(a, b):
    """LC-D66a independence: session ids compare after strip() and casefold(), so case or whitespace cannot pass a
    session off as another."""
    return a.strip().casefold() == b.strip().casefold()


def load_json(path):
    try:
        with open(path, "rb") as f:
            raw = f.read()
        return raw, json.loads(raw)
    except (OSError, ValueError):
        return None, None


def notask_codes():
    """The committed list of O*NET 31.0 codes with zero task statements, or None if it is missing or altered."""
    _, n = load_json(P(*NOTASK_FILE))
    codes = n.get("codes") if isinstance(n, dict) else None
    if not isinstance(codes, list) or not all(isinstance(c, dict) and isinstance(c.get("onetCode"), str) for c in codes):
        return None
    ids = [c["onetCode"] for c in codes]
    if ids != sorted(set(ids)) or n.get("codeCount") != len(ids) or n.get("codesSha256") != sha("\n".join(ids).encode()):
        return None
    return set(ids)


def _str(x):
    return isinstance(x, str) and x.strip() != ""


def alias_block_errors(fname, d, b):
    """LC-D66a (owner 2026-12-22 live): a recording ledger may carry aliasCovered {mapFile, mapSha256, review {session,
    model, result, file, sha256}, codes [{onetCode, canonicalOnetCode, canonicalLedger}]}. The map is a committed file
    whose real path is under scope/, with that sha256, schema ALIAS_MAP_SCHEMA, ownerDecision LC-D66a, a string
    authorSession and status exactly "REVIEWED" (anything else, or none, is ALIAS_MAP_DRAFT); the review file lives
    under reviews/LEAN with that sha256, says PASS by that session and names the map sha256 as payload. Author,
    reviewer and recorder are three different sessions (strip + casefold). Returns (errors, map entries by onetCode);
    any error refuses the whole block."""
    return map_block_errors(fname, d, b, "ALIAS", LC_D66_FROM, ALIAS_MAP_SCHEMA, "LC-D66a", "codes", "onetCode")


def map_block_errors(fname, d, b, tag, since, schema, decision, list_key, entry_key):
    """The reviewed-map recording rule shared by LC-D66a (tag ALIAS) and LC-D69g (tag GALIAS); see alias_block_errors."""
    if (d.get("timestampUtc") or "") < since:
        return [f"{tag}_BEFORE_DECISION {fname}"], {}
    rec, mf, ms, rv = d.get("recorderSession"), b.get("mapFile"), b.get("mapSha256"), b.get("review")
    if not _str(rec) or not _str(mf) or not _str(ms) or not isinstance(b.get(list_key), list) or not isinstance(rv, dict):
        return [f"{tag}_FIELDS_MISSING {fname}: needs string recorderSession, mapFile and mapSha256, a {list_key} list and a review object"], {}
    scope = os.path.realpath(P("scope"))
    p = os.path.realpath(P(mf))
    if not p.startswith(scope + os.sep) or not os.path.isfile(p):
        return [f"{tag}_MAP_FILE {fname}: {mf} does not resolve to a file under scope/"], {}
    raw, m = load_json(p)
    if raw is None or sha(raw) != ms:
        return [f"{tag}_MAP_HASH {fname}: {mf} sha256 differs or the file is not JSON"], {}
    if not isinstance(m, dict) or m.get("schema") != schema or m.get("ownerDecision") != decision \
            or not _str(m.get("authorSession")) or not isinstance(m.get("aliases"), list):
        return [f"{tag}_MAP_SHAPE {fname}: map needs schema {schema}, ownerDecision {decision}, a string authorSession and aliases"], {}
    if m.get("status") != "REVIEWED":
        return [f"{tag}_MAP_DRAFT {fname}: {mf} status is {str(m.get('status'))[:40]!r}; only a REVIEWED map is recorded"], {}
    au = m["authorSession"]
    if rv.get("result") != "PASS" or not _str(rv.get("session")) or not _str(rv.get("model")):
        return [f"{tag}_REVIEW {fname}: needs a PASS review with string session and model"], {}
    errs = []
    if same_session(rv["session"], au):
        errs.append(f"{tag}_SELF_REVIEW {fname}: map author {au} reviewed it")
    if same_session(rec, au):
        errs.append(f"{tag}_SELF_RECORDED {fname}: map author {au} recorded it")
    if same_session(rec, rv["session"]):
        errs.append(f"{tag}_RECORDER_IS_REVIEWER {fname}: {rec} reviewed and recorded the map")
    rraw, r = load_json(P("reviews", "LEAN", os.path.basename(str(rv.get("file") or "-"))))
    if rraw is None or sha(rraw) != rv.get("sha256"):
        errs.append(f"{tag}_REVIEW_FILE {fname}: review file missing from reviews/LEAN, not JSON, or sha256 differs")
    elif not isinstance(r, dict) or r.get("result") != "PASS" or r.get("reviewerSession") != rv["session"] \
            or not isinstance(r.get("payload"), dict) or r["payload"].get("sha256") != ms:
        errs.append(f"{tag}_REVIEW_MISMATCH {fname}: review file must say PASS by this session for this map sha256")
    entries = {}
    for e in m["aliases"]:
        if not isinstance(e, dict) or not isinstance(e.get(entry_key), str):
            return errs + [f"{tag}_MAP_SHAPE {fname}: every map entry needs a string {entry_key}"], {}
        entries[e[entry_key]] = e
    return errs, entries


def apply_alias(fname, d, alias, lean, depth, errors):
    """Each code is accepted only if it is a string in the committed no-task list, in the map with the same canonical
    and canonicalLedger, that ledger is the one certifying the canonical (lean or depth) at this point of the replay (an
    audit check at recording time only, not a continuing pin), the code has never been lean- or depth-certified itself
    (M5: a code's own certificate history always wins over an alias), and it is not already alias-covered by an alias
    that still holds. alias = {"codes": id -> {canonical, canonicalLedger, file}, "own": ids ever certified}."""
    alias["own"].update(lean)
    alias["own"].update(depth)
    b = d.get("aliasCovered")
    if b is None:
        return
    if not isinstance(b, dict):
        errors.append(f"ALIAS_FIELDS_MISSING {fname}: aliasCovered must be an object")
        return
    errs, entries = alias_block_errors(fname, d, b)
    if errs:
        errors.extend(errs)
        return
    notask = notask_codes()
    if notask is None:
        errors.append(f"ALIAS_NOTASK_LIST {fname}: {'/'.join(NOTASK_FILE)} is missing or altered (codesSha256); nothing is recorded")
        return
    seen, codes = set(), alias["codes"]
    for x in b["codes"]:
        if not isinstance(x, dict) or not all(_str(x.get(k)) for k in ("onetCode", "canonicalOnetCode", "canonicalLedger")):
            errors.append(f"ALIAS_FIELDS_MISSING {fname}: {str(x)[:60]} needs string onetCode, canonicalOnetCode and canonicalLedger")
            continue
        i, c, cl = x["onetCode"], x["canonicalOnetCode"], x["canonicalLedger"]
        e = entries.get(i)
        if i in seen:
            errors.append(f"ALIAS_DUPLICATE {fname}: {i} listed twice")
        elif i not in notask:
            errors.append(f"ALIAS_NOT_NOTASK {fname}: {i} is not an O*NET 31.0 code with zero task statements")
        elif e is None:
            errors.append(f"ALIAS_NOT_IN_MAP {fname}: {i}")
        elif e.get("canonicalOnetCode") != c or e.get("canonicalLedger") != cl:
            errors.append(f"ALIAS_CANONICAL_MISMATCH {fname}: {i} map says {e.get('canonicalOnetCode')} via {e.get('canonicalLedger')}")
        elif cl not in (lean.get(c), depth.get(c)):
            errors.append(f"ALIAS_CANONICAL_UNCERTIFIED {fname}: {i} canonical {c} is not certified by {cl} at this point")
        elif i in alias["own"]:
            errors.append(f"ALIAS_ALREADY_CERTIFIED {fname}: {i} has its own lean or depth certificate history")
        elif i in codes and (codes[i]["canonical"] in lean or codes[i]["canonical"] in depth):
            errors.append(f"ALIAS_DOUBLE {fname}: {i} already alias-covered in {codes[i]['file']}")
        else:
            codes[i] = {"canonical": c, "canonicalLedger": cl, "file": fname}
        seen.add(i)


def alias_holding(alias, lean, depth):
    """An alias holds while its canonical is certified by any current ledger (lean or depth): a superseding revision
    keeps it; a freeze or reversal that leaves the canonical certified nowhere drops it. A code that has ever been
    lean- or depth-certified itself is never counted as an alias (M5)."""
    own = alias["own"] | set(lean) | set(depth)
    return sorted(i for i, a in alias["codes"].items()
                  if (a["canonical"] in lean or a["canonical"] in depth) and i not in own)


# LC-D69g (owner 2026-12-23 live, "Count as aliases"): a global label that equals or narrows an already-certified O*NET
# code is counted as an alias, separately (v1_globalAliasCovered), like the LC-D66a aliases; a dossier only where the
# title has duties of its own (needsDossier in the queue). The queue is pinned here.
LC_D69G_QUEUE = ("scope", "CL-GLOBAL-TITLES-D69-r5.json")
LC_D69G_QUEUE_SHA256 = "d339353aa071d60b732b7d0092429dd4fcd9c406123cf635f9473a59d1a750fa"
GALIAS_MAP_SCHEMA = "peopleworks.atlas.global-label-alias-map.v1"


# LC-D72j (owner 2026-12-27 live, "check or ensure you fill the gap"): the 719 global labels not on the branch come in
# through tools/ingest.py classification records (scope/ingest/IG<nnn>.json) against the pinned ingest queue, never by
# editing globals.json or the LC-D69 queue. For a ledger dated from LC-D72j, a label of a REVIEWED record (one PASS
# review on its current sha256 by another session) is a queue entry like an LC-D69 one: ALIAS -> globalAliasCovered
# (mapFile = the record, apply_galias ingest path), NEEDS_DOSSIER -> a lean dossier; anything else is refused.
_INGEST_CACHE = {}


def ingest_mod():
    sys.path.insert(0, os.path.join(ROOT, "tools"))
    try:
        import ingest  # noqa: E402
    except ImportError:
        return None
    return ingest


def ingest_entries():
    """PW-DISC id -> entry of a REVIEWED LC-D72j classification record (tools/ingest.py), cached per replay."""
    if ROOT not in _INGEST_CACHE:
        m = ingest_mod()
        _INGEST_CACHE[ROOT] = m.entries(ROOT) if m else {}
    return _INGEST_CACHE[ROOT]


def ingest_entry(i, d):
    """The reviewed ingest entry of label i, only for a ledger dated from LC-D72j; else None."""
    m = ingest_mod()
    if m is None or str(d.get("timestampUtc") or "") < m.LC_D72J_FROM:
        return None
    return ingest_entries().get(i)


# LC-D75a (owner, live 2026-12-28 14:27 America/Port_of_Spain, relayed in the coordinator session and given live to
# Claude-Gauss): Plastic surgeon, a NEEDS_REVIEW label of the pinned LC-D69 queue, gets its own lean dossier like the
# 11 LC-D73a titles and is never an alias. The queue file stays pinned byte for byte; global_queue() reads the label as
# NEEDS_DOSSIER (owner_dossier_entry), so the work queue offers its lean batch and the alias path refuses it.
D75_FILE = ("decisions", "CL-OWNER-DECISION-20261228-D75-r1.json")
D75_OWNER_DOSSIER = frozenset((
    "PW-DISC-9d2884d68a5db49c",  # Plastic surgeon (pinned LC-D69 queue, method NEEDS_REVIEW, anchor 29-1249.00)
))
LC_D75_FROM = "2026-12-28T18:27:00Z"   # the owner's live LC-D75 ruling (14:27 America/Port_of_Spain)


def owner_dossier_entry(x):
    """LC-D75a: the queue entry of an owner-ruled NEEDS_REVIEW label read as a needs-dossier label (a copy; the pinned
    entry is untouched). Any other entry is returned as it is."""
    if not isinstance(x, dict) or x.get("id") not in D75_OWNER_DOSSIER or x.get("method") != "NEEDS_REVIEW":
        return x
    return dict(x, method="NEEDS_DOSSIER", needsDossier=True, recordable=False, queueMethod="NEEDS_REVIEW",
                ownerDecision="LC-D75a")


def d75_errors(root=None):
    """LC-D75a: the decision file must exist and name exactly D75_OWNER_DOSSIER (LC_D75_OWNER_DOSSIER)."""
    _, d = load_json(P(*D75_FILE) if root is None else os.path.join(root, *D75_FILE))
    ids = {x.get("id") for x in (d or {}).get("ownerDossierLabels") or [] if isinstance(x, dict)} if isinstance(d, dict) else set()
    if not isinstance(d, dict) or d.get("alias") != "LC-D75" or ids != set(D75_OWNER_DOSSIER):
        return [f"LC_D75_OWNER_DOSSIER {'/'.join(D75_FILE)}: missing, not LC-D75, or its ownerDossierLabels differ from D75_OWNER_DOSSIER (LC-D75a)"]
    return []


def global_queue(raw=False):
    """PW-DISC id -> queue entry from the pinned LC-D69a/g queue, or None if it is missing or altered. LC-D75a: an
    owner-ruled label (D75_OWNER_DOSSIER) reads as NEEDS_DOSSIER (owner_dossier_entry); raw=True gives the pinned
    entries as they are in the file (the queue's own counts)."""
    q = _pinned_scope(LC_D69G_QUEUE, LC_D69G_QUEUE_SHA256)
    if not isinstance(q, dict) or not isinstance(q.get("labels"), list):
        return None
    return {x.get("id"): (x if raw else owner_dossier_entry(x)) for x in q["labels"] if isinstance(x, dict)}


def global_label(i):
    """The queue entry of a global label: the pinned LC-D69 queue, else a REVIEWED LC-D72j ingest record; else None."""
    return (global_queue() or {}).get(i) or ingest_entries().get(i)


def apply_galias(fname, d, galias, admitted, lean, depth, baseline_ids, excl, errors):
    """LC-D69g. A ledger may carry globalAliasCovered {mapFile, mapSha256, review, labels [{globalId, onetCode,
    canonicalLedger}]}: map and review as LC-D66a (map schema GALIAS_MAP_SCHEMA, ownerDecision LC-D69g, status REVIEWED,
    queueFile/queueSha256 naming the pinned queue; author, reviewer and recorder three sessions). Each label is accepted
    only if it is in the pinned queue with method ALIAS (a needsDossier label is refused), onetCode is its anchor and not
    excluded for v1, the map gives the same onetCode and canonicalLedger, that ledger breadth-admits ("BASELINE" for a
    baseline record), lean- or depth-certifies onetCode at this point of the replay, the label has never been
    lean-certified itself (its own dossier wins), and it is not already alias-covered by an alias that still holds.
    Any block-level error records nothing. galias = {"labels": id -> {onetCode, canonicalLedger, file}, "own": ids}."""
    galias["own"].update(k for k in lean if k.startswith("PW-"))
    b = d.get("globalAliasCovered")
    if b is not None and not isinstance(b, dict):
        errors.append(f"GALIAS_FIELDS_MISSING {fname}: globalAliasCovered must be an object")
        return
    blocks = [(fname, b)] if b is not None else []
    if isinstance(d.get(GALIAS_BATCHES), list):  # LC-D76a: each ingest batch on its own (shape: lc_d76_batch_errors)
        blocks += [(f"{fname} [{sc.split(':', 1)[1]}]", blk) for sc, blk in galias_blocks(d) if sc != "globalAliasCovered"]
    for where, blk in blocks:
        _apply_galias_block(fname, where, d, blk, galias, admitted, lean, depth, baseline_ids, excl, errors)


def _apply_galias_block(fname, where, d, b, galias, admitted, lean, depth, baseline_ids, excl, errors):
    """One global-alias block of ledger fname (where = fname, or fname [IG<nnn>] for a block of a batch ledger)."""
    ing = str(b.get("mapFile") or "").startswith("scope/ingest/")  # LC-D72j: the map is a reviewed ingest record
    if ing:
        errs, entries = ingest_map_errors(where, d, b)
    elif where != fname:
        errors.append(f"LC_D76_INGEST_ONLY {where}: a {GALIAS_BATCHES} block records a reviewed ingest record only")
        return
    else:
        errs, entries = map_block_errors(fname, d, b, "GALIAS", LC_D69_FROM, GALIAS_MAP_SCHEMA, "LC-D69g", "labels", "globalId")
    q = global_queue()
    rvm = str((b.get("review") or {}).get("model") or "") if isinstance(b.get("review"), dict) else ""
    if not errs and (d.get("workerName") != "Claude" or not rvm.startswith("claude-")):
        errs.append(f"GALIAS_LANE {where}: global aliases are recorded in the Claude lane: workerName Claude and a claude-* reviewer model")
    if not errs and ing:
        if q is None:
            errs.append(f"GALIAS_QUEUE_ALTERED {where}: {'/'.join(LC_D69G_QUEUE)} is missing or differs from its pinned sha256; nothing is recorded")
        else:
            ie = {i: v for i, v in ingest_entries().items() if v.get("recordFile") == b["mapFile"]}
            q = dict(q, **{i: v for i, v in ie.items() if i not in q})
    elif not errs:
        _, m = load_json(os.path.realpath(P(b["mapFile"])))
        if q is None:
            errs.append(f"GALIAS_QUEUE_ALTERED {where}: {'/'.join(LC_D69G_QUEUE)} is missing or differs from its pinned sha256; nothing is recorded")
        elif m.get("queueFile") != "/".join(LC_D69G_QUEUE) or m.get("queueSha256") != LC_D69G_QUEUE_SHA256:
            errs.append(f"GALIAS_MAP_QUEUE {where}: the map must name queueFile {'/'.join(LC_D69G_QUEUE)} and its pinned sha256")
    if errs:
        errors.extend(errs)
        return
    seen, labels = set(), galias["labels"]
    for x in b["labels"]:
        if not isinstance(x, dict) or not all(_str(x.get(k)) for k in ("globalId", "onetCode", "canonicalLedger")):
            errors.append(f"GALIAS_FIELDS_MISSING {where}: {str(x)[:60]} needs string globalId, onetCode and canonicalLedger")
            continue
        i, c, cl = x["globalId"], x["onetCode"], x["canonicalLedger"]
        e, ql = entries.get(i), q.get(i)
        certified = cl in (lean.get(c), depth.get(c), admitted.get(c)) or (cl == "BASELINE" and c in baseline_ids)
        if i in seen:
            errors.append(f"GALIAS_DUPLICATE {where}: {i} listed twice")
        elif ql is None or (ing and ql.get("source") != "ingest"):
            errors.append(f"GALIAS_NOT_QUEUED {where}: {i} is not in {'/'.join(LC_D69G_QUEUE)}"
                          + (f" nor a label of the reviewed record {b['mapFile']}" if ing else ""))
        elif ql.get("needsDossier") is not False:
            errors.append(f"GALIAS_NEEDS_DOSSIER {where}: {i} is marked needs-dossier ({ql.get('semanticRelation')}); it is never an alias")
        elif ql.get("method") != "ALIAS" or ql.get("recordable") is False:
            errors.append(f"GALIAS_NOT_RECORDABLE {where}: {i} has method {ql.get('method')} ({str(ql.get('reviewNote') or '')[:80]})")
        elif c not in (ql.get("anchorOnetCodes") or []):
            errors.append(f"GALIAS_NOT_ANCHOR {where}: {i} maps to {c}, not its anchor {ql.get('anchorOnetCodes')}")
        elif excl and c in excl:
            errors.append(f"EXCLUDED_V1 {where}: {i} maps to {c}, excluded for v1 (LC-D69c)")
        elif e is None:
            errors.append(f"GALIAS_NOT_IN_MAP {where}: {i}")
        elif e.get("onetCode") != c or (not ing and e.get("canonicalLedger") != cl):
            errors.append(f"GALIAS_CANONICAL_MISMATCH {where}: {i} map says {e.get('onetCode')} via {e.get('canonicalLedger')}")
        elif not certified:
            errors.append(f"GALIAS_CANONICAL_UNCERTIFIED {where}: {i} code {c} is not breadth-, lean- or depth-certified by {cl} at this point")
        elif i in galias["own"]:
            errors.append(f"GALIAS_ALREADY_CERTIFIED {where}: {i} has its own lean dossier")
        elif i in labels and galias_holds(labels[i], admitted, lean, depth, baseline_ids):
            errors.append(f"GALIAS_DOUBLE {where}: {i} already alias-covered in {labels[i]['file']}")
        else:
            labels[i] = {"onetCode": c, "canonicalLedger": cl, "file": fname}
        seen.add(i)


def ingest_map_errors(fname, d, b):
    """LC-D72j: the reviewed-map rule (map_block_errors) for a globalAliasCovered block whose mapFile is an ingest
    classification record scope/ingest/IG<nnn>.json (tools/ingest.py): ledger dated from LC-D72j; mapSha256 = the record's
    current sha256; the record valid and REVIEWED; review {file, sha256, session, model, result PASS} = a PASS review file
    in reviews/INGEST on that sha256; mapAuthorSession = the record's authorSession; author, reviewer and recorder three
    sessions. Entries: the record's labels with proposedMethod ALIAS -> {onetCode}."""
    m = ingest_mod()
    if m is None:
        return [f"GALIAS_INGEST_TOOL {fname}: tools/ingest.py is needed to record from an ingest record"], {}
    if str(d.get("timestampUtc") or "") < m.LC_D72J_FROM:
        return [f"GALIAS_BEFORE_DECISION {fname}: an ingest record is recorded only from LC-D72j ({m.LC_D72J_FROM})"], {}
    rec, mf, ms, rv = d.get("recorderSession"), b.get("mapFile"), b.get("mapSha256"), b.get("review")
    if not _str(rec) or not _str(ms) or not isinstance(b.get("labels"), list) or not isinstance(rv, dict) or not _str(b.get("mapAuthorSession")):
        return [f"GALIAS_FIELDS_MISSING {fname}: needs string recorderSession, mapFile, mapSha256 and mapAuthorSession, a labels list and a review object"], {}
    batch = os.path.basename(mf)[:-5] if mf.endswith(".json") else ""
    if (ROOT, "view") not in _INGEST_CACHE:  # one read per replay (replay() clears the cache), not one per ledger
        _INGEST_CACHE[(ROOT, "view")] = m.view(ROOT)
    v = _INGEST_CACHE[(ROOT, "view")].get(batch)
    if not re.fullmatch(r"scope/ingest/IG\d{3}\.json", mf) or v is None:
        return [f"GALIAS_MAP_FILE {fname}: {mf} is not a valid ingest classification record (tools/ingest.py --check)"], {}
    if v["sha256"] != ms:
        return [f"GALIAS_MAP_HASH {fname}: {mf} sha256 differs from mapSha256"], {}
    if v["state"] != "REVIEWED":
        return [f"GALIAS_MAP_DRAFT {fname}: {mf} is {v['state']}; only a record with a PASS review on its current sha256 is recorded"], {}
    au = v["authorSession"]
    if rv.get("result") != "PASS" or not _str(rv.get("session")) or not _str(rv.get("model")):
        return [f"GALIAS_REVIEW {fname}: needs a PASS review with string session and model"], {}
    errs = []
    if b["mapAuthorSession"] != au:
        errs.append(f"GALIAS_MAP_AUTHOR {fname}: mapAuthorSession must be the record's authorSession {au}")
    if same_session(rv["session"], au):
        errs.append(f"GALIAS_SELF_REVIEW {fname}: record author {au} reviewed it")
    if same_session(rec, au):
        errs.append(f"GALIAS_SELF_RECORDED {fname}: record author {au} recorded it")
    if same_session(rec, rv["session"]):
        errs.append(f"GALIAS_RECORDER_IS_REVIEWER {fname}: {rec} reviewed and recorded the record")
    rf = "/".join(m.REV_DIR + (os.path.basename(str(rv.get("file") or "-")),))
    hit = [r for r in v["reviews"] if r["file"] == rf and r["sha256"] == rv.get("sha256") and r["session"] == rv["session"]
           and r["model"] == rv["model"] and r["result"] == "PASS"]
    if not hit:
        errs.append(f"GALIAS_REVIEW_MISMATCH {fname}: review must name a PASS review file in reviews/INGEST on {mf} sha256 (file, sha256, session, model)")
    return errs, {x["id"]: {"onetCode": x["anchorOnetCodes"][0]} for x in v["labels"] if x["method"] == "ALIAS"}


def global_lean_errors(fname, d, x):
    """LC-D69a/g (review r1 MAJOR 2): in an LC-D69 ledger a lean certificate for a global label (PW-... id) counts only
    for a label of the pinned queue marked needsDossier, recorded in the Claude lane (ledger workerName Claude)."""
    i = str(x.get("id") or "")
    if not i.startswith("PW-"):
        return []
    q = global_queue()
    if q is None:
        return [f"LC_D69G_QUEUE_ALTERED {fname}: {i} {'/'.join(LC_D69G_QUEUE)} is missing or differs from its pinned sha256"]
    ql = q.get(i) or ingest_entry(i, d)  # LC-D72j: a label of a reviewed ingest record, for a ledger dated from LC-D72j
    if ql is None:
        return [f"LC_D69A_GLOBAL_NOT_QUEUED {fname}: {i} is not in {'/'.join(LC_D69G_QUEUE)} nor a label of a reviewed "
                "LC-D72j ingest record (tools/ingest.py) for a ledger dated from LC-D72j"]
    if ql.get("needsDossier") is not True:
        return [f"LC_D69G_GLOBAL_IS_ALIAS {fname}: {i} has method {ql.get('method')}; only a needs-dossier label gets a dossier"]
    if ql.get("ownerDecision") == "LC-D75a" and str(d.get("timestampUtc") or "") < LC_D75_FROM:
        return [f"LC_D75_BEFORE_DECISION {fname}: {i} gets its own dossier only from LC-D75a ({LC_D75_FROM})"]
    if d.get("workerName") != "Claude":
        return [f"LC_D69A_LANE {fname}: {i} global dossiers are recorded in the Claude lane (workerName Claude)"]
    return []


def galias_holds(a, admitted, lean, depth, baseline_ids):
    c = a["onetCode"]
    return c in admitted or c in lean or c in depth or c in baseline_ids


def galias_holding(galias, admitted, lean, depth, baseline_ids, excl):
    """LC-D69g: a global alias holds while its code is breadth-, lean- or depth-certified by the current replay and not
    excluded for v1; a label with its own lean dossier is never counted as an alias. Each label once."""
    own = galias["own"] | {k for k in lean if k.startswith("PW-")}
    return sorted(i for i, a in galias["labels"].items()
                  if galias_holds(a, admitted, lean, depth, baseline_ids) and i not in own and a["onetCode"] not in (excl or {}))


# LC-D76 (throughput, tooling only: no counting rule changes): incremental replay. The replay state after the first k
# MANIFEST entries is cached on disk, keyed by a hash chain over (a) the bytes of every file the replay can read
# besides the ledgers - tools/, scope/ (pinned scopes and ingest records), decisions/, reviews/, wip/, config/workers/,
# research/, schemas/ -, (b) this module's constants, the pinned prefix positions and the manifest's baseline,
# denominators and ratified readmissions, and (c) for each of the k entries its file name, manifest sha256, the sha256
# of the file as it is NOW on disk (a ledger whose bytes differ from the manifest ends the cacheable prefix, so the
# replay itself reports HASH_MISMATCH) and the bytes of any mapFile it names. Only the ledgers after the longest cached
# prefix are replayed. Any change to any of those inputs is a different key, so a cached result can never stand in for
# a replay of different inputs; a corrupt or foreign cache file is ignored (full replay). Only the command line
# (python3 tools/atlas_state.py [--check], a fresh process running this file's own functions) uses the cache: a caller
# that imports this module (tools/atlas_progress.py patches apply_galias; tests patch functions) always gets a full
# replay. KF_REPLAY_CACHE=0 turns it off; KF_REPLAY_CACHE=<dir> moves it (default $TMPDIR/kf-replay-cache-<uid>, shared
# by every sandbox copy of the branch: the key is content, never a path).
REPLAY_CACHE_VERSION = 1
REPLAY_INPUT_ROOTS = ("tools", "scope", "decisions", "reviews", "wip", os.path.join("config", "workers"), "research", "schemas")
REPLAY_CACHE_KEEP = 256
_REPLAY_STATS = {"hit": 0, "miss": 0, "replayed": 0, "prefix": 0}


def _replay_cache_dir():
    v = os.environ.get("KF_REPLAY_CACHE", "")
    if v == "0":
        return None
    if v and v != "1":
        return v
    import tempfile
    return os.path.join(tempfile.gettempdir(), f"kf-replay-cache-{os.getuid() if hasattr(os, 'getuid') else 0}")


def _stable(v):
    """A process-independent repr (sets are sorted: their order depends on PYTHONHASHSEED)."""
    if isinstance(v, (set, frozenset)):
        return "{" + ",".join(sorted(_stable(x) for x in v)) + "}"
    if isinstance(v, (list, tuple)):
        return "[" + ",".join(_stable(x) for x in v) + "]"
    if isinstance(v, dict):
        return "{" + ",".join(f"{_stable(k)}:{_stable(x)}" for k, x in v.items()) + "}"
    return repr(v)


def _constants_digest():
    """sha256 over this module's constants (every public non-callable global but ROOT, which is a path, not content)."""
    h = hashlib.sha256()
    for k, v in sorted(vars(sys.modules[__name__]).items()):
        if k.startswith("_") or k == "ROOT" or callable(v) or type(v).__name__ == "module":
            continue
        h.update(f"{k}={_stable(v)}\n".encode())
    return h.hexdigest()


def _replay_inputs_digest():
    """sha256 over (path, sha256 of bytes) of every file under REPLAY_INPUT_ROOTS (sorted walk, __pycache__ skipped)."""
    h = hashlib.sha256()
    cut = len(os.path.join(ROOT, ""))
    for r in REPLAY_INPUT_ROOTS:
        base = P(r)
        seen = set()
        # LC-D76 r3: symlinked directories are followed (open() follows them, so the replay reads through them; a
        # sandbox may link parts of the branch), each real directory once
        for dp, dn, fn in os.walk(base, followlinks=True):
            real = os.path.realpath(dp)
            if real in seen:
                dn[:] = []
                continue
            seen.add(real)
            dn[:] = sorted(x for x in dn if x != "__pycache__")
            for f in sorted(fn):
                fp = os.path.join(dp, f)
                try:
                    with open(fp, "rb") as fh:
                        b = fh.read()
                except OSError:
                    b = b"\0UNREADABLE"
                h.update(f"{fp[cut:]}\0{len(b)}\0".encode())
                h.update(b)
    return h.hexdigest()


def _map_bytes_digest(d):
    h = hashlib.sha256()
    for k in ("aliasCovered", "globalAliasCovered"):
        b = d.get(k) if isinstance(d, dict) else None
        if isinstance(b, dict) and isinstance(b.get("mapFile"), str):
            try:
                with open(os.path.realpath(P(b["mapFile"])), "rb") as fh:
                    h.update(k.encode() + b"\0" + hashlib.sha256(fh.read()).digest())
            except (OSError, ValueError):
                h.update(k.encode() + b"\0MISSING")
    return h.hexdigest()


def _replay_chain(man, head):
    """[key after 0 entries, after 1, ...] up to the first entry whose file is missing or differs from its manifest
    sha256 (the replay must report that one itself)."""
    keys = [head]
    for ent in man["order"]:
        try:
            with open(P("ledgers", ent["file"]), "rb") as fh:
                raw = fh.read()
        except (OSError, TypeError, KeyError):
            break
        if sha(raw) != ent.get("sha256"):
            break
        try:  # only a ledger that names a mapFile can depend on one (a cheap byte test before parsing)
            md = _map_bytes_digest(json.loads(raw)) if b'"mapFile"' in raw else ""
        except ValueError:
            break
        keys.append(sha(f"{keys[-1]}|{ent['file']}|{ent['sha256']}|{ent.get('duplicateOf')}|{md}".encode()))
    return keys


def _replay_cache_load(cdir, keys):
    import pickle
    for k in range(len(keys) - 1, 0, -1):
        fp = os.path.join(cdir, keys[k] + ".pkl")
        if not os.path.exists(fp):
            continue
        try:
            with open(fp, "rb") as fh:
                blob = fh.read()
            digest, body = blob[:64].decode(), blob[64:]
            if digest != sha(body):
                continue
            snap = pickle.loads(body)
            if snap.get("key") != keys[k] or snap.get("k") != k or snap.get("version") != REPLAY_CACHE_VERSION:
                continue
            os.utime(fp)
            return k, snap
        except Exception:  # noqa: BLE001  (a corrupt or foreign cache file is ignored: full replay)
            continue
    return 0, None


def _replay_cache_save(cdir, key, k, snap):
    import pickle
    try:
        os.makedirs(cdir, mode=0o700, exist_ok=True)
        body = pickle.dumps(dict(snap, key=key, k=k, version=REPLAY_CACHE_VERSION), protocol=pickle.HIGHEST_PROTOCOL)
        tmp = os.path.join(cdir, f".{key}.{os.getpid()}.tmp")
        with open(tmp, "wb") as fh:
            fh.write(sha(body).encode() + body)
        os.replace(tmp, os.path.join(cdir, key + ".pkl"))
        files = sorted((e for e in os.scandir(cdir) if e.name.endswith(".pkl")), key=lambda e: e.stat().st_mtime)
        for e in files[:-REPLAY_CACHE_KEEP]:
            try:
                os.remove(e.path)
            except OSError:
                pass
    except OSError:
        pass


def replay(man, alias=None, galias=None, cache=False):
    """cache=True only from main() (LC-D76): see REPLAY_CACHE_VERSION."""
    _SCOPE_MEMO.clear()
    _SCOPE_MEMO["on"] = True
    try:
        return _replay(man, alias, galias, cache)
    finally:
        _SCOPE_MEMO.clear()


def _replay(man, alias=None, galias=None, cache=False):
    _INGEST_CACHE.clear()  # LC-D72j: ingest records are read afresh for every replay
    alias = {"codes": {}, "own": set()} if alias is None else alias  # LC-D66a, filled in place (see apply_alias)
    galias = {"labels": {}, "own": set()} if galias is None else galias  # LC-D69g, filled in place (see apply_galias)
    base = man["baseline"]
    admitted, history, errors, warnings = {}, [], [], []
    lean = {}   # LC-D52a: id -> ledger that lean-certified it
    lean_sha = {}  # LC-D52a: id -> payload sha256 of the certified (latest) revision
    depth = {}  # LC-D14: id -> ledger that depth-certified it (PROTOCOL section 15)
    cert = {}   # id -> who/what certified it: author, batch, payload sha, reviewer, recorder (LC-D28 checks)
    frozen = {}  # LC-D28: id -> the freeze that suspends its depth certificate
    reversed_ever = {}
    ratified = set((man.get("ratifiedReadmissions") or {}).get("ids") or [])
    count = base["combined"]
    bids = base.get("ids") or {}
    baseline_ids = set(bids.get("canonical") or []) | set(bids.get("globalResolution") or [])
    if base.get("idsAvailable") and len(baseline_ids) != base["combined"]:
        errors.append(f"BASELINE_IDS_DISAGREE: {len(baseline_ids)} ids vs combined {base['combined']}")
    excl = v1_exclusions()  # LC-D69c
    if excl is None:
        errors.append(f"LC_D69C_EXCLUSIONS_ALTERED: {'/'.join(LC_D69C_EXCLUSIONS)} is missing or differs from its pinned sha256")
    npre = d69_prefix(man["order"], errors)
    npre72 = d72_prefix(man["order"], errors)  # LC-D72
    npre73 = d74_prefix(man["order"], errors)  # LC-D74
    reg72 = d72_registry() if len(man["order"]) > min(npre72, npre73) else (None, None)
    seen_seq = {}
    # LC-D76 incremental replay (see REPLAY_CACHE_VERSION above): resume after the longest cached prefix
    cdir = _replay_cache_dir() if cache else None
    keys, start = [], 0
    if cdir:
        head_errors = list(errors)
        head = sha(json.dumps([REPLAY_CACHE_VERSION, _replay_inputs_digest(), _constants_digest(), npre, npre72, npre73,
                               base, man.get("denominators"), man.get("ratifiedReadmissions"), head_errors,
                               sys.version_info[:2]], sort_keys=True, default=str).encode())
        keys = _replay_chain(man, head)
        start, snap = _replay_cache_load(cdir, keys)
        if snap:
            (admitted, history, errors, warnings, lean, lean_sha, depth, cert, frozen, reversed_ever, count, seen_seq) = (
                snap[x] for x in ("admitted", "history", "errors", "warnings", "lean", "lean_sha", "depth", "cert", "frozen",
                                  "reversed_ever", "count", "seen_seq"))
            alias.clear()
            alias.update(snap["alias"])
            galias.clear()
            galias.update(snap["galias"])
        _REPLAY_STATS["hit" if snap else "miss"] += 1
        _REPLAY_STATS["prefix"], _REPLAY_STATS["replayed"] = start, len(man["order"]) - start
    for i, ent in enumerate(man["order"]):
        if i < start:
            continue
        raw = open(P("ledgers", ent["file"]), "rb").read()
        got = sha(raw)
        if got != ent["sha256"]:
            errors.append(f"HASH_MISMATCH {ent['file']} manifest={ent['sha256'][:12]} file={got[:12]}")
            continue
        d = json.loads(raw)
        batch76 = i >= npre73 and d.get("schema") != FREEZE_SCHEMA and not ent.get("duplicateOf") and is_batch_ledger(d)
        if batch76:  # LC-D76a: a batch ledger is all or nothing (rolled back below if any of its batches fails)
            nerr76 = len(errors)
            snap76 = copy.deepcopy((admitted, lean, lean_sha, depth, cert, frozen, reversed_ever, alias, galias))
        post = i >= npre
        d69 = is_d69(d, post)
        errors.extend(position_errors(ent["file"], d, post))
        if i >= npre72:
            errors.extend(lc_d72_errors(ent["file"], d, seen_seq, reg72))
        if i >= npre73:
            errors.extend(lc_d74_errors(ent["file"], d, reg72))
            errors.extend(lc_d76_batch_errors(ent["file"], d))  # LC-D76 batch-record form
        m72 = LEDGER_SEQ_RX.match(ent["file"])
        if m72:
            seen_seq.setdefault((m72.group(1), int(m72.group(2))), ent["file"])
        for k in ("aliasCovered", "globalAliasCovered"):
            if k in d and (d.get("schema") == FREEZE_SCHEMA or ent.get("duplicateOf")):
                errors.append(f"ALIAS_UNSUPPORTED_LEDGER {ent['file']}: {k} is recorded only in an ordinary ledger, not a freeze or duplicate ledger")
        if d.get("schema") == FREEZE_SCHEMA:
            before_depth = len(depth)
            n = apply_freeze(ent["file"], d, depth, cert, frozen, errors)
            declared_after = d.get("after") if isinstance(d.get("after"), dict) else {}
            if declared_after.get("combined") is not None and declared_after["combined"] != count:
                errors.append(f"COUNT_DISAGREES {ent['file']}: ledger says {declared_after['combined']}, replay says {count}")
            if declared_after.get("depthCertified") is not None and declared_after["depthCertified"] != len(depth):
                errors.append(f"COUNT_DISAGREES {ent['file']}: ledger says depth {declared_after['depthCertified']}, replay says {len(depth)}")
            history.append({"file": ent["file"], "before": count, "after": count, "admitted": 0, "reversed": 0,
                            "declaredAfter": declared_after.get("combined"), "depthFrozen": n,
                            "depthBefore": before_depth, "depthAfter": len(depth), "admittedIds": []})
            continue
        errors.extend(excluded_errors(ent["file"], d, excl, d69))
        adm = [x["id"] for x in d.get("admitted") or []]
        rev = [x["id"] for x in (d.get("reversed") or []) + (d.get("reversals") or [])]
        dup_in = [x for x in adm if x in admitted]
        if ent.get("duplicateOf"):
            # Same admissions recorded twice by two workers (e.g. A006). Count once; verify the sets are identical.
            prev = set(next(h for h in history if h["file"] == ent["duplicateOf"])["admittedIds"])
            if set(adm) != prev:
                errors.append(f"DUPLICATE_LEDGER_DIFFERS {ent['file']} vs {ent['duplicateOf']}")
            history.append({"file": ent["file"], "skippedAsDuplicateOf": ent["duplicateOf"], "admittedIds": adm})
            continue
        if dup_in:
            errors.append(f"DOUBLE_ADMISSION {ent['file']}: {dup_in[:5]}")
        base_dup = [x for x in adm if x in baseline_ids]
        if base_dup:
            errors.append(f"BASELINE_DUPLICATE {ent['file']}: {base_dup[:5]} are baseline records (LC-D16a)")
        missing = [x for x in rev if x not in admitted]
        if missing:
            errors.append(f"REVERSAL_OF_UNADMITTED {ent['file']}: {missing[:5]}")
        for x in d.get("admitted") or []:
            author = x.get("authorWorker")
            errors.extend(breadth_outside_errors(ent["file"], d, x, d69))
            if x.get("program") == "LC-D36":
                errors.extend(lc_d36_errors(ent["file"], d, x))
                errors.extend(lc_d68_breadth_errors(ent["file"], d, x, reversed_ever))
                if x["id"] in reversed_ever and not x.get("readmission") and x["id"] not in ratified:
                    errors.append(f"READMISSION_WITHOUT_AUTHORITY {ent['file']}: {x['id']} was reversed in {reversed_ever[x['id']]}")
                continue
            if reopen_match(x.get("authorBatch"))[1] is not None:
                errors.extend(lc_d68_gate(ent["file"], d, x))  # LC-D68f/LC-D69b: a non-LC-D36 entry in a reopened batch is refused
            rv = ((x.get("keys") or {}).get("independentReview") or {}).get("worker")
            if author and rv and rv == author:
                errors.append(f"SELF_REVIEW {ent['file']}: {x['id']} authored and reviewed by {author}")
            if author and d.get("workerName") == author:
                errors.append(f"SELF_RECORDED {ent['file']}: {x['id']} authored by {author}, recorded by {d.get('workerName')}")
            if x["id"] in reversed_ever and not x.get("readmission") and x["id"] not in ratified:
                errors.append(f"READMISSION_WITHOUT_AUTHORITY {ent['file']}: {x['id']} was reversed in {reversed_ever[x['id']]}")
        before = count
        for x in adm:
            admitted[x] = ent["file"]
        for x in rev:
            admitted.pop(x, None)
            depth.pop(x, None)
            reversed_ever[x] = ent["file"]
        lifted = []
        adm_sha = {x["id"]: x.get("authorPayloadSha256") for x in d.get("admitted") or []}
        for x in d.get("depthCertified") or []:
            author = x.get("authorWorker")
            rv = ((x.get("keys") or {}).get("depthReview") or {})
            if x["id"] not in admitted and x["id"] not in baseline_ids:
                errors.append(f"DEPTH_OF_UNADMITTED {ent['file']}: {x['id']}")
            elif x.get("program") == "LC-D36" and lc_d36_errors(ent["file"], d, x):
                errors.extend(lc_d36_errors(ent["file"], d, x))
            elif x.get("program") != "LC-D36" and lc_d68_gate(ent["file"], d, x):
                errors.extend(lc_d68_gate(ent["file"], d, x))
            elif x.get("program") != "LC-D36" and (not author or rv.get("result") != "PASS" or not rv.get("worker")):
                errors.append(f"DEPTH_WITHOUT_REVIEW {ent['file']}: {x['id']}")
            elif x.get("program") != "LC-D36" and rv["worker"] == author:
                errors.append(f"DEPTH_SELF_REVIEW {ent['file']}: {x['id']} by {author}")
            elif x.get("program") != "LC-D36" and d.get("workerName") == author:
                errors.append(f"DEPTH_SELF_RECORDED {ent['file']}: {x['id']} by {author}")
            elif x.get("depthCheck") != "DEPTH_OK":
                errors.append(f"DEPTH_CHECK_NOT_PASSED {ent['file']}: {x['id']}")
            elif x["id"] in frozen and not lift_ok(ent["file"], d, x, frozen[x["id"]], adm_sha, errors):
                pass  # stays frozen; lift_ok recorded why
            else:
                if x["id"] in frozen:
                    lifted.append(x["id"])
                    frozen.pop(x["id"])
                depth[x["id"]] = ent["file"]
                cert[x["id"]] = {"file": ent["file"], "author": author, "batch": x.get("authorBatch"),
                                 "payloadSha256": x.get("authorPayloadSha256") or adm_sha.get(x["id"]),
                                 "reviewer": rv.get("worker") or "LC-D36:" + ",".join(r.get("session", "") for r in (x.get("keys") or {}).get("depthReviews") or []),
                                 "recorder": d.get("workerName") if x.get("program") != "LC-D36" else "LC-D36:" + str(d.get("recorderSession"))}
        for x in d.get("leanCertified") or []:
            le = lean_errors(ent["file"], d, x) + (global_lean_errors(ent["file"], d, x) if d69 else [])
            sup = x.get("supersedes")
            if le:
                errors.extend(le)
            elif sup is not None:
                # A corrected revision replaces the certified one, counts once, and must name exactly what it replaces.
                prior = lean.get(x["id"])
                if not isinstance(sup, dict) or not prior:
                    errors.append(f"LEAN_SUPERSEDE_NOTHING {ent['file']}: {x['id']} is not lean-certified yet")
                elif sup.get("file") != prior or sup.get("payloadSha256") != lean_sha.get(x["id"]):
                    errors.append(f"LEAN_SUPERSEDE_MISMATCH {ent['file']}: {x['id']} must name {prior} and its payload sha256")
                elif (x.get("payload") or {}).get("sha256") == lean_sha.get(x["id"]):
                    errors.append(f"LEAN_SUPERSEDE_SAME {ent['file']}: {x['id']} revision has the same payload")
                elif not str(sup.get("reason") or "").strip():
                    errors.append(f"LEAN_SUPERSEDE_REASON {ent['file']}: {x['id']} needs a reason")
                else:
                    lean[x["id"]] = ent["file"]
                    lean_sha[x["id"]] = x["payload"]["sha256"]
            elif x["id"] in lean:
                errors.append(f"LEAN_DOUBLE {ent['file']}: {x['id']} already lean-certified in {lean[x['id']]}")
            else:
                lean[x["id"]] = ent["file"]
                lean_sha[x["id"]] = x["payload"]["sha256"]
        apply_alias(ent["file"], d, alias, lean, depth, errors)
        apply_galias(ent["file"], d, galias, admitted, lean, depth, baseline_ids, excl, errors)
        count = base["combined"] + len(admitted)
        # cross-check the ledger's own declared after-count, wherever it declares one
        b = d.get("baseline") or {}
        declared = (b.get("after") or {}).get("combined") if isinstance(b.get("after"), dict) else None
        if declared is None and isinstance(d.get("after"), dict):
            declared = d["after"].get("combined")
        if declared is not None and declared != count:
            errors.append(f"COUNT_DISAGREES {ent['file']}: ledger says {declared}, replay says {count}")
        if batch76 and any(ent["file"] in e for e in errors[nerr76:]):
            bad = sorted({e.split(" ", 1)[0] for e in errors[nerr76:] if ent["file"] in e})
            admitted, lean, lean_sha, depth, cert, frozen, reversed_ever, a76, g76 = snap76
            alias.clear()
            alias.update(a76)
            galias.clear()
            galias.update(g76)
            count = base["combined"] + len(admitted)
            errors.append(f"LC_D76_LEDGER_REFUSED {ent['file']}: a batch failed ({', '.join(bad[:6])}); one bad batch fails the "
                          "whole ledger, so nothing in it is recorded (LC-D76a)")
            adm, rev, lifted = [], [], []
        h = {"file": ent["file"], "before": before, "after": count, "admitted": len(adm),
             "reversed": len(rev), "declaredAfter": declared, "admittedIds": adm}
        if lifted:
            h["depthFreezeLifted"] = sorted(lifted)
        history.append(h)
    if os.environ.get("KF_REPLAY_STATS"):  # profiling aid: one line per replay (cache hit/miss, ledgers replayed)
        try:
            with open(os.environ["KF_REPLAY_STATS"], "a") as fh:
                fh.write(f"{'hit' if start else ('miss' if cdir else 'off')} prefix={start} replayed={len(man['order']) - start} root={ROOT}\n")
        except OSError:
            pass
    if cdir and len(keys) - 1 > start:
        k = len(keys) - 1  # the cacheable prefix (all of it unless a ledger's bytes differ from the manifest)
        # LC-D76 r3: saved only if every input still hashes to the key it was replayed under (an input rewritten while
        # the replay ran would otherwise store this result under the key of inputs it was not computed from)
        if k == len(man["order"]) and _replay_chain(man, sha(json.dumps([REPLAY_CACHE_VERSION, _replay_inputs_digest(), _constants_digest(),
                                                                       npre, npre72, npre73, base, man.get("denominators"),
                                                                       man.get("ratifiedReadmissions"), head_errors, sys.version_info[:2]],
                                                                      sort_keys=True, default=str).encode())) == keys:
            _replay_cache_save(cdir, keys[k], k, {
                "admitted": admitted, "history": history, "errors": errors, "warnings": warnings, "lean": lean,
                "lean_sha": lean_sha, "depth": depth, "cert": cert, "frozen": frozen, "reversed_ever": reversed_ever,
                "count": count, "seen_seq": seen_seq, "alias": alias, "galias": galias})
    return admitted, count, history, errors, warnings, depth, frozen, lean


def apply_freeze(fname, d, depth, cert, frozen, errors):
    """LC-D28. All-or-nothing: any failed check freezes nothing from this ledger. Returns the number frozen."""
    errs = [f"FREEZE_MALFORMED {fname}: {b}" for b in freeze_shape_errors(d)]
    w = d.get("workerName")
    ids = d.get("exactIdList") or []
    if not errs:
        for i in ids:
            if i in frozen:
                errs.append(f"FREEZE_ALREADY_FROZEN {fname}: {i} is already frozen by {frozen[i]['freezeLedger']}")
                continue
            if i not in depth:
                errs.append(f"FREEZE_OF_UNCERTIFIED {fname}: {i} is not depth-certified; nothing to freeze")
                continue
            c = cert.get(i) or {}
            if c.get("batch") != d["frozenBatch"]:
                errs.append(f"FREEZE_BATCH_MISMATCH {fname}: {i} is certified from {c.get('batch')}, not {d['frozenBatch']}")
            if c.get("payloadSha256") and c["payloadSha256"] != d["frozenPayloadSha256"]:
                errs.append(f"FREEZE_PAYLOAD_MISMATCH {fname}: {i} certified payload {c['payloadSha256'][:12]}, freeze names {d['frozenPayloadSha256'][:12]}")
            if w == c.get("author"):
                errs.append(f"FREEZE_BY_AUTHOR {fname}: {i} authored by {w}; the author may not freeze its own batch")
            if w in (c.get("reviewer"), c.get("recorder")):
                errs.append(f"FREEZE_BY_CERTIFIER {fname}: {i} was certified by {w} in {c.get('file')}; the certifier may not freeze it")
    if errs:
        errors.extend(errs)
        return 0
    fid = d.get("freezeId") or fname[:-5]
    for i in ids:
        frozen[i] = {"id": i, "freezeLedger": fid, "freezeFile": fname, "workerName": w,
                     "frozenBatch": d["frozenBatch"], "frozenPayloadSha256": d["frozenPayloadSha256"],
                     "certifiedIn": cert[i]["file"]}
        depth.pop(i)
    return len(ids)


def lift_ok(fname, d, x, fz, adm_sha, errors):
    """LC-D28 lift: newer revision of the frozen batch, different payload sha, reviewed and recorded by a non-freezer."""
    i = x["id"]
    reviewer = ((x.get("keys") or {}).get("depthReview") or {}).get("worker")
    fw = str(fz["workerName"] or "").casefold()
    gpt = fw == "chatgpt"
    for r in ((x.get("keys") or {}).get("depthReviews") or []):  # LC-D36 keys (LC-D68a review F3): every key, not only depthReview
        if not isinstance(r, dict):
            continue
        txt = " ".join(str(r.get(k) or "") for k in ("worker", "session", "model")).casefold()
        if fw and (fw in txt or (gpt and str(r.get("model") or "").casefold().startswith(("gpt", "o1", "o3", "o4", "openai")))):
            reviewer = fz["workerName"]
    if fw and fw in str(d.get("recorderSession") or "").casefold():
        reviewer = fz["workerName"]
    fb, fr = batch_rev(fz["frozenBatch"])
    nb, nr = batch_rev(x.get("authorBatch"))
    sha_new = x.get("authorPayloadSha256") or adm_sha.get(i)
    why = None
    if fz["workerName"] in (reviewer, d.get("workerName")):
        why = f"FREEZE_LIFT_BY_FREEZER {fname}: {i} frozen by {fz['workerName']}, who may not review or record its lift"
    elif nb != fb or nr is None or fr is None or nr <= fr:
        why = f"FREEZE_LIFT_NOT_NEWER {fname}: {i} frozen at {fz['frozenBatch']}; {x.get('authorBatch')} is not a newer revision of it"
    elif not sha_new:
        why = f"FREEZE_LIFT_NO_PAYLOAD_SHA {fname}: {i} lift must carry authorPayloadSha256 of the repaired payload"
    elif sha_new == fz["frozenPayloadSha256"]:
        why = f"FREEZE_LIFT_SAME_PAYLOAD {fname}: {i} re-certifies the frozen payload {sha_new[:12]}"
    if why:
        errors.append(why)
        return False
    return True


def paired(admitted, lean=(), aliased=()):
    """Paired names (scope v2). A name is covered by the first source that holds, in this fixed order, so it counts once:
    byBreadth  register status COVERED_VIA_ADMITTED_CANONICAL or its O*NET code in the replayed breadth admitted set;
    byLean     (LC-D68b) its code in the final leanCertifiedIds (a superseded revision counts once; no revision, no count);
    byAlias    (LC-D68b) its code in aliasCoveredIds as alias_holding gives them (LC-D66a: a code with its own lean or
               depth certificate history is never an alias, and an alias drops when its canonical is certified nowhere).
    Returns (register size, covered ids, {source: sorted ids})."""
    reg = json.load(open(P("scope", "CL-SCOPE-20261208-V2-r1.json")))["pairedNameRegister"]["entries"]
    lean, aliased = set(lean), set(aliased)
    by = {"byBreadth": [], "byLean": [], "byAlias": []}
    for e in reg:
        if e["status"] == "COVERED_VIA_ADMITTED_CANONICAL" or e["onetCode"] in admitted:
            by["byBreadth"].append(e["id"])
        elif e["onetCode"] in lean:
            by["byLean"].append(e["id"])
        elif e["onetCode"] in aliased:
            by["byAlias"].append(e["id"])
    by = {k: sorted(v) for k, v in by.items()}
    cov = sorted(by["byBreadth"] + by["byLean"] + by["byAlias"])
    return len(reg), cov, by


def build(cache=False):
    man = load_manifest()
    alias = {"codes": {}, "own": set()}
    galias = {"labels": {}, "own": set()}
    admitted, count, history, errors, warnings, depth, frozen, lean = replay(man, alias, galias, cache=cache)
    errors = errors + d75_errors()  # LC-D75a: the decision file names exactly the owner-ruled label
    errors = errors + d76_errors()  # LC-D76a: the batch-record decision and its cap
    aliased = alias_holding(alias, lean, depth)
    n_pairs, cov, cov_by = paired(admitted, lean, aliased)
    v1d, v2d = man["denominators"]["v1"], man["denominators"]["v2"]
    excl = v1_exclusions() or {}
    excl_ids = sorted(excl)
    bids = man["baseline"].get("ids") or {}
    baseline_ids = set(bids.get("canonical") or []) | set(bids.get("globalResolution") or [])
    onet = sum(1 for k in admitted if not k.startswith("PW-DISC-"))
    galiased = galias_holding(galias, admitted, lean, depth, baseline_ids, excl)
    q = global_queue(raw=True) or {}  # the pinned queue's own counts; LC-D75a overrides are counted beside them
    state = {
        "schema": "peopleworks.atlas.state.v1",
        "generatedBy": "tools/atlas_state.py (deterministic replay; identical output for every worker)",
        "ledgersReplayed": [h["file"] for h in history],
        "baseline": man["baseline"],
        "admittedSinceBaseline": {"total": len(admitted), "onet": onet, "global": len(admitted) - onet},
        "v1": {"covered": count, "denominator": v1d, "percent": round(100 * count / v1d, 4)},
        "v2_withPairedNames": {"covered": count + len(cov), "denominator": v2d,
                               "percent": round(100 * (count + len(cov)) / v2d, 4),
                               "pairedNamesCovered": len(cov), "pairedNamesPending": n_pairs - len(cov),
                               "pairedNamesCoveredBy": {k: len(v) for k, v in cov_by.items()},
                               "coverageRule": "LC-D68b: breadth admission, else lean-certified code (LC-D52a), else LC-D66a alias; each name once"},
        "v1_depthCertified": {"standard": "LC-D14, PROTOCOL section 15 (counts only depth-certified records)",
                              "covered": len(depth), "denominator": v1d, "percent": round(100 * len(depth) / v1d, 4),
                              "admittedDepthPending": count - len(depth),
                              "note": "baseline records (IDs in the manifest since LC-D16a) earn depth by a re-authored deep dossier; they count once, never twice"},
        "v1_leanCertified": {"standard": "LC-D52a lean dossier (tools/lean_check.py) + one independent review; separate from breadth and depth",
                             "covered": len(lean), "denominator": v1d, "percent": round(100 * len(lean) / v1d, 4),
                             "onet": sum(1 for k in lean if not k.startswith("PW-")),
                             "global": sum(1 for k in lean if k.startswith("PW-")),
                             "globalRule": "LC-D69a: a global label (PW-DISC id) counts here once its lean dossier, anchored on O*NET codes, is reviewed"},
        "v1_scopeExclusions": {"rule": "LC-D55b/LC-D69c: out of scope for business products; counted as EXCLUDED with a reason, never as open dossiers; the recorded v1 denominator is unchanged",
                               "excluded": len(excl_ids), "codes": {k: {"title": excl[k].get("title"), "followUp": excl[k].get("followUp")} for k in excl_ids}},
        "v1_inScope": {"rule": "LC-D69c: v1 without the excluded codes; a named figure beside v1, never compared with v1 without saying so",
                       "covered": count - len(set(excl_ids) & (set(admitted) | baseline_ids)), "denominator": v1d - len(excl_ids),
                       "percent": round(100 * (count - len(set(excl_ids) & (set(admitted) | baseline_ids))) / (v1d - len(excl_ids)), 4)},
        "v1_aliasCovered": {"standard": "LC-D66a alias of a no-task O*NET code to a certified sibling; not a dossier; separate from breadth, depth and lean",
                            "covered": len(aliased), "denominator": v1d, "percent": round(100 * len(aliased) / v1d, 4)},
        "v1_globalAliasCovered": {"standard": "LC-D69g alias of a global label (PW-DISC id, queue method ALIAS) to the breadth-, lean- or depth-certified O*NET code it equals or narrows; not a dossier; each label once; separate from breadth, depth, lean and v1_aliasCovered",
                                  "covered": len(galiased), "denominator": v1d, "percent": round(100 * len(galiased) / v1d, 4),
                                  "alsoInV1Breadth": sum(1 for k in galiased if k in admitted or k in baseline_ids),
                                  "additive": "NOT_ADDITIVE: a label already breadth-admitted counts in v1 too; never add this figure to v1, v1_inScope or any other figure (the queue's countsInV1AtScoping marks 439 such alias labels)",
                                  "queueAliasLabels": sum(1 for x in q.values() if x.get("method") == "ALIAS"),
                                  "queueNeedsReviewLabels": sum(1 for x in q.values() if x.get("method") == "NEEDS_REVIEW"),
                                  "queueNeedsDossierLabels": sum(1 for x in q.values() if x.get("needsDossier") is True),
                                  "ownerDossierLabels": {"rule": "LC-D75a: NEEDS_REVIEW labels of the pinned queue the owner gave their own lean dossier; never an alias",
                                                         "ids": sorted(i for i in D75_OWNER_DOSSIER if (q.get(i) or {}).get("method") == "NEEDS_REVIEW")}},
        "v1_globalIngest": ingest_summary(galiased, lean),
        "v3_withCatalogues": "NOT_COUNTED (needs D5 delta dossiers + a passing second key)",
        "checks": {"errors": errors, "warnings": warnings, "ok": not errors},
        "history": [{k: v for k, v in h.items() if k != "admittedIds"} for h in history],
        "admittedIds": sorted(admitted),
        "pairedNamesCoveredIds": sorted(cov),
        "pairedNamesCoveredIdsBySource": cov_by,
        "depthCertifiedIds": sorted(depth),
        "depthFrozen": [frozen[k] for k in sorted(frozen)],
        "leanCertifiedIds": sorted(lean),
        "aliasCoveredIds": aliased,
        "globalAliasCoveredIds": galiased,
        "limits": man["limits"],
    }
    return state


def ingest_summary(galiased, lean):
    """LC-D72j: where the 719 ingest labels stand. Report only; nothing here is a coverage figure."""
    m = ingest_mod()
    v = m.view(ROOT) if m else {}
    labs = [(b, x) for b, r in v.items() for x in r["labels"]]
    rev = [(b, x) for b, x in labs if v[b]["state"] == "REVIEWED"]
    ids = {x["id"] for _b, x in labs}
    return {"standard": "LC-D72j: global labels brought onto the branch by tools/ingest.py classification records against the pinned "
                        "ingest queue (scope/CL-GLOBAL-INGEST-D72-r1.json); classification and review count nothing: an ALIAS counts "
                        "in v1_globalAliasCovered once recorded, a NEEDS_DOSSIER label in v1_leanCertified once its lean dossier is recorded",
            "queueLabels": 719, "classified": len(labs), "reviewed": len(rev),
            "reviewedByMethod": {k: sum(1 for _b, x in rev if x["method"] == k) for k in ("ALIAS", "NEEDS_DOSSIER", "NEEDS_REVIEW")},
            "aliasRecorded": len(ids & set(galiased)), "leanCertified": len(ids & set(lean)),
            "records": sorted(v), "awaitingReview": sorted(b for b, r in v.items() if r["state"] == "CLASSIFIED"),
            "held": sorted(b for b, r in v.items() if r["state"] in ("HOLD", "OWNER"))}


def main():
    state = build(cache=__name__ == "__main__")
    out = json.dumps(state, indent=1, ensure_ascii=False) + "\n"
    path = P("state", "ATLAS-STATE.json")
    for e in state["checks"]["errors"]:
        print("ERROR", e)
    if "--check" in sys.argv:
        cur = open(path).read() if os.path.exists(path) else ""
        if cur != out:
            print("STATE_STALE: committed state/ATLAS-STATE.json differs from replay; run tools/atlas_state.py and commit")
            sys.exit(1)
    else:
        open(path, "w").write(out)
    s = state
    print(f"v1 {s['v1']['covered']}/{s['v1']['denominator']} ({s['v1']['percent']}%)  "
          f"v2 {s['v2_withPairedNames']['covered']}/{s['v2_withPairedNames']['denominator']} "
          f"({s['v2_withPairedNames']['percent']}%)  paired {s['v2_withPairedNames']['pairedNamesCovered']}/455  "
          f"depth {s['v1_depthCertified']['covered']}/{s['v1_depthCertified']['denominator']}  "
          f"lean {s['v1_leanCertified']['covered']}  "
          f"alias {s['v1_aliasCovered']['covered']}  "
          f"global-alias {s['v1_globalAliasCovered']['covered']}  "
          f"errors {len(s['checks']['errors'])}")
    sys.exit(0 if s["checks"]["ok"] else 1)


if __name__ == "__main__":
    main()
