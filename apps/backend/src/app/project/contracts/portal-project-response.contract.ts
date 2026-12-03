import { z } from 'zod';
import { projectDetailShape, projectShape, siteVisitShape } from './project-response.contract';

/**
 * Response bodies of the employee portal project routes (`/projects/me/*`) as
 * `/docs` publishes them. The project, task, evidence and BAST rows are the
 * ones of `project-response.contract.ts`; only the shapes the portal adds
 * (`isPic`) and its own visit view are here.
 */

/** A row of the portal project list. */
export const fieldPortalProjectSchema = z
	.object({ ...projectShape, isPic: z.boolean().describe('True when the caller is the person in charge of the project') })
	.describe('A project the caller is the PIC of or has a live task in')
	.meta({ id: 'FieldPortalProject' });

/** `data` of `GET /projects/me/projects/:id`. */
export const fieldPortalProjectDetailSchema = z
	.object({ ...projectDetailShape, isPic: z.boolean().describe('True when the caller is the person in charge of the project') })
	.describe('A project with tasks, evidence and the closing checklist; `costs` is always null in the portal')
	.meta({ id: 'FieldPortalProjectDetail' });

/** A site visit of the caller (or, on the PIC route, of anyone on the project). */
export const fieldPortalSiteVisitSchema = z
	.object(siteVisitShape)
	.describe('A site visit: check-in with selfie and GPS distance, and the check-out')
	.meta({ id: 'FieldPortalSiteVisit' });

/** `data` of `GET /projects/me/site-attendance/radius`. */
export const fieldPortalRadiusSchema = z.object({
	radiusMeters: z.number().describe('Site radius in force, in metres (`site_radius_meters` setting, default 100)'),
});