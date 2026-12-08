"""CL reviewer v2 (2026-12-07). Adds binding-instrument check learned from CG-REVERSAL-20261207-A001:
a gate labelled STATUTE / REGULATOR_RULE / INTL_CONVENTION must cite an official source that is not a
framework/guideline/guide/standard/voluntary code. usage: review_v2.py <pkgdir> <out.json> <payload1> <receipt1> [<payload2> <receipt2> ...]"""
import csv, json, re, sys, hashlib, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from collections import Counter, defaultdict
from urllib.parse import urlparse
PKG, OUTF = sys.argv[1], sys.argv[2]
pairs = list(zip(sys.argv[3::2], sys.argv[4::2]))
ON = f"{PKG}/onet31/sources/onet31_csv"
occ = {r["O*NET-SOC Code"]: r["Title"] for r in csv.DictReader(open(f"{ON}/occupation_data.csv", encoding="utf-8"))}
tasks = defaultdict(dict)
for r in csv.DictReader(open(f"{ON}/task_statements.csv", encoding="utf-8")): tasks[r["O*NET-SOC Code"]][r["Task ID"]] = r["Task"]
def N(t): return re.sub(r"\s+", " ", re.sub(r"[-/]", " ", (t or "").strip().lower()))
alt = defaultdict(set)
for r in csv.DictReader(open(f"{ON}/job_titles.csv", encoding="utf-8")):
    for k in (r["Job Title"], r.get("Short Title") or ""):
        if k.strip(): alt[N(k)].add(r["O*NET-SOC Code"])
for c, t in occ.items(): alt[N(t)].add(c)
from gatecheck import GOVRX, REGULATORS, INTERGOV, GUIDANCE, BINDING_HINT, CONTROLLED, host, official
LEGAL = {"STATUTE", "REGULATOR_RULE", "INTL_CONVENTION"}
H = lambda b: hashlib.sha256(b).hexdigest()
out = {"batches": [], "records": []}
for pf, rf in pairs:
    raw = open(pf, "rb").read(); p = json.loads(raw); rc = json.load(open(rf))
    psha = H(raw)
    bok = psha == rc.get("payloadSha256") and len(raw) == rc.get("payloadBytes", len(raw))
    recs = p.get("records") or []
    ids = [r.get("discoveryId") or r.get("occupationId") for r in recs]
    idok = ids == (rc.get("exactIdList") or p.get("exactIdList") or p.get("ids") or ids)
    out["batches"].append({"batchId": p.get("batchId"), "payloadSha256": psha, "hashMatchesReceipt": bok, "idListMatches": idok, "count": len(recs)})
    for r in recs:
        f, hold = [], []
        if "occupationId" in r:  # O*NET canonical dossier (ChatGPT / Claude schema)
            c = r["occupationId"]
            if c not in occ: hold.append("NOT_IN_ONET31")
            elif occ[c] != r.get("title"): hold.append("TITLE_MISMATCH")
            off = set(tasks[c]); prov = {str(t["id"]) for t in r["provenance"]["taskRows"]}
            cov = Counter(str(t) for g in r["dutyGroups"] for t in g["sourceTaskIds"])
            if prov != off: hold.append("PROVENANCE_NE_OFFICIAL")
            if set(cov) != off: hold.append("DUTY_COVERAGE_NE_OFFICIAL")
            if any(v > 1 for v in cov.values()): f.append("TASK_IN_MULTIPLE_GROUPS")
            for g in r["dutyGroups"]:
                if not (g.get("workflow") and g.get("capabilityContract") and g.get("acceptanceCases")): hold.append("GROUP_INCOMPLETE")
                if str((g.get("capabilityContract") or {}).get("nativeOwner", "UNVERIFIED")).upper().startswith("UNVERIFIED") is False: hold.append("NATIVE_OWNER_CLAIMED")
            if any(r.get(k) for k in ("employerValidated", "codeReady", "implemented")): hold.append("PREMATURE_ATTAINMENT")
            lane, title, canon = "ONET31", r.get("title"), c
        else:  # PW-DISC global dossier (Antigravity schema)
            cw = r.get("crosswalk") or {}; canon = cw.get("canonicalCandidate"); title = r.get("title"); lane = "GLOBAL_V1"
            if canon not in occ: hold.append("CANONICAL_NOT_IN_ONET31")
            elif (cw.get("canonicalTitle") or "").strip() != occ[canon]: hold.append("CANONICAL_TITLE_MISMATCH")
            tids = [str(t) for t in (cw.get("sourceTaskIds") or [])]
            allowed = {canon, *[s if isinstance(s, str) else s.get("code", "") for s in (cw.get("relatedSecondaryCandidates") or [])]}
            if not tids and not cw.get("canonicalTitleOnlyInOnet31"): hold.append("NO_SOURCE_TASK_IDS")
            bad = [t for t in tids if t not in {k for c2 in allowed for k in tasks.get(c2, {})}]
            borrowed = {str(t) for t in (cw.get("borrowedRelatedAnchorTaskIds") or [])}
            bad = [t for t in bad if t not in borrowed]
            if bad: hold.append("TASK_ID_NOT_OWNED:" + ",".join(bad))
            if cw.get("semanticRelation") not in CONTROLLED: hold.append("RELATION_NOT_CONTROLLED")
            codes = alt.get(N(title), set())
            if codes and canon not in codes: hold.append("ONET_TITLE_UNDER_OTHER_CODE:" + ",".join(sorted(codes)))
            for s in r.get("sources") or []:
                if "onetonline" in host(s.get("url")) and s.get("verbatim") is not False: f.append("ONET_TEXT_NOT_MARKED_PARAPHRASE")
            for w in r.get("workflow") or []:
                ab = w.get("authorityBasis"); u = w.get("authorityBasisSourceUrl") or ""
                if not ab: hold.append("NO_AUTHORITY_BASIS"); continue
                if ab in LEGAL:
                    if not official(u): hold.append(f"LEGAL_LABEL_NONOFFICIAL_SOURCE:{host(u)}")
                    elif GUIDANCE.search(u) or GUIDANCE.search(w.get("authorityBasisNote") or ""): hold.append(f"LEGAL_LABEL_ON_GUIDANCE:{u}")
                    elif not BINDING_HINT.search(u): f.append(f"LEGAL_INSTRUMENT_NOT_NAMED_IN_URL:{u}")
            if (r.get("capabilityContract") or {}).get("nativeOwner") != "UNVERIFIED_UNTIL_EVIDENCE": hold.append("NATIVE_OWNER_CLAIMED")
        out["records"].append({"id": r.get("discoveryId") or r.get("occupationId"), "title": title, "lane": lane, "canonical": canon,
                               "canonicalTitle": occ.get(canon), "batchId": p.get("batchId"), "payloadSha256": psha,
                               "batchHashOk": bok and idok, "hold": sorted(set(hold)), "flags": sorted(set(f)),
                               "mechanicalPass": bok and idok and not hold})
json.dump(out, open(OUTF, "w"), indent=1)
print(out["batches"])
rs = out["records"]; print("records", len(rs), "pass", sum(r["mechanicalPass"] for r in rs))
print(Counter(h.split(":")[0] for r in rs for h in r["hold"]).most_common())
print(Counter(x.split(":")[0] for r in rs for x in r["flags"]).most_common())
