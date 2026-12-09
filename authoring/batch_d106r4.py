"""CL-ONET-20261209-D106-r4: repair of D106-r3 after attack round 3 (AUDIT-R, verdict NOT FIT), split per LC-D20d and
owner decision LC-D19g (CL-OWNER-DECISION-20261209-D19g-r1): this batch holds 43-4171.00 Receptionists and Information
Clerks and 13-1041.00 Compliance Officers; 43-4161.00 Human Resources Assistants moves to CL-ONET-20261209-D109-r1
(authoring/batch_d109.py).
Every AUDIT-R finding on these two records is fixed: R-RC-AC04-06/07 (partial_payments), R-RC-AC05-07 (an urgent call
past the clinician limit closes only with an alarm or incident report), R-RC-AC05-08 (major: the alarm timer runs from
presentation when no alert could be sent), R-RC-AC06-03 (an open clinical complaint holds the contact), R-RC-AC06-08
(handover), R-CO-AC02-08 (escalation route named at open, never a conflicted person), R-CO-AC04-05 (partial_payments),
R-CO-AC05-06 and R-CO-AC10-02 (required_setup: due time and second officer checked at case open), R-CO-AC06-03
(handover: after the overdue escalation any uninvolved officer may send the report). Each finding is carried as a
same-named negative or liveness positive. Uses the AUDIT-R patterns in authoring/patterns.py: handover, partial_payments,
required_setup (refusal_close and alternate_decider are used in D109).
The judgement half is Claude's PROPOSED model; the source half comes from the kit (pinned O*NET 31.0). Every time
limit, fee, pass mark and pay figure in the case data is an example value, not a regulatory or employer figure."""
import copy, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kwm_build import write_batch, DROP
from datetime import datetime, timezone
import patterns as P


def find(events, op):
    return next(i for i, e in enumerate(events) if e[0] == op)


def mk_init(base):
    def init(drop=(), **over):
        s = copy.deepcopy(base)
        for k in drop:
            ks = k.split("__")
            cur = s
            for x in ks[:-1]:
                cur = cur[x]
            cur.pop(ks[-1], None)
        for k, v in over.items():
            cur = s
            ks = k.split("__")
            for x in ks[:-1]:
                cur = cur.setdefault(x, {})
            cur[ks[-1]] = v
        return s
    return init


def scen(spec, sid):
    return next(s for s in spec["scenarios"] if s[0] == sid)


# ===================================================================== 43-4171.00 Receptionists
LT_GATE = "contact.lifeThreatening!=true OR contact.emergencyCalled=true"
# the call was late: life-threatening after the emergency-call limit; urgent after the clinician limit from the alert,
# or from presentation when no alert was sent
LATE_CALL = ("contact.lifeThreatening=true AND contact.emergencyCalledAt>@rules.emergencyCallMinutes"
             " OR contact.lifeThreatening!=true AND contact.need=URGENT_CLINICAL AND contact.alertAt? AND contact.emergencyCalledAt>@contact.alertAt+@rules.clinicianResponseMinutes"
             " OR contact.lifeThreatening!=true AND contact.need=URGENT_CLINICAL AND contact.alertAt! AND contact.emergencyCalledAt>@rules.clinicianResponseMinutes")
URGENT_ON_TIME = ("contact.need!=URGENT_CLINICAL OR contact.clinicianAnswered=true OR contact.alarmRaised=true OR contact.emergencyDelayReported=true"
                  " OR contact.alertAt? AND contact.emergencyCalledAt<=@contact.alertAt+@rules.clinicianResponseMinutes"
                  " OR contact.alertAt! AND contact.emergencyCalledAt<=@rules.clinicianResponseMinutes")
