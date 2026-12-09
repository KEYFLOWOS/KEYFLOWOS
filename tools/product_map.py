#!/usr/bin/env python3
"""WP8 product capability map (read-only analysis, LC-D22b amended).

Maps every operation in one or more Atlas dossier payloads to the KEYFLOW OS
product on a git ref (default origin/main) and classifies it

    proven   code AND a test implement the behaviour, including the guard
    partial  code exists, but a guard the dossier needs (or its test) is absent
    missing  no product code for the operation's action
    unsafe   product code exists that contradicts a dossier guard
    unknown  could not be determined from the evidence table

It never writes to the repository. It only reads the ref with
`git show <ref>:<path>` and `git grep <pattern> <ref>`.

Method
------
1. Each operation is split into requirements:
   - ACTION: the semantic capability that owns the verb + object
     (CAPABILITIES below, first match wins).
   - GUARDS: guard classes derived mechanically from the operation's fields
     (approverRoles, qualifications, humanAttestation, recipients, the guard
     expressions themselves); GUARD_MECHANISMS says which product mechanism
     owns each class and how far it is proven.
2. Every evidence reference (code path, test path + test title) is checked to
   exist on the ref. A 'proven' entry whose test reference cannot be found is
   downgraded to 'unknown'; a missing code path downgrades to 'unknown'.
3. Tool contracts (family, effectClass, idempotency, reversibility, riskTier,
   manual route) are read from apps/server/src/modules/ai/flow-tool-registry.ts;
   v1 KEY sight from apps/server/src/modules/ai/v1-tool-allowlist.ts; voice
   tools from apps/server/src/modules/phone-voice/phone-voice.service.ts.
4. Operation class = unsafe if any requirement is unsafe; else missing if the
   ACTION is missing; else unknown if the ACTION is unknown; else partial if
   any requirement is partial/missing/unknown; else proven.

Usage
-----
  python3 tools/product_map.py --repo /home/claude/kfcoord --ref origin/main \
      --json /tmp/wp8.json /home/claude/out/CL-ONET-20261209-D001-r8.json ...
"""
from __future__ import annotations

import argparse
import collections
import json
import re
import subprocess
import sys
from typing import Any

KERNELS = {
    "K1": "Tenant Genesis & Identity",
    "K2": "Human Authority & Organization",
    "K3": "KEY Authority & Governance",
    "K4": "Business Knowledge",
    "K5": "Capability Fabric",
    "K6": "State Transition",
    "K7": "Temporal / Event / Workflow",
    "K8": "Evidence & Outcome",
    "K9": "Integration & External Reality",
    "K10": "Financial Truth",
    "K11": "Recovery & Reliability",
    "K12": "Engineering Control Plane",
}
KERNEL_SOURCE = "docs/intelligence/12-KERNEL-PROGRAMME.md"

S = "apps/server/src/"
M = S + "modules/"

