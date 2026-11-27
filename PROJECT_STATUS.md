# PROJECT_STATUS – 05 BloomShop

**Status:** complete except the limitations below.

## Links
- Repo: https://github.com/ArmanGrigoryan/bloomshop (branch `main`)
- Live demo: https://bloomshop-flame.vercel.app (Vercel Hobby + Neon free Postgres, eu-central-1)
- Demo logins (fake): `owner@bloomshop.demo` (owner), `staff@bloomshop.demo` (staff), password `demo1234`

## Architecture
Same foundation as 01-04, new domain: Category/Product/Variant (stock, low-stock level, seasonal months), DeliveryZone (postcode prefixes, fee, free-over), Setting (windows, closed weekdays, lead days, per-window limit), Order/OrderItem (snapshots). Pure rules in `src/lib/rules.ts`; `src/lib/shop.ts` prices carts server-side and creates orders in a transaction with an advisory lock per date and atomic stock decrement. Cart is client-only (localStorage); status workflow differs for pickup vs delivery.

## Verified (actually run)
- `npx vitest run`: 23 passed (seasonal ranges incl. year wrap, zone matching and fees, date/window validation, workflow, server pricing, client price ignored, empty cart, season enforcement, stock decrement/restore on cancel, oversell rejected with untouched stock, multi-line rollback, 4 simultaneous orders for 2 items -> exactly 2 succeed, per-window limit, past/too-soon/closed/bad window).
- Playwright e2e locally: 4 passed (shop -> cart -> checkout with zone + free delivery summary, gift message, order placed, cart emptied, staff sees low-stock alert, order queue and prep sheet, only the next status offered, status follows on customer page, cancel; out-of-season product not orderable; staff blocked from owner pages; EN/NL/FR homepages).
- Playwright e2e against the production URL: 4 passed.
- `npm run build`, `npx tsc --noEmit`, `npx eslint src prisma` clean; `node scripts/check-i18n.mjs` ok.

## Known limitations
- No emails/payments (simulated). No product create/delete UI; no product photos (drawn illustrations); no customer accounts.
- Pickup has no address/time-slot capacity beyond the shared per-window order limit.
- Accessibility audit / Lighthouse not run; layouts not screenshot-reviewed. Print stylesheet only hides the admin sidebar and controls (printing not tested in a browser).
- Demo and production share one Neon database; `npx prisma db seed` resets it. E2E runs leave a few cancelled `e2e-*@example.com` orders behind.

## Next action
Project 06 (DineFlow).