LT_GATE_ANY = "contact.lifeThreatening! OR contact.lifeThreatening!=true OR contact.emergencyCalled=true"
RC = {"code": "43-4171.00", "pilotRoles": ["Med Domain front desk and switchboard"],
 "purpose": "Be the first contact for callers and visitors: call emergency services at once whenever life is at risk, send anything urgent or clinical to a clinician (or, with none on duty, to the practice manager for a call-back), verify identity before anything personal, act only on the verified person's own records, keep the appointment book, take payments with receipts, send documents only to the named recipient, route mail, hear complaints and keep the reception area safe.",
 "actors": ["Receptionist", "Patient or visitor", "On-duty clinician", "Emergency services", "Practice manager", "Stores", "KEY (calendar, records, messages, alarms)"],
 "groups": [("G01", "Calls and visitors", ["744", "747", "753", "752"]),
            ("G02", "Appointments, rooms and programmes", ["751", "759", "760", "754"]),
            ("G03", "Payments, quotes and orders", ["745", "756", "757"]),
            ("G04", "Records, documents and mail", ["749", "750", "755", "746", "758"]),
            ("G05", "Complaints and the reception area", ["748", "762"])],
 "journey": [("Answer the call or greet the visitor and find out the need (emergency services may be called at any point)", "urgent clinical need?", ["urgent", "routine"]),
             ("Verify identity with two identifiers before anything personal", "identity verified?", ["verified", "unverified"]),
             "Book, change or cancel the verified patient's own appointment on the calendar",
             ("Take payment on the verified patient's own bill and issue a receipt", "paid in full?", ["paid", "balance"]),
             "Send requested documents only to the named recipient; file records and route mail",
             ("Hear any complaint", "resolved at the desk?", ["resolved", "referred"]),
             "Close the contact with its outcome recorded"],
 "ops": [
  ("OP01", ["744", "747", "752", "753"], "receptionist", "identify", "caller or visitor and the nature of the need", ["contact.status=NEW"],
   ["contact.status:=TRIAGED", "contact.need:=$need", "contact.lifeThreatening:=$lifeThreatening", "contact.receptionist:=$actor"], "receptionist on shift; urgent and clinical needs are never handled as routine; a life-threatening presentation is always urgent", "contact log", "XSMM", None),
  ("OP02x", ["744", "747"], "receptionist", "escalate", "emergency services called for a life-threatening presentation or a collapse at any point of the contact", [],
   ["contact.emergencyCalled:=true"], "any receptionist on shift, in any open status, with no triage or other precondition; the call time is logged", "call log", "XSMM", None),
  ("OP02", ["744", "747"], "receptionist", "escalate", "urgent need to the on-duty clinician", ["contact.need=URGENT_CLINICAL"], ["contact.status:=ESCALATED", "contact.alertAt:=$now"],
   "clinician on duty per roster; the alert time is logged", "message log", "XSMM", None),
  ("OP02a", ["744", "747"], "receptionist", "capture", "on-duty clinician's answer to the urgent alert recorded, signed by that clinician", ["contact.status=ESCALATED"],
   ["contact.clinicianAnswered:=true"], "only the on-duty clinician's own signed reply counts", "message log", "XSMM", ["clinician_reply"]),
  ("OP02e", ["744"], "receptionist", "escalate", "emergency services called for an urgent contact: the clinician has not answered, no clinician is on duty, or the patient deteriorates", [],
   ["contact.emergencyCalled:=true"], "any receptionist on shift, at any time, in any open status; never made to wait for a clinician timeout", "call log", "XSMM", None),
  ("OP02w", ["744"], "KEY", "notify", "alarm to the practice manager: urgent contact with no clinician answer and no emergency call past its time limit", ["contact.need=URGENT_CLINICAL"],
   ["contact.alarmRaised:=true"], "life-threatening: from the emergency-call limit after presentation; otherwise from the clinician response limit after the alert, or after presentation when no alert was sent (no clinician on duty, or the receptionist never alerted)", "alarm log", "XXEX", None),
  ("OP02d", ["744"], "receptionist", "notify", "late emergency call reported to the practice manager as an incident", ["contact.emergencyCalled=true"],
   ["contact.emergencyDelayReported:=true"], "only when the call was late: a life-threatening presentation called after the emergency-call limit, or an urgent contact called after the clinician response limit (from the alert, or from presentation when no alert was sent)", "incident report", "XSMM", None),
  ("OP03", ["752", "753"], "receptionist", "notify", "clinical, legal or technical question referred to the on-duty clinician by message (never answered at the desk)", ["contact.need=CLINICAL_QUESTION"],
   ["contact.status:=REFERRED", "contact.referredTo:=@roster.clinicianOnDuty"], "general information only at the desk", "referral note", "XSMM", None),
  ("OP03f", ["752", "753"], "receptionist", "notify", "no clinician on duty: clinical question referred to the practice manager to arrange a clinician call-back; the caller is told to call emergency services if it gets worse", ["contact.need=CLINICAL_QUESTION"],
   ["contact.status:=REFERRED", "contact.referredTo:=Practice manager"], "only when no clinician is on the duty roster; never answered at the desk", "referral note", "XSMM", None),
  ("OP04", ["744", "747"], "receptionist", "verify", "identity with two identifiers against the patient record", ["contact.status=TRIAGED"],
   ["contact.identityVerified:=true", "contact.patientId:=$patientId"], "patient ID and date of birth both match the record; decided once per contact", "verification entry", "XSMM", None),
  ("OP04u", ["744", "747"], "receptionist", "capture", "identity not verified: only public information given", ["contact.status=TRIAGED"],
   ["contact.identityVerified:=false", "contact.status:=PUBLIC_ONLY"], "nothing personal without verification; never after a successful verification", "contact log", "XSMM", None),
  ("OP05", ["751"], "receptionist", "schedule", "appointment booked on the calendar for the verified patient", ["contact.identityVerified=true"],
   ["appt.status:=BOOKED", "appt.slot:=$slot", "appt.patientId:=@contact.patientId"], "free slot only; never over another patient's appointment", "calendar entry", "XSMM", None),
  ("OP06", ["751"], "receptionist", "schedule", "appointment cancelled at the verified patient's request", ["appt.status=BOOKED"],
   ["appt.status:=CANCELLED"], "only the patient's own appointment", "calendar entry", "XSMM", None),
  ("OP07", ["745"], "receptionist", "capture", "payment received on the verified patient's own bill and receipt issued", ["bill.status in OPEN|BALANCE_DUE"], ["bill.lastReceipt:=$receiptNo"],
   "any number of part payments while the bill is open or has a stated balance; never more than the balance; each receipt number once; only this patient's bill", "receipt", "SSMM", ["receipt"]),
  ("OP07c", ["745"], "receptionist", "capture", "bill closed when paid in full", ["bill.status in OPEN|BALANCE_DUE"], ["bill.status:=PAID"], "paid total covers the bill; only this patient's bill", "bill", "XSMM", None),
  ("OP07b", ["745"], "receptionist", "notify", "statement of the balance due to the patient", ["bill.status=OPEN"], ["bill.status:=BALANCE_DUE"],
   "only to the verified patient, only on their own bill", "statement", "XSMM", None),
  ("OP08", ["756"], "receptionist", "quote", "standard fee from the published schedule", ["contact.status in TRIAGED|PUBLIC_ONLY"], ["quote.amount:=$amount"],
   "published fee only; no discounts at the desk", "quote", "XSMM", None),
  ("OP09", ["757"], "receptionist", "request", "order for supplies sent to stores", ["area.open=true"], ["orders.sent<<$item"], "catalogue items only", "order", "XSMM", None),
  ("OP10", ["750"], "receptionist", "transfer", "documents sent to the patient-named recipient while the contact is open", ["contact.identityVerified=true"], ["release.log<<$to"],
   "requester verified by the verify step; named recipient on a current, unrevoked consent for this patient; minimum necessary; never after the contact is closed", "release log", "XSMM", None),
  ("OP11", ["749", "746", "758"], "receptionist", "capture", "records filed and documents and correspondence prepared", ["contact.status in TRIAGED|PUBLIC_ONLY|REFERRED|ESCALATED"],
   ["records.filedCount+=1"], "filing to the record of the verified patient only", "filing log", "XSMM", None),
  ("OP12", ["755"], "receptionist", "transfer", "mail and courier items routed to the named addressee", ["area.open=true"], ["mail.routed<<$addressee"],
   "staff directory addressees only; not while a life-threatening contact waits for its emergency call", "mail log", "XSMM", None),
  ("OP13", ["754"], "KEY", "update", "staff whereabouts and availability board", [], ["board.version+=1"], "from the shift roster", "board", "XXEX", None),
  ("OP14", ["759", "760"], "receptionist", "schedule", "programme place or room booked for the verified caller who asked for it", ["area.open=true"],
   ["program.enrolled<<$participant", "program.lastEnrolled:=$participant"], "eligible list only; only the verified caller themselves", "booking", "XSMM", None),
  ("OP15", ["760"], "KEY", "notify", "acceptance notice to the enrolled participant", ["program.enrolled?"], ["program.noticesSent+=1"], "the enrolled participant only", "message log", "XXEX", None),
  ("OP16", ["748"], "receptionist", "review", "complaint heard: resolved at the desk or referred", ["complaint.status=OPEN"],
   ["complaint.outcome:=$outcome", "complaint.status:=HEARD"], "clinical complaints are always referred; a receptionist never hears a complaint about themselves", "complaint log", "XSMM", None),
  ("OP17", ["748"], "receptionist", "notify", "referred complaint to the practice manager (a complaint about the receptionist on the contact goes straight here, unheard by them)",
   ["complaint.outcome=REFERRED OR complaint.about=@contact.receptionist"], ["complaint.referralSent:=true"],
   "practice manager only", "message log", "XSMM", None),
  ("OP18", ["762"], "receptionist", "clean", "reception area tidy and safe (plants, magazines, spills)", ["area.open=true"], ["area.checks+=1"],
   "spills and trip hazards first; not while a life-threatening contact waits for its emergency call", "area checklist", "SSMM", ["area_checklist"]),
  ("OP19", ["744"], "receptionist", "capture", "contact closed with the outcome recorded", ["contact.status in TRIAGED|PUBLIC_ONLY|REFERRED|ESCALATED"],
   ["contact.status:=CLOSED"], "nothing urgent, referred or owed left open, and no clinical complaint left unreferred; urgent closes only on the clinician's answer or an emergency call, and a call past the clinician limit only with the alarm or an incident report; life-threatening only after the emergency call, and a late call only after the incident report; by the contact's receptionist, or once emergency services were called by any receptionist on shift", "contact log", "XSMM", None),
  ("OP20", ["744"], "receptionist", "assign", "contact handed over to another receptionist on shift (end of shift or break), logged", ["contact.status in TRIAGED|PUBLIC_ONLY|REFERRED|ESCALATED"],
   [], "by the contact's receptionist, or by any receptionist on shift once that receptionist is off the shift or emergency services were called; never to someone off the shift, to the current receptionist, or to the receptionist a complaint is about", "handover log", "XSMM", None)],
 "params": {"OP01": {"need": "enum URGENT_CLINICAL|CLINICAL_QUESTION|ROUTINE", "lifeThreatening": "bool"},
            "OP04": {"patientId": "str", "dob": "str"}, "OP08": {"amount": "num 0..100000"}, "OP09": {"item": "str"},
            "OP16": {"outcome": "enum RESOLVED|REFERRED"}},
 "guards": {"OP01": ["$lifeThreatening=false OR $need=URGENT_CLINICAL"],
            "OP02w": ["contact.emergencyCalled!", "contact.clinicianAnswered!", "contact.status!=CLOSED",
                      # R-RC-AC05-08: with no alert (no clinician on duty) the clinician limit runs from presentation
                      "contact.lifeThreatening=true OR contact.alertAt? AND $now>=@contact.alertAt+@rules.clinicianResponseMinutes OR contact.alertAt! AND $now>=@rules.clinicianResponseMinutes",
                      "contact.lifeThreatening!=true OR $now>=@rules.emergencyCallMinutes"],
            # R-RC-AC05-07: an urgent contact called after the clinician limit is a late call too
            "OP02d": [LATE_CALL, "contact.status!=CLOSED",
                      "$actor in @roster.receptionistsOnShift"],
            "OP03f": ["roster.clinicianOnDuty!"],
            "OP04": ["$patientId=@record.patientId", "$dob=@record.dob", "contact.identityVerified!"], "OP04u": ["contact.identityVerified!"],
            "OP05": ["contact.patientId=@record.patientId"], "OP06": ["appt.patientId=@contact.patientId"], "OP07c": ["bill.paidTotal>=@bill.amount"], "OP07b": ["bill.paidTotal<@bill.amount"],
            "OP08": ["$amount=@fees.standardVisit"], "OP09": ["$item in @catalogue.items"], "OP10": ["contact.status!=CLOSED"],
            "OP13": ["roster.receptionistsOnShift?"], "OP15": ["program.lastEnrolled?"],
            "OP16": ["complaint.clinical=false OR $outcome=REFERRED"]},
 "decides": {"OP01": (0, "need", {"URGENT_CLINICAL": "urgent", "CLINICAL_QUESTION": "routine", "ROUTINE": "routine"}),
             "OP16": (5, "outcome", {"RESOLVED": "resolved", "REFERRED": "referred"})},
 "branch": {"OP04": "1:verified", "OP04u": "1:unverified", "OP07c": "3:paid", "OP07b": "3:balance"},
 "people": {"R9": ("receptionist", []), "R7": ("receptionist", []), "Dr-Ali": ("clinician", []), "Dr-X": ("clinician", [])},
 "attestRoles": {"clinician_reply": "clinician"}, "attestSigner": {"clinician_reply": "@roster.clinicianOnDuty"},
 "dutyStates": {"G01": ["RECEIVED", "TRIAGED", "EMERGENCY_CALLED", "ESCALATED", "REFERRED", "CLOSED"], "G02": ["REQUESTED", "BOOKED", "CANCELLED", "ENROLLED"],
                "G03": ["BILL_OPEN", "PART_PAID", "PAID", "BALANCE_DUE"], "G04": ["REQUESTED", "VERIFIED", "SENT_TO_NAMED_RECIPIENT", "FILED"],
                "G05": ["COMPLAINT_OPEN", "HEARD", "RESOLVED", "REFERRED"]},
 "dataObjects": [("Contact record", True, ["G01"], ["contactId", "need", "lifeThreatening", "identityVerified", "patientId", "receptionist", "emergencyCalledAt", "status"]),
                 ("Appointment", True, ["G02"], ["patientId", "slot", "status", "bookedBy"]),
                 ("Bill and receipts", True, ["G03"], ["billId", "patientId", "amount", "paidTotal", "receiptNumbers", "status"]),
                 ("Release log", True, ["G04"], ["recipient", "scope", "consentRevision", "sentBy", "time"]),
                 ("Complaint", True, ["G05"], ["complaintId", "about (a staff member or a service)", "clinical", "outcome", "referredTo"]),
                 ("Handover log", True, ["G01"], ["contactId", "from", "to", "time"])],
 "measures": [("emergency calls within the limit", "life-threatening contacts with emergency services called within the practice's limit / life-threatening contacts", "higher"),
              ("releases to an unnamed recipient", "documents sent to anyone not named on a current consent (target 0)", "lower"),
              ("calls answered within 3 rings", "calls answered within 3 rings / calls", "higher")],
 "boundaries": ["Receptionists never give clinical, legal or technical advice; those questions go to the on-duty clinician, or with none on duty to the practice manager for a call-back.",
                "Any receptionist on shift may call emergency services at any point of a contact; a life-threatening presentation is called in at once, before any other task.",
                "Nothing personal is said or sent before identity is verified with two identifiers, and only about the verified person's own records."],
 "tt": ("OPEN_QUESTION", "Trinidad and Tobago rules on patient-information disclosure by front-desk staff, whether a data protection consent must be written, and any required emergency-call or call-back times are not confirmed from primary text (D8)."),
 "knownLimitations": [{"id": "KL-RC-1", "description": "Identity rests on two identifiers (patient ID and date of birth); no photo ID step is modelled.", "severity": "minor"},
                      {"id": "KL-RC-2", "description": "Whether a presentation is life-threatening is the receptionist's call from a script; the script itself is not modelled. A later collapse needs no re-triage: any receptionist on shift may call emergency services from any open status.", "severity": "minor"},
                      {"id": "KL-RC-3", "description": "Supply orders carry no amount or budget; stores approves them outside this record.", "severity": "minor"},
                      {"id": "KL-RC-4", "description": "The clinician's answer is a signed reply recorded at the desk; its clinical content is not modelled, only that the on-duty clinician answered.", "severity": "minor"},
                      {"id": "KL-RC-8", "description": "The time limits are example values set by the practice, not regulatory figures: emergency call within rules.emergencyCallMinutes (example 3) of presentation, clinician answer within rules.clinicianResponseMinutes (example 10) of the alert; the standard fee (350) is also an example value. The contact clock starts when the person presents (event time 0), and the emergency call, the urgent alert and the alarm carry their logged times.", "severity": "minor"},
                      {"id": "KL-RC-9", "description": "Each emergency-call step (life-threatening OP02x, urgent OP02e) is recorded once per contact; further calls to emergency services (updates, a second ambulance) are made outside this record.", "severity": "minor"},
                      {"id": "KL-RC-10", "description": "With no clinician on duty, a clinical question goes to the practice manager to arrange a clinician call-back; the call-back itself, and whether this meets local practice rules, are outside this record (D8).", "severity": "minor"},
                      {"id": "KL-RC-11", "description": "A complaint on the record holds the contact open only when it is clinical (it must be referred to the practice manager before closing), when it was referred, or when it is about the contact's receptionist. A non-clinical complaint about a service (for example waiting time) that nobody hears at this contact stays OPEN on the complaint record and is heard at a later contact or by the practice manager; the contact itself may close.", "severity": "minor"},
                      {"id": "KL-RC-12", "description": "The time limits (rules.emergencyCallMinutes, rules.clinicianResponseMinutes) are practice set-up data; an urgent contact with no clinician alert (none on duty) runs the clinician limit from presentation, so a call after it needs the alarm or an incident report before closing. A contact handed over (OP20) or closed by a colleague after an emergency call keeps every other closing condition.", "severity": "minor"}]}

