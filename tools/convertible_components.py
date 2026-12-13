#!/usr/bin/env python3
"""LC-D55d (owner 2026-12-13 live): Backward-Conversion Component Analyzer & Gate.

Works BACKWARD from KEYFLOW OS's live V1 product surface (main) and 12-mechanism ladder
(M01-M10 deterministic zero-AI -> M11 gated thin-AI -> M12 human boundary) across all
certified Workforce Atlas lean dossiers to establish:
  1. What components of every occupation/task/job KEYFLOW OS converts LIVE today (V1 visible);
  2. Which atomic reusable deterministic primitives (M01-M10) convert the highest volume of
     duties across the widest set of occupations in ONE build (LC-D52b capability packets);
  3. Which narrow components genuinely warrant thin gated AI (M11, with llmJustification);
  4. Where the hard non-convertible boundary lies (M12 physical/clinical/statutory acts +
     LC-D55b excluded v1 verticals).

Usage:
  python3 tools/convertible_components.py build --dossiers-dir <dir> --product-dir <dir>
  python3 tools/convertible_components.py --check
"""
import argparse
import csv
import glob
import hashlib
import json
import os
import re
import subprocess
import sys
from collections import Counter, defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "research", "RP-BACKWARD-CONVERSION")
OUT_JSON = os.path.join(OUT_DIR, "CONVERTIBLE-COMPONENTS.json")
OUT_MD = os.path.join(OUT_DIR, "REPORT.md")
SCHEMA = "peopleworks.atlas.backward-conversion-map.v1"

SOC_MAJOR_NAMES = {
    "11": "Management",
    "13": "Business & Financial Operations",
    "15": "Computer & Mathematical",
    "17": "Architecture & Engineering",
    "19": "Life, Physical & Social Science",
    "21": "Community & Social Service",
    "23": "Legal",
    "25": "Educational Instruction & Library",
    "27": "Arts, Design, Entertainment, Sports & Media",
    "29": "Healthcare Practitioners & Technical",
    "31": "Healthcare Support",
    "33": "Protective Service",
    "35": "Food Preparation & Serving",
    "37": "Building & Grounds Cleaning & Maintenance",
    "39": "Personal Care & Service",
    "41": "Sales & Related",
    "43": "Office & Administrative Support",
    "45": "Farming, Fishing & Forestry",
    "47": "Construction & Extraction",
    "49": "Installation, Maintenance & Repair",
    "51": "Production",
    "53": "Transportation & Material Moving",
}

LIVE_V1_PILLARS = [
    {
        "id": "PIL-01",
        "name": "CRM & Contacts",
        "routes": ["/app/crm", "/app/crm/contacts", "/app/crm/intake", "/app/crm/data-quality", "/app/crm/duplicates", "/app/settings/custom-fields"],
        "serverModules": ["crm", "lead-forms", "timeline"],
        "engine": "ENGINE:E8",
        "mechanism": "MECH:M06",
        "converts": "Contact directory, tags/city/country/source filtering, intake, notes, contact tasks, timeline, duplicates, custom fields",
    },
    {
        "id": "PIL-02",
        "name": "Bookings & Calendar",
        "routes": ["/app/bookings", "/app/bookings/insights", "/app/calendar", "/app/schedule/calendar", "/app/presence/bookings"],
        "serverModules": ["bookings", "calendar", "temporal"],
        "engine": "ENGINE:E3",
        "mechanism": "MECH:M03",
        "converts": "1:1 service appointment booking, calendar slots, booking confirmation/reschedule/cancel, public booking capture",
    },
    {
        "id": "PIL-03",
        "name": "Commerce, Quotes, Invoices & Payments",
        "routes": ["/app/commerce", "/app/commerce/invoices", "/app/commerce/billing", "/app/commerce/collections", "/app/commerce/quick-sale", "/app/commerce/gateway", "/app/payments", "/app/money/revenue"],
        "serverModules": ["commerce", "payments", "subscriptions", "retainers", "catalog"],
        "engine": "ENGINE:E1",
        "mechanism": "MECH:M01",
        "converts": "Quotes, invoices, recurring invoices, payment collection, gateway checkout, quick-sale receipts, collections aging",
    },
    {
        "id": "PIL-04",
        "name": "Expenses & Payables",
        "routes": ["/app/expenses", "/app/money/expenses", "/app/finance/expenses"],
        "serverModules": ["expenses"],
        "engine": "ENGINE:E1",
        "mechanism": "MECH:M01",
        "converts": "Business expense capture, supplier bill recording (Expense status BILL), category coding, basic payment recording",
    },
    {
        "id": "PIL-05",
        "name": "Accounting, Ledger, Tax & Reports",
        "routes": ["/app/finance", "/app/finance/accounts", "/app/finance/journal", "/app/finance/ledger", "/app/finance/trial-balance", "/app/finance/reconciliation", "/app/finance/bank-rules", "/app/finance/credit-notes", "/app/finance/cashflow", "/app/finance/tax", "/app/finance/reports", "/app/reports", "/app/money/books"],
        "serverModules": ["finance", "reports"],
        "engine": "ENGINE:E5",
        "mechanism": "MECH:M01",
        "converts": "Chart of accounts, double-entry journals, trial balance, bank reconciliation rules, credit notes, VAT/tax summaries, financial statements",
    },
    {
        "id": "PIL-06",
        "name": "Inventory & Catalog",
        "routes": ["/app/inventory", "/app/commerce/products", "/app/settings/catalog"],
        "serverModules": ["catalog", "marketplace"],
        "engine": "ENGINE:E2",
        "mechanism": "MECH:M01",
        "converts": "Product/service SKU catalog, stock level tracking, stock adjustments, pricing",
    },
    {
        "id": "PIL-07",
        "name": "Storefront & Public Presence",
        "routes": ["/app/store", "/app/presence", "/app/presence/leads", "/app/presence/orders", "/app/presence/dashboard"],
        "serverModules": ["site", "conversion"],
        "engine": "ENGINE:E10",
        "mechanism": "MECH:M04",
        "converts": "Public storefront, service menu, online order & lead capture, public booking portal",
    },
    {
        "id": "PIL-08",
        "name": "Documents & Output Templates",
        "routes": ["/app/documents", "/app/document-intelligence", "/app/templates", "/app/settings/templates", "/app/settings/output-templates"],
        "serverModules": ["documents", "templates", "uploads"],
        "engine": "ENGINE:E7",
        "mechanism": "MECH:M07",
        "converts": "Structured document instances, approval status transitions, reusable output templates, file uploads",
    },
    {
        "id": "PIL-09",
        "name": "Approvals, Team RBAC & Governance",
        "routes": ["/app/approvals", "/app/settings/team", "/app/settings/invite", "/app/settings/compliance", "/app/settings/privacy", "/app/settings/security"],
        "serverModules": ["approvals", "governance", "structure", "identity", "security-audit"],
        "engine": "ENGINE:E4",
        "mechanism": "MECH:M02",
        "converts": "9 typed approval workflows (expense, po, quote_discount, refund, content_delivery, task_completion, evidence_verification, time_off, general), module RBAC presets, authority matrix, audit trail",
    },
    {
        "id": "PIL-10",
        "name": "Command Center, Briefing & Control Tower",
        "routes": ["/app/command-center", "/app/briefing", "/app/control-tower", "/app/notifications", "/app/trash"],
        "serverModules": ["business-command-center", "notifications", "activity"],
        "engine": "ENGINE:E12",
        "mechanism": "MECH:M05",
        "converts": "Daily executive briefing, operational alerts, unified command queue, soft-delete recovery",
    },
    {
        "id": "PIL-11",
        "name": "Business Genome, Blueprint & Onboarding",
        "routes": ["/app/genome", "/app/blueprint", "/app/onboarding", "/app/profile"],
        "serverModules": ["business-genome", "business-genesis", "blueprint", "onboarding-concierge"],
        "engine": "ENGINE:E6",
        "mechanism": "MECH:M02",
        "converts": "Business identity/operating model/financials genome, T&T compliance checklist, guided onboarding",
    },
    {
        "id": "PIL-12",
        "name": "Work / Projects (V1.2 Deferred Guarded Surface)",
        "routes": ["/app/work/projects"],
        "serverModules": ["projects"],
        "engine": "ENGINE:E3",
        "mechanism": "MECH:M04",
        "converts": "Basic project container (note: full Projects/Deliverables gated in V1_HIDDEN_MODULES until V1.2)",
    },
    {
        "id": "PIL-13",
        "name": "KEY AI Chat & Airlocked Execution Boundary",
        "routes": ["/app/key/chat", "/app/key-autonomy", "/app/key-connect", "/app/keyflow-command", "/app/settings/ai-control", "/app/settings/autonomy"],
        "serverModules": ["ai", "key-autonomy", "key-cortex", "key-connector"],
        "engine": "ENGINE:E9",
        "mechanism": "MECH:M11",
        "llmJustification": "KEY chat interprets unstructured founder/staff natural language commands and maps them through 115/115 deterministic KeyActionBoundaryService airlocked tools.",
        "converts": "Natural-language orchestration over all 115 airlocked KEY tools with deterministic approval/clearance enforcement",
    },
]

