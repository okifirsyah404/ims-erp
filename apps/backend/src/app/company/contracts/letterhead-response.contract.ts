import { z } from 'zod';
import { docId, docTimestamp } from '@http/openapi-fields';

/**
 * Response bodies of the letterhead routes (`/companies/letterheads`) as
 * `/docs` publishes them. The controller checks them against the service's
 * return type with `AssertDoc<DocFits<.>>`.
 */

/** A letterhead template as clients see it (`TLetterheadView`). */
export const letterheadViewSchema = z
	.object({
		id: docId('Letterhead id'),
		name: z.string().describe('Template name'),
		isDefault: z.boolean().describe('True for the one default template (at most one live letterhead has it)'),
		headerUrl: z.string().nullable().describe('Short-lived (one hour) inline URL of the header image (WebP)'),
		footerUrl: z.string().nullable().describe('Short-lived (one hour) inline URL of the footer image; null when there is none'),
		updatedAt: docTimestamp('When the template or one of its images last changed'),
	})
	.meta({ id: 'LetterheadRecord' })
	.describe('A letterhead (kop surat) template. Image storage keys are never returned, only inline URLs');

/** `data` of the routes that return no data. */
export const letterheadEmptySchema = z.null().describe('Always `null`: the route returns no data');