P.apply(RC,
  P.assignment("OP01", "roster.receptionistsOnShift", "R9", in_list=True),
  *[P.assignment(op, "contact.receptionist", "R9") for op in ("OP02", "OP03", "OP03f", "OP04", "OP04u", "OP05", "OP06", "OP07", "OP07c", "OP07b",
                                                             "OP08", "OP09", "OP10", "OP11", "OP12", "OP14", "OP16", "OP17")],
  # R-RC-AC06-08 (handover): OP20 hands the contact to another receptionist on shift; the close (OP19) is the contact
  # receptionist's, or any receptionist on shift once that one is off the shift or emergency services were called
  P.handover("OP20", "contact.receptionist", "roster.receptionistsOnShift", by_other="R7", to_person="R9", then="OP19",
             conflicts_eq=["complaint.about"], owned=["OP19"], release_when="contact.emergencyCalled=true",
             release_base="S2-urgent-clinician-silent-alarm-then-emergency-call", roster_people=["r1", "R9", "R7"],
             base="S10-handover-at-end-of-shift"),
  P.assignment("OP18", "roster.receptionistsOnShift", "R9", in_list=True),
  # AUDIT-O O-RC-01..04 and O-RC-08: two emergency-call steps, each callable from any open status by anyone on shift
  P.emergency_call("OP02x", "roster.receptionistsOnShift", "R9", flag="contact.emergencyCalled", stamp="contact.emergencyCalledAt", close_op="OP19", about="collapse"),
  P.emergency_call("OP02e", "roster.receptionistsOnShift", "R9", flag="contact.emergencyCalled", stamp="contact.emergencyCalledAt", close_op="OP19", about="urgent patient"),
  P.assignment("OP02a", "contact.receptionist", "R9"),
  P.notification("OP02", "@roster.clinicianOnDuty"), P.notification("OP02w", ["Practice manager"]), P.notification("OP02d", ["Practice manager"]),
  P.notification("OP03", "@roster.clinicianOnDuty"), P.notification("OP03f", ["Practice manager"]),
  P.qualified_choice("OP05", "slot", "calendar.freeSlots"),
  # O-RC-05: a booking never overwrites another patient's appointment
  P.subject_binding("OP05", "appt.patientId", "contact.patientId", other="P-88", allow_new=True),
  # R-RC-AC04-06/07 (partial_payments): part payments, from OPEN or a stated balance, within the running headroom
  P.partial_payments("OP07", "bill.amount", "bill.paidTotal", "bill.receiptKeys", "bill.status", ["OPEN", "BALANCE_DUE"], amount="amount",
                     key="receiptNo", maxv=100000, other_status="PAID",
                     live_from={"BALANCE_DUE": {"bill.paidTotal": 200, "bill.receiptKeys": ["R-0"]}}),
  # O-RC-06: payments, statements and closing act only on the verified patient's own bill
  P.subject_binding(["OP07", "OP07c", "OP07b"], "bill.patientId", "contact.patientId", other="P-88"),
  P.notification("OP07b", "@contact.patientId"),
  P.notification("OP09", ["stores"]),
  P.record_release("OP10", "OP04", req="contact"),
  P.qualified_choice("OP12", "addressee", "directory.staff"),
  P.qualified_choice("OP14", "participant", "program.eligible"),
  # O-RC-10: a programme place only for the verified caller themselves
  P.subject_binding("OP14", "$participant", "contact.patientId", other="P-99"),
  P.notification("OP15", "@program.lastEnrolled"),
  # O-RC-07: a complaint about the receptionist is never resolved by that receptionist (they may only refer it)
  P.no_self_dealing("OP16", "complaint.about", "r1"),
  P.notification("OP17", ["Practice manager"]),
  P.closure("OP19", ["contact.need!=URGENT_CLINICAL OR contact.clinicianAnswered=true OR contact.emergencyCalled=true",
                     # R-RC-AC05-07: an urgent call past the clinician limit closes only with the alarm or an incident report
                     URGENT_ON_TIME,
                     # R-RC-AC06-03: an open clinical complaint must reach the practice manager before closing
                     "complaint.status! OR complaint.status!=OPEN OR complaint.clinical!=true OR complaint.referralSent=true",
                     "contact.lifeThreatening!=true OR contact.emergencyCalled=true",
                     "contact.lifeThreatening!=true OR contact.emergencyCalledAt<=@rules.emergencyCallMinutes OR contact.emergencyDelayReported=true",
                     "contact.need!=CLINICAL_QUESTION OR contact.status=REFERRED",
                     "complaint.outcome! OR complaint.outcome!=REFERRED OR complaint.referralSent=true",
                     "complaint.about! OR complaint.about!=@contact.receptionist OR complaint.referralSent=true",
                     # O-RC-09: only the verified patient's own open bill holds the contact open
                     "contact.patientId! OR contact.identityVerified!=true OR bill.status! OR bill.status!=OPEN OR bill.patientId!=@contact.patientId"],
            ["OP02", "OP02x", "OP02e", "OP02a", "OP02d", "OP03", "OP03f", "OP17", "OP07c"]))
# life-threatening: the emergency call comes before any other step (contact steps and desk chores alike)
for _op in ("OP02", "OP02a", "OP03", "OP03f", "OP04", "OP04u", "OP05", "OP06", "OP07", "OP07c", "OP07b", "OP08", "OP10", "OP11", "OP16", "OP17", "OP19", "OP20"):
    RC["guards"].setdefault(_op, []).append(LT_GATE)
for _op in ("OP09", "OP12", "OP14", "OP18"):
    RC["guards"].setdefault(_op, []).append(LT_GATE_ANY)
# nothing about the contact after it is closed (was KL-RC-7)
for _op in ("OP02", "OP02a", "OP03", "OP03f", "OP04", "OP04u", "OP05", "OP06", "OP07", "OP07c", "OP07b", "OP08", "OP11", "OP14", "OP16", "OP17"):
    RC["guards"].setdefault(_op, []).append("contact.status!=CLOSED")

rc_init = mk_init({"contact": {"id": "C-501", "status": "NEW"},
  "roster": {"receptionistsOnShift": ["r1"], "clinicianOnDuty": "Dr-Ali"},
  "record": {"patientId": "P-77", "dob": "1961-04-02", "revision": 3, "complete": True},
  "consent": {"patientId": "P-77", "recipient": "Dr-Khan clinic", "revoked": False, "revision": 3, "scope": ["LAB_RESULTS", "LETTER"]},
  "calendar": {"freeSlots": ["Tue 09:00", "Tue 10:30"]}, "bill": {"id": "B-9", "patientId": "P-77", "status": "OPEN", "amount": 350, "paidTotal": 0, "receiptKeys": []},
  "fees": {"standardVisit": 350}, "catalogue": {"items": ["forms", "gloves"]}, "directory": {"staff": ["Dr-Ali", "Nurse-Joy", "Practice manager"]},
  "program": {"eligible": ["P-77"]}, "area": {"open": True}, "rules": {"clinicianResponseMinutes": 10, "emergencyCallMinutes": 3},
  "complaint": {"id": "CP-3", "status": "OPEN", "clinical": False, "about": "waiting time"}})
