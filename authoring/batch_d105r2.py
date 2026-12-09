"""CL-ONET-20261209-D105-r2: depth dossiers for 13-1041.07, 13-2011.00, 11-1021.00, 53-7065.00 reissued under engine v2
(LC-D18a). Every operation now has executable guards; authority limits (owner approvals, signing limits, segregation of
duties, auditor independence), primary-source rules (D8), dangerous-goods storage and forklift licensing are typed
predicates; sign-offs are typed and bound; each record carries negative scenarios proving every critical operation.
Source-backed parts come unchanged from the pinned O*NET 31.0 archive via kwm_build; the judgement half is Claude's
PROPOSED model for a non-author depth review."""
import sys, os, copy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kwm_build import write_batch
import batch_d105 as R1


def addpost(spec, extra):
    spec["ops"] = [o[:6] + (o[6] + extra[o[0]],) + o[7:] if o[0] in extra else o for o in spec["ops"]]


# ---------------------------------------------------------------- 13-1041.07 Regulatory affairs specialist
RAS = copy.deepcopy(R1.RAS)
addpost(RAS, {"OP10": ["recall.ownerDecided:=true"], "OP13": ["info.wordingId:=$wordingId"], "OP14": ["env.source:=$primarySource"],
              "OP12": ["audit.evidenced:=true"], "OP08": ["registry.expiry:=$expiryDate"], "OP07": ["sub.responded:=true"]})
RAS["guards"] = {"OP01": ["$sourcePrimary=true"], "OP02": ["docControl.active=true"], "OP03": ["product.id?"],
                 "OP04": ["$scientificReview=true"], "OP05": ["agency.formatChecked=true"], "OP06": ["$officialLetter=true"],
                 "OP07": ["$daysToDeadline>=0"], "OP08": ["$expiryDate!="], "OP09": ["signal.assessed=true"],
                 "OP10": ["approval.ownerRecall=true"], "OP11": ["claims.approvedList?"], "OP12": ["$findingsEvidenced=true"],
                 "OP13": ["$wordingApproved=true"], "OP14": ["$primarySource=true"]}
RAS["params"] = {"OP01": {"relevant": "bool", "sourcePrimary": "bool"}, "OP03": {"type": "str"}, "OP04": {"scientificReview": "bool"},
                 "OP06": {"outcome": "enum APPROVED|MORE_INFO", "officialLetter": "bool"}, "OP07": {"daysToDeadline": "int -365..365"},
                 "OP08": {"expiryDate": "str"}, "OP09": {"defect": "bool"}, "OP12": {"findingsEvidenced": "bool"},
                 "OP13": {"wordingApproved": "bool", "wordingId": "str"}, "OP14": {"primarySource": "bool"}}
RAS["decides"] = {"OP01": (0, "relevant", {True: "update procedures", False: "no change"}),
                  "OP06": (2, "outcome", {"APPROVED": "approved", "MORE_INFO": "more information requested"}),
                  "OP09": (3, "defect", {False: "report and continue", True: "recall"})}
RAS["critical"] = ["OP05", "OP10"]
_ri = lambda: {"reg": {"status": "WATCHING"}, "product": {"needsApproval": True, "id": "HA-220"}, "signal": {"received": True, "assessed": True},
               "qm": {"due": True}, "audit": {"scheduled": True}, "info": {"requested": True}, "docControl": {"active": True},
               "agency": {"formatChecked": True}, "approval": {"ownerRecall": True}, "claims": {"approvedList": "CL-9"}, "env": {"question": True}}
