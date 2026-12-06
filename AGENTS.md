# IMS / Entragate ERP — Agent Instructions

ERP for an Indonesian access-control business (hardware, software, installation,
maintenance, projects, subscriptions). Monorepo: Bun workspaces + Turborepo,
Elysia backend (`apps/backend`), React/TanStack web admin, Better Auth,
Drizzle ORM (Relational v2) on PostgreSQL.

This file is short on purpose. **Working scope: `docs/adjustment/`** (Indonesian;
decisions approved by the owner, designs, step plan, implementation rules).
Read in this order:

1. `docs/adjustment/README.md` — step guide with statuses (where we are)
2. `docs/adjustment/5-pengerjaan/README.md` — implementation rules; then only
   the task entry in `peta-kode-dafrin.md` / `peta-kode-oki.md`
3. `docs/architecture/runbook.md` — commands before you invent any
4. `docs/plan/progress.md` — official log and next executable task

**Source of truth, in this order:** (1) `docs/adjustment/` for the *target*
behaviour (roles, flows, forms, menus, priorities); (2) the code for the
*current* behaviour; (3) `docs/database/docs.dbml` for persistence. **Do not
take roles, flows, endpoints or request/response shapes from
`docs/architecture/` (including `role-permission.md`), `docs/integrations/` or
`docs/plan/kontrak/modul/`:** they are background, partly stale (e.g. 17
roles, organizations, `security-and-access.md` 19 roles), and are corrected only
through their planned tasks. When they disagree with `docs/adjustment/` or the
code, ignore them and verify in code. Read them only when a task entry points
to them: `docs/architecture/architecture.md` (boundaries),
`stack-compatibility.md` (versions), `api-conventions.md`,
`testing-strategy.md`, `docs/architecture/decisions/` (ADR history),
`docs/plan/backlog.md` (ERP ledger), `.agents/docs/skills.md` (skills).

## Starting work

- **Current program: `docs/adjustment/`.** Start every session at
  `docs/adjustment/README.md` (step guide with statuses) and the plan of the
  current step (e.g. `docs/adjustment/4-rencana-kerja/rencana-langkah-7.md`).
  Claim the task against `backlog.md` (stable `ERP-*` IDs) and respect the
  step order and dependencies. Do not jump forward over failing gates.
- **Every code task follows `docs/adjustment/5-pengerjaan/README.md`:** open
  only the files listed in the task entry of `peta-kode-dafrin.md` /
  `peta-kode-oki.md` (each has a copy-paste AI prompt), write the work UAT
  file in `docs/adjustment/5-pengerjaan/uat/`, log every failed step as
  `<task>-F<n>`, and push only when all steps are Valid.
- `docs/adjustment/` is written in Indonesian by owner decision (exception to
  the English-docs rule below); code, identifiers and this file stay English.
- Keep work small and verticals complete: a slice isn't done until backend,
  UI, migration, seed, and tests all reflect the same reality.

## Command status (learned the honest way)

**Verified** = actually executed here and the outcome recorded. Everything
else is _proposed_: verify before claiming it works. Full list with outcomes:
`runbook.md`.