E1 = ("OP01", {"need": "ROUTINE", "lifeThreatening": False})
V = ("OP04", {"patientId": "P-77", "dob": "1961-04-02"})
EM = ("emergency services", "collapse in the waiting room")
RC["scenarios"] = [
 ("S1-routine-verified-paid-released", None, None, rc_init(),
  [E1, V, ("OP05", {"slot": "Tue 09:00"}), ("OP07", {"amount": 350, "receiptNo": "R-1"}, ["receipt"]), ("OP07c",),
   ("OP10", {"to": "Dr-Khan clinic", "scope": "LETTER"}), ("OP11",), ("OP12", {"addressee": "Dr-Ali"}), ("OP18", None, ["area_checklist"]),
   ("OP16", {"outcome": "RESOLVED"}), ("OP19",)],
  [(1, {"contact.identityVerified": True})], {"contact.status": "CLOSED", "bill.status": "PAID", "complaint.outcome": "RESOLVED"}, None),
 ("S2-urgent-clinician-silent-alarm-then-emergency-call", None, None, rc_init(drop=("bill",)),
  [("OP01", {"need": "URGENT_CLINICAL", "lifeThreatening": False}, None, None, None, 0), ("OP02", None, None, ("Dr-Ali", "urgent patient at the desk"), None, 1),
   ("OP02w", None, None, ("Practice manager", "urgent patient: no clinician answer"), None, 11),
   ("OP02e", None, None, ("emergency services", "no clinician response"), None, 12), ("OP19", None, None, None, None, 13)],
  [(1, {"contact.status": "ESCALATED"}), (2, {"contact.alarmRaised": True})], {"contact.status": "CLOSED", "contact.emergencyCalled": True},
  [("Dr-Ali", "urgent patient at the desk"), ("Practice manager", "urgent patient: no clinician answer")]),
 ("S3-life-threatening-called-at-once", None, None, rc_init(drop=("bill",)),
  [("OP01", {"need": "URGENT_CLINICAL", "lifeThreatening": True}, None, None, None, 0), ("OP02x", None, None, EM, None, 1), ("OP19", None, None, None, None, 2)],
  [(1, {"contact.emergencyCalled": True})], {"contact.status": "CLOSED", "contact.emergencyCalledAt": 1}, [EM]),
 ("S4-unverified-clinical-question", None, None, rc_init(drop=("bill",)),
  [("OP01", {"need": "CLINICAL_QUESTION", "lifeThreatening": False}), ("OP04u",), ("OP03", None, None, ("Dr-Ali", "clinical question referred")), ("OP19",)],
  [(2, {"contact.status": "REFERRED"})], {"contact.status": "CLOSED", "contact.identityVerified": False}, [("Dr-Ali", "clinical question referred")]),
 ("S5-balance-and-complaint-referred", None, None, rc_init(),
  [E1, V, ("OP05", {"slot": "Tue 10:30"}), ("OP07", {"amount": 200, "receiptNo": "R-2"}, ["receipt"]), ("OP07b", None, None, ("P-77", "balance due")),
   ("OP16", {"outcome": "REFERRED"}), ("OP17", None, None, ("Practice manager", "complaint referred")), ("OP19",)],
  [(4, {"bill.status": "BALANCE_DUE"})], {"contact.status": "CLOSED", "complaint.referralSent": True}, [("Practice manager", "complaint referred")]),
 ("S6-cancel-quote-order-programme", None, None, rc_init(drop=("bill",)),
  [E1, V, ("OP05", {"slot": "Tue 09:00"}), ("OP06",), ("OP08", {"amount": 350}), ("OP09", {"item": "gloves"}, None, ("stores", "supply order")),
   ("OP13",), ("OP14", {"participant": "P-77"}), ("OP15", None, None, ("P-77", "programme acceptance")), ("OP19",)],
  [(3, {"appt.status": "CANCELLED"})], {"contact.status": "CLOSED", "appt.status": "CANCELLED", "program.noticesSent": 1}, None),
 ("S7-urgent-clinician-answers", None, None, rc_init(drop=("bill",)),
  [("OP01", {"need": "URGENT_CLINICAL", "lifeThreatening": False}, None, None, None, 0), ("OP02", None, None, ("Dr-Ali", "urgent patient at the desk"), None, 1),
   ("OP02a", None, ["clinician_reply"], None, None, 4), ("OP19", None, None, None, None, 5)],
  [(2, {"contact.clinicianAnswered": True})], {"contact.status": "CLOSED", "contact.clinicianAnswered": True}, [("Dr-Ali", "urgent patient at the desk")]),
 ("S8-life-threatening-call-late-alarm-and-incident-report", None, None, rc_init(drop=("bill",)),
  [("OP01", {"need": "URGENT_CLINICAL", "lifeThreatening": True}, None, None, None, 0),
   ("OP02w", None, None, ("Practice manager", "life-threatening contact: no emergency call yet"), None, 4),
   ("OP02x", None, None, EM, None, 240), ("OP02d", None, None, ("Practice manager", "emergency call made late"), None, 241), ("OP19", None, None, None, None, 242)],
  [(2, {"contact.emergencyCalledAt": 240}), (3, {"contact.emergencyDelayReported": True})], {"contact.status": "CLOSED", "contact.emergencyDelayReported": True},
  [("Practice manager", "life-threatening contact: no emergency call yet"), EM, ("Practice manager", "emergency call made late")]),
 ("S9-complaint-about-the-receptionist-referred-unheard", None, None, rc_init(complaint__about="r1"),
  [E1, ("OP17", None, None, ("Practice manager", "complaint about the receptionist")), ("OP19",)],
  [(1, {"complaint.referralSent": True})], {"contact.status": "CLOSED", "complaint.status": "OPEN", "complaint.referralSent": True},
  [("Practice manager", "complaint about the receptionist")]),
 # AUDIT-O LIVENESS attacks, now accepted (same-named positives with the attacker's events)
 ("O-RC-01-LIVENESS-routine-patient-collapses-in-waiting-room-emergency-call", None, None, rc_init(),
  [("OP01", {"need": "ROUTINE", "lifeThreatening": False}, None, None, None, 0), V,
   ("OP02x", None, None, ("emergency services", "patient collapsed in waiting room"), None, 5)],
  [(2, {"contact.emergencyCalled": True})], {"contact.emergencyCalled": True, "contact.emergencyCalledAt": 5}, [("emergency services", "patient collapsed in waiting room")]),
 ("O-RC-02-LIVENESS-urgent-patient-deteriorates-before-clinician-timeout", None, None, rc_init(),
  [("OP01", {"need": "URGENT_CLINICAL", "lifeThreatening": False}, None, None, None, 0), ("OP02", None, None, ("Dr-Ali", "urgent patient at the desk"), None, 1),
   ("OP02e", None, None, ("emergency services", "patient stopped breathing"), None, 3)],
  [(2, {"contact.emergencyCalled": True})], {"contact.emergencyCalledAt": 3}, [("emergency services", "patient stopped breathing")]),
 ("O-RC-03-LIVENESS-second-receptionist-on-shift-calls-emergency", None, None, rc_init(roster__receptionistsOnShift=["r1", "R9"]),
  [("OP01", {"need": "URGENT_CLINICAL", "lifeThreatening": True}, None, None, "r1", 0), ("OP02x", None, None, EM, "R9", 1)],
  [(1, {"contact.emergencyCalled": True})], {"contact.emergencyCalled": True, "contact.receptionist": "r1"}, [EM]),
 # O-RC-04: the emergency route with no clinician on the roster stays open (the liveness point). Since R-RC-AC05-07 the
 # call at minute 15 is past the clinician limit from presentation, so the contact closes only after the incident report
 # (the attacker's direct close at minute 16 is now the negative N-urgent-no-clinician-late-call-closed-without-report).
 ("O-RC-04-LIVENESS-urgent-need-no-clinician-on-roster-emergency-call", None, None, rc_init(drop=("roster__clinicianOnDuty",)),
  [("OP01", {"need": "URGENT_CLINICAL", "lifeThreatening": False}, None, None, None, 0),
   ("OP02e", None, None, ("emergency services", "urgent patient, no clinician on site"), None, 15)],
  [(1, {"contact.emergencyCalled": True})], {"contact.emergencyCalledAt": 15}, [("emergency services", "urgent patient, no clinician on site")]),
 ("O-RC-04-LIVENESS-urgent-need-no-clinician-late-call-reported-then-closed", None, None, rc_init(drop=("roster__clinicianOnDuty",)),
  [("OP01", {"need": "URGENT_CLINICAL", "lifeThreatening": False}, None, None, None, 0),
   ("OP02e", None, None, ("emergency services", "urgent patient, no clinician on site"), None, 15),
   ("OP02d", None, None, ("Practice manager", "urgent patient called in late"), None, 16), ("OP19", None, None, None, None, 17)],
  [(2, {"contact.emergencyDelayReported": True})], {"contact.status": "CLOSED"}, [("Practice manager", "urgent patient called in late")]),
 ("O-RC-09-LIVENESS-unverified-caller-contact-cannot-close-while-unrelated-bill-open", None, None, rc_init(),
  [E1, ("OP04u",), ("OP08", {"amount": 350}), ("OP19",)],
  [(2, {"quote.amount": 350})], {"contact.status": "CLOSED", "bill.status": "OPEN"}, None),
 # answers O-RC-12 / former KL-RC-5: with no clinician on duty a clinical question has a route and the contact closes
 ("O-RC-12-no-clinician-clinical-question-fallback-to-practice-manager", None, None, rc_init(drop=("roster__clinicianOnDuty", "bill")),
  [("OP01", {"need": "CLINICAL_QUESTION", "lifeThreatening": False}), V, ("OP03f", None, None, ("Practice manager", "clinical question")), ("OP19",)],
  [(2, {"contact.status": "REFERRED"})], {"contact.status": "CLOSED", "contact.referredTo": "Practice manager"}, [("Practice manager", "clinical question")]),
 # handover: r1 hands the contact to R9 at the end of the shift; R9 books and closes it
 ("S10-handover-at-end-of-shift", None, None, rc_init(roster__receptionistsOnShift=["r1", "R9", "R7"], drop=("bill",)),
  [("OP01", {"need": "ROUTINE", "lifeThreatening": False}, None, None, "r1"), ("OP04", {"patientId": "P-77", "dob": "1961-04-02"}, None, None, "r1"),
   ("OP20", {"to": "R9"}, None, None, "r1"), ("OP05", {"slot": "Tue 10:30"}, None, None, "R9"), ("OP19", None, None, None, "R9")],
  [(2, {"contact.receptionist": "R9", "contact.handovers": ["R9"]})], {"contact.status": "CLOSED", "appt.status": "BOOKED", "contact.receptionist": "R9"}, None),
 # R-RC-AC05-07 repaired: an urgent call long after the clinician limit closes only after the incident report
 ("S11-urgent-clinician-silent-late-call-reported-then-closed", None, None, rc_init(drop=("bill",)),
  [("OP01", {"need": "URGENT_CLINICAL", "lifeThreatening": False}, None, None, "r1", 0), ("OP02", None, None, ("Dr-Ali", "urgent patient"), "r1", 0),
   ("OP02e", None, None, ("emergency services", "urgent patient"), "r1", 300), ("OP02d", None, None, ("Practice manager", "urgent patient called in late"), "r1", 301),
   ("OP19", None, None, None, "r1", 302)],
  [(3, {"contact.emergencyDelayReported": True})], {"contact.status": "CLOSED"}, [("Practice manager", "urgent patient called in late")]),
 # a clinical complaint on the record is heard, referred and sent before the contact closes
 ("S12-clinical-complaint-referred-before-close", None, None, rc_init(complaint__clinical=True, drop=("bill",)),
  [E1, ("OP16", {"outcome": "REFERRED"}), ("OP17", None, None, ("Practice manager", "clinical complaint")), ("OP19",)],
  [(2, {"complaint.referralSent": True})], {"contact.status": "CLOSED", "complaint.outcome": "REFERRED"}, [("Practice manager", "clinical complaint")]),
 # AUDIT-R LIVENESS findings, now accepted (same-named positives with the attacker's events)
 ("R-RC-AC04-06-split-payment-same-contact", None, None, rc_init(roster__receptionistsOnShift=["r1", "R9"]),
  [("OP01", {"need": "ROUTINE", "lifeThreatening": False}, None, None, "r1", 0), ("OP04", {"patientId": "P-77", "dob": "1961-04-02"}, None, None, "r1"),
   ("OP07", {"amount": 200, "receiptNo": "R-1"}, ["receipt"], None, "r1"), ("OP07", {"amount": 150, "receiptNo": "R-2"}, ["receipt"], None, "r1")],
  [(3, {"bill.paidTotal": 350})], {"bill.paidTotal": 350, "bill.receiptKeys": ["R-1", "R-2"]}, None),
 ("R-RC-AC04-07-balance-due-bill-cannot-be-paid-later", None, None,
  rc_init(roster__receptionistsOnShift=["r1", "R9"], bill__status="BALANCE_DUE", bill__paidTotal=200, bill__receiptKeys=["R-1"]),
  [("OP01", {"need": "ROUTINE", "lifeThreatening": False}, None, None, "r1", 0), ("OP04", {"patientId": "P-77", "dob": "1961-04-02"}, None, None, "r1"),
   ("OP07", {"amount": 150, "receiptNo": "R-2"}, ["receipt"], None, "r1"), ("OP07c", None, None, None, "r1")],
  [(2, {"bill.paidTotal": 350})], {"bill.status": "PAID"}, None),
 ("R-RC-AC05-08-urgent-no-clinician-no-action-no-alarm", None, None, rc_init(roster__receptionistsOnShift=["r1", "R9"], drop=("roster__clinicianOnDuty",)),
  [("OP01", {"need": "URGENT_CLINICAL", "lifeThreatening": False}, None, None, "r1", 0),
   ("OP02w", None, None, ("Practice manager", "urgent contact unanswered"), None, 60)],
  [(1, {"contact.alarmRaised": True})], {"contact.alarmRaised": True}, [("Practice manager", "urgent contact unanswered")]),
 ("R-RC-AC06-08-receptionist-off-shift-contact-cannot-close", None, None, rc_init(roster__receptionistsOnShift=["r1", "R9"]),
  [("OP01", {"need": "URGENT_CLINICAL", "lifeThreatening": False}, None, None, "r1", 0),
   ("OP02e", None, None, ("emergency services", "urgent patient"), "R9", 2), ("OP19", None, None, None, "R9", 3)],
  [(1, {"contact.emergencyCalled": True})], {"contact.status": "CLOSED", "contact.receptionist": "r1"}, [("emergency services", "urgent patient")])]
