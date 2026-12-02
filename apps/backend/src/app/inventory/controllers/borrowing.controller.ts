import type { ErpContext } from '@authorization/elysia-auth';
import { PERMISSION_RESOLVER_TOKEN } from '@authorization/permission-resolver';
import type { IPermissionResolver } from '@authorization/permission-resolver';
import { domainPlugin } from '@http/plugin';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { created, ok, okPaginated } from '@http/response';
import { container } from 'tsyringe';
import { z } from 'zod';
import type { TBorrowingSelect } from '@drizzle/schemas/inventory.schema';
import { BORROWING_REQUEST_SERVICE_TOKEN, BORROWING_SERVICE_TOKEN, ITEM_IMAGE_SERVICE_TOKEN } from '../constants/di';
import type {
	TBorrowableUnit,
	TBorrowerOption,
	TBorrowingActor,
	TBorrowingRequestListItem,
	TBorrowingView,
} from '../contracts/borrowing-view.types';
import {
	borrowableUnitSchema,
	borrowerOptionSchema,
	borrowingRequestListRowSchema,
	borrowingSchema,
	borrowingViewSchema,
} from '../contracts/borrowing-response.contract';
import {
	borrowableUnitListQuerySchema,
	borrowerOptionsQuerySchema,
	borrowingListQuerySchema,
	borrowingRequestListQuerySchema,
	createBorrowingSchema,
	extendBorrowingSchema,
	markLostSchema,
	returnBorrowingSchema,
} from '../contracts/borrowing.contract';
import { idParamSchema } from '../contracts/pagination.contract';

/** `/docs` must match what the borrowing services return. */
export type TBorrowingDocs = [
	AssertDoc<DocFits<TBorrowingView, typeof borrowingViewSchema>>,
	AssertDoc<DocFits<Omit<TBorrowingRequestListItem, 'imageObjectKey'> & { imageUrl: string | null }, typeof borrowingRequestListRowSchema>>,
	AssertDoc<DocFits<TBorrowingSelect, typeof borrowingSchema>>,
	AssertDoc<DocFits<TBorrowableUnit, typeof borrowableUnitSchema>>,
	AssertDoc<DocFits<TBorrowerOption, typeof borrowerOptionSchema>>,
];

const REQUEST_NOT_FOUND = 'Request not found or in another organization (`assets.borrowingNotFound`)';
const BORROWING_NOT_FOUND = 'Borrowing not found or in another organization (`assets.borrowingNotFound`)';
/** The 422 of every request transition the status machine refuses. */
const request422 = (move: string) => `The request is not in a status that allows to ${move} (\`assets.borrowingTransition\`, \`from\` and \`to\` name the statuses)`;
const GUEST_PII =
	'For a guest borrower the identity number, address and document reference are returned as null (`guestIdentityRedacted: true`) unless the caller holds `asset_borrowing:mark_lost`.';

/**
 * Builds the actor context for one request.
 *
 * @remarks
 * The actor flags are computed here, never in the service, so the service takes
 * a plain {@link TBorrowingActor} and never reads a session. Uses the resolver
 * and the dynamic-then-static fallback of `erpGuard`, so a capability computed
 * here cannot disagree with the route's own permission check:
 * - `roles`: the membership roles; the service applies K1 (M06-2): only the
 *   owner approves, issues from `requested`, or cancels another person's request;
 * - `canIssue`: skipping approval is a privilege, not a default;
 * - `canSeeGuestPii`: keyed on `asset_borrowing:mark_lost`, deliberately not a new statement.
 */
function actorResolver(resolver: IPermissionResolver) {
	return async (erp: ErpContext): Promise<TBorrowingActor> => {
		const roles = erp.member.role.split(',').map((role) => role.trim());
		const has = (action: string) =>
			resolver.hasPermission(erp.organizationId, roles, { asset_borrowing: [action] } as never);
		return {
			actorUserId: erp.session.user.id,
			roles,
			canIssue: await has('issue'),
			canSeeGuestPii: await has('mark_lost'),
		};
	};
}

/**
 * REST controller for borrowing requests (`/inventory/borrowing-requests`):
 * raise, submit, approve, reject, cancel, extend and issue.
 *
 * @remarks
 * Permissions per route (`asset_borrowing:*`): `create` raises/submits/cancels,
 * `approve` approves/rejects, `issue` issues, `extend` moves the due date.
 * On top of the route permission, the requester approves (or issues from
 * `requested`) their own request only as the owner, audited (M06-2, K1).
 * Tenant scope is always `ctx.erp.organizationId`; a cross-tenant id is a 404.
 */
