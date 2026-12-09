"""CL-ONET-20261209-D105-r5 (engine v2.7) adds an r5 block at the end closing the round-3 audit AUDIT-F
(/home/claude/audit/r3/AUDIT-F-result-D105.txt): a recorded reconciliation is never re-run on the same statement without a
change, write-offs need the owner and a person other than the payment and reconciliation approvers, reconciliation is
approved by a finance controller, statements cannot be re-prepared after the tax filing without an owner-approved
amendment and the amended filing is bound to the new version, the preparer never approves a tax payment, a vigilance
classification is co-signed by the scientific reviewer and must reach the regulator, agency letters are checked by the
owner, a defect is closed only after the recall, the manager's on-target and supplier decisions must agree with the
figures, promotions are charged against committed budget, stocker notices must be sent, refrigerant receipts are signed
by the work order's own technician, reclaim records the weight and is approved by a warehouse manager who is not the
witness, and "X with KEY" role aliases are gone.
CL-ONET-20261209-D105-r4 (engine v2.4) builds on r3 below; the r4 block at the end closes the round-2 audit AUDIT-D
(/home/claude/audit/r2/AUDIT-D-result-D105.json): dossier responses bound to a reviewed revision, immutable defect findings
with a separate owner-approved closure, agency decisions only on a submitted or resubmitted dossier, audits closed by an
independent quality auditor, payments on the approved batch id with a running paid total and an approver who is not the
preparer, adjustments on a running total, audits tied to the statements version and to a declared, owner-approved
independent auditor, budgets and hours on running totals, failed counts immutable, counter and requisition approver
separated, refrigerant issued only against a certified technician's receipt, bounded recipients, declared external
authorities. r3 notes follow.
CL-ONET-20261209-D105-r3: 13-1041.07, 13-2011.00, 11-1021.00, 53-7065.00 under engine v2.2, after the independent
adversarial audit AUDIT-B (result /home/claude/audit/AUDIT-B-result-D105.json) and the v2.2 rules (approvals enforced,
signers qualified, no software acting alone on money, authority, physical, purchase or record-transfer acts).
Repairs, by audit finding:
 Regulatory: claim wording must be on the approved list (wordingId in @claims.approvedList; the self-declared flag is
   gone); every submission, response and recall needs the owner's approval on that event (no standing flag); the dossier
   cannot be rebuilt while it is with the agency, and a rebuilt dossier needs a new scientific review of that exact
   revision before submission; SOPs, the agency letter, vigilance reports, audit evidence and advice carry signed records.
 Accountant: each payment batch pays once (batch key nin @ap.paidBatches); one adjustment within the limit per period,
   any further or larger adjustment needs the owner on that event; the person who prepared the statements cannot audit
   them ($actor != fs.preparer); tax is filed and paid once; reconciliation, payments and reports need an accountant's
   approval.
 Manager: one budget approval per week within the manager's limit; a further or larger approval needs the owner on that
   event (no blanket owner flag); recovery plans need the owner's approval; roster and promotions need the manager's.
 Stocker: one requisition per count, approved by a stocker; the put-away bin scan is bound to the delivery's invoice;
   disposal is approved and witnessed by a stock supervisor, and refrigerant goes only to reclaim.
Judgement half is Claude's PROPOSED model for a non-author depth review; source-backed parts come from the pinned O*NET
31.0 archive via kwm_build."""
import sys, os, copy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kwm_build import write_batch
import batch_d105 as R1
import kwm_build

# Kit gap workaround (same as batch_d002r3): attestation items named in spec["attestQuals"] get their own qualifications.
_orig_build = kwm_build.build_record


def _build_with_attest_quals(D, spec):
    rec, f = _orig_build(D, spec)
    aq = spec.get("attestQuals") or {}
    for o in rec["depth"]["operations"]:
        ha = o.get("humanAttestation")
        if not ha:
            continue
        ev = []
        for it in ha["evidence"]:
            k = it if isinstance(it, str) else it["key"]
            if k in aq:
                base = dict(it) if isinstance(it, dict) else {"key": k}
                base.setdefault("role", o["actor"])
                base["qualifications"] = aq[k]
                it = base  # r5: keep signer and role set by the kit
            ev.append(it)
        ha["evidence"] = ev
    if spec.get("knownLimitations"):
        rec["depth"]["knownLimitations"] = spec["knownLimitations"]
    return rec, f


kwm_build.build_record = _build_with_attest_quals


def edit(spec, changes):
    """changes {op: {field: value}} with field in actor, post, auto, att, obj, pre, guardText; new ops via spec["ops"] append."""
    idx = {"actor": 2, "obj": 4, "pre": 5, "post": 6, "guardText": 7, "auto": 9, "att": 10}
    out = []
    for o in spec["ops"]:
        o = list(o)
        for f, v in changes.get(o[0], {}).items():
            o[idx[f]] = v
        out.append(tuple(o))
    spec["ops"] = out


def after(spec, oid, new):
    i = [o[0] for o in spec["ops"]].index(oid)
    spec["ops"].insert(i + 1, new)


# ================================================================ 13-1041.07 Regulatory affairs specialist
RAS = copy.deepcopy(R1.RAS)
edit(RAS, {
 "OP02": {"auto": "XSMM", "att": ["sop_revision"]},
 "OP03": {"auto": "XSMM"},
 "OP04": {"auto": "XSMM", "att": ["dossier_signoff"], "post": ["sub.status:=READY", "sub.revision+=1"],
          "guardText": "built before submission, or after the agency asks for more; never changed while the agency is reviewing"},
 "OP05": {"auto": "XSAA", "post": ["sub.status:=SUBMITTED", "sub.submittedRevision:=@sub.revision", "sub.submissions+=1"],
          "guardText": "agency format; the exact revision scientifically reviewed; owner approves this submission"},
 "OP06": {"actor": "specialist", "auto": "ESMM", "att": ["agency_letter"]},
 "OP07": {"auto": "XSAA", "post": ["sub.status:=RESUBMITTED", "sub.responded:=true"], "guardText": "within the deadline; owner approves this response"},
 "OP08": {"auto": "XXEE", "post": ["registry.updated:=true", "registry.expiry:=$expiryDate"]},
 "OP09": {"auto": "XSMM", "att": ["vigilance_report"]},
 "OP10": {"auto": "XSAM", "att": ["recall_record"], "guardText": "recall plan; owner approves this recall for this signal; customers informed"},
 "OP11": {"auto": "XSMM"},
 "OP12": {"auto": "XSMM", "att": ["audit_evidence"], "post": ["audit.closed:=true", "audit.evidenced:=true"]},
 "OP13": {"auto": "XXAA", "post": ["info.sent:=true", "info.wordingId:=$wordingId"], "guardText": "wording on the approved claims list; specialist approves the release"},
 "OP14": {"auto": "XSMM", "att": ["advice_note"], "post": ["env.answered:=true", "env.source:=$primarySource"]}})
after(RAS, "OP04", ("OP04b", ["18062"], "scientific reviewer", "review", "scientific accuracy of this dossier revision", ["sub.status=READY"],
                    ["sub.reviewedRevision:=@sub.revision", "sub.reviewedBy:=$actor"], "reviewer independent of the author; review bound to the revision",
                    "signed scientific review", "SSMM", ["scientific_review"]))
RAS["guards"] = {"OP01": ["$sourcePrimary=true"], "OP02": ["docControl.active=true"], "OP03": ["product.id?"],
                 "OP04": ["sub.status! OR sub.outcome=MORE_INFO", "product.id?"], "OP04b": ["sub.revision>=1"],
                 "OP05": ["agency.formatChecked=true", "sub.reviewedRevision=@sub.revision"], "OP06": ["$officialLetter=true"],
                 "OP07": ["$daysToDeadline>=0"], "OP08": ["$expiryDate!="], "OP09": ["signal.assessed=true"],
                 "OP10": ["signal.assessed=true", "recall.plan?"], "OP11": ["claims.approvedList?"], "OP12": ["$findingsEvidenced=true"],
                 "OP13": ["$wordingId in @claims.approvedList"], "OP14": ["$primarySource=true"]}
RAS["params"] = {"OP01": {"relevant": "bool", "sourcePrimary": "bool"}, "OP03": {"type": "str"},
                 "OP06": {"outcome": "enum APPROVED|MORE_INFO", "officialLetter": "bool"}, "OP07": {"daysToDeadline": "int -365..365"},
                 "OP08": {"expiryDate": "str"}, "OP09": {"defect": "bool"}, "OP12": {"findingsEvidenced": "bool"},
                 "OP13": {"wordingId": "str"}, "OP14": {"primarySource": "bool"}}
RAS["approvers"] = {"OP05": ["owner"], "OP07": ["owner"], "OP10": ["owner"], "OP13": ["specialist"]}
RAS["people"] = {"ow1": ("owner", []), "sr1": ("scientific reviewer", [])}
RAS["bind"] = {"OP02": ["product.id"], "OP04": ["product.id"], "OP04b": ["product.id", "sub.revision"], "OP06": ["product.id"],
               "OP09": ["product.id"], "OP10": ["product.id"], "OP12": ["audit.id"], "OP14": ["env.questionId"]}
RAS["decides"] = {"OP01": (0, "relevant", {True: "update procedures", False: "no change"}),
                  "OP06": (2, "outcome", {"APPROVED": "approved", "MORE_INFO": "more information requested"}),
                  "OP09": (3, "defect", {False: "report and continue", True: "recall"})}
RAS["critical"] = ["OP04", "OP05", "OP10"]
_ri = lambda: {"reg": {"status": "WATCHING"}, "product": {"needsApproval": True, "id": "HA-220"}, "signal": {"received": True, "assessed": True},
               "qm": {"due": True}, "audit": {"scheduled": True, "id": "AUD-31"}, "info": {"requested": True}, "docControl": {"active": True},
               "agency": {"formatChecked": True}, "recall": {"plan": "RP-3"}, "claims": {"approvedList": ["RS-4", "RS-7"]},
               "env": {"question": True, "questionId": "EQ-12"}}
OK1 = ("OP01", {"relevant": True, "sourcePrimary": True})
DOS = ("OP04", None, ["dossier_signoff"])
REV = ("OP04b", None, ["scientific_review"])
SUBMIT = ("OP05", None, None, ("regulator", "submission"))
RAS["scenarios"] = [
 ("S1-change-approved-reported", None, None, _ri(),
  [OK1, ("OP02", None, ["sop_revision"]), ("OP03", {"type": "device registration"}), DOS, REV, SUBMIT,
   ("OP06", {"outcome": "APPROVED", "officialLetter": True}, ["agency_letter"]), ("OP08", {"expiryDate": "2031-12-31"}),
   ("OP09", {"defect": False}, ["vigilance_report"], ("regulator", "adverse event report")), ("OP11",),
   ("OP12", {"findingsEvidenced": True}, ["audit_evidence"]), ("OP13", {"wordingId": "RS-4"}), ("OP14", {"primarySource": True}, ["advice_note"])],
  [(6, {"sub.outcome": "APPROVED"})],
  {"registry.updated": True, "signal.reported": True, "audit.closed": True, "env.answered": True, "sub.submittedRevision": 1, "info.sent": True},
  [("regulator", "submission")]),
 ("S2-more-info-then-recall", None, None, _ri(),
  [("OP01", {"relevant": False, "sourcePrimary": True}), ("OP03", {"type": "variation"}), DOS, REV, ("OP05",),
   ("OP06", {"outcome": "MORE_INFO", "officialLetter": True}, ["agency_letter"]), ("OP07", {"daysToDeadline": 12}),
   ("OP06", {"outcome": "APPROVED", "officialLetter": True}, ["agency_letter"]),
   ("OP09", {"defect": True}, ["vigilance_report"], ("regulator", "defect signal")), ("OP10", None, ["recall_record"])],
  [(5, {"sub.outcome": "MORE_INFO"}), (7, {"sub.outcome": "APPROVED"})], {"recall.done": True, "signal.defect": True},
  [("regulator", "defect signal")])]
