# RND-CONTACT-EDIT-DOOR: "Not able to edit a contact"

Gap R&D record under D-398 (method: `docs/reconstruction/rnd/README.md`). Follow-up **FU-CONTACT-EDIT-DOOR**.
Read on 2026-12-04 against `origin/main` `08a9dfc23` (PR #472). Line numbers are on that commit. The evidence in
section 1 was reproduced on the full stack (production `next build`, the built API, Postgres, Redis, a fresh tenant
made the way the journey harness makes one, Playwright Chromium at 1440x900 and 375x812) by the investigation that
preceded this record; the server rows in 1.4 were re-read in the code for this record. No production system was
touched and no provider traffic was sent.

## 0. Summary

The owner reported "Not able to edit a contact". The server's update route works. The web has three defects:

1. **No Edit on the customer's page.** `/app/crm/contacts/<id>` is where every default click lands (Focus view,
   Table view, Cmd+K, Today, invoices, bookings, projects), and it offers a status dropdown and nothing else. Edit
   exists only in the List and Pipeline views' side panel.
2. **A refused save says "Contact updated".** A duplicate phone or email (409), an email the server refuses (400),
   a stored legacy status resent (400) or a permission refusal (403) closes the form with a success toast and
   changes nothing.
3. **The page's status dropdown saves, and the header keeps the old status**, so the one edit the page offers looks
   like it failed.

Under the second defect sit five payload faults (section 1.4): an emptied field is not sent, defaults the user never
chose are written, the WhatsApp number is filled from the old phone, an unchanged status is resent, and the web's
email check is looser than the server's.

Recommendation (section 6): one web packet, FU-CONTACT-EDIT-DOOR. One module holds the field mapping, the changed-
fields payload and the submit for an edit; the side panel and a new Edit control in the page header both use it. No
server change.

## 1. Evidence

### 1.1 The page has no Edit control

- `apps/web/src/app/app/crm/contacts/[contactId]/contact-header.tsx:60-180` renders name, status menu, email, phone
  and tags as text. `layout.tsx:19-29` has nine tabs, none of them an edit form. `overview/page.tsx` is read-only.
- Browser, both widths: Customers (default Focus view) -> click a card -> `/app/crm/contacts/<id>/overview`; no
  button or link whose text, title or aria-label matches /edit/ on any of the seven tabs checked.
- The only `ContactForm` mount is `pipeline/pipeline-tab-content.tsx:420-433`, opened by `handleEditContact`
  (`pipeline/hooks/use-contact-actions.ts:324-378`) from the List and Pipeline views' panel.
- Who it affects: every member, on both widths. The state dates from 2026-11-25 to 11-30, when Focus cards, Table
  rows and favourites were made to open the page; before that a Focus click opened nothing.

### 1.2 A refused save looks like success

- `apiPatch` never throws: it answers `{ data: null, error, status, rawError }` (`apps/web/src/lib/api.ts:347-365`).
- The edit branch awaits it, ignores the answer, closes the form and toasts (`use-contact-actions.ts:165-173`).
  The create branch a few lines below reads the answer with `showRefusal` (BUG-009, repaired 2026-11-24).
- Browser: a phone another contact holds -> `PATCH` 409 `{"code":"contact_phone_taken", ...}`; toast "Contact
  updated"; form closed; the row unchanged. `cara@shop.c` -> 400 `["email must be an email"]`; same false success.
- The same shape, an awaited `updateContact` inside `try/catch` with the answer unread, is in the panel's status
  change (`use-contact-actions.ts:295-311`) and the kanban's drag and keyboard moves
  (`pipeline/pipeline-kanban.tsx:292-376`): a refused move stays moved on screen and is announced as done.

### 1.3 The header does not refresh

- `contact-header.tsx:76-94` PATCHes `{ status }`, gets 200, toasts "Status updated to Prospect", and never calls
  the detail context's `refresh()` (`contact-detail-context.tsx:29`). The button still reads "Lead".
- `refresh()` itself sets `loading` to true (`contact-detail-context.tsx:33`), which swaps the header for a
  skeleton while it reloads: usable, but it would flash on every status pick.

### 1.4 Payload faults on edit