export class BorrowingRequestController {
	static plugin() {
		const requests = container.resolve(BORROWING_REQUEST_SERVICE_TOKEN);
		const itemImages = container.resolve(ITEM_IMAGE_SERVICE_TOKEN);
		const borrowings = container.resolve(BORROWING_SERVICE_TOKEN);
		const actorFor = actorResolver(container.resolve<IPermissionResolver>(PERMISSION_RESOLVER_TOKEN));
		const id = (params: unknown) => idParamSchema.parse(params).id;

		return domainPlugin({
			name: 'inventory-borrowing-requests',
			prefix: '/inventory/borrowing-requests',
			tags: ['Inventory'],
			guards: 'erp',
		})
			// ERP-0250 (OD4): pick the borrower by name, guarded like the unit picker.
			.get(
				'/borrower-options',
				async ({ query, erp }) => {
					const parsed = borrowerOptionsQuerySchema.parse(query);
					return ok(await requests.borrowerOptions(erp.organizationId, parsed.type, parsed.search));
				},
				{
					erp: { permission: ['asset_borrowing:create'] },
					detail: routeDoc({
						summary: 'List borrower choices',
						description:
							'The borrower picker: active employees with a login (`type=user`) or active customers (`type=customer`), filtered by name, sorted by name, at most 20. Guarded by `asset_borrowing:create`, so a requester needs no customer or member list permission.',
						permission: ['asset_borrowing:create'],
						query: borrowerOptionsQuerySchema,
						response: z.array(borrowerOptionSchema),
					}),
				},
			)
			.get(
				'',
				async ({ query, erp }) => {
					const page = await requests.paginate({
						...borrowingRequestListQuerySchema.parse(query),
						organizationId: erp.organizationId,
					});
					return okPaginated({
						...page,
						// The card photo: the first requested unit's signed photo URL.
						data: page.data.map(({ imageObjectKey, ...row }) => ({
							...row,
							imageUrl: itemImages.urlFor(imageObjectKey),
						})),
					});
				},
				{
					erp: { permission: ['asset_borrowing:read'] },
					detail: routeDoc({
						summary: 'List borrowing requests',
						description:
							'One page of the borrowing requests of the active organization, each with the borrower name and a card photo (the first requested asset). Guest identity details are not part of a list row.',
						permission: ['asset_borrowing:read'],
						query: borrowingRequestListQuerySchema,
						response: borrowingRequestListRowSchema,
						paginated: true,
					}),
				},
			)
			.get(
				'/:id',
				async ({ params, erp }) =>
					ok(await requests.getById(id(params), erp.organizationId, await actorFor(erp))),
				{
					erp: { permission: ['asset_borrowing:read'] },
					detail: routeDoc({
						summary: 'Get a borrowing request',
						description: `One request with its items, its borrowing document (once issued), the combined request and borrowing timeline and the names of every id on screen. ${GUEST_PII}`,
						permission: ['asset_borrowing:read'],
						params: idParamSchema,
						response: borrowingViewSchema,
						errors: { 404: REQUEST_NOT_FOUND },
					}),
				},
			)
			.post(
				'',
				async ({ body, erp }) => {
					const parsed = createBorrowingSchema.parse(body);
					const guest = parsed.borrowerType === 'guest' ? parsed : null;
					const view = await requests.create(
						{
							branch: parsed.borrowerType,
							purpose: parsed.purpose,
							dueAt: parsed.dueAt,
							borrowerUserId: parsed.borrowerType === 'user' ? parsed.borrowerUserId : null,
							borrowerCustomerId:
								parsed.borrowerType === 'customer' ? parsed.borrowerCustomerId : null,
							guestName: guest?.guestName ?? null,
							guestPhone: guest?.guestPhone ?? null,
							guestIdType: guest?.guestIdType ?? null,
							guestIdNumber: guest?.guestIdNumber ?? null,
							guestAddressText: guest?.guestAddressText ?? null,
							guestIdDocumentRef: guest?.guestIdDocumentRef ?? null,
							notes: parsed.notes ?? null,
							toolSetId: parsed.toolSetId ?? null,
							items: parsed.items,
						},
						erp.organizationId,
						await actorFor(erp),
						parsed.draft ? 'draft' : 'requested',
					);
					return created(view);
				},
				{
					erp: { permission: ['asset_borrowing:create'] },
					detail: routeDoc({
						summary: 'Raise a borrowing request',
						description:
							'Creates a borrowing request with a number from the borrowing numbering, as `requested` (or `draft` with `draft: true`). The borrower is a staff user, a customer or a guest (name, phone and ID number required) and the body must fit exactly one of them. Every item must be `ready` and placed in a warehouse, which is captured as the place the unit returns to; a tool set adds one line per member asset. Nothing leaves the warehouse until the request is approved and issued.',
						permission: ['asset_borrowing:create'],
						body: createBorrowingSchema,
						status: 201,
						response: borrowingViewSchema,
						successDescription: 'The created request',
						errors: {
							422: 'No item and no tool set (`assets.borrowingHasNoLines`); an item is listed twice or does not exist in the organization (`assets.unitNotOnBorrowing`); an item is not `ready` or has no warehouse (`assets.unitNotAvailable`); or the borrower identity is incomplete (`assets.borrowerIdentity`, `assets.guestIdentityIncomplete`)',
						},
					}),
				},
			)
			.post(
				'/:id/submit',
				async ({ params, erp }) =>
					ok(await requests.submit(id(params), erp.organizationId, await actorFor(erp))),
				{
					erp: { permission: ['asset_borrowing:create'] },
					detail: routeDoc({
						summary: 'Submit a draft request',
						description: 'Moves a `draft` request to `requested`, stamping the submitter and time, so it can be approved.',
						permission: ['asset_borrowing:create'],
						params: idParamSchema,
						response: borrowingViewSchema,
						errors: { 404: REQUEST_NOT_FOUND, 422: request422('submit it') },
					}),
				},
			)
			.post(
				'/:id/approve',
				async ({ params, erp }) =>
					ok(await requests.approve(id(params), erp.organizationId, await actorFor(erp))),
				{
					erp: { permission: ['asset_borrowing:approve'] },
					detail: routeDoc({
						summary: 'Approve a borrowing request',
						description:
							'Moves a `requested` request to `approved`. The person who raised the request may approve it only when they are the owner; the approval is always audited and an owner self-approval is marked as such. Approving does not move any unit: issue the request for that.',
						permission: ['asset_borrowing:approve'],
						params: idParamSchema,
						response: borrowingViewSchema,
						errors: {
							403: 'The caller raised this request and is not the owner (`assets.borrowingSelfApprovalForbidden`)',
							404: REQUEST_NOT_FOUND,
							422: request422('approve it'),
						},
					}),
				},
			)
			.post(
				'/:id/reject',
				async ({ params, erp }) =>
					ok(await requests.reject(id(params), erp.organizationId, await actorFor(erp))),
				{
					erp: { permission: ['asset_borrowing:approve'] },
					detail: routeDoc({
						summary: 'Reject a borrowing request',
						description: 'Moves a `requested` request to `rejected`. No unit was moved, so nothing needs to be restored.',
						permission: ['asset_borrowing:approve'],
						params: idParamSchema,
						response: borrowingViewSchema,
						errors: { 404: REQUEST_NOT_FOUND, 422: request422('reject it') },
					}),
				},
			)
			.post(
				'/:id/cancel',
				async ({ params, erp }) =>
					ok(await requests.cancel(id(params), erp.organizationId, await actorFor(erp))),
				{
					erp: { permission: ['asset_borrowing:create'] },
					detail: routeDoc({
						summary: 'Cancel a borrowing request',
						description:
							'Cancels a request that was not issued. Only the person who raised it, or the owner, may cancel it; a request that already has a borrowing is never cancelled (return the items instead). Audited.',
						permission: ['asset_borrowing:create'],
						params: idParamSchema,
						response: borrowingViewSchema,
						errors: {
							403: 'Someone else raised this request and the caller is not the owner (`assets.borrowingCancelForbidden`)',
							404: REQUEST_NOT_FOUND,
							422: 'The request is already issued or its status does not allow to cancel it (`assets.borrowingTransition`)',
						},
					}),
				},
			)
			.post(
				'/:id/extend',
				async ({ params, body, erp }) =>
					ok(
						await requests.extend(
							id(params),
							erp.organizationId,
							await actorFor(erp),
							extendBorrowingSchema.parse(body).dueAt,
						),
					),
				{
					erp: { permission: ['asset_borrowing:extend'] },
					detail: routeDoc({
						summary: 'Move the due date of a request',
						description:
							'Sets a new due date on a `requested` or `approved` request and on its lines (which copied the old date). The status does not change and the move is recorded on the request timeline.',
						permission: ['asset_borrowing:extend'],
						params: idParamSchema,
						body: extendBorrowingSchema,
						response: borrowingViewSchema,
						errors: { 404: REQUEST_NOT_FOUND, 422: 'The request is not `requested` or `approved` (`assets.borrowingTransition`)' },
					}),
				},
			)
			.post(
				'/:id/issue',
				async ({ params, erp }) =>
					ok(await borrowings.issue(id(params), erp.organizationId, await actorFor(erp))),
				{
					erp: { permission: ['asset_borrowing:issue'] },
					detail: routeDoc({
						summary: 'Issue a borrowing request',
						description:
							'Hands the units over: creates the borrowing document (number `BRW-`), and for every line writes a `borrow_out` movement, records the origin, takes the unit out of its warehouse (status `borrowed`) and writes an `issued` event, all in one transaction; a tool set becomes `lent`. Legal from `approved`. A `requested` request can be issued directly only by the owner, which approves it implicitly (audited). Every unit is checked again and the due date must still be in the future.',
						permission: ['asset_borrowing:issue'],
						params: idParamSchema,
						response: borrowingViewSchema,
						errors: {
							403: 'The caller raised this `requested` request and is not the owner (`assets.borrowingSelfIssueForbidden`)',
							404: REQUEST_NOT_FOUND,
							409: 'The request is still `requested` and the caller is not the owner (`assets.borrowingNotApproved`); or a due date has passed, extend it first (`assets.borrowingDuePassed`)',
							422: 'The request is not `requested` or `approved`, or it is already issued (`assets.borrowingTransition`); it has no lines (`assets.borrowingHasNoLines`); or a unit is no longer `ready` or has no warehouse (`assets.unitNotAvailable`)',
						},
					}),
				},
			);
	}
}

