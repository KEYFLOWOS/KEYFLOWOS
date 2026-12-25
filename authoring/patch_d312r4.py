"""r3 -> r4 patch of batch_d312r3.py (review round 1: sonnet HOLD 2 minor; opus PASS, backlog A3-DS-40).
usage: patch_r4.py IN(batch_d312r3.py) OUT(batch_d312r4.py)"""
import sys
s = open(sys.argv[1]).read()


def rep(old, new, n=1):
    global s
    c = s.count(old)
    assert c == n, (c, old[:100])
    s = s.replace(old, new)


# ---------- names
rep('BATCH = "CL-ONET-20261224-D312-r3"', 'BATCH = "CL-ONET-20261224-D312-r4"')
rep('usage: python3 -I authoring/batch_d312r3.py $ONET <any output path ending in -r3.json>"""',
    'usage: python3 -I authoring/batch_d312r4.py $ONET <any output path ending in -r4.json>"""')
rep('"LC-D53c mechanisms; third depth revision of both codes (r3: repair after attack A2, AUDIT-A2-D312-r2; r2: after A1, AUDIT-A1-D312-r1)"',
    '"LC-D53c mechanisms; fourth depth revision of both codes (r4: repair after review round 1, REVIEW-D312-r3-reviewer-sonnet HOLD; '
    'r3: after attack A2, AUDIT-A2-D312-r2; r2: after A1, AUDIT-A1-D312-r1)"')
rep('"""CL-ONET-20261224-D312-r3: 15-1252.00', '"""CL-ONET-20261224-D312-r4: 15-1252.00')
rep('Author\nsession session_live/author-D312r3 (r2 by session_live/author-D312r2',
    'Author\nsession session_live/author-D312r4 (r3 by session_live/author-D312r3, r2 by session_live/author-D312r2')

HDR = '''What changed from r3 and why (finding -> fix): review round 1 of r3 (REVIEW-D312-r3-reviewer-sonnet.json, claude-sonnet-5-6,
 session_live/reviewer-D312-r3-sonnet: HOLD, 2 minor, AC06; REVIEW-D312-r3-reviewer-opus.json, claude-opus-5-5,
 session_live/reviewer-D312-r3-opus: PASS, backlog A3-DS-40). Nothing else is changed: ops (SD 32, DS 31), params and every other
 guard are as in r3. Every negative added rejects on the GUARD.
 - Sonnet hold 1 (minor, 15-1252.00, S-SD-19 / S-SD-20; opus probe OPUS-SD-REC-13): SD23 accepted HELD with any reason whatever the
   case state -> each HELD reason that names a recorded fact is tied to the state that justifies it: INFEASIBLE only with
   req.result=INFEASIBLE; DESIGN_RETURNED only with the current design returned (design.state=RETURNED); RELEASE_REJECTED only with
   the current release decision a rejection (release.state=REJECTED); ROLLED_BACK only when a release was installed and rolled back
   (deploy.state=ROLLED_BACK); FROZEN only with a release freeze active (freeze.active=true). STAFFING and OTHER name no recorded
   fact the engine can check: declared plainly (new KL-SD-HELD: they are the owner's statement, unchecked). Negatives
   N-R4-S-SD-19-held-rolled-back-nothing-installed, N-R4-S-SD-20-held-infeasible-after-feasible, N-R4-SD-held-design-returned-
   without-return, N-R4-SD-held-release-rejected-without-rejection, N-R4-SD-held-frozen-without-freeze. Sweep: every existing HELD
   scenario (S2, S3, S4, S11; S5/S6/S10 use OTHER/STAFFING) already meets its tie.
 - Sonnet hold 2 (minor, 15-2051.00, S-DS-19 / S-DS-20; opus probe OPUS-DS-REC-16): DS22 accepted HELD with any reason -> tied the
   same way: NOT_ADDRESSABLE only with problem.result=NOT_ADDRESSABLE; ACCESS_DENIED only when an access request exists and the
   latest one was denied (access.dataset in @access.denied: a request never made, or one still waiting or granted, never
   qualifies); VALIDATION_FAILED only when the latest validation failed (valid.result=FAILED); USE_RETURNED only with the model use
   returned (use.state=RETURNED, so the KL-DS-MODEL wording "closes HELD (USE_RETURNED)" now holds by the guard); RECOMMENDATION_
   DECLINED only when the latest recommendation was declined (rec.state=DECLINED). STAFFING and OTHER declared (new KL-DS-HELD).
   Negatives N-R4-S-DS-19-held-access-denied-never-requested, N-R4-S-DS-20-use-withdrawn-held-as-access-denied,
   N-R4-DS-held-not-addressable-when-addressable, N-R4-DS-held-validation-failed-without-failure, N-R4-DS-held-use-returned-
   without-return, N-R4-DS-held-recommendation-declined-without-decline. Sweep: S2, S4, S9 already meet their ties.
 - Opus backlog A3-DS-40 (minor, 15-2051.00: a dataset extracted after the cleaning was never cleaned and the engagement still
   closed CLOSED) -> folded in: DS08 refuses an extract once the data are cleaned (clean.done!); a dataset needed after the cleaning
   means a new engagement (KL-DS-CORE says so; a later access request may still be decided, but its data never enter this
   engagement). New positive S11 (second dataset granted after the cleaning, never extracted, engagement closed) and negative
   N-R4-A3-DS-40-extract-after-cleaning on it. A3-DS-40 as written (ACCEPT, kl-confirmed) now REJECTS at its late extract by design.
 - Replayed on r4 (tools-local/replay_r4.py, verbatim and upgraded): A1 (remapped r2), A2, A3 and both reviewers' r3 controls. Every
   REJECT control still refused; the six HELD-reason probes (S-SD-19/20, S-DS-19/20, OPUS-SD-REC-13, OPUS-DS-REC-16) now refused on
   the guard; A3-DS-40 refused at its late extract by design; no other ACCEPT control changed.
'''
rep("What changed from r2 and why (finding -> fix): attack A2", HDR + "What changed from r2 and why (finding -> fix): attack A2")

