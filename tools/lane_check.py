#!/usr/bin/env python3
"""LC-D58 (owner 2026-12-14 live): the Claude / Antigravity lane split after LC-D55.

  python3 tools/lane_check.py --check            the allocation file is sound (CI and prepush)
  python3 tools/lane_check.py <lean payload>...  a Claude lean payload stays in Claude's lane (authors, before review)

--check fails when: the two workers' correction items overlap or do not cover every Section 6 item; a new-dossier code
is not an O*NET code of relevance.csv; a tier C code scores under the minimum; or any code is excluded for v1
(scope/V1-SCOPE-EXCLUSIONS.json).
A payload fails when: it claims a product image is a v1 upload (LC-D61); it is an LC-D61 correction (revision.reason
names 'LC-D61') for an occupation not in scope/CL-CORRECTION-D61-PRODUCT-IMAGE-r1.json; it is a correction revision (top-level "revision" on an occupation already in
leanCertifiedIds) whose reason does not name one of Claude's items as 'LC-D55c item (x)'; it says a gated module is
reachable under More unconditionally (LC-D62c); it rates a row covered or partial on an LC-D57 engine file without citing a v1
page (LC-D62a); it is an LC-D62 correction outside scope/CL-CORRECTION-D62-MORE-r1.json and scope/CL-RECHECK-D62-ENGINES-r1.json;
or it is a new dossier
(including a review r2/r3 of one not yet certified) for a code that is not in Claude's newDossiers list.
Prints LANE_OK or LANE_PROBLEMS with one line per problem; exit 0 / 1."""
import csv, glob, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ALLOC_REVS = sorted(glob.glob(os.path.join(ROOT, "scope", "CL-LANE-ALLOCATION-*-r*.json")),
                    key=lambda f: int(re.search(r"-r(\d+)\.json$", f).group(1)))
ALLOC = ALLOC_REVS[-1]  # newest revision (LC-D65: r2 adds tierCAll)
ITEMS = set("abcdefghijklmno") | {"A185"}
ITEM_RE = re.compile(r"LC-D55c item \(([a-o]|A185)\)")


def load():
    return json.load(open(ALLOC))


def check_alloc(a):
    p = []
    ci = a["correctionItems"]
    ag, cl = set(ci["Antigravity"]), set(ci["Claude"])
    if ag & cl:
        p.append(f"CORRECTION_OVERLAP {sorted(ag & cl)}")
    if (ag | cl) != ITEMS:
        p.append(f"CORRECTION_NOT_COVERED missing={sorted(ITEMS - ag - cl)} unknown={sorted((ag | cl) - ITEMS)}")
    rows = {r["code"]: r for r in csv.DictReader(open(os.path.join(ROOT, "research/RP-DOSSIER-PURPOSE/relevance.csv")))
            if r["universe"] == "ONET"}
    excl = json.load(open(os.path.join(ROOT, "scope/V1-SCOPE-EXCLUSIONS.json")))["excludedOccupations"]
    nd = a["newDossiers"]["Claude"]
    for c in nd["heldTierA"] + nd.get("tierB", []) + nd["tierC"] + nd.get("tierCAll", []):
        if c not in rows:
            p.append(f"NOT_ONET_RELEVANCE {c}")
        if c in excl:
            p.append(f"EXCLUDED_V1 {c}")
    for c in nd.get("tierB", []):  # LC-D60
        r = rows.get(c)
        if r and r["tier"] != "B":
            p.append(f"TIER_B_WRONG_TIER {c} tier={r['tier']}")
    if set(nd.get("tierB", [])) & set(nd["tierC"]):
        p.append("TIER_B_C_OVERLAP")
    for c in nd["tierC"]:
        r = rows.get(c)
        if r and (r["tier"] != "C" or float(r["score"]) < nd["tierCScoreMin"]):
            p.append(f"TIER_C_BELOW_MIN {c} tier={r['tier']} score={r['score']}")
    if len(set(nd["tierC"])) != len(nd["tierC"]):
        p.append("TIER_C_DUPLICATE")
    tca = nd.get("tierCAll", [])  # LC-D65
    if len(set(tca)) != len(tca):
        p.append("TIER_C_ALL_DUPLICATE")
    if set(tca) & (set(nd["heldTierA"]) | set(nd.get("tierB", [])) | set(nd["tierC"])):
        p.append("TIER_C_ALL_OVERLAP")
    for c in tca:
        r = rows.get(c)
        if r and r["tier"] != "C":
            p.append(f"TIER_C_ALL_WRONG_TIER {c} tier={r['tier']}")
    return p


def certified_ids():
    s = json.load(open(os.path.join(ROOT, "state", "ATLAS-STATE.json")))
    return set(s.get("leanCertifiedIds") or [])


D61 = os.path.join(ROOT, "scope", "CL-CORRECTION-D61-PRODUCT-IMAGE-r1.json")
# LC-D61 (owner 2026-12-14 live): a v1 product image is an https link, never an upload.
PRODUCT_IMAGE_UPLOAD = re.compile(r"product image[^.\"]{0,60}upload|upload[^.\"]{0,120}product image", re.I)