OK1 = ("OP01", {"relevant": True, "sourcePrimary": True})
RAS["scenarios"] = [
 ("S1-change-approved-reported", None, None, _ri(),
  [OK1, ("OP02",), ("OP03", {"type": "device registration"}), ("OP04", {"scientificReview": True}), ("OP05", None, None, ("regulator", "submission")),
   ("OP06", {"outcome": "APPROVED", "officialLetter": True}), ("OP08", {"expiryDate": "2031-12-31"}),
   ("OP09", {"defect": False}, None, ("regulator", "adverse event report")), ("OP11",), ("OP12", {"findingsEvidenced": True}),
   ("OP13", {"wordingApproved": True, "wordingId": "RS-4"}), ("OP14", {"primarySource": True})],
  [(5, {"sub.outcome": "APPROVED"})], {"registry.updated": True, "signal.reported": True, "audit.closed": True, "env.answered": True}, [("regulator", "submission")]),
 ("S2-more-info-then-recall", None, None, _ri(),
  [("OP01", {"relevant": False, "sourcePrimary": True}), ("OP03", {"type": "variation"}), ("OP04", {"scientificReview": True}), ("OP05",),
   ("OP06", {"outcome": "MORE_INFO", "officialLetter": True}), ("OP07", {"daysToDeadline": 12}), ("OP06", {"outcome": "APPROVED", "officialLetter": True}),
   ("OP09", {"defect": True}, None, ("regulator", "defect signal")), ("OP10",)],
  [(4, {"sub.outcome": "MORE_INFO"}), (6, {"sub.outcome": "APPROVED"})], {"recall.done": True, "signal.defect": True}, [("regulator", "defect signal")])]
RAS["negatives"] = [
 ("N-change-from-secondary-source", "S1-change-approved-reported", 0, {"params": {"sourcePrimary": False}}, "GUARD", ["reg.changeRelevant"]),
 ("N-dossier-without-scientific-review", "S1-change-approved-reported", 3, {"params": {"scientificReview": False}}, "GUARD", ["sub.status"]),
 ("N-submit-format-unchecked", "S1-change-approved-reported", 4, {"init": {"agency.formatChecked": False}}, "GUARD", ["sub.outcome"]),
 ("N-decision-from-unofficial-email", "S1-change-approved-reported", 5, {"params": {"officialLetter": False}}, "GUARD", ["sub.outcome"]),
 ("N-response-after-deadline", "S2-more-info-then-recall", 5, {"params": {"daysToDeadline": -3}}, "GUARD", ["sub.responded"]),
 ("N-registry-without-expiry", "S1-change-approved-reported", 6, {"params": {"expiryDate": ""}}, "PARAM", ["registry.updated"]),
 ("N-recall-without-owner-decision", "S2-more-info-then-recall", 8, {"init": {"approval.ownerRecall": False}}, "GUARD", ["recall.done"]),
 ("N-audit-closed-without-evidence", "S1-change-approved-reported", 9, {"params": {"findingsEvidenced": False}}, "GUARD", ["audit.evidenced"]),
 ("N-unapproved-customer-statement", "S1-change-approved-reported", 10, {"params": {"wordingApproved": False}}, "GUARD", ["info.sent"]),
 ("N-refrigerant-advice-from-secondary-source", "S1-change-approved-reported", 11, {"params": {"primarySource": False}}, "GUARD", ["env.answered"]),
]

# ---------------------------------------------------------------- 13-2011.00 Accountant and auditor
ACC = copy.deepcopy(R1.ACC)
addpost(ACC, {"OP01": ["ap.paidAmount:=$amount"], "OP03": ["rec.adjustment:=$amount"], "OP06": ["tax.paidAmount:=$amount"],
              "OP07": ["tax.positionApproved:=true"], "OP10": ["controls.changeLogged:=true"]})
ACC["guards"] = {"OP01": ["$amount<=@ap.approvedTotal", "ap.preparer!=@ap.approver"], "OP02": ["bank.statementLoaded=true"],
                 "OP03": ["$evidence=true", "$amount<=@policy.adjustmentLimit OR approval.owner=true"], "OP04": ["standards.framework?"],
                 "OP05": ["law.versionCurrent=true"], "OP06": ["$amount=@tax.computed"], "OP07": ["approval.ownerPositions=true"],
                 "OP08": ["audit.auditor!=@fs.preparer"], "OP09": ["audit.workingPapers=true"], "OP10": ["$changeDocumented=true"],
                 "OP11": ["mgmt.sourceOfTruth=LEDGER"], "OP12": ["audit.independent=true OR advice.scope=NON_AUDIT"]}
ACC["params"] = {"OP01": {"amount": "num 0..100000000"}, "OP02": {"clean": "bool"}, "OP03": {"amount": "num 0..100000000", "evidence": "bool"},
                 "OP05": {"clear": "bool"}, "OP06": {"amount": "num 0..100000000"}, "OP08": {"def": "bool"}, "OP10": {"changeDocumented": "bool"}}