# --------------------------------------------------------------------------
# Semantic capabilities (ACTION owners). match: list of (verbs or None,
# object regex, actor regex or None). First match wins, so specific entries
# come first. status is the status of the ACTION itself before guards.
# tests: (path, title substring) pairs that must exist on the ref.
# --------------------------------------------------------------------------
CAPABILITIES: list[dict[str, Any]] = [
    # ---- hazards with no product home -------------------------------------
    dict(id="emergency-call", kernel="K7", name="Emergency-services call route",
         match=[(["escalate"], r"emergency services", None)],
         status="missing",
         note="no emergency-call capability, roster or bound emergency recipient in the product; "
              "'emergency' appears only in healthcare-privacy kill-switch and KEY tone services"),
    dict(id="refrigerant-log", kernel="K6", name="Refrigerant recovery/charge log",
         match=[(None, r"refrigerant|charged by weight|recovery cylind|recovery short", None)],
         status="missing", note="no refrigerant register, cylinder or charge model"),
    dict(id="physical-isolation", kernel="K6", name="Lockout / isolation and energy state",
         match=[(None, r"lockout|personal lock|own .*lock|rework lock|re-energis|isolat", None)],
         status="missing", note="no lockout/tagout, energy-epoch or personal-lock model"),
    dict(id="clinical-observation", kernel="K6", name="Vital signs and clinical limits",
         match=[(None, r"vital|pulse|temperature|respiration|out-of-range", None)],
         status="missing", note="no vital-sign or limits model; healthcare-privacy blocks autonomous diagnosis only"),
    dict(id="medication", kernel="K6", name="Medication direction and administration",
         match=[(None, r"medicine|medication|dose", None)],
         status="missing", note="no medication, direction or administration-record model"),
    dict(id="home-care-visit", kernel="K6", name="Home-care visit and care-plan lifecycle",
         match=[(None, r"visit record|care plan|start of care|on arrival|at the door|consent withdrawal|unsafe home|"
                       r"visit after a no-answer", None),
                (None, r".", r"^home health aide$")],
         status="missing", note="no visit/care-plan entity; nearest analogues Booking, ProjectTask, EventCheckIn carry none of the care-plan state"),
    dict(id="clinical-record", kernel="K6", name="Clinical episode (exam, plan of care, treatment, progress, discharge)",
         match=[(None, r"referral review|examination|functional|plan discharge|goal (not yet )?met|"
                       r"goals, re-evaluation|chart: prognosis|discharge summary|home programme|"
                       r"manual therapy|physical agents|declined treatment|outside scope|right practitioner", None)],
         status="missing", note="no patient episode, plan-of-care or clinical chart model"),
    dict(id="measurement-test", kernel="K8", name="Structured test/measurement result with pass/fail",
         match=[(["measure"], r".", None)],
         status="missing", note="evidence accepts free attachments only; no typed reading, unit, spec or pass/fail branch"),
    dict(id="licensing", kernel="K6", name="Licence examination and issue",
         match=[(None, r"licence issued|applicant tested|licence fee", None)],
         status="missing", note="no licence register; payments exist but are not bound to an applicant licence"),
    dict(id="regulator-report", kernel="K9", name="Statutory/regulator report",
         match=[(None, r"\bHSE\b|regulator|statutory report", None)],
         status="missing", note="no regulator recipient, deadline or filing record"),
    dict(id="recruiting", kernel="K2", name="Vacancy, applicant, checks, hiring and badge",
         match=[(None, r"vacancy|applicant|application screened|background check|badge|hiring decision|"
                       r"recruitment, hiring", None)],
         status="missing", note="no vacancy/applicant/background-check/badge model"),
    dict(id="identity-verification", kernel="K1", name="Caller/requester identity verification against a record",
         match=[(None, r"two identifiers|identity not verified|requester and employee record matched", None)],
         status="missing", note="no caller verification step; phone receptionist tools act without one"),
    dict(id="insurance-claim", kernel="K10", name="Claim to insurer or payer",
         match=[(None, r"claim to the insurer|insurer or payer|workers' compensation claim|benefit .* claim", None)],
         status="missing", note="no claims model"),
    dict(id="cheque-handling", kernel="K10", name="Cheque verification and limits",
         match=[(None, r"cheque", None)], status="missing", note="no cheque model"),
    dict(id="bid-tender", kernel="K10", name="Sealed bids / tender opening",
         match=[(None, r"sealed bid|bids? from the shortlist|bids on price|invitation to bid|lost-bid", None)],
         status="missing", note="procurement has requests and vendor selection, no bid or sealed-opening record"),
    # ---- approvals --------------------------------------------------------
    dict(id="customer-authorization", kernel="K6", name="Customer/client authorisation of work, price or quote",
         match=[(["approve", "authorize", "consent"], r".", r"^(customer|client)$")],
         tools=["commerce_convert_quote"],
         code=[M + "change-orders/change-order.service.ts", M + "commerce/quote-workflow.ts"],
         tests=[(M + "commerce/quote-workflow.spec.ts", "QW-02")],
         status="partial",
         note="quote ACCEPTED is a staff-set status; ChangeOrder.approvedBy is a free field; no customer signature bound to price/limit"),
    dict(id="spend-approval", kernel="K3", name="Spend / quote / PO approval with authority tiers",
         match=[(["approve", "authorize", "escalate"], r"expenditure|spend|spending|above (the )?(estimator's |agent's )?(limit|authority)|"
                                                       r"single-source|requisition against the budget|purchase order|PO above", None)],
         tools=["approval_create_request", "approval_decide_step", "approval_list", "expenses_create"],
         code=[M + "approvals/approval-request.service.ts", M + "governance/authority-matrix.service.ts"],
         tests=[(M + "governance/authority-matrix.spec.ts", "detects cumulative rolling-window anti-splitting"),
                (M + "governance/authority-matrix.spec.ts", "enforces dual-founder reserved-matter quorum"),
                (M + "approvals/approval-request.service.spec.ts", "approves a step and advances to next")],
         events=["approval.* (approval-request.service.ts emitEvent)"],
         status="proven"),
    dict(id="hr-approval", kernel="K2", name="HR / personnel decision approval",
         match=[(["approve", "reject"], r"warning|dismissal|change rejected|hiring", None)],
         tools=["approval_create_request", "approval_decide_step"],
         code=[M + "approvals/approval-request.service.ts"],
         tests=[(M + "approvals/approval-request.service.spec.ts", "rejects a step and resolves request")],
         status="partial", note="generic ApprovalRequest; no personnel-action record it gates"),
    # ---- consent ----------------------------------------------------------
    dict(id="consent-ledger", kernel="K3", name="Revocable consent ledger",
         match=[(["consent"], r".", None)],
         code=[M + "governance/healthcare-privacy.service.ts"],
         tests=[(M + "governance/healthcare-privacy.spec.ts", "enforces revocable & expirable Consent Ledger")],
         status="proven", note="consent ledger is consulted only inside governance (referral, meeting, relationship-crm)"),
    # ---- finance ----------------------------------------------------------
    dict(id="invoicing", kernel="K10", name="Invoice / statement issue",
         match=[(["invoice"], r".", None), (["notify"], r"statement of the balance", None)],
         tools=["commerce_create_invoice", "commerce_send_invoice", "commerce_update_invoice"],
         code=[M + "commerce/invoice-workflow.service.ts"],
         tests=[(M + "commerce/invoice-workflow.service.spec.ts", "multiple partials sum"),
                (M + "commerce/invoice-status-contract.spec.ts", "a body WITHOUT status is rejected")],
         status="proven"),
    dict(id="pricing-quote", kernel="K10", name="Pricing and quotation",
         match=[(["price", "quote"], r".", None)],
         tools=["commerce_create_quote", "commerce_convert_quote"],
         code=[M + "commerce/pricing.service.ts", M + "commerce/quote-workflow.ts"],
         tests=[(M + "commerce/pricing.service.spec.ts", "WHOLESALE"), (M + "commerce/quote-workflow.spec.ts", "QW-03")],
         status="proven"),
    dict(id="overdue-recovery", kernel="K10", name="Overdue account notice",
         match=[(None, r"overdue", None)],
         tools=["draft_payment_reminder", "finance_create_invoice_reminder_draft", "delegation_payment_recovery"],
         code=[M + "autopilot/delegation-loop.service.ts"],
         tests=[(M + "autopilot/payment-recovery-deferral.spec.ts", "sends nothing during quiet hours")],
         status="proven"),
    dict(id="payment-receipt", kernel="K10", name="Payment received, receipted and applied",
         match=[(None, r"payment received|payments received|payment short|bill closed|payment recorded|cash and cheques|"
                       r"second count of the cash|fee received", None)],
         tools=["commerce_mark_invoice_paid", "payments_list_transactions"],
         code=[M + "commerce/invoice-workflow.service.ts", M + "commerce/invoice-receipt.listener.ts"],
         tests=[(M + "commerce/invoice-workflow.service.spec.ts", "over-payment is flagged"),
                (M + "commerce/invoice-receipt.listener.spec.ts", "")],
         status="proven"),
    dict(id="bank-reconciliation", kernel="K10", name="Bank / ledger reconciliation",
         match=[(["reconcile", "investigate", "escalate", "verify"], r"bank|cash book|ledger differ|account discrepancies|cash position", None)],
         tools=["reconcile_run_auto_match", "reconcile_match_line", "reconcile_list_unmatched", "finance_auto_match_bank"],
         code=[M + "finance/bank-matching.service.ts", M + "finance/reconciliation.service.ts"],
         tests=[(M + "finance/bank-matching.service.spec.ts", "rejects when the target ledger transaction does not post")],
         status="proven"),
    dict(id="three-way-match", kernel="K10", name="Order / invoice / receipt three-way match",
         match=[(None, r"orders, invoices and receipts", None)],
         code=["packages/db/prisma/schema.prisma"], status="partial",
         note="PurchaseOrder, GoodsReceipt and Invoice models exist; no matcher found (git grep 'three-way' hits only invoice payment arithmetic)"),
    dict(id="ledger-posting", kernel="K10", name="Transaction coding and journal posting",
         match=[(["classify"], r".", None), (None, r"coded and posted", None)],
         tools=["finance_post_journal_entry", "finance_create_coa_account"],
         code=[M + "finance/posting.service.ts"],
         tests=[(M + "finance/posting.service.spec.ts", "rejects unbalanced entries")],
         status="proven"),
    dict(id="payments-out", kernel="K10", name="Payments, payroll and bills paid",
         match=[(["pay"], r".", None)],
         tools=["finance_pay_bill", "payroll_mark_paid", "payroll_approve_run"],
         code=[M + "payroll/payroll.service.ts"],
         tests=[(M + "payroll/payroll.service.spec.ts", "PS-12"), (M + "payroll/payroll-mark-paid-authority.spec.ts", "PA-05")],
         status="proven", note="KEY payroll write tools are refused in v1 (v1-tool-allowlist.ts)"),
    dict(id="cost-tracking", kernel="K10", name="Estimate vs actual cost, cost reports, tax forms",
         match=[(None, r"actual cost against the estimate|cost reports|tax forms|statutory and tax|value-engineered", None)],
         tools=["projects_get_budget", "finance_tax_summary"],
         code=[M + "finance/finance-overview.service.ts"], status="partial",
         note="budget/tax read-outs exist; no estimate baseline or statutory form workflow"),
    dict(id="reporting", kernel="K4", name="Management and financial reports",
         match=[(["summarize"], r".", None)],
         tools=["reports_generate", "finance_profit_and_loss", "finance_balance_sheet"],
         code=[M + "reports/ledger-reporting.service.ts"],
         tests=[(M + "reports/ledger-reporting.service.spec.ts", "Trial balance is zero")],
         status="proven"),
    # ---- procurement / supply ---------------------------------------------
    dict(id="supplier-directory", kernel="K9", name="Supplier directory, shortlist and score",
         match=[(None, r"supplier and subcontractor directory|supplier shortlist|supplier score|vendor or subcontractor prices|"
                       r"make-or-buy|subcontractor quote", None)],
         tools=["procurement_list_suppliers", "suppliers_get_cost_profile", "suppliers_get_margins", "procurement_select_vendor"],
         code=[M + "procurement/procurement.service.ts"], status="partial", note="no procurement spec files on the ref"),
    dict(id="procurement", kernel="K10", name="Requisition, award and purchase order",
         match=[(None, r"requisition|purchase order|contract terms|duty and freight|order for supplies|shipment against|"
                       r"defective or late goods", None)],
         tools=["procurement_create_request", "procurement_issue_po", "inventory_create_purchase_order", "procurement_mark_fulfilled"],
         code=[M + "procurement/procurement.service.ts"], status="partial", note="no procurement spec files on the ref"),
    dict(id="stock-movement", kernel="K10", name="Goods received, stock and transfers",
         match=[(None, r"goods received|delivery against the order|goods to the department|tools and parts|discrepancy or damage claim", None)],
         tools=["inventory_adjust_stock", "inventory_transfer_stock", "inventory_list_stock"],
         code=["packages/db/prisma/schema.prisma"], status="partial", note="GoodsReceipt/StockMovement models; no receipt-inspection test found"),
    dict(id="shipping", kernel="K9", name="Shipping method, carrier and documents",
         match=[(None, r"shipping|carrier|packing|shipment record", None)],
         code=["packages/db/prisma/schema.prisma"], status="partial", note="Shipment/FulfillmentRoute models (marketplace); no carrier booking"),
    # ---- scheduling / people ----------------------------------------------
    dict(id="booking", kernel="K7", name="Appointment and room/programme booking",
         match=[(["schedule", "reserve"], r"appointment|session|room|programme place|pickup", None)],
         tools=["bookings_create_booking", "bookings_cancel_booking", "bookings_reschedule_booking", "calendar_check_conflicts"],
         code=[M + "bookings/bookings.service.ts"],
         tests=[(M + "bookings/booking-overlap.spec.ts", "ALL THREE booking paths call the one guard")],
         status="proven"),
    dict(id="roster", kernel="K2", name="Staff roster, on-call and whereabouts",
         match=[(None, r"roster|staffing|whereabouts|availability board|second on-call|on-call supervisor", None)],
         tools=["fetch_schedule_health", "people_workload"],
         code=["packages/db/prisma/schema.prisma"], status="partial",
         note="StaffMember/Availability (weekly hours) only; no shift roster or on-call rota"),
    dict(id="work-assignment", kernel="K2", name="Work order and crew assignment",
         match=[(["assign", "delegate"], r".", None), (None, r"work order|jobs examined", None)],
         tools=["projects_create_task", "people_assign_task", "people_recommend_assignee"],
         code=[M + "task-assignments/task-assignment.service.ts"],
         tests=[(M + "task-assignments/task-assignment.service.spec.ts", "is idempotent for duplicate assignments")],
         status="proven"),
    dict(id="performance-review", kernel="K2", name="Staff performance and supervision review",
         match=[(None, r"performance|helper's work|support personnel|buyers' work|coaching|work levels", None)],
         tools=["performance_scorecard", "performance_take_snapshot", "performance_team_summary"],
         code=[M + "staff-performance/staff-performance.service.ts"], status="partial", note="no staff-performance spec on the ref"),
    dict(id="training", kernel="K2", name="Training and competency",
         match=[(None, r"training|in-service|orientation|competenc|community education", None)],
         code=[M + "education/education.service.ts"],
         tests=[(M + "education/education.tenant-scope.spec.ts", "")], status="partial",
         note="courses/enrolments exist; not bound to a role competency requirement"),
    dict(id="hr-record", kernel="K2", name="Personnel request and employee record change",
         match=[(None, r"personnel request|employee record|change request form|employee information|"
                       r"answer on policy|request filed and closed|personnel activity", None)],
         tools=["payroll_set_rate", "structure_list_assignments"],
         code=[M + "structure/structure.service.ts"], status="partial",
         note="no personnel-request record; KEY payroll_set_rate refused in v1"),
    # ---- customer service / records ---------------------------------------
    dict(id="complaint", kernel="K6", name="Complaint / ticket handling",
         match=[(None, r"complaint", None)],
         tools=["helpdesk_create_ticket", "helpdesk_update_ticket"],
         code=[M + "helpdesk/helpdesk.service.ts"],
         tests=[(M + "helpdesk/helpdesk.service.spec.ts", "reopens")], status="partial",
         note="tests cover reopen only; no 'complaint about self' routing"),
    dict(id="record-release", kernel="K3", name="Record / document release to a named recipient",
         match=[(None, r"documents sent|records provided|information released|mail and courier", None)],
         tools=["portal_grant_access", "drive_create_document"],
         code=[M + "governance/healthcare-privacy.service.ts"],
         tests=[(M + "governance/healthcare-privacy.spec.ts", "PHI document consent gating")], status="partial",
         note="consent gating proven inside governance only; general sends/shares do not consult it"),
    dict(id="compliance-case", kernel="K6", name="Compliance / incident case and corrective action",
         match=[(None, r"compliance issue|evidence evaluated|corrective action|infraction|decision letter|case closed|"
                       r"accident|injury|service-level breach|facility deficiency|violation", None)],
         tools=["governance_log_risk", "governance_update_risk", "governance_list_risks"],
         code=[M + "governance/governance.service.ts"], status="partial",
         note="BusinessRisk has status/owner/mitigation only; no case stages, second-officer close or appeal route"),
    dict(id="policy-advice", kernel="K4", name="Policy / SOP advice and planning",
         match=[(["plan", "recommend", "interpret", "learn"], r".", None)],
         tools=["goals_create_plan", "documents_search"],
         code=[M + "sop/sop.service.ts"], status="partial", note="SOP documents and goals; no rule evaluation"),
    dict(id="kpi-monitor", kernel="K4", name="Operational monitoring against targets",
         match=[(["monitor", "compare"], r"utilisation|service levels|rostered staff|incidents", None)],
         tools=["fetch_business_summary", "fetch_schedule_health", "fetch_revenue_risk"],
         code=[M + "ai/flow-tool-registry.ts"], status="partial", note="read-outs exist; no service-level targets to compare against"),
    dict(id="negotiation", kernel="K6", name="Negotiation of scope, terms and outcome",
         match=[(["negotiate"], r".", None)],
         tools=["crm_update_deal", "deals_mark_won", "deals_mark_lost", "contracts_update"],
         code=[M + "contracts/contracts.service.ts"], status="partial", note="deal/contract records only"),
    dict(id="record-lookup", kernel="K4", name="Look-up of a contact, account or stock record",
         match=[(["identify", "retrieve"], r"caller|visitor|account questions|inventory records|loans", None)],
         tools=["crm_search_contacts", "finance_customer_balance", "inventory_list_stock"],
         code=[M + "ai/flow-tool-registry.ts"], status="partial",
         note="read tools exist; none binds the record to a verified requester"),
    dict(id="customer-message", kernel="K7", name="Outbound message to a customer/party",
         match=[(["notify", "request"], r"customer|patient|client|participant|referrer|applicant|violator|"
                                           r"concerned party|employee|supplier|bids", None)],
         tools=["send_message_with_approval", "draft_followup_message"],
         code=[M + "notifications/notifications.service.ts"],
         tests=[(M + "notifications/do-not-contact-enforcement.spec.ts", "refuses when the contact is marked do-not-contact")],
         status="proven"),
    dict(id="staff-alert", kernel="K7", name="Internal alert / escalation to a role",
         match=[(["notify", "escalate", "acknowledge", "refer", "request"], r".", None)],
         tools=["command_create_item", "create_task"],
         code=[M + "notifications/owner-alerts.listener.ts", M + "approvals/approval-request.service.ts"],
         tests=[(M + "notifications/owner-alert-prefs.spec.ts", "OAP-01")], status="partial",
         note="owner alerts and approval escalate exist; no role/on-call recipient binding or acknowledgement record"),
    # ---- generic recording / field work -----------------------------------
    dict(id="supplier-update", kernel="K9", name="Supplier directory update",
         match=[(["update"], r"supplier", None)],
         tools=["procurement_list_suppliers"], code=[M + "procurement/procurement.service.ts"], status="partial"),
    dict(id="inspection", kernel="K8", name="Inspection / checklist evidence",
         match=[(["inspect", "verify", "review", "investigate"], r".", None)],
         tools=["evidence_submit", "evidence_verify"],
         code=[M + "evidence/evidence.service.ts"],
         tests=[(M + "evidence/evidence.service.spec.ts", "checks task evidence requirement correctly")],
         status="partial", note="checklist is a free evidence type; no template, item results or pass/fail"),
    dict(id="field-work-record", kernel="K8", name="Manual work done, recorded with evidence",
         match=[(["care", "move", "clean", "handle", "repair", "install", "perform", "replenish", "transfer",
                  "optimize", "initiate", "acquire", "constrain", "revoke", "allocate"], r".", None),
                (["capture", "update", "retrieve", "identify", "resume"], r".", None)],
         tools=["projects_complete_task", "time_log_entry", "evidence_submit"],
         code=[M + "evidence/evidence.service.ts", M + "time-tracking/time-entry.service.ts"],
         tests=[(M + "evidence/evidence.service.spec.ts", "submits evidence and returns the record")],
         status="partial", note="generic task + time + evidence; no domain record with the op's preconditions"),
]