SKIP_KEYS = {"revision", "notes", "timing", "holdReview", "priorReview", "scanNotes", "reviewRepair", "checks"}
NEGATION = re.compile(r"product images? (is|are) (not|never)|not (an? |be )?upload|refus\w*|https (image )?link|link only|\bfalse\b|\bneither\b|\bnor\b|cannot (be )?upload|no product image", re.I)


def product_image_claims(d):
    """Sentences in the dossier's claim fields that say a product image is uploaded, skipping revision/notes/timing
    text and sentences that negate the claim."""
    out = []

    def walk(x, key=""):
        if key in SKIP_KEYS:
            return
        if isinstance(x, dict):
            for k, v in x.items():
                walk(v, k)
        elif isinstance(x, list):
            for v in x:
                walk(v, key)
        elif isinstance(x, str):
            for s in re.split(r"(?<=[.;])\s+", x):
                if PRODUCT_IMAGE_UPLOAD.search(s) and not NEGATION.search(s):
                    out.append(s.strip()[:160])
    walk(d)
    return out


D62_MORE = os.path.join(ROOT, "scope", "CL-CORRECTION-D62-MORE-r1.json")
# LC-D63 (owner 2026-12-17 live): consistency pass; a correction whose reason names 'LC-D63 item (n)' must be for an
# occupation listed in this scope file, under an item the scope file defines.
D63_REVS = sorted(glob.glob(os.path.join(ROOT, "scope", "CL-CORRECTION-D63-CONSISTENCY-r*.json")),
                  key=lambda f: int(re.search(r"-r(\d+)\.json$", f).group(1)))
D63 = D63_REVS[-1] if D63_REVS else os.path.join(ROOT, "scope", "CL-CORRECTION-D63-CONSISTENCY-r1.json")  # newest revision
D63_RE = re.compile(r"LC-D63 item \(([0-9a-z]+)\)")
# LC-D66b (owner 2026-12-22 live): correction pass; a correction whose reason names 'LC-D66b item (Cnn)' must be for an
# occupation the reviewed plan (scope/CL-CORRECTION-D66B-r<n>.json, newest) batches, under an item planned for it.
D66B_REVS = sorted(glob.glob(os.path.join(ROOT, "scope", "CL-CORRECTION-D66B-r*.json")),
                   key=lambda f: int(re.search(r"-r(\d+)\.json$", f).group(1)))
D66B = D66B_REVS[-1] if D66B_REVS else os.path.join(ROOT, "scope", "CL-CORRECTION-D66B-r1.json")
D66B_RE = re.compile(r"LC-D66b item \(([A-Z0-9a-z]+)\)")
D62_ENGINES = os.path.join(ROOT, "scope", "CL-RECHECK-D62-ENGINES-r1.json")
# LC-D62c (owner 2026-12-15 live): a deferred module is under More only when its dormant flag is on or the business
# already used it (use-app-layout.ts:218-226); never write that it is reachable under More unconditionally.
MORE_UNCONDITIONAL = re.compile(r"reachable (?:today )?under More(?! only)", re.I)
MORE_CONDITION = re.compile(r"only when|dormant|already used", re.I)
# LC-D62a (owner 2026-12-15 live): the LC-D57 engines of PRs #615/#616 count, but only where a v1 page reaches them.
ENGINE_PATH = re.compile(r"packages/shared/src/capabilities/|apps/server/src/(?:core|modules)/capabilities/")
V1_PAGE_PATH = re.compile(r"apps/web/src/app/")


def text_claims(d, pattern, unless=None):
    out = []

    def walk(x, key=""):
        if key in SKIP_KEYS:
            return
        if isinstance(x, dict):
            for k, v in x.items():
                walk(v, k)
        elif isinstance(x, list):
            for v in x:
                walk(v, key)
        elif isinstance(x, str):
            for s in re.split(r"(?<=[.;])\s+", x):
                if pattern.search(s) and not (unless and unless.search(s)):
                    out.append(s.strip()[:160])
    walk(d)
    return out


def engine_rows_without_page(d):
    """Covered or partial rows that cite an LC-D57 engine file but no v1 page (LC-D62a)."""
    out = []
    for r in d.get("productGaps") or []:
        if not isinstance(r, dict) or r.get("status") not in ("covered", "partial"):
            continue
        t = json.dumps(r)
        if ENGINE_PATH.search(t) and not V1_PAGE_PATH.search(t):
            out.append(str(r.get("duty")))
    return out


def scope_ids(path):
    if not os.path.exists(path):
        return set()
    return {o["id"] for o in json.load(open(path)).get("occupations", [])}


def d61_ids():
    if not os.path.exists(D61):
        return set()
    s = json.load(open(D61))
    return {o["id"] for o in s.get("occupations", [])} | {o["id"] for o in s.get("toCheck", [])}


