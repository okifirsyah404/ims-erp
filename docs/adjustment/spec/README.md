# Adjustment spec: how to update these files

This folder is the implementation spec of the current adjustment program:
what changes in each app, which backend change it needs, and which
persistence change that backend change needs. Unlike the rest of
`docs/adjustment/`, the spec is written in English, like the code it points
at.

## Files and layers

```text
web-admin · web-customer-portal · web-investor · web-employee · web-landing
        └── backend-adjustment.md
                └── database-adjustment.md
```

| File | Prefix | Scope |
| --- | --- | --- |
| [database-adjustment.md](database-adjustment.md) | `DB-` | `docs/database/docs.dbml`, Drizzle schemas, migrations, seeders |
| [backend-adjustment.md](backend-adjustment.md) | `BE-` | `apps/backend` modules, routes, services, queues |
| [web-admin-adjustment.md](web-admin-adjustment.md) | `WA-` | `apps/web-admin` |
| [web-employee-adjustment.md](web-employee-adjustment.md) | `WE-` | `apps/web-employee` |
| [web-customer-portal-adjustment.md](web-customer-portal-adjustment.md) | `WCP-` | `apps/web-customer-portal` |
| [web-investor-adjustment.md](web-investor-adjustment.md) | `WI-` | `apps/web-investor` |
| [web-landing-adjustment.md](web-landing-adjustment.md) | `WL-` | `apps/web-landing` |

- **Reference downward only.** A web item names the `BE-` items it needs; a
  `BE-` item names the `DB-` items it depends on and, in its index row, the
  web items that use it. A `DB-` item references nothing below it.
- **Each change lives in exactly one layer.** A column goes in a `DB-` item,
  a route or rule in a `BE-` item, a screen in a web item. Do not repeat
  another layer's work; link to it.
- **An app with no change** keeps its file with a short "No adjustment yet"
  section that says why (see
  [web-investor-adjustment.md](web-investor-adjustment.md)).

## Item shape

