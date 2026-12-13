#!/usr/bin/env python3
"""Counter-R&D Adoption Discovery Engine across ALL 1,016 O*NET 31.0 occupations (+ 473 GLOBAL labels).

Flips forward Atlas R&D around: instead of asking "what does every job need from software?",
asks empirically across ALL 1,016 O*NET occupations (Tier A, B, and C):
  1. Which business areas & jobs will ACTUALLY adopt KEYFLOW OS fastest on V1 right now?
  2. Which massive SMB clusters unlock immediately in Wave 1 (Top 5-10 deterministic primitives)?
  3. Which high-relevance Tier A/B jobs are ADOPTION TRAPS (clinical EHR walls, government/courts,
     regulated banking/insurance/gaming, enterprise ERP lock-in) that waste GTM & engineering?
  4. Which HIDDEN ADOPTION GEMS sit inside Tier B (skipped) and Tier C that forward scoring missed?

Signals are 100% deterministic and sourced from:
  - Pinned O*NET 31.0 CSVs (1,016 occupations, 18,838 tasks, 74,702 work activities, 31,821 software skills)
  - 343 certified lean dossiers & RP-BACKWARD-CONVERSION/CONVERTIBLE-COMPONENTS.json
  - scope/V1-SCOPE-EXCLUSIONS.json (LC-D55b)
  - research/RP-DOSSIER-PURPOSE/relevance.csv & globals.json

Usage:
  python3 tools/counter_rd_adoption.py build --onet-dir /home/antigravity/work/onet31/db_31_0_csv
  python3 tools/counter_rd_adoption.py --check
"""
import argparse
import csv
import json
import os
import re
import sys
from collections import Counter, defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "research", "RP-COUNTER-RD-ADOPTION")
OUT_JSON = os.path.join(OUT_DIR, "ADOPTION-SCORECARD.json")
OUT_MD = os.path.join(OUT_DIR, "REPORT.md")
SCHEMA = "peopleworks.atlas.counter-rd-adoption.v1"

# Exact O*NET 31.0 software categories replaceable by KEYFLOW OS V1 + Wave-1
KEYFLOW_CORE_SW = {
    "Customer relationship management CRM software",
    "Accounting software",
    "Calendar and scheduling software",
    "Point of sale POS software",
    "Inventory management software",
    "Document management software",
    "Sales and marketing software",
    "Time accounting software",
    "Project management software",
    "Web page creation and editing software",
    "Facilities management software",
    "Human resources software",
}
SMB_PATCHWORK_SW = {
    "Spreadsheet software",
    "Word processing software",
    "Office suite software",
    "Electronic mail software",
    "Desktop communications software",
    "Instant messaging software",
}

# Hard non-V1 software lock-in categories (Counter-R&D adoption walls)
HARD_WALL_SW = {
    "Medical software": "CLINICAL_EHR_WALL",
    "Enterprise resource planning ERP software": "ENTERPRISE_ERP_WALL",
    "Enterprise application integration software": "ENTERPRISE_ERP_WALL",
    "Computer aided design CAD software": "CAD_ENGINEERING_WALL",
    "Computer aided manufacturing CAM software": "CAD_ENGINEERING_WALL",
    "Industrial control software": "INDUSTRIAL_SCADA_WALL",
    "Analytical or scientific software": "SCIENTIFIC_LAB_WALL",
    "Development environment software": "DEV_IDE_WALL",
    "Object or component oriented development software": "DEV_IDE_WALL",
    "Geographic information system": "GIS_SPECIALIST_WALL",
}

# O*NET Work Activity IDs (scale IM: 1.0 - 5.0)
WA_KEYFLOW_PULL = [
    "4.A.2.b.5",  # Scheduling Work and Activities
    "4.A.4.a.6",  # Selling or Influencing Others
    "4.A.4.a.8",  # Performing for or Working Directly with the Public
    "4.A.4.a.3",  # Communicating with People Outside the Organization
    "4.A.4.c.1",  # Performing Administrative Activities
    "4.A.4.c.3",  # Monitoring and Controlling Resources
    "4.A.3.b.1",  # Working with Computers
    "4.A.3.b.6",  # Documenting/Recording Information
    "4.A.4.b.1",  # Coordinating the Work and Activities of Others
    "4.A.2.b.6",  # Organizing, Planning, and Prioritizing Work
]
WA_PHYSICAL_DRAG = [
    "4.A.3.a.1",  # Performing General Physical Activities
    "4.A.3.a.2",  # Handling and Moving Objects
    "4.A.3.a.3",  # Controlling Machines and Processes
    "4.A.3.a.4",  # Operating Vehicles, Mechanized Devices, or Equipment
]

# Task keyword detectors (regex over verbatim O*NET task statements)
RE_V1_LIVE = re.compile(
    r"\b(schedule|appointment|book(?:ing|s)?|invoice|bill(?:ing|s)?|quote|estimate|payment|receipt|"
    r"client|customer|contact|lead|follow[\s-]up|account(?:ing|s)?|ledger|reconcil|expense|budget|"
    r"inventory|stock|catalog|order|document|contract|report|payroll|tax|email|campaign|storefront|sale|price)\b",
    re.I,
)
RE_WAVE1 = re.compile(
    r"\b(work order|dispatch|repair log|maintenance|equipment|tool|checklist|inspect(?:ion)?|safety|"
    r"shift|roster|rota|staff|employee|train(?:ing)?|certif|assign|meeting|incident|complaint|"
    r"event|tour|class|group|session|recipe|menu|ingredient|delivery|rental|custody|parcel|luggage|proof|sign)\b",
    re.I,
)
RE_REGULATED_PUBLIC = re.compile(
    r"\b(court|judge|magistrate|legislat|municipal|government|federal|state law|police|sheriff|arrest|"
    r"firefight|prison|correctional|parole|probation|military|armed forces|postal service|tax examiner|"
    r"customs|border patrol|nuclear|air traffic|aircraft carrier|substation|power plant)\b",
    re.I,
)
RE_CLINICAL = re.compile(
    r"\b(patient|diagnos|prescrib|surg(?:ery|ical)|anesthes|clinical|medical record|radiograph|x-ray|"
    r"phlebotom|intravenous|medication|hospital|nursing|ophthalmic|dental|orthodont|obstetric|patholog|autopsy|pharmacy|pharmacist)\b",
    re.I,
)
RE_FIN_REG = re.compile(
    r"\b(underwrit\w*|actuar\w*|securit(?:y|ies)|broker\w*|bond|equit(?:y|ies)|mutual fund|bank teller|loan officer|"
    r"mortgage|credit union|deposit account|gambling|casino|wager\w*|gaming booth|betting|slot machine)\b",
    re.I,
)