| | Web today | Server (`dto/update-contact.dto.ts`, `crm.service.ts:1276-1380`) | Outcome |
|---|---|---|---|
| a | An emptied text field is `value \|\| undefined`, so the key is omitted (`use-contact-actions.ts:141-160`); `updateContact` also turns an empty email or phone into `undefined` (`lib/client.ts:2130-2136`) | `@IsOptional()` admits `null`; `trimOptional(null)` is `null`, written as a clear. Two exceptions below | 200, "Contact updated", the old value is still stored |
| b | `country` and `preferredChannel` are defaulted to `Trinidad` and `WhatsApp` when the contact has none (`use-contact-actions.ts:349-354`) and sent | stored | written by the first edit of anything |
| c | The form fills the WhatsApp number from the phone whenever it is empty (`contact-form.tsx:199-206`), which on edit happens on mount, from the stored phone | stored | changing the phone of a contact with no WhatsApp number saves the **old** phone as its WhatsApp number |
| d | The stored status is resent on every full-form save | `@IsIn(LEAD, PROSPECT, CLIENT, LOST)`; rows still holding `CUSTOMER`, `DORMANT` or a lowercase spelling exist (`crm.constants.ts:12-49`) | 400 on every save of such a contact, whatever was edited |
| e | `^[^\s@]+@[^\s@]+\.[^\s@]+$` (`lib/validators.ts:1-5`) | `@IsEmail()` (validator.js `isEmail`, defaults) | `cara@shop.c` passes the form and is refused by the server |

What the server does with an emptied field, read from the DTO and the service:

- `null` clears: email, phone, WhatsApp number, last name, display name, company, job title, department, industry,
  the address fields, country, timezone, language, preferred channel, lifecycle stage, segment, second email and
  phone, age group, relationship type, priority.
- An empty string is refused for `email` and `secondaryEmail` (`@IsEmail()` runs on `""`), so `null` is the value
  to send, not `""`.
- `source`: `input.source ?? undefined`, so `null` leaves it unchanged; `""` is stored as an empty string.
- `notesInternal`: the DTO's `sanitize` turns `""` into `null`, and the service writes
  `sanitize(input.notesInternal ?? null) ?? undefined`, which is "unchanged" for both. **The internal note cannot
  be emptied through this route at all.**
- `custom` is written whole when sent. The edit form lists every key of `custom` as a text field and writes the
  list back as strings, so a non-text entry (the `relationshipHealthOverride` object the service stamps,
  `crm.service.ts:1318-1336`) comes back as the string `[object Object]`.

## 2. Root cause

- The page and the panel were built by different packets. Journey C4 made the page the single destination of every
  link to a customer without asking what the page must be able to do; no journey step edits a customer from it
  (`e2e/journeys/c-customer.spec.ts` C1-C8), and `release0-live.spec.ts:309-332` edits through `?view=list` with
  the comment "the default focus view has no edit door".
- The api clients answer a refusal as a value. Every `await write(); toast.success()` inside `try/catch` is a false
  success waiting for a refusal. The failure kit (`lib/failure-kit.ts`) is the answer; it was applied to the create
  door and not to the edit door beside it. No web test fed the edit door a refusal.
- The edit payload was built as a copy of the create payload: "send everything the form holds" is right for a
  create and wrong for an edit, where the form holds defaults and derived values the user never chose.

## 3. Prior art inside the repo

- `lib/failure-kit.ts`: `showRefusal(res, { what })` shows one refusal toast in the server's words (and "Ask the
  owner for access." for a module scope refusal) and tells the caller to keep its form open. The create door uses
  it (`use-contact-actions.ts:180`).
- `ContactForm` (`components/contacts/contact-form.tsx`) already keeps what was typed when `onSubmit` answers
  `false`, portals itself to the body, and is a bottom sheet under the mobile breakpoint.
- `ContactDetailProvider.refresh()` re-reads the customer for the header and every tab.
- Scope on the client: no contact write control anywhere asks whether the member has `crm` write
  (`use-contacts-pipeline.ts:191` always passes `onEdit`; the only client-side scope check on these screens is
  `useOffersQuote`, for `revenue`). The server's `ModuleScopeGuard` is the authority.