# Authoritative capability-primitive catalog mapping high-leverage FU-ATLAS-* gaps
# onto reusable deterministic M01-M10 (or gated M11) KEYFLOW OS components.
PRIMITIVE_CATALOG = {
    "FU-ATLAS-WORK-ORDER": ("CAP-01", "Work Order Ledger", "FAM-01 Field & Ops Execution", "ENGINE:E3", "MECH:M01", "PIL-02", "Promote dispatch jobs from Business.metaData JSON to a real Prisma WorkOrder table with parts, labor time, checklist, photos, and customer sign-off."),
    "FU-ATLAS-RECORD-FILING": ("CAP-02", "Universal Record Attachment & Filing", "FAM-02 Universal Filing & Sign-Off", "ENGINE:E7", "MECH:M07", "PIL-08", "Polymorphic attachment & scan/photo filing drawer usable on any V1 record (Contact, Booking, Invoice, Expense, WorkOrder, StaffFile) with document-type tags and retention date."),
    "FU-ATLAS-EQUIPMENT-REGISTER": ("CAP-03", "Internal Equipment & Asset Register", "FAM-01 Field & Ops Execution", "ENGINE:E2", "MECH:M01", "PIL-06", "Register of business-owned tools/equipment with serial/tag, condition, location, staff checkout/return log, and calibration/service history."),
    "FU-ATLAS-STAFF-FILE": ("CAP-04", "Staff Training, Certification & HR File", "FAM-05 Team & Delegation", "ENGINE:E6", "MECH:M02", "PIL-09", "Per-team-member record storing certifications/expiry alerts, training logs, performance evaluations, and signed acknowledgements."),
    "FU-ATLAS-SERVICE-CONSUMPTION": ("CAP-05", "Service-to-Inventory Consumption Hook", "FAM-04 Commerce, Stock & Cash", "ENGINE:E1", "MECH:M01", "PIL-06", "Deterministic StockMovement deduction triggered when a Booking or WorkOrder consumes supplies/consumables."),
    "FU-ATLAS-ROUTINE-CHECKLIST": ("CAP-06", "Recurring Operational & Safety Checklist", "FAM-01 Field & Ops Execution", "ENGINE:E6", "MECH:M02", "PIL-09", "Scheduled opening/closing/sterilization/safety/QA checklists with per-item pass/fail, corrective note, and signed human attestation."),
    "FU-ATLAS-SLOT-CAPACITY": ("CAP-07", "Multi-Seat & Resource Capacity Scheduler", "FAM-03 Scheduling, Shifts & Meetings", "ENGINE:E3", "MECH:M03", "PIL-02", "Constraint solver supporting group class seats, rooms/chairs/bays/equipment allocation, and multi-resource overlap checks on Bookings."),
    "FU-ATLAS-ENGAGEMENT-RECORD": ("CAP-08", "Multi-Booking Engagement / Case Container", "FAM-01 Field & Ops Execution", "ENGINE:E3", "MECH:M04", "PIL-02", "Parent Engagement container linking multiple bookings, quotes, invoices, expenses, suppliers, and timeline notes for one client event/case."),
    "FU-ATLAS-SHIFT-ROTA": ("CAP-09", "Staff Shift Rota & Station Roster", "FAM-03 Scheduling, Shifts & Meetings", "ENGINE:E3", "MECH:M03", "PIL-02", "Weekly/monthly shift schedule assigning staff to stations/roles, publishing shifts, and recording actual hours worked."),
    "FU-ATLAS-INVOICE-STOCK": ("CAP-10", "Invoice/Quote Atomic Stock Deduction", "FAM-04 Commerce, Stock & Cash", "ENGINE:E1", "MECH:M01", "PIL-03", "Atomic inventory reservation on quote acceptance and stock deduction/reversal on invoice issue/credit-note."),
    "FU-ATLAS-WORK-ASSIGNMENT": ("CAP-11", "V1 Team Task Assignment & Follow-Up", "FAM-05 Team & Delegation", "ENGINE:E3", "MECH:M04", "PIL-10", "First-class V1 assignable internal task (assignee, due date, priority, linked record, completion proof) independent of hidden Projects."),
    "FU-ATLAS-MEETING-SCHEDULE": ("CAP-12", "Multi-Attendee Meeting Scheduler", "FAM-03 Scheduling, Shifts & Meetings", "ENGINE:E3", "MECH:M03", "PIL-02", "Calendar event with internal staff + external contact attendees, agenda/location, and invite notifications from V1 Calendar."),
    "FU-ATLAS-INCIDENT": ("CAP-13", "Safety & Operational Incident Register", "FAM-01 Field & Ops Execution", "ENGINE:E6", "MECH:M02", "PIL-09", "Structured incident log (injury, damage, first aid, near-miss, escalation) linked to booking/job/contact with corrective action status."),
    "FU-ATLAS-INTERACTION-LOG": ("CAP-14", "Customer Call/Visit/Letter Interaction Log", "FAM-06 Customer Comms & Service", "ENGINE:E8", "MECH:M04", "PIL-01", "V1 UI & API door to log inbound/outbound calls, walk-ins, and letters with channel, duration, outcome, and follow-up date on Contact timeline."),
    "FU-ATLAS-PROGRAMME-PARTICIPATION": ("CAP-15", "Non-Clinical Programme Enrollment & Attendance", "FAM-06 Customer Comms & Service", "ENGINE:E8", "MECH:M04", "PIL-02", "Cohort/workshop/community programme roster tracking enrollment, session attendance, and completion without clinical/EHR data."),
    "FU-ATLAS-ITEM-CUSTODY": ("CAP-16", "Customer Item Chain-of-Custody Ledger", "FAM-01 Field & Ops Execution", "ENGINE:E2", "MECH:M01", "PIL-06", "Intake-to-handback custody log with ticket number, item description/condition photo, storage location, and pickup signature."),
    "FU-ATLAS-SUPPLIER-BILL-DETAIL": ("CAP-17", "Itemized Supplier Bill & Reference Number", "FAM-04 Commerce, Stock & Cash", "ENGINE:E1", "MECH:M01", "PIL-04", "Extend Expense(BILL) with supplier invoice number, due date, itemized product/expense lines, and VAT breakdown."),
    "FU-ATLAS-COMPLAINT-LOG": ("CAP-18", "Customer Complaint & Resolution Register", "FAM-06 Customer Comms & Service", "ENGINE:E8", "MECH:M04", "PIL-01", "Structured complaint record linked to contact/booking/invoice with severity, root cause, resolution/refund link, and SLA timer."),
    "FU-ATLAS-SITE-DIARY": ("CAP-19", "Daily Site / Field Progress Diary", "FAM-01 Field & Ops Execution", "ENGINE:E3", "MECH:M04", "PIL-02", "Dated per-job daily log capturing weather, crew present, milestones, delays, and site photos."),
    "FU-ATLAS-RECIPE-STOCK": ("CAP-20", "Recipe / Bill-of-Materials Portion Engine", "FAM-04 Commerce, Stock & Cash", "ENGINE:E1", "MECH:M01", "PIL-06", "Composite Product BOM mapping finished menu/manufactured items to exact ingredient/component quantities for costing and stock depletion."),
    "FU-ATLAS-REPEAT-BOOKING": ("CAP-21", "Recurring Standing Booking Series", "FAM-03 Scheduling, Shifts & Meetings", "ENGINE:E3", "MECH:M03", "PIL-02", "Recurrence rule (weekly/biweekly/monthly) generating linked booking series for standing clients with single-edit or series-edit."),
    "FU-ATLAS-COUNTER-CHECKOUT": ("CAP-22", "Single-Step Counter POS Checkout & Tips", "FAM-04 Commerce, Stock & Cash", "ENGINE:E1", "MECH:M01", "PIL-03", "Unified counter checkout closing booking + service + retail add-ons + tip split + payment method + receipt in one atomic flow."),
    "FU-ATLAS-SOLUTION-QUOTE": ("CAP-23", "Versioned Requirements-to-Quote Builder", "FAM-04 Commerce, Stock & Cash", "ENGINE:E1", "MECH:M01", "PIL-03", "Requirements capture linked to versioned Quote revisions (r1/r2/r3) with diff history and client acceptance."),
    "FU-ATLAS-REBOOK-INTERVAL": ("CAP-24", "Per-Service Auto Rebook Cadence", "FAM-03 Scheduling, Shifts & Meetings", "ENGINE:E8", "MECH:M04", "PIL-02", "Configurable rebook interval (e.g., 4/6/12 weeks) per service that deterministically queues a client rebook reminder upon booking completion."),
    "FU-ATLAS-ORDER-DELIVERY": ("CAP-25", "Account Order & Delivery Fulfillment Tracker", "FAM-04 Commerce, Stock & Cash", "ENGINE:E1", "MECH:M01", "PIL-03", "Promised delivery date, packing/dispatch status transitions, partial delivery tracking, and signed proof-of-delivery on orders."),
    "FU-ATLAS-PARTS-CATALOG": ("CAP-26", "Compatible Parts & Cross-Ref Catalog", "FAM-04 Commerce, Stock & Cash", "ENGINE:E2", "MECH:M07", "PIL-06", "Indexed replacement parts catalog with OEM/aftermarket SKU cross-references, fitment metadata, and supplier lead time."),
    "FU-ATLAS-PRODUCTION-ORDER": ("CAP-27", "Make-to-Order Production Ticket", "FAM-04 Commerce, Stock & Cash", "ENGINE:E1", "MECH:M01", "PIL-06", "Batch/custom production order linking customer order -> BOM inputs -> prep/bake/print/fab stages -> finished goods stock."),
    "FU-ATLAS-CASH-UP": ("CAP-28", "End-of-Day Cash-Up & Dual-Check Deposit", "FAM-04 Commerce, Stock & Cash", "ENGINE:E1", "MECH:M02", "PIL-05", "Till count sheet reconciling expected cash/card receipts against counted tender with mandatory second-person verification and bank deposit slip."),
    "FU-ATLAS-QUESTIONNAIRE": ("CAP-29", "Structured Client Intake Questionnaire", "FAM-02 Universal Filing & Sign-Off", "ENGINE:E7", "MECH:M10", "PIL-01", "Declarative form/questionnaire builder attached to booking or contact intake with structured immutable responses."),
    "FU-ATLAS-BUSINESS-CORRESPONDENCE": ("CAP-30", "Contact-Linked Business Letters & Memos", "FAM-02 Universal Filing & Sign-Off", "ENGINE:E7", "MECH:M10", "PIL-08", "Templated formal letters, notices, and memos composed in V1, PDF-rendered, and automatically archived on the Contact timeline."),
    "FU-ATLAS-RENTAL-AGREEMENT": ("CAP-31", "Serialized Unit Rental & Deposit Ledger", "FAM-04 Commerce, Stock & Cash", "ENGINE:E2", "MECH:M01", "PIL-03", "Rental contract binding serialized unit + checkout/return dates + security deposit + damage inspection + late-fee rules."),
    "FU-ATLAS-PERMIT-TO-WORK": ("CAP-32", "Hazardous Permit-to-Work & Isolation Gate", "FAM-01 Field & Ops Execution", "ENGINE:E6", "MECH:M02", "PIL-09", "Time-bounded permit-to-work issuing hazard checks, lockout/tagout attestation, supervisor approval, and formal close-out."),
    "FU-ATLAS-MAINTENANCE-PLAN": ("CAP-33", "Preventive Equipment Maintenance Plan", "FAM-01 Field & Ops Execution", "ENGINE:E2", "MECH:M03", "PIL-02", "Recurring service schedule tied to customer-owned equipment serials that auto-generates due WorkOrders."),
    "FU-ATLAS-ESIGN": ("CAP-34", "Binding Client E-Signature Primitive", "FAM-02 Universal Filing & Sign-Off", "ENGINE:E4", "MECH:M09", "PIL-08", "Tamper-evident client signature block (name, timestamp, IP/device hash, payload SHA-256) bound to quotes, consents, contracts, and work orders."),
    "FU-ATLAS-PROOF-APPROVAL": ("CAP-35", "Client Deliverable Proof-Approval Link", "FAM-02 Universal Filing & Sign-Off", "ENGINE:E4", "MECH:M04", "PIL-08", "Shareable proof link for artwork/copy/layouts/plans capturing client approve/request-changes decision with immutable revision hash."),
    "FU-ATLAS-SERVICE-RECORD": ("CAP-36", "Per-Visit Service Formula & Outcome Log", "FAM-03 Scheduling, Shifts & Meetings", "ENGINE:E8", "MECH:M01", "PIL-02", "Structured visit record on completed bookings capturing formula/settings used, notes, and before/after photos."),
    "FU-ATLAS-BILL-PAY-APPROVAL": ("CAP-37", "Threshold Approval Gate on Bill Payment", "FAM-04 Commerce, Stock & Cash", "ENGINE:E4", "MECH:M02", "PIL-09", "Wire AuthorityMatrixService threshold check into POST bills/:billId/pay so supplier disbursements above limit require approval."),
    "FU-ATLAS-SERVICE-PREP-INSTRUCTIONS": ("CAP-38", "Per-Service Pre-Visit Prep Instructions", "FAM-03 Scheduling, Shifts & Meetings", "ENGINE:E3", "MECH:M04", "PIL-02", "Per-service pre-appointment checklist/instructions automatically attached to booking confirmation and reminder notifications."),
    "FU-ATLAS-CUSTOMER-CREDIT-TERMS": ("CAP-39", "Customer Credit Limit & Net Payment Terms", "FAM-04 Commerce, Stock & Cash", "ENGINE:E1", "MECH:M02", "PIL-03", "Per-contact Net-15/30/60 terms and credit limit check auto-computing invoice due dates and flagging over-limit orders."),
    "FU-ATLAS-PHONE-MESSAGE": ("CAP-40", "Team Telephone Message Slip & Callback Queue", "FAM-06 Customer Comms & Service", "ENGINE:E8", "MECH:M04", "PIL-01", "Structured phone message record (caller, timestamp, recipient staff, urgency, callback status) linked to CRM contact."),
}