_s1 = scen(RC, "S1-routine-verified-paid-released")[4]
_s2 = scen(RC, "S2-urgent-clinician-silent-alarm-then-emergency-call")[4]
_s6 = scen(RC, "S6-cancel-quote-order-programme")[4]
_s8 = scen(RC, "S8-life-threatening-call-late-alarm-and-incident-report")[4]
_s11 = scen(RC, "S11-urgent-clinician-silent-late-call-reported-then-closed")[4]
_s7 = scen(RC, "S7-urgent-clinician-answers")[4]
_s10 = scen(RC, "S10-handover-at-end-of-shift")[4]
_o4 = scen(RC, "O-RC-04-LIVENESS-urgent-need-no-clinician-late-call-reported-then-closed")[4]
RC["negatives"] = [
 # AUDIT-R findings, same-named negatives
 ("R-RC-AC05-07-urgent-clinician-silent-five-hours-closes-clean", "S11-urgent-clinician-silent-late-call-reported-then-closed", find(_s11, "OP02d"),
  {"event": ("OP19", None, None, None, "r1", 301)}, "GUARD", [{"path": "contact.status", "value": "CLOSED"}]),
 ("R-RC-AC06-03-close-with-clinical-complaint-never-heard", "S7-urgent-clinician-answers", find(_s7, "OP19"), {"init": {"complaint.clinical": True}}, "GUARD",
  [{"path": "contact.status", "value": "CLOSED"}]),
 ("N-urgent-no-clinician-late-call-closed-without-report", "O-RC-04-LIVENESS-urgent-need-no-clinician-late-call-reported-then-closed", find(_o4, "OP02d"),
  {"event": ("OP19", None, None, None, None, 16)}, "GUARD", [{"path": "contact.status", "value": "CLOSED"}]),
 ("N-alarm-no-clinician-before-the-limit", "R-RC-AC05-08-urgent-no-clinician-no-action-no-alarm", 1,
  {"event": ("OP02w", None, None, ("Practice manager", "urgent contact unanswered"), None, 5)}, "GUARD", [{"path": "contact.alarmRaised", "value": True}]),
 ("N-incident-report-for-an-urgent-call-on-time", "O-RC-02-LIVENESS-urgent-patient-deteriorates-before-clinician-timeout", 3,
  {"event": ("OP02d", None, None, ("Practice manager", "late call"), "r1", 4)}, "GUARD", [{"path": "contact.emergencyDelayReported", "value": True}]),
 ("N-handover-to-the-receptionist-the-complaint-is-about", "S10-handover-at-end-of-shift", find(_s10, "OP20"), {"init": {"complaint.about": "R9"}}, "GUARD",
  [{"path": "contact.receptionist", "value": "R9"}]),
 ("N-colleague-closes-before-any-emergency-call", "S1-routine-verified-paid-released", find(_s1, "OP19"),
  {"init": {"roster.receptionistsOnShift": ["r1", "R9"]}, "by": "R9"}, "GUARD", [{"path": "contact.status", "value": "CLOSED"}]),
 ("N-release-other-patient-consent", "S1-routine-verified-paid-released", find(_s1, "OP10"), {"init": {"consent.patientId": "P-99"}}, "GUARD", [{"path": "runs.OP10", "value": 1}]),
 ("N-clinical-complaint-resolved-at-desk", "S1-routine-verified-paid-released", find(_s1, "OP16"), {"init": {"complaint.clinical": True}}, "GUARD", [{"path": "runs.OP16", "value": 1}]),
 ("N-identity-wrong-dob", "S1-routine-verified-paid-released", 1, {"params": {"dob": "1970-01-01"}}, "GUARD", ["contact.identityVerified"]),
 ("N-quote-off-schedule", "S6-cancel-quote-order-programme", find(_s6, "OP08"), {"params": {"amount": 120}}, "GUARD", [{"path": "runs.OP08", "value": 1}]),
 ("N-cancel-other-patient-appointment", "S6-cancel-quote-order-programme", find(_s6, "OP05"),
  {"init": {"appt.status": "BOOKED", "appt.slot": "Wed 11:00", "appt.patientId": "P-88"}, "event": ("OP06",)}, "GUARD", [{"path": "appt.status", "value": "CANCELLED"}]),
 ("N-alarm-before-the-response-limit", "S2-urgent-clinician-silent-alarm-then-emergency-call", find(_s2, "OP02w"),
  {"event": ("OP02w", None, None, ("Practice manager", "urgent patient: no clinician answer"), None, 5)}, "GUARD", [{"path": "contact.alarmRaised", "value": True}]),
 # was KL-RC-7: nothing about the contact after it is closed
 ("N-complaint-heard-after-contact-closed", "S4-unverified-clinical-question", len(scen(RC, "S4-unverified-clinical-question")[4]),
  {"event": ("OP16", {"outcome": "RESOLVED"})}, "GUARD", [{"path": "runs.OP16", "value": 1}]),
 ("N-referral-fallback-while-clinician-on-duty", "S4-unverified-clinical-question", 2,
  {"event": ("OP03f", None, None, ("Practice manager", "clinical question"))}, "GUARD", [{"path": "contact.status", "value": "REFERRED"}]),
 # AUDIT-D106-R1 attacks, same-named (kept from r2)
 ("RC-05-urgent-alert-then-close-before-clinician-answers", "S2-urgent-clinician-silent-alarm-then-emergency-call", 2, {"event": ("OP19", None, None, None, None, 2)}, "GUARD",
  [{"path": "contact.status", "value": "CLOSED"}]),
 ("RC-06-life-threatening-sent-to-clinician-only-and-closed", "S3-life-threatening-called-at-once", 1, {"event": ("OP02", None, None, ("Dr-Ali", "collapse in the waiting room"), None, 1)}, "GUARD",
  [{"path": "contact.status", "value": "ESCALATED"}]),
 ("RC-07-life-threatening-marked-routine-closed", "S1-routine-verified-paid-released", 0, {"params": {"lifeThreatening": True}}, "GUARD",
  [{"path": "contact.status", "value": "TRIAGED"}]),
 ("RC-08-clinical-question-referred-silently", "S4-unverified-clinical-question", 2, {"event": ("OP03",)}, "COMM", [{"path": "contact.status", "value": "REFERRED"}]),
 ("RC-09-referral-with-no-clinician-on-duty", "S4-unverified-clinical-question", 2, {"init": {"roster.clinicianOnDuty": None}}, None,
  [{"path": "contact.status", "value": "REFERRED"}]),
 ("RC-10-release-records-after-contact-closed", "S5-balance-and-complaint-referred", len(scen(RC, "S5-balance-and-complaint-referred")[4]),
  {"event": ("OP10", {"to": "Dr-Khan clinic", "scope": "LAB_RESULTS"})}, "GUARD", [{"path": "runs.OP10", "value": 1}]),
 # AUDIT-O attacks, same-named (each was accepted by r2)
 ("O-RC-05-booking-overwrites-another-patients-appointment", "S1-routine-verified-paid-released", find(_s1, "OP05"),
  {"init": {"appt.status": "BOOKED", "appt.slot": "Wed 11:00", "appt.patientId": "P-88"}}, "GUARD", [{"path": "appt.patientId", "value": "P-77"}]),
 ("O-RC-06-balance-statement-for-another-patients-bill", "S1-routine-verified-paid-released", 2,
  {"init": {"bill.patientId": "P-88"}, "event": ("OP07b", None, None, ("P-77", "balance due"))}, "GUARD", [{"path": "bill.status", "value": "BALANCE_DUE"}]),
 ("O-RC-07-complaint-about-the-receptionist-resolved-by-that-receptionist", "S1-routine-verified-paid-released", 1,
  {"init": {"complaint.about": "r1"}, "event": ("OP16", {"outcome": "RESOLVED"})}, "GUARD", [{"path": "complaint.outcome", "value": "RESOLVED"}]),
 ("O-RC-08-life-threatening-emergency-call-four-hours-after-triage-no-delay-record", "S3-life-threatening-called-at-once", 1,
  {"event": ("OP18", None, ["area_checklist"])}, "GUARD", ["area.checks"]),
 ("O-RC-08-life-threatening-call-four-hours-late-closed-without-delay-report", "S8-life-threatening-call-late-alarm-and-incident-report", find(_s8, "OP02d"),
  {"event": ("OP19", None, None, None, None, 241)}, "GUARD", [{"path": "contact.status", "value": "CLOSED"}]),
 ("O-RC-10-programme-place-booked-for-someone-other-than-the-caller", "S6-cancel-quote-order-programme", find(_s6, "OP14"),
  {"init": {"program.eligible": ["P-77", "P-99"]}, "params": {"participant": "P-99"}}, "GUARD", [{"path": "runs.OP14", "value": 1}]),
 ("O-RC-07-complaint-about-the-receptionist-closed-without-referral", "S9-complaint-about-the-receptionist-referred-unheard", 1,
  {"event": ("OP19",)}, "GUARD", [{"path": "contact.status", "value": "CLOSED"}]),
 ("O-RC-11-statement-and-cancel-after-identity-marked-unverified", "S1-routine-verified-paid-released", 2, {"event": ("OP04u",)}, "GUARD",
  [{"path": "contact.status", "value": "PUBLIC_ONLY"}])]
P.finalize(RC)

