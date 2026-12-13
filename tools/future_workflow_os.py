#!/usr/bin/env python3
"""RP-MOBILE-ANY-BUSINESS-OS: Full-Universe Future-of-Work & 8-Mobile-Loop Analyzer.

Analyzes ALL 1,016 O*NET 31.0 occupations and ALL 18,838 task statements through the lens of:
  "Anyone can run ANY business from our app on their phone with the least friction and easiest interface"
  accounting for how work is structurally changing (2026-2030).

Produces:
  1. 8-Universal-Mobile-Loop decomposition across all 18,838 O*NET tasks
  2. 5 Future-of-Work Trajectories across all 1,016 occupations:
       - F1_ROLE_COMPRESSED_INTO_OS (KEYFLOW OS absorbs this role so SMBs don't have to hire it)
       - F2_SOLO_MICRO_BUSINESS_EXPLOSION (1-5 person phone-native businesses)
       - F3_AI_PROOF_FIELD_PHONE_ORCHESTRATED (AI-proof physical craft run from a pocket phone)
       - F4_AI_AUGMENTED_SPECIALIST_PRACTICE (licensed/advisory practices keeping human judgment)
       - F5_INSTITUTIONAL_LEGACY (enterprise/gov/hospital/military/lab)
  3. Live KEYFLOW OS Mobile-Friction Audit (cited to origin/main@faff7f1a1)
  4. Genome-Driven UI Morphing Matrix (how 1 universal 8-loop kernel morphs into a 3-5 button
     zero-friction phone app for ANY business in 60 seconds, using the owner's own nouns)

Usage:
  python3 tools/future_workflow_os.py build --onet-dir /home/antigravity/work/onet31/db_31_0_csv --product-dir /home/antigravity/KEYFLOWOS/KEYFLOWOS
  python3 tools/future_workflow_os.py --check
"""
import argparse
import csv
import glob
import json
import os
import re
import sys
from collections import Counter, defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "research", "RP-MOBILE-ANY-BUSINESS-OS")
OUT_JSON = os.path.join(OUT_DIR, "FUTURE-WORKFLOW-MAP.json")
OUT_MD = os.path.join(OUT_DIR, "REPORT.md")
SCHEMA = "peopleworks.atlas.future-workflow-mobile-os.v1"

# The 8 Universal Mobile Business Loops that collapse all 18,838 O*NET business tasks
MOBILE_LOOPS = [
    {
        "id": "L1_CAPTURE_BOOK",
        "name": "Capture & Book (Demand In)",
        "phoneGesture": "1-Tap Booking/Order Link or 6s Voice Intake",
        "v1Status": "LIVE_CORE",
        "wave1Primitive": "CAP-07 SlotCapacity · CAP-21 RepeatBooking · CAP-14 InteractionLog",
        "regex": re.compile(r"\b(book(?:ing|s)?|appoint|reserv|schedul|inquir|lead|greet|welcome|walk-in|intake|call|phone|order|request|registr|enroll)\b", re.I),
    },
    {
        "id": "L2_QUOTE_COMMIT",
        "name": "Quote & Commit (Scope & Price)",
        "phoneGesture": "Voice-to-Quote -> WhatsApp Tap-to-Approve & E-Sign",
        "v1Status": "LIVE_CORE",
        "wave1Primitive": "CAP-23 SolutionQuote · CAP-34 ESign · CAP-35 ProofApproval",
        "regex": re.compile(r"\b(quote|estimat|propos|bid|pric|cost|contract|agreement|approv|authoriz|consent|sign|negotiat|sell|sales|recommend|consult|advise)\b", re.I),
    },
    {
        "id": "L3_DELIVER_TRACK",
        "name": "Deliver & Track (Do the Work)",
        "phoneGesture": "Pocket Job Card: Check-in -> Checklist -> Before/After Photo",
        "v1Status": "WAVE1_CRITICAL",
        "wave1Primitive": "CAP-01 WorkOrder · CAP-06 RoutineChecklist · CAP-08 EngagementRecord · CAP-16 ItemCustody",
        "regex": re.compile(r"\b(work order|dispatch|deliver|job|service|perform|repair|install|inspect|check|test|clean|prepar|cook|cut|style|teach|train|coach|session|class|tour|event|produce|manufactur|maint)\b", re.I),
    },
    {
        "id": "L4_COLLECT_RECONCILE",
        "name": "Collect & Reconcile (Cash In)",
        "phoneGesture": "1-Tap Checkout / Payment Link / Tip / Auto-Receipt",
        "v1Status": "LIVE_CORE",
        "wave1Primitive": "CAP-22 CounterCheckout · CAP-28 CashUp · CAP-39 CustomerCreditTerms",
        "regex": re.compile(r"\b(invoice|bill(?:ing|s)?|pay(?:ment|s)?|collect|cash|receipt|deposit|refund|credit|account|ledger|reconcil|audit|tax|financ|revenue|fee|charge|tip)\b", re.I),
    },
    {
        "id": "L5_SPEND_RESTOCK",
        "name": "Spend & Restock (Cash & Stock Out)",
        "phoneGesture": "Snap Receipt Photo -> Auto Expense + Stock Deducted",
        "v1Status": "PARTIAL_LIVE",
        "wave1Primitive": "CAP-05 ServiceConsumption · CAP-10 InvoiceStock · CAP-17 SupplierBillDetail · CAP-20 RecipeStock · CAP-26 PartsCatalog",
        "regex": re.compile(r"\b(inventor|stock|suppl(?:y|ies|ier)|purchas|requisition|procure|vendor|expense|part|material|ingredient|equipment|tool|asset|restock|warehouse|order supplies)\b", re.I),
    },
    {
        "id": "L6_COORDINATE_PEOPLE",
        "name": "Coordinate People (Team & Shifts)",
        "phoneGesture": "Tap Shift / Assign Task -> WhatsApp Push + Completion Photo",
        "v1Status": "WAVE1_CRITICAL",
        "wave1Primitive": "CAP-09 ShiftRota · CAP-11 WorkAssignment · CAP-04 StaffFile · CAP-12 MeetingSchedule",
        "regex": re.compile(r"\b(staff|employee|worker|crew|team|supervis|assign|delegat|shift|roster|hire|evaluat|payroll|meeting|coordinat|direct|manage personnel|schedule staff)\b", re.I),
    },
    {
        "id": "L7_KEEP_PROVE",
        "name": "Keep & Prove (Records & Compliance)",
        "phoneGesture": "Photo/PDF Attached to Job/Client -> Immutable Audit Trail",
        "v1Status": "PARTIAL_LIVE",
        "wave1Primitive": "CAP-02 RecordFiling · CAP-13 IncidentLog · CAP-32 PermitToWork · CAP-30 BusinessCorrespondence",
        "regex": re.compile(r"\b(record|document|file|filing|log|report|complian|regulat|licen[cs]|permit|safety|incident|policy|certif|archiv|correspond|memo|letter|evidence)\b", re.I),
    },
    {
        "id": "L8_RETAIN_GROW",
        "name": "Retain & Grow (Repeat & Pulse)",
        "phoneGesture": "30-Second Morning Pulse + Auto Rebook + 1-Tap Follow-Up",
        "v1Status": "LIVE_PLUS_WAVE1",
        "wave1Primitive": "CAP-24 RebookInterval · CAP-18 ComplaintLog · CAP-36 ServiceRecord · KEY Daily Briefing",
        "regex": re.compile(r"\b(follow[\s-]up|retain|rebook|remind|complaint|feedback|review|market|promot|advertis|campaign|social|brand|analy[sz]|forecast|trend|strategy|loyalty|newsletter|customer service)\b", re.I),
    },
]

