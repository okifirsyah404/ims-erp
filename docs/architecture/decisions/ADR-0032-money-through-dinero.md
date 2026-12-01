# ADR-0032 - Money goes through one module built on dinero.js

- **Status:** accepted (2026-12-01, programmer B; recorded in the M06-3 grill
  session). Phase 1 implemented in M06-3 (ERP-0225); phase 2 planned as M06-15.
- **Numbering note:** number reserved at PR time; renumber if ADR-0032 is
  taken by an earlier PR.
- **Amends:** ADR-0002. Its storage rule stands unchanged (integer IDR minor
  units in `bigint` columns, a plain integer on the wire). Only its rejected
  alternative "JS decimal library dependence" is reversed: money arithmetic and
  formatting now go through a library, on integers.
- **Tasks:** M06-3 (phase 1), M06-15 (phase 2), both in
  `docs/adjustment/5-pengerjaan/peta-kode-oki.md`.

## Context

The M06-3 audit found the same bug class in many places: a value stored in sen
shown as rupiah (asset `formatMoney` did not divide by 100), rupiah sent as sen
(disposal proceeds, manual depreciation), and seeders writing rupiah figures
into sen columns (a Rp 2.500.000 multimeter stored as Rp 25.000). Every screen
had its own `(minor / 100).toLocaleString()` or `Math.round(Number(x) * 100)`,
some following the browser locale.

Calculations are just as scattered: about 83 backend sites in 9 modules and 19
web previews, with four rounding behaviours (BigInt half-up, float
`Math.round`, floor to whole rupiah, ceil for gateway charges) and invoice
totals that multiply a float quantity without rounding. Neither ADR-0002 nor
the data dictionary states a rounding rule.

## Decision

1. **Storage does not change.** `bigint` sen, `mode: 'number'`, no migration
   (ADR-0002). The ERP has one currency, IDR; there is no multi-currency
   support. `currency_code` columns stay as they are.
2. **One money module:** `@ims-erp/common/money`
   (`packages/common/src/money/index.ts`), built on **dinero.js 2.0.2** with the
   number calculator and dinero's `IDR` (exponent 2). Backend, web admin,
   employee portal, landing site and customer portal import it; no app keeps
   its own money formatter or parser.
   - `rupiah(whole)` whole rupiah to sen, for fixed amounts in code (seeders).
   - `toMinor(text)` / `fromMinor(minor)` rupiah text typed by a person to sen
     and back, parsed as an exact decimal, never through a float.
   - `formatIdr(minor, options)` the only money formatter. Admin and employee
     screens show `Rp 2.500.000,00` (`formatAmount` for bare numbers in dense
     tables); printed documents keep their layout (`fraction: 'auto'`,
     `prefix: 'tight' | 'space'`); the public website and customer portal show
     whole rupiah `Rp 38.500.000` and keep receiving rupiah from the public API.
   - Money is formatted in `id-ID` whatever the UI language.
3. **Rounding (phase 2, M06-15).** Default **half-even** (banker's rounding)
   to the sen. Named exceptions, kept because they are rules rather than taste:
   - PPh 21, BPJS and PKP round **down**, as the tax rules require.
   - Payment gateway charges round **up**, so a customer never underpays.
   - Depreciation and deferred revenue split with `allocate` (the remainder
     goes to the last period), so no sen drifts.
   - Tax amounts (PPN, PPh) are computed **to the sen**, replacing decision T-5
     (whole rupiah per document). If the Coretax/DJP export requires whole
     rupiah, round half-even only when exporting, and record the difference.
4. **SQL keeps exact sums.** `SUM(bigint)` stays in PostgreSQL. Per-row
   `ROUND(qty * price)` moves to JS through the money module (phase 2).
5. **Phasing.** Phase 1 (M06-3) changes formatting, parsing and seed data only.
   It changes no rounding rule. Phase 2 (M06-15) moves every calculation
   (backend services and web previews together, so a preview always equals the
   server result) and deletes `apps/backend/src/utils/money.util.ts`.

## Consequences

- Display code is one import; a sen-as-rupiah bug becomes a test failure in
  `packages/common/test/money.test.ts` rather than a screen to notice.
- Rupiah text that is not a plain decimal (`1e3`, `12abc`, `+5`) now parses to
  `NaN` instead of a number; `MoneyInput` never produces such text.
- Report tables that followed the browser locale now always use `id-ID`
  grouping.
- Dev databases seeded before M06-3 are corrected by the next `drizzle:seed`
  (seed items, products and the demo purchase order are overwritten with their
  seed amounts). Stock movements already written keep their old unit cost; drop
  and re-seed the dev database for clean stock values.
- Phase 2 changes some results by about one sen (half-even instead of half-up,
  invoice totals that were never rounded). Journals already posted are not
  recomputed. The owner is told through `docs/adjustment` (decision recorded
  with M06-3).

## Alternatives considered

- **`numeric` columns holding rupiah decimals.** Rejected in the grill session:
  a migration of about 123 columns for no precision gain at IDR magnitudes.
- **Keep hand-written integer helpers** (`money.util.ts`). Rejected: they cover
  only part of the backend, the browser cannot share them, and they encode
  half-up only.
- **Uniform half-even everywhere, tax and gateway included.** Rejected: it would
  break the tax rules and could undercharge a gateway payment.
