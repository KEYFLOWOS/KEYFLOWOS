# RND-B-TRUTHFUL-UI: the UI says only what is true

Gap R&D record under D-398 (`rnd/README.md`). Cluster `RND-B-TRUTHFUL-UI`. Read from `origin/main` at `dd6fdb05a` on
2026-12-02, plus three branches in review: `pkt/V1-PLAN-TABLE-WEB` at `f39c1429c`, `pkt/V1-FU-REMINDER-HONESTY-WEB` at
`d034c54d3` and `pkt/V1-W11-WEB-INVENTORY-REFUSALS` at `d380cb160`. Read-only: no code was changed. Line numbers are on
`origin/main` unless a branch is named.

Follow-ups in the cluster: FU-L-007, FU-L-012, FU-L-046, FU-L-050, FU-L-071, FU-L-073, FU-L-074, FU-L-075, FU-L-077,
FU-L-085, FU-L-086. FU-L-036 (PLAN-TABLE-WEB) and FU-L-048 (FU-REMINDER-HONESTY-WEB) were already in progress and are
read as context. The record also covers the wider class: every place in `apps/web` where the screen claims a result the
server did not give, or a feature the product does not have.

## 1. Summary

- **Three kinds of untrue UI, one cause.** The cluster's gaps fall into three kinds:
  - **Outcome claims.** A success is said without reading the answer: "Reminder sent" when nothing was emailed, "Reminder
    queued" when nothing is queued, "Quote deleted" on a refused delete, a card marked executed after a failed request.
  - **Capability claims.** Copy names a feature the product does not have, or has switched off: "on autopilot", "Full
    Autopilot", "AI Assistant: drafts replies" while KEY is off, "You both get 50 AI credits", custom domains "available
    on the KeyFlow plan".
  - **Internal words.** A screen shows a raw key (`crm_analysis`) or a cause it cannot know (a 503 said as "the email
    service didn't answer").

  The common root cause is that the words are written at the call site, by hand, from what the author expected the
  server to do. They are not derived from the answer or from the switch that decides the truth. The repo already has the
  right derivations (the failure kit, the reminder `delivered` flag, the plan table, the claim classes, `useKeyEnabled`).
  But each is adopted file by file, by the packet that touches the file. No census covers the whole tree, so the class
  keeps coming back (section 4).
- **Measured on main (section 9).** A prototype AST census over the 1,463 non-test `.ts`/`.tsx` files of
  `apps/web/src` finds:
  - **T1, answer thrown away, then success said:** 70 sites in 31 files. 59 of them are in files a route reaches.
  - **T2, success said inside a `catch`:** 1 site (FU-L-050).
  - **T3, capability claims in copy:** 49 sites in 26 files. 33 remain on PLAN-TABLE-WEB.
  - **T4, success toasts that claim a send, queue, delivery or execution:** 46. Reported for classification, not failed.
  - **T5, refusals said with a raw `toast.error(error)` instead of the kit:** 463. Report only.
- **A third of the named sites are dead code.** An import-graph walk from the 400 route entry files reaches 1,200 of the
  2,032 web files. These are reached by no route:
  - `KeySuggestionCards` (FU-L-050): exported by `components/key/index.ts`, imported by nothing;
  - `money-action-cards.tsx` (FU-L-048's "Reminders sent to N clients");
  - `revenue-actions-tab.tsx` (FU-L-071's "Reminder queued");
  - `use-pipeline-actions.ts` (FU-L-071's first item);
  - `invoices-panel.tsx`, through `billing-panel.tsx` and `finance-pipeline.tsx`, which are themselves unreachable
    (FU-L-071's composer item, four sites);
  - every component under `app/app/control-tower/components/`, because `control-tower/page.tsx` only redirects.

  Dead code that fakes success is still a defect under D-331 (3): it is one import away from a screen, and its tests read
  as proof. Deleting it is cheaper and safer than repairing it.
- **The live outcome gaps are wider than the follow-ups name.**
  - The invoice page and the invoices list send their "Send reminder" through the general email composer
    (`invoices/[id]/page.tsx:505-519`, `invoices/page.tsx:433`). That path posts a plain email to `gmail/messages/send`
    (`compose-modal.tsx:396-416`). It never reaches the reminder route, so there is no pay link, no status gate and no
    reminder on the timeline. It still says "Reminder sent".
  - The KEY Action Queue's "Reminder queued" for a stale quote (`action-queue.tsx:155`) calls the quote follow-up route.
    That route only stamps `lastFollowUpAt` and logs `quote.follow_up_sent` (`commerce.service.ts:3038-3066`): nothing is
    queued or sent.
  - New in this record: "Quote deleted" on a refused delete (`quotes-panel.tsx:658-660`).
  - New in this record: "Invoice created and sent!" after a status change whose answer is discarded
    (`invoices/new/page.tsx:164-166`).
  - New in this record: "Custom domain saved" for an empty field that clears nothing (section 3, FU-L-075).
- **The capability claims are wider than the follow-ups name.**
  - Custom domains do not work at all. The domain is stored in the business's storefront metadata
    (`site.service.ts`, `updateStorefrontConfig`), but nothing serves a store by host name: `apps/web/src/middleware.ts`
    and the server have no host lookup. The panel nonetheless gives DNS instructions and says the feature comes with a
    plan.
  - The referral page promises "You both get 50 AI credits". No code grants them: `GET identity/referral` returns a code,
    a link and a count, and sign-up records only the referrer (`identity.service.ts:1835-1857`).
- **Two follow-ups are already met on a branch, and two belong on in-review branches.**
  - FU-L-073 (upgrade modal and prompt) is fixed on PLAN-TABLE-WEB round 2 (`f39c1429c`,
    `upgrade-modal-plan-table.test.tsx`). It closes when that branch merges.
  - FU-L-046 (inventory adjust) and FU-L-077 (AR queue skips PAID) are defects in the in-review branches themselves
    (W11-WEB-INVENTORY-REFUSALS and FU-REMINDER-HONESTY-WEB). Under D-331 (1) they are fixed in those branches before
    they merge, not after.
- **FU-L-007 is a test-truth item, not a UI item.** Two server specs restore fake timers only at the end of a test body
  (`key-cortex-interoception.service.spec.ts:106-122`, `key-cortex.controller.spec.ts:132-139`). A failing assertion
  leaves the fake clock on for the rest of the file. `test/unit.setup.js:22-29` works around this for its own yield but
  resets nothing. It shares the cluster's principle (no false green), so it is kept here as one XS packet.

## 2. Inventory

### 2.1 Hand-verified gaps

Risk classes:
- **Fake success:** the screen says an action happened when the server refused it or did something else.
- **Overclaim:** the words claim more than the server did, such as "sent" for "logged".
- **Feature claim:** copy promises a feature the product lacks or has switched off.
- **Internal words:** a raw key or an unknown cause is shown.
- **Test truth:** a test can pass or fail for a reason other than what it checks.

Reach: **live** means reachable from a route by static imports; **dead** means no route reaches it (section 9).

| # | Where | What the UI says / does | What is true | Class | Reach | Status |
|---|---|---|---|---|---|---|
| O1 | `invoices/[id]/page.tsx:505-519`, `invoices/page.tsx:433` | "Reminder sent" after the composer posts a plain email | the reminder route never runs: no pay link, no status gate, no reminder event | Overclaim | live | Open (FU-L-071) |
| O2 | `components/ai/action-queue.tsx:141-160` | "Reminder queued" on approving a stale-quote card | the follow-up route only logs; nothing is queued or sent | Overclaim | live | Open (new) |
| O3 | `financial-flow/page.tsx:161-180` | "The reminder was sent" on `delivered: false`; the item is cleared | nothing was emailed | Overclaim | live | Fixed on FU-REMINDER-HONESTY-WEB (`:250-261`) |
| O4 | `financial-flow/page.tsx:182,192` (branch) | a queue item recorded PAID is never re-read, so it shows "No reminder: this invoice is PAID" | a refund reopens PAID to SENT (`invoice-workflow.service.ts:175,421-423`; D-14, D-102) | Overclaim | live (branch) | Open (FU-L-077), in the branch |
| O5 | `finance/hooks/use-pipeline-actions.ts:331-344` | "Reminder sent" on any non-error answer | `delivered` is not read | Overclaim | dead | Open (FU-L-071) |
| O6 | `commerce/components/revenue-actions-tab.tsx:169` | "Reminder queued" when `delivered` is false | nothing is queued | Overclaim | dead | Open (FU-L-071) |
| O7 | `commerce/invoices/invoices-panel.tsx:1019,1148,1243,1323` | composer "Reminder sent" (as O1) | as O1 | Overclaim | dead | Open (FU-L-071) |
| O8 | `money/components/money-action-cards.tsx:48-64` | "Reminders sent to N clients" after `Promise.all` of answers it never reads | refusals and `delivered: false` are counted as sent | Fake success | dead | Fixed on FU-REMINDER-HONESTY-WEB |
| O9 | `money-action-cards.tsx:66-81` | "Follow-ups sent for N quotes" | answers unread; the route sends nothing | Fake success | dead | Open (new), not touched by the branch |
| O10 | `components/key/KeySuggestionCards.tsx:183-218` | "Do it" marks the card executed on any failure ("Mark as executed anyway for UX") | the body has neither `command` nor `module`+`action`, so POST execute answers 400 (`key-cortex.controller.ts:2452-2454`) | Fake success | dead | Open (FU-L-050) |
| O11 | `control-tower/components/do-it-for-me-panel.tsx:80-121` | "Action executed for <contact>", "All actions executed" with the answer unread | KEY dispatch is refused while KEY is off (D-294) | Fake success | dead | Open (new) |
| O12 | `commerce/quotes/quotes-panel.tsx:656-660` | "Quote deleted" and the row removed, answer unread | a refused delete stays | Fake success | live | Open (new; T1 class) |
| O13 | `commerce/invoices/new/page.tsx:163-166` | "Invoice created and sent!" after `updateInvoiceStatus(id, "SENT")`, answer unread | the status change may be refused, and a status change is not a send | Fake success, Overclaim | live | Open (new; T1 class) |
| O14 | `store/components/custom-domain-panel.tsx:24-36` | "Custom domain saved" after the field is emptied | `customDomain: cleaned \|\| undefined` is dropped by `JSON.stringify`, the server merge changes nothing, and the old domain stays | Fake success | live | Open (new; part of FU-L-075) |
| O15 | `components/finance/send-accountant-export-modal.tsx:39-40,57-59` | a 503 is said as "the email service didn't answer" | a 503 here comes from whatever sits in front of the API; the route answers 400 or 500 itself (`finance.controller.ts:1478-1526`) | Internal words (claimed cause) | live | Open (FU-L-012) |
| O16 | same file `:145-190` | after a refused send, focus stays on the dialog container. While a send is in flight nothing closes the box, and `apiPost` has no timeout | a hung request locks the box open | UX honesty | live | Open (FU-L-012) |
| O17 | `marketplace/components/inventory-command-center.tsx:339-363` (branch) | a refused adjustment is a raw `toast.error(error)`, while transfer uses `showRefusal` | for a missing scope the kit adds "ask the owner"; the raw toast does not, and does not share `REFUSAL_TOAST_ID` | Internal words | live (branch) | Open (FU-L-046), in the branch |
| F1 | `settings/invite/page.tsx:52` | share text "run my business on autopilot" | D-161, D-337: no autopilot | Feature claim | live | Open (FU-L-074) |
| F2 | `settings/invite/page.tsx:148` | "You both get 50 AI credits when they complete onboarding." | no grant exists (`identity.controller.ts:1420-1435`, `identity.service.ts:1835-1857`) | Feature claim | live | Open (new; in FU-L-074) |
| F3 | `app/directory/page.tsx:374` (public) | "Your business, on autopilot." | the claim classes list this exact phrase (`claim-classes.test.tsx`) | Feature claim | live | Open (FU-L-074) |
| F4 | `settings/ai-control/page.tsx:55-62` | an autonomy mode "Full Autopilot: KEY operates autonomously within authority grants" | D-387 J5: no unattended action before Stage 5; the beta is confirm-only and starts with KEY off (J4) | Feature claim | live | Open (FU-L-074) |
| F5 | `ai-control/page.tsx:227,434`; `automations/page.tsx:34`; `contacts/autopilot-actions.tsx:418,458,581`; `contacts/autopilot-settings.tsx:138,162,230`; `components/ai/autopilot-rules-settings.tsx:110`; `key/page.tsx:526`; `key-autonomy/components/reflex-panel.tsx:100` | tabs, panels and headings named "Autopilot" | D-337 renames the feature everywhere user-facing; D-161 drops autopilot | Feature claim | live | Open (FU-L-074) |
| F6 | `store/components/custom-domain-panel.tsx:74-99`; `presence/pages/page.tsx:692` | DNS instructions, "Custom domains are available on the KeyFlow plan" | no plan has it (plan table), and no code serves a domain | Feature claim | live | Open (FU-L-075, wider) |
| F7 | `auth/login/login-form.tsx:99-100`, `auth/signup/page.tsx:75-76` | "AI Assistant: Drafts replies and suggests next steps", "Smart Analytics" | KEY is off for the beta (D-387 J4, D-294); the reports line is true, "Smart" is decoration | Feature claim | live | Open (FU-L-085); the auth spec pins the copy (`auth-approved-copy.ts:125,163`, `auth-pages-cases.tsx:759-775`) |
| F8 | `components/ui/upgrade-modal.tsx:27-42`, `upgrade-prompt.tsx` | priority support, custom branding, white-label, API access, advanced analytics | not in the plan table | Feature claim | live | Fixed on PLAN-TABLE-WEB `f39c1429c` (FU-L-073) |
| F9 | `pricing/page.tsx:42-63`, `settings/business/billing-tab.tsx:135-142`, `plan-comparison.tsx` | autopilot, unlimited AI, all AI features | D-160, D-161 | Feature claim | live | Fixed on PLAN-TABLE-WEB (FU-L-036) |
| F10 | `profile/components/readiness-tab.tsx:82,123`, `plan-comparison.tsx:82`, `components/ai/ai-preferences-panel.tsx:290`, `contacts/ai-copilot.tsx:96`, `lib/walkthrough-definitions.ts:82`, `keyflowos-store-drawer.tsx:96`, `settings/team/page.tsx:95` | "copilot" copy | the same promise under another name while KEY is off | Feature claim | mixed | Open (new; T3 class) |
| L1 | `settings/business/billing-tab.tsx:146-155,611,1040,1062` | AI usage and AI History show `featureLabels[key] \|\| key` | 8 labels on main (7 on PLAN-TABLE-WEB) against 51 keys in `AI_CREDIT_COSTS` (`subscriptions/plans.ts:38`) | Internal words | live | Open (FU-L-086) |
| X1 | `apps/server/src/modules/key-cortex/key-cortex-interoception.service.spec.ts:106-122`, `key-cortex.controller.spec.ts:132-139` | `vi.useRealTimers()` only at the end of the test body | a failed assertion leaves fake timers on for the following tests | Test truth | n/a | Open (FU-L-007) |

Counts: fake success 7 (O8 to O14; 4 live), overclaim 7 (O1 to O7; 3 live, 1 fixed on a branch), feature claim 10 rows
(F1 to F10; 2 fixed on PLAN-TABLE-WEB), internal words 3 (O15, O17, L1), UX honesty 1, test truth 1.

Related, outside this cluster (server lane):
- The reminder route logs `invoice.payment_reminder_sent` and emits the event of that name whether or not anything was
  delivered (`commerce.service.ts:5207,5221`).
- The quote follow-up logs `quote.follow_up_sent` while sending nothing (`:3064`).

Timelines and KEY read these names, so the server's own record overclaims too. The fix is to add `delivered` to the
event data, or to use a `..._logged` type when nothing went out. That belongs with the server tool-honesty work
(`apps/server/src/modules/ai/tool-honesty-sweep.spec.ts`), and this record does not size it.

What is already right on main, and should not be touched:
- `collections-panel.tsx:209-230` and `payments-tab.tsx:306-330` read `delivered` and say "Reminder sent" only when it
  is true.
- `revenue-actions-tab.tsx:181` says "Follow-up logged", which is the truth for that route.
- The failure kit's adopters: contacts bulk delete, expenses, the bill-pay dialog and the timeline.
- The trust-copy, homepage and auth true-only specs.

### 2.2 Census on main (prototype rules from section 9)

| Rule | What it matches | main `dd6fdb05a` | PLAN-TABLE-WEB `f39c1429c` | Reach split on main |
|---|---|---|---|---|
| T1 | `await <@/lib call>(...)` as a bare statement (answer discarded), followed in the same block by `toast.success(` | **70** in 31 files | 70 | 59 in 25 live files, 11 in 6 dead files |
| T2 | `toast.success(` or a done flag (`executed`, `sent`, `delivered`, `done`, `completed`, `success` set to `true`) inside a `catch` clause | **1** (`KeySuggestionCards.tsx:211`) | 1 | dead (the walk counts it live only through the `components/key` barrel) |
| T3 | a string literal, template or JSX text matching the capability patterns (section 9) | **49** in 26 files | **33** in 22 files | 43 live, 6 in 5 dead files |
| T4 | `toast.success(` whose text says sent, queued, delivered, emailed or executed | **46** in 27 files | 46 | 25 live, 21 in 9 dead files |
| T5 | `toast.error(<x>.error)` or `toast.error(error)` (a refusal not said through the kit) | **463** in 135 files | 463 | not split |
| T6 | AI feature keys in `AI_CREDIT_COSTS` with no web label | **43** of 51 | 44 of 51 | n/a |

T1 sample, checked by hand:
- **Commerce:** `quotes-panel.tsx:658`, `invoices/new/page.tsx:165`, `recurring-panel.tsx:259,353`.
- **CRM:** `crm/pipeline/hooks/use-contact-actions.ts` (9: contact update, note and task delete and update, bulk status
  and tags, list add), `contact-lists.tsx` (5), `pipeline-kanban.tsx` (3).
- **Other modules:** `approvals/*` (5), `assets/*` (9), `call-tasks/*` (5), `settings/output-templates/page.tsx` (5).
- **The answers are never read.** Each helper checked (`approveRequest`, `deleteAsset`, `updateContact`, `deleteQuote`,
  `deleteRecurringInvoice`, `verifyEvidence`, `completeRevenueAction`, `resolveAiApproval`) answers `{ data, error }`
  and does not throw (`lib/api.ts:200-221`, `lib/client.ts`). A refusal at any of these sites is therefore said as a
  success, which is the BUG-031 shape the failure kit was built for.

## 3. Evidence per follow-up

### FU-L-071 and FU-L-048: reminder words (merged; the same defect at nine call sites)

- **What the server answers.** `POST .../invoices/:id/send-reminder` (`commerce.controller.ts:1804-1830`) answers
  `{ delivered, channel, messageId, paymentUrl, recipientEmail }` (`commerce.service.ts:5228`).
  - `delivered` is `false` when the channel is not email or there is no recipient (`commerce.controller.ts:1819-1820`).
    The reminder is then logged and not sent.
  - Only `delivered: true` means an email left.
- **Who reads `delivered` today:**
  - Two live sites read it correctly: collections and payments.
  - The branch FU-REMINDER-HONESTY-WEB adds two more: the AR queue and money-action-cards.
  - Every other site says "sent" or "queued" without reading it (O1, O2, O5 to O7), and three of those are the
    composer path, which never calls the route at all (O1, O7).
- **Why the composer path matters.** On the invoice page the owner opens a composer and edits a subject and body. What
  goes out is a plain email from the business mailbox. The server's reminder rules never run:
  - the remindable-status gate (`commerce.service.ts:5115-5126`, D-256);
  - the pay link and the TOCTOU re-check (`:5144-5172`);
  - the timeline entry.

  The menu item is gated on `canRemindInvoice(inv.status)`, but the email itself is not.
- **Merge.** FU-L-048 (in progress) fixes money-action-cards (dead) and the AR queue. FU-L-071 lists the remaining
  sites. Both are one rule: **the words come from the answer**. The record merges them, with the new O2 and O9, into
  packet 2.

### FU-L-077: AR queue, a recorded PAID can come back

- On the branch, `financial-flow/page.tsx:177-192` reads the current status only for items whose recorded status is
  unknown or remindable. The comment says "a recorded PAID or VOID cannot become remindable".
- A refund reopens PAID to SENT (`invoice-workflow.service.ts:175`, `:421-423`; D-14 as ruled, D-102). So after a refund,
  the queue keeps saying "No reminder: this invoice is PAID" for an invoice the customer owes again.
- VOID is terminal. The fix is to skip only VOID and correct the comment.
- The defect exists only on the branch: main has no status read and shows Remind for every item. Under D-331 (1) it is
  fixed in FU-REMINDER-HONESTY-WEB before that branch merges. Its RED fails at the branch head, not at main.

### FU-L-050: KeySuggestionCards

- **On any failure the card is marked executed anyway.** `handleExecute` posts `{ businessId, suggestionId, endpoint,
  payload }` to `cortex/execute` (`KeySuggestionCards.tsx:190-199`). The route refuses a body with neither `command` nor
  `module`+`action` (`key-cortex.controller.ts:2452-2454`, `isValidExecuteCommandMode`), so every press is a 400. The
  `catch` then marks the card executed and calls `onExecute` "anyway for UX" (`:208-213`).
- **Nothing mounts the component.** It is exported from `components/key/index.ts:6` and no other file imports it.
- **Fixing it is ruled out for v1.** Its suggestions name action endpoints, and a KEY-originated action from a card is
  exactly what D-384 (2), D-389 and D-387 J5 pin off for v1.
- **Recommendation:** delete it, with its export, and let T2 hold the class at zero. The server half
  (`pkt/V1-FU-CORTEX-EXECUTE-STRUCTURED-DTO`, unmerged) is unaffected.

### FU-L-073: upgrade modal and prompt

On main, `upgrade-modal.tsx:27-42` lists priority support, custom branding, advanced analytics, white-label and API
access. PLAN-TABLE-WEB round 2 (`f39c1429c`) renders the modal and prompts from `lib/plan-table.ts` and adds
`upgrade-modal-plan-table.test.tsx`. Of these, only "Priority support" is in the plan table, and it stays. Nothing more
is needed: FU-L-073 closes when PLAN-TABLE-WEB merges.

### FU-L-074 and FU-L-085: autopilot and AI promises while KEY is off

- **What rules it.** D-161 ("drop autopilot") and D-337 ("AI Autopilot" is "AI Assistant" in every user-facing place)
  rule the words. D-387 J4 and J5 (the beta starts with KEY off and is confirm-only) and D-294 (the KEY switch) rule
  what is true.
- **What is left on main.** T3 finds 49 hits, and 33 survive PLAN-TABLE-WEB. Of these, the ones FU-L-074 and FU-L-085
  name are F1 to F5 and F7. F2 (the referral credits) and F10 ("copilot") are new.
- **The existing net is opt-in per page.** `__tests__/helpers/claim-classes.ts` already has the "autopilot and
  real-time claims" class, and its own test lists "Your business, on autopilot." as a phrase it must catch. It is run
  only by the homepage, auth, store trust and checkout specs. Nobody runs it over `/directory`, the invite page or the
  app shell, so F3 ships the exact phrase the helper was written to stop.
- **Approved copy can pin a false line.** `auth-approved-copy.ts` approved "Drafts replies and suggests next steps" in
  P319, when the KEY switch was not part of the truth test, and `auth-pages-cases.tsx:759-775` asserts it. That spec has
  to change with F7. The same thing happened in RND-E, where RSC-01 asserted the defect.
- **Two parts depend on the owner's answer to OQ-PLAN-AI-COPY** (already in the owner queue): whether the plan's AI
  lines show while KEY is off. They are the plan-page AI lines and the auth panel's "AI Assistant" line. The record
  follows that question's default: hide AI lines while KEY is off. The public auth pages have no session to read
  `useKeyEnabled` with, so their copy must be true either way. Packet 3 drops the AI line and renames "Smart Analytics"
  to "Reports", the wording the homepage's true-only spec already approved.

### FU-L-075: custom domains

- **The panel promises a working feature.** It says custom domains come with the KeyFlow plan and tells the owner to add
  a CNAME and contact support for TLS (`custom-domain-panel.tsx:74-99`).
- **The plan table has no custom domain.** `FORBIDDEN_PLAN_COPY` on PLAN-TABLE-WEB lists `custom\s+domain`.
- **The feature itself is absent.**
  - The value is written into the business's storefront metadata (`site.service.ts`, `updateStorefrontConfig`).
  - The presence editor has a second input for it (`presence/pages/page.tsx:692`).
  - No reader serves a store by host: neither `apps/web/src/middleware.ts` nor any server module looks a business up by
    domain.
- **Clearing the field clears nothing** (O14), yet says "Custom domain saved".
- **Recommendation.** Whether v1 offers custom domains is a product decision with infrastructure behind it (TLS
  issuance, host routing), so it is owner question 1. The default is to hide both inputs until a packet builds the
  feature; the stored values are kept.

### FU-L-086: AI History raw keys

- `billing-tab.tsx:1062` shows `featureLabels[log.feature] || log.feature`.
- The map has 8 entries on main and 7 on PLAN-TABLE-WEB (it drops `social_caption`).
- The server's credit registry `AI_CREDIT_COSTS` (`plans.ts:38`) has 51 keys, and server code writes at least 93
  distinct `feature:` literals. So most rows show a key such as `crm_analysis` (`crm-ai.service.ts:158`).
- **Prior art:** `plan-table-pin.test.ts` pins a web copy of `plans.ts` to the server. The same pin works for labels.

### FU-L-012: accountant box

- **The wording claims a cause it cannot know.** The 503 message is "Nothing was sent: the email service didn't
  answer". The code's own comment says the route never answers 503 and that a 503 is "the service in front of it".
  - The route's mail failures surface as `SystemEmailSendError`, not 503 (`finance.controller.ts:1478-1526`).
  - "Nothing was sent" is right. "The email service" is a guessed cause (RFC 9110: a 503 is the server that answered,
    not a downstream service).
- **Focus is not moved after a refusal.**
  - On send, focus moves to the dialog container (`:156`).
  - After a refusal the controls are enabled again, but focus is not moved. The refusal is `role="alert"` (`:259-261`),
    so it is announced, but the keyboard user is left on the container.
- **The box cannot be closed while a send is in flight, and the send never times out.**
  - Being unclosable mid-send is deliberate (R1). It protects against a double send.
  - `apiPost` has no timeout (`lib/api.ts:200-221`; `fetch-with-retry` defaults to none), so a request that never
    answers locks the box open.
  - A timeout must not say "Nothing was sent": the server may have sent. The true words are "We couldn't confirm the
    send", with a check-before-resending hint.

### FU-L-046: inventory adjust refusal

On the branch, transfer uses `showRefusal(answer, { what: "transfer stock" })` (`:368-375`). Adjust keeps
`toast.error(error)` (`:348-352`), so a scope refusal on adjust lacks "ask the owner" and does not replace an earlier
refusal toast (`REFUSAL_TOAST_ID`). WEB-INV-01 (`inventory-adjust-refusal.test.tsx:77`) asserts the raw text. This is
an XS change inside W11-WEB-INVENTORY-REFUSALS, which is in its delta review, before it merges (D-331 (1)).

### FU-L-007: fake timers left on

- `test/unit.setup.js` captures the real `setImmediate` "before any spec can call vi.useFakeTimers()" (`:22-23`). It
  never restores timers.
- Of the 19 server spec files that call `useFakeTimers`, 17 restore in `afterEach`, `afterAll` or a helper. The other two
  restore only in the test body (X1).
- The web has 37 such files, and all of them restore.
- The class guard is one line in the setup's `afterEach`: if `vi.isFakeTimers()`, restore real timers.

## 4. Root cause

1. **Words are written by hand at each call site.** The api clients answer `{ data, error }` and do not throw
   (`lib/api.ts`, `lib/client.ts`; the failure kit's header explains this). A screen that writes `await x(); toast.success(...)`
   cannot see a refusal. A screen that writes "Reminder sent" cannot see `delivered: false`. The truth sits in the answer
   (`error`, `delivered`, `created`), in a switch (`keyDisabled`) or in a table (`plans.ts`). Nothing forces the words to
   be derived from it.
2. **The right helpers exist and are adopted file by file.** The failure kit (FAILURE-KIT, re-cut step 3) says in its
   header that "per-screen adoption is the work of the screen packets". The claim classes (P238, P319, P336) are run per
   page. The plan table copy (PLAN-TABLE-WEB) is run on the plan pages. Each packet fixed the files in its write set, and
   the builders logged the rest as follow-ups (FU-L-071, FU-L-073 to FU-L-075 and FU-L-085 all come from builds on
   2026-12-02). No census covers the tree, so every next screen repeats the class.
3. **The truth test asks whether the code exists, not whether it is on.** Copy was approved as true because the code
   exists. The auth copy was "checked for truth (D-303)" in P319 when KEY could draft replies. Since D-294 and D-387 J4,
   whether a claim is true depends on a deployment switch, and none of the copy specs reads it.
4. **Dead code is not detected.** About 830 of 2,032 web files are reached by no route (by static import; tests and
   barrels aside). Packets kept fixing dead files: FU-REMINDER-HONESTY-WEB repairs `money-action-cards.tsx`, and RND-E
   counts `invoices-panel.tsx` as a live writer. Their tests then count as proof for screens no one can open, which is
   false green under D-331 (3).
5. **Server event names overclaim.** `invoice.payment_reminder_sent` and `quote.follow_up_sent` are written when nothing
   was sent. A web author reading the event name, or a KEY summary, inherits the overclaim. This is the server
   tool-honesty class, recorded here and left to the server lane.

## 5. Prior art inside the repo

- **Failure kit** (`apps/web/src/lib/failure-kit.ts`, test `lib/__tests__/failure-kit.test.ts`):
  - `refusalMessage`, `showRefusal`, `useRefusal`, `readState`, `answerFromThrown`, and `REFUSAL_TOAST_ID`;
  - only a null error is a success (FK-SEC-1).

  This is the one answer for T1 and T5.
- **Reminder truth.** The `delivered` reading in `collections-panel.tsx:209-230` and `payments-tab.tsx:306-330`, and on
  the branch in `financial-flow/page.tsx:250-261` and `money-action-cards.tsx`. There are four copies of one rule; it
  becomes one helper in packet 2.
- **Document send through the composer.** `ComposePrefill.send` (`compose-modal.tsx:383-397`, MOUNT-QUOTES) already
  routes a document's email through the document's own route. Its success words, though, ignore the answer's content.
- **Claim nets:**
  - `apps/web/src/__tests__/helpers/claim-classes.ts` (`CLAIM_CLASSES`, `claimIn`, `readings`), with its own controls in
    `claim-classes.test.tsx`;
  - `auth-approved-copy.ts`;
  - the store, checkout and pay-link trust specs (`*-true-only*.test.tsx`, D-303, D-330);
  - on PLAN-TABLE-WEB: `src/test/plan-copy.ts` (`FORBIDDEN_PLAN_COPY`, `forbiddenPlanCopyIn`), `lib/plan-table.ts` and
    `plan-table-pin.test.ts`.
- **The KEY switch.** `hooks/use-key-enabled.ts` reads `keyDisabled` from `/identity/me` once per tab (D-294). It fails
  closed.
- **Census idiom on the web:**
  - `lib/__tests__/no-fabricated-screens.spec.ts` (invented numbers on nav screens; it has an import resolver and
    `hasDataSource`). It is registered as `web.known_fabricated` in `scripts/os/ledger-sizes.mjs`, direction `shrink`.
  - `lib/__tests__/credential-storage-census.spec.ts` (AST scan with the TypeScript parser, scanner self-tests). The new
    guard is a sibling of both.
- **Server honesty:** `apps/server/src/modules/ai/tool-honesty-sweep.spec.ts` (KEY tools never claim unperformed work).
- **Rulings:**
  - D-303 (true-only on customer pages);
  - D-330 (homepage true-only);
  - D-331 (strictest everywhere, no false green);
  - D-337 ("AI Assistant" naming);
  - D-160 and D-161 (the plan table and its copy);
  - D-384 (2) and D-389 (KEY outbound off);
  - D-387 J4 and J5 (KEY off at beta start, confirm-only);
  - D-294 (KEY switch);
  - D-256 (remindable statuses);
  - D-14 and D-102 (refund reopen);
  - D-378 and D-392 (no fake green, enforced by tools);
  - D-388 (general capabilities);
  - D-24 (public-repo wording).

## 6. Prior art outside the repo

- **Visibility of system status.** The first of Nielsen's heuristics: the system tells users what actually happened,
  promptly: <https://www.nngroup.com/articles/ten-usability-heuristics/>. A success message for a failed action breaks
  it in the worst way.
- **Accessible status and error messages:**
  - WCAG 2.2 SC 4.1.3 Status Messages: <https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html>;
  - SC 3.3.1 Error Identification: <https://www.w3.org/WAI/WCAG22/Understanding/error-identification.html>;
  - the WAI-ARIA modal dialog pattern for where focus goes after an action inside a dialog:
    <https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/>.
- **Optimistic UI rolls back.** React's `useOptimistic` shows the optimistic state only while the action runs and
  reverts when it fails: <https://react.dev/reference/react/useOptimistic>. "Mark as executed anyway" is the
  anti-pattern.
- **A result that must be used.** Rust's `#[must_use]`
  (<https://doc.rust-lang.org/reference/attributes/diagnostics.html#the-must_use-attribute>) and Go's `errcheck` make a
  discarded result a compile or lint error. T1 is the same rule for the api answer, as a census until it can be a lint
  rule (option C).
- **Accepted is not delivered.** SMTP separates accepting a message from delivering it
  (<https://www.rfc-editor.org/rfc/rfc5321#section-6.1>). "Logged", "accepted", "sent" and "delivered" are four different
  facts, and the words should name the one the server reports.
- **503 semantics.** RFC 9110 section 15.6.4: the server is unable to handle the request; it says nothing about a
  downstream service (<https://www.rfc-editor.org/rfc/rfc9110#name-503-service-unavailable>).
- **Feature and AI claims in advertising.** The FTC's truth-in-advertising rule and its guidance on AI claims ("Keep your
  AI claims in check"): <https://www.ftc.gov/news-events/topics/truth-advertising>,
  <https://www.ftc.gov/business-guidance/blog/2023/02/keep-your-ai-claims-check>. The UK CAP Code section 3 on
  misleading advertising: <https://www.asa.org.uk/type/non_broadcast/code_section/03.html>. The market's own consumer
  law may differ in detail; the principle (do not advertise what the product does not do for this customer now) is
  common to all of them.
- **Fake timers.** Vitest's `vi.useFakeTimers`, `vi.useRealTimers` and `vi.isFakeTimers`, with restoring in a hook:
  <https://vitest.dev/api/vi.html#vi-usefaketimers>.
- **Dead code.** Unused-file and unused-export detection (for example knip, <https://knip.dev>) is standard practice.
  This record uses a static import walk instead, so as to add no dependency.

## 7. Options

**A. Fix the named sites, one follow-up at a time.**
- **What it involves:** nine small packets, each changing the lines its follow-up names.
- **Cost:** XS to S each.
- **What it leaves:** T1's 59 live sites, T3's other hits and every next screen. This is how the cluster formed: four
  builds on one day logged eleven follow-ups.
- **Risk:** the class returns, and D-392 (enforced by tools, not by memory) is not met.

**B. One census for the class, shared word helpers, and drain packets ordered by live risk (recommended).**
- **What it involves:**
  - A web census spec (T1 to T6) in the shape of `no-fabricated-screens.spec.ts` and `credential-storage-census.spec.ts`,
    with per-file baselines that may only shrink, registered in `ledger-sizes.mjs`.
  - Two shared helpers: `sendOutcome(answer)` for send words, and `aiFeatureLabel(key)` for usage labels.
  - Copy that depends on a switch is gated on `useKeyEnabled`.
  - Dead fake-success code is deleted, not repaired.
- **Cost:** about 9 packets, XS to S, plus one M drain.
- **Risk:** low. It reuses the kit, the claim classes and the plan table.

**C. Make the answer impossible to ignore at type level.**
- **What it involves:** api helpers return a branded result, and a custom ESLint rule (`no-discarded-api-answer`) fails
  any `await` whose result is dropped.
- **Cost:** M to L. About 2,000 call sites, and the transport files, which the failure kit deliberately leaves
  untouched.
- **Value and risk:** the strongest guard, but it changes the transports under every screen at once.
- **When:** V1+, once T1 is at zero. The census's T1 rule is the same check, so moving to lint later costs little.

## 8. Recommendation

**Option B.** Ordered packets (step 0 is in-flight work, listed so the order is complete):

| # | Id | Lane | Size | Follow-ups | RED (fails on main unless stated) | GREEN |
|---|---|---|---|---|---|---|
| 0a | (in PLAN-TABLE-WEB) | web | - | FU-L-073, FU-L-036 | already on the branch: `upgrade-modal-plan-table.test.tsx`, `pricing-plan-table.test.tsx`, `billing-tab-plan-table.test.tsx` | the branch merges; FU-L-073 closes with it |
| 0b | (in FU-REMINDER-HONESTY-WEB, delta round) | web | XS | FU-L-077 | at branch head `d034c54d3`: a queue item whose signal recorded PAID, and whose current read is SENT after a refund, shows Remind. On the branch it shows "No reminder: this invoice is PAID" | only VOID is skipped from the status read; the comment says a refund can reopen PAID (D-14, D-102) |
| 0c | (in W11-WEB-INVENTORY-REFUSALS, delta round) | web | XS | FU-L-046 | at branch head `d380cb160`: a refused adjustment (the scope guard's sentence, 403) shows the toast with id `REFUSAL_TOAST_ID` and "Ask the owner". On the branch it is a raw toast | adjust uses `showRefusal(answer, { what: "adjust stock" })`; WEB-INV-01 updated |
| 1 | `TRUTHFUL-UI-CENSUS` | gate | S | guard for the class | scanner self-tests, as BA-06 and the CSC cases: a planted `await deleteX(id); toast.success("Deleted")` is found by T1; a planted `catch { setX({ executed: true }) }` by T2; a planted JSX text "Your business, on autopilot." by T3; a planted feature key with no label by T6. On main no census exists, so the self-test file fails to import | `apps/web/src/lib/__tests__/truthful-ui-census.spec.ts` as in section 9. Per-file `{count, why}` baselines for T1 and T3, measured at the head it lands on, may only shrink. T2 is zero outside a reasoned allowlist (KeySuggestionCards until packet 4). T4 and T5 are reported, not failed. Each record is registered in `scripts/os/ledger-sizes.mjs` with direction `shrink`. Minimum files scanned, plus a check that `plans.ts` is found (gate vacuity) |
| 2 | `SEND-OUTCOME-WORDS` | web | S | FU-L-071, FU-L-048 remainder, O2. After FU-REMINDER-HONESTY-WEB merges | Unit, mocked fetch. (a) On `invoices/[id]`, Send reminder then Send posts to `.../invoices/:id/send-reminder` with `{ recipientEmail, message }`; main posts to `gmail/messages/send`. (b) With answer `{ delivered: false }` the page does not say "Reminder sent"; it says the reminder was logged and not emailed. (c) The same on `invoices/page.tsx`. (d) In the Action Queue, approving a stale-quote card says "Follow-up logged"; main says "Reminder queued" | One `sendOutcome(answer, kind)` in `lib/` gives the words from `error` and `delivered`, and is used by collections, payments, the AR queue, the invoice page and the invoices list. The two invoice "Send reminder" doors open a small dialog with the two fields the route reads (recipient, message), not the general composer, whose subject the route would ignore. The Action Queue words come from the route's answer. T4 hits in these files are classified in the census |
| 3 | `CLAIM-COPY-TRUE-ONLY` | web | S | FU-L-074, FU-L-085, F2, F10, FU-L-075 copy. After PLAN-TABLE-WEB | Render specs with `claimIn(readings(), "autopilot and real-time claims")` and `forbiddenPlanCopyIn`: `/directory` finds "autopilot" (main: found); the invite page finds no "50 AI credits" and no "autopilot" in the share text (main: both); Settings > AI control offers no "Full Autopilot" mode (main: offered); the auth panels say no "Drafts replies" (main: said, and pinned by `auth-approved-copy.ts:125`) | Copy says only what is true with KEY off. Delegation features drop the word "Autopilot" (D-337; the default name is "Delegations", which their own tooltip uses). The modes beyond confirm-only are hidden while D-387 J5 holds. The referral line is removed until a grant exists. The auth panel's AI line is dropped and "Smart Analytics" becomes "Reports". `auth-approved-copy.ts` and `auth-pages-cases.tsx` are updated, because they asserted the defect. T3 live baseline reaches 0, or each remaining entry carries a reason |
| 4 | `DEAD-FAKE-SUCCESS-DELETE` | web | S | FU-L-050, O5, O6, O8, O9, O11. After packet 1 | The census's reach rule: a file with a T1, T2 or T3 hit that no route reaches fails, unless it is in the deletion list this packet empties. Before the packet: KeySuggestionCards, `money-action-cards.tsx`, `revenue-actions-tab.tsx`, `use-pipeline-actions.ts`, `control-tower/components/*`, `subscription-config-panel.tsx`, `upsell-config-panel.tsx`, `use-commerce-copilot.ts` | These files, their exports and their own tests are deleted. `invoices-panel.tsx`, `billing-panel.tsx` and `finance-pipeline.tsx` are left to the RND-E owner, because DECIMALS-WEB and INVOICE-LINE-PAYLOAD write to `invoices-panel.tsx`: that record must first decide whether to delete it or re-mount it (cross-record note below). T2 reaches 0 |
| 5 | `DISCARDED-ANSWER-DRAIN-MONEY` | web | M | T1 class (O12, O13, recurring, approvals, call tasks, CRM writes). After packet 1 | Unit per file, mocked fetch answering 409 or 403: deleting a quote keeps the row and shows the refusal (main: "Quote deleted", row gone); create-and-send with a refused status change says the invoice was saved and not sent (main: "Invoice created and sent!"); deleting a recurring schedule; editing a contact | Every T1 site in `commerce/`, `approvals/`, `call-tasks/` and `crm/pipeline/` reads its answer through `useRefusal` or `showRefusal`. Success words say only what the answer proves ("Invoice saved and marked as sent", not "sent", unless a send route answered). T1 baselines for those files reach 0. The remaining T1 files (assets, output templates, content ops, evidence and others) follow in a second drain, which the census keeps visible |
| 6 | `ACCOUNTANT-BOX-HONEST` | web | XS | FU-L-012 | Unit: (a) a 503 answer shows no "email service" (main: shows it); (b) after a refused send, focus is on the Send button (main: on the dialog container); (c) a request with no answer for the bounded wait ends "sending", says the send could not be confirmed, and lets the box close (main: stays sending, cannot close) | The 503 is said as "Nothing was sent: KEYFLOWOS didn't answer. Try again in a few minutes." A refusal moves focus to Send, with the alert still announced. An `AbortController` bounded wait (30 s default) ends in "We couldn't confirm the send. Check with your accountant before sending again." (never "nothing was sent"). Escape and Cancel work after it |
| 7 | `AI-USAGE-LABELS` | web | XS | FU-L-086. After PLAN-TABLE-WEB | Pin test: every key of the server's `AI_CREDIT_COSTS` has a web label (main: 8 of 51). Render: AI History with a row `crm_analysis` shows "CRM analysis" (main: `crm_analysis`) | One `aiFeatureLabel(key)` in `lib/plan-table.ts`, with the map pinned to `plans.ts` as `plan-table-pin.test.ts` pins the plans, and a readable fallback (underscores to spaces, sentence case) for keys written outside the registry. Never the raw key. T6 reaches 0 |
| 8 | `CUSTOM-DOMAIN-HIDE` | web | XS | FU-L-075 (feature), O14. Owner question 1 | Render: Store > storefront and Presence > pages show no custom-domain input (main: both do); the panel's "available on the KeyFlow plan" is gone | Both inputs are hidden behind the existing `feature-flags.ts` with the flag off, until a custom-domain packet builds host routing and TLS. Stored values are kept. If the owner chooses to build the feature, this packet is replaced by that one, which must also fix O14 (a cleared field sends `customDomain: null`) |
| 9 | `TEST-FAKE-TIMERS-RESET` | server | XS | FU-L-007 | A two-test spec: test 1 calls `vi.useFakeTimers()` and ends; test 2 asserts `vi.isFakeTimers() === false`. On main test 2 fails | `test/unit.setup.js` adds `afterEach(() => { if (vi.isFakeTimers()) vi.useRealTimers(); })`, before the yield hook. X1's two specs move their restore to `afterEach`. The web setup gets the same line (zero leaks today; it holds the class) |

**Ordering:**
- Step 0 first. The three in-review branches take their XS fixes in their delta rounds (D-331 (1)) and merge in their
  wave.
- Packet 1 lands next, with baselines measured at the merged head, so every later packet lowers a number.
- Packets 2 and 3 are the live P1 items. They can run in parallel: their write sets do not overlap (reminder doors and
  queue, against copy files).
- Packet 4 follows packet 1, because the census's reach rule is its RED.
- Packet 5 runs after packet 4, so it does not drain files packet 4 deletes.
- Packets 6 to 9 are independent and can run whenever there is room.

**Proof level:** unit for every web packet (pure helpers and screens with mocked fetch, the body checked against the
server route's fields); the census as a spec in the web unit suite; a unit spec for packet 9. Where a journey already reaches the screen (the
auth journeys for packet 3), it must stay green.

**Rulings to respect:** D-331, D-378, D-392 (no false green), D-303, D-330, D-337, D-160, D-161, D-384 (2), D-389,
D-387 J4 and J5, D-294, D-256, D-14, D-102, D-388 (one general helper per rule, nothing per business), D-24 (the
record and the specs name no address or host).

**Cross-record note for RND-E-MONEY-MATHS.** `invoices-panel.tsx` is reached by no route on main: its parents
`billing-panel.tsx` and `finance-pipeline.tsx` are themselves unreached. RND-E's U4 and W1 rows count it as a live
writer. Either RND-E's packets re-mount it, or it joins packet 4's deletion list and DECIMALS-WEB and
INVOICE-LINE-PAYLOAD drop it from their write sets. That record's owner decides; this record does not delete it.

**Suggested `rnd.recommendation` lines** (for the orchestrator to copy into the ledger):
- FU-L-007: packet 9.
- FU-L-012: packet 6.
- FU-L-046: fix in W11-WEB-INVENTORY-REFUSALS before merge (0c).
- FU-L-050: delete with packet 4.
- FU-L-071: packet 2.
- FU-L-073: closed by PLAN-TABLE-WEB (0a).
- FU-L-074: packet 3.
- FU-L-075: packets 3 and 8.
- FU-L-077: fix in FU-REMINDER-HONESTY-WEB before merge (0b).
- FU-L-085: packet 3.
- FU-L-086: packet 7.

## 9. Guard (packet 1), as measured on main

**What it is.** A vitest spec in the web unit suite, `apps/web/src/lib/__tests__/truthful-ui-census.spec.ts`:
- It parses every non-test `.ts` and `.tsx` file under `apps/web/src` once with the TypeScript parser, as
  `credential-storage-census.spec.ts` does.
- It skips `__tests__`, `*.test.*`, `*.spec.*` and `src/test/`.
- It reads the server's `apps/server/src/modules/subscriptions/plans.ts` through the file system, as the plan-table pin
  does.

**Per-file records.** T1 and T3 baselines are `Record<file, { count, why }>`, which may only shrink, in the shape of
`balance-arithmetic.spec.ts`'s `KNOWN_OUTSIDE_WRITE_SET`. A new hit is reported as file:line.

**Ledger.** Register in `scripts/os/ledger-sizes.mjs`, all with direction `shrink`:
- `web.truth_discarded_answer` (record-keys) and `web.truth_discarded_answer_sites` (record-sum) for T1;
- `web.truth_claim_copy` (record-keys) and `web.truth_claim_copy_sites` (record-sum) for T3;
- `web.truth_success_in_catch` (strings) for T2.

**Reach.**
- The spec reuses `no-fabricated-screens.spec.ts`'s import resolver, widened to start from every route entry (`page`,
  `layout`, `route`, `template`, `error`, `loading`, `not-found`, `default`, `middleware`, `manifest`).
- A barrel re-export does not make a file reachable: only an import of the binding does.
- A file with a T1, T2 or T3 hit that no route reaches fails, unless it is in the deletion list, which may only shrink.

**Gate vacuity.** The spec asserts at least 1,400 files scanned, that `plans.ts` is found, and that `AI_CREDIT_COSTS`
parses to at least 40 keys, so a broken walker never reads as zero hits.

**Self-test (the RED).** Planted fixtures for T1, T2, T3 and T6 are found.

**Rules, with what each flags on main today:**

| Rule | Check (pinned in the spec) | Fails when | main `dd6fdb05a` |
|---|---|---|---|
| T1 | an `ExpressionStatement` that is `await <callee>(...)`, where the callee's head is a binding imported from `@/lib/...` (static, or by `const { x } = await import("@/lib/...")`), or `await Promise.all(...)` over such calls; followed in the same block by a statement containing `toast.success(` that is not under an `if` in that statement | a file's count above its record, or a new file | **70** in 31 files (59 in 25 live files) |
| T2 | `toast.success(...)`, or a property `executed` / `sent` / `delivered` / `done` / `completed` / `success` set to `true`, anywhere inside a `CatchClause` | any hit not allowlisted with a reason | **1** (`KeySuggestionCards.tsx:211`) |
| T3 | a string literal, no-substitution template, template head or span, or `JsxText` that is copy (not a bare lowercase id, key or path), matching any of: `auto-?pilot`; `copilot`; `unlimited\s+(ai\|everything\|credits?)`; `all\s+ai\s+features`; `custom\s+branding`; `custom\s+domains?\s+(are\|is)\s+available\|custom\s+domains?\s+on\s+the`; `advanced\s+analytics`; `white[- ]label`; `api\s+access`; `\d+\s+ai\s+credits\s+when`. Packet 1 imports `FORBIDDEN_PLAN_COPY` from `src/test/plan-copy.ts` and the "autopilot and real-time claims" class from `claim-classes.ts` and adds the rest, so there is one list | a file's count above its record, or a new file | **49** in 26 files; **33** in 22 files on PLAN-TABLE-WEB |
| T4 | `toast.success(` whose first argument's source text matches `\b(sent\|queued\|delivered\|emailed\|executed)\b` | never (report, with a classification column: reads `delivered` / reads `created` / route is a send / to fix) | **46** in 27 files (21 in 9 dead files) |
| T5 | `toast.error(<id>)` or `toast.error(<id>.error)`, optionally with `??` or `\|\|` | never (report). The kit replaces these screen by screen; packet 5 and its successors lower it | **463** in 135 files |
| T6 | keys of `AI_CREDIT_COSTS` in `plans.ts` without a label in the web map | any (after packet 7) | **43** of 51 (main has 8 labels; PLAN-TABLE-WEB 7) |

**How these counts were made.** A prototype (TypeScript AST, `typescript` from the repo's `node_modules`) was run over
`git archive origin/main apps/web/src` and over the same tree at `pkt/V1-PLAN-TABLE-WEB`. It scanned 1,463 non-test
files out of 2,032. The prototype for the reach split walked static and dynamic imports from 400 route entry files. It
reached 1,200 files and counted barrel re-exports as reachable, which is why it calls KeySuggestionCards reachable; the
spec must not. T1 has known false negatives (an answer assigned to a variable and never read; a helper from outside
`@/lib`) and no false positive among the sites checked by hand in section 2.2. Packet 1 re-creates the rules from this table.

**Not recommended for v1, measured here:** promoting T1 to an ESLint rule over a branded result type (option C). It
waits until T1 is at zero.

## 10. Owner questions

1. **Custom domains in v1 (FU-L-075).** The store and presence settings take a custom domain and give DNS
   instructions, but nothing serves a store at that domain, and the plan table does not include it. Should v1 offer
   custom domains (a build: host routing and certificate issuance), or hide the inputs until it does? *Recommended
   default:* hide both inputs in v1 (packet 8) and keep any stored values. Building the feature is a V1+ packet with its
   own infrastructure review.

No new question is needed for:
- **The plan's AI lines and the auth panel's AI line while KEY is off.** These are already in the owner queue as
  OQ-PLAN-AI-COPY, whose default (hide while KEY is off) this record follows.
- **The "Autopilot" names and modes.** D-161, D-337 and D-387 J5 rule them. The replacement name "Delegations" is the
  feature's own tooltip word. The owner may rename it later without reopening this record.
- **The referral credits line.** D-303 rules it: it is removed, because no grant exists. Adding a grant would be a new
  feature and need its own ruling.
- **Deleting dead code (packet 4).** D-331 (3) rules that a passing test of a screen no one can reach is not proof.