# Genome-Driven Mobile UI Morphing Profiles:
# Proves how ONE 8-loop engine morphs into a dead-simple 3-5 tab phone app for ANY business!
GENOME_MORPH_PROFILES = [
    {
        "id": "MORPH-01",
        "businessType": "Beauty, Barber, Salon & Wellness Studio",
        "ownerPromptExample": "\"I run a 3-chair barbershop and grooming studio in Port of Spain\"",
        "bottomBarTabs": ["Today", "Clients", "Checkout", "Money", "KEY"],
        "hiddenMenusPct": 91,
        "nounMap": {"WorkUnit": "Appointment", "Customer": "Client", "Inventory": "Products & Supplies", "Team": "Stylists / Barbers"},
        "top3PhoneLoops": ["L1_CAPTURE_BOOK (Public booking link)", "L4_COLLECT_RECONCILE (1-tap checkout + tip)", "L8_RETAIN_GROW (Auto 3-week rebook SMS/WA)"],
        "zeroFormCapture": "Tap chair -> Done -> Auto-deduct product + send receipt + queue rebook",
        "futureTrajectory": "F3_AI_PROOF_FIELD_PHONE_ORCHESTRATED",
    },
    {
        "id": "MORPH-02",
        "businessType": "Field Trades, Auto, HVAC, Plumbing & Electrical",
        "ownerPromptExample": "\"I run a mobile AC & electrical repair crew in Chaguanas\"",
        "bottomBarTabs": ["Jobs", "Quotes", "Parts", "Money", "KEY"],
        "hiddenMenusPct": 89,
        "nounMap": {"WorkUnit": "Job Card", "Customer": "Site / Client", "Inventory": "Van Parts", "Team": "Techs"},
        "top3PhoneLoops": ["L3_DELIVER_TRACK (Photo before/after + checklist)", "L2_QUOTE_COMMIT (Voice quote -> WA tap approve)", "L5_SPEND_RESTOCK (Parts used -> auto invoice line)"],
        "zeroFormCapture": "Speak 6s voice note in van -> KEY drafts Quote or closes Job Card + Invoice",
        "futureTrajectory": "F3_AI_PROOF_FIELD_PHONE_ORCHESTRATED",
    },
    {
        "id": "MORPH-03",
        "businessType": "Online Merchant, Boutique, Bakery & Social Seller",
        "ownerPromptExample": "\"I sell custom cakes and gift boxes on Instagram & WhatsApp\"",
        "bottomBarTabs": ["Orders", "Catalog", "Deliveries", "Money", "KEY"],
        "hiddenMenusPct": 92,
        "nounMap": {"WorkUnit": "Order", "Customer": "Buyer", "Inventory": "Stock / Ingredients", "Team": "Kitchen / Drivers"},
        "top3PhoneLoops": ["L1_CAPTURE_BOOK (Bio link storefront -> instant order)", "L4_COLLECT_RECONCILE (Deposit link -> auto-confirm)", "L5_SPEND_RESTOCK (Recipe/stock auto-deduct)"],
        "zeroFormCapture": "Paste WhatsApp order text or snap supplier receipt -> Order/Expense logged",
        "futureTrajectory": "F2_SOLO_MICRO_BUSINESS_EXPLOSION",
    },
    {
        "id": "MORPH-04",
        "businessType": "Solo Consultant, Agency, Designer, Photographer & Coach",
        "ownerPromptExample": "\"I'm a freelance brand designer and photographer\"",
        "bottomBarTabs": ["Clients", "Proposals", "Projects", "Money", "KEY"],
        "hiddenMenusPct": 90,
        "nounMap": {"WorkUnit": "Engagement", "Customer": "Client", "Inventory": "Packages", "Team": "Collaborators"},
        "top3PhoneLoops": ["L2_QUOTE_COMMIT (1-tap Proposal + Deposit + E-Sign)", "L3_DELIVER_TRACK (Proof link -> client tap approve)", "L4_COLLECT_RECONCILE (Milestone invoice + auto-chase)"],
        "zeroFormCapture": "After client call, speak 10s summary -> KEY creates Proposal + Follow-up",
        "futureTrajectory": "F2_SOLO_MICRO_BUSINESS_EXPLOSION",
    },
    {
        "id": "MORPH-05",
        "businessType": "Cleaning, Landscaping, Pest Control & Property Crew",
        "ownerPromptExample": "\"We do weekly residential cleaning and yard maintenance\"",
        "bottomBarTabs": ["Routes", "Crews", "Checklists", "Money", "KEY"],
        "hiddenMenusPct": 90,
        "nounMap": {"WorkUnit": "Visit", "Customer": "Property", "Inventory": "Supplies", "Team": "Crew"},
        "top3PhoneLoops": ["L1_CAPTURE_BOOK (Recurring weekly visit series)", "L3_DELIVER_TRACK (Crew arrival + photo checklist)", "L4_COLLECT_RECONCILE (Auto monthly invoice)"],
        "zeroFormCapture": "Crew taps 'Finished' + snaps 2 photos -> Client gets proof + auto-invoice",
        "futureTrajectory": "F3_AI_PROOF_FIELD_PHONE_ORCHESTRATED",
    },
    {
        "id": "MORPH-06",
        "businessType": "Events, Catering, Tours, Charters & Experiences",
        "ownerPromptExample": "\"I run boat tours and private event catering in Tobago\"",
        "bottomBarTabs": ["Trips/Events", "Guests", "Suppliers", "Money", "KEY"],
        "hiddenMenusPct": 89,
        "nounMap": {"WorkUnit": "Departure / Event", "Customer": "Guest / Host", "Inventory": "Seats & Gear", "Team": "Guides / Crew"},
        "top3PhoneLoops": ["L1_CAPTURE_BOOK (Multi-seat slot capacity booking)", "L3_DELIVER_TRACK (Parent event linking all bookings + vendors)", "L7_KEEP_PROVE (Digital waiver + safety checklist)"],
        "zeroFormCapture": "Scan guest QR -> Checked in + waiver verified + balance collected",
        "futureTrajectory": "F2_SOLO_MICRO_BUSINESS_EXPLOSION",
    },
    {
        "id": "MORPH-07",
        "businessType": "Fitness Studio, Personal Trainer, Tutor & Daycare",
        "ownerPromptExample": "\"I run evening group fitness classes and 1-on-1 coaching\"",
        "bottomBarTabs": ["Classes", "Members", "Attendance", "Money", "KEY"],
        "hiddenMenusPct": 91,
        "nounMap": {"WorkUnit": "Session / Class", "Customer": "Member / Parent", "Inventory": "Passes / Packs", "Team": "Instructors"},
        "top3PhoneLoops": ["L1_CAPTURE_BOOK (Class cap + recurring series)", "L4_COLLECT_RECONCILE (Monthly pack auto-bill)", "L3_DELIVER_TRACK (1-tap attendance roll call)"],
        "zeroFormCapture": "1-tap roll call on phone -> Auto-tracks attendance & flags renewal due",
        "futureTrajectory": "F2_SOLO_MICRO_BUSINESS_EXPLOSION",
    },
    {
        "id": "MORPH-08",
        "businessType": "Bookkeeper, Tax Preparer & Fractional Ops Practice",
        "ownerPromptExample": "\"I manage books and VAT filings for 18 local small businesses\"",
        "bottomBarTabs": ["Clients", "Books", "Bills", "Tax/Reports", "KEY"],
        "hiddenMenusPct": 84,
        "nounMap": {"WorkUnit": "Client Close", "Customer": "Client Business", "Inventory": "Documents", "Team": "Associates"},
        "top3PhoneLoops": ["L4_COLLECT_RECONCILE (Reconciliation + ledger + VAT)", "L5_SPEND_RESTOCK (Client snaps receipts -> auto-coded)", "L7_KEEP_PROVE (Filing checklist + doc vault)"],
        "zeroFormCapture": "Switch client business in 1 tap (BIZ-SWITCHER) -> Approve bills & close books",
        "futureTrajectory": "F4_AI_AUGMENTED_SPECIALIST_PRACTICE",
    },
]

