# ADR-0006: Two-layer authorization (global admin vs ERP organization roles)

Date: 2026-10-29
Status: accepted, amended 2026-11-29 (item 6, task P7-2, ERP-0196; see
"Revision 2026-11")

## Context

The backend migrated from NestJS to ElysiaJS. Better Auth's `admin()` and
`organization()` plugins were both present but unconfigured. ERP role
definitions from the NestJS era needed a home that works with Better Auth
primitives rather than a competing role system.

## Decision

1. **Two separate layers.**
   - `admin()` keeps only global roles `admin`/`user` with default
     permissions, for account/session administration only.
   - All ERP authorization uses `organization()` membership roles via
     `createAccessControl` (static, code-defined; dynamic access control off).

2. **No tenant bypass for global admins.** The Elysia guard validates
   organization membership server-side on every protected request; a global
   admin without membership is denied like anyone else. The single exception
   is organization *creation* (ADR-0007), which is an application-admin action
   that must work without an organization context — it rides `sessionGuard`
   and only creates; it grants no access to any existing organization's data.

3. **Single source of truth for the vocabulary.** The resource/action
   catalog and role grants live in `@ims-erp/common`
   (`erp-permissions.ts`), browser-safe. The backend composes Better Auth
   access control from it; the frontend composes the client access control
   from the same data. Server/client drift is impossible by construction.

4. **Deny-by-default roles.** Only explicitly granted statements pass.
   Built-in organization resources (organization/member/invitation/ac) are
   preserved in the statement vocabulary and granted only where policy
   requires (owner, org admin).

5. **Guard as an Elysia macro.** `erpGuard()` registers one macro (`erp`);
   authorization runs in the resolve phase before handlers and cannot be
   skipped by plugin ordering. Organization selection: explicit
   `x-organization-id` header > session active organization; the same
   resolved id is used for membership, permission, queries, and audit.

6. **Separation of duties in services, not permissions** (amended
   2026-11-29). Approve-before-execute state machines (conditional updates)
   and configuration-driven approval limits are enforced in the service
   layer, so multi-role combinations cannot bypass them. The maker-checker
   rule is:
   - **Default:** the user who created a document may not approve it. A
     second user with the approve permission must do it.
   - **Owner exception (K1):** a member whose role in the resolved
     organization (item 5) includes `owner` may approve a document they
     created. The check reads the membership role, not the global admin role
     and not any other organization role, so `admin` (global), finance,
     sales or any multi-role combination without `owner` stays blocked.
   - **Every owner self-approval is audited in the same transaction.** The
     service writes the `*.approved` audit row with `meta.self_approved =
     true` through `AuditWriter.recordInTx` on the approval's transaction
     (P7-1, ERP-0194). If the audit write fails, the approval rolls back; it
     never succeeds unaudited.
   - **Scope:** the exception applies to every approval flow, including cash
     advances and their settlement (K1a).
   - **No exception for manual journals (K1a):** a manual journal entry is
     always approved by a second person, the owner included.
   - **Single-step flows (K7a, OB7, OB8):** payments, payroll and expense
     claims have no second checker at all; the user with the permission
     processes them in one step. This is an accepted risk, monitored through
     the audit log, not a maker-checker rule.

7. **Escalation protection inside Better Auth.** `hooks.before` middleware
   restricts owner-role grants on the organization plugin's own
   membership/invitation endpoints.

## Consequences

- Role changes take effect on the next request (guard re-resolves
  membership); no long-lived role caches.
- Adding a permission or role touches exactly one shared file plus
  (optionally) tests; see security-and-access.md.
- Modules not yet built have registered vocabulary but no routes; each must
  adopt the `erp` macro and record-level scoping as it lands.

## Revision 2026-11

Date: 2026-11-29 · Task: P7-2 (ERP-0196) · Decisions: K1, K1a (replaced
2026-11-27), K7a, OB7, OB8 (`docs/adjustment/`)

**What changed in item 6.** The original text blocked self-approval for
everyone. The business has one owner who also creates documents (purchase
orders, quotations, loans, cash advances); a strict block would stop work
whenever the owner is the only approver. The owner may now approve their own
documents, and each such approval is made visible in the audit log instead of
being prevented.

**What did not change.** Approval stays a service-layer rule, not a
permission: no role grant expresses "may self-approve". Guard order, the
organization resolution of item 5 and deny-by-default roles are unchanged.

**Rules for implementers (P7-3, M06-2, M09-7).** For each approve action:

| Case | Creator approves own document | Audit |
|---|---|---|
| Approver has the `owner` membership role | allowed | `*.approved` + `meta.self_approved = true` via `recordInTx` in the approval transaction; failure rolls the approval back |
| Approver lacks `owner` | refused (domain error) | none (nothing written) |
| Manual journal entry, any role | refused, a second person approves | — |
| Different user approves | allowed (normal path) | the module's normal approval audit |
| Payments, payroll, expense claims | no approval step (single step, K7a) | the module's normal audit |

Cash advances and their settlement follow the owner rule above (K1a).

**Consequences.**

- The shared K1 helper (P7-3) decides "self-approval allowed?" from the
  creator id, the approver id, the approver's organization roles and whether
  the document is a manual journal; services call it inside the approval
  transaction.
- Self-approvals are found by filtering the audit log on
  `meta.self_approved`; there is no separate table or index for them.
- `security-and-access.md` is not updated by this revision (held by
  programmer B, T-6); where it disagrees with item 6, this ADR wins.
