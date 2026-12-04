# E3 field dispatch and bookings: one appointment record

Packet: `H1-E3-DISPATCH-BOOKING-DESIGN` (PROGRAMME-PLAN-001, phase 6, P0, size S). Status: **DRAFT for two reviews**,
2026-12-04. Written by a Claude lane child session under D-241 and the owner directive D-403. Not a ruling. Releases
no build packet. Read from `origin/main` at `d4e188f`.

Rulings used, by number:

- **D-381** (H1-Q2): engine records move to tables before the beta. (H1-Q5): a branch is a filter, not a permission
  boundary. This design's branch question is therefore **already ruled**; section 3.5 only applies it.
- **D-388**: built as a general capability configured per business; a named beta business is a fixture only.
- **D-394** (09): proof photos at a client's home are a per-business setting, off by default for the strict tier.
  (13): `continental-ops` is renamed `trade-ops`, old routes and keys kept as aliases.
- **D-395**: a healthcare business keeps contact details and service notes only.
- **D-376**, **D-377**: public listing and first-contact rules for public routes.
- **D-345**: proof levels L1 to L6.

## 1. What is built

### 1.1 The dispatch engine (early version, M156)

| Fact | Where |
|---|---|
| Mounted as `ContinentalOpsModule`; declares `DispatchQrController` and `DispatchQrService` | `apps/server/src/app.module.ts:49,195`; `apps/server/src/modules/continental-ops/continental-ops.module.ts:14-15,25,33,41` |
| Route prefix `continental-ops/businesses/:businessId/dispatch`, every route behind sign-in, business and module-scope guards | `continental-ops/dispatch-qr.controller.ts:85-86` |
| Routes: `GET board` (bookings read); `POST locations`, `crew`, `qr-campaigns`, `qr-bookings`, `jobs`, `jobs/:jobId/assign`, `jobs/:jobId/complete`, `jobs/:jobId/incomplete` (bookings write), each rate-limited | `dispatch-qr.controller.ts:93-212` |
| All records in one JSON document, `Business.metaData.dispatchQrBoard`: locations, crew, campaigns, jobs, a job counter | `dispatch-qr.service.ts:38`; `dispatch-qr.types.ts:106-113` |
| Every write locks the business row and replaces the whole document | `dispatch-qr.service.ts:704-731`; `apps/server/src/core/prisma/business-meta.ts:49-59` |
| Count caps: 50 locations, 200 crew, 200 campaigns, 2,000 jobs, 10 photos per job, 5 reschedules. No byte cap on the document | `dispatch-qr.service.ts:40-45` |
| Capacity: a daily job count per location; crew active, eligible for the location, under `maxJobsPerDay`, no overlapping slot. With no crew assigned, no overlap check | `dispatch-qr.service.ts:745-811,778` |
| Slots are free "HH:MM" strings. The location's time zone and slot length are validated and stored but never used in a calculation | `dispatch-qr.service.ts:244-276,209-217,862-867` |
| Crew are a free-text name and a role (technician, audiologist, installer, clinician, supervisor). No link to `StaffMember`, a user or a membership | `dispatch-qr.types.ts:1-6,38-47` |
| A job's `contactId` is a string that is never checked against `Contact`. No link to `Booking`, `Service`, `OrgUnit`, `CalendarEvent` or `MediaAsset`. No event and no audit call | `dispatch-qr.service.ts:1049,1112,1-15` |
| A QR campaign code is chosen by the caller (`^[A-Z0-9][A-Z0-9_-]{1,63}$`), unique per business. It is a label, not a secret | `dispatch-qr.service.ts:186-192,1015-1017` |
| "QR booking" needs a signed-in member with bookings write: there is no public booking | `dispatch-qr.controller.ts:146-148` |
| Reschedule makes a successor job linked to the original, at most 5 times | `dispatch-qr.service.ts:1343-1440` |
| Proof photo is a caller-supplied `{url, caption, sha256Hex}`; the address is checked for shape; the file is never fetched and the hash never verified | `dispatch-qr.service.ts:1236-1254,312-373` |
| Tests use a fake Prisma; the three-tenant "e2e" uses an in-memory map, not a database | `dispatch-qr.spec.ts:15-40`; `dispatch-qr-hardening.spec.ts:17-40`; `beta-ops-three-tenant-e2e.spec.ts:14-53` |
| No web file calls the dispatch routes | search of `apps/web/src` for `dispatch`, `qr-campaign`, `qr-booking`: none |

