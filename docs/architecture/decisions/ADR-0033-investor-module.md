# ADR-0033 - Investor module: its own `investor` schema

- **Status:** accepted (2026-12-02, task M11-4, decision IV-1; design grilled
  with the owner's programmer the same day, answers G1-G18 below).
- **Numbering note:** number reserved at PR time; renumber if ADR-0033 is
  taken by an earlier PR.
- **Replaces:** the deferral of K10 / OE1-OE4 (rapat 27/11, "M11 ditunda") and
  the removal of the `investor` schema in ADR-0024 / ADR-0030. Those records
  stay as history.
- **Builds on:** ADR-0014 (nullable cross-module references), ADR-0018
  (`investor` is an application role, not an organization role), ADR-0031
  (single organization), ADR-0032 (money through dinero).

## Context

IV-1 (2026-11-28) brought M11 back as a **High** priority: investors put money
into the company and receive a share of the profit, and they follow it in
their own portal (`apps/web-investor`). Nothing of it exists: the old
`investor` schema was dropped by ADR-0024/ADR-0030, finance keeps no investor
data, only the "coming soon" pages and the `investor`, `investor_report`,
`investor_portal` permissions remain. Finance already offers the profit of a
locked month (`ExportedProfitService.closedPeriodProfit`, ERP-0153).

The owner's flow (2026-12-02) changed three earlier decisions:

- **IV-8** said the investor never submits from the portal. Now the investor
  **requests** a capital deposit (and a withdrawal) from the portal and the
  owner approves or rejects it.
- **IV-5** said profit sharing is yearly with a percentage per investor. Now
  the frequency is a **global setting** (monthly, quarterly, half-yearly,
  yearly) and the percentage is one global pool.
- The base is the **net profit** (after operating expenses, salaries and
  income tax, which the profit and loss already contains) minus a company
  reserve ("kas perusahaan").

## Decision

1. **A new module `investor` owns a new Postgres schema `investor`** (21
   schemas). Finance keeps no investor data. Every journal and cash movement is
   written through the finance contract (posting service and cash/bank
   service); every payment through the payment contract; investor tables only
   hold the logical ids (ADR-0014).
2. **Company-wide tables, no `organization_id`** (G16). There is one company
   (ADR-0031). The finance calls still pass the single organization.
3. **Three kinds of funds** (IV-2, G1), one `agreements` row each:
   - `capital`: paid-in capital (3-1000), shares in the profit pool. One live
     capital agreement per investor.
   - `loan`: a liability (2-2200 Utang Pinjaman Investor), repaid in **flat**
     monthly installments, principal split evenly plus a fixed return
     (`percent_per_year` in basis points, or one `fixed_amount`) (G14). The
     return is an expense (8-4000 Beban Imbal Pinjaman Investor).
   - `project_fund`: a liability (2-2300 Dana Investor Proyek) financing one
     project; at settlement the principal goes back with a share
     (`margin_share_bps`) of the project margin (5-1600 Bagi Hasil Dana
     Proyek) (G13).
4. **Money movements** are `fund_transactions` (G3, G4, G17):
   - The owner adds an investor together with its **initial capital**: a row of
     source `initial`, received at once, journal posted (Dr cash/bank / Cr
     3-1000).
   - The investor **requests** a capital deposit from the portal (amount,
     transfer date, transfer proof). The owner approves it by choosing the
     receiving cash/bank account: the row becomes `received` and its journal
     is posted in the same transaction. A rejection needs a reason.
   - The investor requests a **withdrawal**; the owner approves; finance pays
     it (Dr 3-1000 / Cr cash/bank). The capital balance never goes negative.
   - Loan disbursements and project funds are recorded by the owner only:
     their terms are negotiated (G2).
5. **Profit sharing** (IV-5 revised, G6-G12):
   - Versioned global settings (`profit_sharing_settings`): frequency, the
     investors' pool share, the reserve share, and a minimum cash balance. A
     version starts on the first day of a calendar period of its frequency, so
     a change applies from the next period (G11).
   - One `profit_sharing_periods` row per calendar period, computable only when
     every month in it is locked. Steps, all stored for the portal breakdown:
     profit after tax → minus carried loss (G12) → minus project-fund shares
     settled in the period (G13) → minus reserve → distributable → x pool
     share = investor pool.
   - The pool is split by each investor's **average daily capital** in the
     period (G7).
   - The pool plus earlier deferred shares is cut so the cash/bank ledger
     balance at period end stays above the minimum (G8, G10); the cut is
     **deferred** to the next period (G9).
   - Approval by the owner accrues Dr 3-4000 Prive dan Dividen / Cr 2-1900
     Utang Bagi Hasil; finance pays each investor line.
6. **Portal login** uses the existing invitation pipeline:
   `auth.user_invitations.type = 'investor'` (no organization role); claiming
   grants the application role `investor` (ADR-0018) and fills
   `investor.investors.user_id`. Built in M11-7, together with the investor
   login gate.
   - **The emailed link opens `apps/web-investor`, not `apps/web-admin`**
     (G19). Today every claim link is `${APP_WEB_URL}/invite/<token>`
     (`src/app/user/adapters/queue-mailer.ts`); an investor invitation uses a
     new investor portal base URL (proposed env `INVESTOR_WEB_URL`) and the
     claim page lives in `apps/web-investor`. The web-admin claim page refuses
     an `investor` token, and after claiming the investor lands in the
     investor portal, never in web-admin.
7. **Numbering**: `investor.code_numberings` (investor, agreement,
   fund_transaction, profit_sharing_period, project_fund_settlement, report).
8. **Posting roles** (application vocabulary, defaults seeded as `'*'` rules,
   accounts proposed and to be confirmed by Bella): `investor_capital`
   (3-1000), `investor_loan_payable` (2-2200), `investor_project_fund`
   (2-2300), `investor_loan_return_expense` (8-4000),
   `project_fund_share_expense` (5-1600), `profit_distribution` (3-4000),
   `profit_share_payable` (2-1900); events `investor.capital_received`,
   `investor.loan_received`, `investor.project_fund_received`.

### Tables

`investors`, `agreements`, `fund_transactions`, `loan_installments`,
`profit_sharing_settings`, `profit_sharing_periods`, `profit_sharing_lines`,
`project_fund_settlements`, `reports` (summary published to investors, IV-6),
`code_numberings`. Canonical definition: `docs/database/docs.dbml`, module
Investor.

## Grill answers (2026-12-02)

| # | Answer |
|---|---|
| G1 | All three kinds of funds are in the schema |
| G2 | The portal requests capital only; loans and project funds are created by the owner |
| G3 | A request carries amount, transfer date, proof; approval = money received, journal in the same transaction; rejection needs a reason |
| G4 | The initial capital is a fund row of source `initial`, received at once, with its journal |
| G5 | New schema `investor` |
| G6 | One global percentage, the pool split in proportion to capital |
| G7 | Capital weight = average daily balance in the period |
| G8 | "Kas perusahaan" = reserve percentage, then capped by a minimum cash balance |
| G9 | The capped part is deferred to the next period |
| G10 | Cash balance = cash/bank ledger balance at period end |
| G11 | Calendar periods; a frequency change applies from the next period |
| G12 | A loss is carried forward and absorbs later profit |
| G13 | Project fund: liability, principal back + % of project margin, deducted before the pool |
| G14 | Flat loan: principal split evenly + fixed return, monthly |
| G15 | Invitation through `auth.user_invitations` type `investor` |
| G16 | No `organization_id` on investor tables |
| G17 | Withdrawal is built now: investor requests, owner approves, finance pays |
| G18 | The seeder posts real journals; four new accounts (2-2200, 2-2300, 5-1600, 8-4000) |
| G19 | (added after the grill, 2026-12-02) The investor invitation link opens `apps/web-investor` (own claim page, own base URL), not `apps/web-admin` |

## Consequences

- `docs.dbml` gains the Investor module (10 tables, 11 intra-schema refs, 0
  cross-module refs); `AGENTS.md` and `docs/database/` count 21 schemas.
- Migration `20261201222939_erp0248_investor_schema` creates the schema only;
  no other schema changes. `finance.journal_entries.source_module` is not
  widened: the seeded deposits post through the finance cash/bank service
  (`source_module = finance`, `source_type = investor_fund_transaction`).
  Whether M11-5 posts as `investor` (needs the CHECK widened) is decided there.
- The money module gains `percentOf(minor, bps)` (half-even), the first step of
  ADR-0032's planned percentage helper.
- Not in this ADR's task (M11-4): services, routes, screens (M11-5), the
  profit-sharing calculation and the project margin contract from `project`
  (M11-6, Dafrin), the portal, the investor login gate and the invitation type
  in code (M11-7), the `payment_allocations.payable_type` values for investor
  payouts (M11-5/M11-6).

## Implementation decisions (ERP-0254, 2026-12-02)

M11-5, M11-6 and M11-7 were built together in one PR (ERP-0254) after a second
grill with the owner's representative (questions Q1–Q28, opencode question
tool). The decisions that add to or narrow the ones above:

