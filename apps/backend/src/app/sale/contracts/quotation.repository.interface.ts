import type { TTx } from '@drizzle/types';
import type {
	QuotationStatus,
	TQuotationInsert,
	TQuotationItemInsert,
	TQuotationItemSelect,
	TQuotationSectionSelect,
	TQuotationSelect,
	TQuotationStatusHistorySelect,
} from '@drizzle/schemas/sale.schema';
import type { TPaginationResult } from '@ims-erp/common';
import type { TQuotationListQuery } from './quotation.contract';

/** Header fields the service derives from a request (customer snapshot, totals). */
export type TQuotationHeaderData = Omit<
	TQuotationInsert,
	| 'id'
	| 'code'
	| 'baseCode'
	| 'revision'
	| 'previousRevisionId'
	| 'status'
	| 'createdBy'
	| 'createdAt'
	| 'updatedAt'
	| 'deletedAt'
	| 'submittedAt'
	| 'approvedBy'
	| 'approvedAt'
	| 'rejectedReason'
	| 'sentBy'
	| 'sentAt'
	| 'closedBy'
	| 'closedAt'
	| 'lostReason'
	| 'lostNote'
>;

/** A priced line, ready to store (`sortOrder` comes from its position, `sectionId` from its section). */
export type TQuotationItemData = Omit<
	TQuotationItemInsert,
	'id' | 'quotationId' | 'sectionId' | 'sortOrder' | 'createdAt' | 'updatedAt' | 'deletedAt'
>;

/**
 * DB-11-1: a section with its priced lines, in print order (`sortOrder` comes
 * from its position). `id` keeps an existing live section of the same
 * quotation on a draft update; anything else gets a new row.
 */
export type TQuotationSectionData = {
	id?: string | null;
	title: string;
	items: TQuotationItemData[];
};

/** Columns a transition may set besides the status. */
export type TQuotationTransitionPatch = Partial<
	Pick<
		TQuotationSelect,
		| 'submittedAt'
		| 'approvedBy'
		| 'approvedAt'
		| 'rejectedReason'
		| 'sentBy'
		| 'sentAt'
		| 'closedBy'
		| 'closedAt'
		| 'lostReason'
		| 'lostNote'
	>
>;

export type TQuotationPaginationRequest = TQuotationListQuery & {
	/** Only quotations created by this user (plus `won` ones when `includeWon`). */
	createdBy?: string;
	includeWon?: boolean;
	/** One row per SPH: superseded revisions stay inside the detail page. */
	excludeSuperseded?: boolean;
};

/**
 * Persistence port for `sales.quotations`, its items and status history
 * (live rows only). Every status change is a conditional update on the
 * expected status plus a history row, in one transaction.
 */
export interface IQuotationRepository {
	paginate(request: TQuotationPaginationRequest): Promise<TPaginationResult<TQuotationSelect>>;

	findById(id: string): Promise<TQuotationSelect | null>;
	/** B-31: the live (not rejected, superseded or lost) quotation billing a ticket, if any. */
	findLiveByTicket(ticketId: string): Promise<TQuotationSelect | null>;
	/** Live quotations in status `sent` (ERP-0066 follow-ups), oldest sent first. */
	listSentForFollowUp(): Promise<TQuotationSelect[]>;

	/** Live lines of every section, in print order (`sortOrder` runs over the whole quotation). */
	findItems(quotationId: string): Promise<TQuotationItemSelect[]>;

	/** DB-11-1: live sections, in print order. */
	findSections(quotationId: string): Promise<TQuotationSectionSelect[]>;

	/** Every revision sharing `baseCode`, oldest first. */
	findRevisions(baseCode: string): Promise<TQuotationSelect[]>;

	/** Oldest first. */
	findHistory(quotationId: string): Promise<TQuotationStatusHistorySelect[]>;

	/** Inserts a draft with its sections, items and the first history row. */
	create(
		header: TQuotationHeaderData & { code: string; createdBy: string },
		sections: TQuotationSectionData[],
		/** Joins the caller's transaction (number allocation, P7-5). */
		tx?: TTx,
	): Promise<TQuotationSelect>;

	/**
	 * Replaces header, sections and items while the quotation is a draft;
	 * `null` otherwise. Sections named by id are kept (title and order
	 * updated), the other live sections and every old line are soft-deleted.
	 */
	replaceDraft(id: string, header: TQuotationHeaderData, sections: TQuotationSectionData[]): Promise<TQuotationSelect | null>;

	/** `from` → `to` with a history row; `null` when the status was not in `from` (race). */
	transition(
		id: string,
		from: readonly QuotationStatus[],
		to: QuotationStatus,
		patch: TQuotationTransitionPatch,
		/** `inTx`: P7-3, runs inside the transition's transaction (the K1 self-approval audit). */
		actor: { userId: string; note?: string | null; inTx?: (tx: TTx, row: TQuotationSelect) => Promise<void> },
	): Promise<TQuotationSelect | null>;

	/**
	 * Supersedes the quotation (from one of `from`) and inserts the next draft
	 * revision `<base>-R<n>` as a copy of it (sections, lines and notes
	 * included); `null` on a race.
	 */
	createRevision(
		id: string,
		from: readonly QuotationStatus[],
		actorUserId: string,
	): Promise<TQuotationSelect | null>;
}