# 12 Concrete Real-World SMB Adoption Areas ("Business Archetypes" that buy KEYFLOW OS as a business owner)
ADOPTION_AREAS = [
    {
        "id": "AREA-01",
        "name": "Salons, Barbershops, Spas & Personal Wellness Studios",
        "ttDensity": "VERY_HIGH",
        "buyer": "Solo / Micro-SMB Owner (1–15 staff)",
        "replaces": "WhatsApp DMs + paper appointment book + cash notebook + Instagram links",
        "v1ReadyNow": "Storefront bookings, CRM client profiles, reminders, quick-sale invoices, expenses, basic P&L",
        "wave1Unlock": ["CAP-22 CounterCheckout", "CAP-24 RebookInterval", "CAP-36 ServiceRecord", "CAP-05 ServiceConsumption", "CAP-07 SlotCapacity"],
        "socPrefixes": ["39-501", "39-509", "39-903", "31-901", "11-9179.02"],
        "titleRegex": r"hairdress|barber|manicur|skincare|esthetic|massage|spa manager|makeup|shampoo|personal care",
    },
    {
        "id": "AREA-02",
        "name": "Consultants, Agencies, Freelancers & Creative Studios",
        "ttDensity": "VERY_HIGH",
        "buyer": "Founder / Principal (1–20 staff)",
        "replaces": "Google Docs proposals + Excel trackers + Wave/manual PDFs + Gmail + Calendly",
        "v1ReadyNow": "CRM pipeline, quotes -> invoices -> gateway payments, consultation bookings, expenses, documents, KEY chat",
        "wave1Unlock": ["CAP-23 SolutionQuote", "CAP-35 ProofApproval", "CAP-34 ESign", "CAP-02 RecordFiling", "CAP-11 WorkAssignment"],
        "socPrefixes": ["13-1111", "13-1161", "27-1024", "27-4021", "27-3031", "27-3043", "41-3011", "11-2011", "11-2021"],
        "titleRegex": r"management analyst|market research|graphic design|photographer|public relations|advertising|marketing manager|interior design|web and digital|copy|writer|film and video|disc jockey",
    },
    {
        "id": "AREA-03",
        "name": "Bookkeeping, Accounting, Tax & Business Admin Practices",
        "ttDensity": "HIGH",
        "buyer": "Practice Owner / Freelance Bookkeeper (1–15 staff)",
        "replaces": "Spreadsheets + desktop QuickBooks + WhatsApp receipt chasing + paper folders",
        "v1ReadyNow": "Double-entry ledger, chart of accounts, reconciliation, bills/expenses, invoices, trial balance, VAT/tax reports",
        "wave1Unlock": ["CAP-02 RecordFiling", "CAP-17 SupplierBillDetail", "CAP-28 CashUp", "CAP-37 BillPayApproval", "CAP-30 BusinessCorrespondence"],
        "socPrefixes": ["43-3031", "13-2011", "13-2082", "43-3021", "43-3051", "43-3011"],
        "titleRegex": r"bookkeep|accountant|tax preparer|billing and posting|payroll|bill and account collector",
    },
    {
        "id": "AREA-04",
        "name": "Fitness Studios, Personal Trainers, Coaches & Private Tutors",
        "ttDensity": "VERY_HIGH",
        "buyer": "Coach / Studio Owner (1–12 staff)",
        "replaces": "WhatsApp class sign-ups + bank transfer screenshots + Excel attendance sheets",
        "v1ReadyNow": "Public booking storefront, recurring billing/invoices, CRM contacts, attendance notes, reminders",
        "wave1Unlock": ["CAP-07 SlotCapacity", "CAP-21 RepeatBooking", "CAP-15 ProgrammeParticipation", "CAP-29 Questionnaire", "CAP-34 ESign"],
        "socPrefixes": ["39-9031", "25-3021", "25-3041", "27-2022"],
        "titleRegex": r"fitness|exercise trainer|tutor|self-enrichment|coach|recreation worker|athletic trainer",
    },
    {
        "id": "AREA-05",
        "name": "Field Trades, Auto Repair, HVAC, Electrical & Plumbing Shops",
        "ttDensity": "VERY_HIGH",
        "buyer": "Shop Owner / Master Tradesperson (1–30 techs)",
        "replaces": "Paper job cards + WhatsApp location pins + handwritten quotes + untracked van parts",
        "v1ReadyNow": "Customer CRM, quotes/estimates, invoices, payment collection, supplier bills, equipment expiry alerts",
        "wave1Unlock": ["CAP-01 WorkOrder", "CAP-05 ServiceConsumption", "CAP-26 PartsCatalog", "CAP-03 EquipmentRegister", "CAP-06 RoutineChecklist", "CAP-33 MaintenancePlan"],
        "socPrefixes": ["49-9021", "49-3023", "49-3021", "49-3022", "49-3031", "49-305", "49-2011", "49-9071", "49-9091", "47-2111", "47-2152", "47-2031", "47-2141", "47-1011"],
        "titleRegex": r"hvac|heating, air conditioning|automotive|mechanic|electrician|plumber|carpenter|painter|locksmith|appliance repair|general maintenance|computer.*repair|small engine|motorboat|tire repair",
    },
    {
        "id": "AREA-06",
        "name": "Online Merchants, Boutiques, Retail & Wholesale Distributors",
        "ttDensity": "VERY_HIGH",
        "buyer": "Store / Brand Owner (1–25 staff)",
        "replaces": "Instagram DMs + Excel inventory + manual delivery lists + cash box",
        "v1ReadyNow": "Storefront & orders, product catalog, inventory stock, quick-sale, quotes/invoices, payments, CRM",
        "wave1Unlock": ["CAP-10 InvoiceStock", "CAP-22 CounterCheckout", "CAP-25 OrderDelivery", "CAP-28 CashUp", "CAP-39 CustomerCreditTerms"],
        "socPrefixes": ["13-1199.06", "41-1011", "41-2031", "41-2011", "41-401", "41-2021", "43-5061", "43-5071"],
        "titleRegex": r"online merchant|retail|cashier|wholesale|counter and rental|parts salesperson|shipping, receiving|order clerk|demonstrator|florist|floral design",
    },
    {
        "id": "AREA-07",
        "name": "Events, Weddings, Catering, Bakeries & Small Food Businesses",
        "ttDensity": "VERY_HIGH",
        "buyer": "Event Planner / Caterer / Baker / Café Owner (1–25 staff)",
        "replaces": "WhatsApp orders + Excel guest/supplier sheets + handwritten deposit receipts",
        "v1ReadyNow": "Quotes/deposits/invoices, CRM clients & vendors, bookings calendar, expenses, storefront menu",
        "wave1Unlock": ["CAP-08 EngagementRecord", "CAP-20 RecipeStock", "CAP-27 ProductionOrder", "CAP-06 RoutineChecklist", "CAP-09 ShiftRota", "CAP-22 CounterCheckout"],
        "socPrefixes": ["13-1121", "35-1011", "35-1012", "35-2014", "51-3011", "11-9051", "35-3023", "35-3031"],
        "titleRegex": r"meeting, convention, and event|chef|cook|baker|food service manager|cater|barista|bartender|waiter|host",
    },
    {
        "id": "AREA-08",
        "name": "Cleaning, Pest Control, Landscaping & Property Maintenance",
        "ttDensity": "VERY_HIGH",
        "buyer": "Contractor / Crew Owner (1–30 staff)",
        "replaces": "WhatsApp crew scheduling + recurring Excel invoices + unverified job checklists",
        "v1ReadyNow": "Recurring invoices, client CRM, bookings calendar, quotes, expenses",
        "wave1Unlock": ["CAP-21 RepeatBooking", "CAP-01 WorkOrder", "CAP-06 RoutineChecklist", "CAP-09 ShiftRota", "CAP-05 ServiceConsumption"],
        "socPrefixes": ["37-101", "37-201", "37-2021", "37-3011", "11-9141", "41-902"],
        "titleRegex": r"janitor|maid|housekeeping|pest control|landscap|groundskeep|property, real estate|real estate|cleaning|pool|window clean",
    },
    {
        "id": "AREA-09",
        "name": "Tours, Charters, Travel, Hospitality & Concierge Services",
        "ttDensity": "HIGH",
        "buyer": "Tour / Charter / Guesthouse Owner (1–25 staff)",
        "replaces": "WhatsApp booking threads + manual manifests + cash/card reconciliation + Excel",
        "v1ReadyNow": "Public booking storefront, CRM travelers, quotes/invoices/payments, expenses",
        "wave1Unlock": ["CAP-07 SlotCapacity", "CAP-08 EngagementRecord", "CAP-16 ItemCustody", "CAP-31 RentalAgreement", "CAP-13 IncidentLog"],
        "socPrefixes": ["39-701", "41-3041", "43-4081", "11-9081", "39-601", "49-3011"],
        "titleRegex": r"tour guide|travel guide|travel agent|hotel|lodging|concierge|baggage|reservation|aircraft mechanic",
    },
    {
        "id": "AREA-10",
        "name": "Pet Grooming, Boarding, Training & Animal Care SMBs",
        "ttDensity": "MEDIUM_HIGH",
        "buyer": "Groomer / Kennel / Trainer Owner (1–12 staff)",
        "replaces": "Paper index cards + WhatsApp reminders + cash/Linx counter payments",
        "v1ReadyNow": "Bookings, CRM pet owners, storefront, invoices/payments, reminders",
        "wave1Unlock": ["CAP-24 RebookInterval", "CAP-36 ServiceRecord", "CAP-07 SlotCapacity", "CAP-22 CounterCheckout", "CAP-06 RoutineChecklist"],
        "socPrefixes": ["39-2011", "39-2021"],
        "titleRegex": r"animal trainer|animal caretaker|groomer|kennel",
    },
    {
        "id": "AREA-11",
        "name": "SMB Horizontal Back-Office (Inside Every SMB Vertical)",
        "ttDensity": "VERY_HIGH",
        "buyer": "Any SMB Owner / Operations Manager / Front Desk (universal)",
        "replaces": "Scattered spreadsheets, inbox tasks, paper approvals, manual staff follow-ups",
        "v1ReadyNow": "Command Center, CRM, Bookings, Invoices, Approvals (9 types), Team RBAC, KEY Chat",
        "wave1Unlock": ["CAP-11 WorkAssignment", "CAP-04 StaffFile", "CAP-14 InteractionLog", "CAP-12 MeetingSchedule", "CAP-18 ComplaintLog", "CAP-40 PhoneMessage"],
        "socPrefixes": ["11-1021", "11-3012", "43-1011", "43-4171", "43-4051", "43-6014", "43-9061", "41-3091", "11-3121", "11-3061"],
        "titleRegex": r"general and operations manager|administrative services manager|receptionist|customer service rep|office clerk|secretar|first-line supervisors of office|sales representatives of services|human resources manager|purchasing manager",
    },
    {
        "id": "AREA-12",
        "name": "Private Non-Clinical Therapy, Childcare, Community & Training",
        "ttDensity": "MEDIUM_HIGH",
        "buyer": "Daycare / Learning Center / NGO / Coaching Director (2–25 staff)",
        "replaces": "Paper sign-in sheets + WhatsApp parent broadcasts + manual fee tracking",
        "v1ReadyNow": "CRM contacts/families, recurring invoices, bookings, documents, approvals",
        "wave1Unlock": ["CAP-15 ProgrammeParticipation", "CAP-07 SlotCapacity", "CAP-02 RecordFiling", "CAP-04 StaffFile", "CAP-13 IncidentLog", "CAP-29 Questionnaire"],
        "socPrefixes": ["11-9031", "39-9011", "21-1012", "21-1094", "21-1015", "25-2011", "11-9151"],
        "titleRegex": r"childcare|preschool|daycare|social and community service|career counselor|community health|rehabilitation counselor",
    },
]