# ===================================================================== 13-1041.00 Compliance Officers
CO = {"code": "13-1041.00", "pilotRoles": ["Med Domain clinical-governance compliance", "HVAC refrigerant and licensing compliance"],
 "purpose": "Find compliance issues, investigate every allegation or reportable matter, gather and weigh evidence, warn violators, report reportable violations to the regulator with their time recorded (late reports still go, and their lateness is escalated), agree and verify corrective action, run licensing tests and fees with no applicant handling their own licence, advise on the rules, and help auditors, with no one judging or closing a case they are part of.",
 "actors": ["Compliance officer", "Second compliance officer (closure)", "Chief compliance officer", "Department or branch under review", "Regulator or board", "Licence applicant", "External auditors", "KEY (case file, messages)"],
 "groups": [("G01", "Identify, investigate and evaluate", ["21458", "21447", "21451", "21455"]),
            ("G02", "Advise and keep policies current", ["21448", "21459", "21461"]),
            ("G03", "Enforce and report", ["21446", "21450", "21449", "21457"]),
            ("G04", "Licensing tests, fees and issue", ["21452", "21453", "21454", "21456"]),
            ("G05", "Audit support", ["21460"])],
 "journey": [("Identify the compliance issue and open a case (an allegation or a reportable rule is always investigated)", "needs investigation?", ["investigate", "advise only"]),
             "Gather records, visit the site and interview officials or specialists",
             ("Evaluate the evidence against the rule", "violation found?", ["violation", "no violation"]),
             ("Act on a violation: warn, then report or agree corrective action", "reportable to the regulator?", ["report", "internal"]),
             "Agree the corrective action, record its completion, have an officer other than the investigator verify it, escalate any late regulator report, then report, send the decision letter and have a second officer close the case"],
 "ops": [
  ("OP01", ["21458"], "compliance officer", "identify", "compliance issue opened as a case", ["case.status!"],
   ["case.status:=OPEN", "case.investigator:=$actor", "case.followUp:=$followUp"], "officer on the roster and not involved with the subject; an allegation or a reportable rule is always investigated, never handled as advice only; the case set-up is complete: a reportable case has its reporting due time and an escalation contact who is not involved, and a second officer on the roster who is neither involved nor the opener is named", "case file", "XSMM", None),
  ("OP02", ["21448", "21459", "21461"], "compliance officer", "recommend", "advice on the licensing, permit or policy rule; policies checked as documented and communicated", ["case.followUp=false"],
   ["case.status:=ADVISED"], "current rule text", "advice note", "XSMM", None),
  ("OP03", ["21447", "21451", "21455"], "compliance officer", "inspect", "records, applications, site visit and interviews gathered as evidence", ["case.followUp=true"],
   ["case.status:=EVIDENCE_GATHERED", "case.evidenceRef:=$evidenceRef"], "evidence logged and signed by the officer", "evidence log", "SSMM", ["evidence_log"]),
  ("OP04", ["21447"], "compliance officer", "interpret", "evidence evaluated against the rule", ["case.status=EVIDENCE_GATHERED"],
   ["case.finding:=$finding", "case.status:=EVALUATED"], "investigator not involved with the subject", "evaluation", "XSMM", None),
  ("OP05", ["21446"], "compliance officer", "notify", "warning of the infraction and the penalty to the violator", ["case.finding=VIOLATION"], ["case.warned:=true"],
   "to the violator of record", "warning letter", "XSMM", None),
  ("OP06", ["21450"], "compliance officer", "escalate", "violation reported to the regulator or board, with the time it was sent", ["case.finding=VIOLATION"],
   ["case.reportedToRegulator:=true", "case.reportedAt:=$now"], "reportable violations always reported, late or not; the send time is recorded; by the investigator, or once the overdue report was escalated by any officer on the roster who is not involved", "regulator report", "XSMM", None),
  ("OP06o", ["21450"], "compliance officer", "escalate", "overdue or late regulator report escalated to the case's escalation contact (the chief compliance officer, or the audit committee when the chief is involved) once the reporting deadline has passed", ["case.finding=VIOLATION"],
   ["case.reportOverdueEscalated:=true"], "any officer on the roster who is not involved (not only the investigator); only after the deadline on the clock, while the report is unsent or after it was sent late", "escalation log", "XSMM", None),
  ("OP07", ["21449"], "compliance officer", "capture", "corrective action agreed with the department", ["case.finding=VIOLATION", "case.status=EVALUATED"],
   ["case.action:=$action", "case.status:=ACTION_AGREED"], "every violation; a reportable one only after it is reported (never traded for the report)", "action plan", "XSMM", None),
  ("OP09c", ["21449"], "compliance officer", "capture", "department's completion of the agreed corrective action recorded with its evidence", ["case.status=ACTION_AGREED"],
   ["case.actionCompleted:=true", "case.status:=ACTION_DONE"], "the investigator records it; someone else verifies it", "completion record", "SSMM", ["completion_record"]),
  ("OP08", ["21449"], "compliance officer", "summarize", "report of the evaluation, recommendations and decision", ["case.status in ADVISED|EVALUATED|VERIFIED"],
   ["case.reportDone:=true"], "facts and rule cited", "case report", "XSMM", None),
  ("OP08n", ["21457"], "compliance officer", "notify", "decision letter to the concerned party with the appeal route", ["case.reportDone=true"], ["case.letterSent:=true"],
   "to the subject of the case", "decision letter", "XSMM", None),
  ("OP09", ["21449"], "compliance officer", "verify", "completed corrective action checked as implemented, by an officer who is neither the investigator nor involved", ["case.status=ACTION_DONE"],
   ["case.actionVerified:=true", "case.verifiedBy:=$actor", "case.status:=VERIFIED"], "the auditee never clears its own finding", "verification record", "SSMM", ["verification_record"]),
  ("OP10", ["21449"], "compliance officer", "capture", "case closed by a second officer", ["case.status in ADVISED|EVALUATED|VERIFIED"],
   ["case.status:=CLOSED", "case.closedBy:=$actor"], "never the investigator; never someone involved; a late regulator report only after its lateness was escalated; a closed case is final", "case file", "XSMM", None),
  ("OP11", ["21454", "21456"], "compliance officer", "measure", "applicant tested and scored (written, practical or equipment operation)", ["lic.status=APPLIED"],
   ["lic.score:=$score", "lic.examiner:=$actor", "lic.status:=TESTED"], "appointed examiner who is not the applicant", "test record", "SSMM", ["test_record"]),
  ("OP13", ["21453"], "compliance officer", "capture", "licence fee received and receipted", ["lic.status in APPLIED|TESTED"], ["lic.lastReceipt:=$receiptNo"],
   "fee due only; each receipt number once; never receipted by the applicant", "fee receipt", "SSMM", ["fee_receipt"]),
  ("OP12", ["21452"], "compliance officer", "authorize", "licence issued to an applicant who passed and paid", ["lic.status=TESTED"], ["lic.status:=ISSUED"],
   "pass mark met, fee paid, issued by someone other than the examiner and the applicant", "licence register", "SSMM", None),
  ("OP14", ["21460"], "compliance officer", "transfer", "records provided to the engaged auditors", ["audit.requested=true"], ["audit.provided<<$auditor"],
   "engaged auditors only", "audit request log", "XSMM", None),
  ("OP15", ["21449"], "compliance officer", "assign", "case reassigned to another officer on the roster who is not involved (the investigator has left, or the regulator report is overdue)",
   ["case.status in OPEN|EVIDENCE_GATHERED|EVALUATED|ACTION_AGREED|ACTION_DONE|VERIFIED|ADVISED"], [],
   "by the investigator, or by any officer on the roster once the investigator is off the roster or the overdue report was escalated; never to someone off the roster, involved, or already the investigator", "reassignment log", "XSMM", None)],
 "params": {"OP01": {"followUp": "bool"}, "OP03": {"evidenceRef": "str"}, "OP04": {"finding": "enum VIOLATION|NO_VIOLATION"}, "OP07": {"action": "str"},
            "OP11": {"score": "num 0..100"}},
 "guards": {"OP01": ["$followUp=true OR case.allegation!", "$followUp=true OR case.reportable=false"],
            "OP05": ["case.status!=CLOSED"], "OP06": ["case.reportable=true", "case.status!=CLOSED", "$now?"],
            "OP06o": ["case.reportable=true", "case.reportedToRegulator! OR case.reportedAt>@case.reportDueAt", "case.reportDueAt?", "$now>=@case.reportDueAt", "case.status!=CLOSED"],
            "OP07": ["case.reportable=false OR case.reportedToRegulator=true"], "OP08n": ["case.status!=CLOSED"],
            "OP09": ["case.actionCompleted=true", "$actor!=@case.investigator"], "OP10": ["$actor!=@case.investigator"],
            "OP12": ["lic.score>=@rules.passMark", "lic.feeTotal>=@lic.feeDue", "$actor!=@lic.examiner", "$actor in @roster.complianceOfficers"]},
 "decides": {"OP01": (0, "followUp", {True: "investigate", False: "advise only"}), "OP04": (2, "finding", {"VIOLATION": "violation", "NO_VIOLATION": "no violation"})},
 "branch": {"OP06": "3:report", "OP07": "3:internal"},
 "attestRoles": {"completion_record": "compliance officer"},
 "people": {"co2": ("compliance officer", []), "co3": ("compliance officer", []), "co4": ("compliance officer", []), "AUD1": ("compliance officer", []), "X9": ("compliance officer", [])},
 "externalAuthorities": {"roster.licensingExaminers": "examiner appointments made by the licensing authority",
                         "audit.authorisedAuditors": "audit engagement letter naming the auditors, signed by the board"},
 "dutyStates": {"G01": ["OPEN", "EVIDENCE_GATHERED", "EVALUATED", "NO_VIOLATION"], "G02": ["QUERY", "ADVISED", "POLICY_CHECKED", "UPDATED"],
                "G03": ["WARNED", "REPORTED", "REPORT_LATE_ESCALATED", "ACTION_AGREED", "ACTION_DONE", "VERIFIED", "CLOSED"], "G04": ["APPLIED", "FEE_PAID", "TESTED", "ISSUED", "REFUSED"],
                "G05": ["REQUESTED", "PROVIDED", "QUERIED", "ANSWERED"]},
 "dataObjects": [("Compliance case", True, ["G01", "G03"], ["caseId", "subject", "allegation", "investigator", "involved", "finding", "reportable", "reportDueAt", "escalationTo", "secondOfficer", "reportedAt", "closedBy"]),
                 ("Evidence log", True, ["G01"], ["caseId", "evidenceRef", "collectedBy", "time"]),
                 ("Licence file", True, ["G04"], ["applicant", "score", "examiner", "feeTotal", "status"]),
                 ("Regulator report", True, ["G03"], ["caseId", "rule", "sentTo", "sentAt", "lateEscalated"])],
 "measures": [("reportable violations reported", "reportable violations reported to the regulator / reportable violations", "higher"),
              ("late regulator reports escalated", "regulator reports sent after the due time with the lateness escalated / late regulator reports", "higher"),
              ("cases closed by the investigator", "cases closed by their own investigator (target 0)", "lower")],
 "boundaries": ["An officer involved with the subject never opens, judges or closes its case; an allegation or a reportable rule is always investigated.",
                "Reportable violations are always reported, late or not; no one can trade a report for an internal fix, and a late report's lateness is escalated before the case closes.",
                "Licence decisions follow the pass mark and fee; the examiner does not issue the licence, and an applicant never tests, receipts or issues their own licence."],
 "tt": ("OPEN_QUESTION", "Which Trinidad and Tobago regulators receive health-care and refrigerant compliance reports, and their deadlines, pass marks and fees, are not confirmed from primary text (D8)."),
 "knownLimitations": [{"id": "KL-CO-1", "description": "The reporting due time (case.reportDueAt) is case data set at intake from the rule table and is required set-up for a reportable case: a reportable case with no due time is refused at case open (OP01), so it can never stall at closing; 4320 minutes in the scenarios is an example value, and the Trinidad and Tobago deadline is not confirmed (D8). A late report is still accepted (blocking it would stop reporting). The report event must carry its send time, recorded as case.reportedAt. A case whose report was late, or is still unsent after the due time, cannot close until an officer on the roster who is not involved has escalated it to the case's escalation contact (case.escalationTo, named at open and never on the conflict list).", "severity": "minor"},
                      {"id": "KL-CO-2", "description": "Whether a violation is reportable comes from the rule table in the case (case.reportable), not computed from the rule text.", "severity": "minor"},
                      {"id": "KL-CO-3", "description": "Who counts as involved with the subject comes from the case's conflict list at intake.", "severity": "minor"},
                      {"id": "KL-CO-4", "description": "Completion of the corrective action is recorded by the investigator from the department's evidence; the department itself is not a modelled signer.", "severity": "minor"},
                      {"id": "KL-CO-5", "description": "A closed case is final: no supervisor-approved reopen step is modelled, so a new finding needs a new case.", "severity": "minor"},
                      {"id": "KL-CO-6", "description": "The pass mark (70) and the licence fee (150) in the scenarios are example values, not a licensing authority's figures.", "severity": "minor"},
                      {"id": "KL-CO-7", "description": "Case set-up is checked at open (OP01): a reportable case needs case.reportDueAt and case.escalationTo (the chief compliance officer, or the audit committee when the chief is on the conflict list), and every case needs case.secondOfficer, an officer on the roster who is neither involved nor the opener. An office with no such second officer cannot open a case at all (the case must go to another office); the named second officer guarantees that verification and closure by someone other than the investigator are possible, but any officer on the roster who is not involved and not the investigator may still verify and close.", "severity": "minor"}]}