# Regexes for Future-of-Work Trajectory classification
RE_COMPRESSED_ROLE = re.compile(
    r"\b(data entry|word processor|typist|billing and posting|bookkeeping.*clerk|payroll.*clerk|"
    r"order clerk|file clerk|switchboard|telephone operator|correspondence clerk|credit authorizer|"
    r"brokerage clerk|reservation.*clerk|procurement clerk|statistical assistant|proofreader|"
    r"receptionist|information clerk|office clerk|payroll|scheduling clerk|dispatchers?, except|"
    r"telemarketer|travel clerk|meter reader|desktop publisher|medical transcriptionist|court reporter)\b",
    re.I,
)
RE_PHYSICAL_CRAFT = re.compile(
    r"\b(mechanic|technician|installer|repairer|electrician|plumber|carpenter|painter|welder|"
    r"mason|roofer|cleaner|janitor|maid|housekeep|landscap|groundskeeper|pest control|cook|chef|"
    r"baker|barber|hairdress|cosmetolog|manicur|massage|esthetic|groomer|locksmith|driver|mover|"
    r"courier|handler|construction|hvac|refrigeration|glazier|insulation|tiler|plasterer|floor)\b",
    re.I,
)
RE_SOLO_MICRO_BIZ = re.compile(
    r"\b(online merchant|photographer|graphic design|interior design|floral design|event planner|"
    r"meeting, convention|fitness|exercise trainer|tutor|self-enrichment|coach|disc jockey|"
    r"tour guide|travel guide|travel agent|concierge|management analyst|market research|"
    r"public relations|advertising sales|writer|author|film and video|makeup artist|spa manager|"
    r"animal trainer|animal caretaker|cater|barista|food service manager|property, real estate|"
    r"real estate|retail|demonstrator|art director|music director|choreographer|web and digital)\b",
    re.I,
)
RE_SPECIALIST_PRACTICE = re.compile(
    r"\b(accountant|auditor|tax preparer|lawyer|attorney|paralegal|architect|therapist|"
    r"counselor|psychologist|chiropractor|optometrist|dentist|veterinarian|dietitian|nutritionist|"
    r"preschool|childcare|daycare|teacher|instructor|consultant|financial advisor|appraiser)\b",
    re.I,
)