### 1.2 The v1 booking engine (live, tested on Postgres)

| Fact | Where |
|---|---|
| `Booking`: start, end, status, contact, service, optional staff, optional `orgUnitId`, invoice and deposit invoice, payment status, notes, location text, calendar event | `packages/db/prisma/schema.prisma:3857-3898` |
| No public token on a booking | same model (no such field) |
| Slots from business hours, staff availability, service duration, buffer and lead time, in the business time zone | `apps/server/src/modules/bookings/bookings.service.ts:1191-1240,278-335`; `schema.prisma:3797-3801` |
| No double booking: an advisory lock per staff member (or per service when no staff), re-check, write in one transaction | `bookings.service.ts:131-140,1342-1413` |
| Staff and org unit must belong to the business | `bookings.service.ts:1523-1542` |
| Deposit checks, withdrawal on a lost slot, forfeit | `bookings.service.ts:2144,2453,2529-2591,818-835` |
| Waitlist: add, offer, convert, expire; offered on cancellation | `booking-waitlist.service.ts:225,397,533,658`; `booking-waitlist.listener.ts:223` |
| Public routes: services, staff, slots, create (10 a minute, honeypot), the create accepts `orgUnitId` | `bookings.controller.ts:230-428` |
| The public create returns ids and invoice links, no booking token | `bookings.service.ts:2657-2665` |
| Bookings appear on the calendar through a listener | `apps/server/src/modules/calendar/listeners/bookings.listener.ts:26-57`; `calendar/projection-mappers.ts:206-224` |
| Lists and stats filter by `orgUnitId`; the web bookings page has an org-unit filter | `bookings.service.ts:490-492,1805-1813`; `apps/web/src/app/app/bookings/page.tsx:196-197,337` |

### 1.3 The records that overlap

| Model | What it has | Where |
|---|---|---|
| `OrgUnit` | name, type `BRANCH`/`DEPARTMENT`/`DIVISION`/`TEAM`/`WAREHOUSE`, address, city, country, phone, email, manager membership, parent, bookings | `schema.prisma:2283-2307` |
| `StaffMember` | name, hours, rate, skills, services, bookings, availability. **No user or membership link** | `schema.prisma:3768-3791` |
| `Warehouse` | name, address, type, capacity. No org-unit link | `schema.prisma:5820-5839` |
| `MediaAsset` | linked entity type and id, no relations. Rows are created only by the device capture service | `schema.prisma:11427-11450`; `apps/server/src/modules/device/device.service.ts:58-81` |
| `ConsentRecord` | consent ledger | `schema.prisma:11391-11406` |
| Location model | **none**: no `BusinessLocation`, `Location` or `Branch` model | search of `schema.prisma` |

### 1.4 Roles

Only OWNER, ADMIN and STAFF exist (`schema.prisma:2210`). STAFF gets bookings **write** by default
(`apps/server/src/core/authority/module-vocabulary.ts:127-134`), so every staff member can complete every dispatch
job today. No technician preset exists.

### 1.5 Journey maps

The journey maps already place E3 on `/app/bookings` and the `Booking` model, not on `continental-ops`
(`architecture/journeys/module-manifest.json:37-47`; `architecture/journeys/caribbean-hearing-solutions.journey.json:8-20`;
`architecture/journeys/med-domain.journey.json:54,69-70`).

## 2. Built, missing, built differently

- **Built:** a working field board in JSON with capacity, crew caps, campaign attribution and a reschedule loop
  (section 1.1); a v1 booking engine on tables with a race-safe slot claim, deposits, waitlist, calendar and public
  routes (1.2).
- **Missing:** a link from a dispatch job to a booking, a contact, a staff member or a branch; a public QR booking; a
  server-made campaign secret; a real proof file; time-zone-aware slots; "my jobs" for a crew member; any audit; any
  web page; any database test.
- **Built differently:** two appointment models that do not know each other. A dispatch job books time without the v1
  slot claim, so a technician can be on a v1 booking and a dispatch job at the same hour. The journey maps describe
  the v1 model; the engine uses neither.

