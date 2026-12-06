import { container } from 'tsyringe';
import type { ErpContext } from '@authorization/elysia-auth';
import { GLOBAL_ADMIN_ROLE, hasAppRole } from '@providers/better-auth/ac/admin-ac';
import { PERMISSION_RESOLVER_TOKEN } from '@authorization/permission-resolver';
import type { IPermissionResolver } from '@authorization/permission-resolver';
import { domainPlugin } from '@http/plugin';
import { fileOf, xlsxResponse } from '@shared/import';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { created, ok, okPaginated } from '@http/response';
import type { TStockAdjustmentSelect } from '@drizzle/schemas/inventory.schema';
import {
	adjustmentListQuerySchema,
	approveAdjustmentSchema,
	createAdjustmentSchema,
	rejectAdjustmentSchema,
	setAdjustmentLinesSchema,
} from '../contracts/adjustment.contract';
import {
	openingStockImportResultSchema,
	stockAdjustmentDetailSchema,
	stockAdjustmentListItemSchema,
	stockAdjustmentSchema,
} from '../contracts/adjustment-response.contract';
import { idParamSchema } from '../contracts/pagination.contract';
import { ADJUSTMENT_SERVICE_TOKEN, STOCK_SERVICE_TOKEN } from '../constants/di';
import type {
	AdjustmentService,
	TAdjustmentActor,
	TAdjustmentDetail,
	TAdjustmentListItem,
} from '../services/adjustment.service';
import type { StockService } from '../services/stock.service';

/** `/docs` must match what the adjustment service returns. */
export type TAdjustmentDocs = [
	AssertDoc<DocFits<TStockAdjustmentSelect, typeof stockAdjustmentSchema>>,
	AssertDoc<DocFits<TAdjustmentDetail, typeof stockAdjustmentDetailSchema>>,
	AssertDoc<DocFits<TAdjustmentListItem, typeof stockAdjustmentListItemSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<AdjustmentService['importOpeningStock']>>, typeof openingStockImportResultSchema>>,
];

/** Why raising or changing the lines of an adjustment is refused (422), shared by the routes that write lines. */
const LINE_REFUSALS =
	"a product that is unknown or archived, or a storage that is not in the warehouse (`inventory.referenceUnavailable`); the same product twice for one storage (`inventory.adjustmentDuplicateLine`)";

/**
 * REST controller for the stock adjustment document workflow.
 *
 * @remarks
 * **Authorization** is declared per route: `stock_adjustment:create` to raise,
 * `stock_adjustment:approve` to approve or reject, and the state handlers
 * (submit/cancel/post) ride the same write permission as creation. The
 * **self-approval bypass** is computed here, not in the service: the service
 * receives a plain {@link TAdjustmentActor} flag so it never reads a session.
 *
 * **Tenant scope** is always `ctx.erp.organizationId`. An adjustment is raised
 * by a tenant even when it targets a global warehouse — the document belongs to
 * the tenant, the stock does not.
 */