# --------------------------------------------------------------------------
# Guard classes -> product mechanism.
# --------------------------------------------------------------------------
GUARD_MECHANISMS: dict[str, dict[str, Any]] = {
    "approval-key": dict(
        kernel="K3", mechanism="KeyActionProposal approve-then-execute (EXECUTE_TOOL)",
        status="partial",
        code=[M + "key-autonomy/key-action-proposal.service.ts", M + "key-autonomy/action-boundary/control-clearance.ts"],
        tests=[(M + "key-autonomy/key-action-proposal.service.spec.ts", "cannot execute a pending proposal"),
               (M + "key-autonomy/action-boundary/control-clearance.spec.ts", "an approval needs the tier")],
        note="execution after approval is proven; the approver is checked by tier only (approve() accepts a null "
             "approver outside the boundary, and the boundary is dormant in v1, D-399), never by the dossier's approverRoles"),
    "approval-human": dict(
        kernel="K3", mechanism="ApprovalRequest + AuthorityMatrix",
        status="unsafe",
        code=[M + "approvals/approval-request.service.ts", M + "ai/flow-orchestrator.service.ts",
              M + "ai/flow-tool-registry.ts", M + "governance/authority-matrix.service.ts", M + "ai/v1-tool-allowlist.ts"],
        tests=[(M + "approvals/approval-request.service.spec.ts", "auto-approves when under threshold")],
        note="KEY's v1 tools approval_create_request/approval_decide_step run with requesterId and approverId 'key_ai'; "
             "the tool contract offers 'threshold: Auto-approve if amount <= threshold' and allowAutoApprove defaults "
             "to true for internal callers; with the Authority Matrix unconfigured (policy.enabled false, the default) "
             "evaluateRequest allows everything, so no self-approval or non-member block applies. An 'approved' record "
             "can therefore exist with no human approver. Also: no downstream effect waits on approval.step_approved "
             "(approval-model-registry.ts census)."),
    "assignment": dict(
        kernel="K2", mechanism="TaskAssignment / approval-step assignee",
        status="partial",
        code=[M + "task-assignments/task-assignment.service.ts"],
        tests=[(M + "task-assignments/task-assignment.service.spec.ts", "assigns a task")],
        note="assignments are recorded; only approval steps refuse a non-assignee; domain acts do not check the assignee"),
    "segregation": dict(
        kernel="K2", mechanism="AuthorityMatrix conflict-of-interest",
        status="partial",
        code=[M + "governance/authority-matrix.service.ts", M + "evidence/evidence.service.ts"],
        tests=[(M + "governance/authority-matrix.spec.ts", "blocks self-approval")],
        note="self-approval/recusal proven for approval requests when the matrix is enabled (off by default); "
             "evidence.verify has no verifier != submitter check"),
    "qualification": dict(
        kernel="K2", mechanism="(none) credential / licence gate",
        status="missing", code=["packages/db/prisma/schema.prisma"],
        note="Skill has name/category only (no issuer, expiry, verification); QualificationJourney is lead qualification"),
    "attestation": dict(
        kernel="K8", mechanism="Evidence (photo/file/signature/checklist) linked to a record",
        status="partial",
        code=[M + "evidence/evidence.service.ts", M + "evidence/dto/submit-evidence.dto.ts"],
        tests=[(M + "evidence/evidence.service.spec.ts", "submits evidence and returns the record")],
        note="record binding (linkedType/linkedId) exists; no signer-role binding, no geo stamp, no counterpart signature; "
             "evidence can be hard-deleted"),
    "counterparty-signature": dict(
        kernel="K8", mechanism="(none) signature from client/customer bound to the act",
        status="missing", code=["packages/db/prisma/schema.prisma"],
        note="only DeliveryNote.receiverSignature exists, for deliveries"),
    "notify-bound": dict(
        kernel="K7", mechanism="Notifications / communications send",
        status="partial",
        code=[M + "notifications/notifications.service.ts"],
        tests=[(M + "notifications/do-not-contact-enforcement.spec.ts", "checks the contact rather than trusting the caller")],
        note="sends exist and honour do-not-contact; recipients are not bound to case roles and silent alerts are not prevented"),
    "timeout": dict(
        kernel="K7", mechanism="Timed escalation / SLA",
        status="partial",
        code=[M + "ai/ai-oversight.service.ts"],
        note="escalateStaleApprovals is the only timeout sweep and has no caller on the ref; its tier<=2 branch would "
             "auto-approve with no human if wired at autonomyLevel>=3"),
    "time-window": dict(
        kernel="K7", mechanism="Time window on an act", status="partial",
        code=[M + "temporal-flow/temporal-flow.service.ts"], note="no act-level window guard found"),
    "money-limit": dict(
        kernel="K10", mechanism="AuthorityMatrix spend tiers + KEY daily spend ceiling",
        status="proven",
        code=[M + "governance/authority-matrix.service.ts", M + "key-autonomy/key-autonomy-safety.service.ts"],
        tests=[(M + "key-autonomy/key-autonomy-safety.service.spec.ts", "blocks auto actions that would exceed daily spend limit"),
               (M + "governance/authority-matrix.spec.ts", "anti-splitting")],
        note="effective only when the business configures the matrix / autonomy profile"),
    "idempotency": dict(
        kernel="K11", mechanism="IdempotencyKey / per-tool idempotency contract",
        status="partial", code=[M + "ai/flow-tool-registry.ts"],
        tests=[(M + "payroll/payroll.service.spec.ts", "PS-12")],
        note="proven for payroll mark-paid; most mapped tools declare idempotency NONE"),
    "subject-binding": dict(
        kernel="K1", mechanism="Tenant scope (not subject scope)", status="partial",
        code=[M + "business-events/business-event.service.ts"],
        tests=[(M + "business-events/business-event.service.spec.ts", "isolates other tenants")],
        note="tenant isolation is tested widely; no 'record subject = verified requester' check"),
    "key-autonomous": dict(
        kernel="K3", mechanism="KEY autonomy safety envelope (kill switch, daily limits, v1 tool sight)",
        status="proven",
        code=[M + "key-autonomy/key-autonomy-safety.service.ts", M + "ai/v1-tool-allowlist.ts"],
        tests=[(M + "key-autonomy/key-autonomy-safety.service.spec.ts", "blocks when global kill switch is active"),
               (M + "key-autonomy/key-autonomy-safety.service.spec.ts", "requires approval when tool risk tier exceeds")]),
}