## 3. Design

### 3.1 One appointment record: `Booking` owns the time, `DispatchJob` owns the field work

Every dispatch job **is** a booking plus field detail.

- A new `DispatchJob` row has a required, unique `bookingId`. The booking holds customer, service, start, end, lead
  staff, branch (`orgUnitId`), status, deposit and invoice. The job holds what only field work needs: job number,
  site address and access notes, crew list, completion notes, proof photos, the campaign that sourced it, and the
  reschedule chain.
- A job is created only through the bookings slot claim (`bookings.service.ts:1400-1413`). So the double-booking rule,
  the time zone, the calendar entry and the waitlist are the v1 rules, with no second copy.
- Why not widen `Booking` instead: crew lists, proof photos and reschedule chains are field-only; adding them to every
  booking widens a hot, tested model and every public projection of it (the token read in `KP2-BOOKING-TOKEN-SERVER`
  must then exclude them). A 1:1 side table keeps `Booking` as it is.
- Why not a `DispatchJob` that owns time itself: that is today's split (section 2).

Status: the job does not keep its own scheduled or done state. Booking status (`schema.prisma:43-50`) is the source;
the job adds only `fieldState` (`ASSIGNED`, `EN_ROUTE`, `ON_SITE`, `DONE`, `COULD_NOT_COMPLETE`), shown on the board.
"Done" on the job sets the booking `COMPLETED` in the same transaction.

### 3.2 Crew are staff members

- `CrewAssignment(dispatchJobId, staffMemberId, role)`, unique per job and staff member. The lead is also
  `Booking.staffId`.
- `StaffMember` gains an optional `membershipId` (unique per business, nullable). It must name a membership of the
  **same business**: the write refuses any other, and the schema test proves it. This is the only way to answer "my
  jobs" for a signed-in technician (`H1-E3-CREW-ACCESS-SERVER`). A staff member with no sign-in can still be booked.
- Crew overlap: the slot claim locks each assigned staff member's key, in sorted order, in one transaction. Today's
  "no crew, no overlap check" (`dispatch-qr.service.ts:778`) goes away: a job with no crew still takes the service-key
  lock like any v1 booking.
