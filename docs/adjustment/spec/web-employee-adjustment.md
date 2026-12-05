# Feature and UI adjustment on web-employee

Employee portal (`apps/web-employee`) changes that follow from the backend
adjustments. Every item references
[backend-adjustment.md](backend-adjustment.md), which in turn references
[database-adjustment.md](database-adjustment.md).

```text
web-employee-adjustment.md   ← you are here
        └── backend-adjustment.md
                └── database-adjustment.md
```

The Human Resource nav grouping in
[web-admin-adjustment.md](web-admin-adjustment.md#side-nav) is a web-admin
change only; the employee portal sidebar is not regrouped by it.

## Index

| ID | Section | Backend | Status |
| --- | --- | --- | --- |
| WE-1 | [Employee profile address](#we-1-employee-profile-address) | [BE-2-1](backend-adjustment.md#be-2-1-location-address-service), [BE-2-2](backend-adjustment.md#be-2-2-map-reverse-lookup-and-geocoding) | not started |
| WE-2 | [Site check-in with several sites](#we-2-site-check-in-with-several-sites) | [BE-3-3](backend-adjustment.md#be-3-3-project-sites-and-site-attendance) | not started |
| WE-3 | [Task API move](#we-3-task-api-move) | [BE-7-1](backend-adjustment.md#be-7-1-task-module) | not started |

Every section carries the same three parts: **What should you do**, **What
shouln't you do**, and **What is possible blocker**, and ends with a **status
check** table.

## WE-1 Employee profile address

Backend: [BE-2-1](backend-adjustment.md#be-2-1-location-address-service) and
[BE-2-2](backend-adjustment.md#be-2-2-map-reverse-lookup-and-geocoding), on
[DB-2-1](database-adjustment.md#db-2-1-polymorphic-locationaddresses)
(`human_resource.employee_addresses` → `location.addresses` with
`owner_type = 'employee'`).

Adjustment:

- The employee's own address is stored in `location.addresses` and edited in
  self-service with the shared map picker: address text, location combobox
  and Leaflet map (OSM public tiles) stay in sync, as defined in
  [web-admin Address forms](web-admin-adjustment.md#address-forms).

What should you do:

- Replace the bare address inputs in `src/routes/_authed.profile.tsx` with the
  shared `AddressLocationPicker` (same package as web-admin). Today the form
  sends `villageId` back unchanged and has no combobox; the picker adds it.
- Extend `src/lib/portal-api.ts` so the profile sends and reads
  `address: { addressLine, villageId, postalCode, latitude, longitude }`; the
  backend writes it as the employee's `default` address and builds the point.
- Import the Leaflet CSS once in the app and set `VITE_MAP_TILE_URL` (default
  OSM public tiles); keep the attribution visible.
- Add the labels to the employee app's `en` and `id` locale source.
- Verify profile load and save after the BE-2-1 cutover, on a phone screen too.

What shouln't you do:

- Do not call a generic location address endpoint or Nominatim from the
  employee portal; use the HR portal route and the backend geocoding proxy.
- Do not add a tag picker; an employee has one default address in
  self-service.
- Do not make the point required for the profile address.

What is possible blocker:

- The profile request/response shape changes in the same vertical as BE-2-1.
- Geolocation ("Use my location") needs HTTPS and the user's permission on the
  phone.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Profile address after cutover | reads `human_resource.employee_addresses` through the HR routes | not started |
| Map picker on profile | plain text inputs, no combobox or map | not started |

## WE-2 Site check-in with several sites

Backend: [BE-3-3](backend-adjustment.md#be-3-3-project-sites-and-site-attendance),
on [DB-3-3](database-adjustment.md#db-3-3-project-sites-and-attendance-radius).

Adjustment:

- A project can have several sites. Each site uses the project radius
  (default 50 m) or its own radius; the endpoint returns the effective radius
  per site. The check-in screen shows them and the server accepts the visit at
  any site whose radius covers the phone.

What should you do:

- Replace `siteRadiusQueryOptions` (`/projects/me/site-attendance/radius`) in
  `src/lib/project-api.ts` with a per-project sites query
  (`/projects/me/:projectId/sites`).
- In `src/components/projects/selfie-capture.tsx`, show a read-only Leaflet
  map with every site pin, its radius circle and the phone's position; name
  the nearest site and its distance, and format the radius in m or km
  (km when the value is a multiple of 1000).
- Show the GPS accuracy the phone reports (`coords.accuracy`) next to the
  distance; a poor fix (accuracy worse than the radius) explains most
  refusals.
- Show the site label on the visit history and on the out-of-range error
  (which now names the nearest site and its radius).
- Update the `projects.radiusRule` text in both locales (no fixed 100 m; the
  radius comes from the site).

What shouln't you do:

- Do not decide acceptance on the phone; the map is a hint, the server
  measures.
- Do not keep calling the removed radius endpoint.

What is possible blocker:

- Ships in the same change as BE-3-3, because the old radius endpoint is
  removed there.
- A project with no site point accepts the check-in with a "no site point"
  mark (decision Dafrin, 2026-12-04, B-49; see
  [BE-3-3](backend-adjustment.md#be-3-3-project-sites-and-site-attendance)); the
  screen tells the employee the visit will be reviewed.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Per-project sites query | one global radius query | not started |
| Check-in map with sites and circles | text hint with one radius | not started |
| Site label on visits and errors | not shown | not started |
| GPS accuracy shown at check-in | not shown | not started |

## WE-3 Task API move

Backend: [BE-7-1](backend-adjustment.md#be-7-1-task-module); decision
[ADR-0035](../../architecture/decisions/ADR-0035-task-module.md).

Adjustment:

- The task screens stay as they are; only their API calls move to
  `/tasks/me`.

What should you do:

- In `src/lib/portal-api.ts`, point the my-tasks list and status helpers at
  `GET /tasks/me` and `POST /tasks/me/:id/status` (was
  `/human-resources/me/tasks*`).
- In `src/lib/project-api.ts`, point the project task create, update, delete
  and status helpers (used by `components/projects/task-dialog.tsx`) at
  `/tasks/me` with `projectId` in the body (was
  `/projects/me/projects/:id/tasks*`).
- Read the unified status (`todo | in_progress | done | cancelled`; `open`
  is gone) in `routes/_authed.tasks.tsx`, with labels in both languages.

What shouln't you do:

- Do not change the task screens' layout or flow in this item.

What is possible blocker:

- **One list for two kinds.** `/tasks/me` returns employee and project tasks
  together; keep today's screens by filtering on `projectId` (null vs set)
  until the UI is merged.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| My tasks on `/tasks/me` | `/human-resources/me/tasks` | not started |
| Project task dialog on `/tasks/me` | `/projects/me/projects/:id/tasks` | not started |