| # | Decision |
|---|---|
| Q1, Q3 | One PR for backend, web-admin and web-investor, profit sharing included |
| Q4 | Accounts as proposed (R-1, Bella to confirm); an investor may cancel its own request while `submitted`; no withdrawal limit except the capital balance, pending withdrawals reserve it (R-6, Aqim to confirm) |
| Q5, Q6 | Portal login like web-employee: email or username + password, forgot/reset, no Google; device verification (IV-9) built now |
| Q7 | Invitation type `investor`, env `INVESTOR_WEB_URL`, claim grants app role `investor` and fills `investors.user_id`; web-admin refuses investor tokens |
| Q8 | Every investor payout goes through the payment module: allocation types `investor_withdrawal`, `investor_installment`, `investor_profit_share`, `project_fund_settlement` |
| Q9 | Locale: web-admin pages in the `finance` namespace, the portal in a new `investor` namespace |
| Q12, Q13 | Provisional project margin (R-3, Aqim to confirm): contract value − non-voided project costs, only for a `closed` project; margin ≤ 0 gives no share but the principal is returned. `ProjectLookupService.projectMargin` is added by this PR (Dafrin reviews) |
| Q14 | Demo settings (quarterly, pool 30%, reserve 10%, minimum cash Rp 50.000.000) |
| Q15 | Minimal yearly report: revenue, profit after tax, profit shared (new column `reports.profit_shared`), owner summary; publish/withdraw |
| Q16, Q17 | IV-9 is owned by the investor module: table `investor.trusted_devices` (hashed device token in a signed httpOnly cookie), 8-digit code in Redis for 5 minutes; trust 30 days; revocable; every device revoked on password change/reset and on deactivation. The auth schema is untouched |
| Q18–Q20 | Portal PDF/Excel export (audited), installment reminders H-7/H-0, notification of new requests to the owner, emails to the investor on decisions, owner dashboard card |
| Q22 | Investor claim asks username, password and phone only |
| Q23, Q28 | Portal layout with a sidebar like web-employee; menu Dasbor (one full page), Request, Laporan, Profil |
| Q24 | An investor with capital or a running loan/project fund cannot be deactivated; deactivation closes portal access |
| Q25 | Daily capital weight: a deposit counts from its received date, a withdrawal from its paid date |
| Q26 | Project-fund settlement is created by the owner from a "ready" list, never automatically |
| Q27 | A period is computable only when all its months are locked, recalculable while draft, frozen once approved (cancel only while no line is paid) |
| Q29 | G13 narrowed: the margin share is "deducted before the pool" by its approval accrual (expense 5-1600 inside profit after tax), not a second time in the formula; `project_fund_share` on the period is information only |