def check_payload(a, path, certified=None):
    d = json.load(open(path))
    rev = d.get("revision")
    if certified is None:
        certified = certified_ids()
    claims = product_image_claims(d)
    if claims:
        return [f"LC_D61_PRODUCT_IMAGE_UPLOAD: a v1 product image is an https link only (use-products.ts:384-387): {claims[0]}"]
    more = text_claims(d, MORE_UNCONDITIONAL, MORE_CONDITION)
    if more:
        return [f"LC_D62_MORE_UNCONDITIONAL: under More only when its dormant flag is on or the business already used the module (use-app-layout.ts:218-226): {more[0]}"]
    eng = engine_rows_without_page(d)
    if eng:
        return [f"LC_D62_ENGINE_WITHOUT_V1_PAGE: an LC-D57 engine counts only where a v1 page reaches it; cite the page (row {eng[0]})"]
    reason = str((rev or {}).get("reason", ""))
    if rev and d.get("occupationId") in certified and ("LC-D61" in reason or "LC-D62" in reason):
        occ = d.get("occupationId")
        if "LC-D61" in reason and occ not in d61_ids() and occ not in scope_ids(D62_MORE):
            return [f"LC_D61_NOT_IN_SCOPE {occ}"]
        if "LC-D62" in reason and "LC-D61" not in reason and occ not in scope_ids(D62_MORE) | scope_ids(D62_ENGINES):
            return [f"LC_D62_NOT_IN_SCOPE {occ}"]
        return []
    if rev and d.get("occupationId") in certified and "LC-D63" in reason:
        occ = d.get("occupationId")
        if not os.path.exists(D63):
            return ["LC_D63_NO_SCOPE: no scope/CL-CORRECTION-D63-CONSISTENCY-r<n>.json"]
        sc = json.load(open(D63))
        items = {str(k) for k in sc.get("items", {})}
        found = D63_RE.findall(reason)
        if not found:
            return ["LC_D63_NAMES_NO_ITEM: revision.reason must name 'LC-D63 item (n)'"]
        bad = [x for x in found if x not in items]
        if bad:
            return [f"LC_D63_UNKNOWN_ITEM {bad}"]
        if occ not in scope_ids(D63):
            return [f"LC_D63_NOT_IN_SCOPE {occ}"]
        return []
    if rev and d.get("occupationId") in certified and "LC-D66b" in reason:
        occ = d.get("occupationId")
        if not os.path.exists(D66B):
            return ["LC_D66B_NO_SCOPE: no scope/CL-CORRECTION-D66B-r<n>.json"]
        sc = json.load(open(D66B))
        items = {str(i.get("id")) for i in sc.get("items", [])}
        found = D66B_RE.findall(reason)
        if not found:
            return ["LC_D66B_NAMES_NO_ITEM: revision.reason must name 'LC-D66b item (Cnn)'"]
        if len(re.findall(r"item \(", reason)) != len(found):
            return ["LC_D66B_OTHER_ITEM: every 'item (x)' in an LC-D66b reason must be written 'LC-D66b item (Cnn)'"]
        bad = [x for x in found if x not in items]
        if bad:
            return [f"LC_D66B_UNKNOWN_ITEM {bad}"]
        planned = {}
        for b in sc.get("batches", []):
            for x in b.get("dossiers", []):
                planned.setdefault(x.get("occupationId"), set()).update(x.get("items", []))
        if occ not in planned:
            return [f"LC_D66B_NOT_IN_SCOPE {occ}"]
        if not set(found) <= planned[occ]:
            return [f"LC_D66B_ITEM_NOT_PLANNED_FOR {occ} {sorted(set(found) - planned[occ])}"]
        return []
    # A revision of an already-certified dossier is an LC-D55c correction. A review r2/r3 of a dossier that is not
    # certified yet also carries "revision", but it is still a new dossier and falls to the code rule below.
    if rev and d.get("occupationId") in certified:
        m = ITEM_RE.search(str(rev.get("reason", "")))
        if not m:
            return ["REVISION_NAMES_NO_ITEM: revision.reason must name 'LC-D55c item (x)'"]
        if m.group(1) not in a["correctionItems"]["Claude"]:
            return [f"ITEM_NOT_CLAUDE_LANE ({m.group(1)})"]
        return []
    nd = a["newDossiers"]["Claude"]
    if d.get("occupationId") not in set(nd["heldTierA"]) | set(nd.get("tierB", [])) | set(nd["tierC"]) | set(nd.get("tierCAll", [])):
        return [f"CODE_NOT_CLAUDE_LANE {d.get('occupationId')}"]
    return []


def main(argv):
    a = load()
    probs = check_alloc(a)
    if argv and argv[0] != "--check":
        for f in argv:
            probs += [f"{os.path.basename(f)}: {x}" for x in check_payload(a, f)]
    if probs:
        print("LANE_PROBLEMS")
        print("\n".join(probs))
        return 1
    print("LANE_OK")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
