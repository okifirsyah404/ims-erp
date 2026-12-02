import type {
	BorrowingRequestStatus,
	TBorrowingItemSelect,
	TBorrowingRequestInsert,
	TBorrowingRequestSelect,
	TItemSelect,
} from '@drizzle/schemas/inventory.schema';
import type { TPaginationResult } from '@ims-erp/common';
import { type ITransactionRunner, TRANSACTION_RUNNER_TOKEN } from '@providers/database/transaction-runner';
import { inject, injectable } from 'tsyringe';
import {
	BORROWING_EVENT_REPOSITORY_TOKEN,
	BORROWING_ITEM_REPOSITORY_TOKEN,
	BORROWING_REPOSITORY_TOKEN,
	BORROWING_REQUEST_EVENT_REPOSITORY_TOKEN,
	BORROWING_REQUEST_REPOSITORY_TOKEN,
	INVENTORY_NUMBERING_SERVICE_TOKEN,
	ITEM_REPOSITORY_TOKEN,
	TOOL_SET_ITEM_REPOSITORY_TOKEN,
} from '../constants/di';
import { EXPORTED_WAREHOUSE_SERVICE_TOKEN } from '@app/warehouse/constants/di';
import { EXPORTED_USER_SERVICE_TOKEN } from '@app/user/constants/di';
import type { ExportedUserService } from '@app/user/services/exported-user.service';
import { EXPORTED_CUSTOMER_SERVICE_TOKEN } from '@app/customer/constants/di';
import { EXPORTED_HUMAN_RESOURCE_SERVICE_TOKEN } from '@app/human-resource/constants/di';
import type { ExportedEmployeeService } from '@app/human-resource/services/exported-employee.service';
import type { ExportedCustomerService } from '@app/customer/services/exported-customer.service';
import type { ExportedWarehouseService } from '@app/warehouse/services/exported-warehouse.service';
import type {
	TBorrowableUnit,
	TBorrowerOption,
	TBorrowingActor,
	TBorrowingCreateInput,
	TBorrowingNames,
	TBorrowingRequestListItem,
	TBorrowingTimelineEvent,
	TBorrowingView,
} from '../contracts/borrowing-view.types';
import type {
	IBorrowingEventRepository,
	IBorrowingItemRepository,
	IBorrowingRepository,
	IBorrowingRequestEventRepository,
	IBorrowingRequestRepository,
	TBorrowableUnitPaginationRequest,
	TBorrowingItemInput,
	TBorrowingRequestPaginationRequest,
} from '../contracts/borrowing.repository.interface';
import type { IItemRepository } from '../contracts/item.repository.interface';
import type { IToolSetItemRepository } from '../contracts/item-operations.repository.interface';
import {
	BorrowerIdentityError,
	BorrowingCancelForbiddenError,
	BorrowingHasNoItemsError,
	BorrowingNotFoundError,
	BorrowingSelfApprovalForbiddenError,
	BorrowingTransitionError,
	GuestIdentityIncompleteError,
	UnitNotAvailableError,
	UnitNotOnBorrowingError,
} from '../errors/borrowing.errors';
import type { TTx } from '@drizzle/types';
import { decideMakerChecker, OWNER_ROLE, type TMakerCheckerVerdict } from '@shared/approval/maker-checker';
import { AuditWriter } from '@shared/audit';
import type { InventoryNumberingService } from './inventory-numbering.service';

/**
 * Meta of a `borrowing.approved` audit row (M06-2): the owner approving their
 * own request is marked `self_approved` (K1, OA7 form a). Shared with the
 * implicit approval at issue (`BorrowingService.issue`).
 */
export function approvalAuditMeta(
	verdict: Exclude<TMakerCheckerVerdict, 'refused'>,
	meta: Record<string, unknown>,
): Record<string, unknown> {
	return verdict === 'self' ? AuditWriter.selfApproved(meta) : meta;
}