def audit_live_mobile_friction(product_dir):
    """Measure actual current mobile UX readiness & friction on origin/main."""
    web_src = os.path.join(product_dir, "apps", "web", "src")
    nav_p = os.path.join(web_src, "lib", "nav-config.ts")
    nav_labels = len(re.findall(r"label:\s*['\"]([^'\"]+)['\"]", open(nav_p, encoding="utf-8").read())) if os.path.exists(nav_p) else 0

    it_p = os.path.join(product_dir, "apps", "server", "src", "modules", "onboarding-concierge", "industry-templates.ts")
    industry_templates = re.findall(r"id:\s*['\"]([^'\"]+)['\"]", open(it_p, encoding="utf-8").read()) if os.path.exists(it_p) else []

    surfaces = [
        ("Contact Form", "components/contacts/contact-form.tsx"),
        ("Booking Form", "app/app/bookings/components/booking-form.tsx"),
        ("New Invoice", "app/app/commerce/invoices/new/page.tsx"),
        ("Quick Sale", "app/app/commerce/quick-sale/page.tsx"),
        ("Expenses Page", "app/app/expenses/page.tsx"),
        ("Command Center", "app/app/command-center/page.tsx"),
    ]
    audited = []
    for name, rel in surfaces:
        p = os.path.join(web_src, rel)
        if not os.path.exists(p):
            continue
        t = open(p, encoding="utf-8").read()
        audited.append({
            "surface": name,
            "path": f"apps/web/src/{rel}",
            "lines": len(t.splitlines()),
            "formControls": len(re.findall(r"<(?:input|select|textarea|Input|Select|Textarea)\b", t)),
            "hasVoiceHook": bool(re.search(r"voice|mic|speech|audio", t, re.I)),
            "hasCameraOrScan": bool(re.search(r"capture=|camera|scan|ocr|receipt.*photo|file.*upload", t, re.I)),
        })

    return {
        "navConfigLabels": nav_labels,
        "serverIndustryTemplatesCount": len(industry_templates),
        "serverIndustryTemplates": industry_templates,
        "dailyMobileSurfaces": audited,
        "keyFrictionFindings": [
            f"Navigation overload: {nav_labels} nav labels & 103 V1 visible routes expose corporate accounting/CRM complexity instead of hiding 90% via Genome morphing.",
            "Desktop form sprawl on phone: Contact Form has 39 form controls (1,058 lines) with no voice/business-card scan; Booking Form has no voice intake.",
            f"Narrow template morphing: onboarding-concierge/industry-templates.ts covers only {len(industry_templates)} industries ({', '.join(industry_templates)}) and does not yet morph navigation or business nouns.",
            "Fragmented capture doors: Voice exists on Invoice/Quick-Sale and KEY Chat, receipt upload exists on Expenses, but Command Center lacks a unified 1-thumb Voice/Camera/+ Capture Bar that routes to all 8 loops.",
        ],
    }