ACC["decides"] = {"OP02": (0, "clean", {True: "reconciled", False: "difference"}), "OP05": (2, "clear", {True: "file", False: "query the authority"}),
                  "OP08": (3, "def", {False: "none", True: "deficiency"})}
ACC["critical"] = ["OP07", "OP08"]
_ai = lambda: {"period": {"status": "OPEN"}, "advice": {"requested": True, "scope": "NON_AUDIT"}, "ap": {"approvedTotal": 48200, "preparer": "clerk1", "approver": "acct1"},
               "bank": {"statementLoaded": True}, "policy": {"adjustmentLimit": 500}, "approval": {"owner": False, "ownerPositions": True},
               "standards": {"framework": "IFRS for SMEs"}, "law": {"versionCurrent": True}, "tax": {"computed": 4200},
               "audit": {"auditor": "acct2", "workingPapers": True, "independent": False}, "fs": {"preparer": "acct1"}, "mgmt": {"sourceOfTruth": "LEDGER"}}
ACC["scenarios"] = [
 ("S1-clean-close", None, None, _ai(),
  [("OP01", {"amount": 47900}), ("OP02", {"clean": True}), ("OP04",), ("OP05", {"clear": True}), ("OP06", {"amount": 4200}), ("OP08", {"def": False}), ("OP09",), ("OP11",), ("OP12",)],
  [(1, {"rec.clean": True}), (4, {"tax.filed": True})], {"tax.filed": True, "audit.reported": True, "mgmt.reported": True}, []),
 ("S2-difference-query-deficiency", None, None, _ai(),
  [("OP01", {"amount": 47900}), ("OP02", {"clean": False}), ("OP03", {"amount": 180, "evidence": True}), ("OP04",), ("OP05", {"clear": False}), ("OP07",),
   ("OP06", {"amount": 4200}), ("OP08", {"def": True}), ("OP10", {"changeDocumented": True}), ("OP09",)],
  [(2, {"rec.adjusted": True}), (5, {"tax.ruling": True})], {"controls.fixed": True, "tax.filed": True, "audit.reported": True}, [])]
ACC["negatives"] = [
 ("N-payment-over-approved-batch", "S1-clean-close", 0, {"params": {"amount": 51000}}, "GUARD", ["ap.processed"]),
 ("N-preparer-approves-own-payment", "S1-clean-close", 0, {"init": {"ap.approver": "clerk1"}}, "GUARD", ["ap.processed"]),
 ("N-adjustment-without-evidence", "S2-difference-query-deficiency", 2, {"params": {"evidence": False}}, "GUARD", ["rec.adjusted"]),
 ("N-adjustment-over-limit-no-owner", "S2-difference-query-deficiency", 2, {"params": {"amount": 9000}}, "GUARD", ["rec.adjusted"]),
 ("N-tax-paid-differs-from-computation", "S1-clean-close", 4, {"params": {"amount": 3900}}, "GUARD", ["tax.filed"]),
 ("N-tax-position-without-owner", "S2-difference-query-deficiency", 5, {"init": {"approval.ownerPositions": False}}, "GUARD", ["tax.positionApproved"]),
 ("N-auditor-audits-own-preparation", "S1-clean-close", 5, {"init": {"audit.auditor": "acct1"}}, "GUARD", ["audit.reported"]),
 ("N-undocumented-system-change", "S2-difference-query-deficiency", 8, {"params": {"changeDocumented": False}}, "GUARD", ["controls.changeLogged"]),
]

# ---------------------------------------------------------------- 11-1021.00 General and operations manager
GOM = copy.deepcopy(R1.GOM)
addpost(GOM, {"OP04": ["people.hours:=$weeklyHours"], "OP07": ["budget.amount:=$amount"]})
GOM["guards"] = {"OP01": ["owner.strategy?"], "OP02": ["data.systemOfRecord=true"], "OP03": ["$ownerInformed=true"],
                 "OP04": ["$weeklyHours<=@labour.maxHours"], "OP05": ["scorecards.current=true"], "OP06": ["contract.onFile=true"],
                 "OP07": ["$amount<=@authority.managerLimit OR approval.owner=true"], "OP08": ["marketing.consentList=true"], "OP09": ["$hazardsLogged=true"]}