CUSTOMERISH = re.compile(r"^(customer|client|patient|supplier)$", re.I)
MONEY_SUBJ = re.compile(r"amount|spent|spend|cost|price|total|balance|budget|paid|charge|fee|cash|cheque|value", re.I)
MONEY_REF = re.compile(r"limit|budget|threshold|authority|headroom|amount|total|band", re.I)


class Ref:
    """Read-only view of one git ref."""

    def __init__(self, repo: str, ref: str):
        self.repo, self.ref = repo, ref
        self._cache: dict[str, str | None] = {}

    def show(self, path: str) -> str | None:
        if path not in self._cache:
            p = subprocess.run(["git", "-C", self.repo, "show", f"{self.ref}:{path}"],
                               capture_output=True, text=True)
            self._cache[path] = p.stdout if p.returncode == 0 else None
        return self._cache[path]

    def grep_files(self, pattern: str, *paths: str) -> list[str]:
        p = subprocess.run(["git", "-C", self.repo, "grep", "-l", "-F", pattern, self.ref, "--", *paths],
                           capture_output=True, text=True)
        return [l.split(":", 1)[1] for l in p.stdout.splitlines() if ":" in l]

    def sha(self) -> str:
        return subprocess.run(["git", "-C", self.repo, "rev-parse", self.ref], capture_output=True, text=True).stdout.strip()


