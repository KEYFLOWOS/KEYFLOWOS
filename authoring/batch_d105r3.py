"""CL-ONET-20261209-D105-r3: 13-1041.07, 13-2011.00, 11-1021.00, 53-7065.00 under engine v2.2, after the independent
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

if __name__ == "__main__":
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D105-r3", [RAS, ACC, GOM, STK], sys.argv[2], "2026-12-09T03:20:00Z"))
