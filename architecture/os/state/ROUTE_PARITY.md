---
kind: ledger
gate: apps/server/src/core/config/route-parity-ledger.spec.ts
writers: [burndown-cycle, audit-cycle]
---

# Route parity — client calls the server cannot answer

The web client's API paths are string literals with no contract to the
server's routes (`apps/web/src/lib/client.ts` + `apps/web/src/lib/api/*`).
The 2026-08-11 audit fixed 22 mismatched calls and classified the remaining
19; full history in `architecture/VERIFIED_STATE_2026-08-11.md` § "The web
client calls API paths that do not exist".

**A static path-comparison gate is deliberately not shipped**: it measured a
28% false-positive rate (client literals in `:param` positions), and a
disabled gate is worse than none. The enforcement mechanism for this ledger
is the runtime oracle — `node scripts/os/probe-routes.mjs` — where the
router itself resolves literal-vs-parameter ambiguity: **401 means the route
exists and wants a token, 404 means there is no such route.** Controls:
`/webhooks/health` → 200, junk path → 404. Probing settles GET only; a
POST-only route answers 404 to GET regardless.

## Ledger — known-absent endpoints (shrink-only)

Each row is a client call the server serves no endpoint for. These are
missing features, not wrong paths (each was probe-confirmed absent and
source-confirmed uncorrectable); building them is a product decision. A row
leaves when the endpoint ships or the client call is removed. Machine-read by
the gate; keep the table exactly: `| path | client source | recorded |`.

| path | client source | recorded |
|---|---|---|

All 6 previously absent endpoints have shipped and been live-probed `401`
(mounted & auth-guarded, zero `404`s on 2026-12-28): the 5 WhatsApp manage-drawer
routes (`whatsapp.controller.ts:168-208`) and recurring-invoice history
(`recurring-invoice.controller.ts:188`). Ledger locked at `0`.

## Not ledgered (context, awaiting re-derivation)

The other 13 of the classified 19: eleven were comparison artefacts (client
literal in a `:param` position — `/businesses/me/providers`,
`/businesses/system/templates`, the `${apiPrefix}/status` connector family —
all probe-confirmed 401/existing) and two are POST/PATCH-only, unprobeable by
GET. The itemized list lived in a session scratchpad and was lost; the audit
cycle re-derives candidates by extraction + probe rather than quoting this
paragraph. (Ledger paths above were re-derived from the client source on
2026-08-23, not copied from the snapshot.)