| Command                                                         | Where                             | Status                                                                                                                                                                                     |
| --------------------------------------------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `bun install`                                                   | repo root                         | ✅ verified 2026-10-28/29 — clean installs (nest removal, dicebear add)                                                                                                                    |
| `bun run dev`                                                   | repo root                         | ✅ verified 2026-10-29 — `turbo run dev`; live HTTP bring-up (auth 200, Redis, 401 envelope)                                                                                               |
| `bun run lint` / `test` / `typecheck`                           | repo root, fans out per workspace | ✅ verified 2026-11-20 — lint 0 errors; `test` 7/7 tasks (backend 1232, web-admin 119, locales 98, web-landing 24, web-customer-portal 60). ⚠️ root `typecheck` does **not** cover web-admin (no script): use `cd apps/web-admin && bunx tsc -p tsconfig.app.json --noEmit` (also part of `build`). The two Astro apps are checked with `astro check` (`bun run typecheck` inside each) |
| `bun run drizzle:generate` / `drizzle:migrate` / `drizzle:seed` | `apps/backend`                    | ✅ verified 2026-11-19/21, re-squashed 2026-11-24 — ADR-0024 **baseline**: **one migration per Postgres schema**, `database/migrations/20261123204301_create_auth_schema` … `20261123204332_create_warehouse_schema` (20 folders, 1 `base` + 19 chained `diff` snapshots; 20 schemas, 176 `CREATE TABLE`, 0 cross-schema `REFERENCES`). The 33-folder chain this replaced (20 baseline folders + 13 incremental ones, including a duplicated `20261123015149_erp0114/erp0116` pair) is gone from the tree — git history only, no `migrations-archive/v4`. The re-squash was verified **without** a database: the 20 folders concatenate to the same 758 statements as one `generate` from `drizzle/schemas/*.schema.ts`, `check` reports "Everything's fine", `generate --explain` reports `no_changes`. Earlier single baseline (`20261120061847_last_daredevil`) is not in the tree (git history only; `database/migrations-archive/` holds just `v1`); `migrate` + `seed` were last applied to a throwaway local database on 2026-11-21 (second `seed` inserted 0 rows) and that proof still stands for the DDL, which did not change. The pre-ADR-0024 chain is archived in `database/migrations-archive/v1` and is not applied. All use `bunx --bun drizzle-kit` (`--bun` is required: the driver is `drizzle-orm/bun-sql`). Seed content is deterministic (`faker.seed`). The old "blocked on main" note (branching snapshot chain) is resolved by the baseline; see `runbook.md` |

> The previous NestJS backend (`apps/backend-nest`, package `backend`) was
> deleted 2026-10-28; its verified-command history is superseded. Docker
> images/CI exist for deploy; local backend Dockerfile is still open work
> (see `runbook.md`, `backlog.md`).

## Hard rules

- **Stack is fixed.** Bun workspaces, Elysia backend (`apps/backend`),
  Better Auth (direct integration into the Elysia plugin chain), Drizzle ORM
  with the `bun-sql` driver (`drizzle-orm/bun-sql`), PostgreSQL, Bun
  `RedisClient` cache.
  Do not add a second ORM, auth system, or package manager. Do not fall back
  from Relational v2 (drizzle-orm 1.0.0-rc.5 channel) to v1 relations.
- **Domain boundaries.** `apps/backend/src/app/<module>/` owns its module.
  Controllers do HTTP only; services own use cases; repositories own Drizzle
  queries. No controller or service may inject `DRIZZLE_TOKEN` — if a service
  needs data it does not have, add a repository method, not a query.
  Cross-module access goes through the owning module's exported contract or
  service via DI token, never another module's repository.
- **Schema segregation (ADR-0024, ADR-0026, ADR-0033).** 21 Postgres schemas (`auth`,
  `location`, `company`, `customer`, `supplier`, `product`, `warehouse`,
  `inventory`, `sale`, `procurement`, `finance`, `tax`, `payment`, `project`,
  `ticket`, `human_resource`, `document`, `notification`, `audit`,
  `automation`, `investor`) and 236 tables (`validate-dbml.ts`, 2026-12-06, ERP-0291); each
  business module owns exactly one of them. Two exceptions are by design: the
  `user` and `organization` backend modules both live in the `auth` schema
  because Better Auth owns those tables (the standalone `organization` *schema*
  with branches/departments/positions is gone), and the `webhook` module has
  **no schema**: it is the inbound provider HTTP edge and delegates to the
  exported webhook services of `payment` and `automation`. There is no central numbering module: every schema owns a
  `code_numberings` table and a `<Module>NumberingService`. No module reads or
  writes another module's tables or imports its repository; ownership and the
  contract methods are in `docs/database/module-ownership.md`. Removed modules
  (`accounting`, `aftersales`, `assets`, `catalog`, `code-number`, `crm`,
  `licensing`, `portal`) and the schemas `organization`, `payroll`, `approval`,
  `budgeting`, `commerce` must not be reintroduced. The `investor` schema came
  back through ADR-0033 (decision IV-1, task M11-4: company-wide, no
  `organization_id`); **pending exception:** decision PP-8 (B-38) adds a `website` schema, only through its ADR; pre-refactor docs that mention them are
  historical and say so.