/**
 * REST controller for borrowings, the issue/return documents
 * (`/inventory/borrowings`): list, read, return, extend, report lost, close,
 * plus the borrowable unit picker (`/available-units`, `asset_borrowing:create`).
 */
export class BorrowingController {
	static plugin() {
		const borrowings = container.resolve(BORROWING_SERVICE_TOKEN);
		const requests = container.resolve(BORROWING_REQUEST_SERVICE_TOKEN);
		const actorFor = actorResolver(container.resolve<IPermissionResolver>(PERMISSION_RESOLVER_TOKEN));
		const id = (params: unknown) => idParamSchema.parse(params).id;

		return domainPlugin({
			name: 'inventory-borrowings',
			prefix: '/inventory/borrowings',
			tags: ['Inventory'],
			guards: 'erp',
		})
			// Registered before `/:id` so the static segment is never read as an id.
			.get(
				'/available-units',
				async ({ query, erp }) =>
					okPaginated(
						await requests.listAvailableUnits({
							...borrowableUnitListQuerySchema.parse(query),
							organizationId: erp.organizationId,
						}),
					),
				{
					erp: { permission: ['asset_borrowing:create'] },
					detail: routeDoc({
						summary: 'List units that may be borrowed',
						description:
							'One page of the units a requester may pick: `ready`, placed in a warehouse and not on an approved request. Only identity and location are returned, never the value of the asset, because the route is guarded by `asset_borrowing:create` and not by `asset:read`.',
						permission: ['asset_borrowing:create'],
						query: borrowableUnitListQuerySchema,
						response: borrowableUnitSchema,
						paginated: true,
					}),
				},
			)
			.get(
				'',
				async ({ query, erp }) =>
					okPaginated(
						await borrowings.paginate({
							...borrowingListQuerySchema.parse(query),
							organizationId: erp.organizationId,
						}),
					),
				{
					erp: { permission: ['asset_borrowing:read'] },
					detail: routeDoc({
						summary: 'List borrowings',
						description: 'One page of the borrowings (the issue and return documents) of the active organization. Read one for its request, items and timeline.',
						permission: ['asset_borrowing:read'],
						query: borrowingListQuerySchema,
						response: borrowingSchema,
						paginated: true,
					}),
				},
			)
			.get(
				'/:id',
				async ({ params, erp }) =>
					ok(await borrowings.getById(id(params), erp.organizationId, await actorFor(erp))),
				{
					erp: { permission: ['asset_borrowing:read'] },
					detail: routeDoc({
						summary: 'Get a borrowing',
						description: `One borrowing, answered as the view of its request: items, borrowing document, timeline and names. ${GUEST_PII}`,
						permission: ['asset_borrowing:read'],
						params: idParamSchema,
						response: borrowingViewSchema,
						errors: { 404: BORROWING_NOT_FOUND },
					}),
				},
			)
			.post(
				'/:id/return',
				async ({ params, body, erp }) => {
					const parsed = returnBorrowingSchema.parse(body);
					return ok(
						await borrowings.returnItems(id(params), erp.organizationId, await actorFor(erp), {
							borrowingItemId: parsed.borrowingItemId,
							condition: parsed.condition,
							note: parsed.note ?? null,
						}),
					);
				},
				{
					erp: { permission: ['asset_borrowing:return'] },
					detail: routeDoc({
						summary: 'Return borrowed units',
						description:
							'Returns one open line (`borrowingItemId`) or, without it, every open line to the warehouse and storage it left: writes a `borrow_return` movement and a `returned` event per unit and restores the unit location. The borrowing becomes `partially_returned` while units are still out and `returned` with the last one (a tool set is then `available` again). Close a returned borrowing with `POST /inventory/borrowings/{id}/close`.',
						permission: ['asset_borrowing:return'],
						params: idParamSchema,
						body: returnBorrowingSchema,
						response: borrowingViewSchema,
						errors: {
							404: `${BORROWING_NOT_FOUND}; or the line is not on this borrowing (\`assets.borrowingLineNotFound\`)`,
							422: 'The borrowing is not `issued` or `partially_returned` (`assets.borrowingTransition`); the line was already returned or reported lost (`assets.unitNotOnBorrowing`); or the unit is not in status `borrowed` (`assets.unitNotAvailable`)',
						},
					}),
				},
			)
			.post(
				'/:id/extend',
				async ({ params, body, erp }) =>
					ok(
						await borrowings.extend(
							id(params),
							erp.organizationId,
							await actorFor(erp),
							extendBorrowingSchema.parse(body).dueAt,
						),
					),
				{
					erp: { permission: ['asset_borrowing:extend'] },
					detail: routeDoc({
						summary: 'Extend the due date of a borrowing',
						description: 'Sets a new due date on an `issued` or `partially_returned` borrowing and on its units that are still out. No movement is written; the move is recorded on the timeline.',
						permission: ['asset_borrowing:extend'],
						params: idParamSchema,
						body: extendBorrowingSchema,
						response: borrowingViewSchema,
						errors: { 404: BORROWING_NOT_FOUND, 422: 'The borrowing is not `issued` or `partially_returned` (`assets.borrowingTransition`)' },
					}),
				},
			)
			.post(
				'/:id/mark-lost',
				async ({ params, body, erp }) => {
					const parsed = markLostSchema.parse(body);
					return ok(
						await borrowings.markLost(id(params), erp.organizationId, await actorFor(erp), {
							borrowingItemId: parsed.borrowingItemId,
							note: parsed.note ?? null,
						}),
					);
				},
				{
					erp: { permission: ['asset_borrowing:mark_lost'] },
					detail: routeDoc({
						summary: 'Report a borrowed unit lost',
						description:
							'Marks one open line lost: writes a `lost` movement and a `marked_lost` event and parks the unit in the terminal status `lost`; nothing is restored to the warehouse. When no unit is left out the borrowing ends: `closed` when every unit was lost, `returned` when some came back.',
						permission: ['asset_borrowing:mark_lost'],
						params: idParamSchema,
						body: markLostSchema,
						response: borrowingViewSchema,
						errors: {
							404: `${BORROWING_NOT_FOUND}; or the line is not on this borrowing (\`assets.borrowingLineNotFound\`)`,
							422: 'The borrowing is not `issued` or `partially_returned` (`assets.borrowingTransition`); or the line was already returned or reported lost (`assets.unitNotOnBorrowing`)',
						},
					}),
				},
			)
			.post(
				'/:id/close',
				async ({ params, erp }) =>
					ok(await borrowings.close(id(params), erp.organizationId, await actorFor(erp))),
				{
					erp: { permission: ['asset_borrowing:update'] },
					detail: routeDoc({
						summary: 'Close a returned borrowing',
						description: 'Closes a fully `returned` borrowing, recording who closed it and when. The closing time starts the retention clock after which a guest personal data is erased by the sweep.',
						permission: ['asset_borrowing:update'],
						params: idParamSchema,
						response: borrowingViewSchema,
						errors: { 404: BORROWING_NOT_FOUND, 422: 'The borrowing is not `returned` (`assets.borrowingTransition`)' },
					}),
				},
			);
	}
}
