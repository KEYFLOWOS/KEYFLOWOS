import sys
p = sys.argv[1]
s = open(p).read()
def rep(old, new, n=1):
    global s
    c = s.count(old)
    assert c == n, (c, old[:80])
    s = s.replace(old, new)

# ---------- names
rep('BATCH = "CL-ONET-20261224-D312-r2"', 'BATCH = "CL-ONET-20261224-D312-r3"')
rep('usage: python3 -I authoring/batch_d312r2.py $ONET <any output path ending in -r2.json>"""',
    'usage: python3 -I authoring/batch_d312r3.py $ONET <any output path ending in -r3.json>"""')
rep('"LC-D53c mechanisms; second depth revision of both codes (r2: repair after attack A1, AUDIT-A1-D312-r1)"',
    '"LC-D53c mechanisms; third depth revision of both codes (r3: repair after attack A2, AUDIT-A2-D312-r2; r2: after A1, AUDIT-A1-D312-r1)"')

# ---------- SD: A2-SD-01 CLOSED needs a report of the installed revision with installed=true
rep('"$outcome!=CLOSED OR report.revision=@deploy.rev",',
    '"$outcome!=CLOSED OR report.revision=@deploy.rev", "$outcome!=CLOSED OR report.installed=true",')
rep('conforming on that revision, a status report of the installed revision, the customer consulted',
    'conforming on that revision, a status report of the installed revision that reports it installed (r3, A2-SD-01: a report sent '
    'before the installation never satisfies it), the customer consulted')
# ---------- SD: A2-SD-02 a freeze never blocks a rejection (approval withdrawal)
rep('"SD14": SMGR + [SNOSTOP, "freeze.active=false", "accept.rev=@change.revision"',
    '"SD14": SMGR + [SNOSTOP, "freeze.active=false OR $decision=REJECTED", "accept.rev=@change.revision"')
rep('"a rostered, present, unsuspended, unconflicted manager; no active emergency and no release freeze; only a revision that passed "',
    '"a rostered, present, unsuspended, unconflicted manager; no active emergency; no release freeze for an approval (r3, A2-SD-02: a "\n'
    '   "freeze never blocks a rejection, so an approval can be withdrawn while the freeze is up); only a revision that passed "')
rep('"release freeze raised on a security incident, data exposure, vulnerable dependency or outage: no release decision or installation until it is lifted"',
    '"release freeze raised on a security incident, data exposure, vulnerable dependency or outage: no release approval or installation until it is lifted"')
rep('it blocks the release decision and the installation and allows a rollback of an installed release; only a manager lifts it (SD19, signed).',
    'it blocks a release approval and the installation, never a rejection: r3 (A2-SD-02) an approved, uninstalled revision can be '
    'rejected (approval withdrawn) while the freeze is up and fixed in a new revision, whose approval waits for the lift; it allows a '
    'rollback of an installed release; only a manager lifts it (SD19, signed).')

# ---------- DS: A2-DS-01 data preparation joins the builders
for op, post in [("DS04", '"access.count+=1", "access.requestedBy:=$actor"]'),
                 ("DS06", '["sample.design:=$design", "sample.n:=$n", "sample.method:=$method"]'),
                 ("DS07", '["survey.ref:=$instrumentRef", "survey.items:=$items", "survey.mode:=$mode"]'),
                 ("DS09", '"clean.dropped:=$dropped", "clean.ref:=$rulesRef"]'),
                 ("DS10", '"explore.factors:=$factors", "explore.confounders:=$confounders"]')]:
    rep(post, post[:-1] + ', "model.builders<<$actor"]')
rep('"the case owner; once; only cleaned data", "exploratory analysis note"',
    '"the case owner; once; only cleaned data; r3 (A2-DS-01): the explorer, who judged leakage, joins the model builders", "exploratory analysis note"')
rep('"extracted rows less the rows kept", "cleaning log"',
    '"extracted rows less the rows kept; r3 (A2-DS-01): the cleaner joins the model builders", "cleaning log"')
rep('"the case owner; once; only an addressable problem; CENSUS exactly',
    '"the case owner; once; only an addressable problem; r3 (A2-DS-01): the sampler joins the model builders; CENSUS exactly')
rep('"the case owner; once; only after the sampling plan", "survey instrument"',
    '"the case owner; once; only after the sampling plan; r3 (A2-DS-01): the designer joins the model builders", "survey instrument"')
rep('one denied in this engagement; a dataset on the personal-data list only de-identified; message only to the data stewards",',
    'one denied in this engagement; a dataset on the personal-data list only de-identified; r3 (A2-DS-01): the requester joins the "\n'
    '   "model builders; message only to the data stewards",')