- **Cross-module references are nullable.** A column that points at another
  module's table (including `auth`) is a plain nullable id column - no
  cross-schema foreign key, no `NOT NULL` (ADR-0014, the `elysia-module` rule
  3.2 set). Presence is a service-layer fact, checked by the owning module's
  `resolve*`/`assert*` contract before the write. Intra-module foreign keys
  stay real foreign keys and keep their own nullability.
- **Auth and ownership are server-side facts.** Every endpoint enforces
  role permissions and record ownership, including exports. Frontend permission
  checks are UX only.
- **Migrations are append-only.** Preserve historical migrations/snapshots.
  Generate new migrations with the script above, inspect the SQL, test against a
  local database you can drop and recreate (`drizzle-kit push` only ever runs
  against such a database). Never migrate a production database or run
  destructive operations against unknown `POSTGRES_URL` values.
- **Never run `auth:generate`.** The `@better-auth/cli` 1.4.x generator
  regresses `apps/backend/drizzle/schemas/auth.schema.ts` (drops
  `pgSchema('auth')`, pluralized table names, and relations — verified
  2026-10-30). The script path is stale too. Change the auth schema via
  hand-written, append-only edits to that file instead, and keep
  `auth.schema.ts` aligned with the Better Auth core tables it mirrors.
- **Soft deletes.** Rows are never hard-deleted by feature code; master data
  referenced by financial transactions cannot be hard-deleted at all
  (`drizzle-soft-deletes` skill).
- **Datetimes.** All timestamps are unix milliseconds (`unix-timestamp.ts`
  custom types). Business dates are Asia/Jakarta; operational timestamps are UTC.
- **Money.** Ledger-grade amounts are exact integer IDR minor units
  (rupiah cents) — never floats (ADR-0002). IDR is the only currency. Every
  conversion, format and calculation goes through `@ims-erp/common/money`
  (dinero.js, ADR-0032): `rupiah()` for fixed amounts in code (seeders),
  `toMinor`/`fromMinor` (web: `rupiahToMinor`/`minorToRupiah`) for typed
  rupiah, `formatIdr`/`formatAmount` on screen. No app writes its own
  `/ 100`, `* 100` or money formatter. Rounding is half-even to the sen with
  the named exceptions in ADR-0032 (phase 2, M06-15, moves the remaining
  backend calculations).
- **Timestamps in Better Auth options are seconds; Redis cache TTLs are
  milliseconds.** Do not mix units.
- **Secrets never committed or printed.** Inspect variable _names_ only;
  redact connection strings and tokens in logs, docs, and reports.
- **Language.** All code comments, docs, and identifiers in English. Business
  UI copy defaults to Indonesian (preserve any established convention).
- **User-facing text is translated, never hardcoded.** Every string shown in
  `apps/web-admin` must exist in **both** English (`en`) and Indonesian (`id`).
  See "Internationalization" below.
- **Honesty.** Never mark work implemented, verified, or accepted without
  evidence. Distinguish `planned / in-progress / implemented / verified /
accepted / blocked`. Automated tests passing is not business acceptance.
- **Every code update writes to the plan docs.** Any change to code,
  migrations, seeders, or tests updates `docs/plan/progress.md` (dated entry
  with exact commands and outcomes) and `docs/plan/backlog.md` (claimed
  `ERP-*` status moved with evidence) in the same change — never in a
  follow-up. Statuses live in `progress.md`, `backlog.md`, and
  `docs/plan/features.md` (feature rollup grouped todo / in-progress /
  done); `features.md` moves with any `backlog.md` status change, and
  `progress.md`'s "next task" is refreshed when you stop working.

## Backend (`apps/backend`)

Boundary changes are reviewed against four skills. Read the relevant one
**before** editing a module, not after:

