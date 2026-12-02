# User guide

End-user guides for staff who use the ERP (not for programmers). Integration
and operator guides (n8n, WhatsApp) are in [`../integrations/`](../integrations/README.md).

| Guide | Use |
|---|---|
| [`finance-accounting-guide.md`](finance-accounting-guide.md) | Finance and tax menus for accountants (Bahasa Indonesia, 2026-11-27) |

The per-role guides now live in the documentation site
[`apps/user-guide`](../../apps/user-guide) (Astro + Starlight, Indonesian):
`bun run dev:guide` serves it on http://localhost:4323. It starts with the
skeleton of all books and book 0 "Mulai di sini" (NM-8a, ERP-0247); the
finance guide above moves there with its book.

The per-module and end-to-end guides are written in step 12 of
[`docs/adjustment/README.md`](../adjustment/README.md) (NM-8) and are added here.
Screens described here may change during the adjustment program; the target
behaviour is in `docs/adjustment/`.