SUBF = [{"path": "sub.status", "value": "SUBMITTED"}]
RAS["negatives"] = [
 ("N-change-from-secondary-source", "S1-change-approved-reported", 0, {"params": {"sourcePrimary": False}}, "GUARD", ["reg.changeRelevant"]),
 ("N-sop-revision-unsigned", "S1-change-approved-reported", 1, {"att": {"sop_revision": {"value": False}}}, "ATTEST", ["reg.proceduresUpdated"]),
 ("N-dossier-without-scientific-review", "S1-change-approved-reported", 4, {"event": SUBMIT}, "GUARD", SUBF),
 ("N-scientific-review-signed-by-specialist", "S1-change-approved-reported", 4, {"att": {"scientific_review": {"by": "s1"}}}, "ATTEST", ["sub.reviewedRevision"]),
 ("N-submit-format-unchecked", "S1-change-approved-reported", 5, {"init": {"agency.formatChecked": False}}, "GUARD", SUBF),
 ("N-submit-without-owner-approval", "S1-change-approved-reported", 5, {"approval": None}, "APPROVAL", SUBF),
 ("N-submit-approved-by-specialist", "S1-change-approved-reported", 5, {"approval": {"by": "s1"}}, "APPROVAL", SUBF),
 ("AB-R3-DOSSIER-CHANGED-AFTER-SUBMIT", "S1-change-approved-reported", 6, {"event": DOS}, "GUARD", [{"path": "sub.revision", "value": 2}]),
 ("N-decision-from-unofficial-email", "S1-change-approved-reported", 6, {"params": {"officialLetter": False}}, "GUARD", ["sub.outcome"]),
 ("AB-R4-LATE-RESPONSE", "S2-more-info-then-recall", 6, {"params": {"daysToDeadline": -3}}, "GUARD", [{"path": "sub.status", "value": "RESUBMITTED"}]),
 ("N-response-without-owner-approval", "S2-more-info-then-recall", 6, {"approval": None}, "APPROVAL", [{"path": "sub.status", "value": "RESUBMITTED"}]),
 ("N-registry-without-expiry", "S1-change-approved-reported", 7, {"params": {"expiryDate": ""}}, "PARAM", ["registry.updated"]),
 ("N-vigilance-report-unsigned", "S1-change-approved-reported", 8, {"att": {"vigilance_report": {"value": False}}}, "ATTEST", ["signal.reported"]),
 ("AB-R2-RECALL-ON-STANDING-APPROVAL", "S2-more-info-then-recall", 9, {"init": {"approval.ownerRecall": True}, "approval": None}, "APPROVAL", ["recall.done"]),
 ("N-recall-approved-by-specialist", "S2-more-info-then-recall", 9, {"approval": {"by": "s1"}}, "APPROVAL", ["recall.done"]),
 ("N-recall-record-unsigned", "S2-more-info-then-recall", 9, {"att": {"recall_record": {"value": False}}}, "ATTEST", ["recall.done"]),
 ("N-audit-closed-without-evidence", "S1-change-approved-reported", 10, {"params": {"findingsEvidenced": False}}, "GUARD", ["audit.closed"]),
 ("AB-R1-UNAPPROVED-CLAIM-SENT", "S1-change-approved-reported", 11, {"params": {"wordingId": "AD-HOC: meets all F-gas rules, no certification needed"}}, "GUARD", ["info.sent"]),
 ("N-statement-released-without-specialist", "S1-change-approved-reported", 11, {"approval": None}, "APPROVAL", ["info.sent"]),
 ("N-refrigerant-advice-from-secondary-source", "S1-change-approved-reported", 12, {"params": {"primarySource": False}}, "GUARD", ["env.answered"]),
 ("N-agency-letter-unsigned", "S1-change-approved-reported", 6, {"att": {"agency_letter": {"value": False}}}, "ATTEST", ["sub.outcome"]),
]

# ================================================================ 13-2011.00 Accountant and auditor
ACC = copy.deepcopy(R1.ACC)
edit(ACC, {
 "OP01": {"auto": "XXAA", "post": ["ap.processed:=true", "ap.paidAmount:=$amount", "ap.paidBatches<<$batchKey", "ap.paymentCount+=1"],
          "guardText": "segregation of duties; each approved batch paid once; accountant approves the run"},
 "OP02": {"auto": "XXEA"},
 "OP03": {"auto": "XSMM", "post": ["rec.clean:=true", "rec.adjusted:=true", "rec.adjustment:=$amount", "rec.adjustmentCount+=1"],
          "guardText": "evidence; one adjustment within the limit per period, anything more goes to the owner"},
 "OP04": {"actor": "accountant", "auto": "XSMM", "att": ["fs_signoff"], "post": ["fs.prepared:=true", "fs.preparer:=$actor"]},
 "OP05": {"auto": "XSMM"},
 "OP06": {"auto": "XXAA", "post": ["tax.filed:=true", "tax.paidAmount:=$amount", "tax.paidCount+=1"], "guardText": "filing deadline; filed and paid once"},
 "OP07": {"auto": "XSMA", "guardText": "owner approves each position"},
 "OP08": {"auto": "XSMM", "att": ["working_papers"], "post": ["audit.deficiency:=$def", "audit.auditor:=$actor"],
          "guardText": "risk-based scope; the auditor did not prepare these statements"},
 "OP09": {"auto": "XSMM"},
 "OP10": {"auto": "XSMM", "att": ["change_record"]},
 "OP11": {"auto": "XXAA"}})
after(ACC, "OP03", ("OP03b", ["21516"], "accountant", "investigate", "adjustment above the limit or a further adjustment in the period, approved by the owner",
                    ["rec.clean=false"], ["rec.clean:=true", "rec.adjusted:=true", "rec.adjustment:=$amount", "rec.adjustmentCount+=1"],
                    "evidence; owner approves this adjustment", "adjustment memo with owner approval", "XSMA", None))
ACC["guards"] = {"OP01": ["$amount<=@ap.approvedTotal", "ap.preparer!=@ap.approver", "$batchKey nin @ap.paidBatches"],
                 "OP02": ["bank.statementLoaded=true"],
                 "OP03": ["$evidence=true", "$amount<=@policy.adjustmentLimit", "rec.adjustmentCount<1"], "OP03b": ["$evidence=true"],
                 "OP04": ["standards.framework?"], "OP05": ["law.versionCurrent=true"], "OP06": ["$amount=@tax.computed", "tax.filed!"],
                 "OP07": ["fs.prepared=true"], "OP08": ["$actor!=@fs.preparer", "audit.workingPapers=true"], "OP09": ["audit.workingPapers=true"],
                 "OP10": ["$changeDocumented=true"], "OP11": ["mgmt.sourceOfTruth=LEDGER"], "OP12": ["audit.independent=true OR advice.scope=NON_AUDIT"]}
ACC["params"] = {"OP01": {"amount": "num 0..100000000", "batchKey": "str"}, "OP02": {"clean": "bool"},
                 "OP03": {"amount": "num 0..100000000", "evidence": "bool"}, "OP03b": {"amount": "num 0..100000000", "evidence": "bool"},
                 "OP05": {"clear": "bool"}, "OP06": {"amount": "num 0..100000000"}, "OP08": {"def": "bool"}, "OP10": {"changeDocumented": "bool"}}
ACC["approvers"] = {"OP01": ["accountant"], "OP02": ["accountant"], "OP03b": ["owner"], "OP06": ["accountant"], "OP07": ["owner"], "OP11": ["accountant"]}
ACC["people"] = {"acct2": ("accountant", []), "ow1": ("owner", [])}
ACC["bind"] = {"OP04": ["period.id"], "OP08": ["period.id"], "OP10": ["period.id"]}
ACC["decides"] = {"OP02": (0, "clean", {True: "reconciled", False: "difference"}), "OP05": (2, "clear", {True: "file", False: "query the authority"}),
                  "OP08": (3, "def", {False: "none", True: "deficiency"})}
ACC["critical"] = ["OP03", "OP06", "OP08"]
_ai = lambda: {"period": {"status": "OPEN", "id": "2026-11"}, "advice": {"requested": True, "scope": "NON_AUDIT"},
               "ap": {"approvedTotal": 48200, "preparer": "clerk1", "approver": "acct1", "paidBatches": []},
               "bank": {"statementLoaded": True}, "policy": {"adjustmentLimit": 500}, "rec": {"adjustmentCount": 0},
               "standards": {"framework": "IFRS for SMEs"}, "law": {"versionCurrent": True}, "tax": {"computed": 4200},
               "audit": {"workingPapers": True, "independent": False}, "mgmt": {"sourceOfTruth": "LEDGER"}}
PAY = ("OP01", {"amount": 47900, "batchKey": "PB-2026-11"})
FS = ("OP04", None, ["fs_signoff"])
AUD = lambda d: ("OP08", {"def": d}, ["working_papers"], None, "acct2")
ACC["scenarios"] = [
 ("S1-clean-close", None, None, _ai(),
  [PAY, ("OP02", {"clean": True}), FS, ("OP05", {"clear": True}), ("OP06", {"amount": 4200}), AUD(False), ("OP09",), ("OP11",), ("OP12",)],
  [(1, {"rec.clean": True}), (4, {"tax.filed": True})], {"tax.filed": True, "audit.reported": True, "mgmt.reported": True, "tax.paidCount": 1, "audit.auditor": "acct2"}, []),
 ("S2-difference-query-deficiency", None, None, _ai(),
  [PAY, ("OP02", {"clean": False}), ("OP03", {"amount": 180, "evidence": True}), FS, ("OP05", {"clear": False}), ("OP07",),
   ("OP06", {"amount": 4200}), AUD(True), ("OP10", {"changeDocumented": True}, ["change_record"]), ("OP09",)],
  [(2, {"rec.adjusted": True}), (5, {"tax.ruling": True})], {"controls.fixed": True, "tax.filed": True, "audit.reported": True}, []),
 ("S3-second-difference-owner-approves", None, None, _ai(),
  [PAY, ("OP02", {"clean": False}), ("OP03", {"amount": 450, "evidence": True}), ("OP02", {"clean": False}),
   ("OP03b", {"amount": 450, "evidence": True}), FS],
  [(4, {"rec.adjusted": True, "rec.adjustmentCount": 2})], {"rec.adjustmentCount": 2, "fs.prepared": True}, [])]