# ---------- SD23: tie every checkable HELD reason to its state
rep('''                  "$outcome=CLOSED OR deploy.state! OR deploy.state=ROLLED_BACK OR mon.result=CONFORMS AND freeze.active=false"]},''',
    '''                  "$outcome=CLOSED OR deploy.state! OR deploy.state=ROLLED_BACK OR mon.result=CONFORMS AND freeze.active=false",
                  "$reason!=INFEASIBLE OR req.result=INFEASIBLE", "$reason!=DESIGN_RETURNED OR design.state=RETURNED",
                  "$reason!=RELEASE_REJECTED OR release.state=REJECTED", "$reason!=ROLLED_BACK OR deploy.state=ROLLED_BACK",
                  "$reason!=FROZEN OR freeze.active=true"]},''')
rep('''   "conforming and no freeze, under the case owner who closes", "close record", "SSMM", None)],''',
    '''   "conforming and no freeze, under the case owner who closes; r4 (review r3): the HELD reason must match the recorded state "
   "(INFEASIBLE only after an infeasible analysis, DESIGN_RETURNED only with the design returned, RELEASE_REJECTED only with the "
   "release rejected, ROLLED_BACK only after an installed release was rolled back, FROZEN only under an active freeze; STAFFING "
   "and OTHER are the owner's statement, KL-SD-HELD)", "close record", "SSMM", None)],''')

# ---------- DS22: the same
rep('''                  "$outcome!=CLOSED OR access.pending! OR access.pending=false"]},''',
    '''                  "$outcome!=CLOSED OR access.pending! OR access.pending=false",
                  "$reason!=NOT_ADDRESSABLE OR problem.result=NOT_ADDRESSABLE", "$reason!=ACCESS_DENIED OR access.dataset in @access.denied",
                  "$reason!=VALIDATION_FAILED OR valid.result=FAILED", "$reason!=USE_RETURNED OR use.state=RETURNED",
                  "$reason!=RECOMMENDATION_DECLINED OR rec.state=DECLINED"]},''')
