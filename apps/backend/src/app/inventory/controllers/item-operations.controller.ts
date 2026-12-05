import type { ErpContext } from '@authorization/elysia-auth';
import { domainPlugin } from '@http/plugin';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { created, noContent, ok, okPaginated } from '@http/response';
import { container } from 'tsyringe';
import { z } from 'zod';
import type {
	TConditionCheckSelect,
	TDisposalSelect,
	TItemSelect,
	TMaintenanceSelect,
	TToolSetItemSelect,
	TToolSetSelect,
} from '@drizzle/schemas/inventory.schema';
import type { TAuditActor } from '@shared/audit';
import {
	DISPOSAL_SERVICE_TOKEN,
	ITEM_CUSTODY_SERVICE_TOKEN,
	ITEM_DOCUMENT_SERVICE_TOKEN,
	ITEM_IMAGE_SERVICE_TOKEN,
	ITEM_REPOSITORY_TOKEN,
	MAINTENANCE_SERVICE_TOKEN,
	TOOL_SET_SERVICE_TOKEN,
} from '../constants/di';
import {
	conditionCheckSchema,
	disposalCreateSchema,
	disposalListQuerySchema,
	itemDocumentUploadSchema,
	itemMoveSchema,
	itemPlaceSchema,
	itemTransferSchema,
	listQuery,
	maintenanceCreateSchema,
	toolSetCreateSchema,
	toolSetItemAddSchema,
	toolSetListQuerySchema,
	toolSetRowParamSchema,
	toolSetUpdateSchema,
} from '../contracts/item-operations.contract';
import type { TItemMovementSelect } from '../contracts/item-movement.repository.interface';
import {
	itemConditionCheckSchema,
	itemDisposalSchema,
	itemDocumentSchema,
	itemHistorySchema,
	itemMaintenanceSchema,
	itemMovementSchema,
	itemToolSetDetailSchema,
	itemToolSetLineSchema,
	itemToolSetSchema,
} from '../contracts/item-operations-response.contract';
import { idParamSchema } from '../contracts/pagination.contract';
import { ItemRuleViolationError } from '../errors/item.errors';
import type { TItemDocumentView } from '../services/item-document.service';
import type { TWithItemImage } from '../services/item-image.service';

/** `/docs` must match what the item operation services return. */
export type TItemOperationsDocs = [
	AssertDoc<DocFits<TItemMovementSelect, typeof itemMovementSchema>>,
	AssertDoc<DocFits<TConditionCheckSelect, typeof itemConditionCheckSchema>>,
	AssertDoc<DocFits<TMaintenanceSelect, typeof itemMaintenanceSchema>>,
	AssertDoc<DocFits<TItemDocumentView, typeof itemDocumentSchema>>,
	AssertDoc<
		DocFits<
			{
				item: TWithItemImage<TItemSelect>;
				history: {
					movements: TItemMovementSelect[];
					conditionChecks: TConditionCheckSelect[];
					maintenances: TMaintenanceSelect[];
					documents: TItemDocumentView[];
				};
			} | null,
			typeof itemHistorySchema
		>
	>,
	AssertDoc<DocFits<TDisposalSelect, typeof itemDisposalSchema>>,
	AssertDoc<DocFits<TToolSetSelect, typeof itemToolSetSchema>>,
	AssertDoc<DocFits<TToolSetSelect & { items: TToolSetItemSelect[] }, typeof itemToolSetDetailSchema>>,
	AssertDoc<DocFits<TToolSetItemSelect, typeof itemToolSetLineSchema>>,
];

const NOT_FOUND = 'Asset not found, archived or in another organization (`assets.assetNotFound`)';
/** The disposal and tool set lookups answer with the asset's not-found key. */
const DISPOSAL_NOT_FOUND = 'Disposal not found or in another organization (answered with `assets.assetNotFound`)';
const TOOL_SET_NOT_FOUND = 'Tool set not found or in another organization (answered with `assets.assetNotFound`)';
const LOCATION_REFUSED =
	'The warehouse is unknown or not linked to the organization (`warehouse.notFound`), or the storage is not in that warehouse (`warehouse.storageNotFound`)';
const noData = z.null().describe('No payload');

/**
 * Audit actor derived from the guard-resolved session and request headers,
 * never from client input (house pattern).
 */