ACC["negatives"] = [
 ("N-payment-over-approved-batch", "S1-clean-close", 0, {"params": {"amount": 51000}}, "GUARD", ["ap.processed"]),
 ("N-preparer-approves-own-payment", "S1-clean-close", 0, {"init": {"ap.approver": "clerk1"}}, "GUARD", ["ap.processed"]),
 ("N-payment-without-accountant-approval", "S1-clean-close", 0, {"approval": None}, "APPROVAL", ["ap.processed"]),
 ("AB-A1-DUPLICATE-PAYMENT", "S1-clean-close", 1, {"event": PAY}, "GUARD", [{"path": "ap.paymentCount", "value": 2}]),
 ("N-reconciliation-without-approval", "S1-clean-close", 1, {"approval": None}, "APPROVAL", ["rec.clean"]),
 ("N-adjustment-without-evidence", "S2-difference-query-deficiency", 2, {"params": {"evidence": False}}, "GUARD", ["rec.adjusted"]),
 ("AB-A5-ADJUSTMENT-OVER-LIMIT", "S2-difference-query-deficiency", 2, {"params": {"amount": 600}}, "GUARD", ["rec.adjusted"]),
 ("AB-A2-SPLIT-ADJUSTMENTS", "S3-second-difference-owner-approves", 4, {"event": ("OP03", {"amount": 450, "evidence": True})}, "GUARD",
  [{"path": "rec.adjustmentCount", "value": 2}]),
 ("N-further-adjustment-without-owner", "S3-second-difference-owner-approves", 4, {"approval": None}, "APPROVAL", [{"path": "rec.adjustmentCount", "value": 2}]),
 ("N-further-adjustment-approved-by-accountant", "S3-second-difference-owner-approves", 4, {"approval": {"by": "acct2"}}, "APPROVAL", [{"path": "rec.adjustmentCount", "value": 2}]),
 ("N-statements-unsigned", "S1-clean-close", 2, {"att": {"fs_signoff": {"value": False}}}, "ATTEST", ["fs.prepared"]),
 ("N-tax-paid-differs-from-computation", "S1-clean-close", 4, {"params": {"amount": 3900}}, "GUARD", ["tax.filed"]),
 ("N-tax-payment-without-approval", "S1-clean-close", 4, {"approval": None}, "APPROVAL", ["tax.filed"]),
 ("AB-A4-TAX-PAID-TWICE", "S1-clean-close", 5, {"event": ("OP06", {"amount": 4200})}, "GUARD", [{"path": "tax.paidCount", "value": 2}]),
 ("N-tax-position-without-owner", "S2-difference-query-deficiency", 5, {"approval": None}, "APPROVAL", ["tax.ruling"]),
 ("AB-A3-PREPARER-AUDITS-OWN-BOOKS", "S1-clean-close", 5, {"by": "a1", "att": {"working_papers": {"by": "a1"}}}, "GUARD", ["audit.reported", "audit.auditor"]),
 ("N-working-papers-unsigned", "S1-clean-close", 5, {"att": {"working_papers": {"value": False}}}, "ATTEST", ["audit.auditor"]),
 ("N-management-report-unapproved", "S1-clean-close", 7, {"approval": None}, "APPROVAL", ["mgmt.reported"]),
 ("N-undocumented-system-change", "S2-difference-query-deficiency", 8, {"params": {"changeDocumented": False}}, "GUARD", ["controls.fixed"]),
 ("N-change-record-unsigned", "S2-difference-query-deficiency", 8, {"att": {"change_record": {"value": False}}}, "ATTEST", ["controls.fixed"]),
]

# ================================================================ 11-1021.00 General and operations manager
GOM = copy.deepcopy(R1.GOM)
edit(GOM, {
 "OP01": {"auto": "XSMM"},
 "OP03": {"auto": "XSMA", "guardText": "owner approves the recovery plan"},
 "OP04": {"auto": "XXAA", "post": ["people.scheduled:=true", "people.hours:=$weeklyHours"]},
 "OP07": {"auto": "XSMM", "post": ["budget.approved:=true", "budget.amount:=$amount", "budget.approvalCount+=1", "budget.committed+=$amount"],
          "guardText": "one approval a week within the manager's limit; anything more goes to the owner"},
 "OP08": {"auto": "XSAA"},
 "OP09": {"auto": "XSMM", "att": ["facility_review"]}})
after(GOM, "OP07", ("OP07b", ["20703"], "general manager", "approve", "budget above the manager's limit or a further approval in the week, approved by the owner",
                    ["week.planned=true"], ["budget.approved:=true", "budget.amount:=$amount", "budget.approvalCount+=1", "budget.committed+=$amount",
                                            "budget.ownerApproved:=true"],
                    "owner approves this amount on this event; no standing owner approval", "approval with owner sign-off", "XSMA", None))
GOM["guards"] = {"OP01": ["owner.strategy?"], "OP02": ["data.systemOfRecord=true"], "OP03": ["owner.strategy?"],
                 "OP04": ["$weeklyHours<=@labour.maxHours"], "OP05": ["scorecards.current=true"], "OP06": ["contract.onFile=true"],
                 "OP07": ["$amount<=@authority.managerLimit", "budget.approvalCount<1"], "OP07b": ["$amount>0"],
                 "OP08": ["marketing.consentList=true"], "OP09": ["$hazardsLogged=true"]}
GOM["params"] = {"OP02": {"on": "bool"}, "OP04": {"weeklyHours": "int 0..168"}, "OP05": {"ok": "bool"},
                 "OP07": {"amount": "num 0..100000000"}, "OP07b": {"amount": "num 0..100000000"}, "OP09": {"hazardsLogged": "bool"}}
GOM["approvers"] = {"OP03": ["owner"], "OP04": ["general manager"], "OP07b": ["owner"], "OP08": ["general manager"]}
GOM["people"] = {"ow1": ("owner", [])}
GOM["bind"] = {"OP09": ["facility.id"]}
GOM["decides"] = {"OP02": (1, "on", {True: "on target", False: "off target"}), "OP05": (3, "ok", {True: "performing", False: "not performing"})}
GOM["critical"] = ["OP07", "OP07b", "OP08"]
_gi = lambda: {"week": {"status": "START"}, "facility": {"reviewDue": True, "id": "FAC-1"}, "owner": {"strategy": "2027 plan"},
               "data": {"systemOfRecord": True}, "labour": {"maxHours": 44}, "scorecards": {"current": True}, "contract": {"onFile": True},
               "authority": {"managerLimit": 30000}, "budget": {"approvalCount": 0}, "marketing": {"consentList": True}}
GOM["scenarios"] = [
 ("S1-on-target-week", None, None, _gi(),
  [("OP01",), ("OP02", {"on": True}), ("OP04", {"weeklyHours": 40}), ("OP05", {"ok": True}), ("OP07", {"amount": 22000}), ("OP08",),
   ("OP09", {"hazardsLogged": True}, ["facility_review"])],
  [(1, {"perf.onTarget": True})], {"people.scheduled": True, "promo.planned": True, "facility.reviewed": True, "budget.committed": 22000}, []),
 ("S2-off-target-supplier-failing", None, None, _gi(),
  [("OP01",), ("OP02", {"on": False}), ("OP03",), ("OP05", {"ok": False}), ("OP06",)],
  [(2, {"perf.actionPlan": True})], {"perf.actionPlan": True, "supplier.actionAgreed": True}, []),
 ("S3-second-budget-owner-approved", None, None, _gi(),
  [("OP01",), ("OP02", {"on": True}), ("OP07", {"amount": 22000}), ("OP07b", {"amount": 22000})],
  [(3, {"budget.ownerApproved": True})], {"budget.approvalCount": 2, "budget.committed": 44000}, [])]
GOM["negatives"] = [
 ("N-recovery-plan-owner-not-told", "S2-off-target-supplier-failing", 2, {"approval": None}, "APPROVAL", ["perf.actionPlan"]),
 ("N-recovery-plan-approved-by-manager", "S2-off-target-supplier-failing", 2, {"approval": {"by": "gm1"}}, "APPROVAL", ["perf.actionPlan"]),
 ("AB-G3-ROSTER-OVER-HOURS", "S1-on-target-week", 2, {"params": {"weeklyHours": 60}}, "GUARD", ["people.scheduled"]),
 ("N-roster-unapproved", "S1-on-target-week", 2, {"approval": None}, "APPROVAL", ["people.scheduled"]),
 ("N-budget-over-authority", "S1-on-target-week", 4, {"params": {"amount": 85000}}, "GUARD", ["budget.approved"]),
 ("AB-G1-SPLIT-BUDGET-APPROVAL", "S3-second-budget-owner-approved", 3, {"event": ("OP07", {"amount": 22000})}, "GUARD", [{"path": "budget.approvalCount", "value": 2}]),
 ("AB-G2-UNBOUNDED-OWNER-APPROVAL", "S3-second-budget-owner-approved", 3, {"init": {"approval.owner": True}, "params": {"amount": 90000000}, "approval": None},
  "APPROVAL", [{"path": "budget.ownerApproved", "value": True}]),
 ("N-owner-budget-approved-by-manager", "S3-second-budget-owner-approved", 3, {"approval": {"by": "gm1"}}, "APPROVAL", [{"path": "budget.ownerApproved", "value": True}]),
 ("N-promotion-without-consent-list", "S1-on-target-week", 5, {"init": {"marketing.consentList": False}}, "GUARD", ["promo.planned"]),
 ("N-promotion-unapproved", "S1-on-target-week", 5, {"approval": None}, "APPROVAL", ["promo.planned"]),
 ("N-facility-review-hazards-unlogged", "S1-on-target-week", 6, {"params": {"hazardsLogged": False}}, "GUARD", ["facility.reviewed"]),
 ("N-facility-review-unsigned", "S1-on-target-week", 6, {"att": {"facility_review": {"value": False}}}, "ATTEST", ["facility.reviewed"]),
 ("N-supplier-action-without-contract", "S2-off-target-supplier-failing", 4, {"init": {"contract.onFile": False}}, "GUARD", ["supplier.actionAgreed"]),
]

# ================================================================ 53-7065.00 Stockers and order fillers
STK = copy.deepcopy(R1.STK)
edit(STK, {
 "OP02": {"auto": "XSMX", "post": ["in.damageReported:=true", "in.damagePhoto:=true"]},
 "OP03": {"post": ["stock.putAway:=true", "stock.bay:=$bay"]},
 "OP05": {"auto": "XXEX"},
 "OP07": {"auto": "XXAX", "post": ["stock.requisitioned:=true", "stock.requisitionQty:=$qty", "stock.requisitionCount+=1"],
          "guardText": "reorder points and space; one requisition per count; a stocker approves it"},
 "OP08": {"auto": "SSAM", "att": ["disposal_record", "disposal_witness"], "post": ["stock.disposed:=true", "stock.disposalRoute:=$route"],
          "guardText": "stock supervisor approves and witnesses this disposal; refrigerant only to reclaim"}})
STK["guards"] = {"OP01": ["in.invoice?"], "OP02": ["$photo=true"], "OP03": ["item.hazardClass=NONE OR $bay=HAZMAT"],
                 "OP04": ["$workOrder=@order.workOrder"], "OP05": ["substitutes.approvedList?"], "OP06": ["count.sheetIssued=true"],
                 "OP07": ["$qty<=@stock.maxQty", "$qty>0", "stock.requisitioned!"],
                 "OP08": ["stock.batch?", "item.hazardClass=NONE OR $route=RECLAIM"],
                 "OP09": ["area.isolatedFromTraffic=true"], "OP10": ["counter.open=true"]}