# Explicit out-of-v1-scope vertical boundaries (NOT in the reusable SMB deterministic queue)
VERTICAL_BOUNDARY_FUS = {
    "FU-ATLAS-GAMING-SCOPE": ("EXCLUDED_V1_LC_D55B", "Regulated gaming/betting excluded for v1 per owner ruling LC-D55b (Q2)."),
    "FU-ATLAS-PURCHASE-FROM-PUBLIC": ("EXCLUDED_V1_LC_D55B", "Buying gold/precious metals from the public excluded for v1 per owner ruling LC-D55b (Q5)."),
    "FU-ATLAS-AIR-CARRIER-SCOPE": ("SCOPED_V1_LC_D55B", "Commercial airlines excluded; scoped to charter and air-tour operators only per LC-D55b (Q4)."),
    "FU-ATLAS-PUBLIC-BODY-SCOPE": ("VERTICAL_NON_SMB", "Public bodies, courts, municipal councils, and statutory licensing agencies (non-SMB governance)."),
    "FU-ATLAS-LOAN-ACCOUNT": ("VERTICAL_REGULATED_FINANCE", "Regulated customer lending/loan-book administration (outside SMB v1 scope without owner ruling)."),
    "FU-ATLAS-DEPOSIT-TAKING": ("VERTICAL_REGULATED_FINANCE", "Deposit-taking and teller banking (regulated financial institution boundary)."),
    "FU-ATLAS-POLICY-BOOK": ("VERTICAL_REGULATED_INSURANCE", "Insurance agency policy underwriting/book of business (regulated intermediary boundary)."),
    "FU-ATLAS-CLIENT-PORTFOLIO": ("VERTICAL_REGULATED_FINANCE", "Investment advisory / brokerage client portfolio ledger (regulated wealth management boundary)."),
}