/**
 * Legal status edges of a borrowing request (D19, ADR-0024 Q26).
 *
 * @remarks
 * Data, not an `if` chain, so an illegal edge cannot be forgotten. The request
 * ends at `approved`; custody starts with the borrowing (`BorrowingService`),
 * whose own edges are `issued -> partially_returned -> returned -> closed`.
 */
const REQUEST_TRANSITIONS: Record<BorrowingRequestStatus, readonly BorrowingRequestStatus[]> = {
	draft: ['requested', 'cancelled'],
	requested: ['approved', 'rejected', 'cancelled'],
	approved: ['cancelled'],
	rejected: [],
	cancelled: [],
};

/** Whether a request status edge is legal. Unknown statuses are never legal. */
export function isLegalRequestTransition(from: string, to: BorrowingRequestStatus): boolean {
	if (!(from in REQUEST_TRANSITIONS)) return false;
	return REQUEST_TRANSITIONS[from as BorrowingRequestStatus].includes(to);
}

/**
 * Borrowing request lifecycle: draft, submit, approve, reject, cancel, and the
 * assembled view of a request with its borrowing.
 *
 * @remarks
 * Nothing physical happens here: no movement, no custody change. Availability
 * is checked so the requester learns early that a unit is unavailable, and again
 * at issue under guard (`BorrowingService.issue`).
 *
 * **Guest PII never leaves this service unredacted** unless the caller holds
 * the tier (`canSeeGuestPii`).
 */
@injectable()
export class BorrowingRequestService {
	constructor(
		@inject(BORROWING_REQUEST_REPOSITORY_TOKEN)
		private readonly requests: IBorrowingRequestRepository,
		@inject(BORROWING_REPOSITORY_TOKEN)
		private readonly borrowings: Pick<IBorrowingRepository, 'findByRequestId'>,
		@inject(BORROWING_ITEM_REPOSITORY_TOKEN)
		private readonly borrowingItems: IBorrowingItemRepository,
		@inject(BORROWING_REQUEST_EVENT_REPOSITORY_TOKEN)
		private readonly requestEvents: IBorrowingRequestEventRepository,
		@inject(BORROWING_EVENT_REPOSITORY_TOKEN)
		private readonly borrowingEvents: Pick<IBorrowingEventRepository, 'listByBorrowing'>,
		@inject(ITEM_REPOSITORY_TOKEN)
		private readonly itemRepository: Pick<IItemRepository, 'findById'>,
		@inject(TOOL_SET_ITEM_REPOSITORY_TOKEN)
		private readonly toolSetItems: IToolSetItemRepository,
		@inject(INVENTORY_NUMBERING_SERVICE_TOKEN)
		private readonly numbering: Pick<InventoryNumberingService, 'next'>,
		private readonly audit: AuditWriter,
		@inject(TRANSACTION_RUNNER_TOKEN)
		private readonly transactions: ITransactionRunner,
		@inject(EXPORTED_WAREHOUSE_SERVICE_TOKEN)
		private readonly warehouses: Pick<ExportedWarehouseService, 'getNameMap' | 'getStorageNameMap'>,
		/** PH-PINJAM (OD4): people's names through the user module. */
		@inject(EXPORTED_USER_SERVICE_TOKEN)
		private readonly users?: Pick<ExportedUserService, 'summaries'>,
		/** PH-PINJAM (OD4): a customer borrower's name through the customer module. */
		@inject(EXPORTED_CUSTOMER_SERVICE_TOKEN)
		private readonly customers?: Pick<ExportedCustomerService, 'getActiveCustomer'> &
			Partial<Pick<ExportedCustomerService, 'activeCustomerOptions'>>,
		/** ERP-0250: registered-user borrowers are active employees with a login. */
		@inject(EXPORTED_HUMAN_RESOURCE_SERVICE_TOKEN)
		private readonly employees?: Pick<ExportedEmployeeService, 'activeWorkers'>,
	) {}