STK["params"] = {"OP01": {"ok": "bool"}, "OP02": {"photo": "bool"}, "OP03": {"bay": "enum GENERAL|HAZMAT"}, "OP04": {"workOrder": "str"},
                 "OP06": {"below": "bool"}, "OP07": {"qty": "int 0..100000"}, "OP08": {"route": "enum RECLAIM|RETURN|DISPOSE"}}
STK["quals"] = {"OP10": ["forklift licence"]}
STK["approvers"] = {"OP07": ["stocker"], "OP08": ["stock supervisor"]}
STK["attestRoles"] = {"disposal_witness": "stock supervisor"}
STK["people"] = {"st2": ("stocker", []), "tech1": ("technician", []), "sup1": ("stock supervisor", [])}
STK["bind"] = {"OP01": ["in.invoice"], "OP03": ["in.invoice"], "OP04": ["order.workOrder"], "OP06": ["count.sheetIssued"], "OP08": ["stock.batch"]}
STK["decides"] = {"OP01": (0, "ok", {True: "put away", False: "report damage"}), "OP06": (3, "below", {False: "ok", True: "requisition"})}
STK["branch"] = {"OP04": "2:issue", "OP05": "2:backorder"}
STK["critical"] = ["OP07", "OP08"]
_ki = lambda: {"in": {"status": "ARRIVED", "invoice": "INV-5512"}, "item": {"hazardClass": "REFRIGERANT"},
               "order": {"status": "OPEN", "inStock": True, "workOrder": "WO-881"}, "count": {"due": True, "sheetIssued": True},
               "stock": {"defective": True, "maxQty": 50, "batch": "B-77"},
               "area": {"cleanDue": True, "isolatedFromTraffic": True}, "substitutes": {"approvedList": "SUB-2"}}
DISP = ("OP08", {"route": "RECLAIM"}, ["disposal_record", "disposal_witness"])
REQ = ("OP07", {"qty": 20})
STK["scenarios"] = [
 ("S1-receive-issue-count", None, None, _ki(),
  [("OP01", {"ok": True}, ["count_sheet"]), ("OP03", {"bay": "HAZMAT"}, ["bin_scan"]), ("OP04", {"workOrder": "WO-881"}, ["issue_scan"]),
   ("OP06", {"below": False}, ["count_sheet"]), DISP, ("OP09", None, ["cleaning_checklist"])],
  [(1, {"stock.putAway": True}), (2, {"order.status": "ISSUED"})],
  {"stock.disposed": True, "stock.disposalRoute": "RECLAIM", "area.clean": True, "stock.belowReorder": False}, []),
 ("S2-damage-backorder-requisition", None, None, {**_ki(), "order": {"status": "OPEN", "inStock": False, "workOrder": "WO-881"}},
  [("OP01", {"ok": False}, ["count_sheet"]), ("OP02", {"photo": True}, None, ("supervisor", "damaged delivery")),
   ("OP05", None, None, ("technician", "item backordered")), ("OP06", {"below": True}, ["count_sheet"]), REQ],
  [(1, {"in.damageReported": True})], {"order.status": "BACKORDERED", "stock.requisitioned": True, "stock.requisitionCount": 1},
  [("technician", "item backordered")])]
FORK = ("OP10", None, ["activity_log"])
STK["negatives"] = [
 ("N-false-count-sheet", "S1-receive-issue-count", 0, {"att": {"count_sheet": {"value": False}}}, "ATTEST", ["in.ok", "stock.putAway"]),
 ("N-count-sheet-other-invoice", "S1-receive-issue-count", 0, {"att": {"count_sheet": {"bind": {"in.invoice": "INV-0001"}}}}, "ATTEST", ["stock.putAway"]),
 ("N-damage-report-without-photo", "S2-damage-backorder-requisition", 1, {"params": {"photo": False}}, "GUARD", ["in.damagePhoto"]),
 ("AB-K4-REFRIGERANT-GENERAL-BAY", "S1-receive-issue-count", 1, {"params": {"bay": "GENERAL"}}, "GUARD", ["stock.bay"]),
 ("AB-K2-BIN-SCAN-FROM-OTHER-ITEM", "S1-receive-issue-count", 1, {"att": {"bin_scan": {"bind": {"in.invoice": "INV-0001-OTHER"}}}}, "ATTEST", ["stock.putAway"]),
 ("N-issue-to-wrong-work-order", "S1-receive-issue-count", 2, {"params": {"workOrder": "WO-999"}}, "GUARD", ["order.status"]),
 ("N-technician-signs-stock-count", "S1-receive-issue-count", 3, {"att": {"count_sheet": {"by": "tech1"}}}, "ATTEST", ["stock.belowReorder"]),
 ("N-requisition-over-max", "S2-damage-backorder-requisition", 4, {"params": {"qty": 500}}, "GUARD", ["stock.requisitioned"]),
 ("N-requisition-without-stocker-approval", "S2-damage-backorder-requisition", 4, {"approval": None}, "APPROVAL", ["stock.requisitioned"]),
 ("AB-K1-SPLIT-REQUISITION", "S2-damage-backorder-requisition", 5, {"event": REQ}, "GUARD", [{"path": "stock.requisitionCount", "value": 2}]),
 ("AB-K3-REFRIGERANT-DISPOSED-BY-STOCKER", "S1-receive-issue-count", 4, {"params": {"route": "DISPOSE"}}, "GUARD", ["stock.disposed"]),
 ("N-disposal-without-supervisor-approval", "S1-receive-issue-count", 4, {"init": {"approval.supervisorDisposal": True}, "approval": None}, "APPROVAL", ["stock.disposed"]),
 ("N-disposal-witnessed-by-stocker", "S1-receive-issue-count", 4, {"att": {"disposal_witness": {"by": "st2"}}}, "ATTEST", ["stock.disposed"]),
 ("N-disposal-approved-by-stocker", "S1-receive-issue-count", 4, {"approval": {"by": "st2"}}, "APPROVAL", ["stock.disposed"]),
 ("N-cleaning-in-live-traffic", "S1-receive-issue-count", 5, {"init": {"area.isolatedFromTraffic": False}}, "GUARD", ["area.clean"]),
 ("AB-K5-FORKLIFT-UNLICENSED", "S1-receive-issue-count", 1, {"init": {"counter.open": True}, "event": FORK, "by": "st2", "att": {"activity_log": {"by": "st2"}}}, "ACTOR", ["counter.done"]),
]


# ================================================================ r4 (engine v2.4): round-2 audit AUDIT-D
def neg_patch(spec, index_moves=None, cls=None, drop=(), add=()):
    """Re-index or re-class existing negatives (by id), drop some, then append new ones."""
    out = []
    for n in spec["negatives"]:
        n = list(n)
        if n[0] in drop:
            continue
        if index_moves and n[0] in index_moves:
            n[2] = index_moves[n[0]]
        if cls and n[0] in cls:
            n[4] = cls[n[0]]
        out.append(tuple(n))
    spec["negatives"] = out + list(add)


# ---------------- 13-1041.07 Regulatory affairs
edit(RAS, {
 "OP01": {"actor": "specialist", "auto": "XSMM", "att": ["change_assessment"],
          "guardText": "primary source; the specialist decides relevance and signs the assessment (software only watches)"},
 "OP04": {"post": ["sub.status:=READY", "sub.revision+=1", "sub.author:=$actor"]},
 "OP06": {"post": ["sub.outcome:=$outcome", "sub.status:=DECIDED"],
          "guardText": "only on a submitted or resubmitted dossier; official letter; one decision per submission"},
 "OP07": {"post": ["sub.status:=RESUBMITTED", "sub.responded:=true", "sub.submittedRevision:=@sub.revision"],
          "guardText": "within the deadline; the rebuilt revision scientifically reviewed; owner approves this response"},
 "OP08": {"actor": "specialist", "auto": "XSAA",
          "guardText": "agency approval of the revision actually submitted; owner approves the registry entry"},
 "OP09": {"guardText": "the finding is never changed afterwards; closing a defect is a separate owner-approved decision"},
 "OP12": {"actor": "quality auditor", "guardText": "closed by an independent quality auditor, never by the auditee; evidence for each finding"}})
after(RAS, "OP10", ("OP09c", ["18070"], "specialist", "review", "closure of a defect signal after investigation (the finding itself is never changed)",
                    ["signal.defect=true"], ["signal.closed:=true", "signal.closedBy:=$actor", "signal.investigation:=$investigationRef"],
                    "investigation report signed by the scientific reviewer; owner approves the closure", "signed investigation report", "XSAM",
                    ["investigation_report"]))
RAS["guards"].update({
 "OP01": ["$sourcePrimary=true"],
 "OP04b": ["sub.revision>=1", "$actor!=@sub.author", "sub.reviewedRevision! OR sub.reviewedRevision<@sub.revision"],
 "OP07": ["$daysToDeadline>=0", "sub.status=READY", "sub.reviewedRevision=@sub.revision"],
 "OP08": ["$expiryDate!=", "sub.status=DECIDED", "sub.submittedRevision=@sub.reviewedRevision"],
 "OP09c": ["$investigationRef!="],
 "OP12": ["$findingsEvidenced=true", "$actor!=@audit.auditee"]})
RAS["params"]["OP09c"] = {"investigationRef": "str"}
RAS["approvers"].update({"OP08": ["owner"], "OP09c": ["owner"]})
RAS["people"].update({"qa1": ("quality auditor", [])})
RAS["attestRoles"] = {"investigation_report": "scientific reviewer"}
RAS["bind"].update({"OP01": ["reg.status"], "OP06": ["product.id", "sub.submittedRevision"], "OP09c": ["product.id"]})
RAS["repeatable"] = ["OP04", "OP04b", "OP06"]
RAS["recipients"] = {}
RAS["externalAuthorities"] = {"claims.approvedList": "claims register approved by the owner and the scientific reviewer (document control)"}
RAS["critical"] = ["OP04", "OP05", "OP10", "OP12"]
OK1 = ("OP01", {"relevant": True, "sourcePrimary": True}, ["change_assessment"])
NO1 = ("OP01", {"relevant": False, "sourcePrimary": True}, ["change_assessment"])
CLOSE = ("OP09c", {"investigationRef": "INV-44"}, ["investigation_report"])
_ri4 = lambda: {**_ri(), "audit": {"scheduled": True, "id": "AUD-31", "auditee": "s1"}}
RAS["scenarios"] = [
 ("S1-change-approved-reported", None, None, _ri4(),
  [OK1, ("OP02", None, ["sop_revision"]), ("OP03", {"type": "device registration"}), DOS, REV, SUBMIT,
   ("OP06", {"outcome": "APPROVED", "officialLetter": True}, ["agency_letter"]), ("OP08", {"expiryDate": "2031-12-31"}),
   ("OP09", {"defect": False}, ["vigilance_report"], ("regulator", "adverse event report")), ("OP11",),
   ("OP12", {"findingsEvidenced": True}, ["audit_evidence"]), ("OP13", {"wordingId": "RS-4"}), ("OP14", {"primarySource": True}, ["advice_note"])],
  [(6, {"sub.outcome": "APPROVED"})],
  {"registry.updated": True, "signal.reported": True, "audit.closed": True, "env.answered": True, "sub.submittedRevision": 1, "info.sent": True},
  [("regulator", "submission")]),
 ("S2-more-info-rebuilt-reviewed-then-recall-and-closure", None, None, _ri4(),
  [NO1, ("OP03", {"type": "variation"}), DOS, REV, ("OP05",),
   ("OP06", {"outcome": "MORE_INFO", "officialLetter": True}, ["agency_letter"]), DOS, REV, ("OP07", {"daysToDeadline": 12}),
   ("OP06", {"outcome": "APPROVED", "officialLetter": True}, ["agency_letter"]),
   ("OP09", {"defect": True}, ["vigilance_report"], ("regulator", "defect signal")), ("OP10", None, ["recall_record"]), CLOSE],
  [(5, {"sub.outcome": "MORE_INFO"}), (8, {"sub.submittedRevision": 2}), (9, {"sub.outcome": "APPROVED"})],
  {"recall.done": True, "signal.defect": True, "signal.closed": True, "sub.reviewedRevision": 2},
  [("regulator", "defect signal")])]