Ledger consequences: an installment payment first accrues its return (Dr
8-4000 / Cr 2-2200), then the payment clears the whole installment from
2-2200; an approved settlement accrues the margin share (Dr 5-1600 / Cr
2-2300), then the payment clears principal + share from 2-2300. Journals still
post with `source_module = finance`.

## Alternatives considered

- **Tables in `finance`.** Rejected: finance would own investor identities,
  portal data and agreements, blurring the module boundary; `finance` already
  stays free of investor data by design (ERP-0153).
- **Per-investor percentage (IV-5 as first written).** Rejected by the owner's
  flow: one global percentage, split by capital, needs no edit when an
  investor joins or adds money.
- **Organization-scoped tables.** Rejected (G16): one company, and the investor
  portal is a person's view, not an organization member's.

## Amendment 2026-12-02 (ERP-0256): no device verification

The owner dropped IV-9's device step: the investor portal signs in with
username or email and password only, like web-employee. Removed with it:
table `investor.trusted_devices` (migration
`20261202133446_erp0256_drop_investor_trusted_devices`), the signed device
cookie, the 8-digit email code (Redis), `/device/*` and `/me/devices*` routes,
the `investor_device.*` audit actions and the Better Auth password-change
listener port that only revoked devices. A password change still signs out the
investor's other sessions. Rows Q5 and Q16-Q17 above are historical. The
portal gained `GET /me/account` and `POST/DELETE /me/photo` (the profile page
photo, through `ExportedUserService`), because `/users/me*` stays a web-admin
surface.