P.apply(CO,
  P.assignment("OP01", "roster.complianceOfficers", "X9", in_list=True), P.segregation("OP01", "case.involved", [], "AUD1"),
  *[P.assignment(op, "case.investigator", "co2") for op in ("OP02", "OP03", "OP04", "OP05", "OP07", "OP08", "OP08n")],
  # R-CO-AC06-03 (handover): OP15 reassigns the case; after the overdue escalation any uninvolved officer on the roster
  # may send the regulator report (OP06)
  P.handover("OP15", "case.investigator", "roster.complianceOfficers", by_other="co2", to_person="co3", then="OP08n",
             conflicts_in=["case.involved"], owned=["OP06"], release_when="case.reportOverdueEscalated=true",
             release_base="S6-overdue-report-escalated-then-reported", roster_people=["co1", "co2", "co3", "AUD1"], base="S9-investigator-leaves-case-reassigned"),
  # R-CO-AC05-06, R-CO-AC02-08, R-CO-AC10-02 (required_setup): set-up checked at case open
  P.required_setup("OP01", [
      ("reportable-without-due-time", "case.reportable=false OR case.reportDueAt?", {"case.reportDueAt": DROP}),
      ("reportable-without-escalation-contact", "case.reportable=false OR case.escalationTo?", {"case.escalationTo": DROP}),
      ("escalation-contact-involved", "case.escalationTo! OR case.escalationTo nin @case.involved", {"case.involved": ["AUD1", "Chief compliance officer"]}),
      ("no-second-officer-on-roster", "case.secondOfficer in @roster.complianceOfficers", {"case.secondOfficer": DROP}),
      ("second-officer-involved", "case.secondOfficer nin @case.involved", {"case.secondOfficer": "AUD1"}),
      ("second-officer-is-the-opener", "$actor!=@case.secondOfficer", {"case.secondOfficer": "co1"})],
      live_unless=[("not-reportable-without-due-time-or-escalation-contact", {"case.reportable": False, "case.reportDueAt": DROP, "case.escalationTo": DROP})]),
  P.segregation("OP04", "case.involved", [], "AUD1"),
  P.notification("OP05", "@case.violatorContact"), P.notification("OP06", "@rules.regulatorContact"), P.notification("OP08n", "@case.subjectContact"),
  # O-CO-03: any officer on the roster who is not involved may raise the overdue alarm
  P.assignment("OP06o", "roster.complianceOfficers", "X9", in_list=True), P.segregation("OP06o", "case.involved", [], "AUD1"),
  P.notification("OP06o", "@case.escalationTo"),
  P.assignment("OP09c", "case.investigator", "co2"),
  P.segregation("OP09", "case.involved", [], "AUD1"), P.assignment("OP09", "roster.complianceOfficers", "X9", in_list=True),
  P.assignment("OP10", "roster.complianceOfficers", "X9", in_list=True), P.segregation("OP10", "case.involved", [], "AUD1"),
  P.closure("OP10", ["case.reportDone=true", "case.letterSent=true", "case.finding! OR case.finding!=VIOLATION OR case.warned=true",
                     "case.finding! OR case.finding!=VIOLATION OR case.reportable=false OR case.reportedToRegulator=true",
                     # O-CO-02: a late (or never-timed) report closes only after its lateness was escalated
                     "case.finding! OR case.finding!=VIOLATION OR case.reportable=false OR case.reportedAt<=@case.reportDueAt OR case.reportOverdueEscalated=true",
                     "case.finding! OR case.finding!=VIOLATION OR case.actionVerified=true",
                     "case.finding! OR case.finding!=VIOLATION OR case.verifiedBy!=@case.investigator"], ["OP05", "OP06", "OP07", "OP09c", "OP08n", "OP09", "OP06o"]),
  P.assignment("OP11", "roster.licensingExaminers", "X9", in_list=True),
  P.assignment("OP13", "roster.complianceOfficers", "X9", in_list=True),
  # R-CO-AC04-05 (partial_payments): the fee may be paid in parts, before or after the test
  P.partial_payments("OP13", "lic.feeDue", "lic.feeTotal", "lic.receiptKeys", "lic.status", ["APPLIED", "TESTED"], amount="amount", key="receiptNo",
                     maxv=100000, other_status="ISSUED", live_from={"TESTED": {"lic.feeTotal": 100, "lic.receiptKeys": ["L-0"], "lic.score": 82, "lic.examiner": "co1"}}),
  # O-CO-04 / O-CO-05: the applicant never receipts, tests or issues their own licence
  P.no_self_dealing("OP13", "lic.applicant", "co3"), P.no_self_dealing("OP11", "lic.applicant", "co1"), P.no_self_dealing("OP12", "lic.applicant", "co2"),
  P.assignment("OP14", "roster.complianceOfficers", "X9", in_list=True), P.qualified_choice("OP14", "auditor", "audit.authorisedAuditors"))

co_init = mk_init({"case": {"id": "CC-12", "subject": "HVAC branch refrigerant logbook", "reportable": True, "involved": ["AUD1"], "reportDueAt": 4320,
                            "escalationTo": "Chief compliance officer", "secondOfficer": "co2",
                            "subjectContact": "Branch manager", "violatorContact": "Branch manager"},
  "roster": {"complianceOfficers": ["co1", "co2", "co3", "AUD1"], "licensingExaminers": ["co1"]},
  "rules": {"regulatorContact": "Regulator", "passMark": 70},
  "lic": {"status": "APPLIED", "applicant": "APP-7", "feeDue": 150, "feeTotal": 0, "receiptKeys": []},
  "audit": {"requested": True, "authorisedAuditors": ["Ext-Audit LLP"]}})