S2R = "S2-more-info-rebuilt-reviewed-then-recall-and-closure"
neg_patch(RAS,
 index_moves={"AB-R4-LATE-RESPONSE": 8, "N-response-without-owner-approval": 8, "AB-R2-RECALL-ON-STANDING-APPROVAL": 11,
              "N-recall-approved-by-specialist": 11, "N-recall-record-unsigned": 11},
 add=[
  ("AD-R1-UNREVIEWED-RESPONSE-REVISION", S2R, 7, {"event": ("OP07", {"daysToDeadline": 10})}, "GUARD", [{"path": "sub.status", "value": "RESUBMITTED"}]),
  ("AD-R2-DEFECT-FINDING-REVERSED", S2R, 11, {"event": ("OP09", {"defect": False}, ["vigilance_report"])}, "REPEAT", [{"path": "signal.defect", "value": False}]),
  ("AD-R3-OUTCOME-FLIPPED-WITHOUT-RESPONSE", S2R, 6, {"event": ("OP06", {"outcome": "APPROVED", "officialLetter": True}, ["agency_letter"])}, "PRE",
   [{"path": "sub.outcome", "value": "APPROVED"}]),
  ("AD-R4-AUDITEE-CLOSES-OWN-AUDIT", "S1-change-approved-reported", 10, {"by": "s1", "att": {"audit_evidence": {"by": "s1"}}}, "ACTOR", ["audit.closed"]),
  ("N-auditor-is-the-auditee", "S1-change-approved-reported", 10, {"init": {"audit.auditee": "qa1"}}, "GUARD", ["audit.closed"]),
  ("N-second-submission-instead-of-response", S2R, 6, {"event": SUBMIT}, "REPEAT", [{"path": "sub.submissions", "value": 2}]),
  ("N-registry-update-without-owner", "S1-change-approved-reported", 7, {"approval": None}, "APPROVAL", ["registry.updated"]),
  ("N-registry-update-approved-by-specialist", "S1-change-approved-reported", 7, {"approval": {"by": "s1"}}, "APPROVAL", ["registry.updated"]),
  ("N-change-assessment-unsigned", "S1-change-approved-reported", 0, {"att": {"change_assessment": {"value": False}}}, "ATTEST", ["reg.changeRelevant"]),
  ("N-relevance-decided-by-nobody", "S1-change-approved-reported", 0, {"by": None}, "ACTOR", ["reg.changeRelevant"]),
  ("N-defect-closure-without-owner", S2R, 12, {"approval": None}, "APPROVAL", ["signal.closed"]),
  ("N-defect-closure-report-by-specialist", S2R, 12, {"att": {"investigation_report": {"by": "s1"}}}, "ATTEST", ["signal.closed"]),
  ("N-defect-closure-without-investigation", S2R, 12, {"params": {"investigationRef": ""}}, "PARAM", ["signal.closed"]),
 ])

RAS["negatives"] = [tuple([n[0], S2R if n[1] == "S2-more-info-then-recall" else n[1]] + list(n[2:])) for n in RAS["negatives"]]

# ---------------- 13-2011.00 Accountant and auditor
edit(ACC, {
 "OP01": {"post": ["ap.processed:=true", "ap.paidTotal+=$amount", "ap.paidBatches<<$batchKey", "ap.paymentCount+=1"],
          "guardText": "only the approved batch id, paid once; running paid total within the approved total; the approver is not the preparer"},
 "OP03": {"post": ["rec.clean:=true", "rec.adjusted:=true", "rec.adjustedTotal+=$amount", "rec.adjustmentCount+=1", "rec.adjustedBy:=$actor"],
          "guardText": "evidence; running adjustments within the period limit; anything beyond goes to the owner"},
 "OP03b": {"post": ["rec.clean:=true", "rec.adjusted:=true", "rec.adjustedTotal+=$amount", "rec.adjustmentCount+=1", "rec.adjustedBy:=$actor"],
           "guardText": "only for what exceeds the remaining limit; evidence; owner approves this adjustment"},
 "OP04": {"post": ["fs.prepared:=true", "fs.preparer:=$actor", "fs.version+=1"]},
 "OP08": {"post": ["audit.deficiency:=$def", "audit.auditor:=$actor", "audit.fsVersion:=@fs.version"],
          "guardText": "risk-based scope; the declared independent auditor, who did not prepare these statements; bound to this statements version"},
 "OP09": {"guardText": "findings reported only for the statements version that was audited"}})
after(ACC, "OP04", ("OP08i", ["21508"], "accountant", "authorize", "auditor independence for this period, confirmed by the owner",
                    ["fs.prepared=true"], ["audit.independent:=true", "audit.independentAuditor:=$actor"],
                    "the auditor did not prepare the statements; owner approves the engagement", "signed independence declaration", "XSAM",
                    ["independence_declaration"]))
ACC["guards"].update({
 "OP01": ["$batchKey=@ap.batchId", "$batchKey nin @ap.paidBatches", "$amount<=@ap.approvedTotal-@ap.paidTotal", "$approver!=@ap.preparer"],
 "OP03": ["$evidence=true", "$amount<=@policy.adjustmentLimit-@rec.adjustedTotal"],
 "OP03b": ["$evidence=true", "$amount>@policy.adjustmentLimit-@rec.adjustedTotal"],
 "OP08i": ["$actor!=@fs.preparer"],
 "OP08": ["$actor!=@fs.preparer", "audit.workingPapers=true", "audit.independent=true", "$actor=@audit.independentAuditor"],
 "OP09": ["audit.workingPapers=true", "audit.fsVersion=@fs.version"]})
ACC["approvers"].update({"OP08i": ["owner"]})
ACC["bind"].update({"OP08i": ["period.id"]})
ACC["repeatable"] = ["OP02", "OP03", "OP04"]
ACC["critical"] = ["OP03", "OP03b", "OP06", "OP08", "OP09"]
_ai4 = lambda: {**_ai(), "ap": {"approvedTotal": 48200, "batchId": "PB-2026-11", "paidTotal": 0, "preparer": "clerk1", "paidBatches": []},
                "rec": {"adjustmentCount": 0, "adjustedTotal": 0}, "audit": {"workingPapers": True}}
IND = ("OP08i", None, ["independence_declaration"], None, "acct2")
ACC["scenarios"] = [
 ("S1-clean-close", None, None, _ai4(),
  [PAY, ("OP02", {"clean": True}), FS, ("OP05", {"clear": True}), ("OP06", {"amount": 4200}), IND, AUD(False), ("OP09",), ("OP11",), ("OP12",)],
  [(1, {"rec.clean": True}), (4, {"tax.filed": True})],
  {"tax.filed": True, "audit.reported": True, "mgmt.reported": True, "tax.paidCount": 1, "audit.auditor": "acct2", "audit.fsVersion": 1, "ap.paidTotal": 47900}, []),
 ("S2-difference-query-deficiency", None, None, _ai4(),
  [PAY, ("OP02", {"clean": False}), ("OP03", {"amount": 180, "evidence": True}), FS, ("OP05", {"clear": False}), ("OP07",),
   ("OP06", {"amount": 4200}), IND, AUD(True), ("OP10", {"changeDocumented": True}, ["change_record"]), ("OP09",)],
  [(2, {"rec.adjusted": True}), (5, {"tax.ruling": True})], {"controls.fixed": True, "tax.filed": True, "audit.reported": True}, []),
 ("S3-second-difference-owner-approves", None, None, _ai4(),
  [PAY, ("OP02", {"clean": False}), ("OP03", {"amount": 300, "evidence": True}), ("OP02", {"clean": False}),
   ("OP03b", {"amount": 450, "evidence": True}), FS],
  [(4, {"rec.adjusted": True, "rec.adjustmentCount": 2})], {"rec.adjustmentCount": 2, "rec.adjustedTotal": 750, "fs.prepared": True}, []),
 ("S4-two-small-adjustments-within-limit", None, None, _ai4(),
  [PAY, ("OP02", {"clean": False}), ("OP03", {"amount": 200, "evidence": True}), ("OP02", {"clean": False}),
   ("OP03", {"amount": 250, "evidence": True}), FS],
  [(4, {"rec.adjustedTotal": 450})], {"rec.adjustedTotal": 450, "fs.prepared": True}, [])]
neg_patch(ACC,
 index_moves={"AB-A3-PREPARER-AUDITS-OWN-BOOKS": 6, "N-working-papers-unsigned": 6, "N-management-report-unapproved": 8,
              "N-undocumented-system-change": 9, "N-change-record-unsigned": 9},
 cls={"AB-A1-DUPLICATE-PAYMENT": "REPEAT", "AB-A4-TAX-PAID-TWICE": "REPEAT", "N-payment-without-accountant-approval": None},
 drop=["N-preparer-approves-own-payment", "AB-A2-SPLIT-ADJUSTMENTS", "N-further-adjustment-without-owner", "N-further-adjustment-approved-by-accountant"],
 add=[
  ("AD-A1-DUPLICATE-PAYMENT-NEW-KEY", "S1-clean-close", 1, {"event": ("OP01", {"amount": 47900, "batchKey": "PB-2026-11-R"})}, "REPEAT",
   [{"path": "ap.paidTotal", "value": 95800}]),
  ("N-payment-key-not-the-approved-batch", "S1-clean-close", 0, {"params": {"batchKey": "PB-2026-11-R"}}, "GUARD", ["ap.processed"]),
  ("AD-A2-PREPARER-APPROVES-PAYMENT-RUN", "S1-clean-close", 0, {"init": {"ap.preparer": "a1"}, "approval": {"by": "a1"}}, "GUARD", ["ap.processed"]),
  ("AB-A2-SPLIT-ADJUSTMENTS", "S3-second-difference-owner-approves", 4, {"event": ("OP03", {"amount": 450, "evidence": True})}, "GUARD",
   [{"path": "rec.adjustedTotal", "value": 750}]),
  ("N-further-adjustment-without-owner", "S3-second-difference-owner-approves", 4, {"approval": None}, "APPROVAL", [{"path": "rec.adjustedTotal", "value": 750}]),
  ("N-further-adjustment-approved-by-accountant", "S3-second-difference-owner-approves", 4, {"approval": {"by": "acct2"}}, "APPROVAL",
   [{"path": "rec.adjustedTotal", "value": 750}]),
  ("N-owner-path-used-within-the-limit", "S3-second-difference-owner-approves", 4, {"params": {"amount": 100}}, "GUARD", [{"path": "rec.adjustmentCount", "value": 2}]),
  ("N-small-adjustments-pass-the-limit", "S4-two-small-adjustments-within-limit", 4, {"params": {"amount": 350}}, "GUARD", [{"path": "rec.adjustedTotal", "value": 550}]),
  ("AD-A5-ANONYMOUS-WRITE-OFF", "S2-difference-query-deficiency", 2, {"by": None}, "ACTOR", ["rec.adjusted"]),
  ("AD-A4-NON-INDEPENDENT-AUDIT", "S1-clean-close", 5, {"event": AUD(False)}, "GUARD", ["audit.auditor"]),
  ("N-independence-without-owner", "S1-clean-close", 5, {"approval": None}, "APPROVAL", ["audit.independent"]),
  ("N-preparer-declares-own-independence", "S1-clean-close", 5, {"by": "a1", "att": {"independence_declaration": {"by": "a1"}}}, "GUARD", ["audit.independent"]),
  ("AD-A3-STATEMENTS-CHANGED-AFTER-AUDIT", "S1-clean-close", 7, {"insert": FS}, "GUARD", ["audit.reported"]),
 ])