| Skill                       | Governs                                                                     |
| --------------------------- | --------------------------------------------------------------------------- |
| `elysia-module`             | module folder set, one Postgres schema per module, what may cross a boundary |
| `elysia-layered-architecture` | controller/service/repository split, `errors/`, `adapters/` (external-system ports), queues, optional `middleware/` and `utils/` |
| `elysia-tsyringe`           | module containers, composition root, resolve at the HTTP boundary            |
| `tsyringe`                  | `InjectionToken<T>` typing, constructor injection, lifetimes                 |
| `faker`                     | `@faker-js/faker` in database seeders: determinism (`faker.seed`), anchor-based idempotency, column-type mapping, what must never be faker-generated |

**Module shape.** `app/<module>/` = `container.ts` exporting
`register<Module>(container)`, optional `index.ts` public entry, `contracts/`
(interfaces + zod), `constants/di.ts`, `repositories/`, `services/`
(`*.service.ts` files only), `controllers/`, `errors/`
(`*.errors.ts`, domain errors extending `AppError`), optional `adapters/`
(external-system port implementations, no file suffix — "gateway" naming
is reserved for websocket gateways), optional `utils/` (pure helpers),
optional `middleware/` (module middleware/hooks; reserved — create only
when needed), optional `queues/`. Controllers only — there is **no
`routes/` directory**.

**Registration and mounting are split across two files.** `src/index.ts`
calls each `register<Module>(container)` and applies the cross-cutting
plugins (i18n, CORS, logger) before `.listen()`. `src/app/app.ts` owns every
`.use(<Module>Controller.plugin())` inside a `createApp()` **factory** — not
a module-level `const app`. Controllers resolve inside `plugin()`, so the
container must be populated first; an eagerly-built instance would make
correctness depend on hoisted import order between the two files. Adding an
endpoint means registering in `index.ts`, mounting in `app/app.ts`.

**Shared layers — never re-implement per module:**

- `src/http/response.ts` — `ok` / `created` / `noContent` / `okPaginated` /
  `errorEnvelope`. Success envelopes omit `errors`; `errorEnvelope` always
  carries it. `noContent()` returns **200**, not 204, so existing clients keep
  parsing.
- `src/http/errors.ts` — `AppError` base, `DomainHttpError`,
  `NotGlobalAdminError`, `toErrorResponse`. New domain errors extend `AppError`.
- `src/http/plugin.ts` — `domainPlugin({ name, prefix, tags, guards })`. Never
  hand-roll `new Elysia()` plus guard wiring. Guards:
  `none | session | erp | erp+session`.
- `src/di/tokens.ts` — `DRIZZLE_TOKEN` / `REDIS_TOKEN`, re-exported by
  `di/provider.ts`. Token types come from the real contract; a bare `Symbol()`
  without `InjectionToken<T>` is a defect.

**URL layout.** Admin surfaces live under `/admin/*` (`/admin/users`,
`/admin/audit`, `/admin/invitations`, `/admin/payments/gateways`,
`/admin/customers/portal-accounts`). Business modules use their own prefix
(`/sales`, `/inventory`, `/procurement`, `/finance`, `/taxes`, `/payments`,
`/projects`, `/tickets`, `/human-resources`, `/documents`, `/suppliers`,
`/customers`). External entry points have exactly one URL and **no aliases**
(nothing is deployed, ADR-0024 Q34): provider webhooks at
`/webhooks/{xendit,singapay,whatsapp}`, the machine license API at
`/projects/api/v1/licenses`, the website API at `/projects/public/v1` and
`/products/public/v1/catalog`, quotation render at
`/sales/public/v1/render/quotations`, public share links at
`/documents/public/v1/shares`, the customer portal at `/customers/portal/v1`.
List endpoints return the shared pagination contract (`okPaginated` with
`TPaginationMeta` from `@ims-erp/common`, query parameters `page` and `limit`);
the Astro apps read the same envelope types. Self-service `/users/me*`
and the public `/invitations/claim/:token`, `/username-availability` stay
un-prefixed — they must not inherit the admin guard. Route moves change the
backend **and** `apps/web-admin` (typed calls, sidebars, `routeTree.gen.ts` in
the same change); a backend-only move is an incomplete change.

## Feature module lifecycle