# SMB Buyer Density prior by SOC major group (empirical SMB prevalence vs Enterprise/Gov/Hospital)
SMB_PRIOR_BY_SOC = {
    "39": 19,  # Personal Care & Service (salons, barbers, fitness, pet care, tours, childcare)
    "35": 18,  # Food Prep & Serving (cafes, bakeries, caterers, restaurants)
    "37": 18,  # Cleaning, Pest, Landscaping
    "49": 17,  # Installation, Maintenance & Repair (auto, HVAC, appliance, IT repair)
    "47": 16,  # Construction trades (contractors, electricians, plumbers, painters)
    "41": 16,  # Sales, Retail, Real Estate, Agencies
    "43": 15,  # Office & Admin (horizontal SMB back-office)
    "27": 16,  # Arts, Design, Photo, Media, DJs, Creative Freelancers
    "13": 14,  # Business & Financial Ops (consultants, bookkeepers, event planners, online merchants)
    "11": 13,  # Management (SMB owners/GMs mixed with corporate execs)
    "21": 10,  # Community & Social (NGOs/counselors mixed with gov)
    "25": 9,   # Education (tutors/coaches high, public K-12/univ low)
    "53": 9,   # Transport/Delivery (couriers/movers SMB, airlines/rail enterprise)
    "23": 8,   # Legal (solo law practices vs courts/judges)
    "31": 7,   # Healthcare Support (massage/wellness SMB vs hospital clinical)
    "29": 6,   # Healthcare Practitioners (clinical EHR wall D-395/D-396)
    "15": 6,   # Tech/IT (dev IDEs & enterprise IT)
    "51": 6,   # Production (bakeries/print shops SMB, factories enterprise)
    "45": 8,   # Farming/Agri (small farms/growers SMB)
    "17": 5,   # Engineering/Architecture (CAD heavy)
    "33": 4,   # Protective Service (mostly public police/fire; private security small)
    "19": 3,   # Life/Physical/Social Science (academic/lab)
    "55": 0,   # Military
}