function auditActor(erp: ErpContext, request: Request): TAuditActor {
	return {
		userId: erp.session.user.id,
		email: erp.session.user.email,
		ip: request.headers.get('x-forwarded-for'),
		userAgent: request.headers.get('user-agent'),
	};
}

/**
 * REST controller for the operations of item units (`/inventory/...`):
 * location, movements, condition checks, maintenance, documents, disposal and
 * tool sets.
 *
 * @remarks
 * Permissions ride the existing `asset:*` matrix (D16): location changes need
 * `asset:update`, service logs `asset:maintain`, the disposal workflow
 * `asset:dispose`, everything else read/update. Unit sub-resources nest under
 * `/inventory/items/:id/...`; disposals and tool sets are organization-level
 * documents. Depreciation is not here: finance owns it (ADR-0024 Q15).
 */
export class ItemOperationsController {
	static plugin() {
		const custody = container.resolve(ITEM_CUSTODY_SERVICE_TOKEN);
		const maintenance = container.resolve(MAINTENANCE_SERVICE_TOKEN);
		const disposals = container.resolve(DISPOSAL_SERVICE_TOKEN);
		const documents = container.resolve(ITEM_DOCUMENT_SERVICE_TOKEN);
		const toolSets = container.resolve(TOOL_SET_SERVICE_TOKEN);
		const items = container.resolve(ITEM_REPOSITORY_TOKEN);
		const itemImages = container.resolve(ITEM_IMAGE_SERVICE_TOKEN);
		const id = (params: unknown) => idParamSchema.parse(params).id;

		return (
			domainPlugin({
				name: 'inventory-item-operations',
				prefix: '/inventory',
				tags: ['Inventory'],
				guards: 'erp',
			})
				/* ------------------------------ location ----------------------------- */
				.post(
					'/items/:id/place',
					async ({ params, body, erp, request, status }) =>
						status(
							201,
							created(
								await custody.place(
									id(params),
									erp.organizationId,
									itemPlaceSchema.parse(body),
									auditActor(erp, request),
								),
							),
						),
					{
						erp: { permission: ['asset:update'] },
						detail: routeDoc({
							summary: 'Place an asset in a warehouse',
							description:
								'Places a `ready` asset into a warehouse (optionally a storage inside it): writes a `receipt` movement and sets the warehouse, storage and location of the asset in one transaction. Audited.',
							permission: ['asset:update'],
							params: idParamSchema,
							body: itemPlaceSchema,
							status: 201,
							response: itemMovementSchema,
							successDescription: 'The `receipt` movement that was written',
							errors: {
								404: NOT_FOUND,
								422: `The asset is not \`ready\` (\`assets.placeBlocked\`); or ${LOCATION_REFUSED.charAt(0).toLowerCase()}${LOCATION_REFUSED.slice(1)}`,
							},
						}),
					},
				)
				.post(
					'/items/:id/transfer',
					async ({ params, body, erp, request, status }) =>
						status(
							201,
							created(
								await custody.transfer(
									id(params),
									erp.organizationId,
									itemTransferSchema.parse(body),
									auditActor(erp, request),
								),
							),
						),
					{
						erp: { permission: ['asset:update'] },
						detail: routeDoc({
							summary: 'Transfer an asset to another storage',
							description:
								'Moves a `ready` asset to another warehouse and storage: writes a `transfer_out` movement carrying the origin and the target and updates the location of the asset in one transaction. Audited.',
							permission: ['asset:update'],
							params: idParamSchema,
							body: itemTransferSchema,
							status: 201,
							response: itemMovementSchema,
							successDescription: 'The `transfer_out` movement that was written',
							errors: {
								404: NOT_FOUND,
								422: `The asset is not \`ready\` (\`assets.transferBlocked\`); or ${LOCATION_REFUSED.charAt(0).toLowerCase()}${LOCATION_REFUSED.slice(1)}`,
							},
						}),
					},
				)
				/* ----------------------------- movements ----------------------------- */
				.post(
					'/items/:id/movements',
					async ({ params, body, erp, request, status }) =>
						status(
							201,
							created(
								await custody.move(
									id(params),
									erp.organizationId,
									itemMoveSchema.parse(body),
									auditActor(erp, request),
								),
							),
						),
					{
						erp: { permission: ['asset:update'] },
						detail: routeDoc({
							summary: 'Record an off-site move',
							description:
								'Records a manual `project_site` move of an asset. The status does not change; when the destination differs from the location kept on the asset it becomes the new location. Audited.',
							permission: ['asset:update'],
							params: idParamSchema,
							body: itemMoveSchema,
							status: 201,
							response: itemMovementSchema,
							successDescription: 'The movement that was written',
							errors: { 404: NOT_FOUND },
						}),
					},
				)
				.get(
					'/items/:id/movements',
					async ({ params, query, erp }) =>
						okPaginated(
							await custody.listMovements({
								itemId: id(params),
								organizationId: erp.organizationId,
								...listQuery.parse(query),
							}),
						),
					{
						erp: { permission: ['asset:read'] },
						detail: routeDoc({
							summary: 'List the movements of an asset',
							description:
								'The location trail of an asset, newest first: placements, transfers, off-site moves and the movements of its borrowings. An unknown asset gives an empty page.',
							permission: ['asset:read'],
							params: idParamSchema,
							query: listQuery,
							response: itemMovementSchema,
							paginated: true,
							errors: {},
						}),
					},
				)
				/* -------------------------- condition checks ------------------------- */
				.post(
					'/items/:id/condition-checks',
					async ({ params, body, erp, request, status }) =>
						status(
							201,
							created(
								await maintenance.recordCondition(
									id(params),
									erp.organizationId,
									conditionCheckSchema.parse(body),
									auditActor(erp, request),
								),
							),
						),
					{
						erp: { permission: ['asset:update'] },
						detail: routeDoc({
							summary: 'Record a condition check',
							description:
								'Records a condition check of an asset (the caller is stored as the checker) and, in the same transaction, sets the current condition of the asset to the condition found. Audited.',
							permission: ['asset:update'],
							params: idParamSchema,
							body: conditionCheckSchema,
							status: 201,
							response: itemConditionCheckSchema,
							successDescription: 'The recorded check',
							errors: { 404: NOT_FOUND },
						}),
					},
				)
				.get(
					'/items/:id/condition-checks',
					async ({ params, query, erp }) =>
						okPaginated(
							await maintenance.listConditionChecks({
								itemId: id(params),
								organizationId: erp.organizationId,
								...listQuery.parse(query),
							}),
						),
					{
						erp: { permission: ['asset:read'] },
						detail: routeDoc({
							summary: 'List the condition checks of an asset',
							description: 'The condition check history of an asset, newest first. An unknown asset gives an empty page.',
							permission: ['asset:read'],
							params: idParamSchema,
							query: listQuery,
							response: itemConditionCheckSchema,
							paginated: true,
							errors: {},
						}),
					},
				)
				/* ---------------------------- maintenances --------------------------- */
				.post(
					'/items/:id/maintenances',
					async ({ params, body, erp, request, status }) =>
						status(
							201,
							created(
								await maintenance.logMaintenance(
									id(params),
									erp.organizationId,
									maintenanceCreateSchema.parse(body),
									auditActor(erp, request),
								),
							),
						),
					{
						erp: { permission: ['asset:maintain'] },
						detail: routeDoc({
							summary: 'Log a service record',
							description:
								'Logs a service record of an asset with a number from the maintenance numbering. In the same transaction the status of the asset is reconciled: a `scheduled` or `in_progress` record puts it in `maintenance`. Audited.',
							permission: ['asset:maintain'],
							params: idParamSchema,
							body: maintenanceCreateSchema,
							status: 201,
							response: itemMaintenanceSchema,
							successDescription: 'The service record',
							errors: { 404: NOT_FOUND },
						}),
					},
				)
				.get(
					'/items/:id/maintenances',
					async ({ params, query, erp }) =>
						okPaginated(
							await maintenance.listMaintenances({
								itemId: id(params),
								organizationId: erp.organizationId,
								...listQuery.parse(query),
							}),
						),
					{
						erp: { permission: ['asset:read'] },
						detail: routeDoc({
							summary: 'List the service records of an asset',
							description: 'The service history of an asset, newest first. An unknown asset gives an empty page.',
							permission: ['asset:read'],
							params: idParamSchema,
							query: listQuery,
							response: itemMaintenanceSchema,
							paginated: true,
							errors: {},
						}),
					},
				)
				/* ------------------------------ documents ---------------------------- */
				.post(
					'/items/:id/documents',
					async ({ params, body, erp, request, status }) => {
						const parsed = body as { file?: unknown; documentType?: unknown };
						if (!(parsed.file instanceof File)) {
							throw new ItemRuleViolationError('document_file_required');
						}
						const { documentType } = itemDocumentUploadSchema.parse({
							documentType: parsed.documentType,
						});
						return status(
							201,
							created(
								await documents.upload(
									id(params),
									erp.organizationId,
									parsed.file,
									documentType,
									auditActor(erp, request),
								),
							),
						);
					},
					{
						erp: { permission: ['asset:update'] },
						detail: routeDoc({
							summary: 'Upload an asset document',
							description:
								'Stores a file (photo, manual, datasheet, certificate, invoice or contract) against an asset, at most 25 MB. The answer carries a short-lived download link; the storage key never leaves the server. Audited.',
							permission: ['asset:update'],
							params: idParamSchema,
							upload: { field: 'file', description: 'The file, at most 25 MB', fields: itemDocumentUploadSchema },
							status: 201,
							response: itemDocumentSchema,
							successDescription: 'The stored document',
							errors: {
								404: NOT_FOUND,
								422: 'The `file` field is missing (`assets.ruleViolation`, rule `document_file_required`), empty (`document_empty`) or larger than 25 MB (`document_too_large`)',
							},
						}),
					},
				)
				.get(
					'/items/:id/documents',
					async ({ params, erp }) => ok(await documents.list(id(params), erp.organizationId)),
					{
						erp: { permission: ['asset:read'] },
						detail: routeDoc({
							summary: 'List the documents of an asset',
							description: 'The documents of an asset, newest first, each with a short-lived (5 minutes) download link. An unknown asset gives an empty list.',
							permission: ['asset:read'],
							params: idParamSchema,
							response: z.array(itemDocumentSchema),
							errors: {},
						}),
					},
				)
				/* ------------------------------ disposals ---------------------------- */
				.post(
					'/items/:id/disposals',
					async ({ params, body, erp, request, status }) =>
						status(
							201,
							created(
								await disposals.requestDisposal(
									id(params),
									erp.organizationId,
									disposalCreateSchema.parse(body),
									auditActor(erp, request),
								),
							),
						),
					{
						erp: { permission: ['asset:dispose'] },
						detail: routeDoc({
							summary: 'Request the disposal of an asset',
							description:
								'Raises a disposal of the asset in status `draft` with a number from the disposal numbering. Nothing happens to the asset until the disposal is approved and executed. Audited.',
							permission: ['asset:dispose'],
							params: idParamSchema,
							body: disposalCreateSchema,
							status: 201,
							response: itemDisposalSchema,
							successDescription: 'The draft disposal',
							errors: {
								404: NOT_FOUND,
								422: 'The asset is out on a borrowing (`assets.assetBorrowed`) or is already disposed (`assets.illegalTransition`)',
							},
						}),
					},
				)
				.get(
					'/items/:id/history',
					async ({ params, erp }) => {
						const itemId = id(params);
						const item = await items.findById(itemId);
						if (!item || item.organizationId !== erp.organizationId) return ok(null);
						const historyRequest = {
							itemId,
							organizationId: erp.organizationId,
							page: 1,
							limit: 20,
						};
						const [movements, checks, maintenances, docs] = await Promise.all([
							custody.listMovements(historyRequest),
							maintenance.listConditionChecks(historyRequest),
							maintenance.listMaintenances(historyRequest),
							documents.list(itemId, erp.organizationId),
						]);
						return ok({
							item: itemImages.withImageUrl(item),
							history: {
								movements: movements.data,
								conditionChecks: checks.data,
								maintenances: maintenances.data,
								documents: docs,
							},
						});
					},
					{
						erp: { permission: ['asset:read'] },
						detail: routeDoc({
							summary: 'Get an asset with its history',
							description:
								'The asset with the newest 20 movements, condition checks and service records and all its documents, in one call. When the asset does not exist or belongs to another organization the answer is 200 with `data: null`, not 404.',
							permission: ['asset:read'],
							params: idParamSchema,
							response: itemHistorySchema,
							errors: {},
						}),
					},
				)
				.get(
					'/disposals',
					async ({ query, erp }) =>
						okPaginated(
							await disposals.list({
								organizationId: erp.organizationId,
								...disposalListQuerySchema.parse(query),
							}),
						),
					{
						erp: { permission: ['asset:read'] },
						detail: routeDoc({
							summary: 'List disposals',
							description: 'One page of the disposal records of the active organization.',
							permission: ['asset:read'],
							query: disposalListQuerySchema,
							response: itemDisposalSchema,
							paginated: true,
						}),
					},
				)
				.get(
					'/disposals/:id',
					async ({ params, erp }) => ok(await disposals.getDisposal(id(params), erp.organizationId)),
					{
						erp: { permission: ['asset:read'] },
						detail: routeDoc({
							summary: 'Get a disposal',
							description: 'One disposal record with its status, proceeds and, once executed, the book value and gain or loss.',
							permission: ['asset:read'],
							params: idParamSchema,
							response: itemDisposalSchema,
							errors: { 404: DISPOSAL_NOT_FOUND },
						}),
					},
				)
				.post(
					'/disposals/:id/approve',
					async ({ params, erp, request }) =>
						ok(await disposals.approveDisposal(id(params), erp.organizationId, auditActor(erp, request))),
					{
						erp: { permission: ['asset:dispose'] },
						detail: routeDoc({
							summary: 'Approve a disposal',
							description:
								'Moves a `draft` or `submitted` disposal to `approved` and stamps the approver. When the asset was lent out after the disposal was raised, the disposal is cancelled instead and the call fails. Audited.',
							permission: ['asset:dispose'],
							params: idParamSchema,
							response: itemDisposalSchema,
							errors: {
								404: DISPOSAL_NOT_FOUND,
								422: 'The disposal is not `draft` or `submitted` (`assets.illegalTransition`); or the asset is out on a borrowing, so the disposal was cancelled automatically (`assets.disposalCancelledAssetBorrowed`)',
							},
						}),
					},
				)
				.post(
					'/disposals/:id/execute',
					async ({ params, erp, request }) =>
						ok(await disposals.executeDisposal(id(params), erp.organizationId, auditActor(erp, request))),
					{
						erp: { permission: ['asset:dispose'] },
						detail: routeDoc({
							summary: 'Execute a disposal',
							description:
								'Executes an `approved` disposal in one transaction: snapshots the book value and the gain or loss, posts the disposal journal for a capitalized asset, sets the asset to `disposed` with a zero book value and archives it. The disposal record stays as the financial proof. Of two concurrent executions exactly one wins. Audited.',
							permission: ['asset:dispose'],
							params: idParamSchema,
							response: itemDisposalSchema,
							errors: {
								404: `${DISPOSAL_NOT_FOUND}; or its asset no longer exists (\`assets.assetNotFound\`)`,
								422: 'The disposal is not `approved` (`assets.illegalTransition`); the asset is out on a borrowing, so the disposal was cancelled automatically (`assets.disposalCancelledAssetBorrowed`); or another call executed it first (`assets.ruleViolation`, rule `disposal_already_executed`)',
							},
						}),
					},
				)
				.post(
					'/disposals/:id/cancel',
					async ({ params, erp, request }) =>
						ok(await disposals.cancelDisposal(id(params), erp.organizationId, auditActor(erp, request))),
					{
						erp: { permission: ['asset:dispose'] },
						detail: routeDoc({
							summary: 'Cancel a disposal',
							description: 'Cancels a disposal that is not executed yet (`draft`, `submitted` or `approved`). The asset is untouched. Audited.',
							permission: ['asset:dispose'],
							params: idParamSchema,
							response: itemDisposalSchema,
							errors: { 404: DISPOSAL_NOT_FOUND, 422: 'The disposal was already executed (`assets.illegalTransition`)' },
						}),
					},
				)
				/* ------------------------------ tool sets ---------------------------- */
				.get(
					'/tool-sets',
					async ({ query, erp }) =>
						okPaginated(
							await toolSets.list({
								organizationId: erp.organizationId,
								...toolSetListQuerySchema.parse(query),
							}),
						),
					{
						erp: { permission: ['asset:read'] },
						detail: routeDoc({
							summary: 'List tool sets',
							description: 'One page of the tool sets of the active organization (without their items; read one set for those).',
							permission: ['asset:read'],
							query: toolSetListQuerySchema,
							response: itemToolSetSchema,
							paginated: true,
						}),
					},
				)
				.post(
					'/tool-sets',
					async ({ body, erp, request, status }) =>
						status(
							201,
							created(
								await toolSets.create(
									erp.organizationId,
									toolSetCreateSchema.parse(body),
									auditActor(erp, request),
								),
							),
						),
					{
						erp: { permission: ['asset:create'] },
						detail: routeDoc({
							summary: 'Create a tool set',
							description: 'Creates an empty tool set, `available`, with a code from the tool-set numbering (`TST-`). Add assets with `POST /inventory/tool-sets/{id}/items`. Audited.',
							permission: ['asset:create'],
							body: toolSetCreateSchema,
							status: 201,
							response: itemToolSetSchema,
							successDescription: 'The created tool set',
						}),
					},
				)
				.get(
					'/tool-sets/:id',
					async ({ params, erp }) => ok(await toolSets.get(id(params), erp.organizationId)),
					{
						erp: { permission: ['asset:read'] },
						detail: routeDoc({
							summary: 'Get a tool set',
							description: 'One tool set with its live items (the asset ids and quantities).',
							permission: ['asset:read'],
							params: idParamSchema,
							response: itemToolSetDetailSchema,
							errors: { 404: TOOL_SET_NOT_FOUND },
						}),
					},
				)
				.patch(
					'/tool-sets/:id',
					async ({ params, body, erp, request }) =>
						ok(
							await toolSets.update(
								id(params),
								erp.organizationId,
								toolSetUpdateSchema.parse(body),
								auditActor(erp, request),
							),
						),
					{
						erp: { permission: ['asset:update'] },
						detail: routeDoc({
							summary: 'Update a tool set',
							description: 'Changes the name, description, custodian or status of a tool set. At least one field is required. Audited with a before/after snapshot.',
							permission: ['asset:update'],
							params: idParamSchema,
							body: toolSetUpdateSchema,
							response: itemToolSetSchema,
							errors: { 404: TOOL_SET_NOT_FOUND },
						}),
					},
				)
				.delete(
					'/tool-sets/:id',
					async ({ params, erp, request }) => {
						await toolSets.archive(id(params), erp.organizationId, auditActor(erp, request));
						return noContent();
					},
					{
						erp: { permission: ['asset:update'] },
						detail: routeDoc({
							summary: 'Archive a tool set',
							description: 'Soft-deletes a tool set; it must be empty (remove its items first). Audited.',
							permission: ['asset:update'],
							params: idParamSchema,
							response: noData,
							errors: { 404: TOOL_SET_NOT_FOUND, 422: 'The tool set still holds items (`assets.toolSetNotEmpty`)' },
						}),
					},
				)
				.post(
					'/tool-sets/:id/items',
					async ({ params, body, erp, request, status }) => {
						const setId = id(params);
						const row = await toolSets.addItem(
							setId,
							erp.organizationId,
							toolSetItemAddSchema.parse(body),
							auditActor(erp, request),
						);
						return status(201, created({ ...row, toolSetId: setId }));
					},
					{
						erp: { permission: ['asset:update'] },
						detail: routeDoc({
							summary: 'Add an asset to a tool set',
							description: 'Adds an asset of the organization to the kit. Audited.',
							permission: ['asset:update'],
							params: idParamSchema,
							body: toolSetItemAddSchema,
							status: 201,
							response: itemToolSetLineSchema,
							successDescription: 'The added row',
							errors: { 404: `${TOOL_SET_NOT_FOUND}; or the asset does not exist or is in another organization (\`assets.assetNotFound\`)` },
						}),
					},
				)
				.delete(
					'/tool-sets/:id/items/:rowId',
					async ({ params, erp, request }) => {
						const { id: setId, rowId } = toolSetRowParamSchema.parse(params);
						await toolSets.removeItem(setId, rowId, erp.organizationId, auditActor(erp, request));
						return noContent();
					},
					{
						erp: { permission: ['asset:update'] },
						detail: routeDoc({
							summary: 'Remove an asset from a tool set',
							description: 'Removes one row from the kit (soft delete). `rowId` is the id of the tool set row, not of the asset. Audited.',
							permission: ['asset:update'],
							params: toolSetRowParamSchema,
							response: noData,
							errors: { 404: `${TOOL_SET_NOT_FOUND}; or the row is not in this set (answered with \`assets.assetNotFound\`)` },
						}),
					},
				)
		);
	}
}
