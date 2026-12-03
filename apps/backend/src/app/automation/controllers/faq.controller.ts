import { z } from 'zod';
import { domainPlugin } from '@http/plugin';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { created, ok } from '@http/response';
import { container } from 'tsyringe';
import { FAQ_SERVICE_TOKEN } from '../constants/di';
import { faqBodySchema, idParamSchema } from '../contracts/whatsapp.contract';
import { faqEntrySchema, faqRemovedSchema } from '../contracts/whatsapp-response.contract';
import type { FaqService } from '../services/faq.service';

/** Drift guards: the documented `data` schema must equal what the service returns. */
export type TFaqDocs = [
	AssertDoc<DocFits<Awaited<ReturnType<FaqService['list']>>[number], typeof faqEntrySchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<FaqService['create']>>, typeof faqEntrySchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<FaqService['update']>>, typeof faqEntrySchema>>,
];

const FAQ_NOT_FOUND = 'The FAQ entry does not exist or was removed (`automation.whatsappNotFound.faq`)';

/**
 * FAQ base of the WhatsApp assistant (`/automation/faq`, M04 stage 2).
 * Reading needs `whatsapp:read`; changes `whatsapp:manage_faq`.
 */
export class FaqController {
	static plugin() {
		const service = container.resolve(FAQ_SERVICE_TOKEN);
		const id = (params: unknown) => idParamSchema.parse(params).id;

		return domainPlugin({ name: 'automation-faq', prefix: '/automation/faq', tags: ['Automation'], guards: 'erp' })
			.get('', async () => ok(await service.list()), {
				erp: { permission: ['whatsapp:read'] },
				detail: routeDoc({
					summary: 'List FAQ entries',
					description:
						'Every live FAQ entry, active and inactive, ordered by `sortOrder` then question. Not paginated. Only active entries are given to the assistant; an entry is approved by being active.',
					permission: ['whatsapp:read'],
					response: z.array(faqEntrySchema),
				}),
			})
			.post(
				'',
				async ({ body, erp, status }) => status(201, created(await service.create(erp.session.user.id, faqBodySchema.parse(body)))),
				{
					erp: { permission: ['whatsapp:manage_faq'] },
					detail: routeDoc({
						summary: 'Add an FAQ entry',
						description:
							'Adds an answer the WhatsApp assistant may use, recording the caller as creator. Omitted `isActive` defaults to true, so a new entry is live for the assistant at once; omitted `sortOrder` defaults to 0.',
						permission: ['whatsapp:manage_faq'],
						body: faqBodySchema,
						response: faqEntrySchema,
						status: 201,
					}),
				},
			)
			.put('/:id', async ({ params, body, erp }) => ok(await service.update(erp.session.user.id, id(params), faqBodySchema.parse(body))), {
				erp: { permission: ['whatsapp:manage_faq'] },
				detail: routeDoc({
					summary: 'Edit an FAQ entry',
					description:
						'Replaces the whole entry and records the caller as editor. It is a full replacement, not a patch: a field left out falls back to its default (`isActive` true, `sortOrder` 0, `keywords` cleared), so send every field. Deactivate an entry with `isActive: false`.',
					permission: ['whatsapp:manage_faq'],
					params: idParamSchema,
					body: faqBodySchema,
					response: faqEntrySchema,
					errors: { 404: FAQ_NOT_FOUND },
				}),
			})
			.delete(
				'/:id',
				async ({ params }) => {
					await service.remove(id(params));
					return ok({ removed: true });
				},
				{
					erp: { permission: ['whatsapp:manage_faq'] },
					detail: routeDoc({
						summary: 'Remove an FAQ entry',
						description:
							'Soft-deletes the entry: it disappears from the list and from the assistant, and the row is kept. Messages the assistant already sent from it keep their reference.',
						permission: ['whatsapp:manage_faq'],
						params: idParamSchema,
						response: faqRemovedSchema,
						errors: { 404: FAQ_NOT_FOUND },
					}),
				},
			);
	}
}