def load_onet(onet_dir):
    occs = {}
    with open(os.path.join(onet_dir, "occupation_data.csv"), newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            occs[r["O*NET-SOC Code"]] = {"title": r["Title"].strip(), "desc": r["Description"].strip()}

    tasks = defaultdict(list)
    with open(os.path.join(onet_dir, "task_statements.csv"), newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            tasks[r["O*NET-SOC Code"]].append(r["Task"].strip())

    wa = defaultdict(dict)
    with open(os.path.join(onet_dir, "work_activities.csv"), newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if r.get("Scale ID") == "IM":
                try:
                    wa[r["O*NET-SOC Code"]][r["Element ID"]] = float(r["Data Value"])
                except ValueError:
                    pass

    sw = defaultdict(set)
    with open(os.path.join(onet_dir, "software_skills.csv"), newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            sw[r["O*NET-SOC Code"]].add(r["Element Name"].strip())

    jz = {}
    with open(os.path.join(onet_dir, "job_zones.csv"), newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            try:
                jz[r["O*NET-SOC Code"]] = int(float(r["Job Zone"]))
            except ValueError:
                pass

    return occs, tasks, wa, sw, jz


def match_adoption_area(code, title):
    tl = title.lower()
    for area in ADOPTION_AREAS:
        if any(code.startswith(p) for p in area["socPrefixes"]):
            return area["id"]
        if re.search(area["titleRegex"], tl, re.I):
            return area["id"]
    return None


def build_counter_rd(onet_dir):
    occs, tasks_by_occ, wa_by_occ, sw_by_occ, jz_by_occ = load_onet(onet_dir)

    # Load forward relevance, certified state, backward-conversion scorecards, scope exclusions, globals
    rel_by_code = {}
    with open(os.path.join(ROOT, "research", "RP-DOSSIER-PURPOSE", "relevance.csv"), newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if r["universe"] == "ONET":
                rel_by_code[r["code"]] = {"tier": r["tier"], "score": float(r["score"]), "flags": r.get("flags", "")}

    state = json.load(open(os.path.join(ROOT, "state", "ATLAS-STATE.json"), encoding="utf-8"))
    lean_set = set(state.get("leanCertifiedIds") or [])
    depth_set = set(state.get("depthCertifiedIds") or [])

    conv_by_occ = {}
    conv_path = os.path.join(ROOT, "research", "RP-BACKWARD-CONVERSION", "CONVERTIBLE-COMPONENTS.json")
    if os.path.exists(conv_path):
        for sc in json.load(open(conv_path, encoding="utf-8")).get("occupationScorecards") or []:
            conv_by_occ[sc["occupationId"]] = sc

    scope_cfg = json.load(open(os.path.join(ROOT, "scope", "V1-SCOPE-EXCLUSIONS.json"), encoding="utf-8"))
    excluded_occs = set((scope_cfg.get("excludedOccupations") or {}).keys())

    globals_list = json.load(open(os.path.join(ROOT, "research", "RP-DOSSIER-PURPOSE", "globals.json"), encoding="utf-8"))
    global_count_by_onet = Counter(g["canonicalCandidate"] for g in globals_list if g.get("canonicalCandidate"))

    results = []
    area_buckets = defaultdict(list)

    for code, info in sorted(occs.items()):
        title = info["title"]
        desc = info["desc"]
        soc = code.split("-")[0]
        tlist = tasks_by_occ.get(code, [])
        n_tasks = len(tlist)
        wmap = wa_by_occ.get(code, {})
        swset = sw_by_occ.get(code, set())
        rel = rel_by_code.get(code, {"tier": "C", "score": 0.0, "flags": ""})
        conv = conv_by_occ.get(code)

        # Text blob for empirical blocker & task matching
        text_all = title + " " + desc + " " + " ".join(tlist)
        v1_task_hits = sum(1 for t in tlist if RE_V1_LIVE.search(t))
        w1_task_hits = sum(1 for t in tlist if RE_WAVE1.search(t))
        v1_task_ratio = (v1_task_hits / n_tasks) if n_tasks else 0.0
        w1_task_ratio = (w1_task_hits / n_tasks) if n_tasks else 0.0

        # Strip O*NET "Except ..." exclusion clauses from title before wall detection
        # (e.g., "Dispatchers, Except Police, Fire, and Ambulance" or "Entertainment Managers, Except Gambling")
        title_pos = re.sub(r",?\s*except\b.*$", "", title, flags=re.I)
        desc_clean = re.sub(r"\bexclude[sd]?\b[^.]*\.", "", desc, flags=re.I)

        # Detect adoption walls (hard friction / non-SMB / regulatory / software lock-in)
        walls = []
        if code in excluded_occs:
            walls.append("EXCLUDED_V1_LC_D55B")
        if RE_REGULATED_PUBLIC.search(title_pos) or (RE_REGULATED_PUBLIC.search(desc_clean) and soc in ("11", "13", "23", "33", "43", "53", "55")) or soc in ("33", "55") or (soc == "23" and re.search(r"judge|magistrate|court|judicial", title_pos, re.I)):
            walls.append("PUBLIC_BODY_OR_MILITARY")
        if (soc in ("29", "31") and not re.search(r"massage|dietitian|nutrition|athletic|recreation|fitness|veterin", title_pos, re.I)) or (
            "Medical software" in swset and len(RE_CLINICAL.findall(text_all)) >= 4
        ):
            walls.append("CLINICAL_EHR_D395_WALL")
        if RE_FIN_REG.search(title_pos) or (RE_FIN_REG.search(desc_clean) and soc in ("11", "13", "39", "41", "43") and not re.search(r"except gambling", title, re.I)):
            walls.append("REGULATED_FINANCE_OR_GAMING")
        if re.search(r"airline|commercial pilot|air traffic|locomotive|railroad|ship captain|marine engineer|petroleum|nuclear|mining|refinery", title_pos, re.I):
            walls.append("HEAVY_INDUSTRIAL_OR_CARRIER")

        sw_walls = sorted({HARD_WALL_SW[s] for s in swset if s in HARD_WALL_SW})
        for sw_w in sw_walls:
            if sw_w == "CLINICAL_EHR_WALL" and "CLINICAL_EHR_D395_WALL" not in walls and soc in ("29", "31"):
                walls.append("CLINICAL_EHR_D395_WALL")
            elif sw_w == "DEV_IDE_WALL" and soc != "15":
                continue  # Non-IT SMB roles (e.g. Online Merchants, Marketers) shouldn't be walled for web snippets
            elif sw_w in ("ENTERPRISE_ERP_WALL", "INDUSTRIAL_SCADA_WALL", "CAD_ENGINEERING_WALL", "SCIENTIFIC_LAB_WALL", "DEV_IDE_WALL"):
                if sw_w not in walls:
                    walls.append(sw_w)

        # ---- 6 ORTHOGONAL COUNTER-R&D SCORES (Total 0 - 100) ----
        # S1: Live V1 Product Fit (0-25)
        pull_vals = [wmap[k] for k in WA_KEYFLOW_PULL if k in wmap]
        wa_pull_norm = ((sum(pull_vals) / len(pull_vals)) - 1.0) / 4.0 if pull_vals else 0.35
        core_sw_hits = len(swset & KEYFLOW_CORE_SW)
        s1_raw = 11.0 * wa_pull_norm + 9.0 * min(1.0, v1_task_ratio * 1.45) + min(5.0, core_sw_hits * 1.25)
        if conv:
            # Blend empirical dossier live (covered+partial) rate
            emp_live = (conv["liveCovered"] + 0.65 * conv["livePartial"]) / max(conv["totalDuties"], 1)
            s1_raw = 0.65 * s1_raw + 0.35 * (25.0 * min(1.0, emp_live * 1.35))
        s1 = round(max(0.0, min(25.0, s1_raw)), 1)

        # S2: SMB Buyer Density & Owner-Decision Velocity (0-20)
        s2_base = float(SMB_PRIOR_BY_SOC.get(soc, 6))
        if "PUBLIC_BODY_OR_MILITARY" in walls or "HEAVY_INDUSTRIAL_OR_CARRIER" in walls:
            s2_base = min(s2_base, 3.0)
        if "REGULATED_FINANCE_OR_GAMING" in walls:
            s2_base = min(s2_base, 5.0)
        if "CLINICAL_EHR_D395_WALL" in walls:
            s2_base = min(s2_base, 6.0)
        if "ENTERPRISE_ERP_WALL" in walls and core_sw_hits <= 2 and soc in ("15", "17", "19", "51"):
            s2_base = max(2.0, s2_base - 4.0)
        area_id = match_adoption_area(code, title)
        if area_id and "PUBLIC_BODY_OR_MILITARY" not in walls and "CLINICAL_EHR_D395_WALL" not in walls:
            s2_base = min(20.0, s2_base + 2.5)
        s2 = round(max(0.0, min(20.0, s2_base)), 1)

        # S3: Fragmented-Tool Replacement Pull / Pain (0-15)
        patchwork_hits = len(swset & SMB_PATCHWORK_SW)
        s3_raw = min(7.0, patchwork_hits * 1.6) + min(5.0, core_sw_hits * 1.1) + 3.0 * min(1.0, (v1_task_ratio + w1_task_ratio))
        s3 = round(max(0.0, min(15.0, s3_raw)), 1)

        # S4: Low Switching / Low Regulatory Lock-In (0-15)
        drag_vals = [wmap[k] for k in WA_PHYSICAL_DRAG if k in wmap]
        phys_norm = ((sum(drag_vals) / len(drag_vals)) - 1.0) / 4.0 if drag_vals else 0.35
        s4_raw = 15.0
        if "EXCLUDED_V1_LC_D55B" in walls:
            s4_raw -= 15.0
        if "CLINICAL_EHR_D395_WALL" in walls:
            s4_raw -= 10.5
        if "PUBLIC_BODY_OR_MILITARY" in walls:
            s4_raw -= 10.0
        if "REGULATED_FINANCE_OR_GAMING" in walls:
            s4_raw -= 9.5
        if "HEAVY_INDUSTRIAL_OR_CARRIER" in walls:
            s4_raw -= 9.0
        if "CAD_ENGINEERING_WALL" in walls or "INDUSTRIAL_SCADA_WALL" in walls:
            s4_raw -= 5.0
        if "SCIENTIFIC_LAB_WALL" in walls or "DEV_IDE_WALL" in walls:
            s4_raw -= 4.5
        if "ENTERPRISE_ERP_WALL" in walls and not area_id:
            s4_raw -= 3.5
        s4_raw -= 3.0 * max(0.0, phys_norm - 0.55)
        s4 = round(max(0.0, min(15.0, s4_raw)), 1)

        # S5: Wave-1 Deterministic Primitive Boost (Top 10 primitives, 0-15)
        if conv:
            w1_lift = conv["convertibleAfterTop10"] / max(conv["totalDuties"], 1)
            s5_raw = 15.0 * min(1.0, w1_lift * 1.15)
        else:
            s5_raw = 15.0 * min(1.0, (0.55 * w1_task_ratio + 0.45 * v1_task_ratio) * 1.45)
        if any(w in walls for w in ("EXCLUDED_V1_LC_D55B", "PUBLIC_BODY_OR_MILITARY", "REGULATED_FINANCE_OR_GAMING")):
            s5_raw *= 0.35
        s5 = round(max(0.0, min(15.0, s5_raw)), 1)

        # S6: Trinidad & Tobago / Caribbean SMB Market Density (0-10)
        if area_id and not any(w in walls for w in ("EXCLUDED_V1_LC_D55B", "PUBLIC_BODY_OR_MILITARY", "CLINICAL_EHR_D395_WALL", "REGULATED_FINANCE_OR_GAMING")):
            area_obj = next(a for a in ADOPTION_AREAS if a["id"] == area_id)
            s6 = 10.0 if area_obj["ttDensity"] == "VERY_HIGH" else (8.0 if area_obj["ttDensity"] == "HIGH" else 6.5)
        elif any(w in walls for w in ("EXCLUDED_V1_LC_D55B", "PUBLIC_BODY_OR_MILITARY", "HEAVY_INDUSTRIAL_OR_CARRIER")):
            s6 = 1.0
        elif "CLINICAL_EHR_D395_WALL" in walls:
            s6 = 3.0
        else:
            s6 = round(min(7.0, s2 * 0.35), 1)

        adoption_score = round(s1 + s2 + s3 + s4 + s5 + s6, 1)
        # V1 Day-1 Readiness Score (weights S1 Live Fit + S2 SMB Buyer + S4 Low Wall + S6 T&T Density)
        v1_day1_score = round((s1 / 25.0) * 35.0 + (s2 / 20.0) * 25.0 + (s4 / 15.0) * 25.0 + (s6 / 10.0) * 15.0, 1)

        # Classify into the 5 Counter-R&D Adoption Quadrants
        has_hard_wall = any(
            w in walls
            for w in ("EXCLUDED_V1_LC_D55B", "CLINICAL_EHR_D395_WALL", "PUBLIC_BODY_OR_MILITARY", "REGULATED_FINANCE_OR_GAMING", "HEAVY_INDUSTRIAL_OR_CARRIER")
        )
        if has_hard_wall and rel["tier"] in ("A", "B"):
            quadrant = "Q4_ADOPTION_TRAP"
        elif has_hard_wall:
            quadrant = "Q5_DO_NOT_CHASE"
        elif area_id == "AREA-11" and adoption_score >= 62.0:
            quadrant = "Q3_HORIZONTAL_BACKOFFICE"
        elif v1_day1_score >= 68.0 and s1 >= 14.5 and s4 >= 10.0 and adoption_score >= 68.0:
            quadrant = "Q1_BEACHHEAD_NOW"
        elif adoption_score >= 60.0 and s2 >= 12.0 and s4 >= 8.5:
            quadrant = "Q2_WAVE1_UNLOCK"
        elif adoption_score >= 52.0 and s1 >= 13.0 and s4 >= 9.0:
            quadrant = "Q3_HORIZONTAL_BACKOFFICE"
        elif rel["tier"] == "A" and adoption_score < 55.0:
            quadrant = "Q4_ADOPTION_TRAP"
        else:
            quadrant = "Q5_DO_NOT_CHASE"

        cert_status = "LEAN" if code in lean_set else ("DEPTH" if code in depth_set else "UNCERTIFIED")
        rec = {
            "code": code,
            "title": title,
            "socMajor": soc,
            "forwardTier": rel["tier"],
            "forwardScore": rel["score"],
            "certStatus": cert_status,
            "adoptionScore": adoption_score,
            "v1Day1Score": v1_day1_score,
            "quadrant": quadrant,
            "areaId": area_id,
            "scores": {"S1_liveV1Fit": s1, "S2_smbBuyer": s2, "S3_toolPain": s3, "S4_lowWall": s4, "S5_wave1Boost": s5, "S6_ttMarket": s6},
            "walls": walls,
            "keyflowSwHits": core_sw_hits,
            "taskCount": n_tasks,
            "v1TaskRatio": round(v1_task_ratio, 3),
            "wave1TaskRatio": round(w1_task_ratio, 3),
            "globalAliases": global_count_by_onet.get(code, 0),
            "jobZone": jz_by_occ.get(code),
            "empiricalTop30Pct": conv["convertiblePctAfterTop30"] if conv else None,
            "topComponents": conv["topComponents"][:5] if conv else [],
        }
        results.append(rec)
        if area_id and not has_hard_wall:
            area_buckets[area_id].append(rec)

    # Aggregate 12 SMB Adoption Areas ranked by composite Adoption + Day-1 Readiness
    area_rollups = []
    for area in ADOPTION_AREAS:
        members = sorted(area_buckets.get(area["id"], []), key=lambda x: (-x["adoptionScore"], -x["v1Day1Score"]))
        n = len(members)
        avg_adopt = round(sum(m["adoptionScore"] for m in members) / max(n, 1), 1)
        avg_v1 = round(sum(m["v1Day1Score"] for m in members) / max(n, 1), 1)
        q1_cnt = sum(1 for m in members if m["quadrant"] == "Q1_BEACHHEAD_NOW")
        q2_cnt = sum(1 for m in members if m["quadrant"] == "Q2_WAVE1_UNLOCK")
        q3_cnt = sum(1 for m in members if m["quadrant"] == "Q3_HORIZONTAL_BACKOFFICE")
        uncert_gems = [m for m in members if m["certStatus"] == "UNCERTIFIED"]
        area_rollups.append({
            **area,
            "matchedOccupations": n,
            "globalAliasesInherited": sum(m["globalAliases"] for m in members),
            "avgAdoptionScore": avg_adopt,
            "avgV1Day1Score": avg_v1,
            "q1Count": q1_cnt,
            "q2Count": q2_cnt,
            "q3Count": q3_cnt,
            "uncertifiedCount": len(uncert_gems),
            "topJobs": [{"code": m["code"], "title": m["title"], "adoptionScore": m["adoptionScore"], "v1Day1Score": m["v1Day1Score"], "quadrant": m["quadrant"], "forwardTier": m["forwardTier"], "certStatus": m["certStatus"]} for m in members[:8]],
        })
    area_rollups.sort(key=lambda a: (-(0.55 * a["avgV1Day1Score"] + 0.45 * a["avgAdoptionScore"]), -a["q1Count"]))

    quad_counts = Counter(r["quadrant"] for r in results)

    # Hidden Adoption Gems: Uncertified Tier B & Tier C occupations scoring >= 65 in Counter-R&D!
    hidden_gems = sorted(
        [r for r in results if r["certStatus"] == "UNCERTIFIED" and r["quadrant"] in ("Q1_BEACHHEAD_NOW", "Q2_WAVE1_UNLOCK", "Q3_HORIZONTAL_BACKOFFICE")],
        key=lambda x: (-x["adoptionScore"], -x["v1Day1Score"]),
    )
    hidden_gems_tier_c = [r for r in hidden_gems if r["forwardTier"] == "C"]
    hidden_gems_tier_b = [r for r in hidden_gems if r["forwardTier"] == "B"]

    # Adoption Traps: Highest forward-relevance Tier A/B jobs that FAIL Counter-R&D V1 adoption
    adoption_traps = sorted(
        [r for r in results if r["quadrant"] == "Q4_ADOPTION_TRAP"],
        key=lambda x: (-x["forwardScore"], x["adoptionScore"]),
    )

    # Top Beachhead Now (Q1) jobs across ALL 1,016
    top_beachhead = sorted(
        [r for r in results if r["quadrant"] == "Q1_BEACHHEAD_NOW"],
        key=lambda x: (-x["v1Day1Score"], -x["adoptionScore"]),
    )

    out = {
        "schema": SCHEMA,
        "generatedFrom": {
            "totalOnetOccupations": len(results),
            "totalGlobalScored": len(globals_list),
            "certifiedLeanDossiers": len(lean_set),
            "certifiedDepthDossiers": len(depth_set),
        },
        "quadrantCounts": dict(quad_counts),
        "adoptionAreasRanked": area_rollups,
        "topBeachheadNow": top_beachhead[:40],
        "topAdoptionTraps": adoption_traps[:35],
        "hiddenGemsSummary": {
            "totalUncertifiedHighAdoption": len(hidden_gems),
            "tierBSkippedGems": len(hidden_gems_tier_b),
            "tierCGems": len(hidden_gems_tier_c),
            "topTierBGems": hidden_gems_tier_b[:25],
            "topTierCGems": hidden_gems_tier_c[:25],
        },
        "allOccupations": results,
    }

    os.makedirs(OUT_DIR, exist_ok=True)
    with open(OUT_JSON, "w", encoding="utf-8") as f:
        json.dump(out, f, indent=1)
        f.write("\n")

    write_report(out)
    print(
        f"COUNTER_RD_BUILT occs={len(results)} Q1={quad_counts['Q1_BEACHHEAD_NOW']} "
        f"Q2={quad_counts['Q2_WAVE1_UNLOCK']} Q3={quad_counts['Q3_HORIZONTAL_BACKOFFICE']} "
        f"Q4_TRAPS={quad_counts['Q4_ADOPTION_TRAP']} Q5={quad_counts['Q5_DO_NOT_CHASE']} "
        f"hiddenGemsB={len(hidden_gems_tier_b)} hiddenGemsC={len(hidden_gems_tier_c)}"
    )


def write_report(out):
    qc = out["quadrantCounts"]
    hg = out["hiddenGemsSummary"]
    lines = [
        "# RP-COUNTER-RD-ADOPTION: Full-Universe Counter-R&D Adoption Map (All 1,016 O\\*NET Jobs)",
        "",
        "**Method:** Counter-R&D flips forward Atlas R&D around. Instead of asking what every job lacks, it scores **all 1,016 O\\*NET 31.0 occupations** (18,838 tasks, 74,702 work activities, 31,821 software records, 343 lean dossiers, `LC-D55b` exclusions, and Trinidad & Tobago SMB density) on **6 adoption signals**: Live V1 Fit (`S1`), SMB Owner-Buyer Velocity (`S2`), Fragmented-Tool Pain (`S3`), Low Regulatory/Software Lock-In (`S4`), Wave-1 Primitive Lift (`S5`), and T&T/Caribbean Market Density (`S6`).",
        "",
        "## 1. Full 1,016-Occupation Counter-R&D Quadrant Split",
        "",
        "| Quadrant | O\\*NET Jobs | % of All 1,016 | Strategic GTM & Product Action |",
        "|---|---:|---:|---|",
        f"| **Q1 — Beachhead Now (Adopt V1 Today)** | **{qc.get('Q1_BEACHHEAD_NOW', 0)}** | {100*qc.get('Q1_BEACHHEAD_NOW',0)/1016:.1f}% | **Sell & pilot immediately on live V1** (highest fit, owner buyer, zero EHR/gov wall) |",
        f"| **Q2 — Wave-1 Unlock (Top 5–10 Primitives)** | **{qc.get('Q2_WAVE1_UNLOCK', 0)}** | {100*qc.get('Q2_WAVE1_UNLOCK',0)/1016:.1f}% | **Massive SMB expansion** the moment `WorkOrder`, `SlotCapacity`, `CounterCheckout`, `ServiceConsumption` ship |",
        f"| **Q3 — Horizontal SMB Back-Office** | **{qc.get('Q3_HORIZONTAL_BACKOFFICE', 0)}** | {100*qc.get('Q3_HORIZONTAL_BACKOFFICE',0)/1016:.1f}% | **Universal buyer roles inside every SMB** (Bookkeepers, GMs, Receptionists, Sales, Admins) |",
        f"| **Q4 — Adoption Traps (False Positives)** | **{qc.get('Q4_ADOPTION_TRAP', 0)}** | {100*qc.get('Q4_ADOPTION_TRAP',0)/1016:.1f}% | **DO NOT CHASE IN V1** — scored Tier A/B in forward R&D but hit EHR/Gov/Banking/Gaming walls |",
        f"| **Q5 — Do Not Chase (Enterprise / Lab / Military)** | **{qc.get('Q5_DO_NOT_CHASE', 0)}** | {100*qc.get('Q5_DO_NOT_CHASE',0)/1016:.1f}% | Out-of-market heavy industrial, scientific, military, mainframe/CAD/SCADA roles |",
        "",
        "## 2. The 12 Real-World SMB Adoption Areas (Ranked by Best Adoption Velocity)",
        "",
        "| Rank | SMB Adoption Area | Jobs | V1 Day-1 | Total Score | Q1 Now | Q2 Wave-1 | T&T Density | What KEYFLOW Replaces Today | Key Wave-1 Unlock |",
        "|---:|---|---:|---:|---:|---:|---:|---|---|---|",
    ]
    for i, a in enumerate(out["adoptionAreasRanked"], 1):
        lines.append(
            f"| {i} | **{a['name']}** | {a['matchedOccupations']} | **{a['avgV1Day1Score']}** | {a['avgAdoptionScore']} | {a['q1Count']} | {a['q2Count']} | `{a['ttDensity']}` | {a['replaces']} | {', '.join(a['wave1Unlock'][:3])} |"
        )

    lines += [
        "",
        "## 3. Top 25 Beachhead-Now Jobs (`Q1_BEACHHEAD_NOW` — Adopt V1 Today)",
        "",
        "| O\\*NET Code | Occupation | Area | V1 Day-1 | Total | Live Fit (`S1`) | SMB (`S2`) | Low Wall (`S4`) | Atlas Status |",
        "|---|---|---|---:|---:|---:|---:|---:|---|",
    ]
    for r in out["topBeachheadNow"][:25]:
        s = r["scores"]
        lines.append(
            f"| `{r['code']}` | {r['title']} | `{r['areaId'] or '-'}` | **{r['v1Day1Score']}** | {r['adoptionScore']} | {s['S1_liveV1Fit']}/25 | {s['S2_smbBuyer']}/20 | {s['S4_lowWall']}/15 | {r['certStatus']} ({r['forwardTier']}) |"
        )

    lines += [
        "",
        "## 4. Top 20 Adoption Traps (`Q4_ADOPTION_TRAP` — High Forward Score, Fails V1 Adoption)",
        "",
        "These roles ranked **Tier A/B** in forward relevance because they interact with the public, but Counter-R&D flags them as **high-friction V1 traps**:",
        "",
        "| O\\*NET Code | Occupation | Forward Score | Adoption Score | Hard Adoption Walls |",
        "|---|---|---:|---:|---|",
    ]
    for r in out["topAdoptionTraps"][:20]:
        lines.append(
            f"| `{r['code']}` | {r['title']} | {r['forwardScore']} ({r['forwardTier']}) | **{r['adoptionScore']}** | `{', '.join(r['walls'])}` |"
        )

    lines += [
        "",
        f"## 5. Hidden Adoption Gems Buried in Uncertified Tier B ({hg['tierBSkippedGems']}) & Tier C ({hg['tierCGems']})",
        "",
        "### Top Hidden Gems in Skipped Tier B (High-Adoption SMB Roles Not Yet Lean-Certified)",
        "",
        "| O\\*NET Code | Occupation | Area | Quadrant | V1 Day-1 | Total |",
        "|---|---|---|---|---:|---:|",
    ]
    for r in hg["topTierBGems"][:15]:
        lines.append(
            f"| `{r['code']}` | {r['title']} | `{r['areaId'] or '-'}` | `{r['quadrant']}` | {r['v1Day1Score']} | **{r['adoptionScore']}** |"
        )

    lines += [
        "",
        "### Top Hidden Gems in Tier C (SMB Roles Forward Relevance Put in Tier C!)",
        "",
        "| O\\*NET Code | Occupation | Area | Quadrant | V1 Day-1 | Total |",
        "|---|---|---|---|---:|---:|",
    ]
    for r in hg["topTierCGems"][:15]:
        lines.append(
            f"| `{r['code']}` | {r['title']} | `{r['areaId'] or '-'}` | `{r['quadrant']}` | {r['v1Day1Score']} | **{r['adoptionScore']}** |"
        )

    with open(OUT_MD, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")


def check_artifact(root=ROOT):
    errs = []
    jp = os.path.join(root, "research", "RP-COUNTER-RD-ADOPTION", "ADOPTION-SCORECARD.json")
    mp = os.path.join(root, "research", "RP-COUNTER-RD-ADOPTION", "REPORT.md")
    if not os.path.exists(jp):
        return [f"COUNTER_RD_MISSING: {jp}"]
    if not os.path.exists(mp):
        errs.append(f"COUNTER_RD_REPORT_MISSING: {mp}")
    doc = json.load(open(jp, encoding="utf-8"))
    if doc.get("schema") != SCHEMA:
        errs.append(f"COUNTER_RD_BAD_SCHEMA: {doc.get('schema')!r}")
    all_occs = doc.get("allOccupations") or []
    if len(all_occs) != 1016:
        errs.append(f"COUNTER_RD_INCOMPLETE_UNIVERSE: {len(all_occs)} != 1016")
    qsum = sum((doc.get("quadrantCounts") or {}).values())
    if qsum != len(all_occs):
        errs.append(f"COUNTER_RD_QUADRANT_SUM_MISMATCH: {qsum} != {len(all_occs)}")
    # Ensure LC-D55b excluded gaming occupation 41-2012.00 is NEVER in Q1/Q2/Q3
    for r in all_occs:
        if r["code"] == "41-2012.00" and r["quadrant"] not in ("Q4_ADOPTION_TRAP", "Q5_DO_NOT_CHASE"):
            errs.append(f"COUNTER_RD_EXCLUDED_GAMING_NOT_TRAPPED: {r['quadrant']}")
    return errs


def main(argv):
    p = argparse.ArgumentParser(description="Full-universe Counter-R&D Adoption Discovery Engine")
    p.add_argument("cmd", nargs="?", choices=["build"])
    p.add_argument("--onet-dir", default="/home/antigravity/work/onet31/db_31_0_csv")
    p.add_argument("--check", action="store_true")
    args = p.parse_args(argv)
    if args.cmd == "build":
        build_counter_rd(args.onet_dir)
    if args.check or args.cmd != "build":
        errs = check_artifact()
        if errs:
            print("COUNTER_RD_FAIL")
            for e in errs:
                print("  " + e)
            return 1
        doc = json.load(open(OUT_JSON, encoding="utf-8"))
        qc = doc["quadrantCounts"]
        print(
            f"COUNTER_RD_OK occs={len(doc['allOccupations'])} Q1={qc.get('Q1_BEACHHEAD_NOW')} "
            f"Q2={qc.get('Q2_WAVE1_UNLOCK')} Q3={qc.get('Q3_HORIZONTAL_BACKOFFICE')} "
            f"Q4_TRAPS={qc.get('Q4_ADOPTION_TRAP')} Q5={qc.get('Q5_DO_NOT_CHASE')}"
        )
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
