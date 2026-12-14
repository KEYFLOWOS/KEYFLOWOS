#!/usr/bin/env python3
"""LC-D58 (owner 2026-12-14 live): the Claude / Antigravity lane split after LC-D55.

  python3 tools/lane_check.py --check            the allocation file is sound (CI and prepush)
  python3 tools/lane_check.py <lean payload>...  a Claude lean payload stays in Claude's lane (authors, before review)

--check fails when: the two workers' correction items overlap or do not cover every Section 6 item; a new-dossier code
is not an O*NET code of relevance.csv; a tier C code scores under the minimum; or any code is excluded for v1
(scope/V1-SCOPE-EXCLUSIONS.json).
A payload fails when: it claims a product image is a v1 upload (LC-D61); it is an LC-D61 correction (revision.reason
names 'LC-D61') for an occupation not in scope/CL-CORRECTION-D61-PRODUCT-IMAGE-r1.json; it is a correction revision (top-level "revision" on an occupation already in
leanCertifiedIds) whose reason does not name one of Claude's items as 'LC-D55c item (x)'; or it is a new dossier
(including a review r2/r3 of one not yet certified) for a code that is not in Claude's newDossiers list.
Prints LANE_OK or LANE_PROBLEMS with one line per problem; exit 0 / 1."""
import csv, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ALLOC = os.path.join(ROOT, "scope", "CL-LANE-ALLOCATION-20261214-r1.json")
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
    for c in nd["heldTierA"] + nd.get("tierB", []) + nd["tierC"]:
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
    if rev and d.get("occupationId") in certified and "LC-D61" in str(rev.get("reason", "")):
        if d.get("occupationId") not in d61_ids():
            return [f"LC_D61_NOT_IN_SCOPE {d.get('occupationId')}"]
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
    if d.get("occupationId") not in set(nd["heldTierA"]) | set(nd.get("tierB", [])) | set(nd["tierC"]):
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