export class AdjustmentController {
	/**
	 * Builds the Elysia plugin mounting `/stock/adjustments`.
	 *
	 * @returns An Elysia instance with the guard and error mapping applied
	 */
	static plugin() {
		const adjustmentService = container.resolve<AdjustmentService>(
			ADJUSTMENT_SERVICE_TOKEN,
		);
		// ERP-0031: link check for the create route. Same module, so reusing the
		// stock service's assert avoids teaching AdjustmentService the rule.
		const stockServiceForLinks = container.resolve<StockService>(
			STOCK_SERVICE_TOKEN,
		);
		const resolver = container.resolve<IPermissionResolver>(
			PERMISSION_RESOLVER_TOKEN,
		);

		/**
		 * Builds the actor context for a transition.
		 *
		 * @param erp - The guard-resolved context
		 * @remarks
		 * P7-3 (K1): the actor's organization roles go to the service, which
		 * lets only the owner approve an adjustment they raised (the old
		 * `canSelfApprove` bypass for every approver is gone).
		 */
		const actorFor = async (erp: ErpContext): Promise<TAdjustmentActor> => ({
			actorUserId: erp.session.user.id,
			roles: erp.member.role.split(',').map((role) => role.trim()),
			email: erp.session.user.email,
		});

		/** Line costs (opening stock) are for `product:read_cost` holders only. */
		const canSeeCost = (erp: ErpContext) =>
			resolver.hasPermission(
				erp.organizationId,
				erp.member.role.split(',').map((role) => role.trim()),
				{ product: ['read_cost'] },
			);
		const present = async (erp: ErpContext, detail: TAdjustmentDetail) =>
			(await canSeeCost(erp))
				? detail
				: { ...detail, lines: detail.lines.map((line) => ({ ...line, unitCost: null })), averageCosts: undefined };
		const withoutCostInput = async <T extends { lines: { unitCost?: number | null }[] }>(
			erp: ErpContext,
			body: T,
		): Promise<T> =>
			(await canSeeCost(erp))
				? body
				: { ...body, lines: body.lines.map((line) => ({ ...line, unitCost: null })) };
		/** Full audit actor from the session + request headers. */
		const auditActor = (erp: ErpContext, request: Request) => ({
			userId: erp.session.user.id,
			email: erp.session.user.email,
			ip: request.headers.get('x-forwarded-for'),
			userAgent: request.headers.get('user-agent'),
		});

		return domainPlugin({
			name: 'inventory-adjustments',
			prefix: '/stock/adjustments',
			tags: ['Inventory'],
			guards: 'erp',
		})
			.get(
				'',
				async ({ query, erp }) =>
					okPaginated(
						await adjustmentService.paginate({
							...adjustmentListQuerySchema.parse(query),
							organizationId: erp.organizationId,
						}),
					),
				{
					erp: { permission: ['stock_adjustment:read'] },
					detail: routeDoc({
						summary: 'List stock adjustments',
						description:
							'One page of the stock adjustment documents of the caller\'s organization. Filter by warehouse, status, type or text.',
						permission: ['stock_adjustment:read'],
						query: adjustmentListQuerySchema,
						response: stockAdjustmentListItemSchema,
						paginated: true,
					}),
				},
			)
			// L-12-D: before `/:id`, so `import` is never read as an id.
			.get('/import/template', async () => xlsxResponse(await adjustmentService.openingStockTemplate(), 'template-stok-awal.xlsx'), {
				erp: { permission: ['stock_adjustment:create'] },
				detail: routeDoc({
					summary: 'Download the opening stock template',
					description:
						'The spreadsheet template (`template-stok-awal.xlsx`) for the opening stock import: columns warehouse code, SKU, quantity, purchase price and note, with one example row. One warehouse per file.',
					permission: ['stock_adjustment:create'],
					response: { raw: { status: 200, description: 'The template workbook', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' } },
				}),
			})
			.post(
				'/import',
				async ({ body, erp }) =>
					ok(
						await adjustmentService.importOpeningStock(erp.organizationId, fileOf(body), await actorFor(erp), {
							withCost: await canSeeCost(erp),
							// ERP-0031: the warehouse must be linked to the caller's organization (global admins bypass).
							assertLinked: async (warehouseId) => {
								if (!hasAppRole(erp.session.user.role, GLOBAL_ADMIN_ROLE)) {
									await stockServiceForLinks.assertWarehouseLinkedFor(warehouseId, erp.organizationId);
								}
							},
						}),
					),
				{
					erp: { permission: ['stock_adjustment:create'] },
					detail: routeDoc({
						summary: 'Import opening stock',
						description:
							'Reads an `.xlsx` or `.csv` file (max 2 MB, 2000 rows, one warehouse per file) and creates ONE draft `recount` adjustment with reason `opening_stock`, one line per SKU. All rows or none: when any row is wrong the answer is 200 with `imported: 0` and `errors` listing every row, and nothing is created. Serialized and non-stock products are refused per row. The cost column is only read for callers holding `product:read_cost`. The draft still goes through submit and approval like any adjustment.',
						permission: ['stock_adjustment:create'],
						upload: { field: 'file', description: 'The opening stock spreadsheet (.xlsx or .csv)' },
						response: openingStockImportResultSchema,
						errors: {
							422: `The upload is not an .xlsx/.csv, is over 2 MB, empty or over 2000 rows (\`import.type\`, \`import.size\`, \`import.empty\`, \`import.tooMany\`); the warehouse is not linked to the caller's organization (\`warehouse.notFound\`); or ${LINE_REFUSALS}`,
						},
					}),
				},
			)
			.get(
				'/:id',
				async ({ params, erp }) =>
					ok(
						await present(
							erp,
							await adjustmentService.findDetail(
								idParamSchema.parse(params).id,
								erp.organizationId,
							),
						),
					),
				{
					erp: { permission: ['stock_adjustment:read'] },
					detail: routeDoc({
						summary: 'Get a stock adjustment',
						description:
							'One adjustment of the caller\'s organization with its lines, the display names of its products and people, and the average cost of each line\'s balance. Line costs and `averageCosts` are only returned to callers who also hold `product:read_cost`.',
						permission: ['stock_adjustment:read'],
						params: idParamSchema,
						response: stockAdjustmentDetailSchema,
						errors: { 404: 'Adjustment not found or not of the caller\'s organization (`inventory.adjustmentNotFound`)' },
					}),
				},
			)
			.post(
				'',
				async ({ body, erp, status }) => {
					const parsed = await withoutCostInput(erp, createAdjustmentSchema.parse(body));
					// ERP-0031: the target warehouse must be linked to the caller's
					// organization. A global admin bypasses; unlinked is a 404 so
					// warehouse ids cannot be probed.
					if (!hasAppRole(erp.session.user.role, GLOBAL_ADMIN_ROLE)) {
						await stockServiceForLinks.assertWarehouseLinkedFor(
							parsed.warehouseId,
							erp.organizationId,
						);
					}
					const detail = await adjustmentService.create(
						erp.organizationId,
						parsed,
						await actorFor(erp),
					);
					return status(201, created(await present(erp, detail)));
				},
				{
					erp: { permission: ['stock_adjustment:create'] },
					detail: routeDoc({
						summary: 'Raise a stock adjustment',
						description:
							'Creates an adjustment in `draft` for a warehouse, with its lines. Each line states the counted TOTAL (`quantityAfter`); the current on-hand quantity is snapshotted as `quantityBefore` and the movement direction is derived on posting. The document belongs to the caller\'s organization even when the warehouse is global. Line costs are dropped unless the caller holds `product:read_cost`. No stock moves until the document is approved and posted.',
						permission: ['stock_adjustment:create'],
						body: createAdjustmentSchema,
						response: stockAdjustmentDetailSchema,
						status: 201,
						errors: {
							422: `Refused by a rule: the warehouse is unknown or not linked to the caller's organization (\`warehouse.notFound\`; application admins skip the link check); ${LINE_REFUSALS}`,
						},
					}),
				},
			)
			.put(
				'/:id/lines',
				async ({ params, body, erp }) =>
					ok(
						await present(
							erp,
							await adjustmentService.setLines(
								idParamSchema.parse(params).id,
								erp.organizationId,
								(await withoutCostInput(erp, setAdjustmentLinesSchema.parse(body))).lines,
							),
						),
					),
				{
					erp: { permission: ['stock_adjustment:create'] },
					detail: routeDoc({
						summary: 'Replace the lines of a draft adjustment',
						description:
							'Replaces ALL lines of a `draft` adjustment with the given set and re-snapshots the on-hand quantities. Line costs are dropped unless the caller holds `product:read_cost`. The answer holds the header and lines only (no names).',
						permission: ['stock_adjustment:create'],
						params: idParamSchema,
						body: setAdjustmentLinesSchema,
						response: stockAdjustmentDetailSchema,
						errors: {
							404: 'Adjustment not found or not of the caller\'s organization (`inventory.adjustmentNotFound`)',
							422: `The adjustment is not a draft (\`inventory.adjustmentTransition\`), or ${LINE_REFUSALS}`,
						},
					}),
				},
			)
			.post(
				'/:id/submit',
				async ({ params, erp, request }) =>
					ok(
						await adjustmentService.submit(
							idParamSchema.parse(params).id,
							erp.organizationId,
							auditActor(erp, request),
						),
					),
				{
					erp: { permission: ['stock_adjustment:create'] },
					detail: routeDoc({
						summary: 'Submit an adjustment for approval',
						description:
							'Moves a `draft` adjustment to `submitted`, waiting for an approver. Writes an audit entry. No stock moves.',
						permission: ['stock_adjustment:create'],
						params: idParamSchema,
						response: stockAdjustmentSchema,
						errors: {
							404: 'Adjustment not found or not of the caller\'s organization (`inventory.adjustmentNotFound`)',
							422: 'The adjustment is not a draft (`inventory.adjustmentTransition`)',
						},
					}),
				},
			)
			.post(
				'/:id/approve',
				async ({ params, body, erp }) => {
					// FU8: only `product:read_cost` holders may set the price; others
					// approve at the average cost.
					const { costs } = approveAdjustmentSchema.parse(body ?? {});
					return ok(
						await adjustmentService.approve(
							idParamSchema.parse(params).id,
							erp.organizationId,
							await actorFor(erp),
							(await canSeeCost(erp)) ? (costs ?? {}) : {},
						),
					);
				},
				{
					erp: { permission: ['stock_adjustment:approve'] },
					detail: routeDoc({
						summary: 'Approve an adjustment',
						description:
							'Moves a `submitted` adjustment to `approved` and records the approver. A line that adds stock is stamped with the cost entered in `costs` (only honoured for approvers holding `product:read_cost`), else the balance\'s average cost; a line with neither refuses the approval. The person who raised the document cannot approve it unless they are an owner of the organization (the approval is then audited as a self-approval). No stock moves until the adjustment is posted.',
						permission: ['stock_adjustment:approve'],
						params: idParamSchema,
						body: approveAdjustmentSchema,
						bodyOptional: true,
						response: stockAdjustmentSchema,
						errors: {
							403: 'The approver raised this adjustment and is not an owner (`inventory.selfApprovalForbidden`)',
							404: 'Adjustment not found or not of the caller\'s organization (`inventory.adjustmentNotFound`)',
							422: 'The adjustment is not submitted (`inventory.adjustmentTransition`), or a line that adds stock has no cost entered and no average cost yet (`inventory.adjustmentCostMissing`)',
						},
					}),
				},
			)
			.post(
				'/:id/reject',
				async ({ params, body, erp, request }) =>
					ok(
						await adjustmentService.reject(
							idParamSchema.parse(params).id,
							erp.organizationId,
							rejectAdjustmentSchema.parse(body ?? {}).reason,
							auditActor(erp, request),
						),
					),
				{
					erp: { permission: ['stock_adjustment:approve'] },
					detail: routeDoc({
						summary: 'Reject an adjustment',
						description:
							'Moves a `submitted` adjustment to `rejected` (final) and stores the reason, which is shown on the document. Writes an audit entry. No stock moves.',
						permission: ['stock_adjustment:approve'],
						params: idParamSchema,
						body: rejectAdjustmentSchema,
						response: stockAdjustmentSchema,
						errors: {
							404: 'Adjustment not found or not of the caller\'s organization (`inventory.adjustmentNotFound`)',
							422: 'The adjustment is not submitted (`inventory.adjustmentTransition`)',
						},
					}),
				},
			)
			.post(
				'/:id/cancel',
				async ({ params, erp, request }) =>
					ok(
						await adjustmentService.cancel(
							idParamSchema.parse(params).id,
							erp.organizationId,
							auditActor(erp, request),
						),
					),
				{
					erp: { permission: ['stock_adjustment:create'] },
					detail: routeDoc({
						summary: 'Cancel an adjustment',
						description:
							'Moves a `draft` or `submitted` adjustment to `cancelled` (final). Writes an audit entry. No stock moves.',
						permission: ['stock_adjustment:create'],
						params: idParamSchema,
						response: stockAdjustmentSchema,
						errors: {
							404: 'Adjustment not found or not of the caller\'s organization (`inventory.adjustmentNotFound`)',
							422: 'The adjustment is already approved, rejected, posted or cancelled (`inventory.adjustmentTransition`)',
						},
					}),
				},
			)
			.post(
				'/:id/post',
				async ({ params, erp }) =>
					ok(
						await present(
							erp,
							await adjustmentService.post(
								idParamSchema.parse(params).id,
								erp.organizationId,
								await actorFor(erp),
							),
						),
					),
				{
					erp: { permission: ['stock_adjustment:post'] },
					detail: routeDoc({
						summary: 'Post an approved adjustment',
						description:
							'Moves an `approved` adjustment to `posted` and writes one `adjustment_in` or `adjustment_out` movement per line whose counted total differs from the live on-hand quantity (the difference is the quantity; a line that agrees writes nothing). Increases enter at the line cost, else the average cost; the inventory variance journal is booked. All lines and the status change commit together: any failing line rolls everything back. Idempotent: an already posted adjustment is returned unchanged. Line costs are returned as null unless the caller holds `product:read_cost`.',
						permission: ['stock_adjustment:post'],
						params: idParamSchema,
						response: stockAdjustmentDetailSchema,
						errors: {
							404: 'Adjustment not found or not of the caller\'s organization (`inventory.adjustmentNotFound`)',
							422: 'The adjustment is not approved (`inventory.adjustmentTransition`), has no lines (`inventory.adjustmentHasNoLines`), a line that adds stock has no cost (`inventory.adjustmentCostMissing`), or a decrease would take the balance below zero (`inventory.insufficientStock`)',
						},
					}),
				},
			);
	}
}
