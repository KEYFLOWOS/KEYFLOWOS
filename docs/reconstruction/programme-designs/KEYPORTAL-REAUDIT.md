# KeyPortal re-audit against main (D-383 B)

Read at `origin/main` `5547810c` (2026-12-01) and `origin/wave/v1-docs-p19` `2d0f01cb` for the plan files and rulings
D-325 to D-383. Sources: `docs/KEYPORTAL_IMPLEMENTATION_PLAN.md` (v1.0, 2026-06-18) and `docs/keyportal-issues/KP-1..KP-35`.
Packets: `KEYPORTAL-PACKETS.json` (46 packets, prefix `KP2-`). Nothing in the repository was changed.

## 1. Findings in short

1. **Most of KeyPortal's customer capability already exists, at `/book/<slug>`, not at `/portal/<slug>`.** A customer
   can book a service, order a product, pay online and open a receipt today. Events, ticket tiers and visible offers
   have no customer page. There is no booking page a customer can return to, and the "client portal" link the app
   hands out opens nothing.
2. **The KP plan's address cannot be built as written.** `/portal/<token>` is already the client-portal link the app
   copies for owners (`apps/web/src/app/app/portal/page.tsx:119`), and no web route serves it (BUILD-MAP M38). A
   `/portal/[slug]` route would sit on the same path. The plan's PR 13 (redirect `/book` to `/portal`) would also move
   every link already sent to customers. The target below keeps `/book/<slug>` as the portal home.
3. **D-383 names "KP-1 to KP-36". Only KP-1 to KP-35 exist.** The plan's thirteenth PR ("Legacy redirect and clean-up")
   has no issue file; it is treated below as the missing item and is in conflict with the link rule.
4. **The store gate rulings are D-300 and D-304** (with D-263 and D-305). The code comments also cite D-297
   (`site.controller.ts:277`), which is the lane-coordination ruling; D-315 is "no compromise". Neither is a store rule.
5. **A beta business cannot take product orders online today.** Store checkout is offered only to a business that
   already has store orders (D-300, D-304). This needs an owner ruling (section 7).

## 2. Per-issue table

States: **done** (the substance is on main), **partly**, **not done**, **superseded** (a v1 packet or ruling replaced
it; do not build as written), **conflict** (building it as written would break a ruling).

