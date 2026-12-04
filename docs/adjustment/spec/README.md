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

Every item is one heading, `## <ID> <Title>` (`### <ID> <Title>` inside the
web-admin page section), in this order:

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
- **IDs are sequential per file.** A new item takes the next free number.
- **Renumbering** is allowed only while every affected item is still
  `not started`, and then every reference is updated in the same change
  (see [Links](#links)). Once an item is in progress, its ID never changes;
  a removed item keeps its row with status `dropped` and a one-line reason.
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
  `[BE-7](backend-adjustment.md#be-7-project-sites-and-site-attendance)`,
  `[Links](#links)` inside the same file. The anchor is the
  heading lower-cased, spaces turned into `-`, punctuation other than `-`
  dropped.
- **Renaming a heading changes its anchor.** Search for the old anchor in
  this folder, `docs/architecture/decisions/` and `GLOSSARY.md`, and fix
  every hit in the same change:

  ```powershell
  Select-String -Path docs/adjustment/spec/*.md, docs/architecture/decisions/*.md, GLOSSARY.md -Pattern '#wa-4-project-detail'
  ```

- Before finishing, check that every `*.md#anchor` link in this folder points
  at an existing heading and every relative file path exists.