## 4. Prior art outside the repo

- HTTP PATCH as a partial update: RFC 5789 (a PATCH carries the changes, not the whole resource), and RFC 7396
  (JSON Merge Patch: a member set to `null` removes the value, an absent member leaves it alone). The server's DTO
  already reads `null` and absent that way.
- Error messages that say what happened and what to do, in the user's words: WCAG 2.2 SC 3.3.1 (Error
  Identification) and SC 3.3.3 (Error Suggestion).
- Touch targets of at least 44 by 44 CSS pixels: WCAG 2.2 SC 2.5.5 (the form's own buttons already follow it).

## 5. Options

- **A. Give the page its own small edit form** (name, email, phone, tags). Cheap to build, but a second mapping
  and a second submit that will drift from the panel's, and it leaves the panel's payload faults in place.
- **B. Send the member from the page to the List view with the panel open.** No new form, but it leaves the page,
  loses the tab, and the panel still says "updated" on a refusal.
- **C. One edit module, two doors.** Extract the mapping (contact -> form values), the payload (form values ->
  changed fields) and the submit (send, read the answer, say the refusal) into one module; the panel and a new
  Edit control in the page header both call it. The payload is the difference between what the form opened with
  and what it holds at Save, which settles 1.4 a-d in one rule.
- **Server side of (d)**: accept legacy status spellings on write, or migrate the rows. Not needed once the web
  stops resending an unchanged status; a member who picks a new status for such a contact sends a valid one.

## 6. Recommendation: option C, web only

Packet **FU-CONTACT-EDIT-DOOR** (web, M). Tests first for each part.

1. **The door.** `components/contacts/contact-edit.ts` holds `openContactEdit(contact, customFieldValues)` (the
   form values and what the edit started from), `contactUpdateOf(edit, formData, typedValues)` (the changed
   fields), `saveContactEdit(...)` and `saveContactStatus(...)`. `use-contact-actions.ts` and
   `contact-header.tsx` use them; the create payload moves to the same module so the panel keeps one mapping. The
   header gets an Edit button (always labelled, 44px tall under the `md` breakpoint) that opens `ContactForm`.
   After a save, and after a status pick, the header calls `refresh()`; `refresh()` re-reads without swapping a
   loaded customer for the skeleton.
   RED: `contacts/[contactId]/__tests__/contact-edit.test.tsx` - the real provider, header and form with a mocked
   client: an Edit button exists; Save calls `updateContact` once with the id and only the changed fields; the
   header shows the new name; after a status pick the header shows the new status.
2. **Refusals.** Every edit path reads the answer: the full form (panel, kanban modal, page), the header status
   menu, the panel's status change, the kanban's drag and keyboard moves. A refusal goes through `showRefusal`,
   the create door's pattern, with the reason in plain words for the cases a member can act on: a phone or an
   email another customer has (409 `contact_phone_taken` / `contact_email_taken`), an email the server does not
   accept (400), no permission (403: the failure kit's words for a module scope refusal, the server's own for any
   other), and the server's words or the kit's fallback for anything else. No success toast; the form stays open
   with what was typed; a refused status move is put back.
   RED: `pipeline/__tests__/edit-contact-refusal.test.tsx` with `updateContact` answering 409, 400 and 403, and
   `contacts/[contactId]/__tests__/contact-edit-refusal.test.tsx` for the page's door and status menu.
3. **Payload.** Only changed fields are sent. A field emptied is sent as `null` (`source` as `""`); the
   `updateContact` client lets `null` through for email and phone. The mapping no longer invents `country` or
   `preferredChannel`; the form offers "Not set" for the channel on edit and does not fill the WhatsApp number on
   edit. `custom` is sent only when a social link, referral, next interaction or custom field changed, and keeps
   the entries the form cannot show. Nothing changed means nothing is sent. `validateEmail` follows validator.js
   `isEmail` defaults for unquoted addresses (length limits, dot placement, host labels, a top-level domain of two
   or more letters).
   RED: `components/contacts/__tests__/contact-edit-payload.test.tsx` (a-d on the module, b and c also on the
   form) and
   `lib/__tests__/validators-email.test.ts` (e: a table checked once against validator.js 13.15.26).

Proof level: unit (vitest), then the full stack in a real browser at both widths.

Rulings respected: failures are loud and kind (the failure kit); the server stays the authority for validation and
scope; no production, no provider traffic.

## 7. Guard

- The two RED files of parts 1 and 2 stay as regression tests: an edit door on the page, and a refusal on every
  full-form edit path.
- Proposed journey steps (not built here; journey C is another packet's file): from the default Customers view
  open a customer, Edit, change the name, Save, reload, the name persists; then give the customer a phone another
  customer holds and expect the refusal and the form still open.
- The class "awaited write, answer unread, success toast" is wider than contacts; a census of
  `await <write>(...)` followed by `toast.success` with no read of the answer would list the rest. Not built here.

## 8. Limits

- The internal note cannot be emptied (section 1.4): the service treats an empty note as "unchanged" (checked on
  the built API: `PATCH { notesInternal: null }` and `{ notesInternal: "" }` both answer 200 with the note still
  stored). The web sends `null` for an emptied note, as for every other field; when the answer still holds the
  note it says "The internal note could not be emptied. Everything else was saved." instead of letting "Contact
  updated" cover it. Fixing it is one line in `crm.service.ts`, outside this packet's allowed scope (the server
  route is not to be changed).
- No client-side `crm` write check is added, because none exists for any contact write control. A member without
  `crm` write sees Edit and is told on Save that the action needs crm write access and to ask the owner.
- A contact whose stored status is a legacy spelling is editable again, because the status is no longer resent.
  The status buttons in the form show none selected for it; picking one sends a valid status.
- The email check is the web's reading of validator.js, not the library: a quoted local part (`"a b"@d.com`) is
  accepted by the server and refused by the form. A mismatch the other way is still caught as a refusal (part 2).
- The create door's WhatsApp auto-fill is unchanged.
- Typed custom field values are sent only when changed; the server's write of them is best-effort (it logs and
  continues on failure, `crm.service.ts:1500-1504`), which this packet does not change.