rep('''   "champion version (r2, A1-DS-22), the last recommendation accepted and no access request waiting; HELD needs a reason", "close record", "SSMM", None)],''',
    '''   "champion version (r2, A1-DS-22), the last recommendation accepted and no access request waiting; HELD needs a reason and, r4 "
   "(review r3), the reason must match the recorded state (NOT_ADDRESSABLE only for a problem judged not addressable, ACCESS_DENIED "
   "only when the latest access request was denied, VALIDATION_FAILED only when the latest validation failed, USE_RETURNED only "
   "with the use returned, RECOMMENDATION_DECLINED only when the latest recommendation was declined; STAFFING and OTHER are the "
   "owner's statement, KL-DS-HELD)", "close record", "SSMM", None)],''')

# ---------- DS08: no extract after the cleaning (opus backlog A3-DS-40)
rep('''  "DS08": ["$datasetId in @catalog.datasets", "$datasetId in @access.granted", "$datasetId nin @extract.sets"],''',
    '''  "DS08": ["$datasetId in @catalog.datasets", "$datasetId in @access.granted", "$datasetId nin @extract.sets", "clean.done!"],''')
rep('''   "only a catalogued dataset on the granted list; once per dataset", "data extract record", "XXEX", None),''',
    '''   "only a catalogued dataset on the granted list; once per dataset; r4 (A3-DS-40): never once the data are cleaned (a dataset "
   "needed after the cleaning is a new engagement)", "data extract record", "XXEX", None),''')

# ---------- KLs
rep('''the status report and the customer consultation are sent once."},''',
    '''the status report and the customer consultation are sent once."},
 {"id": "KL-SD-HELD", "severity": "minor", "description": "r4 (review r3, S-SD-19/20): a HELD close names its open matter, and SD23 refuses a reason the record contradicts: INFEASIBLE needs an infeasible requirements analysis, DESIGN_RETURNED the current design returned, RELEASE_REJECTED the current release decision a rejection, ROLLED_BACK an installed release rolled back, FROZEN an active release freeze. STAFFING and OTHER name no fact this record holds (who is short, or what else is open), so the engine cannot check them: they are the closing owner's statement and are recorded as such, unchecked. The reason confers no authority and moves nothing; reopening a HELD case is outside this record."},''')
rep('''Deployment of the model into production scoring is outside this record (the use decision scopes it)."},''',
    '''Deployment of the model into production scoring is outside this record (the use decision scopes it). r4 (A3-DS-40): no dataset is extracted once the data are cleaned (DS08 refuses it), so every extract of the engagement is cleaned and explored; a dataset needed after the cleaning means a new engagement (a later access request may still be decided, but its data never enter this one)."},
 {"id": "KL-DS-HELD", "severity": "minor", "description": "r4 (review r3, S-DS-19/20): a HELD close names its open matter, and DS22 refuses a reason the record contradicts: NOT_ADDRESSABLE needs the problem judged not addressable, ACCESS_DENIED the latest access request denied (a request never made, still waiting or granted never qualifies), VALIDATION_FAILED the latest validation failed, USE_RETURNED the model use returned, RECOMMENDATION_DECLINED the latest recommendation declined. STAFFING and OTHER name no fact this record holds, so the engine cannot check them: they are the closing owner's statement and are recorded as such, unchecked. The reason confers no authority and moves nothing; reopening a HELD engagement is outside this record."},''')

# ---------- DS: positive S11 and the A3-DS-40 negative
rep('''A_PREP = "S10-cleaner-handed-over-colleague-builds-third-scientist-validates-closed"  # r3 (A2-DS-01)''',
    '''A_PREP = "S10-cleaner-handed-over-colleague-builds-third-scientist-validates-closed"  # r3 (A2-DS-01)
A_LATEDATA = "S11-second-dataset-granted-after-cleaning-never-extracted-closed"  # r4 (A3-DS-40)''')
rep('''DSX["scenarios"] = [''',
    '''_a11 = timed(_a1_raw[:12] + [AREQ("hr-survey"), AAUTH("GRANTED", "hr-survey")] + _a1_raw[12:])
DSX["scenarios"] = [''')
rep('''  dict(CLOSED, **{"case.outcome": "CLOSED", "case.closedBy": "sc2"}),
  [("data stewards", "data access request"), (AL, "case owner absent"), ("management", "results presentation")]),
]''',
    '''  dict(CLOSED, **{"case.outcome": "CLOSED", "case.closedBy": "sc2"}),
  [("data stewards", "data access request"), (AL, "case owner absent"), ("management", "results presentation")]),
 (A_LATEDATA, None, None, AI, _a11,
  [(8, {"clean.done": True}), (13, {"access.granted": ["hr-core", "hr-survey"], "access.pending": False})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "extract.sets": ["hr-core"], "extract.count": 1}),
  [("data stewards", "data access request"), ("management", "results presentation")]),
]''')

