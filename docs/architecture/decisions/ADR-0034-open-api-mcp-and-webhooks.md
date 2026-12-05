# ADR-0034 - Open API, MCP and webhooks replace the WhatsApp and n8n integrations

- **Status:** proposed (2026-12-04; design grilled with the owner the same
  day, answers Q1-Q37 below). Moves to accepted when the plan in
  `docs/adjustment/spec/` (DB-5 (Automation), BE-5 (Automation), BE-6-1, web-admin Side Nav, WA-4 (Automation) and WA-5-2) is approved.
- **Numbering note:** number reserved at PR time; renumber if ADR-0034 is
  taken by an earlier PR.
- **Replaces:** the M04 integration design (WhatsApp AI assistant, FAQ,
  handoff; ERP events pushed to one n8n webhook from server config) and the
  website catalog page. Those records stay as history.
- **Builds on:** ADR-0011 (public website API keys), ADR-0014 (nullable
  cross-module references), ADR-0024 (one schema per module), ADR-0031
  (single organization).

## Context

The ERP talks to WhatsApp and to n8n through code written for those two
products: a WAHA adapter, an AI assistant with an OpenAI-compatible adapter,
FAQ entries, conversation tables, `/webhooks/whatsapp`, and an outbox whose
only receiver is the n8n URL in server config. Every customer-facing message
(quotation sent, invoice issued, reminders) leaves the ERP only through n8n.

The owner wants the ERP not to know its consumers. Automation such as "an AI
answers customers on WhatsApp, revises a quotation, and asks the owner to
approve" lives in n8n (or anything else) and reaches the ERP through a
documented API or MCP, while the ERP pushes business events to any registered
webhook.

## Decision

1. **Delete the WhatsApp integration completely**: WAHA adapter, assistant,
   OpenAI-compatible adapter, FAQ, conversation and message tables (dropped
   without export: nothing is deployed, ADR-0024 Q34), `/webhooks/whatsapp`,
   the `whatsapp.handoff` topic, the `whatsapp` notification channel, and the
   `integrations/whatsapp-ai` pages (Q7, Q8, Q28). The ticket channel
   `whatsapp` and the contact phone (which carries WhatsApp, DB-1-1) stay: they
   are business facts, not an integration.
2. **Delete the n8n-specific code** (adapter, `n8nWebhookUrl` /
   `n8nWebhookSecret`). The outbox becomes `automation.events`, an ordered log
   of **Business Events** with no delivery columns, readable as an **Event
   Feed** (`GET /events?after=`) and kept 90 days (Q2, Q11, Q13).
3. **Generic webhooks** push events: a staff member with `integration:manage`
   registers a URL, topics and an HMAC secret; one delivery row per event and
   webhook, 8 retries over 24 hours, manual resend (Q20, Q21, Q35). Topics
   added for the approval flow: `quotation.submitted`, `quotation.approved`,
   `quotation.won`, `quotation.lost` (Q33).
4. **Who sees an event** is decided per topic by the read permission of its
   module (`quotation.*` needs `quotation:read`, ...), for the feed, webhooks
   and MCP alike (Q12, Q34).
5. **Personal API Keys** (`epk_`): any staff member creates keys for
   themselves; a key acts as its creator with the creator's **live**
   permissions, cut down to a **Key Scope** chosen from those permissions
   (default: the creator's read permissions). **Key Context** is a label only.
   Expiry is "Never" or any date. Keys are refused on session-only routes and
   cannot create keys. Audit rows carry the `api_key_id` (Q3-Q5, Q14-Q17).
   Customer and investor portal users get no keys.
6. **Machine API Keys** (`website`, `licensing`) stay company-owned: their
   consumers must not die when the person who created them leaves (Q6). All
   keys are listed in one table at `integrations/api-keys` (Q18, Q36).
7. **Exposed Endpoints**: only routes marked `exposed` appear in the API
   documentation page and become MCP tools; `/docs` stays the full internal
   reference (Q23). The MCP server runs in the backend at `/mcp`
   (Streamable HTTP) with a Personal API Key as bearer, a server switch and a
   switch per tool (Q9, Q24).
8. **Quotation is the only negotiable document.** An AI consumer may create a
   quotation revision and submit it; it never edits an `approved` or `sent`
   quotation, and the owner's approval is required before sending. An invoice
   exists only after `won` and is final; there is no proforma (Q26, Q27,
   Q31).
9. **ERP keeps its own minimum notifications**: in-app (plus email) to the
   staff owner for lead, follow-up, licence, bill-due and ticket events, and a
   customer email for `quotation.sent`, `invoice.issued`, `receipt.recorded`,
   switchable per topic, on by default (Q1, Q10, Q22).
10. **The website catalog page goes**: the listing columns stay on
    `product.products` and are edited in a "Website" tab of the product form;
    `/products/public/v1/catalog` keeps serving the website (Q28, Q32).

## Consequences

- **Consumer responsibilities.** The ERP cannot verify who sent a WhatsApp
  message or keep an AI on topic. Consumers must: verify the owner's number
  before using the owner's approval key; use a separate assistant key without
  `approve`, `issue` or `send`; keep the AI to company business (the MCP
  `instructions` and tool descriptions say so, Q25, Q30).
- **A key is as strong as its creator.** A leaked owner key can do what the
  owner can within its scope; scope, expiry, `last_used_at`, revocation by
  `integration:manage` holders and audit are the controls.
- **The `automation` schema stays** (events, webhooks, deliveries, MCP
  settings), so the schema count does not change.

## Considered options

- **Pull only (feed, no webhooks).** Rejected: the owner's flows start from an
  ERP event (quotation sent, revision submitted) and polling every few seconds
  is worse for both sides.
- **Keys with permissions snapshotted at creation.** Rejected: a demoted or
  departed employee's key would keep rights that were taken away.
- **Key Context as a data filter (a key limited to one project).** Deferred:
  every repository would need a context filter; Context is a label for now.
- **Expose every route through the API docs and MCP.** Rejected: hundreds of
  tools, including irreversible actions, offered to an AI by default.