rep('"(A1-DS-20), never one of the engagement\'s model builders (code, features, training, champion choice), also after a hand-over; "',
    '"(A1-DS-20) and r3 (A2-DS-01), never one of the engagement\'s model builders (data request, sampling, survey, cleaning, "\n'
    '   "exploration and leakage judgement, code, features, training, champion choice), also after a hand-over; "')

# ---------- DS: A2-DS-03 approval withdrawable after the presentation
rep('UNAPPROVE = "use.state=APPROVED AND use.version=@champion.version AND $decision=RETURNED AND present.done!"  # r2 (A1-DS-23)',
    'UNAPPROVE = "use.state=APPROVED AND use.version=@champion.version AND $decision=RETURNED"  # r2 (A1-DS-23); r3 (A2-DS-03) also after the presentation')
rep('"champion can be withdrawn (RETURNED) before the presentation; after a return',
    '"champion can be withdrawn (RETURNED), r3 (A2-DS-03) also after the presentation or an accepted recommendation (leakage or "\n'
    '   "unfairness found late): a pending recommendation can then only be declined and the engagement closes HELD; after a return')
rep('"DS20": AOWN + ["present.done=true", ', '"DS20": AOWN + ["present.done=true", "use.state=APPROVED", "use.version=@champion.version", ')
rep('"DS21": ASPN + [ANOSTOP, "rec.state=PENDING",', '"DS21": ASPN + [ANOSTOP, "rec.state=PENDING", "$decision=DECLINED OR use.state=APPROVED",')
rep('"the case owner; only after the presentation; one recommendation waiting at a time;',
    '"the case owner; only after the presentation and while the use approval of the current champion stands (r3); one recommendation waiting at a time;')
rep('"a rostered, present, unsuspended, unconflicted sponsor; no active emergency; only a waiting recommendation; ACCEPTED only within "',
    '"a rostered, present, unsuspended, unconflicted sponsor; no active emergency; only a waiting recommendation; ACCEPTED only while "\n'
    '   "the model use approval stands (r3, A2-DS-03) and within "')
rep('the lead may withdraw an approval before the presentation, after which a new champion needs its own validation and approval;',
    'the lead may withdraw an approval before the presentation, after which a new champion needs its own validation and approval; '
    'r3 (A2-DS-01): data preparation (access request, sampling, survey, cleaning, exploration with its leakage judgement) also makes a '
    'scientist a builder; r3 (A2-DS-03): the lead may also withdraw the approval after the presentation or an accepted recommendation '
    '(leakage or unfairness found late): no recommendation can then be made or accepted, the CLOSED close is refused and the engagement '
    'closes HELD (USE_RETURNED); because the champion is never swapped after the presentation, a reformulated model is a new engagement;')

# ---------- new SD scenarios
rep('D_EXPOSE = "S11-installed-data-exposure-freeze-rolled-back-held"  # r2 (A1-SD-23)',
    'D_EXPOSE = "S11-installed-data-exposure-freeze-rolled-back-held"  # r2 (A1-SD-23)\n'
    'D_WDFRZ = "S12-release-approved-freeze-approval-withdrawn-under-freeze-fixed-lifted-released-installed-closed"  # r3 (A2-SD-02)\n'
    'D_PREREP = "S13-status-reported-before-installation-installed-reported-installed-closed"  # r3 (A2-SD-01)')
rep('_d11 = timed(_d_head + [DCODE(), DCI(), DREVIEW(), DACCEPT(), DREL(), DINSTALL(610), DFREEZE("DATA_EXPOSURE"), DROLL(), DCLOSE("HELD", "FROZEN")])',
    '_d11 = timed(_d_head + [DCODE(), DCI(), DREVIEW(), DACCEPT(), DREL(), DINSTALL(610), DFREEZE("DATA_EXPOSURE"), DROLL(), DCLOSE("HELD", "FROZEN")])\n'
    '_d12 = timed(_d_head + [DCODE(), DCI(), DREVIEW(), DACCEPT(), DREL(), DFREEZE("DEPENDENCY_VULNERABILITY"), DREL("REJECTED", "em1", rej=1),\n'
    '                        DCODE("c-7a9b", "FIX"), DCI(ref="c-7a9b"), DREVIEW(), DACCEPT(), DLIFT(), DREL("APPROVED", "em1", "em1"), DINSTALL(610),\n'
    '                        DMON(ref="c-7a9b"), DREPORT(2), DCONSULT(), DTRAIN(), DCLOSE()])\n'
    '_d13 = timed(_d_head + [DCODE(), DCI(), DREVIEW(), DACCEPT(), DREL(), DREPORT(1, False), DINSTALL(610), DMON(), DCONSULT(), DTRAIN(),\n'
    '                        DREPORT(1, True), DCLOSE()])')