rep('''an("N-R3-A2-DS-03-withdrawn-version-reapproved-after-presentation", A_LATE, a9("DS22"), {"event": AUSE("APPROVED", "al1", "al1")}, "GUARD")''',
    '''an("N-R3-A2-DS-03-withdrawn-version-reapproved-after-presentation", A_LATE, a9("DS22"), {"event": AUSE("APPROVED", "al1", "al1")}, "GUARD")
# ---- r4: review round 1 (sonnet S-DS-19/20, opus OPUS-DS-REC-16, opus backlog A3-DS-40); all reject on the guard ----
an("N-R4-S-DS-19-held-access-denied-never-requested", A_NOT, ak(A_NOT, "DS22"), {"params": {"reason": "ACCESS_DENIED"}}, "GUARD")
an("N-R4-S-DS-20-use-withdrawn-held-as-access-denied", A_LATE, a9("DS22"), {"params": {"reason": "ACCESS_DENIED"}}, "GUARD")
an("N-R4-DS-held-not-addressable-when-addressable", A_DENY, ak(A_DENY, "DS22"), {"params": {"reason": "NOT_ADDRESSABLE"}}, "GUARD")
an("N-R4-DS-held-validation-failed-without-failure", A_LATE, a9("DS22"), {"params": {"reason": "VALIDATION_FAILED"}}, "GUARD")
an("N-R4-DS-held-use-returned-without-return", A_DENY, ak(A_DENY, "DS22"), {"params": {"reason": "USE_RETURNED"}}, "GUARD")
an("N-R4-DS-held-recommendation-declined-without-decline", A_LATE, a9("DS22"), {"params": {"reason": "RECOMMENDATION_DECLINED"}}, "GUARD")
an("N-R4-A3-DS-40-extract-after-cleaning", A_LATEDATA, ak(A_LATEDATA, "DS13"), {"event": AEXTRACT("hr-survey", 5000, 9000)}, "GUARD")''')

rep('''dn("N-R3-A2-SD-02-withdrawal-after-install-under-freeze", D_EXPOSE, dk(D_EXPOSE, "SD17"), {"event": DREL("REJECTED", "em1", rej=1)}, "GUARD")''',
    '''dn("N-R3-A2-SD-02-withdrawal-after-install-under-freeze", D_EXPOSE, dk(D_EXPOSE, "SD17"), {"event": DREL("REJECTED", "em1", rej=1)}, "GUARD")
# ---- r4: review round 1 (sonnet S-SD-19/20, opus OPUS-SD-REC-13); all reject on the guard ----
dn("N-R4-S-SD-19-held-rolled-back-nothing-installed", D_REJ, len(_d2) - 1, {"params": {"reason": "ROLLED_BACK"}}, "GUARD")
dn("N-R4-S-SD-20-held-infeasible-after-feasible", D_REJ, len(_d2) - 1, {"params": {"reason": "INFEASIBLE"}}, "GUARD")
dn("N-R4-SD-held-design-returned-without-return", D_BREACH, len(_d3) - 1, {"params": {"reason": "DESIGN_RETURNED"}}, "GUARD")
dn("N-R4-SD-held-release-rejected-without-rejection", D_BREACH, len(_d3) - 1, {"params": {"reason": "RELEASE_REJECTED"}}, "GUARD")
dn("N-R4-SD-held-frozen-without-freeze", D_BREACH, len(_d3) - 1, {"params": {"reason": "FROZEN"}}, "GUARD")''')

open(sys.argv[2], "w").write(s)
print("patched", sys.argv[2])
