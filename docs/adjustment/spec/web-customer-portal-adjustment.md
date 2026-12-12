# Feature and UI adjustment on web-customer-portal

Customer portal (`apps/web-customer-portal`, Astro) changes that follow from
the backend adjustments. Every item references
[backend-adjustment.md](backend-adjustment.md), which in turn references
[database-adjustment.md](database-adjustment.md).

```text
web-customer-portal-adjustment.md   ← you are here
        └── backend-adjustment.md
                └── database-adjustment.md
```

The web-admin UI rules (`DataTable`, `Card`, dialogs) in
[web-admin-adjustment.md](web-admin-adjustment.md#all-user-interface) do not
apply here; the portal keeps its own Astro components.

## Index

| ID | Section | Backend | Status |
| --- | --- | --- | --- |
| WCP-1 | [Invitation landing](#wcp-1-invitation-landing) | [BE-3-2](backend-adjustment.md#be-3-2-crm-leads), [BE-4-1](backend-adjustment.md#be-4-1-crm-customers) | not started |
| WCP-2 | [Addresses from the new address shape](#wcp-2-addresses-from-the-new-address-shape) | [BE-2-1](backend-adjustment.md#be-2-1-location-address-service), [BE-2-2](backend-adjustment.md#be-2-2-map-reverse-lookup-and-geocoding) | not started |

Every section carries the same three parts: **What should you do**, **What
shouln't you do**, and **What is possible blocker**, and ends with a **status
check** table.

## WCP-1 Invitation landing

Backend: [BE-4-1](backend-adjustment.md#be-4-1-crm-customers) (invitation on
customer create) and [BE-3-2](backend-adjustment.md#be-3-2-crm-leads) (invite on
lead qualification for a dormant account).

Adjustment:

- A customer created in web-admin, or qualified from a lead, receives an
  invitation link `${WEB_CUSTOMER_PORTAL_URL}/reset-password?token=...` instead of a
  username/password. The portal is where the customer sets the first password.

What should you do:

- Make `src/pages/reset-password.astro` accept the invitation token issued by
  the backend: show a "set your password" heading for an invitation (first
  password) and the existing "reset password" copy for a reset.
- After the password is set, sign the customer in (or send them to `/login`
  with a success flash) and land on the portal home.
- Show clear states for an expired, used or unknown token, with a link to ask
  for a new invitation.
- Add the copy in the portal's locale source for both Indonesian and English.

What shouln't you do:

- Do not add a second landing URL for invitations; the backend link points at
  `/reset-password`, and external entry points have exactly one URL.
- Do not show or ask for a username/password sent by email.

What is possible blocker:

- **Token type.** Confirm whether the backend invitation token and the
  password-reset token are the same Better Auth token type; if not, the page
  needs to tell them apart (or the backend issues a reset token for invites).
- **`WEB_CUSTOMER_PORTAL_URL`.** The link only works when the backend has `WEB_CUSTOMER_PORTAL_URL`
  configured (BE-4-1 requires it).
- **Dormant accounts.** A lead-created customer has a dormant account until
  staff qualification; the portal must reject sign-in for a dormant account
  with a clear message instead of a generic error.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Reset page accepts invitation token | page handles the emailed reset link only | not started |
| First-password copy and states | no invitation-specific copy | not started |
| Dormant account sign-in message | not handled | not started |

## WCP-2 Addresses from the new address shape

Backend: [BE-2-1](backend-adjustment.md#be-2-1-location-address-service) (address
shape and the new portal site routes) and
[BE-2-2](backend-adjustment.md#be-2-2-map-reverse-lookup-and-geocoding) (map
lookups), on [DB-2-1](database-adjustment.md#db-2-1-polymorphic-locationaddresses).

Adjustment:

- Customer person and customer company addresses move into
  `location.addresses`; the portal endpoints return `tags` and a derived
  default flag instead of `kind`/`isPrimary`.
- The portal "sites" (company addresses tagged `site`) get real ERP routes;
  today `saveSite`/`deleteSite` run on demo data only.
- Creating and editing a site or address uses the shared map picker: address
  text, location combobox and Leaflet map (OSM public tiles) stay in sync, as
  defined in [web-admin Address forms](web-admin-adjustment.md#address-forms).

What should you do:

- Update `src/api/portal.ts`: `CompanySite` becomes `{ id, name, addressLine,
  villageId, postalCode, latitude, longitude, picName, picPhone, isDefault,
  tags }`, and the site calls point at the BE-2-1 portal site routes.
- Update `src/actions/index.ts` (`saveSite`, `deleteSite`, and
  `completeOnboarding`'s `siteAddress`) to send the structured address and
  point instead of one free-text address.
- Render `AddressLocationPicker` as a React island (`client:only="react"`) in
  `src/pages/sites/` and `src/pages/sites/[id].astro`; keep the PIC fields.
  The page posts the picker's hidden values with the form.
- Update `src/pages/company/`, `src/pages/profile.astro` and
  `src/features/account/ProfileDesktop.astro`: "Primary" becomes "default";
  show tag labels where the page showed the kind.
- Import the Leaflet CSS once, set the tile URL from the portal env (default
  OSM public tiles) and keep the attribution visible.
- Keep calling the customer portal routes under `/customers/portal/v1`; the
  map lookups go through the backend proxy, never straight to Nominatim.
- Update the demo source (`services/portal/demo*.ts`) to the new shape so demo
  mode keeps working.

What shouln't you do:

- Do not call a generic location address endpoint or Nominatim from the
  portal.
- Do not server-render the map; Leaflet needs `window`.
- Do not assume every address has a kind or coordinates.

What is possible blocker:

- Lands in the same vertical as the BE-2-1 response change and the new portal
  site routes; until then the portal keeps the demo shape.
- The portal uses Astro form actions; the island must write the picker values
  into form fields so non-JS fallbacks still post an address line.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Portal address types | `primary`/kind fields, free-text site address | not started |
| Sites backed by ERP routes | demo data only | not started |
| Map picker island on sites | plain text address field | not started |
| Company and profile pages | show primary/kind | not started |