Creating, updating, or deleting a feature module — and any backend feature
work that adds or changes endpoints, services, repositories, Drizzle schemas,
or migrations — passes through two gates **before** code and one **after** it.
The schema contract is 236 tables across 21 schemas; nobody holds it in their
head, and inventing a column or a cross-module link is the most expensive
mistake available here.

**Gate 1 — read `docs/database/` first.** The read protocol is owned by the
`erp-database-schema` skill; follow its order:

1. `docs/database/docs.dbml` — canonical persistence contract. Never read its
   ~5,500 lines linearly: `grep -n "^// MODULE:" docs/database/docs.dbml`,
   then read the header note and the tables of your module plus the tables of
   any module you reference.
2. `docs/database/module-ownership.md` — who owns which schema, the cross-module
   contract methods (`resolveX` / `assertXOwnedBy`); every business module has
   exactly one schema (the old Inventory two-schema exception is gone, and
   ADR-0026 gave product and warehouse their own schemas; `user` and
   `organization` share `auth`).
3. `docs/database/integrity-and-consistency.md` — FK policy, soft delete,
   uniqueness, concurrency, status vocabularies.
4. `docs/database/data-dictionary.md` — column conventions (uuid pk, tenant
   column, datetimes, money, quantity, codes).
5. `docs/database/logical-references.md` — mandatory when the change crosses a
   module boundary.
6. `docs/database/implementation-phases.md` — the history of ADR-0024 (P0-P8),
   what was verified and what is still open; read it for that context only.

Say which of these you skipped and why. `docs/database/docs.dbml` is canonical:
when a Drizzle schema file and `docs.dbml` disagree, `docs.dbml` wins and the
Drizzle file is the bug.

**Gate 2 — grill the design with the `grill-me` skill.** Run
`.agents/skills/grill-me` on the plan before writing code: a relentless
interview to sharpen a design, not a rubber stamp. Its frontmatter sets
`disable-model-invocation: true`, so it must be invoked explicitly — that is
what this rule is for.

- Its `SKILL.md` delegates to a `grilling` skill that is **not installed in
  this repo**. If `grilling` is unavailable, run the same relentless-question
  pass manually over: module ownership, tenant scoping (`organization_id`),
  soft delete (`deleted_at`), money/datetime/bigint column types, cross-module
  contract methods for every logical reference, and status vocabulary. Record
  the resolved answers before implementing.

**After implementation — `docs/database/` is updated when required.** "May" is
not permission to skip; it is the condition below. A docs update is **required**
when the change:

- adds, changes, or removes a table, column, index, or constraint, or moves a
  table between schemas;
- adds a cross-module link — a plain id column carrying the standard logical
  reference note and a contract method on the owning side;
- changes a status vocabulary, a money/quantity/date column type, or a
  lifecycle rule.

When none of those changed, record one line in `progress.md` stating
`docs/database/` was reviewed and is unchanged. **Deleting a module** also
means removing its tables from `docs.dbml`, re-running both generators, and
deleting its locale keys — an orphaned table or logical reference left behind
is an incomplete deletion.

**Sync-back order — always this order:**

```text
edit docs/database/docs.dbml   # canonical; edit before Drizzle
bun docs/database/gen-logical-references.ts
bun docs/database/validate-dbml.ts   # must print OK: 0 cross-module refs, 0 timestamp gaps, 0 drizzle parity drift, 0 column parity drift (nullability + type, both ways)
```

A non-zero exit from `validate-dbml.ts` means the module work is not done.
Migrations remain append-only (see **Hard rules** above); `docs.dbml` describes
the target, and each migration step lands its module in one append-only step.

## Internationalization

Web admin text is translated at runtime with `react-i18next`. English and
Indonesian are the only supported languages — a string that exists in only one
of them is a bug, not a partial state.

**Layout.** Translations live in the `@ims-erp/locales` workspace package
(`packages/locales`), not inside the app:

- `packages/locales/src/en/<ns>.ts` — English bundles, **the source of truth**.
  Authored as flat dot-keys in an `as const` object:
  `'notFound.title': 'Page not found'`.