## 9. Found while proving it: the form was invisible on a phone

The browser proof at 375x812 showed the contact form open (focus trapped, fields fillable by automation) and not
visible: its sheet stayed at `opacity: 0`, `transform: matrix(0.95, 0, 0, 0.95, 0, 0)` two seconds after opening,
from the page's Edit and from the list panel's Edit alike, so it predates this packet and affects Add contact's
full form too. Cause: `useIsMobile` answers false on the first render and true after its effect; the sheet mounts
from the desktop `initial` (`scale 0.95, opacity 0`) and its phone `animate` was only `{ y: 0 }`
(`contact-form.tsx:346-348`), so nothing raised the opacity. Fixed in this packet by naming `y`, `scale` and
`opacity` in the target; after: `opacity: 1`, `transform: none`, the sheet inside the viewport. The earlier
investigation's "works at 375" was measured by automation, which fills an element at opacity 0.
`components/ui/record-detail-drawer.tsx:198-200` switches `initial` on the same hook but animates one property on
each side (`x` or `y`); it was not examined here.

## 10. Owner question

None blocking. For the record: should the internal note be clearable (a one-line server change), and should rows
holding a legacy status be migrated? Recommended default: yes to both, as separate small packets.

## 11. Hardening round: the keys the server keeps in `Contact.custom`

`custom` is one JSON column, written whole by the update route. Found by reading `apps/server/src` for reads and
writes of `custom.<key>`, `custom?.<key>` and objects spread into `custom` (tests and DTOs left out). The edit form
never offers these as free fields, writes them back untouched whenever it sends `custom`, and refuses a free field
that takes one of their names (`SERVER_OWNED_CUSTOM_KEYS` in `components/contacts/contact-edit.ts`).