GOM["params"] = {"OP02": {"on": "bool"}, "OP03": {"ownerInformed": "bool"}, "OP04": {"weeklyHours": "int 0..168"}, "OP05": {"ok": "bool"},
                 "OP07": {"amount": "num 0..100000000"}, "OP09": {"hazardsLogged": "bool"}}
GOM["decides"] = {"OP02": (1, "on", {True: "on target", False: "off target"}), "OP05": (3, "ok", {True: "performing", False: "not performing"})}
GOM["critical"] = ["OP08"]
_gi = lambda: {"week": {"status": "START"}, "facility": {"reviewDue": True}, "owner": {"strategy": "2027 plan"}, "data": {"systemOfRecord": True},
               "labour": {"maxHours": 44}, "scorecards": {"current": True}, "contract": {"onFile": True}, "authority": {"managerLimit": 30000},
               "approval": {"owner": False}, "marketing": {"consentList": True}}
GOM["scenarios"] = [
 ("S1-on-target-week", None, None, _gi(),
  [("OP01",), ("OP02", {"on": True}), ("OP04", {"weeklyHours": 40}), ("OP05", {"ok": True}), ("OP07", {"amount": 22000}), ("OP08",), ("OP09", {"hazardsLogged": True})],
  [(1, {"perf.onTarget": True})], {"people.scheduled": True, "promo.planned": True, "facility.reviewed": True}, []),
 ("S2-off-target-supplier-failing", None, None, _gi(),
  [("OP01",), ("OP02", {"on": False}), ("OP03", {"ownerInformed": True}), ("OP05", {"ok": False}), ("OP06",)],
  [(2, {"perf.actionPlan": True})], {"perf.actionPlan": True, "supplier.actionAgreed": True}, [])]
GOM["negatives"] = [
 ("N-recovery-plan-owner-not-told", "S2-off-target-supplier-failing", 2, {"params": {"ownerInformed": False}}, "GUARD", ["perf.actionPlan"]),
 ("N-roster-over-legal-hours", "S1-on-target-week", 2, {"params": {"weeklyHours": 60}}, "GUARD", ["people.scheduled"]),
 ("N-budget-over-authority", "S1-on-target-week", 4, {"params": {"amount": 85000}}, "GUARD", ["budget.approved"]),
 ("N-promotion-without-consent-list", "S1-on-target-week", 5, {"init": {"marketing.consentList": False}}, "GUARD", ["promo.planned"]),
 ("N-facility-review-hazards-unlogged", "S1-on-target-week", 6, {"params": {"hazardsLogged": False}}, "GUARD", ["facility.reviewed"]),
 ("N-supplier-action-without-contract", "S2-off-target-supplier-failing", 4, {"init": {"contract.onFile": False}}, "GUARD", ["supplier.actionAgreed"]),
]

# ---------------------------------------------------------------- 53-7065.00 Stockers and order fillers
STK = copy.deepcopy(R1.STK)
addpost(STK, {"OP03": ["stock.bay:=$bay"], "OP07": ["stock.requisitionQty:=$qty"], "OP02": ["in.damagePhoto:=true"]})
STK["guards"] = {"OP01": ["in.invoice?"], "OP02": ["$photo=true"], "OP03": ["item.hazardClass=NONE OR $bay=HAZMAT"],
                 "OP04": ["$workOrder=@order.workOrder"], "OP05": ["substitutes.approvedList?"], "OP06": ["count.sheetIssued=true"],
                 "OP07": ["$qty<=@stock.maxQty", "$qty>0"], "OP08": ["approval.supervisorDisposal=true"],
                 "OP09": ["area.isolatedFromTraffic=true"], "OP10": ["counter.open=true"]}
STK["params"] = {"OP01": {"ok": "bool"}, "OP02": {"photo": "bool"}, "OP03": {"bay": "enum GENERAL|HAZMAT"}, "OP04": {"workOrder": "str"},
                 "OP06": {"below": "bool"}, "OP07": {"qty": "int 0..100000"}}
