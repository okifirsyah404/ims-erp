import { parseRoleList } from '@ims-erp/common';
import type { ErpContext } from '@authorization/elysia-auth';
import {
	type IPermissionResolver,
	PERMISSION_RESOLVER_TOKEN,
} from '@authorization/permission-resolver';
import type { ErpPermissionRequest } from '@ims-erp/common';
import { container } from 'tsyringe';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { created, ok, okPaginated } from '@http/response';
import type { TQuotationSelect } from '@drizzle/schemas/sale.schema';
import { QUOTATION_DELIVERY_SERVICE_TOKEN, QUOTATION_SERVICE_TOKEN } from '../constants/di';
import {
	quotationBodySchema,
	quotationVatRateQuerySchema,
	quotationDecisionSchema,
	quotationIdParamSchema,
	quotationListQuerySchema,
	quotationLostSchema,
} from '../contracts/quotation.contract';
import {
	quotationDetailSchema,
	quotationSchema,
	quotationVatRateSchema,
	quotationViewSchema,
} from '../contracts/quotation-response.contract';
import { pdfLinkSchema } from '../contracts/sale-response.contract';
import type { QuotationService, TQuotationContext, TQuotationDetail, TQuotationView } from '../services/quotation.service';
import type { TPdfLink } from '../utils/pdf-link';

/** `/docs` must match what the quotation service returns. */
export type TQuotationDocs = [
	AssertDoc<DocFits<TQuotationView, typeof quotationViewSchema>>,
	AssertDoc<DocFits<TQuotationSelect, typeof quotationSchema>>,
	AssertDoc<DocFits<TQuotationDetail, typeof quotationDetailSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<QuotationService['masterVatRate']>>, typeof quotationVatRateSchema>>,
	AssertDoc<DocFits<TPdfLink, typeof pdfLinkSchema>>,
];

/** A quotation the caller cannot see answers 404, like one that does not exist. */
const NOT_FOUND = 'Quotation not found, or not visible to the caller (`sales.quotationNotFound`)';

/** Errors of a body that builds a quotation (create and replace-draft). */
const BUILD_ERRORS =
	'The customer, company or a line item is missing or inactive (`sales.customerUnavailable`, `sales.itemUnavailable`), the lead does not exist (`sales.leadNotFound`), a line discount exceeds its line (`sales.discountTooLarge`), the net discount rate is outside 0–10000 basis points (`sales.quotationNetDiscountRate`), or a VAT rate other than the tax master’s has no `vatRateReason` (`sales.quotationVatReason`), or the named `projectId` is not a live project of the same customer (`projects.notJoinable`, BE-3-6)';

/**
 * REST controller for quotations (`/sales/quotations`, ADR-0011 step 3c).
 *
 * @remarks
 * HTTP concerns only. The visibility flags are resolved with the same
 * dynamic permission resolver the `erp` guard uses, so admin-edited roles
 * apply to the record rules too.
 */
