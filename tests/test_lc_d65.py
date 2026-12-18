import json, os, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)


def test_d65_decision_recorded():
    d = json.load(open(os.path.join(ROOT, "decisions", "CL-OWNER-DECISION-20261218-D65-r1.json")))
    assert d["alias"] == "LC-D65" and d["ownerAnswers"][0]["verbatim"].startswith("Can you please keep completing dossiers")


def test_allocation_r2_is_used_and_clean():
    import tools.lane_check as lc
    assert lc.ALLOC.endswith("-r2.json") or int(lc.ALLOC.rsplit("-r", 1)[1].split(".")[0]) >= 2
    a = lc.load()
    assert lc.check_alloc(a) == []
    nd = a["newDossiers"]["Claude"]
    assert nd["order"][-1] == "tierCAll" and len(nd["tierCAll"]) > 0


def test_tier_c_all_code_accepted_and_foreign_code_refused():
    import tools.lane_check as lc
    a = lc.load()
    code = a["newDossiers"]["Claude"]["tierCAll"][0]
    lane = set().union(*[set(v) for k, v in a["newDossiers"]["Claude"].items() if isinstance(v, list)])
    assert code in lane and "99-9999.99" not in lane
