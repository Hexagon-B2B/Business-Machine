# STAGE-02-HEXAGON-B2B-OS-v1.0.3 [FROZEN]

Freeze date: 25 December 2026
Builds on: STAGE-01-HEXAGON-B2B-OS-v1.0 [FROZEN] at `39e1788c88140356f608200632470430eb9cbf95`
Source of truth: GitHub `Hexagon-B2B/Business-Machine` branch `main`
Feature commit: `cacd0378a1aa62a33bd62694d670cc23ca13dcfb`
Tip (includes this handoff): `762c3e1d08bbd74234f78b981c303596ec0741a2`
Live app: https://hexagon-b2b-os.vercel.app
Supabase project: `uigncohufvzhcgngwluj`
Package: `hexagon-b2b-os@1.0.3`

This file is the handoff. Read it before changing code. Do not paste a second copy of the app into chat.

## What changed in this stage (only these two)

### 1. Contact No Promo restored
- New contact and Edit contact both have a **No promo / do not send promotions** checkbox.
- Value is stored on `contacts.metadata.promo_opt_out` (boolean). Existing flags are preserved.
- Company contact list shows a yellow **No promo** badge.
- Contacts page has a filter: All promo / Promo OK / No promo.
- Export CSV respects the filter and still writes the **No Promo** column (`Yes` when opted out).
- Filename includes the promo filter so the download is identifiable.

### 2. Phone usability for Won invoice entry
- Invoice number and PO inputs use a larger `.invoice-input` (48px+, 16–18px font on phone).
- Invoice row stacks to a single column under 900px so the number field is full width.
- Contact form two-column rows stack on phone.
- Modals become bottom sheets on phone (full width, 92dvh, larger close target).

## Still locked (unchanged from Stage 01)
- Quotation package math, quote numbers, stages, Won gate, company save (`hq_location`), contact edit by id, rental lock, P&L replace rule.
- Profit = (Sale − Transfer price) − Transport − Other cost.
- Returned and Free excluded.
- Do not replace `CompanyDetail.jsx` with a stub.
- Service tickets remain unbuilt.

## How to resume
1. Clone `Hexagon-B2B/Business-Machine` at this Stage 02 commit or later on `main`.
2. Read this file before editing.
3. Change one concern. Run `npm run build`. Push the whole file, never a stub.
