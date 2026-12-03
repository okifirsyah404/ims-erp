import { domainPlugin } from '@http/plugin';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { created, noContent, ok } from '@http/response';
import { documentImageFrom } from '@providers/s3/document-image';
import { container } from 'tsyringe';
import { LETTERHEAD_SERVICE_TOKEN } from '../constants/di';
import {
	letterheadCreateSchema,
	letterheadIdParamsSchema,
	letterheadImageParamsSchema,
	letterheadPatchSchema,
	MAX_LETTERHEAD_IMAGE_MB,
	type TLetterheadView,
} from '../contracts/letterhead.contract';
import { letterheadEmptySchema, letterheadViewSchema } from '../contracts/letterhead-response.contract';

const image = (body: unknown, field: string) => documentImageFrom(body, { field, maxMb: MAX_LETTERHEAD_IMAGE_MB });

/** The optional `footer` part of a multipart body: absent or empty is no footer. */
function optionalImage(body: unknown, field: string): File | null {
	const value = body && typeof body === 'object' ? (body as Record<string, unknown>)[field] : undefined;
	if (value === undefined || value === null || value === '' || (value instanceof File && value.size === 0)) return null;
	return image(body, field);
}

/** Drift guard: every documented response must be the shape the service returns. */
export type TLetterheadDocs = [
	AssertDoc<DocFits<TLetterheadView, typeof letterheadViewSchema>>,
	AssertDoc<DocFits<null, typeof letterheadEmptySchema>>,
];

const NOT_FOUND = 'No live letterhead with this id: unknown or already deleted (`company.letterheadNotFound`)';
const BAD_IMAGE = `The image is missing, empty, over ${MAX_LETTERHEAD_IMAGE_MB} MB or not a decodable image (\`common.imageInvalid\`)`;

/**
 * REST controller for letterhead (kop surat) templates
 * (`/companies/letterheads`, ERP-0165).
 *
 * @remarks
 * Any organization member may read them, like the company profile, because
 * prints need them. Managing them needs `company:update`. Images are
 * multipart parts (`header`, `footer`, or `file` when replacing one).
 */