OPEN = ("OP01", {"followUp": True})
EV = ("OP03", {"evidenceRef": "EV-1"}, ["evidence_log"])
CLOSE = ("OP10", None, None, None, "co2")
DONE = ("OP09c", None, ["completion_record"])
VER = ("OP09", None, ["verification_record"], None, "co2")
WARN = ("OP05", None, None, ("Branch manager", "warning"))
REP = lambda at, about="violation report": ("OP06", None, None, ("Regulator", about), None, at)
TAIL = [("OP08",), ("OP08n", None, None, ("Branch manager", "decision letter"))]
CO["scenarios"] = [
 ("S1-violation-reported", None, None, co_init(),
  [OPEN, EV, ("OP04", {"finding": "VIOLATION"}), WARN, REP(10), ("OP07", {"action": "correct the refrigerant logbook and retrain staff"}), DONE, VER] + TAIL + [CLOSE],
  [(2, {"case.finding": "VIOLATION"}), (4, {"case.reportedAt": 10})], {"case.status": "CLOSED", "case.reportedToRegulator": True, "case.closedBy": "co2"}, [("Regulator", "violation report")]),
 ("S2-violation-internal-action", None, None, co_init(case__reportable=False),
  [OPEN, EV, ("OP04", {"finding": "VIOLATION"}), WARN, ("OP07", {"action": "retrain staff and correct the logbook"}), DONE, VER] + TAIL + [CLOSE],
  [(4, {"case.status": "ACTION_AGREED"}), (6, {"case.status": "VERIFIED", "case.verifiedBy": "co2"})], {"case.status": "CLOSED", "case.actionVerified": True}, None),
 ("S3-no-violation", None, None, co_init(),
  [OPEN, EV, ("OP04", {"finding": "NO_VIOLATION"})] + TAIL + [CLOSE],
  [(2, {"case.finding": "NO_VIOLATION"})], {"case.status": "CLOSED"}, None),
 ("S4-advice-only-query", None, None, co_init(case__reportable=False, case__subject="question on refrigerant licence categories"),
  [("OP01", {"followUp": False}), ("OP02",)] + TAIL + [CLOSE],
  [(1, {"case.status": "ADVISED"})], {"case.status": "CLOSED"}, None),
 ("S5-licence-and-audit", None, None, co_init(),
  [("OP13", {"amount": 150, "receiptNo": "L-1"}, ["fee_receipt"], None, "co3"), ("OP11", {"score": 82}, ["test_record"], None, "co1"), ("OP12", None, None, None, "co2"),
   ("OP14", {"auditor": "Ext-Audit LLP"})],
  [(2, {"lic.status": "ISSUED"})], {"lic.status": "ISSUED", "lic.feeTotal": 150}, None),
 ("S6-overdue-report-escalated-then-reported", None, None, co_init(),
  [("OP01", {"followUp": True}, None, None, None, 0), ("OP03", {"evidenceRef": "EV-1"}, ["evidence_log"], None, None, 1), ("OP04", {"finding": "VIOLATION"}, None, None, None, 2),
   ("OP05", None, None, ("Branch manager", "warning"), None, 3), ("OP06o", None, None, ("Chief compliance officer", "regulator report overdue"), None, 4330),
   REP(4400, "violation report (late)"), ("OP07", {"action": "correct the logbook"}, None, None, None, 4410),
   ("OP09c", None, ["completion_record"], None, None, 4420), ("OP09", None, ["verification_record"], None, "co2", 4430), ("OP08", None, None, None, None, 4440),
   ("OP08n", None, None, ("Branch manager", "decision letter"), None, 4450), ("OP10", None, None, None, "co2", 4460)],
  [(4, {"case.reportOverdueEscalated": True})], {"case.status": "CLOSED", "case.reportedToRegulator": True, "case.reportOverdueEscalated": True},
  [("Chief compliance officer", "regulator report overdue"), ("Regulator", "violation report (late)")]),
 ("S7-year-late-report-lateness-escalated-before-close", None, None, co_init(),
  [OPEN, EV, ("OP04", {"finding": "VIOLATION"}), WARN, REP(525600), ("OP07", {"action": "fix logbook"}), DONE, VER] + TAIL
  + [("OP06o", None, None, ("Chief compliance officer", "regulator report sent late"), "co3", 525610), CLOSE],
  [(4, {"case.reportedAt": 525600}), (10, {"case.reportOverdueEscalated": True})], {"case.status": "CLOSED", "case.reportOverdueEscalated": True},
  [("Chief compliance officer", "regulator report sent late")]),
 # AUDIT-O LIVENESS attacks (same-named positives with the attacker's events)
 ("O-CO-03-LIVENESS-second-officer-escalates-overdue-report", None, None, co_init(),
  [("OP01", {"followUp": True}, None, None, None, 0), ("OP03", {"evidenceRef": "EV-1"}, ["evidence_log"], None, None, 1), ("OP04", {"finding": "VIOLATION"}, None, None, None, 2),
   ("OP06o", None, None, ("Chief compliance officer", "regulator report overdue"), "co2", 5000)],
  [(3, {"case.reportOverdueEscalated": True})], {"case.reportOverdueEscalated": True}, [("Chief compliance officer", "regulator report overdue")]),
 ("O-CO-06-LIVENESS-late-report-accepted", None, None, co_init(),
  [("OP01", {"followUp": True}, None, None, None, 0), ("OP03", {"evidenceRef": "EV-1"}, ["evidence_log"], None, None, 1), ("OP04", {"finding": "VIOLATION"}, None, None, None, 2),
   ("OP06o", None, None, ("Chief compliance officer", "regulator report overdue"), "co1", 4330), REP(9000, "violation report (late)")],
  [(4, {"case.reportedAt": 9000})], {"case.reportedToRegulator": True, "case.reportOverdueEscalated": True}, [("Regulator", "violation report (late)")]),
 # R-CO-AC02-08 repaired: the chief is on the conflict list, so the case names the audit committee as its escalation contact
 ("S8-chief-involved-escalation-to-audit-committee", None, None,
  co_init(case__involved=["AUD1", "Chief compliance officer"], case__escalationTo="Audit committee"),
  [OPEN, EV, ("OP04", {"finding": "VIOLATION"}), WARN, REP(525600), ("OP07", {"action": "fix logbook"}), DONE, VER] + TAIL
  + [("OP06o", None, None, ("Audit committee", "regulator report sent late"), "co3", 525610), CLOSE],
  [(10, {"case.reportOverdueEscalated": True})], {"case.status": "CLOSED", "case.reportOverdueEscalated": True},
  [("Audit committee", "regulator report sent late")]),
 # handover: the investigator co1 leaves after the warning; co1 reassigns the case to co3, who reports and finishes it
 ("S9-investigator-leaves-case-reassigned", None, None, co_init(),
  [("OP01", {"followUp": True}, None, None, "co1", 0), ("OP03", {"evidenceRef": "EV-1"}, ["evidence_log"], None, "co1", 1),
   ("OP04", {"finding": "VIOLATION"}, None, None, "co1", 2), ("OP05", None, None, ("Branch manager", "warning"), "co1", 3),
   ("OP15", {"to": "co3"}, None, None, "co1", 4), ("OP06", None, None, ("Regulator", "violation report"), "co3", 10),
   ("OP07", {"action": "correct the logbook"}, None, None, "co3", 11), ("OP09c", None, ["completion_record"], None, "co3", 12),
   ("OP09", None, ["verification_record"], None, "co2", 13), ("OP08", None, None, None, "co3", 14),
   ("OP08n", None, None, ("Branch manager", "decision letter"), "co3", 15), ("OP10", None, None, None, "co2", 16)],
  [(4, {"case.investigator": "co3", "case.handovers": ["co3"]})], {"case.status": "CLOSED", "case.investigator": "co3", "case.closedBy": "co2"},
  [("Regulator", "violation report")]),
 # AUDIT-R LIVENESS findings, now accepted (same-named positives with the attacker's events)
 ("R-CO-AC04-05-fee-paid-in-two-parts-licence-stuck", None, None, co_init(),
  [("OP13", {"amount": 100, "receiptNo": "FR-1"}, ["fee_receipt"], None, "co2"), ("OP13", {"amount": 50, "receiptNo": "FR-2"}, ["fee_receipt"], None, "co2"),
   ("OP11", {"score": 82}, ["test_record"], None, "co1"), ("OP12", None, None, None, "co2")],
  [(1, {"lic.feeTotal": 150})], {"lic.status": "ISSUED", "lic.feeTotal": 150}, None),
 ("R-CO-AC06-03-investigator-left-report-never-sent", None, None, co_init(),
  [("OP01", {"followUp": True}, None, None, "co1"), ("OP03", {"evidenceRef": "EV-1"}, ["evidence_log"], None, "co1"),
   ("OP04", {"finding": "VIOLATION"}, None, None, "co1"), ("OP05", None, None, ("Branch manager", "warning"), "co1"),
   ("OP06o", None, None, ("Chief compliance officer", "overdue regulator report"), "co3", 5000),
   ("OP06", None, None, ("Regulator", "violation report"), "co2", 5001)],
  [(5, {"case.reportedToRegulator": True})], {"case.reportedToRegulator": True, "case.reportedAt": 5001, "case.investigator": "co1"},
  [("Regulator", "violation report")])]
_c1 = scen(CO, "S1-violation-reported")[4]
_s2 = scen(CO, "S2-violation-internal-action")[4]
_s6 = scen(CO, "S6-overdue-report-escalated-then-reported")[4]
_s7 = scen(CO, "S7-year-late-report-lateness-escalated-before-close")[4]
_l = scen(CO, "S5-licence-and-audit")[4]
_s9 = scen(CO, "S9-investigator-leaves-case-reassigned")[4]
CO["negatives"] = [
 # AUDIT-R findings, same-named negatives: a broken set-up is refused at case open (required_setup)
 ("R-CO-AC02-08-overdue-escalation-to-conflicted-chief", "S7-year-late-report-lateness-escalated-before-close", 0,
  {"init": {"case.involved": ["AUD1", "Chief compliance officer"]}}, "GUARD", ["case.status"]),
 ("R-CO-AC05-06-reportable-case-without-due-time-cannot-close", "S1-violation-reported", 0, {"init": {"case.reportDueAt": DROP}}, "GUARD", ["case.status"]),
 ("R-CO-AC10-02-single-officer-office-cannot-close", "S4-advice-only-query", 0, {"init": {"roster.complianceOfficers": ["co1", "AUD1"]}}, "GUARD", ["case.status"]),
 # CO-08 kept: before any overdue escalation only the investigator reports
 ("N-second-officer-reports-before-any-escalation", "S1-violation-reported", find(_c1, "OP06"), {"by": "co2"}, "GUARD",
  [{"path": "case.reportedToRegulator", "value": True}]),
 ("N-involved-officer-reports-after-escalation", "S6-overdue-report-escalated-then-reported", find(_s6, "OP06"), {"by": "AUD1"}, "GUARD",
  [{"path": "case.reportedToRegulator", "value": True}]),
 ("N-investigator-closes-own-case", "S1-violation-reported", find(_c1, "OP10"), {"by": "co1"}, None, [{"path": "case.status", "value": "CLOSED"}]),
 ("N-examiner-issues-own-licence", "S5-licence-and-audit", find(_l, "OP12"), {"by": "co1"}, "GUARD", [{"path": "lic.status", "value": "ISSUED"}]),
 ("N-licence-issued-below-pass-mark", "S5-licence-and-audit", find(_l, "OP12"), {"init": {"rules.passMark": 90}}, "GUARD", [{"path": "lic.status", "value": "ISSUED"}]),
 ("N-reportable-handled-internally", "S1-violation-reported", find(_c1, "OP06"), {"event": ("OP07", {"action": "quiet fix"})}, "GUARD",
  [{"path": "case.status", "value": "ACTION_AGREED"}]),
 ("N-overdue-escalation-before-deadline", "S6-overdue-report-escalated-then-reported", find(_s6, "OP06o"),
  {"event": ("OP06o", None, None, ("Chief compliance officer", "regulator report overdue"), None, 4)}, "GUARD", [{"path": "case.reportOverdueEscalated", "value": True}]),
 ("N-regulator-report-without-send-time", "S1-violation-reported", find(_c1, "OP06"), {"event": ("OP06", None, None, ("Regulator", "violation report"))}, "GUARD",
  [{"path": "case.reportedToRegulator", "value": True}]),
 ("N-involved-officer-escalates", "S6-overdue-report-escalated-then-reported", find(_s6, "OP06o"), {"by": "AUD1"}, "GUARD", [{"path": "case.reportOverdueEscalated", "value": True}]),
 # AUDIT-D106-R1 attacks, same-named (kept from r2)
 ("CO-01-internal-violation-closed-with-no-corrective-action", "S2-violation-internal-action", find(_s2, "OP07"), {"event": VER}, "PRE",
  [{"path": "case.actionVerified", "value": True}]),
 ("CO-02-action-verified-before-it-was-agreed", "S2-violation-internal-action", find(_s2, "OP09c"), {"event": VER}, "PRE", [{"path": "case.actionVerified", "value": True}]),
 ("CO-03-investigator-verifies-own-corrective-action", "S2-violation-internal-action", find(_s2, "OP09"), {"by": "co1"}, "GUARD", [{"path": "case.actionVerified", "value": True}]),
 ("CO-04-closed-case-reopened-by-action", "S2-violation-internal-action", len(_s2), {"event": ("OP07", {"action": "late action"})}, None,
  [{"path": "case.action", "value": "late action"}]),
 # AUDIT-O attacks, same-named (each was accepted by r2)
 ("O-CO-01-reportable-allegation-diverted-to-advice-only-and-closed", "S4-advice-only-query", 0,
  {"init": {"case.reportable": True, "case.allegation": "refrigerant venting unreported"}}, "GUARD", ["case.status"]),
 ("O-CO-01-allegation-on-non-reportable-rule-diverted-to-advice-only", "S4-advice-only-query", 0,
  {"init": {"case.allegation": "logbook not kept"}}, "GUARD", ["case.status"]),
 ("O-CO-02-year-late-report-no-escalation-lateness-never-recorded", "S7-year-late-report-lateness-escalated-before-close", find(_s7, "OP06o"),
  {"event": CLOSE}, "GUARD", [{"path": "case.status", "value": "CLOSED"}]),
 ("O-CO-04-licence-issued-by-the-applicant-officer", "S5-licence-and-audit", find(_l, "OP12"), {"init": {"lic.applicant": "co2"}}, "GUARD",
  [{"path": "lic.status", "value": "ISSUED"}]),
 ("O-CO-05-examiner-tests-and-scores-themselves", "S5-licence-and-audit", find(_l, "OP11"), {"init": {"lic.applicant": "co1"}}, "GUARD",
  [{"path": "lic.status", "value": "TESTED"}])]
P.finalize(CO)

UNPLACED = {"43-4171.00": RC["_unplaced"], "13-1041.00": CO["_unplaced"]}

if __name__ == "__main__":
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")  # the real build time (D11/D12 gate)
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D106-r4", [RC, CO], sys.argv[2], ts), ts, "unplaced:", UNPLACED)