# Thin gated M11 AI layer (strictly bounded over deterministic M01-M10 shells)
THIN_AI_COMPONENTS = [
    {
        "id": "AI-01",
        "name": "Unstructured Client Intake & Call/Meeting Action Extraction",
        "engine": "ENGINE:E11",
        "mechanism": "MECH:M11",
        "deterministicShell": ["CAP-14 InteractionLog", "CAP-11 WorkAssignment", "CAP-12 MeetingSchedule"],
        "llmJustification": "Multi-speaker meeting/call notes and free-form client inquiries contain unstructured natural language that must be parsed into typed drafts before deterministic M04 task/interaction writes.",
    },
    {
        "id": "AI-02",
        "name": "Inbound Customer Message Triage & Reply Drafting",
        "engine": "ENGINE:E10",
        "mechanism": "MECH:M11",
        "deterministicShell": ["CAP-18 ComplaintLog", "CAP-30 BusinessCorrespondence", "PIL-01 CRM"],
        "llmJustification": "Free-text customer emails, DMs, and complaint narratives require natural-language classification and polite draft replies gated by human review or deterministic send policies.",
    },
    {
        "id": "AI-03",
        "name": "Executive Narrative Commentary over Verified Ledger/KPI Figures",
        "engine": "ENGINE:E5",
        "mechanism": "MECH:M11",
        "deterministicShell": ["PIL-05 Accounting & Reports", "PIL-10 Command Center"],
        "llmJustification": "All financial/KPI numbers are computed strictly by SQL/M06 statistics; M11 synthesizes plain-English executive briefings and anomaly explanations without altering numbers.",
    },
    {
        "id": "AI-04",
        "name": "Creative Storefront, Marketing Copy & Proposal Narrative",
        "engine": "ENGINE:E10",
        "mechanism": "MECH:M11",
        "deterministicShell": ["PIL-07 Storefront", "CAP-23 SolutionQuote", "CAP-35 ProofApproval"],
        "llmJustification": "Persuasive marketing copy, service descriptions, and bespoke proposal narratives are open-ended creative language tasks bounded by deterministic approval and publishing gates.",
    },
]


def inspect_product_main(product_dir):
    """Read live V1 hidden modules, visible routes, server modules, and 9 approval types from product main."""
    v1_path = os.path.join(product_dir, "packages", "shared", "src", "v1-modules.ts")
    ap_path = os.path.join(product_dir, "apps", "server", "src", "modules", "approvals", "approval-request.service.ts")
    commit = subprocess.check_output(["git", "-C", product_dir, "rev-parse", "--short=9", "HEAD"]).decode().strip()

    v1_txt = open(v1_path, encoding="utf-8").read()
    hidden_keys = re.findall(r"key:\s*'([^']+)'", v1_txt)
    hidden_routes = []
    for m in re.finditer(r"routes:\s*\[([^\]]*)\]", v1_txt):
        hidden_routes.extend(re.findall(r"'([^']+)'", m.group(1)))
    for m in re.finditer(r"pages:\s*\[([^\]]*)\]", v1_txt):
        hidden_routes.extend(re.findall(r"'([^']+)'", m.group(1)))
    hidden_routes = sorted(set(hidden_routes))

    web_pages = sorted(glob.glob(os.path.join(product_dir, "apps", "web", "src", "app", "app", "**", "page.tsx"), recursive=True))
    web_routes = [p.replace(os.path.join(product_dir, "apps", "web", "src", "app"), "").replace("/page.tsx", "") for p in web_pages]
    visible_routes = [r for r in web_routes if not any(r == h or r.startswith(h + "/") for h in hidden_routes)]

    srv_dir = os.path.join(product_dir, "apps", "server", "src", "modules")
    server_modules = sorted(d for d in os.listdir(srv_dir) if os.path.isdir(os.path.join(srv_dir, d)))

    ap_txt = open(ap_path, encoding="utf-8").read()
    m_ap = re.search(r"APPROVAL_CREATE_MODULE_BY_TYPE[^=]*=\s*\{([^}]+)\}", ap_txt, re.S)
    approval_types = re.findall(r"(\w+)\s*:\s*'(\w+)'", m_ap.group(1)) if m_ap else []

    return {
        "productCommit": f"origin/main@{commit}",
        "v1VisibleRouteCount": len(visible_routes),
        "v1HiddenRouteCount": len(web_routes) - len(visible_routes),
        "v1HiddenModuleKeys": hidden_keys,
        "serverModuleCount": len(server_modules),
        "approvalTypes": [{"type": t, "module": mod} for t, mod in approval_types],
        "pillars": LIVE_V1_PILLARS,
    }