	/**
	 * Borrower picker (ERP-0250, OD4): names instead of raw ids. Users are the
	 * organization's active employees with a login; customers are active
	 * customers. At most 20, filtered by name (and customer code).
	 */
	async borrowerOptions(
		organizationId: string,
		type: 'user' | 'customer',
		search?: string,
	): Promise<TBorrowerOption[]> {
		if (type === 'customer') {
			const rows = (await this.customers?.activeCustomerOptions?.(search)) ?? [];
			return rows.slice(0, 20).map((row) => ({ id: row.id, name: row.name, detail: row.code }));
		}
		const needle = search?.toLocaleLowerCase('id-ID');
		const rows = (await this.employees?.activeWorkers(organizationId)) ?? [];
		return rows
			.filter((row) => !needle || row.name.toLocaleLowerCase('id-ID').includes(needle))
			.sort((a, b) => a.name.localeCompare(b.name, 'id-ID'))
			.slice(0, 20)
			.map((row) => ({ id: row.userId, name: row.name, detail: row.placement }));
	}

	/** User id → name for the given ids (unknown ids are left out). */
	private async peopleNames(ids: Array<string | null | undefined>): Promise<Record<string, string>> {
		const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))];
		if (unique.length === 0 || !this.users) return {};
		const summaries = await this.users.summaries(unique);
		return Object.fromEntries([...summaries.values()].map((user) => [user.id, user.name || user.email]));
	}

	/** Customer id → name for the given ids. */
	private async customerNames(ids: Array<string | null | undefined>): Promise<Record<string, string>> {
		const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))];
		if (unique.length === 0 || !this.customers) return {};
		const rows = await Promise.all(unique.map((id) => this.customers!.getActiveCustomer(id)));
		return Object.fromEntries(rows.flatMap((row) => (row ? [[row.id, row.name]] : [])));
	}

	/**
	 * One page of units the caller may request (M06-1, OD1/X7).
	 *
	 * @remarks
	 * Guarded by `asset_borrowing:create`, not `asset:read`: a technician sees
	 * what can be borrowed and where it is, never what it is worth. Warehouse and
	 * storage names come from the warehouse module's exported service.
	 */
	async listAvailableUnits(
		request: TBorrowableUnitPaginationRequest,
	): Promise<TPaginationResult<TBorrowableUnit>> {
		const result = await this.borrowingItems.paginateBorrowableUnits(request);
		const warehouseIds = [
			...new Set(result.data.flatMap((row) => (row.warehouseId ? [row.warehouseId] : []))),
		];
		const storageIds = [
			...new Set(result.data.flatMap((row) => (row.storageId ? [row.storageId] : []))),
		];
		const [warehouseNames, storageNames] = await Promise.all([
			this.warehouses.getNameMap(warehouseIds),
			this.warehouses.getStorageNameMap(storageIds),
		]);
		return {
			...result,
			data: result.data.map((row) => ({
				id: row.id,
				code: row.code,
				name: row.name,
				serialNumber: row.serialNumber,
				warehouseId: row.warehouseId,
				storageId: row.storageId,
				locationDescription: row.locationDescription,
				warehouseName: row.warehouseId ? (warehouseNames.get(row.warehouseId) ?? null) : null,
				storageName: row.storageId ? (storageNames.get(row.storageId) ?? null) : null,
			})),
		};
	}

	/** One page of requests for a tenant, each with a display photo. */
	async paginate(
		request: TBorrowingRequestPaginationRequest,
	): Promise<TPaginationResult<TBorrowingRequestListItem>> {
		const result = await this.requests.paginate(request);
		const images = await this.requests.listFirstItemImages(result.data.map((row) => row.id));
		const byRequest = new Map(images.map((row) => [row.requestId, row.imageObjectKey]));
		// PH-PINJAM (OD4): the borrower by name, not by id.
		const [people, customers] = await Promise.all([
			this.peopleNames(result.data.map((row) => row.borrowerUserId)),
			this.customerNames(result.data.map((row) => row.borrowerCustomerId)),
		]);
		return {
			...result,
			data: result.data.map((row) => ({
				...row,
				imageObjectKey: byRequest.get(row.id) ?? null,
				borrowerName:
					(row.borrowerUserId ? people[row.borrowerUserId] : undefined) ??
					(row.borrowerCustomerId ? customers[row.borrowerCustomerId] : undefined) ??
					null,
			})),
		};
	}

	/**
	 * Reads one request with its items, borrowing and timeline.
	 *
	 * @throws {BorrowingNotFoundError} When absent or in another tenant
	 */
	async getById(
		id: string,
		organizationId: string,
		actor: TBorrowingActor,
	): Promise<TBorrowingView> {
		const request = await this.requireRequest(id, organizationId);
		const borrowing = await this.borrowings.findByRequestId(id);
		const [items, requestEvents, borrowingEvents] = await Promise.all([
			this.borrowingItems.listByRequest(id),
			this.requestEvents.listByRequest(id),
			borrowing ? this.borrowingEvents.listByBorrowing(borrowing.id) : Promise.resolve([]),
		]);
		const events: TBorrowingTimelineEvent[] = [
			...requestEvents.map((event) => ({
				id: event.id,
				scope: 'request' as const,
				borrowingItemId: null,
				eventType: event.eventType,
				movementId: null,
				actorUserId: event.actorUserId,
				occurredAt: event.occurredAt,
				note: event.note,
			})),
			...borrowingEvents.map((event) => ({
				id: event.id,
				scope: 'borrowing' as const,
				borrowingItemId: event.borrowingItemId,
				eventType: event.eventType,
				movementId: event.movementId,
				actorUserId: event.actorUserId,
				occurredAt: event.occurredAt,
				note: event.note,
			})),
		].sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime());
		const view = await this.project(request, borrowing, items, events, actor);
		return { ...view, names: await this.namesFor(request, items, events) };
	}

	/** PH-PINJAM (OD4): every name the request screen shows instead of an id. */
	private async namesFor(
		request: TBorrowingRequestSelect,
		items: TBorrowingItemSelect[],
		events: TBorrowingTimelineEvent[],
	): Promise<TBorrowingNames> {
		const [people, customers, units, warehouses] = await Promise.all([
			this.peopleNames([
				request.borrowerUserId,
				request.requestedBy,
				request.approvedBy,
				...events.map((event) => event.actorUserId),
			]),
			this.customerNames([request.borrowerCustomerId]),
			Promise.all([...new Set(items.map((item) => item.itemId))].map((itemId) => this.itemRepository.findById(itemId))),
			this.warehouses?.getNameMap
				? this.warehouses.getNameMap([...new Set(items.flatMap((item) => (item.originWarehouseId ? [item.originWarehouseId] : [])))])
				: Promise.resolve(new Map<string, string>()),
		]);
		return {
			people,
			customer: request.borrowerCustomerId ? (customers[request.borrowerCustomerId] ?? null) : null,
			units: Object.fromEntries(
				units.flatMap((unit) => (unit ? [[unit.id, { code: unit.code, name: unit.name, serialNumber: unit.serialNumber }]] : [])),
			),
			warehouses: Object.fromEntries(warehouses),
		};
	}

	/**
	 * Raises a request (`draft` or `requested`).
	 *
	 * @throws {BorrowingHasNoItemsError} When there is nothing to borrow
	 * @throws {UnitNotAvailableError} When a unit is not `ready` or has no warehouse
	 */
	async create(
		input: TBorrowingCreateInput,
		organizationId: string,
		actor: TBorrowingActor,
		status: 'draft' | 'requested' = 'requested',
	): Promise<TBorrowingView> {
		if (input.items.length === 0 && !input.toolSetId) throw new BorrowingHasNoItemsError();
		const identity = this.resolveIdentity(input);
		// Q37: a tool set lends as one kit, expanded into one item per member.
		const requested = input.toolSetId
			? [...input.items, ...(await this.toolSetItemInputs(input.toolSetId))]
			: input.items;
		if (requested.length === 0) throw new BorrowingHasNoItemsError();
		// Resolved once: confirms availability AND captures the origin
		// warehouse/storage, which the return and loss flows restore.
		const resolved = await this.resolveItems(requested, organizationId);
		const now = new Date();

		const request = await this.transactions.run(async (tx) => {
			const code = await this.numbering.next('borrowing', tx);
			const header = await this.requests.create(
				{
					organizationId,
					code,
					status,
					purpose: input.purpose,
					borrowerType: input.branch,
					...identity,
					requestedBy: actor.actorUserId,
					requestedAt: status === 'requested' ? now : null,
					dueAt: input.dueAt,
					notes: input.notes ?? null,
					toolSetId: input.toolSetId ?? null,
					createdAt: now,
				},
				tx,
			);
			await this.borrowingItems.createMany(
				resolved.map(({ input: item, unit }) => ({
					organizationId,
					borrowingRequestId: header.id,
					borrowingId: null,
					itemId: item.itemId,
					originWarehouseId: unit.warehouseId,
					originStorageId: unit.storageId,
					dueAt: item.dueAt ?? input.dueAt,
					siteAddressText: item.siteAddressText ?? null,
					projectId: item.projectId ?? null,
					notes: item.notes ?? null,
					createdAt: now,
				})),
				tx,
			);
			if (status === 'requested') {
				await this.requestEvents.append(
					{
						borrowingRequestId: header.id,
						eventType: 'requested',
						actorUserId: actor.actorUserId,
						occurredAt: now,
						note: null,
					},
					tx,
				);
			}
			return header;
		});

		return this.getById(request.id, organizationId, actor);
	}

	/** `draft -> requested`. */
	async submit(id: string, organizationId: string, actor: TBorrowingActor): Promise<TBorrowingView> {
		await this.transition(id, organizationId, 'requested', {
			requestedBy: actor.actorUserId,
			requestedAt: new Date(),
		}, actor.actorUserId);
		return this.getById(id, organizationId, actor);
	}

	/**
	 * `requested -> approved`.
	 *
	 * @remarks
	 * M06-2 (K1, ADR-0006 item 6): the requester approves their own request
	 * only when they are the owner. Every approval writes `borrowing.approved`
	 * on the approval's transaction; the owner's self-approval carries
	 * `meta.self_approved = true`.
	 *
	 * @throws {BorrowingSelfApprovalForbiddenError} When the requester approves their own request and is not the owner
	 */
	async approve(id: string, organizationId: string, actor: TBorrowingActor): Promise<TBorrowingView> {
		const request = await this.requireRequest(id, organizationId);
		// Checked before the edge so the refusal is a specific 403, not a
		// generic transition error - mirrors the adjustment workflow.
		const verdict = decideMakerChecker({
			makerUserId: request.requestedBy,
			approver: { userId: actor.actorUserId, roles: actor.roles },
		});
		if (verdict === 'refused') throw new BorrowingSelfApprovalForbiddenError();
		const auditMeta = approvalAuditMeta(verdict, { code: request.code, from: request.status, to: 'approved' });
		await this.transition(
			id,
			organizationId,
			'approved',
			{ approvedBy: actor.actorUserId, approvedAt: new Date() },
			actor.actorUserId,
			(tx) =>
				this.audit.recordInTx(
					{
						actor: { userId: actor.actorUserId },
						action: 'borrowing.approved',
						targetType: 'borrowing',
						targetId: id,
						organizationId,
						meta: auditMeta,
					},
					tx,
				),
		);
		return this.getById(id, organizationId, actor);
	}

	/** `requested -> rejected`. */
	async reject(id: string, organizationId: string, actor: TBorrowingActor): Promise<TBorrowingView> {
		await this.transition(id, organizationId, 'rejected', {}, actor.actorUserId);
		return this.getById(id, organizationId, actor);
	}

	/**
	 * Cancels a request that has not been issued. The requester or the owner
	 * may cancel (M06-2); a request with a borrowing is never cancelled (return
	 * the items instead).
	 *
	 * @throws {BorrowingCancelForbiddenError} When someone else raised it and the caller is not the owner
	 */
	async cancel(id: string, organizationId: string, actor: TBorrowingActor): Promise<TBorrowingView> {
		const request = await this.requireRequest(id, organizationId);
		const ownRequest = request.requestedBy === null || request.requestedBy === actor.actorUserId;
		if (!ownRequest && !actor.roles.includes(OWNER_ROLE)) {
			throw new BorrowingCancelForbiddenError();
		}
		if (await this.borrowings.findByRequestId(id)) {
			throw new BorrowingTransitionError(request.status, 'cancelled');
		}
		await this.transition(id, organizationId, 'cancelled', {}, actor.actorUserId);
		await this.audit.record({
			actor: { userId: actor.actorUserId },
			action: 'borrowing.cancelled',
			targetType: 'borrowing',
			targetId: id,
			organizationId,
			// Marks the owner cancelling a request someone else raised.
			meta: ownRequest ? { code: request.code } : { code: request.code, cancelled_by_owner: true },
		});
		return this.getById(id, organizationId, actor);
	}

	/**
	 * Moves the due date of a request that is not issued yet (no status change),
	 * and of its lines, which copied the old date at create (PH-PINJAM-F1).
	 */
	async extend(
		id: string,
		organizationId: string,
		actor: TBorrowingActor,
		dueAt: Date,
	): Promise<TBorrowingView> {
		const request = await this.requireRequest(id, organizationId);
		if (request.status !== 'requested' && request.status !== 'approved') {
			throw new BorrowingTransitionError(request.status, 'due_date_extended');
		}
		await this.transactions.run(async (tx) => {
			const updated = await this.requests.update(
				id,
				{ dueAt },
				request.status as BorrowingRequestStatus,
				tx,
			);
			if (!updated) throw new BorrowingTransitionError(request.status, 'due_date_extended');
			for (const item of await this.borrowingItems.listByRequest(id)) {
				await this.borrowingItems.update(item.id, { dueAt }, tx);
			}
			await this.requestEvents.append(
				{
					borrowingRequestId: id,
					eventType: 'due_date_extended',
					actorUserId: actor.actorUserId,
					occurredAt: new Date(),
					note: dueAt.toISOString(),
				},
				tx,
			);
		});
		return this.getById(id, organizationId, actor);
	}

	/** Loads a request or throws; shared with `BorrowingService`. */
	async requireRequest(id: string, organizationId: string): Promise<TBorrowingRequestSelect> {
		const request = await this.requests.findById(id, organizationId);
		if (!request) throw new BorrowingNotFoundError();
		return request;
	}

	/* ------------------------------------------------------------------ */

	/**
	 * Applies one status change with an optimistic guard and records its event.
	 * `inTx` runs last on the same transaction (the mandatory audit row).
	 */
	private async transition(
		id: string,
		organizationId: string,
		to: BorrowingRequestStatus,
		data: Partial<TBorrowingRequestInsert>,
		actorUserId: string,
		inTx?: (tx: TTx) => Promise<void>,
	): Promise<void> {
		const request = await this.requireRequest(id, organizationId);
		if (!isLegalRequestTransition(request.status, to)) {
			throw new BorrowingTransitionError(request.status, to);
		}
		await this.transactions.run(async (tx) => {
			const updated = await this.requests.update(
				id,
				{ ...data, status: to },
				request.status as BorrowingRequestStatus,
				tx,
			);
			if (!updated) throw new BorrowingTransitionError(request.status, to);
			await this.requestEvents.append(
				{
					borrowingRequestId: id,
					eventType: to,
					actorUserId,
					occurredAt: new Date(),
					note: null,
				},
				tx,
			);
			if (inTx) await inTx(tx);
		});
	}

	/**
	 * Resolves each requested item to its unit, refusing duplicates and units
	 * that cannot be issued. A global (organization-less) unit is lendable by any tenant.
	 */
	private async resolveItems(
		requested: readonly TBorrowingItemInput[],
		organizationId: string,
	): Promise<{ input: TBorrowingItemInput; unit: TItemSelect }[]> {
		const seen = new Set<string>();
		const resolved: { input: TBorrowingItemInput; unit: TItemSelect }[] = [];
		for (const input of requested) {
			if (seen.has(input.itemId)) throw new UnitNotOnBorrowingError();
			seen.add(input.itemId);
			const unit = await this.itemRepository.findById(input.itemId);
			if (!unit || (unit.organizationId !== null && unit.organizationId !== organizationId)) {
				throw new UnitNotOnBorrowingError();
			}
			const label = unit.serialNumber ?? unit.code;
			if (unit.status !== 'ready') throw new UnitNotAvailableError(label, unit.status);
			// Warehouse-less is not issuable: there would be no origin to restore on return.
			if (!unit.warehouseId) throw new UnitNotAvailableError(label, 'not in a warehouse');
			resolved.push({ input, unit });
		}
		return resolved;
	}

	private async toolSetItemInputs(toolSetId: string): Promise<TBorrowingItemInput[]> {
		return (await this.toolSetItems.listItemIds(toolSetId)).map((itemId) => ({ itemId }));
	}

	/** Validates and narrows the three borrower identity paths. */
	private resolveIdentity(input: TBorrowingCreateInput) {
		const empty = {
			borrowerUserId: null,
			borrowerCustomerId: null,
			guestName: null,
			guestPhone: null,
			guestIdType: null,
			guestIdNumber: null,
			guestAddressText: null,
			guestIdDocumentRef: null,
		};
		if (input.branch === 'user') {
			if (!input.borrowerUserId) throw new BorrowerIdentityError('borrower_user_id is required');
			return { ...empty, borrowerUserId: input.borrowerUserId };
		}
		if (input.branch === 'customer') {
			if (!input.borrowerCustomerId) {
				throw new BorrowerIdentityError('borrower_customer_id is required');
			}
			return { ...empty, borrowerCustomerId: input.borrowerCustomerId };
		}
		// Guest: identity is snapshotted; the schema CHECK needs name, phone and id number.
		if (!input.guestName) throw new GuestIdentityIncompleteError('guest_name');
		if (!input.guestPhone) throw new GuestIdentityIncompleteError('guest_phone');
		if (!input.guestIdNumber) throw new GuestIdentityIncompleteError('guest_id_number');
		return {
			...empty,
			guestName: input.guestName,
			guestPhone: input.guestPhone,
			guestIdType: input.guestIdType ?? null,
			guestIdNumber: input.guestIdNumber,
			guestAddressText: input.guestAddressText ?? null,
			guestIdDocumentRef: input.guestIdDocumentRef ?? null,
		};
	}

	/** Applies the guest-PII projection and assembles the view. */
	private project(
		request: TBorrowingRequestSelect,
		borrowing: TBorrowingView['borrowing'],
		items: TBorrowingItemSelect[],
		events: TBorrowingTimelineEvent[],
		actor: TBorrowingActor,
	): Omit<TBorrowingView, 'names'> {
		if (request.borrowerType === 'guest' && !actor.canSeeGuestPii) {
			return {
				...request,
				guestIdNumber: null,
				guestAddressText: null,
				guestIdDocumentRef: null,
				borrowing,
				items,
				events,
				guestIdentityRedacted: true,
			};
		}
		return { ...request, borrowing, items, events, guestIdentityRedacted: false };
	}
}