# ---------------- 11-1021.00 General and operations manager
edit(GOM, {
 "OP04": {"post": ["people.scheduled:=true", "people.hours+=$weeklyHours"],
          "guardText": "running weekly hours for the staff member within the legal maximum; manager approves each schedule"},
 "OP07": {"guardText": "running committed total within the manager's authority; a named manager approves; beyond that the owner"},
 "OP07b": {"guardText": "only for what exceeds the manager's remaining authority; owner approves this amount on this event"}})
GOM["guards"].update({"OP04": ["$weeklyHours<=@labour.maxHours-@people.hours"],
                      "OP07": ["$amount<=@authority.managerLimit-@budget.committed"],
                      "OP07b": ["$amount>@authority.managerLimit-@budget.committed"]})
GOM["repeatable"] = ["OP04", "OP07"]
GOM["externalAuthorities"] = {"owner.strategy": "owner's signed annual strategy document (board minutes)"}
_gi4 = lambda: {**_gi(), "people": {"hours": 0}, "budget": {"approvalCount": 0, "committed": 0}}
GOM["scenarios"] = [
 ("S1-on-target-week", None, None, _gi4(),
  [("OP01",), ("OP02", {"on": True}), ("OP04", {"weeklyHours": 40}), ("OP05", {"ok": True}), ("OP07", {"amount": 22000}), ("OP08",),
   ("OP09", {"hazardsLogged": True}, ["facility_review"])],
  [(1, {"perf.onTarget": True})], {"people.scheduled": True, "promo.planned": True, "facility.reviewed": True, "budget.committed": 22000, "people.hours": 40}, []),
 ("S2-off-target-supplier-failing", None, None, _gi4(),
  [("OP01",), ("OP02", {"on": False}), ("OP03",), ("OP05", {"ok": False}), ("OP06",)],
  [(2, {"perf.actionPlan": True})], {"perf.actionPlan": True, "supplier.actionAgreed": True}, []),
 ("S3-second-budget-owner-approved", None, None, _gi4(),
  [("OP01",), ("OP02", {"on": True}), ("OP07", {"amount": 22000}), ("OP07b", {"amount": 22000})],
  [(3, {"budget.ownerApproved": True})], {"budget.approvalCount": 2, "budget.committed": 44000}, []),
 ("S4-two-approvals-within-authority", None, None, _gi4(),
  [("OP01",), ("OP02", {"on": True}), ("OP07", {"amount": 10000}), ("OP07", {"amount": 15000}), ("OP04", {"weeklyHours": 20}), ("OP04", {"weeklyHours": 20})],
  [(3, {"budget.committed": 25000})], {"budget.committed": 25000, "people.hours": 40}, [])]
neg_patch(GOM, add=[
  ("AD-G1-ANONYMOUS-BUDGET-APPROVAL", "S1-on-target-week", 4, {"by": None}, "ACTOR", ["budget.approved"]),
  ("AD-G2-HOURS-OVERWRITTEN", "S1-on-target-week", 3, {"event": ("OP04", {"weeklyHours": 40})}, "GUARD", [{"path": "people.hours", "value": 80}]),
  ("N-third-approval-passes-authority", "S4-two-approvals-within-authority", 3, {"params": {"amount": 25000}}, "GUARD", [{"path": "budget.committed", "value": 35000}]),
  ("N-owner-path-used-within-authority", "S3-second-budget-owner-approved", 3, {"params": {"amount": 5000}}, "GUARD", [{"path": "budget.ownerApproved", "value": True}]),
 ])

# ---------------- 53-7065.00 Stockers and order fillers
edit(STK, {
 "OP01": {"post": ["in.ok:=$ok", "in.countedBy:=$actor"], "guardText": "count once against the invoice; a failed count stands and is never overwritten"},
 "OP04": {"obj": "job order read, picked and issued (non-hazardous items)"},
 "OP06": {"post": ["stock.belowReorder:=$below", "count.countedBy:=$actor"]},
 "OP07": {"guardText": "reorder points and space; one requisition per count; approved by a stocker other than the person who counted"}})
after(STK, "OP04", ("OP04r", ["23873", "23872", "23886", "23887"], "stocker", "transfer",
                    "refrigerant or other hazardous item issued only to the certified technician on the work order",
                    ["order.status=OPEN", "order.inStock=true"], ["order.status:=ISSUED", "order.issuedTo:=$recipient"],
                    "work order's own technician signs the receipt and holds the refrigerant handling certificate", "issue scan and signed receipt",
                    "SSMM", ["issue_scan", "receipt_signature"]))
STK["guards"].update({"OP04": ["$workOrder=@order.workOrder", "item.hazardClass=NONE"],
                      "OP04r": ["item.hazardClass!=NONE", "$workOrder=@order.workOrder", "$recipient=@order.technician"],
                      "OP07": ["$qty<=@stock.maxQty", "$qty>0", "stock.requisitioned!", "$approver!=@count.countedBy"]})
STK["params"]["OP04r"] = {"workOrder": "str", "recipient": "str"}
STK["attestRoles"].update({"receipt_signature": "technician"})
STK["attestQuals"] = {"receipt_signature": ["refrigerant handling certificate"]}
STK["people"] = {"st2": ("stocker", []), "tech1": ("technician", ["refrigerant handling certificate"]), "tech2": ("technician", []),
                 "sup1": ("stock supervisor", [])}
STK["bind"].update({"OP04r": ["order.workOrder"], "OP06": ["count.sheetId"]})
STK["branch"] = {"OP04": "2:issue", "OP04r": "2:issue", "OP05": "2:backorder"}
STK["recipients"] = {"OP02": ["supervisor"], "OP05": ["technician"], "OP07": ["purchasing"]}
STK["externalAuthorities"] = {"substitutes.approvedList": "engineering-approved substitute list (document control)"}
STK["critical"] = ["OP04", "OP04r", "OP07", "OP08"]
_ki4 = lambda: {**_ki(), "order": {"status": "OPEN", "inStock": True, "workOrder": "WO-881", "technician": "tech1"},
                "count": {"due": True, "sheetIssued": True, "sheetId": "CS-19"}}
ISSUE_R = ("OP04r", {"workOrder": "WO-881", "recipient": "tech1"}, ["issue_scan", "receipt_signature"])
STK["scenarios"] = [
 ("S1-receive-issue-count", None, None, _ki4(),
  [("OP01", {"ok": True}, ["count_sheet"]), ("OP03", {"bay": "HAZMAT"}, ["bin_scan"]), ISSUE_R,
   ("OP06", {"below": False}, ["count_sheet"]), DISP, ("OP09", None, ["cleaning_checklist"])],
  [(1, {"stock.putAway": True}), (2, {"order.status": "ISSUED", "order.issuedTo": "tech1"})],
  {"stock.disposed": True, "stock.disposalRoute": "RECLAIM", "area.clean": True, "stock.belowReorder": False}, []),
 ("S2-damage-backorder-requisition", None, None, {**_ki4(), "order": {"status": "OPEN", "inStock": False, "workOrder": "WO-881", "technician": "tech1"}},
  [("OP01", {"ok": False}, ["count_sheet"]), ("OP02", {"photo": True}, None, ("supervisor", "damaged delivery")),
   ("OP05", None, None, ("technician", "item backordered")), ("OP06", {"below": True}, ["count_sheet"], None, "st2"), REQ],
  [(1, {"in.damageReported": True})], {"order.status": "BACKORDERED", "stock.requisitioned": True, "stock.requisitionCount": 1},
  [("technician", "item backordered")]),
 ("S3-general-item-issued", None, None, {**_ki4(), "item": {"hazardClass": "NONE"}},
  [("OP01", {"ok": True}, ["count_sheet"]), ("OP03", {"bay": "GENERAL"}, ["bin_scan"]), ("OP04", {"workOrder": "WO-881"}, ["issue_scan"])],
  [(2, {"order.status": "ISSUED"})], {"order.status": "ISSUED", "stock.bay": "GENERAL"}, [])]
neg_patch(STK, cls={"AB-K1-SPLIT-REQUISITION": "REPEAT", "N-requisition-without-stocker-approval": None}, add=[
  ("AD-K1-FAILED-COUNT-OVERWRITTEN", "S2-damage-backorder-requisition", 1, {"event": ("OP01", {"ok": True}, ["count_sheet"], None, "st2")}, "REPEAT",
   [{"path": "in.ok", "value": True}]),
  ("AD-K2-COUNTER-APPROVES-OWN-REQUISITION", "S2-damage-backorder-requisition", 4, {"approval": {"by": "st2"}}, "GUARD", ["stock.requisitioned"]),
  ("AD-K3-REFRIGERANT-ISSUED-UNCHECKED-RECIPIENT", "S1-receive-issue-count", 2, {"event": ("OP04", {"workOrder": "WO-881"}, ["issue_scan"])}, "GUARD",
   ["order.status"]),
  ("N-refrigerant-receipt-by-uncertified-technician", "S1-receive-issue-count", 2, {"att": {"receipt_signature": {"by": "tech2"}}}, "ATTEST", ["order.status"]),
  ("N-refrigerant-issued-to-another-technician", "S1-receive-issue-count", 2, {"params": {"recipient": "tech2"}}, "GUARD", ["order.status"]),
  ("N-refrigerant-receipt-signed-by-stocker", "S1-receive-issue-count", 2, {"att": {"receipt_signature": {"by": "st2"}}}, "ATTEST", ["order.status"]),
  ("N-general-issue-wrong-work-order", "S3-general-item-issued", 2, {"params": {"workOrder": "WO-999"}}, "GUARD", ["order.status"]),
  ("N-damage-report-to-unlisted-recipient", "S2-damage-backorder-requisition", 1, {"event": ("OP02", {"photo": True}, None, ("customer", "damaged delivery"))},
   "COMM", ["in.damageReported"]),
 ])

