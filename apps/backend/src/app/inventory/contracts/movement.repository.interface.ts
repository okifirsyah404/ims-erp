import type { TPaginationResult } from '@ims-erp/common';
import type {
	MovementType,
	TMovementInsert,
	TMovementSelect,
} from '@drizzle/schemas/inventory.schema';
import type { TTx } from '@drizzle/types';

/**
 * A stock-ledger movement: the product and warehouse columns are set. Item (asset)
 * movements share inventory.movements (ADR-0024 Q24) but never reach the stock
 * ledger, so this repository reads only the product side.
 */
export type TProductMovementSelect = TMovementSelect & { productId: string; warehouseId: string };
/**
 * Pagination + filters for the movement ledger.
 *
 * @remarks
 * The ledger is append-only and never soft-deleted, so there is no
 * `includeArchived` here.
 *
 * `scopeOrganizationId` is the **balance scope**, not the caller's org: it is
 * `null` when the queried warehouse is global (shared stock) and the warehouse's
 * own organization otherwise. Callers that pass `undefined` mean "every scope"
 * and are only legitimate for an application admin — a tenant-scoped request
 * must always supply it.
 */
export type TMovementPaginationRequest = {
	page: number;
	limit: number;
	/** `undefined` = all scopes (admin only), `null` = shared/global rows. */
	scopeOrganizationId?: string | null;
	/** Exact warehouse filter. */
	warehouseId?: string;
	/** Exact item filter. */
	productId?: string;
	/** Exact movement-type filter. */
	movementType?: MovementType;
	/** Exact posting-state filter. */
	status?: 'draft' | 'posted' | 'reversed';
	/** Inclusive lower bound on `occurredAt`. */
	occurredFrom?: Date;
	/** Inclusive upper bound on `occurredAt`. */
	occurredTo?: Date;
	/** Exact `referenceType` filter, e.g. `borrowing`. */
	referenceType?: string;
	/** Whitelisted sort column; defaults to `createdAt`. */
	sort?: 'code' | 'movementType' | 'quantity' | 'unitCost' | 'status' | 'occurredAt' | 'createdAt';
	/** Sort direction; defaults to `desc`. */
	order?: 'asc' | 'desc';
};

/** Fields the service supplies when appending a movement. */
export type TMovementCreateData = Omit<
	TMovementInsert,
	'id' | 'createdAt' | 'status'
> & {
	createdAt?: Date;
	status?: 'draft' | 'posted' | 'reversed';
};

/**
 * Movement persistence contract.
 *
 * @remarks
 * Append-only: there is deliberately **no `update` and no `archive`**. A
 * correction is a new opposing row, never an edit. The only mutation is
 * `claimForReversal`, which flips a `posted` row to `reversed` exactly once so
 * a movement cannot be reversed twice (and, being a conditional `UPDATE`, it is
 * also the concurrency guard).
 */
export interface IMovementRepository {
	/**
	 * ERP-0295: records the units a movement moved (`inventory.movement_units`,
	 * one row per unit, exactly one unit id set).
	 */
	recordUnits(
		movementId: string,
		units: ReadonlyArray<{ productUnitId: string | null; componentUnitId: string | null }>,
		tx?: TTx,
	): Promise<void>;
	/** Fetches one filtered page of the ledger, newest first. */
	paginate(
		request: TMovementPaginationRequest,
	): Promise<TPaginationResult<TProductMovementSelect>>;

	/** Fetches one movement by id. */
	findById(id: string): Promise<TProductMovementSelect | null>;

	/**
	 * B-29: posted manual receipts and issues for one project
	 * (`reference_type = 'project'`), oldest first. Reversed rows are left out.
	 */
	listForProject(projectId: string): Promise<Pick<TProductMovementSelect, 'id' | 'code' | 'movementType' | 'quantity' | 'unitCost' | 'occurredAt'>[]>;

	/** Appends one movement row, optionally inside a caller's transaction. */
	create(
		data: TMovementCreateData,
		tx?: TTx,
	): Promise<TProductMovementSelect>;

	/**
	 * Finds the reversal row that already points at `movementId`, if any.
	 *
	 * @remarks
	 * Used to refuse a second reversal. Reversals point at their original via
	 * `referenceType = 'reversal'` and `referenceId = <original id>`.
	 */
	findReversalOf(movementId: string): Promise<TProductMovementSelect | null>;

	/**
	 * Atomically marks a `posted` movement as `reversed`.
	 *
	 * @returns The updated row, or `null` when it was not `posted` any more
	 * @remarks
	 * The `status = 'posted'` predicate lives in the `WHERE`, so two concurrent
	 * reversals cannot both succeed: the second matches zero rows.
	 */
	claimForReversal(
		id: string,
		tx?: TTx,
	): Promise<TProductMovementSelect | null>;

	/**
	 * Sums signed quantities per `(item, warehouse, bin)` scope.
	 *
	 * @remarks
	 * The ledger's own truth, used by `recomputeFromLedger`. Signed by
	 * direction: an increase is positive, a decrease negative, and a `reversed`
	 * movement is excluded because its reversal row already carries the
	 * opposite delta.
	 */
	/**
	 * Every non-draft movement of a scope, in posting order — the input of
	 * the moving-average replay in `recomputeFromLedger`.
	 */
	ledgerRows(
		warehouseIds: string[],
	): Promise<Pick<TProductMovementSelect, 'productId' | 'warehouseId' | 'binId' | 'movementType' | 'quantity' | 'unitCost'>[]>;

	ledgerTotals(
		warehouseIds: string[],
	): Promise<
		Array<{
			productId: string;
			warehouseId: string;
			binId: string | null;
			quantity: string;
			/** B-13: signed sum of `damaged_quantity`. */
			damaged?: string;
		}>
	>;
}
