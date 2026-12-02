import { z } from 'zod';
import type { TPurchaseTermTemplateSelect } from '@drizzle/schemas/procurement.schema';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { created, noContent, ok } from '@http/response';
import { container } from 'tsyringe';
import { PURCHASE_TERM_TEMPLATE_SERVICE_TOKEN } from '../constants/di';
import {
	purchaseTermTemplateBodySchema,
	purchaseTermTemplateParamsSchema,
} from '../contracts/purchase-term-template.contract';
import { purchaseTermTemplateViewSchema } from '../contracts/purchase-term-template-response.contract';

/** `/docs` must match the template row the service returns. */
export type TPurchaseTermTemplateDocs = [AssertDoc<DocFits<TPurchaseTermTemplateSelect, typeof purchaseTermTemplateViewSchema>>];

const NOT_FOUND = 'Purchase term template not found (`procurement.termTemplateNotFound`)';
const PLACEHOLDER = 'Payment terms, terms or notes hold an unknown or malformed `{{placeholder}}` (`procurement.termPlaceholder`)';

const id = (params: unknown) => purchaseTermTemplateParamsSchema.parse(params).id;

/**
 * REST controller for purchase term templates
 * (`/procurement/purchase-term-templates`, ERP-0165).
 *
 * @remarks
 * Whoever reads purchase orders may read the templates; whoever edits
 * purchase orders may manage them.
 */
export class PurchaseTermTemplateController {
	static plugin() {
		const service = container.resolve(PURCHASE_TERM_TEMPLATE_SERVICE_TOKEN);

		return domainPlugin({
			name: 'procurement-purchase-term-templates',
			prefix: '/procurement/purchase-term-templates',
			tags: ['Procurement'],
			guards: 'erp',
		})
			.get('', async () => ok(await service.list()), {
				erp: { permission: ['purchase_order:read'] },
				detail: routeDoc({
					summary: 'List purchase term templates',
					description:
						'All live purchase term templates (not paginated): the default first, then by name. A template holds payment terms, purchase terms and notes that the order form copies into a new purchase order.',
					permission: ['purchase_order:read'],
					response: purchaseTermTemplateViewSchema.array(),
				}),
			})
			.get('/:id', async ({ params }) => ok(await service.get(id(params))), {
				erp: { permission: ['purchase_order:read'] },
				detail: routeDoc({
					summary: 'Get a purchase term template',
					description: 'One live purchase term template.',
					permission: ['purchase_order:read'],
					params: purchaseTermTemplateParamsSchema,
					response: purchaseTermTemplateViewSchema,
					errors: { 404: NOT_FOUND },
				}),
			})
			.post(
				'',
				async ({ body, erp }) =>
					created(await service.create(purchaseTermTemplateBodySchema.parse(body), erp.session.user.id)),
				{
					erp: { permission: ['purchase_order:update'] },
					detail: routeDoc({
						summary: 'Create a purchase term template',
						description:
							'Creates a template company-wide. With `isDefault: true` the previous default stops being one in the same transaction (there is at most one). Terms and notes may hold `{{placeholders}}` that are resolved when an order is printed; unknown ones are refused. The HTTP status is 200 and the envelope `status` is 201.',
						permission: ['purchase_order:update'],
						body: purchaseTermTemplateBodySchema,
						response: purchaseTermTemplateViewSchema,
						successDescription: 'The new template',
						errors: { 422: PLACEHOLDER },
					}),
				},
			)
			.put(
				'/:id',
				async ({ params, body, erp }) =>
					ok(await service.update(id(params), purchaseTermTemplateBodySchema.parse(body), erp.session.user.id)),
				{
					erp: { permission: ['purchase_order:update'] },
					detail: routeDoc({
						summary: 'Replace a purchase term template',
						description:
							'Replaces name, payment terms, terms, notes and the default flag of a live template; `isDefault: true` moves the default to it in the same transaction. Orders that copied the text never change.',
						permission: ['purchase_order:update'],
						params: purchaseTermTemplateParamsSchema,
						body: purchaseTermTemplateBodySchema,
						response: purchaseTermTemplateViewSchema,
						errors: { 404: NOT_FOUND, 422: PLACEHOLDER },
					}),
				},
			)
			.delete(
				'/:id',
				async ({ params, erp }) => {
					await service.remove(id(params), erp.session.user.id);
					return noContent();
				},
				{
					erp: { permission: ['purchase_order:update'] },
					detail: routeDoc({
						summary: 'Delete a purchase term template',
						description:
							'Soft-deletes a live template. Orders keep the text they copied, since an order never references its template. Answers `data: null`.',
						permission: ['purchase_order:update'],
						params: purchaseTermTemplateParamsSchema,
						response: z.null(),
						successDescription: 'Deleted; `data` is null',
						errors: { 404: NOT_FOUND },
					}),
				},
			);
	}
}
