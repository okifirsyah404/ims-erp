import { container } from 'tsyringe';
import type { ErpContext } from '@authorization/elysia-auth';
import { GLOBAL_ADMIN_ROLE, hasAppRole } from '@providers/better-auth/ac/admin-ac';
import { domainPlugin } from '@http/plugin';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { created, ok, okPaginated } from '@http/response';
import { z } from 'zod';
import {
	balanceListQueryObject,
	balanceListQuerySchema,
	issueSchema,
	movementListQueryObject,
	movementListQuerySchema,
	receiptSchema,
	recomputeSchema,
} from '../contracts/stock.contract';
import {
	postedMovementSchema,
	projectOptionSchema,
	recomputeResultSchema,
	stockBalanceRowSchema,
	stockMovementRowSchema,
} from '../contracts/stock-response.contract';
import { idParamSchema } from '../contracts/pagination.contract';
import { STOCK_SERVICE_TOKEN } from '../constants/di';
import type {
	StockService,
	TPostedMovement,
	TStockBalanceWithNames,
	TStockMovementWithNames,
} from '../services/stock.service';
import {
	type IPermissionResolver,
	PERMISSION_RESOLVER_TOKEN,
} from '@authorization/permission-resolver';
import { type IWarehousePicResolver, WAREHOUSE_PIC_RESOLVER_TOKEN } from '@authorization/warehouse-pic-resolver';
import { narrowWarehouses, readableWarehouseIds } from '@authorization/warehouse-read-scope';

/** Query of `GET /stock/project-options`. */
const projectOptionsQuerySchema = z.object({ search: z.string().trim().max(100).optional().describe('Text search over project number and title') });

/** `/docs` must match what the stock service returns. */
export type TStockDocs = [
	AssertDoc<DocFits<TStockBalanceWithNames, typeof stockBalanceRowSchema>>,
	AssertDoc<DocFits<TStockMovementWithNames, typeof stockMovementRowSchema>>,
	AssertDoc<DocFits<TPostedMovement, typeof postedMovementSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<StockService['recomputeFromLedger']>>, typeof recomputeResultSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<StockService['projectOptions']>>[number], typeof projectOptionSchema>>,
];

/** Why a manual receipt or issue is refused (422), shared by both routes. */
const MANUAL_STOCK_REFUSALS =
	"the warehouse is unknown or archived (`warehouse.notFound`); the product is unknown or archived (`inventory.referenceUnavailable`); a serialized product without one serial per unit and a whole quantity (`inventory.manualStock.serialsRequired`), or serials sent for a product that has none (`inventory.manualStock.serialsNotAllowed`); the project is not active (`inventory.manualStock.projectNotFound`)";

/** Cost columns (ADR-0011 §5) are restricted to `product:read_cost`. */
const COST_FIELDS = ['unitCost', 'averageCost', 'totalValue'] as const;

function hideCost<T extends object>(row: T): T {
	const copy = { ...row } as Record<string, unknown>;
	for (const field of COST_FIELDS) delete copy[field];
	return copy as T;
}

/**
 * REST controller for the stock ledger, balances, receipts, and issues.
 *
 * @remarks
 * **Authorization** is declared per route through the `erp` macro on
 * `stock:*` permissions and enforced by `erpGuard` before the handler runs.
 *
 * **Scope.** Every read handler narrows to the caller with
 * {@link resolveReadScope}: a tenant caller cannot widen its scope through the
 * query string, it can only narrow within it. The one legitimate cross-tenant
 * read is an application admin asking for `scope=global`, which selects the
 * shared balance rows — those *are* visible to everyone by design.
 *
 * Writes take no organization from the body at all: the acting organization is
 * `ctx.erp.organizationId`, and which balance moves is decided by the warehouse
 * (see the scope rule on `StockService`).
 */