- `packages/locales/src/id/<ns>.ts` — Indonesian bundles, typed as
  `Record<keyof typeof en, string>` so the key set must match `en` exactly.
  **Never type an `id` bundle as `typeof en`** — that makes values literal
  types and breaks translation.
- Namespaces: one bundle file per namespace under `src/en` and `src/id`
  (`common`, `nav`, `auth`, `account`, `admin`, `api`, `crm`, `sales`,
  `procurement`, `inventory`, `assets`, `finance`, `tax`, `projects`,
  `licensing`, `hr`, `documents`, `signatures`, `notifications`,
  `integrations`, `settings`, `dashboard`, `claim`, `email`). `api` keys are
  resolved by the backend from error keys.

**Adding or changing a key.** Edit the `en` bundle, then the `id` bundle. Both
are required. `packages/locales/src/locale-parity.test.ts` enforces key-set
parity, no empty values, matching `{{placeholder}}` sets, and a
no-untranslated-copy guard (`ALLOWED_IDENTICAL` lists keys legitimately
identical in both languages, e.g. "Email").

**Removing a key.** `packages/locales/src/locale-dead-keys.test.ts` scans
`apps/web-admin/src` for key usage and fails on keys present in the bundles but
never referenced. Composed keys (e.g. `` `common:status.${status}` ``) are
declared in its `DYNAMIC_PREFIXES` list.

**Type safety.** Key strings are typed, with no codegen:
`packages/locales/src/i18next.d.ts` augments i18next's `ResourceNamespaceMap`
with `typeof en.<ns>`, so a typo in a key, or a key used under the wrong
namespace, is a compile error. `strictInterpolationChecks` makes a key
containing `{{vars}}` require those options at the call site.

Three things in that file are load-bearing and were learned the hard way —
do not "fix" them without re-verifying:

- `keySeparator: false` — bundles use flat dot-keys. With `'.'`, i18next walks
  `sessions` → `revokeAll`, finds nothing, and every `t()` return type silently
  degrades to `string`, disabling key and interpolation checks.
- `defaultNS: Namespace` — a single literal makes `t('x')` under
  `useTranslation('account')` resolve against that one namespace instead of the
  hook's scope, wrongly rejecting valid keys.
- The augmentation is delivered by a type-only import in
  `apps/web-admin/src/i18n/index.ts`
  (`import type {} from '@ims-erp/locales/i18next'`). A runtime side-effect
  import breaks `bun test` — a `.d.ts` has no runtime module.

**Conventions.**

- Module-level constant arrays cannot call `useTranslation`; store a typed key
  instead (`titleKey: NavKey`, `labelKey: AccountKey`) and resolve at render.
- Namespace-qualify only when the hook scope does not already cover it
  (`t('nav:organization.required')` from a hook scoped to
  `['admin', 'common']`).
- **Never** add a second `i18n.init()` — `i18n/index.ts` holds a single `ready`
  promise.
- Dates still use the browser default via `toLocaleString()`; they are not
  localised by `i18n`. Known, accepted gap.
- `apps/web-admin/src/components/sidebar.tsx` is dead code (unimported) and
  deliberately left untranslated.

**Verifying.** `bun run test` runs the locale guards (`packages/locales` has its
own `test` script). Green means parity across `en`/`id`, no dead keys, and typed
call sites.

## Definition of done (per slice or task)

1. Code follows the boundaries above; TypeScript type checks pass.
2. `bun run lint` and workspace tests pass, or remaining failures are
   documented as pre-existing in `docs/plan/progress.md` (known failures, with causes).
3. New schema changes have a generated, human-inspected migration applied
   to a local database you can drop and recreate.
4. Unit + integration coverage for authorization, ownership, and validation;
   any slice touching DB shape seeds idempotently (verify by running twice).
5. `progress.md` updated with exact commands and results; `backlog.md`
   statuses moved with evidence (and only to `accepted` on real reviewer
   approval); `docs/plan/features.md` updated in the same change.
6. The task's work UAT (`docs/adjustment/5-pengerjaan/uat/<task>.md`) is all
   Valid with no open fix, and the step's exit criteria in `docs/adjustment/`
   that apply to the task are met, or the task is left explicitly partial.