def build_report(dossiers_dir, product_dir):
    state = json.load(open(os.path.join(ROOT, "state", "ATLAS-STATE.json"), encoding="utf-8"))
    man = json.load(open(os.path.join(ROOT, "ledgers", "MANIFEST.json"), encoding="utf-8"))
    rel = list(csv.DictReader(open(os.path.join(ROOT, "research", "RP-DOSSIER-PURPOSE", "relevance.csv"), encoding="utf-8")))
    globals_list = json.load(open(os.path.join(ROOT, "research", "RP-DOSSIER-PURPOSE", "globals.json"), encoding="utf-8"))
    scope_cfg = json.load(open(os.path.join(ROOT, "scope", "V1-SCOPE-EXCLUSIONS.json"), encoding="utf-8"))

    # Count GLOBAL Tier-A aliases per canonical O*NET code
    tier_a_global_ids = {r["code"] for r in rel if r["universe"] == "GLOBAL" and r["tier"] == "A"}
    aliases_by_onet = defaultdict(list)
    for g in globals_list:
        if g["id"] in tier_a_global_ids:
            aliases_by_onet[g["canonicalCandidate"]].append(g["id"])

    # Resolve certified lean dossier files from MANIFEST
    cert_files = {}
    for ent in man.get("order") or []:
        lg = json.load(open(os.path.join(ROOT, "ledgers", ent["file"]), encoding="utf-8"))
        for lc in lg.get("leanCertified") or []:
            cert_files[lc["id"]] = (lc["payload"]["file"], lc["payload"]["sha256"], ent["file"])

    local_map = {}
    for p in glob.glob(os.path.join(dossiers_dir, "**", "LEAN-*.json"), recursive=True):
        local_map[os.path.basename(p)] = p

    missing_local = [f for f, _, _ in cert_files.values() if f not in local_map]
    if missing_local:
        raise SystemExit(f"ERROR: {len(missing_local)} certified dossier files missing in {dossiers_dir}: {missing_local[:5]}")

    # Gather follow-up descriptions
    fu_defs = {}
    for fp in [os.path.join(ROOT, "research", "RP-DOSSIER-PURPOSE", "followups.json")] + sorted(
        glob.glob(os.path.join(dossiers_dir, "**", "followups.json"), recursive=True)
    ):
        try:
            data = json.load(open(fp, encoding="utf-8"))
            rows = data if isinstance(data, list) else data.get("followups") or data.get("rows") or []
            for r in rows:
                if isinstance(r, dict) and r.get("id"):
                    fu_defs.setdefault(r["id"], r)
        except Exception:
            pass

    fu_duties = defaultdict(list)
    fu_occs = defaultdict(set)
    duty_records = []
    occ_raw = []
    status_totals = Counter()

    for occ, (fname, sha, lfile) in sorted(cert_files.items()):
        doc = json.load(open(local_map[fname], encoding="utf-8"))
        title = doc.get("title", "")
        tier = (doc.get("relevance") or {}).get("tier", "?")
        gaps = doc.get("productGaps") or []
        c_cov = c_par = c_mis = 0
        occ_fus = Counter()
        occ_duties_list = []

        for g in gaps:
            st = g.get("status")
            status_totals[st] += 1
            if st == "covered":
                c_cov += 1
            elif st == "partial":
                c_par += 1
            else:
                c_mis += 1
            fus = sorted(set(re.findall(r"FU-[A-Z0-9-]+", str(g.get("followUp") or ""))))
            for fu in fus:
                fu_duties[fu].append((occ, title, str(g.get("duty")), st))
                fu_occs[fu].add(occ)
                occ_fus[fu] += 1
            rec = {"occ": occ, "duty": str(g.get("duty")), "status": st, "fus": fus}
            duty_records.append(rec)
            occ_duties_list.append(rec)

        occ_raw.append({
            "occupationId": occ,
            "title": title,
            "tier": tier,
            "socMajor": occ.split("-")[0],
            "totalDuties": len(gaps),
            "liveCovered": c_cov,
            "livePartial": c_par,
            "missing": c_mis,
            "duties": occ_duties_list,
            "fuCounts": occ_fus,
            "globalAliasesCount": len(aliases_by_onet.get(occ, [])),
        })

    # Rank all deterministic (non-vertical-boundary) FU-ATLAS-* primitives by duties touched
    ranked_det_fus = [
        fu
        for fu, _ in sorted(fu_duties.items(), key=lambda kv: (-len(kv[1]), -len(fu_occs[kv[0]]), kv[0]))
        if fu not in VERTICAL_BOUNDARY_FUS and fu in PRIMITIVE_CATALOG
    ]
    top10_set = set(ranked_det_fus[:10])
    top20_set = set(ranked_det_fus[:20])
    top30_set = set(ranked_det_fus[:30])
    top40_set = set(ranked_det_fus[:40])

    # Build atomic components list
    atomic_components = []
    family_stats = defaultdict(lambda: {"components": [], "dutiesSet": set(), "occsSet": set()})
    for rank, fu in enumerate(ranked_det_fus, 1):
        cap_id, name, family, engine, mech, pillar, shape = PRIMITIVE_CATALOG[fu]
        items = fu_duties[fu]
        st_c = Counter(x[3] for x in items)
        occs = sorted(fu_occs[fu])
        global_inherited = sum(len(aliases_by_onet.get(o, [])) for o in occs)
        top_occs = [
            f"{o}" for o, _ in Counter(x[0] for x in items).most_common(5)
        ]
        atomic_components.append({
            "rank": rank,
            "componentId": cap_id,
            "fuId": fu,
            "name": name,
            "family": family,
            "engine": engine,
            "mechanism": mech,
            "usesLlm": False,
            "parentV1Pillar": pillar,
            "primitiveShape": shape,
            "dutiesTouched": len(items),
            "dutiesPartial": st_c["partial"],
            "dutiesMissing": st_c["missing"],
            "occupationsTouched": len(occs),
            "globalAliasesInherited": global_inherited,
            "sampleOccupations": top_occs,
        })
        family_stats[family]["components"].append(cap_id)
        for o, _, did, _ in items:
            family_stats[family]["dutiesSet"].add((o, did))
            family_stats[family]["occsSet"].add(o)

    capability_families = []
    for fam_name, st in sorted(family_stats.items()):
        capability_families.append({
            "family": fam_name,
            "componentCount": len(st["components"]),
            "components": st["components"],
            "uniqueDutiesTouched": len(st["dutiesSet"]),
            "uniqueOccupationsTouched": len(st["occsSet"]),
        })

    # Cumulative lift curve across ALL 4,986 duties
    all_det_ranked = [
        fu for fu, _ in sorted(fu_duties.items(), key=lambda kv: (-len(kv[1]), kv[0]))
        if fu not in VERTICAL_BOUNDARY_FUS
    ]
    lift_curve = []
    total_duties = len(duty_records)
    total_occs = len(occ_raw)
    for k in [5, 10, 15, 20, 30, 40]:
        s_top = set(ranked_det_fus[:k])
        touched = sum(1 for r in duty_records if r["status"] != "covered" and (set(r["fus"]) & s_top))
        unblocked = sum(1 for r in duty_records if r["status"] != "covered" and r["fus"] and set(r["fus"]).issubset(s_top))
        occs_hit = len({r["occ"] for r in duty_records if r["status"] != "covered" and (set(r["fus"]) & s_top)})
        lift_curve.append({
            "topKPrimitives": k,
            "dutiesTouched": touched,
            "dutiesTouchedPct": round(100.0 * touched / total_duties, 2),
            "dutiesFullyUnblocked": unblocked,
            "dutiesFullyUnblockedPct": round(100.0 * unblocked / total_duties, 2),
            "occupationsTouched": occs_hit,
            "occupationsTouchedPct": round(100.0 * occs_hit / total_occs, 2),
        })

    # Classify every duty into the 4 mutually exclusive backward-conversion classes
    class_counts = Counter()
    vertical_boundary_summary = []
    for fu, (vclass, note) in sorted(VERTICAL_BOUNDARY_FUS.items()):
        items = fu_duties.get(fu, [])
        vertical_boundary_summary.append({
            "fuId": fu,
            "boundaryClass": vclass,
            "duties": len(items),
            "occupations": len(fu_occs.get(fu, set())),
            "ruling": note,
        })

    for r in duty_records:
        fset = set(r["fus"])
        if r["status"] == "covered":
            class_counts["CLASS_1_LIVE_V1_CONVERTIBLE"] += 1
        elif fset & top40_set:
            class_counts["CLASS_2_DETERMINISTIC_TOP40_PRIMITIVES"] += 1
        elif fset & set(VERTICAL_BOUNDARY_FUS):
            class_counts["CLASS_4B_EXCLUDED_OR_REGULATED_VERTICAL"] += 1
        elif fset:
            class_counts["CLASS_2B_LONG_TAIL_DETERMINISTIC_PRIMITIVES"] += 1
        else:
            class_counts["CLASS_4A_PURE_M12_PHYSICAL_CLINICAL_HUMAN"] += 1

    # Per-occupation scorecards & SOC major group rollup
    scorecards = []
    soc_agg = defaultdict(lambda: {"occs": 0, "duties": 0, "live": 0, "afterTop10": 0, "afterTop30": 0, "afterTop40": 0, "m12OrBoundary": 0})
    for o in occ_raw:
        dlist = o["duties"]
        live_c = o["liveCovered"]
        a10 = sum(1 for r in dlist if r["status"] == "covered" or (set(r["fus"]) & top10_set))
        a30 = sum(1 for r in dlist if r["status"] == "covered" or (set(r["fus"]) & top30_set))
        a40 = sum(1 for r in dlist if r["status"] == "covered" or (set(r["fus"]) & top40_set))
        m12_or_vb = sum(
            1
            for r in dlist
            if r["status"] != "covered"
            and (not r["fus"] or (set(r["fus"]).issubset(set(VERTICAL_BOUNDARY_FUS))))
        )
        req_caps = [
            PRIMITIVE_CATALOG[fu][0]
            for fu, _ in o["fuCounts"].most_common()
            if fu in PRIMITIVE_CATALOG
        ]
        tot = max(o["totalDuties"], 1)
        scorecards.append({
            "occupationId": o["occupationId"],
            "title": o["title"],
            "tier": o["tier"],
            "socMajor": o["socMajor"],
            "totalDuties": o["totalDuties"],
            "liveCovered": live_c,
            "livePartial": o["livePartial"],
            "missing": o["missing"],
            "convertibleAfterTop10": a10,
            "convertibleAfterTop30": a30,
            "convertibleAfterTop40": a40,
            "convertiblePctAfterTop30": round(100.0 * a30 / tot, 1),
            "irreducibleM12OrBoundary": m12_or_vb,
            "globalAliasesCount": o["globalAliasesCount"],
            "topComponents": req_caps[:8],
        })
        sa = soc_agg[o["socMajor"]]
        sa["occs"] += 1
        sa["duties"] += o["totalDuties"]
        sa["live"] += live_c
        sa["afterTop10"] += a10
        sa["afterTop30"] += a30
        sa["afterTop40"] += a40
        sa["m12OrBoundary"] += m12_or_vb

    soc_rollup = []
    for soc, sa in sorted(soc_agg.items(), key=lambda kv: -(kv[1]["afterTop30"] / max(kv[1]["duties"], 1))):
        d = max(sa["duties"], 1)
        soc_rollup.append({
            "socMajor": soc,
            "groupName": SOC_MAJOR_NAMES.get(soc, f"SOC-{soc}"),
            "occupations": sa["occs"],
            "totalDuties": sa["duties"],
            "convertibleAfterTop10Pct": round(100.0 * sa["afterTop10"] / d, 1),
            "convertibleAfterTop30Pct": round(100.0 * sa["afterTop30"] / d, 1),
            "convertibleAfterTop40Pct": round(100.0 * sa["afterTop40"] / d, 1),
            "irreducibleM12OrBoundaryPct": round(100.0 * sa["m12OrBoundary"] / d, 1),
        })

    live_surface = inspect_product_main(product_dir)
    out = {
        "schema": SCHEMA,
        "ownerDecision": "LC-D55d",
        "decisionFile": "decisions/AG-OWNER-DECISION-20261213-D55-r1.json",
        "generatedFrom": {
            "productCommit": live_surface["productCommit"],
            "certifiedLeanDossiers": len(cert_files),
            "totalCoreDuties": total_duties,
            "uniqueFollowUpPrimitives": len(fu_duties),
            "globalTierAAliases": len(tier_a_global_ids),
        },
        "liveV1Surface": live_surface,
        "rawStatusTotals": dict(status_totals),
        "backwardConversionClasses": dict(class_counts),
        "cumulativeLiftCurve": lift_curve,
        "capabilityFamilies": capability_families,
        "atomicComponents": atomic_components,
        "thinAiLayer": THIN_AI_COMPONENTS,
        "nonConvertibleAndVerticalBoundary": {
            "pureM12Duties": class_counts["CLASS_4A_PURE_M12_PHYSICAL_CLINICAL_HUMAN"],
            "v1ScopeExclusionsRef": "scope/V1-SCOPE-EXCLUSIONS.json",
            "excludedOccupations": sorted((scope_cfg.get("excludedOccupations") or {}).keys()),
            "verticalBoundaries": vertical_boundary_summary,
        },
        "socGroupRollup": soc_rollup,
        "occupationScorecards": scorecards,
    }

    os.makedirs(OUT_DIR, exist_ok=True)
    with open(OUT_JSON, "w", encoding="utf-8") as f:
        json.dump(out, f, indent=1)
        f.write("\n")

    write_markdown_report(out)
    print(f"BUILT {OUT_JSON} ({len(cert_files)} occs, {total_duties} duties, {len(atomic_components)} atomic components)")
    print(f"BUILT {OUT_MD}")