export class QuotationController {
	static plugin() {
		const service = container.resolve(QUOTATION_SERVICE_TOKEN);
		const delivery = container.resolve(QUOTATION_DELIVERY_SERVICE_TOKEN);
		const permissions = container.resolve<IPermissionResolver>(PERMISSION_RESOLVER_TOKEN);

		const context = async (erp: ErpContext): Promise<TQuotationContext> => {
			const roles = erp.member.role.split(',').map((role) => role.trim());
			const can = (request: ErpPermissionRequest) =>
				permissions.hasPermission(erp.organizationId, roles, request);
			const [approve, exportAll, invoices] = await Promise.all([
				can({ quotation: ['approve'] }),
				can({ quotation: ['export'] }),
				can({ invoice: ['read'] }),
			]);
			return {
				actorUserId: erp.session.user.id,
				canViewAll: approve || exportAll,
				canViewDeals: invoices,
				// P7-3 (K1): the owner may approve their own SPH.
				roles: parseRoleList(erp.member.role),
				email: erp.session.user.email,
				organizationId: erp.organizationId,
				viaApiKey: !!erp.apiKeyId,
			};
		};
		const id = (params: unknown) => quotationIdParamSchema.parse(params).id;

		return domainPlugin({ name: 'sales-quotations', prefix: '/sales/quotations', tags: ['Sales'], guards: 'erp' })
			.get(
				'',
				async ({ query, erp }) =>
					okPaginated(await service.list(await context(erp), quotationListQuerySchema.parse(query))),
				{
					erp: { permission: ['quotation:read'] },
					detail: routeDoc({
						summary: 'List quotations',
						exposed: 'listQuotations',
						description:
							'One page of quotations (SPH), newest first, one row per SPH: superseded revisions stay inside the detail. Holders of `quotation:approve` or `quotation:export` see every quotation; everyone else sees their own, and billing staff (`invoice:read`) also see "Deal" (`won`) ones. Each row carries its validity (`expiresAt`, `expired`).',
						permission: ['quotation:read'],
						query: quotationListQuerySchema,
						response: quotationViewSchema,
						paginated: true,
					}),
				},
			)
			.get(
				'/vat-rate',
				async ({ query, erp }) => ok(await service.masterVatRate(erp.organizationId, quotationVatRateQuerySchema.parse(query).date)),
				{
					erp: { permission: ['quotation:create'] },
					detail: routeDoc({
						summary: 'Get the master VAT rate on a date',
						description:
							'The tax master’s PPN rate in force on a date, in basis points, for the quotation form. When the master has no rate for that date the standard rate is returned with `fromMaster: false`.',
						permission: ['quotation:create'],
						query: quotationVatRateQuerySchema,
						response: quotationVatRateSchema,
					}),
				},
			)
			.get('/:id', async ({ params, erp }) => ok(await service.get(await context(erp), id(params))), {
				erp: { permission: ['quotation:read'] },
				detail: routeDoc({
					summary: 'Get a quotation',
					exposed: 'getQuotation',
					description:
						'One quotation with its sections (title, computed total) and their priced lines (note, short-lived photo URL), the summary (`sectionsSubtotal`, `netDiscountAmount`, `totalAfterDiscount`, `taxTotal`, `grandTotal`), every revision, the status history, the creator and approver, and for a Deal (`won`) SPH its live sales order. Visibility follows the list rules; a quotation the caller may not see answers 404.',
					permission: ['quotation:read'],
					params: quotationIdParamSchema,
					response: quotationDetailSchema,
					errors: { 404: NOT_FOUND },
				}),
			})
			.post(
				'',
				async ({ body, erp, status }) =>
					status(201, created(await service.create(await context(erp), quotationBodySchema.parse(body)))),
				{
					erp: { permission: ['quotation:create'] },
					detail: routeDoc({
						summary: 'Create a draft quotation',
						description:
							'Creates a quotation in status `draft` and numbers it at once (an abandoned draft keeps its number). Lines come grouped in `sections` (a quotation without titles sends one section with an empty title). Customer and line data are snapshotted so later master-data edits never change the SPH; totals are computed server-side from the lines: line total = quantity × unit price − line discount, sub total = sum of the sections, net discount = sub total × `netDiscountRateBps` (half-even to the sen), VAT on the total after discount. The VAT rate defaults to the tax master’s rate on the quotation date; another rate needs a reason. The number, the draft and its entry in the document registry commit together. When `ticketId` is sent the SPH bills that paid service ticket.',
						permission: ['quotation:create'],
						body: quotationBodySchema,
						status: 201,
						response: quotationSchema,
						successDescription: 'The draft quotation',
						errors: {
							409: 'A live quotation or invoice already bills the ticket (`sales.ticketBilled`)',
							422: `${BUILD_ERRORS}; or the ticket cannot be billed or belongs to another customer (\`sales.ticketCustomer\`)`,
						},
					}),
				},
			)
			.patch(
				'/:id',
				async ({ params, body, erp }) =>
					ok(await service.update(await context(erp), id(params), quotationBodySchema.parse(body))),
				{
					erp: { permission: ['quotation:update'] },
					detail: routeDoc({
						summary: 'Replace a draft quotation',
						description:
							'Replaces the header, the sections and every line of a quotation that is still a `draft` (a section sent with its `id` keeps it; sections left out and the old lines are soft-deleted), re-snapshotting the customer and recomputing the totals. Any other status must be revised with `POST /sales/quotations/{id}/revisions` instead. The ticket link is set on create only.',
						permission: ['quotation:update'],
						params: quotationIdParamSchema,
						body: quotationBodySchema,
						response: quotationSchema,
						errors: {
							404: NOT_FOUND,
							422: `The quotation is not a draft (\`sales.quotationState.notDraft\`, also when it left draft meanwhile); or ${BUILD_ERRORS.charAt(0).toLowerCase()}${BUILD_ERRORS.slice(1)}`,
						},
					}),
				},
			)
			.post('/:id/submit', async ({ params, erp }) => ok(await service.submit(await context(erp), id(params))), {
				erp: { permission: ['quotation:submit'] },
				detail: routeDoc({
					summary: 'Submit a quotation for approval',
					exposed: 'submitQuotation',
					description:
						'Moves a quotation `draft → submitted` and records the time. The approval itself is a separate step (`POST /sales/quotations/{id}/decision`) by someone other than the creator.',
					permission: ['quotation:submit'],
					params: quotationIdParamSchema,
					response: quotationSchema,
					errors: {
						404: NOT_FOUND,
						422: 'The quotation is not a draft (`sales.quotationState.notDraft`)',
					},
				}),
			})
			.post(
				'/:id/decision',
				async ({ params, body, erp }) =>
					ok(await service.decide(await context(erp), id(params), quotationDecisionSchema.parse(body))),
				{
					erp: { permission: ['quotation:approve'] },
					detail: routeDoc({
						summary: 'Approve or reject a quotation',
						exposed: 'decideQuotation',
						description:
							'Moves a `submitted` quotation to `approved` (recording the approver) or `rejected` (a reason is required). Separation of duties: the creator may not decide their own SPH, except the owner role, whose self-approval is audited; there is no amount limit.',
						permission: ['quotation:approve'],
						params: quotationIdParamSchema,
						body: quotationDecisionSchema,
						response: quotationSchema,
						errors: {
							403: 'The caller created this quotation and is not the owner (`sales.selfApproval`)',
							404: NOT_FOUND,
							422: 'The quotation is not `submitted` (`sales.quotationState.notSubmitted`)',
						},
					}),
				},
			)
			.post('/:id/revisions', async ({ params, erp }) => ok(await service.revise(await context(erp), id(params))), {
				erp: { permission: ['quotation:update'] },
				detail: routeDoc({
					summary: 'Revise a quotation',
					exposed: 'reviseQuotation',
					description:
						'Supersedes a `submitted`, `approved`, `rejected`, `sent` or `lost` quotation and opens its next draft revision (`<base code>-R<n>`) as a copy of it, sections, line notes and net discount included. The returned row is the new draft. A draft cannot be revised (edit it instead), only the latest revision can, and a Deal (`won`) SPH or one with a live sales order cannot.',
					permission: ['quotation:update'],
					params: quotationIdParamSchema,
					response: quotationSchema,
					successDescription: 'The new draft revision',
					errors: {
						404: NOT_FOUND,
						409: 'The quotation is a Deal or has a live sales order; cancel the order first (`sales.quotationState.won`)',
						422: 'The quotation is a draft (`sales.quotationState.revisionOfDraft`) or is no longer the latest revision (`sales.quotationState.notLatest`)',
					},
				}),
			})
			// B-41: the SPH PDF link (made once, reused) for download, WhatsApp or email without an integration.
			.post('/:id/share-link', async ({ params, erp }) => ok(await delivery.shareLink(await context(erp), id(params))), {
				erp: { permission: ['quotation:send'] },
				detail: routeDoc({
					summary: 'Get the public PDF link of a quotation',
					exposed: 'getQuotationPdfLink',
					description:
						'The public PDF link of a `sent` or `won` quotation, for download or sending by WhatsApp or email. The first call renders the print view to a PDF, files it on the quotation’s registry document and opens a link; later calls reuse the link while more than a day of validity is left.',
					permission: ['quotation:send'],
					params: quotationIdParamSchema,
					response: pdfLinkSchema,
					errors: {
						404: NOT_FOUND,
						422: 'The quotation is not sent or won yet (`sales.notShareable.quotation`), or it is not in the document registry (`sales.pdfUnavailable.notRegistered`)',
						503: 'The server has no PDF renderer configured (`sales.pdfUnavailable.notConfigured`)',
					},
				}),
			})
			.post('/:id/send', async ({ params, erp }) => ok(await service.markSent(await context(erp), id(params))), {
				erp: { permission: ['quotation:send'] },
				detail: routeDoc({
					summary: 'Mark a quotation as sent',
					exposed: 'markQuotationSent',
					description:
						'Moves a quotation `approved → sent`, recording who sent it and when. Afterwards a background job renders the PDF and publishes `quotation.sent` for the automation to deliver it; a failure of that job never undoes the transition, and follow-up reminders start from the sent date.',
					permission: ['quotation:send'],
					params: quotationIdParamSchema,
					response: quotationSchema,
					errors: {
						404: NOT_FOUND,
						422: 'The quotation is not `approved` (`sales.quotationState.notApproved`)',
					},
				}),
			})
			.post(
				'/:id/lost',
				async ({ params, body, erp }) =>
					ok(await service.markLost(await context(erp), id(params), quotationLostSchema.parse(body))),
				{
					erp: { permission: ['quotation:update'] },
					detail: routeDoc({
						summary: 'Mark a quotation as lost',
						description:
							'Closes an open quotation (`draft`, `submitted`, `approved`, `rejected` or `sent`) as `lost` ("Batal") with a reason, and voids its entry in the document registry. "Deal" is never set here: it happens by creating the sales order.',
						permission: ['quotation:update'],
						params: quotationIdParamSchema,
						body: quotationLostSchema,
						response: quotationSchema,
						errors: {
							404: NOT_FOUND,
							422: 'The quotation is not open: it is already won, lost or superseded (`sales.quotationState.notOpen`)',
						},
					}),
				},
			);
	}
}