| KP | Asked for | State | Evidence on main | Goes to |
|---|---|---|---|---|
| KP-1 | `/portal/[slug]` route shell | superseded (CUSTOMER-PAGE-HONESTY, D-18); address conflicts with the client-portal token link | `apps/web/src/app/book/[slug]/{layout,page,error}.tsx`; `apps/web/src/app/site/[slug]/page.tsx` redirects to `/book/<slug>`; `apps/web/src/app/app/portal/page.tsx:119` | KP2-IA-DESIGN |
| KP-2 | Action homepage (Book, Order, Events, Promos, Contact) | partly | hero, catalogue and contact exist (`book/[slug]/components/business-hero.tsx`, `contact-section.tsx`); no action cards, no sections | KP2-PORTAL-SECTIONS-SERVER, KP2-PORTAL-HOME-WEB |
| KP-3 | Services sub-route | done (in the page, not a sub-route) | `bookings.controller.ts:232` public services; `site.service.ts:141-273` payload; SWP-BOOKING-SLOTS | deep links in KP2-PORTAL-HOME-WEB |
| KP-4 | Products sub-route | done (in the page; product page exists) | `book/[slug]/product/[productId]/page.tsx`; listed-only rule D-185 (SWP-STORE-LISTING-SERVER); checkout gate D-304 | same |
| KP-5 | SEO, metadata, structured data | partly | `book/[slug]/layout.tsx:44-83` title and share image; `components/structured-data.tsx:21-96` Organization, Product, Breadcrumb; no canonical, no LocalBusiness | KP2-PORTAL-SEO-WEB |
| KP-6 | `PortalConfig` table | superseded by the storefront config | `Business.metaData.storefront` (`site.service.ts:84-140`); `Business.slug` unique (`schema.prisma:160`); no PortalConfig model | KP2-IA-DESIGN decides table or validated JSON |
| KP-7 | PortalConfig owner API | partly | `GET`/`PUT site/businesses/:id/storefront` (`site.controller.ts:89-103`); `sections?: unknown[]` is unvalidated (`dto/update-storefront-config.dto.ts:38`) | KP2-PORTAL-SECTIONS-SERVER |
| KP-8 | Owner customisation page | partly (at `/app/store`, not `/app/keyportal/customize`) | `app/store/components/{appearance-customizer,section-layout-manager,merchandising-panel,font-branding-panel,store-settings}.tsx` | KP2-OWNER-SECTIONS-WEB |
| KP-9 | Preview mode | partly | in-app preview iframe (`storefront-preview.tsx`, blanked in production until SWP-STORE-FRAME); `/site/preview/[token]` belongs to the retired builder | KP2-PORTAL-PAUSE-PREVIEW-* |
| KP-10 | Draft, published, paused | partly | `Business.storeEnabled` (`schema.prisma:590`); off is 404 (`site.service.ts:169`); no paused state | KP2-PORTAL-PAUSE-PREVIEW-* |
| KP-11 | `CatalogModule` | done | `apps/server/src/modules/catalog/{catalog.module,catalog.controller,catalog.service}.ts` | none |
| KP-12 | `GET /catalog/public/:slug` | superseded (V1-23, the storefront answer) | `GET site/storefront/public/:slug` returns business, config, services, listed products, shipping zones, `storeCheckout`; rate limited 30 a minute (`site.controller.ts:105-110`) | none |
| KP-13 | Catalogue normaliser (`PortalCatalogItem`) | superseded (V1-23 projections) | `PUBLIC_SERVICE_SELECT`, `PUBLIC_PRODUCT_SELECT`; no normaliser | retire |
| KP-14 | Page reads one catalogue endpoint | partly | the page reads the storefront answer and three more routes (`book/[slug]/page.tsx:382`, `:428-430`) | KP2-CATALOG-SINGLE-READ-WEB |
| KP-15 | Deprecate duplicate listings | not done | two public product routes remain (`catalog.controller.ts:29`, `commerce.controller.ts:315`) | KP2-CATALOG-LISTING-DEPRECATE-SERVER |
| KP-16 | Stable receipt routes | partly | order: `/order/[token]` and `marketplace/order-status/:token` (D-375); invoice and receipt: `/public/invoice/[token]`, `commerce/public/invoice-link/:token/receipt` (D-07, D-374, D-379); booking: no token, no page | KP2-BOOKING-TOKEN-SERVER, KP2-BOOKING-RECEIPT-WEB, KP2-ORDER-RECEIPT-LINK-SERVER, KP2-RECEIPTS-SECTION-WEB |
| KP-17 | Contact linked on every checkout | done (source split missing) | `bookings.service.ts:2458-2462`; `store-order.service.ts:985-1015`; both write source `storefront` | KP2-CONTACT-SOURCE-TAGS |
| KP-18 | Stock reservation, no oversell | done (SWP-STORE-OVERSELL, W11-ORDER-CANCEL-RELEASE, D-136, D-137) | `store-order.service.ts:939-943`; `MarketplaceOrderItem` snapshot (`schema.prisma:5934`); stock is taken at checkout, not held on a timer | none |
| KP-19 | One payment-status enum | not done; the enum as written does not fit | `Booking.paymentStatus` text with `DEPOSIT_PAID` (`schema.prisma:3879`); `MarketplaceOrder.paymentStatus` text (`:5913`); part refunds exist (D-121) | KP2-PAYMENT-STATUS-VOCAB |
| KP-20 | `PortalTransaction` ledger | conflict (D-77, D-112, D-127: one paid door; D-13 money precision) | every paid booking, order and ticket already gets an invoice, payment and ledger posting; `Receipt` (`schema.prisma:5124`) | KP2-TXN-LEDGER-DECISION (recommend retire) |
| KP-21 | Event and ticket tables | partly (other names) | `Event`, `EventTicketType`, `EventAttendee`, `EventCheckIn` (`schema.prisma:750-835`); no slug, no registration, no token; tier currency defaults to USD | KP2-EVENTS-SCHEMA |
| KP-22 | `EventsModule` | partly | owner routes only (`events.controller.ts:31-171`); no public controller | KP2-EVENTS-PUBLIC-READ-SERVER |
| KP-23 | Owner event pages | partly (at `/app/events`; on the v1 hide list, NAV-B-HIDE) | `apps/web/src/app/app/events/{page,new,[id],[id]/edit}` | KP2-EVENTS-OWNER-WEB |
| KP-24 | Public event page | not done | no route under `book/[slug]` or elsewhere | KP2-EVENTS-PUBLIC-WEB |
| KP-25 | Ticket purchase | not done for customers | a member can register an attendee; a paid tier mints an invoice with its pay link (`attendee.service.ts:24-150`) | KP2-EVENTS-REGISTER-SERVER, KP2-EVENTS-SETTLE-SERVER |
| KP-26 | Attendee list, QR check-in, ticket page, CSV | partly | check-in by attendee id (`check-in.service.ts:19-60`); no ticket token, page or export | KP2-TICKET-CHECKIN-SERVER, KP2-TICKET-PAGE-WEB |
| KP-27 | `PortalPromo` table | not done | `PromoCode` only (`schema.prisma:6832-6853`) | KP2-OFFERS-SCHEMA-SERVER (extends PromoCode) |
| KP-28 | Promo management page | partly | `app/store/components/promos-panel.tsx`; routes `site.controller.ts:478-520` (codes only) | KP2-OFFERS-WEB |
| KP-29 | Public promo cards | partly | config banner (`book/[slug]/page.tsx:1486-1510`); code box in the cart behind the checkout gate | KP2-OFFERS-WEB |
| KP-30 | Promo click and conversion tracking | partly | `PromoCode.currentUses`, `MarketplaceOrder.promoCodeId`; no offer events (`site.service.ts` `ALLOWED_EVENT_TYPES`) | KP2-OFFER-TRACKING-SERVER, KP2-PROMO-ALL-CHECKOUTS-SERVER |
| KP-31 | `/app/keyportal` dashboard shell | superseded (D-150: the "Your page" hub) | `nav-config.ts:266`; `app/store/components/store-tabs.tsx` | KP2-OWNER-SECTIONS-WEB |
| KP-32 | Overview tab | partly | `overview-mode.tsx`, `dashboard-kpis.tsx`; no registrations | KP2-OWNER-OVERVIEW-* |
| KP-33 | Orders, bookings, tickets tabs | partly | `orders-panel.tsx`; `/app/presence/{orders,bookings}`; SALES-ORDERS-TAB (v1 follow-on, todo) | KP2-OWNER-OVERVIEW-WEB, KP2-EVENTS-OWNER-WEB |
| KP-34 | Customers tab | partly | `customers-panel.tsx`; no filter by door | KP2-OWNER-OVERVIEW-WEB |
| KP-35 | "KEYPORTAL" nav item | superseded (D-150); a second hub entry would break the seven-hub rule | `nav-config.ts:266` "Your page" | none |
| "KP-36" | Not a file. Plan PR 13: 308 from `/book/[slug]` to `/portal/[slug]` | conflict (CUSTOMER-PAGE-HONESTY; links already sent must keep working) | `KEYPORTAL_IMPLEMENTATION_PLAN.md` section 4.3 and PR 13 | KP2-IA-DESIGN reverses it: `/book` stays |