def load_tool_contracts(ref: Ref) -> dict[str, dict[str, Any]]:
    src = ref.show(M + "ai/flow-tool-registry.ts") or ""
    tools: dict[str, dict[str, Any]] = {}
    for m in re.finditer(r"\n\s{4}name: '([a-z0-9_.]+)',(.*?)(?=\n\s{4}name: '|\Z)", src, re.S):
        body = m.group(2)[:4000]
        def f(key: str) -> str | None:
            mm = re.search(rf"\b{key}: '?([A-Za-z0-9_/:\-]+)'?", body)
            return mm.group(1) if mm else None
        tools.setdefault(m.group(1), dict(family=f("family"), effectClass=f("effectClass"),
                                          idempotency=f("idempotency"), reversibility=f("reversibility"),
                                          riskTier=f("riskTier"), route=f("manualEquivalentRoute")))
    allow = ref.show(M + "ai/v1-tool-allowlist.ts") or ""
    v1 = set(re.findall(r"^\s+'([a-z0-9_]+)',", allow.split("V1_KEY_TOOLS", 1)[-1].split("]);", 1)[0], re.M))
    voice_src = ref.show(M + "phone-voice/phone-voice.service.ts") or ""
    voice_block = voice_src.split("RECEPTIONIST_TOOLS: RealtimeToolDef[] = [", 1)[-1].split("\n];", 1)[0]
    voice = set(re.findall(r"name: '([a-z0-9_]+)'", voice_block))
    for name, t in tools.items():
        t["v1Key"] = name in v1
        t["voice"] = name in voice
    return tools


