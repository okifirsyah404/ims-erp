# IMS / Entragate ERP

ERP for an Indonesian access-control business. This glossary covers the terms
settled while removing the WhatsApp and n8n integrations in favour of an open
API and MCP.

## Integration access

**Personal API Key**:
A key a staff **User** creates for a program to act as that user, holding at
most the user's own current permissions.
_Avoid_: Token, user key, integration key

**Machine API Key**:
A key owned by the company, not by a person, that identifies one fixed
consumer: the public website or a licensed application.
_Avoid_: Website key, system key

**Key Context**:
The stated purpose of an **API Key** (for example a project, an integration or
MCP), used for display and audit only; it never limits which data the key can
reach.
_Avoid_: Scope, tenant

**Key Scope**:
The subset of its creator's permissions a **Personal API Key** may use; read
permissions only unless the creator picks more.
_Avoid_: Context, role

## Events

**Business Event**:
A recorded fact that something happened in the ERP (a quotation was sent, a
licence is due), kept in order so consumers can read what changed.
_Avoid_: Webhook, outbox message, notification

**Event Feed**:
The ordered list of **Business Events** a consumer reads from a position it
remembers.
_Avoid_: Webhook, stream, outbox

**Webhook**:
A staff-registered address the ERP pushes chosen **Business Events** to; the
ERP does not know or care what program sits behind it.
_Avoid_: n8n hook, integration, callback

## Exposure

**Exposed Endpoint**:
An API operation deliberately offered to outside programs and listed in the
API documentation; every other operation is internal to the ERP's own apps.
_Avoid_: Public endpoint, open API

## Work

- **Task**: one unit of work assigned to an employee, owned by the `task`
  module (`task.tasks`). An **employee task** has no project; a **project
  task** has a project and may carry a stage, a checklist position and a
  field start time. Status is `todo | in_progress | done | cancelled`.
  Decision: [ADR-0035](docs/architecture/decisions/ADR-0035-task-module.md).
