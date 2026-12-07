import type { TTx } from '@drizzle/types';
import type { TPaginationResult } from '@ims-erp/common';
import type { CatalogItemType } from '@shared/catalog/catalog-item';
import type {
	LeadActivityType,
	LeadChannel,
	LeadSource,
	LeadStatus,
	TLeadActivitySelect,
	TLeadAttachmentSelect,
	TLeadItemSelect,
	TLeadSelect,
} from '@drizzle/schemas/project.schema';

export type TLeadPaginationRequest = {
	page: number;
	limit: number;
	search?: string;
	/** Customer ids resolved from a customer name/email search. */
	customerIds?: string[];
	status?: LeadStatus;
	source?: LeadSource;
	/** `null` = unassigned only; `undefined` = everyone. */
	ownerUserId?: string | null;
	/** Open leads whose next follow-up is at or before this instant. */
	followUpDueBefore?: Date;
	sort?: 'status' | 'source' | 'estimatedValue' | 'nextFollowUpAt' | 'createdAt';
	order?: 'asc' | 'desc';
};

export type TLeadCreateData = {
	customerId: string;
	source: LeadSource;
	needs: string | null;
	estimatedValue?: number | null;
	nextFollowUpAt?: Date | null;
	ownerUserId: string | null;
	createdBy: string;
};

export type TLeadItemCreateData = {
	/** ADR-0036 (ERP-0321): the catalog item of the line. */
	itemType: CatalogItemType;
	itemId: string;
	productKind: string;
	quantity: string;
	unitPrice?: number | null;
	note: string | null;
	sortOrder: number;
};

export type TLeadUpdateData = Partial<
	Omit<TLeadCreateData, 'ownerUserId' | 'createdBy'>
>;

/** A website submission (always unassigned, source `website`). */
export type TInquiryCreateData = {
	customerId: string;
	channel: LeadChannel;
	needs: string;
	submission: Record<string, unknown>;
	reference: string;
	idempotencyKey: string | null;
};

/** A lead attachment is a link to a document-registry row. */
export type TLeadAttachmentData = {
	documentId: string;
};

/** Persistence port for `project.leads` (live rows only). */
export interface ILeadRepository {
	paginate(request: TLeadPaginationRequest): Promise<TPaginationResult<TLeadSelect>>;

	findById(id: string): Promise<TLeadSelect | null>;
	/**
	 * Open leads (not won or lost) whose next follow-up is at or before
	 * `until` (ERP-0066), oldest first.
	 */
	listFollowUpsDue(until: Date): Promise<TLeadSelect[]>;

	findByIdempotencyKey(idempotencyKey: string): Promise<TLeadSelect | null>;

	create(data: TLeadCreateData, tx?: TTx): Promise<TLeadSelect>;

	/** A website submission as a lead; joins `tx` so its attachments commit with it. */
	createInquiry(data: TInquiryCreateData, tx?: TTx): Promise<TLeadSelect>;

	/** `null` when the lead is missing or already converted. */
	update(id: string, patch: TLeadUpdateData): Promise<TLeadSelect | null>;

	/** `null` when the lead is missing or already converted. */
	setStatus(id: string, status: LeadStatus, lostReason: string | null): Promise<TLeadSelect | null>;

	/** `new | contacted | survey` → `quotation`; `null` when the lead was elsewhere (no change). */
	markQuoted(id: string): Promise<TLeadSelect | null>;

	assign(id: string, ownerUserId: string | null): Promise<TLeadSelect | null>;

	/** Open → `won`; `null` when not open (race). */
	markConverted(id: string): Promise<TLeadSelect | null>;

	softDelete(id: string): Promise<boolean>;
}

/** Persistence port for `project.lead_items`. */
export interface ILeadItemRepository {
	/** Live lines of one lead, in display order. */
	listByLead(leadId: string): Promise<TLeadItemSelect[]>;

	/** Live lines of several leads in one query (list pages). */
	listByLeads(leadIds: string[]): Promise<TLeadItemSelect[]>;

	/** Replaces every live line of a lead with `items`. */
	replace(leadId: string, items: TLeadItemCreateData[], tx?: TTx): Promise<void>;
}

/** Persistence port for `project.lead_attachments`. */
export interface ILeadAttachmentRepository {
	listByLead(leadId: string): Promise<TLeadAttachmentSelect[]>;

	/** Stores document links for a lead. */
	createMany(leadId: string, files: TLeadAttachmentData[], tx?: TTx): Promise<void>;
}

/** Persistence port for `project.lead_activities`. */
export interface ILeadActivityRepository {
	/** Newest first. */
	listByLead(leadId: string): Promise<TLeadActivitySelect[]>;

	create(data: {
		leadId: string;
		activityType: LeadActivityType;
		notes: string;
		occurredAt: Date;
		createdBy: string;
	}): Promise<TLeadActivitySelect>;
}