export class StockController {
	/**
	 * Builds the Elysia plugin mounting `/stock`.
	 *
	 * @returns An Elysia instance with the guard and error mapping applied
	 */
	static plugin() {
		const stockService = container.resolve<StockService>(STOCK_SERVICE_TOKEN);
		const permissions = container.resolve<IPermissionResolver>(PERMISSION_RESOLVER_TOKEN);
		const pic = container.resolve<IWarehousePicResolver>(WAREHOUSE_PIC_RESOLVER_TOKEN);
		const canSeeCost = (erp: ErpContext) =>
			permissions.hasPermission(erp.organizationId, erp.member.role.split(',').map((role) => role.trim()), {
				product: ['read_cost'],
			});
		const page = async <T extends object>(erp: ErpContext, result: { meta: unknown; data: T[] }) =>
			(await canSeeCost(erp)) ? result : { ...result, data: result.data.map(hideCost) };
		const posted_ = async <T extends { movement: object; balance: object | null }>(erp: ErpContext, result: T): Promise<T> =>
			(await canSeeCost(erp))
				? result
				: { ...result, movement: hideCost(result.movement), balance: result.balance ? hideCost(result.balance) : null };

		return domainPlugin({
			name: 'inventory-stock',
			prefix: '/stock',
			tags: ['Inventory'],
			guards: 'erp',
		})
			.get(
				'/balances',
				async ({ query, erp }) => {
					const parsed = balanceListQuerySchema.parse(query);
					const { warehouseId, ...filter } = parsed;
					const result = await stockService.paginateBalances({
						...filter,
						// BE-8-2: a person in charge sees only their warehouses.
						warehouseIds: narrowWarehouses(await readableWarehouseIds(erp, pic), warehouseId),
						scopeOrganizationId: resolveReadScope(parsed.scopeOrganizationId, erp),
						// No scope asked by a tenant user: their own rows plus the
						// shared global-warehouse rows (readable by everyone).
						includeShared: parsed.scopeOrganizationId === undefined && !isApplicationAdmin(erp),
					});
					// Cost columns are `null` (not absent) without `product:read_cost`.
					return okPaginated(
						(await canSeeCost(erp))
							? result
							: { ...result, data: result.data.map((row) => ({ ...row, averageCost: null, totalValue: null })) },
					);
				},
				{
					erp: { permission: ['stock:read'] },
					detail: routeDoc({
						summary: 'List stock balances',
						description:
							'One page of material balances (BE-8-2: `stocks` holds materials only; products and components are listed per unit by `GET /products/units` and `GET /inventory/component-units`), per material, warehouse and storage, with the material and warehouse names; filtered (`search` matches the material SKU or name), sorted and paged in SQL. A person in charge of warehouses sees only those warehouses (an application admin, or a `stock:read` holder in charge of none, sees every warehouse). `scope` can only narrow the organization scope, except for an application admin. `averageCost` and `totalValue` are `null` unless the caller also holds `product:read_cost`.',
						permission: ['stock:read'],
						query: balanceListQueryObject,
						response: stockBalanceRowSchema,
						paginated: true,
					}),
				},
			)
			.get(
				'/movements',
				async ({ query, erp }) => {
					const parsed = movementListQuerySchema.parse(query);
					return okPaginated(
						await page(
							erp,
							await stockService.paginateMovements({
								...parsed,
								scopeOrganizationId: resolveReadScope(
									parsed.scopeOrganizationId,
									erp,
								),
							}),
						) as never,
					);
				},
				{
					erp: { permission: ['stock:read'] },
					detail: routeDoc({
						summary: 'List stock movements',
						description:
							'One page of the append-only stock ledger, newest first, with the product and warehouse names. Filter by warehouse, product, type, state, period or the record a movement refers to. The scope rules of the balance list apply. `unitCost` is removed from the rows unless the caller also holds `product:read_cost`.',
						permission: ['stock:read'],
						query: movementListQueryObject,
						response: stockMovementRowSchema,
						paginated: true,
					}),
				},
			)
			.get(
				'/project-options',
				async ({ query }) =>
					ok(
						await stockService.projectOptions(projectOptionsQuerySchema.parse(query).search),
					),
				{
					// B-29: the warehouse picks the project without project:read.
					erp: { permission: ['stock:issue'] },
					detail: routeDoc({
						summary: 'List projects a stock movement can name',
						description:
							'Up to 20 active projects (number, title, customer) for the project picker of a manual receipt or issue. The warehouse team reads this list instead of the project list, so it needs no project permission.',
						permission: ['stock:issue'],
						query: projectOptionsQuerySchema,
						response: projectOptionSchema.array(),
					}),
				},
			)
			.post(
				'/receipts',
				async ({ body, erp, status }) => {
					const parsed = receiptSchema.parse(body);
					// BE-8-3: the warehouse must be live (422 `warehouse.notFound` otherwise).
					await stockService.assertWarehouseLive(parsed.warehouseId);
					// B-29: project and serial numbers are checked by the service.
					const result = await stockService.postManual('receipt', {
						actorOrganizationId: erp.organizationId,
						warehouseId: parsed.warehouseId,
						binId: parsed.binId ?? null,
						itemId: parsed.itemId,
						itemType: parsed.itemType,
						quantity: parsed.quantity,
						occurredAt: parsed.occurredAt
							? new Date(parsed.occurredAt)
							: undefined,
						referenceType: parsed.referenceType ?? null,
						referenceId: parsed.referenceId ?? null,
						createdBy: erp.session.user.id,
						notes: parsed.notes ?? null,
						projectId: parsed.projectId ?? null,
						serialNumbers: parsed.serialNumbers,
					});
					return status(201, created(await posted_(erp, result)));
				},
				{
					erp: { permission: ['stock:receive'] },
					detail: routeDoc({
						summary: 'Receive stock into a warehouse',
						description:
							'Posts a manual receipt: appends a `receipt` movement to the ledger and increases the balance of the warehouse\'s scope (a global warehouse updates the shared balance), valued at the average cost. A serialized product needs one serial number per unit; an `issued` unit comes back in stock and an unknown serial is registered as a new unit. With `projectId` the movement is recorded against that active project. The movement, the balance and the serial changes commit together. No journal is posted. Cost columns are removed from the answer unless the caller also holds `product:read_cost`.',
						permission: ['stock:receive'],
						body: receiptSchema,
						response: postedMovementSchema,
						status: 201,
						errors: {
							409: 'A serial number already exists in another status (`inventory.serialTaken`)',
							422: `Refused by a rule: ${MANUAL_STOCK_REFUSALS}`,
						},
					}),
				},
			)
			.post(
				'/issues',
				async ({ body, erp, status }) => {
					const parsed = issueSchema.parse(body);
					// BE-8-3: the warehouse must be live (422 `warehouse.notFound` otherwise).
					await stockService.assertWarehouseLive(parsed.warehouseId);
					// B-29: project and serial numbers are checked by the service.
					const result = await stockService.postManual('issue', {
						actorOrganizationId: erp.organizationId,
						warehouseId: parsed.warehouseId,
						binId: parsed.binId ?? null,
						itemId: parsed.itemId,
						itemType: parsed.itemType,
						quantity: parsed.quantity,
						occurredAt: parsed.occurredAt
							? new Date(parsed.occurredAt)
							: undefined,
						referenceType: parsed.referenceType ?? null,
						referenceId: parsed.referenceId ?? null,
						createdBy: erp.session.user.id,
						notes: parsed.notes ?? null,
						projectId: parsed.projectId ?? null,
						serialNumbers: parsed.serialNumbers,
					});
					return status(201, created(await posted_(erp, result)));
				},
				{
					erp: { permission: ['stock:issue'] },
					detail: routeDoc({
						summary: 'Issue stock out of a warehouse',
						description:
							'Posts a manual issue: appends an `issue` movement to the ledger and decreases the balance of the warehouse\'s scope, valued at the average cost. Refused if the balance would go negative. A serialized product needs one serial number per unit, each in stock in that warehouse; they become `issued`. With `projectId` the movement is recorded against that active project and counts as its material cost. The movement, the balance and the serial changes commit together. No journal is posted. Cost columns are removed from the answer unless the caller also holds `product:read_cost`.',
						permission: ['stock:issue'],
						body: issueSchema,
						response: postedMovementSchema,
						status: 201,
						errors: {
							422: `Refused by a rule: not enough stock on hand (\`inventory.insufficientStock\`); serials that are not in stock in the warehouse (\`inventory.manualStock.serialsUnavailable\`); ${MANUAL_STOCK_REFUSALS}`,
						},
					}),
				},
			)
			.post(
				'/movements/:id/reverse',
				async ({ params, erp }) => {
					const posted = await stockService.reverseMovement(
						idParamSchema.parse(params).id,
						erp.organizationId,
						erp.session.user.id,
					);
					return ok(posted);
				},
				{
					erp: { permission: ['stock_adjustment:post'] },
					detail: routeDoc({
						summary: 'Reverse a posted movement',
						description:
							'Reverses a `posted` movement by appending an opposing movement (`adjustment_in` for an issue, `adjustment_out` for a receipt) that carries the original\'s quantity, cost and damaged part, and marks the original `reversed`. One-shot: a movement can be reversed once. The reversal may not take the balance below zero, so reversing a receipt of stock that has since been issued is refused. Unlike the receipt and issue routes the answer is not stripped of cost columns.',
						permission: ['stock_adjustment:post'],
						params: idParamSchema,
						response: postedMovementSchema,
						errors: {
							404: 'Movement not found (`inventory.movementNotFound`)',
							409: 'The movement is not `posted` any more or already has a reversal (`inventory.movementAlreadyReversed`)',
							422: 'Reversing would take the balance below zero (`inventory.insufficientStock`), or the warehouse is no longer usable (`warehouse.notFound`)',
						},
					}),
				},
			)
			.post(
				'/balances/recompute',
				async ({ body, erp }) => {
					const parsed = recomputeSchema.parse(body);
					return ok(
						await stockService.recomputeFromLedger(
							resolveRecomputeScope(parsed.scope, erp),
						),
					);
				},
				{
					erp: { permission: ['stock_adjustment:post'] },
					detail: routeDoc({
						summary: 'Recompute balances from the ledger',
						description:
							'Repair operation: rebuilds the quantities, damaged quantities and moving-average costs of one scope from the movement ledger, and removes balances that have no ledger entry. Idempotent. A tenant caller always rebuilds its own organization\'s scope (or the shared one with `scope: "global"`); only an application admin may name another organization\'s scope. Without `scope` the caller\'s organization is rebuilt.',
						permission: ['stock_adjustment:post'],
						body: recomputeSchema,
						response: recomputeResultSchema,
					}),
				},
			);
	}
}