7. No secrets printed or committed.
8. The **Feature module lifecycle** gates were respected: `docs/database/` was
   read and the `grill-me` pass (or its documented manual fallback) completed
   before coding, with its answers recorded.
9. `docs/database/docs.dbml` is updated, or `progress.md` records that it was
   reviewed and needed no change — and `bun docs/database/validate-dbml.ts`
   printed `OK`.
10. A deleted module leaves no orphaned tables, logical references, locale
    keys, container registrations, or mounts.

## How to update these docs

Update the existing file that owns the topic — do not create contradictory
duplicates. Keep documents short and synchronized with verified code. Meaningful
architectural choices get a short ADR in `docs/architecture/decisions/`. When a doc
and the code disagree, fix whichever is wrong and note it in `progress.md`.

`docs/architecture/role-permission.md` lists roles, grants and every backend route with
its guard; its second half is generated. Re-run `bun docs/architecture/gen-role-permission.ts`
in the same change as any route, guard option or role-grant change.

`docs/database/` is the persistence contract and is updated in the **same**
change as any structural change to a module — never in a follow-up commit.
Edit `docs.dbml` before the Drizzle schemas, because it is canonical, then run
`gen-logical-references.ts` and `validate-dbml.ts` (see **Feature module
lifecycle**).

`docs/plan/progress.md` and `docs/plan/backlog.md` are the work log and task
ledger; both are updated in the **same** change as the code they describe.
A code change with no progress entry and no backlog status move is an
incomplete change; when neither genuinely applies (rare — e.g. a comment
typo), record that in one `progress.md` line instead of skipping silently.

Changes to the skill set go through the existing skill manager and must be
recorded in `skills.md` (source, version, hash) alongside `skills-lock.json`.
The backend skills are `elysia-module`, `elysia-layered-architecture`,
`elysia-tsyringe` and `tsyringe`; read the matching one before changing a
module's boundaries. Nested `AGENTS.md` files are only added when
directory-specific rules genuinely help; keep this root file authoritative.

## Git and GitHub

- `conventional-commit` — use when the user asks for a conventional commit:
  writes `type(scope): description` messages per the Conventional Commits spec.
- `git-commit` — use when the user asks to commit or says "/commit": examines
  the diff, stages related files, writes the commit message, and runs
  `git commit`. Do not use it to push, open pull requests, rebase, or rewrite
  history.
- `github-issues` — use for any GitHub issue management: create/update issues,
  labels, assignees, milestones, issue types, and dependencies
  ("blocked by" / "blocking").

<!-- BEGIN:turborepo-agent-rules -->

## This is NOT the Turborepo you know

Turborepo configuration, task behavior, and CLI commands can vary between installed versions and may differ from your training data. Resolve the `turbo` package from this file's directory or relevant workspace; in monorepos, it may not be visible from the repository root. For example, run `node -p "require.resolve('turbo/package.json')"` from a workspace that depends on `turbo`.

Read `docs/README.md` inside that installed package first, then read the relevant pages from its `docs/` directory before changing Turborepo configuration or commands. Heed deprecation notices. These bundled docs match the installed package version and are available without network access.

This block is written and re-added by `turbo` before repository-scoped commands when an AI agent is detected. In the Turborepo source repository, its template is defined in `crates/turborepo-cli/src/cli/agent_guidance.rs`. Removing the managed block while updates are enabled means a later qualifying invocation will add it again. Set `"agentGuidance": true` in the root `turbo.json` or `turbo.jsonc` to opt in; this does not remove an existing block. Keep the block committed with your work to avoid an uncommitted change on the next agent invocation.
<!-- END:turborepo-agent-rules -->

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

When the user types `/graphify`, use the installed graphify skill or instructions before doing anything else.

Rules:

- For codebase questions, first run `graphify query "<question>"` when graphify-out/graph.json exists. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- Dirty graphify-out/ files are expected after hooks or incremental updates; dirty graph files are not a reason to skip graphify. Only skip graphify if the task is about stale or incorrect graph output, or the user explicitly says not to use it.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
