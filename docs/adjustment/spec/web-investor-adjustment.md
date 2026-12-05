# Feature and UI adjustment on web-investor

Investor portal (`apps/web-investor`) changes that follow from the backend
adjustments. Every item references
[backend-adjustment.md](backend-adjustment.md), which in turn references
[database-adjustment.md](database-adjustment.md).

```text
web-investor-adjustment.md   ← you are here
        └── backend-adjustment.md
                └── database-adjustment.md
```

## Index

| ID | Section | Backend | Status |
| --- | --- | --- | --- |
| — | [No adjustment yet](#no-adjustment-yet) | — | n/a |

## No adjustment yet

The current adjustment set has no item for the investor portal:

- The investor address is a field of the `investor` schema, not one of the
  eight address tables moved by
  [DB-2-1](database-adjustment.md#db-2-1-polymorphic-locationaddresses), so
  [BE-2-1](backend-adjustment.md#be-2-1-location-address-service) does not touch
  it.
- No investor table has both `phone` and `whatsapp`
  ([DB-1-1](database-adjustment.md#db-1-1-remove-duplicate-whatsapp-columns)).
- List contract changes in
  [BE-1-1](backend-adjustment.md#be-1-1-list-contracts-sort-and-pagination) only
  affect the investor portal if a list it reads moves to `page`/`limit`; check
  `src/lib/portal-api.ts` when a BE-1-1 list change touches an `investor`
  endpoint.

When a new item lands here, add it with the same three parts (**What should
you do**, **What shouln't you do**, **What is possible blocker**), a
**status check** table, and its backend reference.