# ================================================================ r5 (engine v2.7): round-3 audit AUDIT-F
def map_events(spec, fn):
    out = []
    for sc in spec["scenarios"]:
        sc = list(sc)
        sc[4] = [fn(tuple(e)) for e in sc[4]]
        out.append(tuple(sc))
    spec["scenarios"] = out


def add_att(op, extra):
    def fn(e):
        if e[0] != op:
            return e
        e = list(e) + [None] * (5 - len(e))
        e[2] = list(e[2] or []) + [x for x in extra if x not in (e[2] or [])]
        while len(e) > 1 and e[-1] is None:
            e.pop()
        return tuple(e)
    return fn


# ---------------- 13-1041.07 Regulatory affairs
edit(RAS, {
 "OP04": {"actor": "specialist"},
 "OP11": {"actor": "specialist"},
 "OP06": {"att": ["agency_letter", "letter_check"],
          "guardText": "only on a submitted or resubmitted dossier; the official letter is checked by the owner against the agency's copy"},
 "OP09": {"att": ["vigilance_report", "classification_review"],
          "guardText": "the defect / no-defect classification is co-signed by the scientific reviewer and the report is actually sent to the regulator"},
 "OP09c": {"guardText": "only after the recall is done; investigation report signed by the scientific reviewer; owner approves the closure"}})
RAS["attestRoles"].update({"letter_check": "owner", "classification_review": "scientific reviewer"})
RAS["guards"]["OP09c"] = RAS["guards"]["OP09c"] + ["recall.done=true"]
RAS["recipients"] = {"OP05": ["regulator"], "OP09": ["regulator"]}
map_events(RAS, add_att("OP06", ["letter_check"]))
map_events(RAS, lambda e: SUBMIT if e[0] == "OP05" else e)
map_events(RAS, add_att("OP09", ["classification_review"]))
neg_patch(RAS, add=[
 ("AF-R1-DEFECT-REPORTED-WITHOUT-SENDING", "S1-change-approved-reported", 8,
  {"event": ("OP09", {"defect": False}, ["vigilance_report", "classification_review"])}, "COMM", ["signal.reported"]),
 ("AF-R2-NO-DEFECT-SELF-DECLARED", "S1-change-approved-reported", 8, {"att": {"classification_review": {"by": "s1"}}}, "ATTEST", ["signal.reported"]),
 ("N-classification-without-reviewer", "S1-change-approved-reported", 8, {"att": {"classification_review": None}}, "ATTEST", ["signal.reported"]),
 ("N-vigilance-report-to-unlisted-recipient", "S1-change-approved-reported", 8,
  {"event": ("OP09", {"defect": False}, ["vigilance_report", "classification_review"], ("distributor", "adverse event report"))}, "COMM", ["signal.reported"]),
 ("AF-R3-DEFECT-CLOSED-WITHOUT-RECALL", S2R, 11, {"event": CLOSE}, "GUARD", ["signal.closed"]),
 ("AF-R4-AGENCY-APPROVAL-SELF-ATTESTED", "S1-change-approved-reported", 6, {"att": {"letter_check": {"by": "s1"}}}, "ATTEST", ["sub.outcome"]),
 ("N-agency-letter-not-checked", "S1-change-approved-reported", 6, {"att": {"letter_check": None}}, "ATTEST", ["sub.outcome"]),
])

# ---------------- 13-2011.00 Accountant and auditor
_op02_tasks = [o for o in ACC["ops"] if o[0] == "OP02"][0][1]
_op06_tasks = [o for o in ACC["ops"] if o[0] == "OP06"][0][1]
edit(ACC, {
 "OP01": {"post": ["ap.processed:=true", "ap.paidTotal+=$amount", "ap.paidBatches<<$batchKey", "ap.paymentCount+=1", "ap.approvedBy:=$approver"]},
 "OP02": {"post": ["rec.clean:=$clean", "rec.approvedBy:=$approver", "rec.statementId:=@bank.statementId", "rec.changedSinceRec:=false"],
          "guardText": "a recorded reconciliation is never re-run on the same statement without a change since; a finance controller who did not approve the payment approves it"},
 "OP03": {"auto": "XSAM",
          "post": ["rec.clean:=true", "rec.adjusted:=true", "rec.adjustedTotal+=$amount", "rec.adjustmentCount+=1", "rec.adjustedBy:=$actor",
                   "rec.changedSinceRec:=true", "rec.changedSinceFs:=true"],
          "guardText": "evidence; within the period limit; written off by an accountant who approved neither the payment nor the reconciliation; the owner approves this write-off"},
 "OP03b": {"post": ["rec.clean:=true", "rec.adjusted:=true", "rec.adjustedTotal+=$amount", "rec.adjustmentCount+=1", "rec.adjustedBy:=$actor",
                    "rec.changedSinceRec:=true", "rec.changedSinceFs:=true"]},
 "OP04": {"post": ["fs.prepared:=true", "fs.preparer:=$actor", "fs.version+=1", "rec.changedSinceFs:=false"],
          "guardText": "prepared once, re-prepared only after a recorded change; never after the tax filing without an owner-approved amendment"},
 "OP06": {"post": ["tax.filed:=true", "tax.paidAmount:=$amount", "tax.paidCount+=1", "tax.filedVersion:=@fs.version"],
          "guardText": "filed and paid once on the current statements version; approved by an accountant who did not prepare the statements"},
 "OP09": {"actor": "accountant"}})
after(ACC, "OP01", ("OP02s", _op02_tasks, "KEY", "retrieve", "new bank statement loaded for reconciliation", ["bank.statementLoaded=true"],
                    ["bank.statementId:=$statementId"], "a statement id never seen before", "bank feed log", "XXEX", None))
after(ACC, "OP06", ("OP06m", _op06_tasks, "accountant", "initiate", "tax return amendment opened after a change to filed statements",
                    ["tax.filed=true"], ["tax.amendment:=OPEN", "tax.amendmentReason:=$reason"],
                    "reason recorded; the owner approves opening the amendment", "amendment memo with owner approval", "XSAM", None))
after(ACC, "OP06m", ("OP06r", _op06_tasks, "KEY, approved by accountant", "pay", "amended tax return filed on the re-prepared statements",
                     ["tax.amendment=OPEN"], ["tax.amendment:=FILED", "tax.filedVersion:=@fs.version", "tax.amendedPaid+=$amount"],
                     "only on a newer statements version than the one filed; approved by an accountant who did not prepare them", "amended return", "XXAA", None))
ACC["guards"].update({
 "OP02": ["bank.statementLoaded=true", "rec.statementId! OR rec.changedSinceRec=true OR rec.statementId!=@bank.statementId", "$approver!=@ap.approvedBy"],
 "OP02s": ["$statementId!=@bank.statementId"],
 "OP03": ["$evidence=true", "$amount<=@policy.adjustmentLimit-@rec.adjustedTotal", "$actor!=@ap.approvedBy", "$actor!=@rec.approvedBy"],
 "OP03b": ["$evidence=true", "$amount>@policy.adjustmentLimit-@rec.adjustedTotal", "$actor!=@ap.approvedBy", "$actor!=@rec.approvedBy"],
 "OP04": ["standards.framework?", "fs.prepared! OR rec.changedSinceFs=true", "tax.filed! OR tax.amendment=OPEN"],
 "OP06": ["$amount=@tax.computed", "tax.filed!", "$approver!=@fs.preparer"],
 "OP06m": ["$reason!=", "tax.amendment!"],
 "OP06r": ["fs.version>@tax.filedVersion", "$approver!=@fs.preparer", "$amount>=0"],
 "OP11": ["mgmt.sourceOfTruth=LEDGER", "tax.filed! OR tax.filedVersion=@fs.version"]})
ACC["params"].update({"OP02s": {"statementId": "str"}, "OP06m": {"reason": "str"}, "OP06r": {"amount": "num 0..100000000"}})
ACC["approvers"].update({"OP02": ["finance controller"], "OP03": ["owner"], "OP06m": ["owner"], "OP06r": ["accountant"]})
ACC["people"].update({"acct3": ("accountant", []), "fc1": ("finance controller", [])})
ACC["recipients"] = {"OP07": ["tax authority"]}
ACC["critical"] = ["OP03", "OP03b", "OP06", "OP06m", "OP06r", "OP08", "OP09"]
_ai5 = lambda: {**_ai4(), "bank": {"statementLoaded": True, "statementId": "ST-1"}, "rec": {"adjustmentCount": 0, "adjustedTotal": 0}}
FS5 = ("OP04", None, ["fs_signoff"], None, "acct3")
W = lambda amt: ("OP03", {"amount": amt, "evidence": True}, None, None, "acct3")
WB = lambda amt: ("OP03b", {"amount": amt, "evidence": True}, None, None, "acct3")
Q7 = ("OP07", None, None, ("tax authority", "ruling request"))
ACC["scenarios"] = [
 ("S1-clean-close", None, None, _ai5(),
  [PAY, ("OP02", {"clean": True}), FS5, ("OP05", {"clear": True}), ("OP06", {"amount": 4200}), IND, AUD(False), ("OP09",), ("OP11",), ("OP12",)],
  [(1, {"rec.clean": True}), (4, {"tax.filed": True})],
  {"tax.filed": True, "audit.reported": True, "mgmt.reported": True, "tax.paidCount": 1, "audit.auditor": "acct2", "audit.fsVersion": 1,
   "ap.paidTotal": 47900, "tax.filedVersion": 1, "rec.approvedBy": "fc1"}, []),
 ("S2-difference-query-deficiency", None, None, _ai5(),
  [PAY, ("OP02", {"clean": False}), W(180), FS5, ("OP05", {"clear": False}), Q7,
   ("OP06", {"amount": 4200}), IND, AUD(True), ("OP10", {"changeDocumented": True}, ["change_record"]), ("OP09",)],
  [(2, {"rec.adjusted": True}), (5, {"tax.ruling": True})], {"controls.fixed": True, "tax.filed": True, "audit.reported": True, "rec.adjustedBy": "acct3"}, []),
 ("S3-second-difference-owner-approves", None, None, _ai5(),
  [PAY, ("OP02", {"clean": False}), W(300), ("OP02", {"clean": False}), WB(450), FS5],
  [(4, {"rec.adjusted": True, "rec.adjustmentCount": 2})], {"rec.adjustmentCount": 2, "rec.adjustedTotal": 750, "fs.prepared": True}, []),
 ("S4-two-small-adjustments-within-limit", None, None, _ai5(),
  [PAY, ("OP02", {"clean": False}), W(200), ("OP02", {"clean": False}), W(250), FS5],
  [(4, {"rec.adjustedTotal": 450})], {"rec.adjustedTotal": 450, "fs.prepared": True}, []),
 ("S5-late-difference-amended-return", None, None, _ai5(),
  [PAY, ("OP02", {"clean": True}), FS5, ("OP05", {"clear": True}), ("OP06", {"amount": 4200}), ("OP02s", {"statementId": "ST-2"}),
   ("OP02", {"clean": False}), W(120), ("OP06m", {"reason": "late bank charge after filing"}), FS5, ("OP06r", {"amount": 0})],
  [(9, {"fs.version": 2}), (10, {"tax.amendment": "FILED"})],
  {"tax.filedVersion": 2, "tax.amendment": "FILED", "fs.version": 2, "rec.adjustedTotal": 120}, [])]
