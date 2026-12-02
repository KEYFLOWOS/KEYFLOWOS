# Record disclosure register (the "15-field Release Register"): draft

Status: DRAFT, 2026-12-01. Drafted by the Claude lane under D-383 (C): "The '15-field Release Register' is the register of record disclosures; drafted by the Claude lane, may stay hidden in the beta, low priority." Not a ruling, releases no packet. Not legal advice.
Read from `origin/main` at `5547810c5` and `origin/wave/v1-docs-p19` at `2d0f01cb8`.
Feeds `S3-E6-RELEASE-REGISTER-SERVER` (PROGRAMME-PLAN-001.json, phase 7, P3, size M, proof level L4), whose decision packet `S3-E6-RELEASE-REGISTER-DECISION` is done.

## 1. What it is

One entry per request for a person's records made by, or on behalf of, anyone outside the team that normally handles them. Each entry answers five questions: who asked, on what authority, what was released (or refused), when, and by whom. It is a log about disclosures. It never holds the records themselves.

It is for the audiology provider and the home-care group first, and it is written so a non-healthcare business (the HVAC importer) can use the same register for customer-record requests: a customer asking for their own data, an insurer asking for an installation record, a court or the police asking for an account history.

## 2. Standard practice researched

Limit of this research: the session could search the web but could not open the primary texts (`www.law.cornell.edu`, `www.ecfr.gov`, `gdpr-info.eu`, `www.dlapiperdataprotection.com` and `med.unc.edu` are outside the session's allowed network). Paragraph-level details marked **[recalled]** are from the drafter's knowledge of the text and must be checked against the source before anything relies on them.

### 2.1 HIPAA accounting of disclosures, 45 CFR 164.528 (reference pattern only; US law, not binding in Trinidad and Tobago, but D-360 makes HIPAA a condition for health data)

- A person may ask for an accounting of disclosures of their health information made in the six years before the request (confirmed in search results, HHS and CFR).
- Each accounting entry holds **[recalled, (b)(2)]**: the date of the disclosure; the name of the person or body that received it and, if known, their address; a brief description of the information disclosed; a brief statement of the purpose, or a copy of the written request. The date element is confirmed by HHS.
- Left out of the accounting **[(a)(1); the first two confirmed in search results, the rest recalled]**: disclosures for treatment, payment and health-care operations; disclosures made under the person's own authorisation; disclosures to the person; a few others (national security, correctional, limited data sets).
- Response within 60 days, one 30-day extension, first accounting in 12 months free **[recalled, (c)]**.
- The business must keep the information needed for an accounting and the name of the person or office that handles requests **[recalled, (d)]**, for six years **[recalled, 164.530(j)]**.
- Practice note from a law-firm summary in the search results: impermissible disclosures still go in the log.

Design consequence: this register logs **more** than HIPAA requires (it also logs releases made on the person's own authorisation and releases to the person). That is deliberate: hospital release-of-information logs do the same, the local law has no exception list to copy, and the owner's ruling asks for "who asked, on what authority".

Sources:
- https://www.ecfr.gov/current/title-45/subtitle-A/subchapter-C/part-164/subpart-E/section-164.528
- https://www.law.cornell.edu/cfr/text/45/164.528
- https://www.hhs.gov/hipaa/for-professionals/faq/right-to-an-accounting-of-disclosures
- https://www.hhs.gov/hipaa/for-professionals/faq/how-can-a-covered-entity-account-for-the-date-of-access-if-it-is-not-known/index.html
- https://www.bricker.com/insights/resources/key/HIPAA-Privacy-Regulations-Accounting-of-Disclosures-of-Protected-Health-Information-Content-of-the-Accounting-164-528-b

### 2.2 GDPR (reference pattern; binds only where a business handles data of people in the EU or UK, but D-360 makes it a condition)

- Accountability, Article 5(2): the controller must be able to show it complied (confirmed, EDPB checklist).
- Requests from the person: answer within one month of receipt, extendable by two months with notice and reasons inside the first month, Article 12(3) (confirmed, EDPB). Identity may be checked where there is reasonable doubt, and the check must be proportionate (confirmed, EDPB).
- EDPB guidance for small businesses: "keep track of requests from data subjects, and record your answers, also keep track of your reasoning when you do not reply to a request" (confirmed in search results).
- Record of processing, Article 30(1)(d): the categories of recipients to whom data is disclosed **[recalled]**. Article 15(1)(c): the person may ask who received their data **[recalled]**. Article 19: recipients must be told of a later correction or erasure **[recalled]**; a register of who received what is the only practical way to do that. Health data is a special category under Article 9 **[recalled]**.

Sources:
- https://www.edpb.europa.eu/system/files/2024-04/imi_recommendations_annex-2_checklist-for-handling-requests_en.pdf
- https://www.edpb.europa.eu/sme/be-compliant/respect-individuals-rights_en
- https://www.edpb.europa.eu/system/files/2023-04/edpb_guidelines_202201_data_subject_rights_access_v2_en.pdf
- https://www.legislation.gov.uk/eur/2016/679/chapter/III/section/1/data.html
- https://gdpr-info.eu/art-30-gdpr/

### 2.3 Trinidad and Tobago: Data Protection Act, 2011 (Act No. 13 of 2011, Chap. 22:04), the local law

What the secondary sources found agree on:

- The Act is only **partly in force**. Legal Notice 2 of 2012 brought in, from 6 January 2012, Part I (sections 1 to 6) and sections 7 to 18, 22, 23, 25(1), 26 and 28 of Part II (the Office of the Information Commissioner).
- Section 42(a) and (b) came into force on 23 August 2021 (Legal Notice 220 of 2021). What those paragraphs say was not verified here.
- **In force and relevant:** section 6, the General Privacy Principles, which the sources say apply to everyone who handles, stores or processes another person's personal information. As recalled **[not verified against the text]**, they include: knowledge and consent of the person for collection, use or disclosure; keep personal information only as long as needed for its purpose and do not disclose it for another purpose without the person's prior consent; safeguards in proportion to sensitivity; sensitive personal information (which includes physical or mental health) needs matching safeguards; the person may see and correct their information.
- **Not in force** (per a February 2025 university summary and law-firm summaries): the detailed duties on private bodies (Part IV, where the health-specific and sensitive-information rules sit), the rest of Part III (public bodies), and Part V (offences, penalties, enforcement). The Information Commissioner's office is reported as not set up and its investigative powers not proclaimed.
- No further proclamation after 2021 was found. **This could not be ruled out.** Check the current Legal Notices before relying on any of this.
- No statutory retention period for medical records, and no statutory rule that a disclosure log be kept, was found. A register is therefore **good practice supporting the section 6 principles**, not a stated legal duty, as far as this research shows.
- Other local rules that probably bear on it and were not researched: professional confidentiality duties (Medical Board, the audiology and nursing bodies), the limitation period for claims, public-health reporting duties, court procedure for producing records.

Sources:
- https://www.ttparliament.org/publication/the-data-protection-act-2011/
- https://www.central-bank.org.tt/cbtt_storage/pdf/Data-Protection-Act-No-13-2011.pdf
- https://news.gov.tt/archive/E-Gazette/Gazette%202012/Legal%20Notice/Legal%20Notice%20No.%202%20of%202012.pdf
- https://platform.dataguidance.com/news/trinidad-and-tobago-section-42ab-data-protection-act
- https://www.dlapiperdataprotection.com/?c=TT&t=law
- https://uwi.edu/data-protection/pg-external_tt.php
- https://www.mofo.com/privacy-library/trinidad-and-tobago

### 2.4 Hospital release-of-information logs

- The professional body's practice brief: first check that a request holds everything policy and law require; outside emergencies this usually means a written request; send an incomplete request back saying what is missing (confirmed in search results).
- Typical log columns (a US university daily disclosure log and a corrections-department policy, confirmed in search results): patient identifier, recipient name and address, description of the information, purpose, date, delivery method. A compliance vendor's checklist adds the legal basis and a six-year retention.
- An academic medical group's policy: non-routine disclosures go in the log; the privacy office reviews an accounting before it goes to the person.

Sources:
- https://ahima.org/media/nj2odxev/management-practices-for-the-release-of-information-11-08.pdf
- https://www.ahima.org/media/tf0ao3v1/release-of-information-toolkit_axs.pdf
- https://med.unc.edu/patientprivacy/wp-content/uploads/sites/524/2019/04/Daily-Accounting-of-Disclosures-Log.pdf
- https://doc.wi.gov/DepartmentPoliciesDAI/5005010AttachmentD.pdf
- https://www.evms.edu/medical_group/compliance_program/policies/accounting_of_disclosures/
- https://www.accountablehq.com/post/how-to-maintain-a-hipaa-compliant-phi-disclosure-log-checklist

## 3. The 15 fields

These are the 15 business fields. The row envelope (id, `businessId`, a per-business entry number such as RD-2026-0007, revision number, `supersedesRevisionId`, recorded by, recorded at, void reason) comes from the shared register kernel that `S3-E6-REGISTER-SCHEMA` builds for every register and is not counted. See open point L8.

"Required" has three values: **at open** (the entry cannot be created without it), **to release** (the server refuses a release decision without it), **optional**.

| # | Field | Type | Required | Why it is there | Comes from |
|---|---|---|---|---|---|
| 1 | `subjectRef` | Contact id (same business). Never a name. | at open | Whose records. A link, so the register holds no identity data of its own and erasure can turn it into a hash | HIPAA accounting is per individual; GDPR Art. 15; pattern of `ContactForgetRequest.contactHash` |
| 2 | `receivedAt` | date and time | at open | Starts the response clock; shows the order of events | GDPR Art. 12(3); release-of-information practice |
| 3 | `requesterName` | short text (person and, if any, organisation) | at open | Who asked and who will receive | 164.528(b)(2) recipient name; hospital logs |
| 4 | `requesterType` | one of: THE_PERSON, REPRESENTATIVE (parent, guardian, attorney, caregiver), HEALTH_PROVIDER, INSURER_OR_PAYER, EMPLOYER, LAWYER, COURT_OR_POLICE, REGULATOR_OR_PUBLIC_HEALTH, PARTNER_BUSINESS, OTHER | at open | Different types need different authority; lets the business count disclosures by type without reading entries | GDPR Art. 30(1)(d) categories of recipients; hospital logs |
| 5 | `requesterContact` | short text (address, phone or email) | optional | Where it was sent; needed to tell the recipient of a later correction | 164.528(b)(2) "address if known"; GDPR Art. 19 |
| 6 | `identityCheck` | one of: ID_SEEN_IN_PERSON, KNOWN_TO_STAFF, CALLBACK_TO_LISTED_NUMBER, OFFICIAL_LETTERHEAD_OR_SEAL, NOT_CHECKED. The method only, never an ID number or a copy | to release (and not NOT_CHECKED) | Shows the business did not hand records to a stranger | GDPR Art. 12(6); release-of-information practice; T&T s.6 safeguards |
| 7 | `authorityBasis` | one of: PERSONS_OWN_REQUEST, PERSONS_CONSENT, LEGAL_REPRESENTATIVE, COURT_ORDER, LEGAL_DUTY, EMERGENCY, OTHER | at open | The "on what authority" of the ruling | T&T s.6 (consent for disclosure); GDPR Art. 6 and 9; compliance checklists |
| 8 | `authorityEvidenceRef` | link: a consent ledger entry id, or an Evidence document id (signed form, court order, letter of authority) | to release when basis is PERSONS_CONSENT, LEGAL_REPRESENTATIVE or COURT_ORDER; else optional | Proof of the authority, kept outside the register | Release-of-information practice (written authorisation); 164.528(b)(2) "copy of the written request" |
| 9 | `purpose` | one of a short list (CONTINUING_CARE, INSURANCE_CLAIM, LEGAL_PROCEEDINGS, PERSONS_OWN_USE, EMPLOYMENT, REGULATORY, OTHER) plus an optional note, 140 characters | at open | Disclosure must match a purpose; the person may ask why | 164.528(b)(2) purpose; T&T s.6 purpose principle |
| 10 | `recordsDescription` | record categories from the business's own list (for example: appointment history, device and warranty record, invoices, hearing test report, care plan, visit notes) plus a date range, plus a note of 200 characters | at open (what was asked); may be narrowed at decision by a new revision | Says what left the building without holding it | 164.528(b)(2) "brief description"; ruling D-383 (C) |
| 11 | `decision` | one of: RELEASED_IN_FULL, RELEASED_IN_PART, REFUSED_NO_AUTHORITY, REFUSED_IDENTITY, REFUSED_LEGAL_REASON, NO_RECORDS_HELD, WITHDRAWN | to close | The outcome, with the reason built into the value | EDPB: record answers and the reasoning for a refusal |
| 12 | `decidedBy` | member id | to close | Who authorised or refused. Must hold the records-custodian permission | 164.528(d) named responsible person; hospital practice |
| 13 | `releasedAt` | date and time | to close when the decision is a release | When the records left | 164.528(b)(2) date of disclosure |
| 14 | `releasedBy` | member id | to close when the decision is a release | Who physically or electronically sent them; may be the same as `decidedBy` in a small business | Ruling D-383 (C) "by whom"; hospital logs |
| 15 | `deliveryMethod` | one of: HANDED_OVER, COURIER_OR_POST, SECURE_LINK, EMAIL, PORTAL, VIEWED_ON_SITE, VERBAL | to close when the decision is a release | Needed to judge a later complaint or loss | Hospital logs (delivery method column) |

Derived, not stored: status (OPEN until `decision` is set, then CLOSED) and the due date (`receivedAt` plus the business's response period, see L3).

## 4. Rules

### 4.1 Who may do what

| Action | Who | Notes |
|---|---|---|
| Create (open an entry) | Any member with the register's write permission, typically front desk or office staff | Fields 1 to 4, 7, 9 and 10 at least |
| Decide and close | A records custodian: the OWNER, or a member the OWNER names. In a HEALTHCARE_STRICT business the custodian should also hold the clinical-access role from `S3-E7-ROLE-TIERED-ACCESS-DESIGN` | A member cannot decide a request where they are the requester or the subject |
| Read all entries | OWNER and custodians | |
| Read own entries | The member who opened the entry sees that entry | Other staff see nothing |
| Amend | Custodian, by adding a correction (4.2), with a reason | No edit in place for anyone |
| Void | OWNER only, with a reason; the entry stays visible as void | For entries opened in error |
| Export | OWNER and custodians: the whole register, or one person's accounting | The export is itself logged in the audit trail |
| The person | Gets their own accounting on request, produced by a custodian | No self-service in the beta |
| KEY and automations | No tool reads or writes this register | Same rule the plan sets for the HR register |
| Board pack and reports | Counts only, small counts suppressed | `S3-E5-ZERO-PHI` |

The exact module scope names are for the build packet. The risk routes use the governance controller (`apps/server/src/modules/governance/governance.controller.ts:9-45`) and the privacy routes use `operations` read and write and `settings` admin (`healthcare-privacy.controller.ts:48,55,73,90,104`). A dedicated permission for the custodian is recommended so that `operations:write` alone cannot decide a release.

### 4.2 Append-only, corrections as new entries

- A saved revision is never updated or deleted. The database refuses UPDATE and DELETE on revision rows (a rule or trigger, tested on real Postgres), as `S3-E6-REGISTER-SCHEMA` requires for every register.
- Opening, deciding, releasing and correcting each write a **new revision** of the entry that points at the one it supersedes. The current state is the latest revision; the history is every revision.
- A correction names the field, the reason and the corrector. The old value stays readable to custodians.
- If records were released and the mistake is in the release itself (wrong recipient, too much sent), the correction does not hide it: a new entry is opened for the erroneous disclosure and linked to an incident in the incident register (`S3-E6-INCIDENT-CAPA-SERVER`).
- Each write also leaves a row in the engine audit trail (`H1-FND-ENGINE-AUDIT-TRAIL`) in the same transaction.

### 4.3 Retention

- Proposal: keep each entry for **seven years after it closes**, or for as long as the underlying record is kept, whichever is longer. Seven is a placeholder that sits above HIPAA's six; no Trinidad and Tobago period was found. The number is set by `S3-HD-RETENTION-DECISION` (with D-353), not by this draft.
- When the person is erased (`ContactForgetRequest`), the entry is kept, `subjectRef` is replaced by the same opaque hash that request keeps, and `requesterContact` and the free-text notes are blanked. Whether keeping the entry is lawful after erasure is open point L4.
- No purge runs until the retention table is approved.

### 4.4 What must never be in the register

- No clinical content: no diagnosis, test value, audiogram figure, medication, care note or summary of any of them. `recordsDescription` names categories and dates only.
- No copy of any released document, and no copy of the authorisation. Those live in private storage through the Evidence model and are linked by id.
- No name, date of birth, address or ID number of the person (the link in field 1 is enough).
- No ID document number or scan of the requester. Field 6 records the method only.
- Free text is limited to two short notes (140 and 200 characters). In a HEALTHCARE_STRICT business the server runs the health-data detector on both notes and refuses the write on a hit. The detector is unmeasured today (`S3-E7-DETECTION-BENCH`), so the length limit and the category list are the main control.

## 5. How it fits what is on main and in the plan

**Consent ledger (on main, early version).**
- `apps/server/src/modules/governance/healthcare-privacy.types.ts:17-29` defines `ConsentLedgerEntry` (subject, scope, status, granted by and at, expiry, revocation, witness reference). The six scopes at lines 3-9 are `clinical_care`, `caregiver_communication`, `inter_entity_referral`, `marketing_outreach`, `ai_assisted_summary`, `meeting_recording`. None means "release my records to a named third party".
- Entries are stored in an array inside `Business.metaData.healthcarePrivacy.consents` (`healthcare-privacy.service.ts:125-130, 242-245`); `S3-E7-CONSENT-LEDGER-SCHEMA` and `-CUTOVER` move them to an append-only table.
- Routes: `healthcare-privacy.controller.ts:40-41` (`governance/businesses/:businessId/privacy`), grant at line 72, revoke at line 89.
- Proposed link: add a scope `record_disclosure` when the ledger moves to a table. When field 7 is PERSONS_CONSENT, field 8 holds the ledger entry id, and the server calls `assertConsentOrThrow` (`healthcare-privacy.service.ts:322`) at the moment of release. A revoked or expired consent blocks the release. The ledger answers "may we?"; the register answers "what did we do?". Neither copies the other's content.
- For a STANDARD business with no ledger entries, field 8 points to an Evidence document instead.

**Kill switch.** `GovernedPrivacyFlow` includes `external_referral` (`healthcare-privacy.types.ts:11-15`). While that flow is halted, a release to PARTNER_BUSINESS should be refused. Releases to the person or under a court order should not be blocked by it (open point L6).

**Contact privacy service (on main).** `apps/server/src/modules/crm/privacy/contact-privacy.controller.ts`: contact audit (line 75), export (line 104), forget (line 147). A contact export made for the person is a disclosure; the build should write a register entry from that route when the register is on, so there is one place to look. `ContactForgetRequest` (`packages/db/prisma/schema.prisma:9530`) gives the tombstone pattern used in 4.3.

**Channel consent.** `ConsentRecord` (`schema.prisma:11391`) is marketing and messaging consent per channel. It is not an authority to release records and is not linked.

**Registers packets (PROGRAMME-PLAN-001.json).**

| Packet | Relation |
|---|---|
| `S3-E6-REGISTER-DESIGN` (L1, todo) | Decides the shared kernel (entry, typed fields, append-only revisions, evidence links). This draft is its input for the release register and assumes a shared kernel |
| `S3-E6-RELEASE-REGISTER-DECISION` (done) | Ruled by D-383: option (b), a release-of-information record |
| `S3-E6-REGISTER-SCHEMA` (L4, todo) | Provides the tables, the revision rows and the no-delete rule this register uses |
| `S3-E6-RELEASE-REGISTER-SERVER` (L4, P3, todo) | Builds this. Its scope already says a disclosure register "also needs the consent check and an access-log row". Its done test is "the 15 required fields and the role matrix" |
| `S3-E6-INCIDENT-CAPA-SERVER` | A wrong disclosure becomes an incident linked from the entry |
| `S3-E6-HR-REGISTER-SERVER` | Same access model (owner and a named role, never KEY, counts only in the board pack) |
| `S3-E6-L6-RUN` | Does not list the release register, so a hidden release register does not hold up the Stage 3 gate |

**Other packets it touches.** `S3-HD-ACCESS-LOG` (a release writes an access-log row for the records released); `S3-HD-SUBJECT-RIGHTS` (erasure and export must reach "registers"); `S3-HD-RETENTION-DECISION` (the retention number); `S3-E7-ROLE-TIERED-ACCESS-DESIGN` (the custodian role); `H1-E8-REFERRAL-SERVER` (a Med Domain to CHS referral that carries records should open an entry); `H1-FND-ENGINE-AUDIT-TRAIL`; `S3-E5-ZERO-PHI`.

## 6. Hidden in the beta

- Off by default for every business. The server switch is the per-business engine entitlement from `H1-FND-ENGINE-ENTITLEMENT-SERVER`, with its own key (suggested `E6-RELEASE-REGISTER`) so the other registers can be on while this one is off. With it off, every release-register route answers the same not-found as an unknown route.
- The web shows no door unless the server says the register is on (`H1-FND-ENGINE-ENTITLEMENT-WEB`). No build-time flag is needed.
- Only the platform admin sign-in turns it on (D-291, as that packet states); a business cannot enable it for itself.
- Turning it off later hides the screens and refuses writes; entries are kept and still exportable by the platform operator on the owner's request.
- Health-data posture: the register holds no clinical content, so it does not need the health-data admission gate to exist. It should still not be switched on for a healthcare tenant before counsel has seen section 4 (open point L1), because requester names and purposes can be sensitive on their own.
- Priority stays P3. Nothing in the beta depends on it.

## 7. RED/GREEN test ideas

Each is an integration test on real Postgres through the HTTP routes, fixture prefix registered, written RED first.

1. **Tenant isolation.** RED: a custodian of business A lists, reads by id, exports and corrects an entry of business B. GREEN: every call gets the same not-found as an unknown id; A's export contains no row of B; an entry cannot be created with a `subjectRef` or `authorityEvidenceRef` that belongs to another business.
2. **Role limits.** RED: staff with only the write permission decides a release, reads another member's entry, exports, or voids. GREEN: all refused; the same staff can open an entry and read the one they opened; a custodian cannot decide an entry where they are the subject or requester; a KEY tool call for the register is refused at dispatch.
3. **Append-only.** RED: a direct database UPDATE and DELETE on a revision row succeed, and a PATCH route changes a saved value in place. GREEN: the database refuses both; a correction creates a new revision that names the superseded one and the reason; the old value is still returned in the history; void keeps the row.
4. **No clinical content.** RED: an entry is saved with a note such as a diagnosis sentence or a test value, a note longer than the limit, or an unknown record category. GREEN: each is refused with a plain message; the response and export schemas contain no field able to hold a document body; the board pack shows only a count and suppresses a count below the small-number threshold.
5. **Release needs authority and identity.** RED: a release decision is saved with `identityCheck` NOT_CHECKED, or with basis PERSONS_CONSENT and no evidence link, or with a revoked consent ledger entry. GREEN: all three refused; a valid consent at release time is accepted; revoking the consent afterwards does not alter the closed entry.
6. **Close needs the release facts.** RED: an entry closes as RELEASED_IN_FULL with no `releasedAt`, `releasedBy` or `deliveryMethod`. GREEN: refused; a REFUSED_* or NO_RECORDS_HELD decision closes without them; `releasedAt` earlier than `receivedAt` is refused.
7. **Export and accounting.** RED: the per-person accounting includes another person's entries, or a refused request appears as a disclosure, or the export is not logged. GREEN: the accounting lists only that person's released entries in date order with fields 3, 4, 9, 10, 13 and 15; the full export has exactly the 15 fields plus the envelope; each export writes an audit row; formula-leading cell values are neutralised in CSV.
8. **Hidden means hidden.** RED: with the entitlement off, the OWNER of a business gets 200 from a release-register route. GREEN: not-found on every route (census-driven, so a new route without the guard fails); a business admin cannot enable it; with it on, the routes work.
9. **Erasure tombstone.** RED: after the contact is forgotten and purged, the entry still returns the contact id and the requester's contact details. GREEN: the entry remains with a hash in place of the link and blank contact and notes; the closed decision, dates and members are intact; no route resolves the hash back to a person.
10. **Halted flow.** RED: with the kill switch active for `external_referral`, a release to PARTNER_BUSINESS succeeds. GREEN: refused with the kill-switch reason; a release to THE_PERSON still works.

## 8. Open points for legal review

**Ruled 2026-12-02 (D-394), as recommended, pending counsel's confirmation:** (L1) build the log; counsel confirms which sections of the Data Protection Act are in force. (L2) log every release outside the handling team, consented ones included. (L3) one month to answer. (L4) six years; on erasure a bare entry stays without personal details. (L5) the seven grounds stand; counsel checks the local cases. (L6) the kill switch does not stop releases to the person or under a court order. (L7) keep requester name and contact for six years, readable only by register readers. (L8) entry number, recorded-by and recorded-at are shared envelope columns, not among the 15. (L9) one general form for any business (D-388). (L10) both sides log a referral: a disclosure at the sender, a receipt at the receiver.

- **L1. Local duty.** Does any Trinidad and Tobago rule in force (the Data Protection Act sections proclaimed so far, professional regulations, Ministry of Health policy) require, forbid or shape a disclosure log? Confirm the current proclamation status of the Act.
- **L2. What must be logged.** This draft logs every release outside the handling team, including those made on the person's own consent. HIPAA would exempt several. Is the wider log acceptable, or does it create a duty to produce it?
- **L3. Response period.** Which clock applies: one month (GDPR), 60 days (HIPAA), or a local or contractual period? The due date is derived from it.
- **L4. Retention and erasure.** The retention period, and whether an entry may be kept as a tombstone after the person's erasure.
- **L5. Authority list.** Are the seven values of `authorityBasis` right for Trinidad and Tobago (minors, incapacity, next of kin after death, police requests without a court order, public-health reporting)?
- **L6. Kill switch reach.** Should a halted external-referral flow also stop releases to the person or under a court order? The draft says no.
- **L7. Requester data.** The register holds the requester's name and contact. Is that proportionate, and for how long?
- **L8. The count of 15.** The entry number, recorded-by and recorded-at are treated as envelope columns shared by every register. If the owner counts them among the 15, `requesterContact` and `deliveryMethod` are the two fields to move out.
- **L9. Non-healthcare use.** For the HVAC importer the same fields serve customer-data requests. Confirm no separate rule (for example on police or tax-authority requests) needs a different form.
- **L10. Two businesses, one referral.** When Med Domain sends records to CHS, which business logs the disclosure, or both? Depends on `H1-E8-REFERRAL-DECISION` (in progress).