rep('''  dict(CLOSED, **{"case.outcome": "HELD", "case.heldReason": "FROZEN", "deploy.state": "ROLLED_BACK"}), []),
]''', '''  dict(CLOSED, **{"case.outcome": "HELD", "case.heldReason": "FROZEN", "deploy.state": "ROLLED_BACK"}), []),
 (D_WDFRZ, None, None, SI, _d12,
  [(13, {"release.state": "APPROVED", "release.rev": 1}), (14, {"freeze.active": True}),
   (15, {"release.state": "REJECTED", "release.decider": "em1", "release.rejectedRevs": [0, 1], "freeze.active": True}),
   (19, {"accept.result": "PASSED", "accept.rev": 2, "freeze.active": True}), (20, {"freeze.active": False, "freeze.liftedBy": "em1"}),
   (21, {"release.state": "APPROVED", "release.rev": 2}), (22, {"deploy.state": "INSTALLED", "deploy.rev": 2, "deploy.ref": "c-7a9b"})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "report.revision": 2, "report.installed": True}),
  [("project manager", "project status"), ("cu1", "customer consultation")]),
 (D_PREREP, None, None, SI, _d13,
  [(14, {"report.revision": 1, "report.installed": False}), (15, {"deploy.state": "INSTALLED"}), (16, {"mon.result": "CONFORMS"}),
   (19, {"report.revision": 1, "report.installed": True})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "report.installed": True}),
  [("project manager", "project status"), ("cu1", "customer consultation")]),
]''')
# ---------- SD r3 negatives
rep('''dn("N-R2-A1-SD-24-withdrawn-revision-installed", D_WITHDRAW, d9("SD10", 1), {"event": DINSTALL(610)}, "GUARD")''',
'''dn("N-R2-A1-SD-24-withdrawn-revision-installed", D_WITHDRAW, d9("SD10", 1), {"event": DINSTALL(610)}, "GUARD")
# ---- r3: one negative (at least) named after each A2 control; all reject on the guard ----
d12 = lambda op, n=0: dk(D_WDFRZ, op, n)
d13 = lambda op, n=0: dk(D_PREREP, op, n)
dn("N-R3-A2-SD-01-close-on-not-installed-report", D_PREREP, d13("SD20", 1), {"event": DCLOSE()}, "GUARD")
dn("N-R3-A2-SD-01-close-on-not-installed-report-after-monitoring", D_PREREP, d13("SD21"), {"event": DCLOSE()}, "GUARD")
dn("N-R3-A2-SD-01-installed-report-before-installation", D_PREREP, d13("SD20"), {"params": {"installed": True}}, "GUARD")
dn("N-R3-A2-SD-02-reapproval-under-freeze-after-withdrawal", D_WDFRZ, d12("SD19"), {"event": DREL("APPROVED", "em1", "em1")}, "GUARD")
dn("N-R3-A2-SD-02-install-under-freeze-after-withdrawal", D_WDFRZ, d12("SD10", 1), {"event": DINSTALL(610)}, "GUARD")
dn("N-R3-A2-SD-02-withdrawal-under-freeze-by-other-manager-after-rejection", D_WDFRZ, d12("SD19"), {"event": DREL("REJECTED", "em2", rej=2)}, "GUARD")
dn("N-R3-A2-SD-02-withdrawal-after-install-under-freeze", D_EXPOSE, dk(D_EXPOSE, "SD17"), {"event": DREL("REJECTED", "em1", rej=1)}, "GUARD")''')

# ---------- DS scenario + negatives
rep('A_TWO = "S8-two-recommendations-accepted-within-the-cumulative-sponsor-limit-closed"  # r2 (A1-DS-25)',
    'A_TWO = "S8-two-recommendations-accepted-within-the-cumulative-sponsor-limit-closed"  # r2 (A1-DS-25)\n'
    'A_LATE = "S9-presented-recommended-leakage-found-approval-withdrawn-after-presentation-held"  # r3 (A2-DS-03)\n'
    'A_PREP = "S10-cleaner-handed-over-colleague-builds-third-scientist-validates-closed"  # r3 (A2-DS-01)')