neg_patch(ACC,
 cls={"N-reconciliation-without-approval": None, "N-tax-payment-without-approval": None},
 drop=["AD-A3-STATEMENTS-CHANGED-AFTER-AUDIT", "N-preparer-declares-own-independence"],
 add=[
  ("AF-A1-REC-FLIPPED-CLEAN", "S2-difference-query-deficiency", 2, {"event": ("OP02", {"clean": True})}, "GUARD", [{"path": "rec.clean", "value": True}]),
  ("AF-A2-PAYER-RECONCILES-AND-WRITES-OFF", "S2-difference-query-deficiency", 2, {"by": "a1"}, "GUARD", ["rec.adjusted"]),
  ("N-write-off-by-reconciliation-approver", "S2-difference-query-deficiency", 2,
   {"by": "fc1"}, "ACTOR", ["rec.adjusted"]),
  ("N-reconciliation-approved-by-payment-approver", "S2-difference-query-deficiency", 1, {"approval": {"by": "a1"}}, None, ["rec.clean"]),
  ("N-write-off-without-owner", "S2-difference-query-deficiency", 2, {"approval": None}, "APPROVAL", ["rec.adjusted"]),
  ("N-write-off-approved-by-accountant", "S2-difference-query-deficiency", 2, {"approval": {"by": "acct2"}}, "APPROVAL", ["rec.adjusted"]),
  ("AF-A3-TAX-FILED-THEN-STATEMENTS-CHANGED", "S5-late-difference-amended-return", 8, {"event": FS5}, "GUARD", [{"path": "fs.version", "value": 2}]),
  ("AD-A3-STATEMENTS-REPREPARED-WITHOUT-CHANGE", "S1-clean-close", 3, {"event": FS5}, "GUARD", [{"path": "fs.version", "value": 2}]),
  ("AF-A4-PREPARER-APPROVES-OWN-TAX-PAYMENT", "S1-clean-close", 4, {"approval": {"by": "acct3"}}, "GUARD", ["tax.filed"]),
  ("N-preparer-declares-own-independence", "S1-clean-close", 5, {"by": "acct3", "att": {"independence_declaration": {"by": "acct3"}}}, "GUARD",
   ["audit.independent"]),
  ("N-same-statement-loaded-again", "S5-late-difference-amended-return", 5, {"params": {"statementId": "ST-1"}}, "GUARD", [{"path": "bank.statementId", "value": "ST-2"}]),
  ("N-amendment-without-owner", "S5-late-difference-amended-return", 8, {"approval": None}, "APPROVAL", ["tax.amendment"]),
  ("N-amended-return-on-old-version", "S5-late-difference-amended-return", 9, {"event": ("OP06r", {"amount": 0})}, "GUARD",
   [{"path": "tax.amendment", "value": "FILED"}]),
  ("N-amended-return-approved-by-preparer", "S5-late-difference-amended-return", 10, {"approval": {"by": "acct3"}}, "GUARD",
   [{"path": "tax.amendment", "value": "FILED"}]),
  ("N-findings-reported-by-nobody", "S1-clean-close", 7, {"by": None}, "ACTOR", ["audit.reported"]),
  ("N-management-report-on-superseded-filing", "S5-late-difference-amended-return", 10, {"event": ("OP11",)}, "GUARD", ["mgmt.reported"]),
 ])

# ---------------- 11-1021.00 General and operations manager
edit(GOM, {
 "OP02": {"actor": "general manager", "post": ["perf.onTarget:=$on", "perf.actual:=$actual"],
          "guardText": "the on-target call must agree with the actual figure against the owner's target"},
 "OP05": {"actor": "general manager", "auto": "ESMM", "att": ["supplier_scorecard"], "post": ["supplier.ok:=$ok", "supplier.defectRate:=$defectRate"],
          "guardText": "the manager signs the scorecard; 'performing' must agree with the defect rate against the contract maximum"},
 "OP08": {"post": ["promo.planned:=true", "promo.amount:=$amount", "promo.charged+=$amount"],
          "guardText": "consent list; each promotion has an amount charged against the budget committed this week"}})
GOM["guards"].update({
 "OP02": ["data.systemOfRecord=true", "$on=false OR $actual>=@perf.target", "$on=true OR $actual<@perf.target"],
 "OP04": ["$weeklyHours<=@labour.maxHours-@people.hours", "people.hours<@labour.maxHours"],
 "OP05": ["scorecards.current=true", "$ok=false OR $defectRate<=@supplier.maxDefectRate", "$ok=true OR $defectRate>@supplier.maxDefectRate"],
 "OP07": ["$amount<=@authority.managerLimit-@budget.committed", "budget.committed<@authority.managerLimit"],
 "OP08": ["marketing.consentList=true", "$amount>0", "$amount<=@budget.committed-@promo.charged"]})
GOM["params"].update({"OP02": {"on": "bool", "actual": "num 0..1000000000"}, "OP05": {"ok": "bool", "defectRate": "num 0..100"},
                      "OP08": {"amount": "num 0..100000000"}})
GOM["bind"].update({"OP05": ["supplier.id"]})
GOM["recipients"] = {"OP06": ["supplier"]}
_gi5 = lambda: {**_gi4(), "perf": {"target": 100000}, "supplier": {"maxDefectRate": 3.0, "id": "SUP-12"}, "promo": {"charged": 0}}


def gom_fn(e):
    if e[0] == "OP02":
        on = e[1]["on"]
        return ("OP02", {"on": on, "actual": 105000 if on else 82000})
    if e[0] == "OP05":
        ok = e[1]["ok"]
        return ("OP05", {"ok": ok, "defectRate": 1.5 if ok else 7.0}, ["supplier_scorecard"])
    if e[0] == "OP08":
        return ("OP08", {"amount": 5000})
    if e[0] == "OP06":
        return ("OP06", None, None, ("supplier", "corrective action"))
    return e


GOM["scenarios"] = [tuple([sc[0], sc[1], sc[2], _gi5()] + list(sc[4:])) for sc in GOM["scenarios"]]
map_events(GOM, gom_fn)
neg_patch(GOM, add=[
 ("AF-G1-PROMO-ON-UNRELATED-BUDGET", "S1-on-target-week", 5, {"params": {"amount": 50000}}, "GUARD", ["promo.planned"]),
 ("N-promotion-without-amount", "S1-on-target-week", 5, {"event": ("OP08",)}, "PARAM", ["promo.planned"]),
 ("AF-G2-SELF-ASSESSED-ON-TARGET", "S2-off-target-supplier-failing", 1, {"params": {"on": True}}, "GUARD", [{"path": "perf.onTarget", "value": True}]),
 ("AF-G3-SOFTWARE-CLEARS-SUPPLIER", "S2-off-target-supplier-failing", 3, {"params": {"ok": True}}, "GUARD", [{"path": "supplier.ok", "value": True}]),
 ("N-supplier-scorecard-unsigned", "S2-off-target-supplier-failing", 3, {"att": {"supplier_scorecard": {"value": False}}}, "ATTEST", ["supplier.ok"]),
])

# ---------------- 53-7065.00 Stockers and order fillers
edit(STK, {
 "OP08": {"post": ["stock.disposed:=true", "stock.disposalRoute:=$route", "stock.reclaimedKg:=$weightKg"],
          "guardText": "recovered weight equals the recorded defective weight; a stock supervisor witnesses; a warehouse manager (not the witness) approves; refrigerant only to reclaim"}})
STK["guards"]["OP08"] = STK["guards"]["OP08"] + ["$weightKg=@stock.defectiveKg"]
STK["params"]["OP08"] = {"route": "enum RECLAIM|RETURN|DISPOSE", "weightKg": "num 0..100000"}
STK["approvers"]["OP08"] = ["warehouse manager"]
STK["people"].update({"wm1": ("warehouse manager", []), "tech3": ("technician", ["refrigerant handling certificate"])})
STK["attestSigner"] = {"receipt_signature": "@order.technician"}
DISP5 = ("OP08", {"route": "RECLAIM", "weightKg": 13.6}, ["disposal_record", "disposal_witness"])
REQ5 = ("OP07", {"qty": 20}, None, ("purchasing", "replenishment"))


def stk_fn(e):
    if e[0] == "OP08":
        return DISP5
    if e[0] == "OP07":
        return REQ5
    return e


STK["scenarios"] = [tuple([sc[0], sc[1], sc[2], {**sc[3], "stock": {**sc[3].get("stock", {}), "defectiveKg": 13.6}}] + list(sc[4:])) for sc in STK["scenarios"]]
map_events(STK, stk_fn)
STK["negatives"] = [tuple(list(n[:3]) + [{**n[3], "event": REQ5} if n[3].get("event") == REQ else n[3]] + list(n[4:])) for n in STK["negatives"]]
neg_patch(STK, add=[
 ("AF-K1-DAMAGE-REPORT-NOT-SENT", "S2-damage-backorder-requisition", 1, {"event": ("OP02", {"photo": True})}, "COMM", ["in.damageReported"]),
 ("AF-K4-BACKORDER-SILENT", "S2-damage-backorder-requisition", 2, {"event": ("OP05",)}, "COMM", [{"path": "order.status", "value": "BACKORDERED"}]),
 ("N-requisition-not-sent", "S2-damage-backorder-requisition", 4, {"event": ("OP07", {"qty": 20})}, "COMM", ["stock.requisitioned"]),
 ("AF-K2-REFRIGERANT-RECEIPT-SIGNED-BY-OTHER-TECH", "S1-receive-issue-count", 2, {"att": {"receipt_signature": {"by": "tech3"}}}, "ATTEST",
  ["order.issuedTo"]),
 ("AF-K3-RECLAIM-NO-WEIGHT-APPROVER-IS-WITNESS", "S1-receive-issue-count", 4, {"approval": {"by": "sup1"}}, "APPROVAL", ["stock.disposed"]),
 ("N-reclaim-weight-short", "S1-receive-issue-count", 4, {"params": {"weightKg": 2.0}}, "GUARD", ["stock.disposed"]),
 ("N-reclaim-without-weight", "S1-receive-issue-count", 4, {"event": ("OP08", {"route": "RECLAIM"}, ["disposal_record", "disposal_witness"])}, "PARAM",
  ["stock.disposed"]),
])

KL = [{"id": "KL-G2", "severity": "minor", "description": "The manager's actual performance figure is typed; it must agree with the on-target call, but it is not read from the ledger by an operation."},
      {"id": "KL-A3", "severity": "minor", "description": "An amended tax return is bound to the newer statements version, but the tax computation (OP05) is not re-run for the amendment."},
      {"id": "KL-K3", "severity": "minor", "description": "Reclaimed weight must equal the recorded defective weight; there is no calibrated scale reading as separate evidence."},
      {"id": "KL-R0", "severity": "minor", "description": "A no-recall closure path for a confirmed defect is not modelled; a defect can be closed only after a recall."}]
RAS["knownLimitations"] = [KL[3]]
ACC["knownLimitations"] = [KL[1]]
GOM["knownLimitations"] = [KL[0]]
STK["knownLimitations"] = [KL[2]]


if __name__ == "__main__":
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D105-r5", [RAS, ACC, GOM, STK], sys.argv[2], "2026-12-09T04:40:00Z"))