Every item is one heading: `## <ID> <Title>` in the flat files (`WE-`, `WCP-`,
`WI-`, `WL-`), `### <ID> <Title>` under its group in the database and
backend files and `#### <ID> <Title>` under its module group in the web-admin
page section (see [IDs and the index](#ids-and-the-index)), in this order:

1. **Header lines:** `Route:` (web items), `Backend:` / `Depends on:` with
   links, and `Decision:` when an ADR backs it.
2. **Adjustment:** what changes, in a few bullets, as the owner asked for it.
3. **What should you do:** concrete steps with file paths, components,
   endpoints, columns and labels.
4. **What shouln't you do:** the traps and the things that must stay. Keep
   this exact spelling: the heading is shared by every file and readers
   search for it.
5. **What is possible blocker:** open questions, risks, missing pieces. Mark
   an accepted loss as "Accepted."
6. **Status check:** the line `**Status check (working progress)** — update
   as work lands:` and a table `| Item | Current state | Status |`, one row
   per deliverable, with "Current state" describing today's code.

Write paths relative to the app (`routes/_authed/...`, `src/app/...`) or the
repo root when the app is not obvious, and put every identifier, path, route
and value in backticks.

## IDs and the index

- **One index row per item**, added, changed or removed in the same edit as
  the item. The index columns are fixed per file; fill every column.
- **Grouped by schema** in `database-adjustment.md`: a group heading is
  `## DB-<n> <Schema>` (the Postgres schema the item changes), an item is
  `### DB-<n>-<m> <Title>`; work spread over several schemas goes in
  `DB-1 General` unless one schema clearly owns it.
- **Grouped by module** in `backend-adjustment.md` and the web-admin page
  section. A group heading is `<P>-<n> <Module>` (`## ` in the backend file,
  `### ` in web-admin), named after the backend module under
  `apps/backend/src/app/` that owns the change or the page's data, with one
  line saying so; an item is `<P>-<n>-<m> <Title>` one level below it. Work
  no single module owns goes in group 1, `General`. CRM leads are the one
  split: `WA-2 Customer` (next to customers in the UI) but `BE-3 Project`
  (the module that stores them).
- **IDs are sequential per group.** A new item takes the next free number in
  its group; a new module takes the next free group number. The backend
  index has a bold row per group; the web-admin index has one row per group.
  The other spec files (`WE-`, `WCP-`, `WI-`, `WL-`) keep flat numbers.
- **Renumbering** is allowed only while every affected item is still
  `not started`, and then every reference is updated in the same change
  (see [Links](#links)). Once an item is in progress, its ID never changes;
  a removed item keeps its row with status `dropped` and a one-line reason.
- **Regrouping of 2026-12-05.** The owner had every `WA-`, `BE-` and `DB-`
  item renumbered into module and schema groups, including the already
  implemented `BE-1`, `BE-5`, `WA-2`, `DB-1` and `DB-4`. References in this folder, the ADRs, `GLOSSARY.md`,
  `api-conventions.md` and `peta-kode-*.md` use the new IDs; history
  (`docs/plan/progress.md`, `backlog.md`, `features.md`,
  `docs/adjustment/catatan-progres.md`, `5-pengerjaan/uat/`) keeps the old
  ones. Old to new:

  | Old | New | Old | New |
  | --- | --- | --- | --- |
  | WA-1 | WA-1-1 | WA-2 | WA-2-1 |
  | WA-3 | WA-2-2 | WA-4 | WA-3-1 |
  | WA-5 | WA-4-1 | WA-6 | WA-4-2 |
  | WA-7 | WA-4-3 | WA-8 | WA-4-4 |
  | WA-9 | WA-5-2 | WA-10 | WA-6-1 |
  | WA-11 | WA-7-1 | WA-12 | WA-7-2 |
  | WA-13 | WA-5-1 | WA-14 | WA-8-1 |
  | WA-15 | WA-8-4 | WA-16 | WA-8-2 |
  | WA-17 | WA-8-5 | WA-18 | WA-5-3 |
  | WA-19 | WA-8-3 | WA-20 | WA-8-6 |
  | WA-21 | WA-8-7 | WA-22 | WA-8-8 |
  | WA-23 | WA-8-9 | WA-24 | WA-8-10 |
  | WA-25 | WA-8-11 | WA-26 | WA-9-1 |
  | WA-27 | WA-9-2 | WA-28 | WA-10-1 |
  | BE-1 | BE-1-1 | BE-2 | BE-1-2 |
  | BE-3 | BE-2-1 | BE-4 | BE-3-1 |
  | BE-5 | BE-3-2 | BE-6 | BE-4-1 |
  | BE-7 | BE-3-3 | BE-8 | BE-2-2 |
  | BE-9 | BE-5-1 | BE-10 | BE-5-2 |
  | BE-11 | BE-5-3 | BE-12 | BE-5-4 |
  | BE-13 | BE-6-1 | BE-14 | BE-3-4 |
  | BE-15 | BE-7-1 | BE-16 | BE-8-1 |
  | BE-17 | BE-8-2 | BE-18 | BE-8-3 |
  | BE-19 | BE-9-2 | BE-20 | BE-9-1 |
  | BE-21 | BE-10-1 |  |  |
  | DB-1 | DB-1-1 | DB-2 | DB-2-1 |
  | DB-3 | DB-3-1 | DB-4 | DB-3-2 |
  | DB-5 | DB-4-1 | DB-6 | DB-3-3 |
  | DB-7 | DB-2-2 | DB-8 | DB-5-1 |
  | DB-9 | DB-5-2 | DB-10 | DB-5-3 |
  | DB-11 | DB-3-4 | DB-12 | DB-6-1 |
  | DB-13 | DB-7-1 | DB-14 | DB-8-2 |
  | DB-15 | DB-8-1 | DB-16 | DB-9-1 |
- **Merging or splitting** items follows the same rule: do it before work
  starts, and carry every status row over.

## Web-admin rules

- **Cross-cutting sections first:** `Side Nav`, `All User Interface` and
  `Address forms` hold rules that apply to every page. A page item follows
  them and does not restate them.
- **One code per page.** Each `WA-` code covers exactly one page (route). A
  dialog belongs to the page that opens it; a form shared by two pages is
  specified once, in the page that owns the record, and the other page links
  to it.
- **Nav entries, route moves and route deletions** go in `Side Nav`, never in
  a `WA-` item. When a deleted page's content moves into another page, the
  `Side Nav` bullet deletes the route and links to the `WA-` item of the page
  that receives the content.
- **A change to a shared component** used by several pages (for example
  `send-document-card.tsx`) goes in the cross-cutting section it belongs to,
  not in one page item.
- **Every visible string** named in an item is added in both `en` and `id`
  bundles (`packages/locales`), and every removed one is deleted from both.

## Status

Use only: `not started`, `in progress`, `implemented`, `verified`,
`accepted`, `blocked`, `dropped`.

- Move a status only with evidence, in the same change as the code: the
  status-check row, the index row, and `docs/plan/progress.md` /
  `docs/plan/backlog.md` as the root `AGENTS.md` requires.
- `verified` needs the checks that prove it (tests, UAT, browser check);
  `accepted` needs the owner's approval. Passing tests alone is not
  `accepted`.
- An item is `blocked` when a "possible blocker" became real; say which one
  in the row.

## Decisions and terms

- **Owner decisions** that change the design (a new module or schema, a
  removed integration, a changed rule) get an ADR in
  `docs/architecture/decisions/` before the spec items are written. The ADR
  lists the questions and answers; the spec items link to it with
  `Decision:`. The ADR stays `proposed` until the owner approves the plan.
- **New domain terms** go in the root [GLOSSARY.md](../../../GLOSSARY.md).
- Do not copy roles, flows or endpoints from `docs/architecture/`,
  `docs/integrations/` or `docs/plan/kontrak/`; check the code (root
  `AGENTS.md`, source of truth).
- **Database items** follow the root `AGENTS.md` sync order: `docs.dbml`
  first, then the Drizzle schema, one append-only migration,
  `gen-logical-references.ts` and `validate-dbml.ts`.

## Links

- Link items with relative paths and heading anchors:
  `[BE-3-3](backend-adjustment.md#be-3-3-project-sites-and-site-attendance)`,
  `[Links](#links)` inside the same file. The anchor is the
  heading lower-cased, spaces turned into `-`, punctuation other than `-`
  dropped.
- **Renaming a heading changes its anchor.** Search for the old anchor in
  this folder, `docs/architecture/decisions/` and `GLOSSARY.md`, and fix
  every hit in the same change:

  ```powershell
  Select-String -Path docs/adjustment/spec/*.md, docs/architecture/decisions/*.md, GLOSSARY.md -Pattern '#wa-3-1-project-detail'
  ```

- Before finishing, check that every `*.md#anchor` link in this folder points
  at an existing heading and every relative file path exists.