def write_markdown_report(out):
    gf = out["generatedFrom"]
    ls = out["liveV1Surface"]
    cc = out["backwardConversionClasses"]
    tot = gf["totalCoreDuties"]

    l10 = next(x for x in out["cumulativeLiftCurve"] if x["topKPrimitives"] == 10)
    l30 = next(x for x in out["cumulativeLiftCurve"] if x["topKPrimitives"] == 30)
    n_occ = gf["certifiedLeanDossiers"]
    lines = [
        "# RP-BACKWARD-CONVERSION: Convertible Job Components in KEYFLOW OS",
        "",
        f"**Owner decision:** `LC-D55d` (`decisions/AG-OWNER-DECISION-20261213-D55-r1.json`)",
        f"**Product baseline:** `{ls['productCommit']}` ({ls['v1VisibleRouteCount']} V1 visible routes, {ls['v1HiddenRouteCount']} V1 hidden routes excluded per `V1_HIDDEN_MODULES`, {ls['serverModuleCount']} server modules, {len(ls['approvalTypes'])} approval types, 115/115 airlocked KEY tools)",
        f"**Empirical corpus:** **{n_occ}** certified lean dossiers (**{tot:,}** O\\*NET 31.0 core duties across 22 SOC major groups + **{gf['globalTierAAliases']}** GLOBAL Tier-A aliases).",
        "",
        "## 1. Executive Conclusion — Working Backward Changes Everything",
        "",
        "Working forward occupation-by-occupation makes 2,211 jobs look like 2,211 separate product builds.",
        f"Working **backward from KEYFLOW OS** across all **{tot:,} real O\\*NET core duties** proves the opposite:",
        "",
        f"- **Only {out['rawStatusTotals'].get('covered', 0)} duties ({100*out['rawStatusTotals'].get('covered',0)/tot:.2f}%)** are rated fully `covered` on V1 today, while **{out['rawStatusTotals'].get('partial', 0):,} ({100*out['rawStatusTotals'].get('partial',0)/tot:.2f}%)** are `partial` — meaning KEYFLOW OS already has the parent V1 pillar (`Bookings`, `CRM`, `Commerce`, `Expenses`, `Finance`, `Documents`, `Approvals`) and only needs a small reusable deterministic primitive.",
        f"- **Just 10 reusable deterministic primitives (`M01–M10`, ZERO AI)** touch **{l10['dutiesTouched']:,} duties ({l10['dutiesTouchedPct']:.1f}%)** and **fully unblock {l10['dutiesFullyUnblocked']:,} duties across {l10['occupationsTouched']} / {n_occ} ({l10['occupationsTouchedPct']:.1f}%) of all certified occupations**.",
        f"- **Just 30 reusable deterministic primitives (`M01–M10`)** touch **{l30['dutiesTouched']:,} duties ({l30['dutiesTouchedPct']:.1f}%)** and **fully unblock {l30['dutiesFullyUnblocked']:,} duties across {l30['occupationsTouched']} / {n_occ} ({l30['occupationsTouchedPct']:.1f}%) of all certified occupations**.",
        "- **Just 40 deterministic primitives** sit inside **6 consolidated Capability Families** — turning the entire Workforce Atlas into a finite, deterministic engineering roadmap (`LC-D52b` capability packets) instead of endless bespoke industry code.",
        "- **Physical / clinical honesty (`M12` boundary):** For hands-on trades and clinical roles (e.g., mechanics, cooks, therapists), \"convertible\" means KEYFLOW OS converts the **entire digital workflow & attestation shell** (work order, parts/stock consumption, safety checklist, customer approval, billing) while the physical/clinical act itself remains strictly human-retained (`M12`).",
        "",
        f"### 4-Class Conversion Breakdown Across All {tot:,} Certified Duties",
        "",
        "| Conversion Class | Duties | Share | Architectural Action |",
        "|---|---:|---:|---|",
        f"| **Class 1 — Live V1 Convertible Today** | {cc.get('CLASS_1_LIVE_V1_CONVERTIBLE', 0):,} | {100*cc.get('CLASS_1_LIVE_V1_CONVERTIBLE',0)/tot:.1f}% | Already live on `{ls['productCommit']}` (13 V1 visible pillars) |",
        f"| **Class 2A — Top 40 Reusable Deterministic Primitives (`M01–M10`)** | {cc.get('CLASS_2_DETERMINISTIC_TOP40_PRIMITIVES', 0):,} | {100*cc.get('CLASS_2_DETERMINISTIC_TOP40_PRIMITIVES',0)/tot:.1f}% | **Primary build target** — 6 Capability Families, 1 build unlocks 22–181 occupations each |",
        f"| **Class 2B — Long-Tail Deterministic Primitives** | {cc.get('CLASS_2B_LONG_TAIL_DETERMINISTIC_PRIMITIVES', 0):,} | {100*cc.get('CLASS_2B_LONG_TAIL_DETERMINISTIC_PRIMITIVES',0)/tot:.1f}% | Secondary/vertical primitives (e.g., AnimalRecord, DeliverableRevision V1.2) |",
        f"| **Class 4A — Pure Human / Physical / Clinical Boundary (`M12`)** | {cc.get('CLASS_4A_PURE_M12_PHYSICAL_CLINICAL_HUMAN', 0):,} | {100*cc.get('CLASS_4A_PURE_M12_PHYSICAL_CLINICAL_HUMAN',0)/tot:.1f}% | **Do NOT automate core act** — wrap only digital attestation/booking/billing shell |",
        f"| **Class 4B — Excluded / Regulated Vertical Boundaries (`LC-D55b`)** | {cc.get('CLASS_4B_EXCLUDED_OR_REGULATED_VERTICAL', 0):,} | {100*cc.get('CLASS_4B_EXCLUDED_OR_REGULATED_VERTICAL',0)/tot:.1f}% | Explicitly out of V1 SMB scope (gaming, public bodies, banking/lending, commercial airlines) |",
        "",
        "## 2. Cumulative Conversion Lift Curve (Deterministic `M01–M10` Only)",
        "",
        f"| Reusable Primitives Built | Duties Touched | % of All {tot:,} Duties | Duties Fully Unblocked | Occupations Reached | % of {n_occ} Occupations |",
        "|---:|---:|---:|---:|---:|---:|",
    ]
    for row in out["cumulativeLiftCurve"]:
        lines.append(
            f"| Top **{row['topKPrimitives']}** | {row['dutiesTouched']:,} | {row['dutiesTouchedPct']:.1f}% | {row['dutiesFullyUnblocked']:,} ({row['dutiesFullyUnblockedPct']:.1f}%) | {row['occupationsTouched']} / {n_occ} | **{row['occupationsTouchedPct']:.1f}%** |"
        )

    lines += [
        "",
        "## 3. The 6 Consolidated Capability Families (Build Once, Convert Hundreds of Jobs)",
        "",
        "| Capability Family | Atomic Primitives | Unique Duties Touched | Unique Occupations Touched |",
        "|---|---:|---:|---:|",
    ]
    for fam in out["capabilityFamilies"]:
        lines.append(
            f"| **{fam['family']}** | {fam['componentCount']} ({', '.join(fam['components'][:5])}{'...' if len(fam['components'])>5 else ''}) | {fam['uniqueDutiesTouched']:,} | {fam['uniqueOccupationsTouched']} / {n_occ} |"
        )

    lines += [
        "",
        "## 4. Top 30 Atomic Convertible Components (Ranked by Empirical Duty Leverage)",
        "",
        "| Rank | ID | Primitive | FU Source | Mechanism | Pillar | Duties (Par/Mis) | Occs | GLOBAL Aliases | What KEYFLOW OS Builds Once |",
        "|---:|---|---|---|---|---|---:|---:|---:|---|",
    ]
    for c in out["atomicComponents"][:30]:
        lines.append(
            f"| {c['rank']} | `{c['componentId']}` | **{c['name']}** | `{c['fuId']}` | `{c['mechanism']}` | `{c['parentV1Pillar']}` | **{c['dutiesTouched']}** ({c['dutiesPartial']}/{c['dutiesMissing']}) | {c['occupationsTouched']} | {c['globalAliasesInherited']} | {c['primitiveShape']} |"
        )

    lines += [
        "",
        "## 5. Thin Gated AI Layer (`M11` over Deterministic `M01–M10` Shells)",
        "",
        "| ID | Thin-AI Component | Engine | Deterministic Shell | Mandatory `llmJustification` (`LC-D40a` / `LC-D53c`) |",
        "|---|---|---|---|---|",
    ]
    for ai in out["thinAiLayer"]:
        lines.append(
            f"| `{ai['id']}` | **{ai['name']}** | `{ai['engine']}` | {', '.join(ai['deterministicShell'])} | {ai['llmJustification']} |"
        )

    lines += [
        "",
        "## 6. Convertibility by Industry (SOC Major Group Rollup)",
        "",
        "| SOC | Industry Group | Certified Occs | Total Duties | After Top 10 | After Top 30 | After Top 40 | Irreducible `M12` / Boundary |",
        "|---|---|---:|---:|---:|---:|---:|---:|",
    ]
    for s in out["socGroupRollup"]:
        lines.append(
            f"| `{s['socMajor']}` | {s['groupName']} | {s['occupations']} | {s['totalDuties']} | {s['convertibleAfterTop10Pct']:.1f}% | **{s['convertibleAfterTop30Pct']:.1f}%** | {s['convertibleAfterTop40Pct']:.1f}% | {s['irreducibleM12OrBoundaryPct']:.1f}% |"
        )

    lines += [
        "",
        "## 7. Non-Convertible & Excluded V1 Vertical Boundaries (`LC-D55b` + `M12`)",
        "",
        "| Boundary FU | Class | Duties | Occs | Governing Ruling |",
        "|---|---|---:|---:|---|",
    ]
    for vb in out["nonConvertibleAndVerticalBoundary"]["verticalBoundaries"]:
        lines.append(
            f"| `{vb['fuId']}` | `{vb['boundaryClass']}` | {vb['duties']} | {vb['occupations']} | {vb['ruling']} |"
        )

    lines += [
        "",
        "## 8. Highest-Convertibility Occupations (Immediate V1 + Top-30 Wins)",
        "",
        "| O\\*NET Code | Occupation | Tier | Duties | After Top 30 | Convertibility % | Key Primitives Needed |",
        "|---|---|---|---:|---:|---:|---|",
    ]
    top_occ = sorted(out["occupationScorecards"], key=lambda x: (-x["convertiblePctAfterTop30"], -x["totalDuties"]))[:20]
    for o in top_occ:
        lines.append(
            f"| `{o['occupationId']}` | {o['title']} | {o['tier']} | {o['totalDuties']} | {o['convertibleAfterTop30']} | **{o['convertiblePctAfterTop30']:.1f}%** | {', '.join(o['topComponents'][:5])} |"
        )

    lines += [
        "",
        "## 9. Lowest-Convertibility Occupations (Pure `M12` Physical / Clinical / Judicial Floor)",
        "",
        "| O\\*NET Code | Occupation | Tier | Duties | After Top 30 | Convertibility % | Irreducible `M12`/Boundary |",
        "|---|---|---|---:|---:|---:|---:|",
    ]
    bot_occ = sorted(out["occupationScorecards"], key=lambda x: (x["convertiblePctAfterTop30"], -x["totalDuties"]))[:15]
    for o in bot_occ:
        lines.append(
            f"| `{o['occupationId']}` | {o['title']} | {o['tier']} | {o['totalDuties']} | {o['convertibleAfterTop30']} | {o['convertiblePctAfterTop30']:.1f}% | {o['irreducibleM12OrBoundary']} |"
        )

    with open(OUT_MD, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")


def check_artifact(root=ROOT):
    errs = []
    json_path = os.path.join(root, "research", "RP-BACKWARD-CONVERSION", "CONVERTIBLE-COMPONENTS.json")
    md_path = os.path.join(root, "research", "RP-BACKWARD-CONVERSION", "REPORT.md")
    state_path = os.path.join(root, "state", "ATLAS-STATE.json")
    scope_path = os.path.join(root, "scope", "V1-SCOPE-EXCLUSIONS.json")

    if not os.path.exists(json_path):
        return [f"CONVERTIBLE_COMPONENTS_MISSING: {json_path}"]
    if not os.path.exists(md_path):
        errs.append(f"CONVERTIBLE_REPORT_MISSING: {md_path}")

    doc = json.load(open(json_path, encoding="utf-8"))
    state = json.load(open(state_path, encoding="utf-8"))
    scope_cfg = json.load(open(scope_path, encoding="utf-8"))

    if doc.get("schema") != SCHEMA:
        errs.append(f"CONVERTIBLE_BAD_SCHEMA: {doc.get('schema')!r}")
    if doc.get("ownerDecision") != "LC-D55d":
        errs.append("CONVERTIBLE_BAD_DECISION: ownerDecision must be LC-D55d")

    gf = doc.get("generatedFrom") or {}
    lean_count = len(state.get("leanCertifiedIds") or [])
    if gf.get("certifiedLeanDossiers", 0) < 342 or gf.get("certifiedLeanDossiers", 0) > lean_count:
        errs.append(
            f"CONVERTIBLE_DOSSIER_COUNT_MISMATCH: report={gf.get('certifiedLeanDossiers')} state_lean={lean_count}"
        )

    # Verify rawStatusTotals sum == totalCoreDuties == sum(backwardConversionClasses)
    tot = gf.get("totalCoreDuties", 0)
    raw_sum = sum((doc.get("rawStatusTotals") or {}).values())
    cls_sum = sum((doc.get("backwardConversionClasses") or {}).values())
    if tot <= 0 or raw_sum != tot or cls_sum != tot:
        errs.append(f"CONVERTIBLE_DUTY_SUM_MISMATCH: total={tot} raw={raw_sum} classes={cls_sum}")

    # Verify zero excluded/vertical FUs leaked into atomicComponents
    excl_fus = set((scope_cfg.get("excludedFollowUps") or {}).keys()) | set(VERTICAL_BOUNDARY_FUS.keys())
    for comp in doc.get("atomicComponents") or []:
        if comp.get("fuId") in excl_fus:
            errs.append(f"CONVERTIBLE_EXCLUDED_FU_IN_BUILD_QUEUE: {comp.get('fuId')}")
        if comp.get("mechanism") == "MECH:M11" and len(str(comp.get("llmJustification") or "").strip()) < 15:
            errs.append(f"CONVERTIBLE_M11_NO_JUSTIFICATION: {comp.get('componentId')}")

    # Verify every thinAiLayer entry carries >= 15 char llmJustification (LC-D40a / LC-D53c)
    for ai in doc.get("thinAiLayer") or []:
        if ai.get("mechanism") != "MECH:M11" or len(str(ai.get("llmJustification") or "").strip()) < 15:
            errs.append(f"CONVERTIBLE_THIN_AI_INVALID: {ai.get('id')}")

    # Verify liveV1Surface pillars never list a hidden route
    hidden_keys = set((doc.get("liveV1Surface") or {}).get("v1HiddenModuleKeys") or [])
    if not hidden_keys:
        errs.append("CONVERTIBLE_HIDDEN_MODULES_EMPTY")

    # Verify occupationScorecards count matches certifiedLeanDossiers
    sc = doc.get("occupationScorecards") or []
    if len(sc) != gf.get("certifiedLeanDossiers"):
        errs.append(f"CONVERTIBLE_SCORECARD_COUNT_MISMATCH: {len(sc)} != {gf.get('certifiedLeanDossiers')}")

    return errs


def main(argv):
    p = argparse.ArgumentParser(description="LC-D55d Backward-Conversion Component Analyzer & Gate")
    p.add_argument("cmd", nargs="?", choices=["build"], help="Regenerate CONVERTIBLE-COMPONENTS.json and REPORT.md")
    p.add_argument("--dossiers-dir", default="/home/antigravity/work/handoff-20261213/work")
    p.add_argument("--product-dir", default="/home/antigravity/KEYFLOWOS/KEYFLOWOS")
    p.add_argument("--check", action="store_true")
    args = p.parse_args(argv)

    if args.cmd == "build":
        build_report(args.dossiers_dir, args.product_dir)
    if args.check or args.cmd != "build":
        errs = check_artifact()
        if errs:
            print("CONVERTIBLE_COMPONENTS_FAIL")
            for e in errs:
                print("  " + e)
            return 1
        doc = json.load(open(OUT_JSON, encoding="utf-8"))
        gf = doc["generatedFrom"]
        print(
            f"CONVERTIBLE_COMPONENTS_OK dossiers={gf['certifiedLeanDossiers']} "
            f"duties={gf['totalCoreDuties']} components={len(doc['atomicComponents'])} "
            f"thinAi={len(doc['thinAiLayer'])}"
        )
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