def verify_refs(ref: Ref, entry: dict[str, Any]) -> tuple[str, list[str], list[str]]:
    """Return (status after verification, verified code refs, verified test refs)."""
    status = entry.get("status", "unknown")
    code_ok, test_ok, problems = [], [], []
    for path in entry.get("code", []):
        (code_ok if ref.show(path) is not None else problems).append(path)
    for path, title in entry.get("tests", []):
        body = ref.show(path)
        if body is not None and (title == "" or title in body):
            test_ok.append(f"{path} :: {title}" if title else path)
        else:
            problems.append(f"{path} :: {title}")
    if problems and status in ("proven", "partial", "unsafe"):
        if any(p in entry.get("code", []) for p in problems):
            status = "unknown"
        elif status == "proven":
            status = "unknown"
    if status == "proven" and not test_ok:
        status = "partial"
    entry["_problems"] = problems
    return status, code_ok, test_ok


def guard_classes(op: dict[str, Any]) -> list[str]:
    out: list[str] = []
    actor = op.get("actor", "")
    is_key = actor.upper().startswith("KEY")
    auto = op.get("automation", {})
    gated = "APPROVE_THEN_EXECUTE" in (auto.get("decide"), auto.get("act"))
    if op.get("approverRoles") or gated:
        out.append("approval-key" if is_key else "approval-human")
    elif op.get("verb") == "approve" and not CUSTOMERISH.match(actor) and not is_key:
        out.append("approval-human")
    if op.get("qualifications") or op.get("approverQuals"):
        out.append("qualification")
    att = op.get("humanAttestation")
    if att:
        out.append("attestation")
        for ev in att.get("evidence", []):
            if isinstance(ev, dict) and str(ev.get("role", "")).lower() in ("client", "customer", "patient"):
                out.append("counterparty-signature")
                break
    if op.get("recipients") or op.get("requiresMessage"):
        out.append("notify-bound")

    def walk(gs: list[Any]) -> None:
        for g in gs:
            if not isinstance(g, dict):
                continue
            if "any" in g:
                walk(g["any"])
                continue
            p, val = g.get("param"), None
            for k in ("eq", "ne", "in", "nin", "ge", "le", "gt", "lt"):
                if k in g:
                    op_k, val = k, g[k]
                    break
            else:
                continue
            ref_s = json.dumps(val)
            subj = (p or g.get("path") or "")
            if p == "actor":
                if op_k in ("eq", "in"):
                    out.append("assignment")
                elif op_k in ("ne", "nin"):
                    out.append("segregation")
            elif p == "approver" and op_k in ("eq", "in"):
                out.append("counterparty-signature" if re.search(r"client|customer|patient", ref_s, re.I) else "assignment")
            elif p == "approver" and op_k in ("ne", "nin"):
                out.append("segregation")
            elif p == "now":
                out.append("timeout" if "$add" in ref_s and op_k in ("ge", "gt") else "time-window")
            elif op_k == "nin" and p:
                out.append("idempotency")
            elif op_k in ("gt", "ge", "le", "lt") and MONEY_SUBJ.search(subj) and MONEY_REF.search(ref_s + subj):
                out.append("money-limit")
            elif op_k in ("in", "eq") and p and re.search(r"verified|subject|patient|employee|requester|asker", p + ref_s, re.I):
                out.append("subject-binding")
    walk(op.get("guards", []))
    if is_key and not gated and auto.get("act") in ("AUTONOMOUS", "EXECUTE_THEN_INFORM"):
        out.append("key-autonomous")
    seen, uniq = set(), []
    for g in out:
        if g not in seen:
            seen.add(g)
            uniq.append(g)
    return uniq