Counts for KP-1 to KP-35: **done 5** (3, 4, 11, 17, 18), **partly 18** (2, 5, 7, 8, 9, 10, 14, 16, 21, 22, 23, 26, 28,
29, 30, 32, 33, 34), **not done 5** (15, 19, 24, 25, 27), **superseded 6** (1, 6, 12, 13, 31, 35), **conflict 1** (20).

## 3. The customer surfaces today

| Address | What it does | Server routes | Gate |
|---|---|---|---|
| `/book/<slug>` | The one customer page: services, products, cart, checkout, promo code, contact, reviews, FAQ | `site/storefront/public/:slug`, `identity/businesses/slug/:slug`, `bookings/public/businesses/:id/{services,staff,slots}` and `POST`, `commerce/public/businesses/:id/products`, `site/storefront/public/:slug/{checkout,gateways,validate-promo,reviews,intake}` | `storeEnabled` false is 404 (CF-56, V1-23). Checkout, gateways and promo check need the store list: 403 `STORE_CHECKOUT_NOT_OFFERED` before any write (D-300, D-304). PayPal and Stripe only with the business's own keys (D-138); WiPay only with its own key and TTD (D-105, D-69); PayPal only for currencies it supports (D-106). Rate limits 5 to 60 a minute per route; honeypot on booking and intake |
| `/book/<slug>/product/<id>` | Product page from the storefront answer | as above | as above; only products added to the store (D-185) |
| `/site/<slug>` | 307 to `/book/<slug>` | none | CUSTOMER-PAGE-HONESTY |
| `/order/<token>` | Order tracking | `marketplace/order-status/:token` | random token; old links still work; customer projection; 30 a minute (D-375) |
| `/pay/link/<token>` | Pay an invoice | `commerce/public/invoice-link/:token/{pay,payment-intent}`, `payments/public/invoice-link/:token/{gateways,checkout,status}` | the link token only (D-07, D-374, D-379) |
| `/public/invoice/<token>` | Invoice and receipt | `commerce/public/invoice-link/:token`, `.../receipt` | the link token only |
| `/quote/<token>` | Read, accept or reject a quote | `commerce/public/quotes/:token` and accept, reject | token |
| `/widgets/booking/<slug>`, `/widgets/cart/<slug>` | Embeddable booking and cart | the same public routes | the same; framing per SWP-STORE-FRAME (todo) |
| `/me/refer` | Customer referral code | `site/storefront/public/:slug/customer-referral` | same answer for every email (D-301); the email with the link is not built |
| `/portal/<token>` | Client portal link the app hands out | `portal/validate` only | **no page**; validate is rate limited (V1-14) and returns internal ids |
| `/pay/<id>`, `/widgets/pay/<id>`, `/public/pay` | Retired "no longer used" pages | none | D-07, pinned by Release 0 |
| `/book`, `/public/book`, `/directory` | Old test forms and a mock directory | raw ids | deleted by HARNESS-REMOVAL (v1 launch, todo) |
| Events, tickets, offers | **none** | owner routes only (`events.controller.ts`) | signed-in members |