| Key | Where | Server |
| --- | --- | --- |
| `isFavorite` | `modules/crm/crm-stats.service.ts`, `modules/crm/crm-ai.service.ts` | writes and reads (`=== true`) |
| `enrichment` | `modules/crm/enrichment/*`, `modules/ai/flow-orchestrator.service.ts` | writes and reads |
| `relationshipHealthOverride` | `modules/crm/crm-relationship-health.service.ts`, `modules/crm/crm.service.ts` | writes and reads |
| `leadScore` | `modules/flow/flow.service.ts`, `modules/flow/cross-module-agent.service.ts` | reads only; no writer found |
| `birthday` | `modules/momentum/client-momentum.service.ts`, `modules/momentum/momentum-ai.service.ts` | reads only; no writer found |
| `referralCode` | `modules/identity/identity.service.ts` | writes and reads |
| `referralSourceId` | `modules/conversion/referral-reward.service.ts` | reads only (also as a JSON path filter); no writer found |
| `referralRewardEarned`, `referralRewardAmount`, `referralRewardBalance`, `referralRewardsEarned`, `referralRewardInvoiceId`, `referralRewardReferrerId`, `referralRewardReferrerAmount` | `modules/conversion/referral-reward.service.ts` | writes and reads |
| `leadMagnetSource`, `leadMagnetConvertedAt` | `modules/conversion/lead-magnet.service.ts` | writes |
| `salesRepId` | `modules/conversion/sales-team.service.ts` | writes and reads |
| `firstSource`, `utmMedium`, `utmCampaign`, `firstReferrer`, `firstLandingPath` | `modules/public-events/public-events.service.ts`, `public-events.ingest.service.ts` | writes |
| `externalFormId`, `submissionId` | `modules/connect/connector-form-mapping.service.ts`, `modules/connect/connect.controller.ts` | writes |
| `googleFormId`, `googleFormResponseId` | `modules/connect/google-forms-mapping.service.ts` | writes |

Any other entry that is not text, a number or a boolean (an object, a list, null) is kept the same way; text,
number and boolean entries outside this list are the member's free fields, and an untouched one goes back with the
value and type it had.

Limit to know: `birthday`, `leadScore` and `referralSourceId` are read by the server and written by nothing found
in it. Before this round a member could type them as free fields in this form; now they cannot, so the form is no
longer a way to set a birthday. A stored one is kept. Whether the birthday should be a proper field is an owner
question (section 13). The list is by reading, at the merge base of this round; a key added to the server later is
not on it until someone adds it, and a per-key merge on the server would remove the need for the list.

## 12. Hardening round: what changed

1. WhatsApp follows the phone when they were the same number (compared by `samePhoneSpelling`, now in
   `lib/phone-spelling.ts`): a changed phone sends the same value as `whatsappNumber`, an emptied phone empties it,
   and the form says "WhatsApp number will change too" under the phone. A WhatsApp number that differed, or that
   the member typed, is left alone.
2. `custom`: section 11.
3. A refused save says why inside the form as well as in the toast: an alert beside Save, and for a phone or email
   another customer holds, or an email the server calls invalid, the field is marked invalid with its own words and
   brought into view. The mark goes when the member types in the field.
4. The board's refused moves (drag, keyboard, each one's Undo) are held by tests; no code change was needed.
5. A stored email the web check would refuse no longer blocks other edits. Two causes: the form's check ran on an
   unchanged email, and the browser's own check on a `type="email"` box refused the whole form. On an edit the
   email boxes are text boxes with the email keyboard, and the check runs on an email the member changed. The
   three link boxes are still `type="url"`: a stored link the browser does not take as a URL would block a save the
   same way. Not changed here.
6. The customer's page reads again when the selected business changes (this tab or another), and a re-read
   answered not found or no access takes the customer off the screen. Listening for the business change was
   needed for the clearing to be reachable: a save after a switch is refused, and a refused save reads nothing.
7. After a save the page and the Customers panel show the customer the server answered with at once, and the form
   stays up until the customer has been read again, so Edit never opens on values from before the save.
8. New test files use reserved email domains and invented names.
9. A vitest case holds the phone-width fix of section 9 by the rule that makes it right (the sheet's last target
   names every property it started with); jsdom does not run the animation, so the browser proof stays the check
   that it is seen.

## 13. Owner questions after the hardening round

None blocking. Should a customer's birthday be a proper field of the form (the reminders read `custom.birthday`
and nothing in the product writes it)? Recommended default: yes, as its own small packet.