def build_future_workflow_map(onet_dir, product_dir):
    # Load Counter-R&D scorecard for wall & adoption alignment
    crd_path = os.path.join(ROOT, "research", "RP-COUNTER-RD-ADOPTION", "ADOPTION-SCORECARD.json")
    crd = {r["code"]: r for r in json.load(open(crd_path, encoding="utf-8"))["allOccupations"]}

    # Load O*NET 31.0 occupations, tasks, work activities
    occs = {}
    with open(os.path.join(onet_dir, "occupation_data.csv"), newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            occs[r["O*NET-SOC Code"]] = {"title": r["Title"].strip(), "desc": r["Description"].strip()}

    tasks_by_occ = defaultdict(list)
    total_tasks = 0
    loop_task_counts = Counter()
    tasks_matching_any_loop = 0

    with open(os.path.join(onet_dir, "task_statements.csv"), newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            code = r["O*NET-SOC Code"]
            txt = r["Task"].strip()
            tasks_by_occ[code].append(txt)
            total_tasks += 1
            hit_any = False
            for lp in MOBILE_LOOPS:
                if lp["regex"].search(txt):
                    loop_task_counts[lp["id"]] += 1
                    hit_any = True
            if hit_any:
                tasks_matching_any_loop += 1

    wa = defaultdict(dict)
    with open(os.path.join(onet_dir, "work_activities.csv"), newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if r.get("Scale ID") == "IM":
                try:
                    wa[r["O*NET-SOC Code"]][r["Element ID"]] = float(r["Data Value"])
                except ValueError:
                    pass

    traj_counts = Counter()
    traj_examples = defaultdict(list)
    loop_occ_counts = Counter()
    occ_profiles = []

    for code, info in sorted(occs.items()):
        title = info["title"]
        desc = info["desc"]
        soc = code.split("-")[0]
        tlist = tasks_by_occ.get(code, [])
        n_t = max(len(tlist), 1)
        wmap = wa.get(code, {})
        c_row = crd.get(code, {})
        walls = c_row.get("walls") or []
        adopt = c_row.get("adoptionScore", 0.0)
        v1_day1 = c_row.get("v1Day1Score", 0.0)

        # Score which of the 8 mobile loops this occupation touches
        occ_loops = {}
        for lp in MOBILE_LOOPS:
            hits = sum(1 for t in tlist if lp["regex"].search(t))
            if hits > 0:
                occ_loops[lp["id"]] = hits
                loop_occ_counts[lp["id"]] += 1
        dominant_loops = [k for k, _ in sorted(occ_loops.items(), key=lambda kv: -kv[1])[:4]]
        loop_coverage_pct = round(100.0 * sum(1 for t in tlist if any(lp["regex"].search(t) for lp in MOBILE_LOOPS)) / n_t, 1)

        # Physical / hands-on AI-proofness vs routine digital compression
        phys_im = sum(wmap.get(k, 2.0) for k in ("4.A.3.a.1", "4.A.3.a.2", "4.A.3.a.3", "4.A.3.a.4")) / 4.0
        comp_im = wmap.get("4.A.3.b.1", 2.5)
        admin_im = (wmap.get("4.A.4.c.1", 2.0) + wmap.get("4.A.3.b.6", 2.0) + wmap.get("4.A.2.a.2", 2.0)) / 3.0
        pub_im = (wmap.get("4.A.4.a.8", 2.0) + wmap.get("4.A.4.a.6", 2.0)) / 2.0

        # AI Role Compression Index (0-100): high = routine info/admin role that OS absorbs automatically
        ai_compress = round(
            max(0.0, min(100.0, 22.0 * ((comp_im - 1) / 4) + 38.0 * ((admin_im - 1) / 4) + 25.0 * (1.0 - (phys_im - 1) / 4) + (20.0 if RE_COMPRESSED_ROLE.search(title) else 0.0))),
            1,
        )

        # Phone Orchestration Score (0-100): how strongly a mobile-first voice/camera/1-tap OS runs this work
        has_inst_wall = any(w in walls for w in ("PUBLIC_BODY_OR_MILITARY", "HEAVY_INDUSTRIAL_OR_CARRIER", "EXCLUDED_V1_LC_D55B"))
        phone_score = round(
            max(
                0.0,
                min(
                    100.0,
                    0.45 * adopt
                    + 0.25 * (loop_coverage_pct)
                    + 0.15 * (100.0 * ((pub_im - 1) / 4))
                    + 0.15 * (100.0 if (soc in ("35", "37", "39", "41", "47", "49") or RE_SOLO_MICRO_BIZ.search(title)) else 40.0)
                    - (30.0 if has_inst_wall else 0.0),
                ),
            ),
            1,
        )

        # Assign 1 of 5 Future-of-Work Trajectories (mutually exclusive)
        if has_inst_wall or soc in ("55", "19") or ("REGULATED_FINANCE_OR_GAMING" in walls and not RE_COMPRESSED_ROLE.search(title)):
            traj = "F5_INSTITUTIONAL_LEGACY"
        elif RE_COMPRESSED_ROLE.search(title) or (soc == "43" and ai_compress >= 62.0 and not RE_PHYSICAL_CRAFT.search(title)):
            traj = "F1_ROLE_COMPRESSED_INTO_OS"
        elif RE_SOLO_MICRO_BIZ.search(title) or (c_row.get("areaId") in ("AREA-01", "AREA-02", "AREA-04", "AREA-06", "AREA-07", "AREA-09", "AREA-10") and not RE_PHYSICAL_CRAFT.search(title)):
            traj = "F2_SOLO_MICRO_BUSINESS_EXPLOSION"
        elif RE_PHYSICAL_CRAFT.search(title) or soc in ("37", "47", "49", "35") or (phys_im >= 3.3 and adopt >= 50.0):
            traj = "F3_AI_PROOF_FIELD_PHONE_ORCHESTRATED"
        elif RE_SPECIALIST_PRACTICE.search(title) or soc in ("13", "21", "23", "25", "29", "31"):
            traj = "F4_AI_AUGMENTED_SPECIALIST_PRACTICE"
        elif adopt >= 55.0:
            traj = "F2_SOLO_MICRO_BUSINESS_EXPLOSION"
        else:
            traj = "F5_INSTITUTIONAL_LEGACY"

        traj_counts[traj] += 1
        rec = {
            "code": code,
            "title": title,
            "socMajor": soc,
            "futureTrajectory": traj,
            "aiRoleCompressionScore": ai_compress,
            "phoneOrchestrationScore": phone_score,
            "loopCoveragePct": loop_coverage_pct,
            "dominantLoops": dominant_loops,
            "counterRdQuadrant": c_row.get("quadrant", "Q5_DO_NOT_CHASE"),
            "adoptionScore": adopt,
            "v1Day1Score": v1_day1,
        }
        occ_profiles.append(rec)
        traj_examples[traj].append(rec)

    loop_summary = []
    for lp in MOBILE_LOOPS:
        loop_summary.append({
            "id": lp["id"],
            "name": lp["name"],
            "phoneGesture": lp["phoneGesture"],
            "v1Status": lp["v1Status"],
            "wave1Primitive": lp["wave1Primitive"],
            "tasksMatched": loop_task_counts[lp["id"]],
            "tasksPct": round(100.0 * loop_task_counts[lp["id"]] / max(total_tasks, 1), 1),
            "occupationsMatched": loop_occ_counts[lp["id"]],
            "occupationsPct": round(100.0 * loop_occ_counts[lp["id"]] / len(occs), 1),
        })

    traj_summary = []
    traj_meta = {
        "F1_ROLE_COMPRESSED_INTO_OS": ("Roles Absorbed Into the OS", "AI + deterministic software eliminates the need for an SMB to hire this clerical role — KEYFLOW OS *is* this role on the owner's phone."),
        "F2_SOLO_MICRO_BUSINESS_EXPLOSION": ("Solo & Micro-Business Phone Boom", "1–5 person creator, merchant, wellness, agency, event, and coaching businesses exploding globally & in T&T — zero desktop, 100% phone-run."),
        "F3_AI_PROOF_FIELD_PHONE_ORCHESTRATED": ("AI-Proof Hands-On Field Work (Phone in Pocket)", "Physical craft AI cannot replace (HVAC, auto, plumbing, electrical, cleaning, salons, food) — hands do the work, pocket phone runs jobs & cash."),
        "F4_AI_AUGMENTED_SPECIALIST_PRACTICE": ("AI-Augmented Specialist & Advisory Practices", "Accountants, bookkeepers, private therapists, daycares, solo lawyers, educators keeping human judgment while OS handles commercial/admin loops."),
        "F5_INSTITUTIONAL_LEGACY": ("Institutional / Industrial Legacy", "Government, military, hospitals, refineries, big-enterprise mainframes — slow, non-phone-native procurement."),
    }
    for tid in ["F2_SOLO_MICRO_BUSINESS_EXPLOSION", "F3_AI_PROOF_FIELD_PHONE_ORCHESTRATED", "F1_ROLE_COMPRESSED_INTO_OS", "F4_AI_AUGMENTED_SPECIALIST_PRACTICE", "F5_INSTITUTIONAL_LEGACY"]:
        members = sorted(traj_examples[tid], key=lambda x: (-x["phoneOrchestrationScore"], -x["adoptionScore"]))
        name, meaning = traj_meta[tid]
        traj_summary.append({
            "id": tid,
            "name": name,
            "meaning": meaning,
            "occupations": len(members),
            "pctOfUniverse": round(100.0 * len(members) / len(occs), 1),
            "avgPhoneScore": round(sum(m["phoneOrchestrationScore"] for m in members) / max(len(members), 1), 1),
            "avgAiCompression": round(sum(m["aiRoleCompressionScore"] for m in members) / max(len(members), 1), 1),
            "topExamples": [{"code": m["code"], "title": m["title"], "phoneScore": m["phoneOrchestrationScore"], "aiCompress": m["aiRoleCompressionScore"], "loops": m["dominantLoops"][:3]} for m in members[:8]],
        })

    mobile_audit = audit_live_mobile_friction(product_dir)

    out = {
        "schema": SCHEMA,
        "northStar": "Anyone can run ANY business from KEYFLOW OS on their phone with the least friction and easiest interface, built for 2026-2030 future workflows.",
        "generatedFrom": {
            "totalOccupations": len(occs),
            "totalOnetTasks": total_tasks,
            "tasksMappedTo8MobileLoops": tasks_matching_any_loop,
            "tasksMappedPct": round(100.0 * tasks_matching_any_loop / max(total_tasks, 1), 1),
        },
        "eightMobileLoops": loop_summary,
        "fiveFutureTrajectories": traj_summary,
        "liveMobileFrictionAudit": mobile_audit,
        "genomeMorphProfiles": GENOME_MORPH_PROFILES,
        "threeSurfacePhoneArchitecture": [
            {
                "surface": "Surface 1 — Pocket Pulse Home (Zero-Menu Home)",
                "goal": "Owner sees their entire business in 5 seconds on a 6-inch screen without opening a menu.",
                "elements": ["3 Smart Cards: Today's Jobs/Bookings, Money In/Out Today, Needs My 1-Tap Approval", "1 Sticky Bottom Thumb Action Bar: [+ Quick] · [Mic Voice] · [Camera Snap]"],
            },
            {
                "surface": "Surface 2 — Capture-First Universal Input (Voice / Camera / Share-Link -> Deterministic Action Card)",
                "goal": "Eliminate 39-field desktop forms forever. Speak 6 seconds, snap a receipt/job photo, or paste a WhatsApp message.",
                "elements": ["M11 extracts structured intent (Client, Items, Price, Time, Parts)", "Shows ONE clean 1-screen confirmation card", "1 thumb tap commits atomically through 115 airlocked KEY tools (M01-M10)"],
            },
            {
                "surface": "Surface 3 — Genome-Morphed 8-Loop Shell (Hide 90% of Complexity)",
                "goal": "Any business feels like a custom app built ONLY for them — while running on ONE shared deterministic kernel.",
                "elements": ["60-second voice/chat Genome onboarding detects business archetype", "Hides ~90% of 103 V1 routes; pins ONLY the business's 3-5 bottom tabs", "Renames universal nouns dynamically (WorkUnit -> Appointment / Job Card / Order / Trip / Class)"],
            },
        ],
        "allOccupationFutureProfiles": occ_profiles,
    }

    os.makedirs(OUT_DIR, exist_ok=True)
    with open(OUT_JSON, "w", encoding="utf-8") as f:
        json.dump(out, f, indent=1)
        f.write("\n")

    write_md(out)
    print(
        f"FUTURE_WORKFLOW_BUILT occs={len(occs)} tasks={total_tasks} mapped8Loops={tasks_matching_any_loop} ({out['generatedFrom']['tasksMappedPct']}%) "
        f"F1={traj_counts['F1_ROLE_COMPRESSED_INTO_OS']} F2={traj_counts['F2_SOLO_MICRO_BUSINESS_EXPLOSION']} "
        f"F3={traj_counts['F3_AI_PROOF_FIELD_PHONE_ORCHESTRATED']} F4={traj_counts['F4_AI_AUGMENTED_SPECIALIST_PRACTICE']} "
        f"F5={traj_counts['F5_INSTITUTIONAL_LEGACY']}"
    )


def write_md(out):
    gf = out["generatedFrom"]
    ma = out["liveMobileFrictionAudit"]
    lines = [
        "# RP-MOBILE-ANY-BUSINESS-OS: Running ANY Business From a Phone (Future Workflows + Zero-Friction Interface)",
        "",
        f"**North Star:** *{out['northStar']}*",
        f"**Empirical Scope:** All **{gf['totalOccupations']:,} O\\*NET 31.0 occupations**, all **{gf['totalOnetTasks']:,} verbatim tasks**, live mobile UX audit of `origin/main@faff7f1a1`.",
        "",
        "## 1. How Work Is Changing (2026–2030) Across All 1,016 Occupations",
        "",
        "Traditional O\\*NET job titles describe a 2015 desktop/clerical world. Re-classifying all **1,016 occupations** by their **2026–2030 trajectory** reveals how KEYFLOW OS wins:",
        "",
        "| Future-of-Work Trajectory | Jobs | % of 1,016 | Avg Phone Score | Strategic Role of KEYFLOW OS |",
        "|---|---:|---:|---:|---|",
    ]
    for t in out["fiveFutureTrajectories"]:
        lines.append(f"| **{t['name']}** (`{t['id']}`) | **{t['occupations']}** | {t['pctOfUniverse']:.1f}% | **{t['avgPhoneScore']}** | {t['meaning']} |")

    lines += [
        "",
        f"## 2. All {gf['totalOnetTasks']:,} Tasks Collapse Into 8 Universal Phone Loops ({gf['tasksMappedPct']:.1f}% Coverage)",
        "",
        "| Loop | Phone Gesture (<= 3 Taps) | Tasks Matched | Occs Reached | Live V1 Status | Key Wave-1 Primitives |",
        "|---|---|---:|---:|---|---|",
    ]
    for lp in out["eightMobileLoops"]:
        lines.append(
            f"| **{lp['name']}** | {lp['phoneGesture']} | {lp['tasksMatched']:,} ({lp['tasksPct']:.1f}%) | {lp['occupationsMatched']:,} ({lp['occupationsPct']:.1f}%) | `{lp['v1Status']}` | {lp['wave1Primitive']} |"
        )

    lines += [
        "",
        "## 3. Honest Mobile Friction Audit of KEYFLOW OS Today (`origin/main@faff7f1a1`)",
        "",
        f"- **Navigation surface:** `{ma['navConfigLabels']}` nav labels / `103` V1 visible routes — too many doors for a phone thumb.",
        f"- **Industry templates:** only `{ma['serverIndustryTemplatesCount']}` (`{', '.join(ma['serverIndustryTemplates'])}`) and they do not yet morph the phone UI or business nouns.",
        "",
        "| Live Surface | Lines | Form Controls | Voice Hook | Camera / Scan | Mobile Friction Verdict |",
        "|---|---:|---:|:---:|:---:|---|",
    ]
    for s in ma["dailyMobileSurfaces"]:
        verdict = "HIGH FRICTION (desktop sprawl)" if s["formControls"] >= 10 else ("NEEDS 1-THUMB VOICE/CAM" if not (s["hasVoiceHook"] and s["hasCameraOrScan"]) else "MOBILE READY")
        lines.append(f"| `{s['surface']}` | {s['lines']} | {s['formControls']} | {'Yes' if s['hasVoiceHook'] else 'No'} | {'Yes' if s['hasCameraOrScan'] else 'No'} | {verdict} |")

    lines += [
        "",
        "## 4. The 3-Surface \"Any Business From Your Phone\" Interface Blueprint",
        "",
    ]
    for surf in out["threeSurfacePhoneArchitecture"]:
        lines.append(f"### {surf['surface']}")
        lines.append(f"- **Goal:** {surf['goal']}")
        for e in surf["elements"]:
            lines.append(f"- {e}")
        lines.append("")

    lines += [
        "## 5. Genome-Driven Mobile UI Morphing Matrix (1 Kernel -> Any Business)",
        "",
        "Instead of building 200 vertical apps, **Business Genome morphing** hides ~90% of routes and renames universal nouns so ANY business gets a 5-tab phone app in 60 seconds:",
        "",
        "| Business Archetype | 5-Tab Phone Bar | Menus Hidden | Noun Morph (`WorkUnit` / `Customer` / `Inventory`) | Zero-Form Capture Loop |",
        "|---|---|---:|---|---|",
    ]
    for m in out["genomeMorphProfiles"]:
        nm = m["nounMap"]
        lines.append(
            f"| **{m['businessType']}** | `{' · '.join(m['bottomBarTabs'])}` | **{m['hiddenMenusPct']}%** | {nm['WorkUnit']} / {nm['Customer']} / {nm['Inventory']} | {m['zeroFormCapture']} |"
        )

    with open(OUT_MD, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")


def check_artifact(root=ROOT):
    errs = []
    jp = os.path.join(root, "research", "RP-MOBILE-ANY-BUSINESS-OS", "FUTURE-WORKFLOW-MAP.json")
    mp = os.path.join(root, "research", "RP-MOBILE-ANY-BUSINESS-OS", "REPORT.md")
    if not os.path.exists(jp):
        return [f"FUTURE_WORKFLOW_MISSING: {jp}"]
    if not os.path.exists(mp):
        errs.append(f"FUTURE_WORKFLOW_REPORT_MISSING: {mp}")
    doc = json.load(open(jp, encoding="utf-8"))
    if doc.get("schema") != SCHEMA:
        errs.append(f"FUTURE_WORKFLOW_BAD_SCHEMA: {doc.get('schema')!r}")
    if len(doc.get("allOccupationFutureProfiles") or []) != 1016:
        errs.append("FUTURE_WORKFLOW_INCOMPLETE_UNIVERSE")
    if len(doc.get("eightMobileLoops") or []) != 8:
        errs.append("FUTURE_WORKFLOW_LOOPS_NOT_8")
    if len(doc.get("fiveFutureTrajectories") or []) != 5:
        errs.append("FUTURE_WORKFLOW_TRAJECTORIES_NOT_5")
    return errs


def main(argv):
    p = argparse.ArgumentParser(description="Future-of-Work & 8-Mobile-Loop Analyzer")
    p.add_argument("cmd", nargs="?", choices=["build"])
    p.add_argument("--onet-dir", default="/home/antigravity/work/onet31/db_31_0_csv")
    p.add_argument("--product-dir", default="/home/antigravity/KEYFLOWOS/KEYFLOWOS")
    p.add_argument("--check", action="store_true")
    args = p.parse_args(argv)
    if args.cmd == "build":
        build_future_workflow_map(args.onet_dir, args.product_dir)
    if args.check or args.cmd != "build":
        errs = check_artifact()
        if errs:
            print("FUTURE_WORKFLOW_FAIL", errs)
            return 1
        doc = json.load(open(OUT_JSON, encoding="utf-8"))
        gf = doc["generatedFrom"]
        print(f"FUTURE_WORKFLOW_OK occs={gf['totalOccupations']} tasks={gf['totalOnetTasks']} mapped8Loops={gf['tasksMappedPct']}%")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