/**
 * Narrows a requested read scope to what the caller may actually see.
 *
 * @param requested - `undefined` = every scope, `null` = shared rows only
 * @param erp - The guard-resolved context
 * @returns The scope to hand the repository, or `undefined` for "no filter"
 * @remarks
 * A tenant caller is pinned to its own organization: asking for another
 * tenant's id yields its own scope rather than an error, because a scope query
 * string is a **filter**, not an authorization decision, and the guard has
 * already established the caller's membership. Only an application admin
 * (no organization membership role `admin`) may read across tenants or ask for
 * the unrestricted view.
 */
function resolveReadScope(
	requested: string | null | undefined,
	erp: ErpContext,
): string | null | undefined {
	if (isApplicationAdmin(erp)) return requested;
	// Shared (global) rows are readable by everyone: a global warehouse is one
	// shared physical space, so its balances are not tenant data.
	if (requested === null) return null;
	return erp.organizationId;
}

/**
 * Resolves the scope a recompute should rebuild.
 *
 * @param requested - `'global'`, a tenant id, or absent
 * @param erp - The guard-resolved context
 * @remarks
 * Unlike a read filter, rebuilding the wrong scope *writes*, so a tenant caller
 * is pinned without a fallback-to-own-scope shortcut and an admin must name a
 * scope explicitly.
 */
function resolveRecomputeScope(
	requested: string | undefined,
	erp: ErpContext,
): string | null {
	if (requested === undefined) return erp.organizationId;
	if (requested === 'global') return null;
	if (isApplicationAdmin(erp)) return requested;
	// A tenant may only recompute its own scope, or the shared one (which it
	// writes to like anyone else). Silently pinning rather than erroring keeps
	// a stale UI's scope value from turning a repair into a 403.
	return erp.organizationId;
}

/**
 * Whether the caller is an application administrator.
 *
 * @param erp - The guard-resolved context
 */
function isApplicationAdmin(erp: ErpContext): boolean {
	return hasAppRole(erp.session.user.role, GLOBAL_ADMIN_ROLE);
}