- The JSON role enum becomes `CrewAssignment.role`, a free label per business, not an enum (D-388: a role like
  "audiologist" is a business's setting).

### 3.3 A location is a branch `OrgUnit` (owner question OQ-E3-01)

Recommended: no new `BusinessLocation` table. A dispatch location is an `OrgUnit` of type `BRANCH`. It already has
address, phone and email, `Booking.orgUnitId` already points at it, bookings already filter by it, and the web page
already shows the filter (section 1.2). A second location model would make every branch exist twice.

Additive columns on `OrgUnit` (null for other types): `timezone`, `dailyJobCap`, `isPublic`, `publicKey` (random,
unique, for the portal), `openingHours` (JSON, validated shape). `Warehouse` may later take an optional `orgUnitId`;
no packet here needs it, so it is not cut.

### 3.4 Campaigns and public booking

- `DispatchCampaign(id, businessId, orgUnitId, serviceId, label, publicCode, capOverride, startsAt, endsAt, active)`.
  `label` is today's caller-chosen code, kept for print and reports. `publicCode` is made by the server, random, at
  least 128 bits, and is the only thing in the QR link. Unknown, inactive and expired codes answer the same not-found.
- A public QR booking is a public booking (`bookings.controller.ts:309-428` rules, rate limits and honeypot) with the
  campaign's branch and service fixed, plus a `DispatchJob` when the service is a field service, plus the campaign on
  the contact. It returns the booking token of `KP2-BOOKING-TOKEN-SERVER`, never an id.

### 3.5 Branch is a filter (D-381, H1-Q5)

Every member who can read bookings can read every branch's jobs. The board takes a branch filter; it is not a
security check. A crew member's narrower view (section 3.2) is by person, not by branch.

### 3.6 Which v1 booking rules carry over

| Rule | Carries over | How |
|---|---|---|
| Slots (hours, availability, duration, buffer, lead time, time zone) | Yes | Same slot service; the branch time zone, when set, replaces the business time zone for that branch |
| No double booking | Yes | Same slot claim, one lock per assigned staff member |
| Branch daily cap | New, kept from the JSON engine | Counted inside the same claim transaction under a per-branch-day advisory lock |
| Deposit | Yes, unchanged | Public QR bookings follow the service's deposit setting; member-created jobs take none unless the member asks |
| Waitlist | Yes, unchanged | A cancelled job frees a booking slot and the existing listener offers it |
| Calendar | Yes, for free | The bookings listener projects the booking |
| Reschedule | Yes | A reschedule moves the booking (v1 path) and appends to the job's chain; the 5-move cap stays |

### 3.7 Proof photos

`JobProofPhoto(dispatchJobId, mediaAssetId)`. Only `MediaAsset` rows of the same business, made through the uploads
path, are accepted. The server reads the stored bytes, records their hash, and removes location metadata before
storing. Viewing uses short signed links. For a strict-tier business, photos at a client's home are off unless the
business turns them on (D-394 (09)); the form says a photo may show the device or site only (D-395). The proof
packet owns these checks itself: it checks type and size on the stored bytes, and it
strips metadata before the asset is accepted.

### 3.8 Moving off the JSON store

1. Tables are added (additive migration).
2. A copy command reads `metaData.dispatchQrBoard` per business. It is idempotent: each copied row keeps the old id in
   `legacyId` (unique per business), so a second run changes nothing.
3. Locations become branch org units: matched by name **only against `BRANCH` org units of the same business**, else
   created; campaigns get a new `publicCode` (old printed
   codes are not secrets and do not carry over as links); jobs become a booking plus a job, under the slot claim. A
   job whose slot is taken, or whose `contactId` is not a contact of the business, is **not** copied and is listed in
   the copy report.
4. Crew names are matched to staff members of the same business by exact name. An unmatched name is listed, not
   created (OQ-E3-03). A name that matches two or more staff members is listed as **ambiguous** and never matched
   automatically.
5. Since no web page calls the dispatch routes (section 1.1), the store is expected to be empty in production; the
   copy runs as a dry-run report first and the owner sees the report before the real run.
6. New routes live under `trade-ops`. Per D-394 (13) the old `continental-ops` dispatch routes are kept as aliases of
   the new routes, served from the tables once the copy has run; `H1-FND-METADATA-RETIRE` removes the JSON key. Whether
   the aliases could be dropped, since no web page calls them, is left to the owner (OQ-E3-05); until ruled they stay.

## 4. Packets

These changes are applied to `PROGRAMME-PLAN-001.json` in wave V1-DOCS-P31 (2026-12-04).

| Id | Change | Scope | Definition of done | Depends on | Size |
|---|---|---|---|---|---|
| `H1-E3-DISPATCH-SCHEMA` | provisional to **firm once OQ-E3-01 and OQ-E3-02 are answered** (stays provisional until then) | Additive migration: `DispatchJob` (unique `bookingId`), `CrewAssignment`, `DispatchCampaign` (server `publicCode`), `JobProofPhoto` to `MediaAsset`, `OrgUnit` branch columns (3.3), `StaffMember.membershipId`; the copy command and dry-run report (3.8) | RED: schema test expects the tables. GREEN: tables exist; copy is idempotent on a seeded store; a job whose slot is taken is reported, not copied; migration reverses | `H1-E3-DISPATCH-BOOKING-DESIGN`, `S2-E3-DISPATCH-QR-MOBILE` | M |
| `H1-E3-DISPATCH-BOARD-SERVER` | **L cut to M**; provisional to firm | Create, assign and board read on the tables, through the bookings slot claim; branch daily cap; crew overlap per staff member; paged board by branch and day in the branch time zone; audit rows | RED (real database): two concurrent creates for the last branch slot both commit; a job with another tenant's branch, staff or contact id is accepted. GREEN: one commits, the other gets "slot taken"; foreign ids refused; a dispatch job and a v1 booking for the same technician and hour cannot both exist | `H1-E3-DISPATCH-SCHEMA`, `H1-FND-ISOLATION-HARNESS`, `H1-FND-ENGINE-AUDIT-TRAIL` | M |
| `H1-E3-DISPATCH-RESCHEDULE-SERVER` | **new** (split from the board L) | "Could not complete" with reason; reschedule moves the booking and appends to the chain; cap 5 | RED: a reschedule makes a second booking and leaves the first active. GREEN: one booking moves; history kept; sixth move refused; waitlist offered the freed slot | `H1-E3-DISPATCH-BOARD-SERVER` | S |
| `H1-E3-CREW-ACCESS-SERVER` | provisional to **firm** once `H1-FND-BETA-ROLES` is firm | As planned, keyed by `StaffMember.membershipId` | As planned | `H1-E3-DISPATCH-BOARD-SERVER`, `H1-FND-BETA-ROLES` | M |
| `H1-E3-PROOF-PHOTO-SERVER` | confirmed | As planned, plus the strict-tier off-by-default setting (D-394 (09)) | As planned, plus: with the setting off, a strict-tier completion with a photo is refused | `H1-E3-DISPATCH-BOARD-SERVER` | M |
| `H1-E3-PUBLIC-QR-BOOKING-SERVER` | confirmed; one dependency added | As planned, built on the v1 public create (3.4) | As planned | `H1-E3-DISPATCH-BOARD-SERVER`, `KP2-BOOKING-TOKEN-SERVER` | M |
| `H1-E3-DISPATCH-BOARD-WEB` | **L cut to M**; provisional to firm | Board and job sheet under `/app/bookings` (a "Field" view), not a new top-level area | As planned | `H1-E3-DISPATCH-BOARD-SERVER`, `H1-E3-DISPATCH-RESCHEDULE-SERVER`, `H1-FND-ENGINE-ENTITLEMENT-WEB` | M |
| `H1-E3-DISPATCH-SETTINGS-WEB` | **new** (split from the board L) | Branch fields (time zone, daily cap, public, hours), crew-to-staff link, campaign list | RED: route absent. GREEN: unit tests per form and refusal; a member without settings write sees read-only | `H1-E3-DISPATCH-BOARD-SERVER`, `H1-FND-ENGINE-ENTITLEMENT-WEB` | S |
| `H1-FND-METADATA-RETIRE` | one dependency added | | | adds `H1-E3-DISPATCH-RESCHEDULE-SERVER` | (unchanged) |
| `KP2-PORTAL-LOCATIONS-SERVER` | stays **provisional** until OQ-E3-01 is answered (it depends on `H1-E3-DISPATCH-SCHEMA`, which is provisional on the same question) | Locations are public branch org units with their `publicKey` (3.3) | As planned | unchanged | S |
| `MD-CLINIC-RESOURCES-SERVER` | confirmed | Rooms belong to a branch `OrgUnit` | As planned | unchanged | L |
| `H1-E3-CREW-MOBILE-WEB`, `H1-E3-PUBLIC-QR-BOOKING-WEB`, `H1-E3-KSV-DISPATCH-SERVER`, `KP2-BOOKING-TOKEN-SERVER`, `KP2-IA-DESIGN`, `MD-PARTY-ROLES-DESIGN` | confirmed, no change | | | | |

Net: two L packets become four packets (M + S, M + S). Points 6 become 6: no change in total, smaller reviews.

## 5. Owner questions

| Id | Question | Recommended default |
|---|---|---|
| OQ-E3-01 | Is a location a branch `OrgUnit` (with added fields) or a new `BusinessLocation` table? | Branch `OrgUnit`: it already exists, bookings already point at it and filter by it. |
| OQ-E3-02 | May a staff member be linked to one sign-in (membership) so a technician sees "my jobs"? | Yes, optional, at most one staff member per membership per business. |
| OQ-E3-03 | During the copy, a crew name that matches no staff member: create a staff member (uses a plan seat) or list it for the owner? | List it; create nothing. The owner links or adds staff by hand. |
| OQ-E3-04 | Branch capacity: keep today's daily job count per branch, or a count per slot? | Daily count per branch, as today; per-slot capacity is what staff availability already gives. |
| OQ-E3-05 | D-394 (13) keeps old `continental-ops` routes as aliases. The dispatch routes have no web callers. Drop their aliases? | No: keep them, as D-394 (13) says, until the owner rules otherwise. |

The branch-as-permission question in this packet's definition of done is already ruled (D-381, H1-Q5: a filter). No
new question is needed for it.