def match_capability(op: dict[str, Any]) -> dict[str, Any] | None:
    verb, obj, actor = op.get("verb", ""), op.get("object", ""), op.get("actor", "")
    for cap in CAPABILITIES:
        for verbs, orx, arx in cap["match"]:
            if verbs is not None and verb not in verbs:
                continue
            if not re.search(orx, obj, re.I):
                continue
            if arx is not None and not re.search(arx, actor, re.I):
                continue
            return cap
    return None


SEVERITY = {"proven": 0, "partial": 1, "unknown": 2, "missing": 3, "unsafe": 4}


def classify(action_status: str, guard_statuses: list[str]) -> str:
    # An operation with no product code is 'missing' even when a mechanism it
    # would reuse is unsafe: nothing performs it today. The unsafe mechanism is
    # reported on the row as latentUnsafe.
    if action_status == "missing":
        return "missing"
    if action_status == "unsafe" or "unsafe" in guard_statuses:
        return "unsafe"
    if action_status == "unknown":
        return "unknown"
    if action_status != "proven" or any(s != "proven" for s in guard_statuses):
        return "partial"
    return "proven"


def special_unsafe(op: dict[str, Any], cap: dict[str, Any] | None, tools: dict[str, dict[str, Any]]) -> str | None:
    """Unsafe surfaces that contradict a guard of this specific operation."""
    if cap and cap["id"] == "booking" and any(tools.get(t, {}).get("voice") for t in cap.get("tools", [])):
        guards = json.dumps(op.get("guards", [])) + op.get("object", "")
        if re.search(r"verified", guards, re.I):
            return ("voice surface: the phone receptionist offers bookings_create_booking with no identity-verification "
                    "step, and PHONE_STREAM is an untrusted tenant binding (control-clearance.ts); the dossier books "
                    "only for a verified patient")
    return None


def map_dossiers(paths: list[str], ref: Ref) -> dict[str, Any]:
    tools = load_tool_contracts(ref)
    cap_status: dict[str, tuple[str, list[str], list[str]]] = {c["id"]: verify_refs(ref, c) for c in CAPABILITIES}
    guard_status = {g: verify_refs(ref, e) for g, e in GUARD_MECHANISMS.items()}
    route_seen: dict[str, bool] = {}

    rows: list[dict[str, Any]] = []
    for path in paths:
        payload = json.load(open(path))
        batch = payload.get("batchId", path)
        for rec in payload.get("records", []):
            for op in rec.get("depth", {}).get("operations", []):
                cap = match_capability(op)
                gcls = guard_classes(op)
                if cap is None:
                    a_status, a_code, a_tests = "unknown", [], []
                else:
                    a_status, a_code, a_tests = cap_status[cap["id"]]
                g_rows = []
                for g in gcls:
                    st, gc, gt = guard_status[g]
                    g_rows.append(dict(guard=g, kernel=GUARD_MECHANISMS[g]["kernel"],
                                       mechanism=GUARD_MECHANISMS[g]["mechanism"], status=st, code=gc, tests=gt))
                extra = special_unsafe(op, cap, tools)
                if extra:
                    g_rows.append(dict(guard="surface", kernel="K1", mechanism="phone-voice receptionist", status="unsafe",
                                       code=[M + "phone-voice/phone-voice.service.ts",
                                             M + "key-autonomy/action-boundary/control-clearance.ts"], tests=[], note=extra))
                cls = classify(a_status, [g["status"] for g in g_rows])
                tcs = {t: tools[t] for t in (cap or {}).get("tools", []) if t in tools}
                ui = []
                for t, c in tcs.items():
                    r = c.get("route")
                    if r:
                        if r not in route_seen:
                            route_seen[r] = bool(ref.grep_files(r, "apps/web/src"))
                        ui.append(f"{r}{'' if route_seen[r] else ' (route not found in apps/web/src)'}")
                rows.append(dict(
                    batch=batch, occupationId=rec.get("occupationId"), title=rec.get("title"),
                    opId=op.get("id"), actor=op.get("actor"), verb=op.get("verb"), object=op.get("object"),
                    automation=op.get("automation"), dossierEvidence=op.get("evidence"),
                    capability=(cap or {}).get("id", "UNMAPPED"), capabilityName=(cap or {}).get("name"),
                    kernel=(cap or {}).get("kernel", "?"), actionStatus=a_status, actionNote=(cap or {}).get("note"),
                    code=a_code, tests=a_tests, toolContracts=tcs,
                    surfaces=dict(ui=sorted(set(ui)), voice=sorted(t for t, c in tcs.items() if c.get("voice")),
                                  keyV1=sorted(t for t, c in tcs.items() if c.get("v1Key"))),
                    events=(cap or {}).get("events", ["BusinessEvent (best-effort: emit swallows errors, business-event.service.spec.ts)"] if (cap and a_code) else []),
                    recovery=sorted({f"{t}: idempotency={c.get('idempotency')}, reversibility={c.get('reversibility')}" for t, c in tcs.items()}),
                    guards=g_rows, cls=cls,
                    blocking=[g["guard"] for g in g_rows if g["status"] in ("unsafe", "missing")],
                    latentUnsafe=[g["guard"] for g in g_rows if g["status"] == "unsafe"] if cls == "missing" else [],
                ))
    return dict(ref=ref.ref, sha=ref.sha(), rows=rows,
                capabilityProblems={c["id"]: c["_problems"] for c in CAPABILITIES if c.get("_problems")},
                guardProblems={g: e["_problems"] for g, e in GUARD_MECHANISMS.items() if e.get("_problems")},
                capabilities={c["id"]: dict(name=c["name"], kernel=c["kernel"], status=cap_status[c["id"]][0],
                                            note=c.get("note")) for c in CAPABILITIES},
                guardMechanisms={g: dict(kernel=e["kernel"], mechanism=e["mechanism"], status=guard_status[g][0],
                                         note=e.get("note")) for g, e in GUARD_MECHANISMS.items()})


