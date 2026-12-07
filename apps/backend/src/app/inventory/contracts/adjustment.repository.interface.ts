import type { TPaginationResult } from '@ims-erp/common';
import type {
	AdjustmentStatus,
	AdjustmentType,
	TStockAdjustmentInsert,
	TStockAdjustmentItemInsert,
	TStockAdjustmentItemSelect,
	TStockAdjustmentItemUnitSelect,
	TStockAdjustmentSelect,
	AdjustmentUnitOutcome,
} from '@drizzle/schemas/inventory.schema';
import type { TTx } from '@drizzle/types';

/**
 * Pagination + filters for the adjustment list.
 *
 * @remarks
 * `organizationId` here is a **plain tenant filter** (not the tri-state balance
 * scope): `stock_adjustments.organization_id` is NOT NULL, so there is no
 * global-adjustment case to express.
 */
export type TAdjustmentPaginationRequest = {
	page: number;
	limit: number;
	/** Exact tenant filter. Always supplied except for an application admin. */
	organizationId?: string;
	warehouseId?: string;
	status?: AdjustmentStatus;
	adjustmentType?: AdjustmentType;
	search?: string;
	/** Whitelisted sort column; defaults to `createdAt`. */
	sort?: 'code' | 'status' | 'adjustmentType' | 'requestedAt' | 'approvedAt' | 'postedAt' | 'createdAt';
	/** Sort direction; defaults to `desc`. */
	order?: 'asc' | 'desc';
};

/** Fields a client supplies when raising an adjustment. */
export type TAdjustmentCreateData = {
	organizationId: string;
	warehouseId: string;
	adjustmentType: AdjustmentType;
	reasonCode?: string | null;
	notes?: string | null;
	requestedBy: string | null;
};

/** One requested line, as submitted by the client. */
export type TAdjustmentLineInput = {
	/** ADR-0036 (ERP-0295): the catalog of `itemId`. */
	itemType: 'product' | 'component' | 'material';
	itemId: string;
	binId?: string | null;
	/**
	 * What the count says the quantity is.
	 *
	 * @remarks
	 * A **counted total**, not a delta. The service snapshots the current
	 * on-hand into `quantity_before` and derives the movement direction from
	 * `quantityAfter - quantityBefore`.
	 */
	quantityAfter?: string;
	/** Cost of an increase (opening stock); null = the moving average. */
	unitCost?: number | null;
	note?: string | null;
	/** ERP-0295, products and components: `in_stock` units of the warehouse the line removes, by serial. */
	removedUnits?: readonly { serialNumber: string; outcome: AdjustmentUnitOutcome }[];
	/** ERP-0295, products and components: new serials the line adds `in_stock` at `unitCost`. */
	addedSerialNumbers?: readonly string[];
};

/** A unit row of a line (ERP-0295), before insert. */
export type TAdjustmentLineUnitData = {
	productUnitId: string | null;
	componentUnitId: string | null;
	serialNumber: string;
	outcome: AdjustmentUnitOutcome | null;
};

/** A line to insert, with its snapshot already resolved by the service. */
export type TAdjustmentLineData = Omit<
	TStockAdjustmentItemInsert,
	'id' | 'createdAt' | 'updatedAt' | 'deletedAt'
> & { createdAt?: Date };

/**
 * Stock adjustment persistence contract.
 *
 * @remarks
 * Reads exclude soft-deleted documents. Status changes go through `update`,
 * which is always paired with an optimistic predicate in the service (the
 * service reads the document, checks the edge, then writes — inside a
 * transaction) so an illegal transition cannot be persisted.
 */
export interface IAdjustmentRepository {
	/** Fetches one filtered page of adjustment documents. */
	paginate(
		request: TAdjustmentPaginationRequest,
	): Promise<TPaginationResult<TStockAdjustmentSelect>>;

	/** Fetches one alive document by id. */
	findById(id: string): Promise<TStockAdjustmentSelect | null>;

	/** Fetches one alive document by tenant + code. */
	findByCode(
		organizationId: string,
		code: string,
	): Promise<TStockAdjustmentSelect | null>;

	/** Inserts a document header, optionally inside a caller's transaction. */
	create(
		data: TStockAdjustmentInsert,
		tx?: TTx,
	): Promise<TStockAdjustmentSelect>;

	/** Applies a partial status change to an alive document. */
	update(
		id: string,
		data: Partial<TStockAdjustmentInsert>,
		tx?: TTx,
	): Promise<TStockAdjustmentSelect | null>;

	/**
	 * Atomically claims a document for posting.
	 *
	 * @param id - The document id
	 * @param tx - The posting transaction; the claim commits with it
	 * @returns The claimed row, or `null` when the document is absent,
	 *   soft-deleted, not `approved`, or already claimed/posted
	 * @remarks
	 * A conditional `UPDATE … WHERE status = 'approved' AND posted_at IS NULL`
	 * (mirrors the movement repository's `claimForReversal`): of two concurrent
	 * posts exactly one wins and the other gets `null`, so a retried request
	 * can never double-post (hardening plan Phase I-4 / D5 territory). The
	 * claim lives INSIDE the posting transaction — a rollback of any
	 * subsequent movement returns the document to `approved` and re-postable.
	 */
	claimForPost(id: string, tx: TTx): Promise<TStockAdjustmentSelect | null>;

	/** Lists the alive lines of a document. */
	listLines(adjustmentId: string): Promise<TStockAdjustmentItemSelect[]>;

	/** PH-ADJ: stamps the unit cost (IDR minor units) of lines at approval. */
	setLineCosts(costs: readonly { lineId: string; unitCost: number }[], tx?: TTx): Promise<void>;

	/** Inserts many lines in one statement, optionally in a caller's transaction. */
	createLines(
		lines: readonly TAdjustmentLineData[],
		tx?: TTx,
	): Promise<TStockAdjustmentItemSelect[]>;

	/** ERP-0295: inserts the unit rows of lines, in the caller's transaction. */
	createLineUnits(rows: readonly (TAdjustmentLineUnitData & { stockAdjustmentItemId: string })[], tx?: TTx): Promise<void>;

	/** ERP-0295: the live unit rows of these lines. */
	listLineUnits(lineIds: readonly string[]): Promise<TStockAdjustmentItemUnitSelect[]>;

	/** ERP-0295: names the unit a posting created for an added serial. */
	setLineUnitIds(
		lineId: string,
		units: readonly { serialNumber: string; productUnitId: string | null; componentUnitId: string | null }[],
		tx: TTx,
	): Promise<void>;

	/** Replaces all lines of a document (only legal while `draft`). */
	replaceLines(
		adjustmentId: string,
		lines: readonly TAdjustmentLineData[],
		tx?: TTx,
	): Promise<TStockAdjustmentItemSelect[]>;
}