rep('_a8 = timed(_a1_raw[:-1] + [AREC("MARKETING", 2500000), ASPDEC("ACCEPTED", "MARKETING", cents=2500000), ACLOSE()])',
    '_a8 = timed(_a1_raw[:-1] + [AREC("MARKETING", 2500000), ASPDEC("ACCEPTED", "MARKETING", cents=2500000), ACLOSE()])\n'
    '_a9 = timed(_a1_raw[:22] + [AREC(), AUSE("RETURNED", "al1"), ACLOSE("HELD", "USE_RETURNED")])\n'
    '_a10 = timed(_a1_raw[:10] + [AABS("sc2"), AHAND("sc2", "al1")]\n'
    '             + [P._trim(tuple(list(P._pad(e))[:4]) + ("sc2",)) for e in [ACODE(), AFEAT(), ATRAIN(), AMEASURE(7400), ACHAMP(), ATRAIN("m-gbm-2", "GRADIENT_BOOSTING"),\n'
    '                AMEASURE(7900, ref="m-gbm-2"), ACHAMP()]]\n'
    '             + [AVALID(by="sc3"), AUSE()] + [P._trim(tuple(list(P._pad(e))[:4]) + ("sc2",)) for e in [AVIZ(2), APRESENT(7900), AREC()]]\n'
    '             + [ASPDEC(), ACLOSE(by="sc2")])')
rep('''  dict(CLOSED, **{"case.outcome": "CLOSED", "rec.accepted": ["STAFFING", "MARKETING"]}),
  [("data stewards", "data access request"), ("management", "results presentation")]),
]''', '''  dict(CLOSED, **{"case.outcome": "CLOSED", "rec.accepted": ["STAFFING", "MARKETING"]}),
  [("data stewards", "data access request"), ("management", "results presentation")]),
 (A_LATE, None, None, AI, _a9,
  [(21, {"present.done": True, "present.version": 2}), (22, {"rec.state": "PENDING"}), (23, {"use.state": "RETURNED", "use.returner": "al1"})],
  dict(CLOSED, **{"case.outcome": "HELD", "case.heldReason": "USE_RETURNED", "use.state": "RETURNED"}),
  [("data stewards", "data access request"), ("management", "results presentation")]),
 (A_PREP, None, None, AI, _a10,
  [(9, {"explore.done": True}), (11, {"case.owner": "sc2"}), (20, {"valid.by": "sc3", "valid.result": "PASSED"})],
  dict(CLOSED, **{"case.outcome": "CLOSED", "case.closedBy": "sc2"}),
  [("data stewards", "data access request"), (AL, "case owner absent"), ("management", "results presentation")]),
]''')
rep('''an("N-R2-A1-DS-23-approval-withdrawn-after-presentation", A_FULL, a1("DS20"), {"event": AUSE("RETURNED", "al1")}, "GUARD")''',
    '''an("N-R2-A1-DS-23-approval-withdrawn-twice", A_SWAP, a7("DS15", 1), {"event": AUSE("RETURNED", "al1")}, "GUARD")  # r3: was -after-presentation (now allowed, A2-DS-03)''')
rep('''an("N-R2-A1-DS-25-accepted-amount-understated", A_TWO, a8("DS21", 1), {"params": {"acceptedCents": 1}}, "GUARD")''',
'''an("N-R2-A1-DS-25-accepted-amount-understated", A_TWO, a8("DS21", 1), {"params": {"acceptedCents": 1}}, "GUARD")
# ---- r3: one negative (at least) named after each A2 control; all reject on the guard ----
a9 = lambda op, n=0: ak(A_LATE, op, n)
a10 = lambda op, n=0: ak(A_PREP, op, n)
an("N-R3-A2-DS-01-cleaner-explorer-validates-after-handover", A_PREP, a10("DS16"), {"by": "sc1"}, "GUARD")
an("N-R3-A2-DS-01-sampler-validates-after-handover", A_PREP, a10("DS16"), {"by": "sc1", "before": {a10("DS09"): {"by": "sc1"}}}, "GUARD")
an("N-R3-A2-DS-03-recommendation-accepted-after-withdrawal", A_LATE, a9("DS22"), {"event": ASPDEC()}, "GUARD")
an("N-R3-A2-DS-03-closed-after-withdrawal", A_LATE, a9("DS22"), {"event": ACLOSE()}, "GUARD")
an("N-R3-A2-DS-03-champion-swapped-after-withdrawal-after-presentation", A_LATE, a9("DS22"), {"event": ACHAMP()}, "GUARD")
an("N-R3-A2-DS-03-withdrawn-version-reapproved-after-presentation", A_LATE, a9("DS22"), {"event": AUSE("APPROVED", "al1", "al1")}, "GUARD")''')
open(p, "w").write(s)
print("patched")