Owner side: "Your page" at `/app/store` with Presence and Client portal under it (`nav-config.ts:266-273`); Events sits
under Marketing (`nav-config.ts:358`).

## 4. Target: one portal per business

- **One address.** `/book/<slug>` is the portal home and stays canonical. Sections: **Book, Shop, Events, Offers,
  Receipts, Contact**. The store is the Shop section. The server says which sections a business offers
  (KP2-PORTAL-SECTIONS-SERVER); the page shows only those.
- **Token pages stay where they are.** `/order/<token>`, `/pay/link/<token>`, `/public/invoice/<token>` and
  `/quote/<token>` keep their addresses and rules. New token pages (booking, ticket) follow the same pattern.
  `/portal/<token>` becomes the customer's "My account" (KP2-CLIENT-ACCOUNT-*), so links already sent start working.
- **No rule is loosened.** Receipts have no lookup by invoice number or email. Shop needs store checkout. Payment
  methods come from the gateways answer. KP2-LINK-COMPAT-PINS pins every existing address and gate before any change,
  and stays a required job.
- **Owner side.** Everything stays in the "Your page" hub (D-150). No new nav item.
- **Beta shapes.** The QR campaign page (H1-E3-PUBLIC-QR-BOOKING-WEB) wears the portal header and ends on the booking
  page. A multi-branch business gets a location picker (branch is a filter, D-381). A healthcare business's forms take
  no free text or uploads until health data is admitted (D-381, D-360).

## 5. Packets

46 packets, 66.5 points (XS 0.5, S 1, M 2, L 3). None is larger than L. Server and web are separate packets except the
compat pins and the two live journeys.

| Phase | Packets | Points | What |
|---|---|---|---|
| 6 (beta) | 19 | 23.5 | design, compat pins, store-checkout ruling and switch, sections, portal home, booking link and page, receipt links, locations, QR link, contact source, healthcare form bar, owner sections panel, live journey, gate |
| 7 | 16 | 29.5 | events and tickets (ruling, schema, public read, registration, settlement, pages, check-in), offers (schema, promo on bookings and tickets, pages, tracking), "My account", live journey |
| 8 | 11 | 13.5 | payment-state vocabulary, ledger ruling, single catalogue read, deprecations, SEO, pause and preview, owner overview, embeddable portal, Stage 4 gate |

