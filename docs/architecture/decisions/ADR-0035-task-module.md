# ADR-0035 - One task module for employee and project tasks

- **Status:** proposed (2026-12-04; design grilled with the owner the same
  day, answers Q1-Q11 below). Moves to accepted when the plan in
  `docs/adjustment/spec/` (DB-6-1, BE-7-1, WA-3-1, WA-6-1, WE-3) is approved.
- **Numbering note:** number reserved at PR time; renumber if ADR-0035 is
  taken by an earlier PR.
- **Adds:** a 22nd Postgres schema, `task`, owned by a new backend module
  `apps/backend/src/app/task/`.
- **Builds on:** ADR-0014 (nullable cross-module references), ADR-0024 (one
  schema per module), ADR-0031 (single organization).

## Context

The ERP has two task tables that model the same thing:

- `human_resource.employee_tasks`: a simple task for an employee outside
  projects (`employee_id`, `open | done | cancelled`), served at
  `/human-resources/employee-tasks` and `/human-resources/me/tasks`.
- `project.tasks`: the checklist of a project (`project_id`, `stage`,
  `position`, `field_start_time`, `assignee_user_id`,
  `todo | in_progress | done`), served under `/projects/:id/tasks` and
  `/projects/me/projects/:id/tasks`, with a due-date reminder queue.

Both are guarded by the same `task:*` permissions. Finance (advances, travel
claims), HR (work reports, employee portal) and the customer portal read
project tasks through `ProjectLookupService`. Two models mean two status
vocabularies, two assignee kinds and two sets of rules for "who works on
what".

## Decision

1. **New module `task`, schema `task`** (Q1). It owns every task. The
   `project` and `human_resource` modules keep no task table.
2. **One table `task.tasks`** (Q2). `project_id` is a nullable logical
   reference to `project.projects.id`: null is an employee task outside
   projects, set is a project task.
3. **Assignee is an employee** (Q3): `assignee_employee_id`, a nullable
   logical reference to `human_resource.employees.id`. A project task's
   assignee must be an active employee with a login (the B-45 rule); a user
   who is not an employee can no longer be assigned. Existing
   `assignee_user_id` values are mapped through `employees.user_id`.
4. **One status vocabulary** (Q4): `todo | in_progress | done | cancelled`;
   `open` migrates to `todo`.
5. **Project columns stay, only for project tasks** (Q5): `stage`,
   `position`, `field_start_time` are nullable and allowed only when
   `project_id` is set (CHECK constraint).
6. **`task_dependencies` moves to `task`** (Q6), still a target table.
7. **Routes** (Q7): `/tasks` (filters `projectId`, `assigneeEmployeeId`,
   `status`, `due`) and `/tasks/me` for the employee portal. The old
   `/human-resources/employee-tasks`, `/human-resources/me/tasks`,
   `/projects/:id/tasks*` and `/projects/me/projects/:id/tasks*` are removed
   without aliases.
8. **Permissions unchanged** (Q8): `task:read | create | assign | update |
   delete` as today; row scope keeps today's rules (an employee sees their own
   tasks; a project task follows access to its project).
9. **UI unchanged for now** (Q9): the web-admin "HR Tasks" leaf and page, the
   project detail tasks card and the web-employee task screens stay as they
   are; only their API calls move.
10. **Stage tasks** (Q10) for a new project are still created on project
    create, through the task module's exported contract.
11. **Due reminders** (Q11): the `task-due` queue moves to the task module and
    covers every task with a due date, employee tasks included.

**Dependency direction.** The task module validates a project through the
project module's exported contract (`resolveProject`, access check) and an
employee through the HR module's. The project module reads tasks (detail,
progress, stage seeding, close checks) only through an
`ExportedTaskService` repository-only facade, which breaks the
project <-> task service cycle (`elysia-module` rule). Finance and HR move
their `hasActiveTask`, `hasTaskInProject`, `tasksDoneBy` and
`activeTaskProjects` calls from `ProjectLookupService` to that facade.

## Consequences

- AGENTS.md, `docs/database/module-ownership.md` and the schema count in
  `validate-dbml.ts` notes move from 21 to 22 schemas.
- Task ids are kept by the data migration, so `project.evidence.task_id`,
  `human_resource.work_reports.task_id` and the target
  `project.daily_reports.task_id` keep pointing at the same rows; their notes
  change from same-module to logical references into `task.tasks`.
- `project.tasks.project_id` loses its NOT NULL and its same-module status;
  project presence becomes a service-layer check.
- Non-employee assignees on existing project tasks become unassigned; the
  migration lists them.

## Considered options

- **Keep two tables, share a service.** Rejected: two vocabularies and two
  assignee kinds stay, which is the problem.
- **Put the unified table in `project`.** Rejected: employee tasks have no
  project, and HR would read another module's table for its own records.
- **Put it in `human_resource`.** Rejected for the mirror reason; project
  stage seeding and the checklist would live in HR.
- **Assignee as `auth.users.id`.** Rejected: Finance and HR rules are per
  employee, and B-45 already requires an employee with a login.