def aggregate(result: dict[str, Any]) -> dict[str, Any]:
    rows = result["rows"]
    classes = ["proven", "partial", "missing", "unsafe", "unknown"]
    by_kernel = collections.defaultdict(collections.Counter)
    by_cap = collections.defaultdict(lambda: dict(counter=collections.Counter(), occ=set(), ops=[]))
    for r in rows:
        by_kernel[r["kernel"]][r["cls"]] += 1
        c = by_cap[r["capability"]]
        c["counter"][r["cls"]] += 1
        c["occ"].add(r["occupationId"])
        c["ops"].append(f'{r["occupationId"]}:{r["opId"]}')
    # guard requirements by owning kernel (each guard on each op counted once)
    by_guard = collections.defaultdict(lambda: dict(status=None, kernel=None, n=0, occ=set()))
    for r in rows:
        for g in r["guards"]:
            b = by_guard[g["guard"]]
            b["status"], b["kernel"] = g["status"], g["kernel"]
            b["n"] += 1
            b["occ"].add(r["occupationId"])
    gaps = []
    for cid, c in by_cap.items():
        bad = c["counter"]["missing"] + c["counter"]["unsafe"]
        if bad:
            gaps.append(dict(kind="capability", id=cid, kernel=result["capabilities"].get(cid, {}).get("kernel", "?"),
                             status=result["capabilities"].get(cid, {}).get("status", "unknown"),
                             occupations=len(c["occ"]), ops=bad))
    for gid, b in by_guard.items():
        if b["status"] in ("missing", "unsafe"):
            gaps.append(dict(kind="guard", id=gid, kernel=b["kernel"], status=b["status"], occupations=len(b["occ"]), ops=b["n"]))
    gaps.sort(key=lambda g: (-g["occupations"], -g["ops"], g["id"]))
    return dict(
        classes=classes,
        total=collections.Counter(r["cls"] for r in rows),
        byKernel={k: dict(v) for k, v in sorted(by_kernel.items(), key=lambda kv: int(kv[0][1:]) if kv[0][1:].isdigit() else 99)},
        byCapability={k: dict(counts=dict(v["counter"]), occupations=sorted(v["occ"]), ops=v["ops"]) for k, v in by_cap.items()},
        byGuard={k: dict(status=v["status"], kernel=v["kernel"], ops=v["n"], occupations=sorted(v["occ"])) for k, v in by_guard.items()},
        byOccupation={occ: dict(collections.Counter(r["cls"] for r in rows if r["occupationId"] == occ))
                      for occ in sorted({r["occupationId"] for r in rows})},
        topGaps=gaps,
    )


def markdown(result: dict[str, Any], agg: dict[str, Any]) -> str:
    cls = agg["classes"]
    out = [f"ref {result['ref']} = {result['sha']}", "",
           "| Kernel | " + " | ".join(cls) + " | total |", "|---|" + "---|" * (len(cls) + 1)]
    for k, c in agg["byKernel"].items():
        out.append(f"| {k} {KERNELS.get(k, '')} | " + " | ".join(str(c.get(x, 0)) for x in cls) + f" | {sum(c.values())} |")
    t = agg["total"]
    out.append("| **all** | " + " | ".join(str(t.get(x, 0)) for x in cls) + f" | {sum(t.values())} |")
    out += ["", "| Capability | kernel | action status | " + " | ".join(cls) + " | occupations |", "|---|---|---|" + "---|" * (len(cls) + 1)]
    for cid, c in sorted(agg["byCapability"].items(), key=lambda kv: (-len(kv[1]["occupations"]), kv[0])):
        meta = result["capabilities"].get(cid, {"kernel": "?", "status": "unknown"})
        out.append(f"| {cid} | {meta['kernel']} | {meta['status']} | " + " | ".join(str(c["counts"].get(x, 0)) for x in cls)
                   + f" | {len(c['occupations'])} |")
    out += ["", "| Guard class | owner kernel | mechanism status | ops | occupations |", "|---|---|---|---|---|"]
    for gid, g in sorted(agg["byGuard"].items(), key=lambda kv: (-len(kv[1]["occupations"]), kv[0])):
        out.append(f"| {gid} | {g['kernel']} | {g['status']} | {g['ops']} | {len(g['occupations'])} |")
    out += ["", "| Occupation | " + " | ".join(cls) + " |", "|---|" + "---|" * len(cls)]
    for occ, c in agg["byOccupation"].items():
        out.append(f"| {occ} | " + " | ".join(str(c.get(x, 0)) for x in cls) + " |")
    return "\n".join(out)


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("dossiers", nargs="+")
    ap.add_argument("--repo", default=".")
    ap.add_argument("--ref", default="origin/main")
    ap.add_argument("--json", help="write rows + aggregate here")
    ap.add_argument("--rows", action="store_true", help="print one line per operation")
    a = ap.parse_args(argv)
    ref = Ref(a.repo, a.ref)
    result = map_dossiers(a.dossiers, ref)
    agg = aggregate(result)
    if a.json:
        def enc(o: Any) -> Any:
            if isinstance(o, (set, collections.Counter)):
                return dict(o) if isinstance(o, collections.Counter) else sorted(o)
            raise TypeError(type(o))
        json.dump(dict(result=result, aggregate=agg), open(a.json, "w"), indent=1, default=enc)
    if a.rows:
        for r in result["rows"]:
            print(f'{r["cls"]:8} {r["occupationId"]} {r["opId"]:7} {r["verb"]:11} {r["capability"]:22} '
                  f'{r["actionStatus"]:8} {",".join(f"{g["guard"]}={g["status"]}" for g in r["guards"])}')
    print(markdown(result, agg))
    if result["capabilityProblems"] or result["guardProblems"]:
        print("\nUnverified references:", json.dumps(dict(cap=result["capabilityProblems"], guard=result["guardProblems"]), indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