export class LetterheadController {
	static plugin() {
		const service = container.resolve(LETTERHEAD_SERVICE_TOKEN);

		return domainPlugin({
			name: 'company-letterheads',
			prefix: '/companies/letterheads',
			tags: ['Company'],
			guards: 'erp',
		})
			.get('', async () => ok(await service.list()), {
				erp: { permission: [] },
				detail: routeDoc({
					summary: 'List the letterhead templates',
					description:
						'Returns every live (not deleted) letterhead template with short-lived inline image URLs, the default one first and the rest by name. Not paginated. Any organization member may read them, because prints need them; no specific permission is required.',
					permission: [],
					response: letterheadViewSchema.array(),
				}),
			})
			.get('/:id', async ({ params }) => ok(await service.get(letterheadIdParamsSchema.parse(params).id)), {
				erp: { permission: [] },
				detail: routeDoc({
					summary: 'Get a letterhead template',
					description:
						'Returns one live letterhead template with its header and footer image URLs. Any organization member may read it; no specific permission is required.',
					permission: [],
					params: letterheadIdParamsSchema,
					response: letterheadViewSchema,
					errors: { 404: NOT_FOUND },
				}),
			})
			.post(
				'',
				async ({ body, erp }) =>
					created(
						await service.create(
							letterheadCreateSchema.parse(body),
							{ header: image(body, 'header'), footer: optionalImage(body, 'footer') },
							erp.session.user.id,
						),
					),
				{
					erp: { permission: ['company:update'] },
					detail: routeDoc({
						summary: 'Upload a letterhead template',
						description:
							'Creates a letterhead from a `multipart/form-data` body: the text fields `name` and `isDefault`, the required image part `header` and the optional image part `footer` (an absent or empty `footer` means none). ' +
							`Each image is any decodable image up to ${MAX_LETTERHEAD_IMAGE_MB} MB, converted to WebP (longest side 2480 px) and stored under a fresh key. ` +
							'The first letterhead becomes the default whatever `isDefault` says; making a later one the default takes the flag from the previous default.',
						permission: ['company:update'],
						upload: {
							field: 'header',
							description: `Header image printed across the top of documents, at most ${MAX_LETTERHEAD_IMAGE_MB} MB. An optional image part named \`footer\` (same rules) is accepted next to it`,
							fields: letterheadCreateSchema,
						},
						status: 201,
						response: letterheadViewSchema,
						errors: { 422: BAD_IMAGE },
					}),
				},
			)
			.patch(
				'/:id',
				async ({ params, body, erp }) =>
					ok(
						await service.update(
							letterheadIdParamsSchema.parse(params).id,
							letterheadPatchSchema.parse(body),
							erp.session.user.id,
						),
					),
				{
					erp: { permission: ['company:update'] },
					detail: routeDoc({
						summary: 'Rename a letterhead or make it the default',
						description:
							'Changes `name` and/or `isDefault` of a live letterhead; a body with neither is rejected (400). `isDefault: true` takes the flag from the previous default. `isDefault: false` on the default is allowed and leaves no default, so prints then use the generated header. Images are replaced with `PUT /companies/letterheads/{id}/{kind}`.',
						permission: ['company:update'],
						params: letterheadIdParamsSchema,
						body: letterheadPatchSchema,
						response: letterheadViewSchema,
						errors: { 404: NOT_FOUND },
					}),
				},
			)
			.put(
				'/:id/:kind',
				async ({ params, body, erp }) => {
					const { id, kind } = letterheadImageParamsSchema.parse(params);
					return ok(await service.setImage(id, kind, image(body, 'file'), erp.session.user.id));
				},
				{
					erp: { permission: ['company:update'] },
					detail: routeDoc({
						summary: 'Replace the header or footer image of a letterhead',
						description:
							`Replaces the \`header\` or \`footer\` image (\`kind\`) of a live letterhead with the multipart field \`file\` (any decodable image up to ${MAX_LETTERHEAD_IMAGE_MB} MB, converted to WebP). The new image gets a fresh key; the old object is kept so documents already printed still render. Returns the updated letterhead.`,
						permission: ['company:update'],
						params: letterheadImageParamsSchema,
						upload: { field: 'file', description: `Image file, at most ${MAX_LETTERHEAD_IMAGE_MB} MB` },
						response: letterheadViewSchema,
						errors: { 404: NOT_FOUND, 422: BAD_IMAGE },
					}),
				},
			)
			.delete(
				'/:id/footer',
				async ({ params, erp }) =>
					ok(await service.setImage(letterheadIdParamsSchema.parse(params).id, 'footer', null, erp.session.user.id)),
				{
					erp: { permission: ['company:update'] },
					detail: routeDoc({
						summary: 'Remove the footer image of a letterhead',
						description:
							'Clears the footer image of a live letterhead; the stored object is kept. The header cannot be removed (replace it instead). Returns the updated letterhead.',
						permission: ['company:update'],
						params: letterheadIdParamsSchema,
						response: letterheadViewSchema,
						errors: { 404: NOT_FOUND },
					}),
				},
			)
			.delete(
				'/:id',
				async ({ params, erp }) => {
					await service.remove(letterheadIdParamsSchema.parse(params).id, erp.session.user.id);
					return noContent();
				},
				{
					erp: { permission: ['company:update'] },
					detail: routeDoc({
						summary: 'Delete a letterhead template',
						description:
							'Soft-deletes a live letterhead and takes its default flag away (so deleting the default leaves no default). Documents that already picked it still print with its images. Answers 200 with `data: null`.',
						permission: ['company:update'],
						params: letterheadIdParamsSchema,
						response: letterheadEmptySchema,
						errors: { 404: NOT_FOUND },
					}),
				},
			);
	}
}