**Must be in phase 6 for the beta:** all 19. The ones the beta cannot run without are KP2-IA-DESIGN,
KP2-LINK-COMPAT-PINS, KP2-STORE-ENTITLEMENT-DECISION, KP2-PORTAL-SECTIONS-SERVER, KP2-PORTAL-HOME-WEB,
KP2-BOOKING-TOKEN-SERVER, KP2-BOOKING-RECEIPT-WEB, KP2-HEALTH-INTAKE-BAR-SERVER and -WEB, KP2-JOURNEY-PORTAL-BETA and
KP2-BETA-GATE. Per business:

- Audiology provider: booking link and page, QR link, contact source, healthcare form bar, locations (partner clinics).
- HVAC importer: locations, store-checkout switch (if ruled), order receipt link.
- Home-care group: healthcare form bar, booking link and page.

**Can wait:** phase 7 (events, tickets, offers, "My account") and phase 8. If the owner wants "My account" in the beta,
KP2-CLIENT-ACCOUNT-SERVER and -WEB (4 points) can move to phase 6; they depend only on phase 6 packets and on
S3-HD-SUBJECT-RIGHTS for erasure.

Not re-planned, referenced as dependencies: CUSTOMER-PAGE-HONESTY, FU-BOOKING-PAGE-PAYMENT-METHOD,
W11-STOREFRONT-PAYPAL-LIST, SWP-STORE-PUBLIC-POLISH, SWP-STORE-FRAME, SALES-ORDERS-TAB, HARNESS-REMOVAL, NAV-B-HIDE (v1);
H1-E3-DISPATCH-BOOKING-DESIGN, H1-E3-DISPATCH-SCHEMA, H1-E3-PUBLIC-QR-BOOKING-SERVER and -WEB,
H1-FND-ENGINE-ENTITLEMENT-SERVER, H1-FND-BETA-SCOPE-DECISION, H1-S2-JOURNEY-*, S3-HD-SUBJECT-RIGHTS, H2-S4-STAGE-GATE
(programme plan).

Plan edits this implies (not made here): H1-E3-PUBLIC-QR-BOOKING-SERVER should depend on KP2-BOOKING-TOKEN-SERVER;
H1-STAGE2-BETA-GATE should depend on KP2-BETA-GATE; H2-S4-SCOPE-KEYPORTAL-R2R3 closes when these packets are admitted.

## 6. Risks

1. **Breaking links customers already hold.** Mitigation: KP2-LINK-COMPAT-PINS first, required on every later packet.
2. **A second public money door.** Ticket sales and promo codes on bookings add public writes. They reuse the invoice,
   the pay-link token and the paid door; no new payment path. Capacity and promo uses are claimed in one transaction.
3. **`book/[slug]/page.tsx` is 1,783 lines.** Section work must split it into components, or reviews will not hold
   the 15-file limit. KP2-PORTAL-HOME-WEB says so.
4. **Three plans touch booking.** H1-E3 (dispatch and QR), v1 journey F and KP2. KP2-IA-DESIGN depends on the E3 design
   so there is one appointment record and one booking token.
5. **Health data through a public form.** Covered by KP2-HEALTH-INTAKE-BAR-*; without it the beta would breach D-381.
6. **Events are hidden in v1** (NAV-B-HIDE). The events packets must un-hide them only for a business that turned the
   section on.
7. **`portal/validate` returns `businessId` and `contactId` to anyone holding a token** (`portal.controller.ts:91`).
   Low risk today (no page uses it); KP2-CLIENT-ACCOUNT-SERVER removes it.
8. **Estimates for phase 7 are provisional** until KP2-EVENTS-DECISION is ruled.

## 7. Owner questions

1. **Online product orders in the beta.** D-300 and D-304 offer store checkout only to a business that already sells
   online. Should a beta business get it through an owner-set switch per business (recommended), or take product orders
   by quote and invoice only during the beta? (KP2-STORE-ENTITLEMENT-DECISION)
2. **"KP-36".** D-383 says KP-1 to KP-36; the repository has 35. Is there a thirty-sixth idea not in the repository,
   or was the count a slip?

The events questions (free tickets, gateways, seating) and the ledger retirement have recommendations and are packets
in phases 7 and 8; they do not block phase 6.