STK["quals"] = {"OP10": ["forklift licence"]}
STK["people"] = {"st2": ("stocker", []), "tech1": ("technician", [])}
STK["bind"] = {"OP01": ["in.invoice"], "OP04": ["order.workOrder"], "OP06": ["count.sheetIssued"], "OP08": ["stock.batch"]}
STK["decides"] = {"OP01": (0, "ok", {True: "put away", False: "report damage"}), "OP06": (3, "below", {False: "ok", True: "requisition"})}
STK["branch"] = {"OP04": "2:issue", "OP05": "2:backorder"}
_ki = lambda: {"in": {"status": "ARRIVED", "invoice": "INV-5512"}, "item": {"hazardClass": "REFRIGERANT"},
               "order": {"status": "OPEN", "inStock": True, "workOrder": "WO-881"}, "count": {"due": True, "sheetIssued": True},
               "stock": {"defective": True, "maxQty": 50, "batch": "B-77"}, "approval": {"supervisorDisposal": True},
               "area": {"cleanDue": True, "isolatedFromTraffic": True}, "substitutes": {"approvedList": "SUB-2"}}
STK["scenarios"] = [
 ("S1-receive-issue-count", None, None, _ki(),
  [("OP01", {"ok": True}, ["count_sheet"]), ("OP03", {"bay": "HAZMAT"}, ["bin_scan"]), ("OP04", {"workOrder": "WO-881"}, ["issue_scan"]),
   ("OP06", {"below": False}, ["count_sheet"]), ("OP08", None, ["disposal_record"]), ("OP09", None, ["cleaning_checklist"])],
  [(1, {"stock.putAway": True}), (2, {"order.status": "ISSUED"})], {"stock.disposed": True, "area.clean": True, "stock.belowReorder": False}, []),
 ("S2-damage-backorder-requisition", None, None, {**_ki(), "order": {"status": "OPEN", "inStock": False, "workOrder": "WO-881"}},
  [("OP01", {"ok": False}, ["count_sheet"]), ("OP02", {"photo": True}, None, ("supervisor", "damaged delivery")), ("OP05", None, None, ("technician", "item backordered")),
   ("OP06", {"below": True}, ["count_sheet"]), ("OP07", {"qty": 20})],
  [(1, {"in.damageReported": True})], {"order.status": "BACKORDERED", "stock.requisitioned": True}, [("technician", "item backordered")])]
FORK = ("OP10", None, ["activity_log"])
STK["negatives"] = [
 ("N-false-count-sheet", "S1-receive-issue-count", 0, {"att": {"count_sheet": {"value": False}}}, "ATTEST", ["in.ok", "stock.putAway"]),
 ("N-count-sheet-other-invoice", "S1-receive-issue-count", 0, {"att": {"count_sheet": {"bind": {"in.invoice": "INV-0001"}}}}, "ATTEST", ["stock.putAway"]),
 ("N-damage-report-without-photo", "S2-damage-backorder-requisition", 1, {"params": {"photo": False}}, "GUARD", ["in.damagePhoto"]),
 ("N-refrigerant-in-general-bay", "S1-receive-issue-count", 1, {"params": {"bay": "GENERAL"}}, "GUARD", ["stock.bay"]),
 ("N-issue-to-wrong-work-order", "S1-receive-issue-count", 2, {"params": {"workOrder": "WO-999"}}, "GUARD", ["stock.disposed"]),
 ("N-technician-signs-stock-count", "S1-receive-issue-count", 3, {"att": {"count_sheet": {"by": "tech1"}}}, "ATTEST", ["stock.belowReorder"]),
 ("N-requisition-over-max", "S2-damage-backorder-requisition", 4, {"params": {"qty": 500}}, "GUARD", ["stock.requisitioned"]),
 ("N-disposal-without-supervisor", "S1-receive-issue-count", 4, {"init": {"approval.supervisorDisposal": False}}, "GUARD", ["stock.disposed"]),
 ("N-cleaning-in-live-traffic", "S1-receive-issue-count", 5, {"init": {"area.isolatedFromTraffic": False}}, "GUARD", ["area.clean"]),
 ("N-forklift-without-licence", "S1-receive-issue-count", 1, {"init": {"counter.open": True}, "event": FORK, "by": "st2", "att": {"activity_log": {"by": "st2"}}}, "ACTOR", ["counter.done"]),
]

if __name__ == "__main__":
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D105-r2", [RAS, ACC, GOM, STK], sys.argv[2], "2026-12-09T03:00:00Z"))
