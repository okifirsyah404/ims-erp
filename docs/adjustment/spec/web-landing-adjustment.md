# Feature and UI adjustment on web-landing

Public website (`apps/web-landing`, Astro) changes that follow from the
backend adjustments. Every item references
[backend-adjustment.md](backend-adjustment.md), which in turn references
[database-adjustment.md](database-adjustment.md).

```text
web-landing-adjustment.md   ← you are here
        └── backend-adjustment.md
                └── database-adjustment.md
```

## Index

| ID | Section | Backend | Status |
| --- | --- | --- | --- |
| WL-1 | [RFQ becomes a customer-first lead](#wl-1-rfq-becomes-a-customer-first-lead) | [BE-3-2](backend-adjustment.md#be-3-2-crm-leads) | not started |

Removing the Website Catalog page
([web-admin Side Nav](web-admin-adjustment.md#side-nav),
[ADR-0034](../../architecture/decisions/ADR-0034-open-api-mcp-and-webhooks.md))
needs no change here: the listing fields stay on the product and
`/products/public/v1/catalog` keeps serving the website with its machine key.

Every section carries the same three parts: **What should you do**, **What
shouln't you do**, and **What is possible blocker**, and ends with a **status
check** table.

## WL-1 RFQ becomes a customer-first lead

Backend: [BE-3-2](backend-adjustment.md#be-3-2-crm-leads), on
[DB-3-2](database-adjustment.md#db-3-2-customer-first-leads).

Adjustment:

- A website RFQ creates (or matches by email) a customer with a dormant
  account, then a lead with item lines; RFQ attachments are stored as
  documents.

What should you do:

- Keep `src/api/rfq.ts` (`RfqSubmission`) as the client contract: `email` is
  already required and becomes the customer match key; `phone` already carries
  WhatsApp, so no separate WhatsApp field is added.
- Make sure every `items[].productSlug` the website sends can be mapped by the
  backend to a `product.product_models` row (website catalog slugs aligned with
  `/products/public/v1/catalog`).
- Keep sending attachments as multipart; the backend stores them through the
  document module instead of raw storage keys.
- Tell the visitor that a portal invitation follows staff review (copy in both
  site languages), since the account is dormant until qualification.

What shouln't you do:

- Do not create an account or send credentials from the website.
- Do not add a WhatsApp field next to phone.
- Do not add a second RFQ endpoint; the website API stays at
  `/projects/public/v1`.

What is possible blocker:

- **Spam.** Every RFQ can now create a dormant auth user; BE-3-2 adds rate
  limiting/captcha and a qualification queue, and the form may need the
  captcha widget.
- **Slug mapping.** An RFQ with a slug the backend cannot map must fail with a
  clear error or be accepted without that item; decide with BE-3-2.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| RFQ creates customer + lead with items | RFQ stores identity on the lead | not started |
| Attachments as documents | stored as lead storage keys | not started |
| Dormant-account copy | no invitation notice after submit | not started |
| Captcha / rate limit | not present | not started |
