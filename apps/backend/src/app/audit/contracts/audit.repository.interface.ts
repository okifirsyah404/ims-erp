import { AUDIT_ACTIONS, type TAuditLogSelect } from '@drizzle/schemas/audit.schema';
import type { TPaginationRequest, TPaginationResult } from '@ims-erp/common';
import type { TTx } from '@drizzle/types';

/**
 * Data-access contract over the append-only audit ledger
 * (`audit.audit_logs`).
 *
 * @remarks
 * The ledger is insert-only: there is no update and no delete method, by
 * design. Both the writer ({@link import('../services/audit.service').AuditService})
 * and the reader ({@link import('../services/audit-query.service').AuditQueryService})
 * go through this interface, so no service holds a Drizzle handle.
 */

/** A target an audit entry can point at. */
export type TAuditTargetType =
	| 'invitation'
	| 'user'
	| 'role'
	| 'member'
	| 'organization'
	| 'stock_adjustment'
	| 'borrowing'
	| 'stock_movement'
	| 'item'
	| 'item_unit'
	| 'warehouse'
	| 'warehouse_storage'
	| 'asset'
	| 'asset_category'
	| 'asset_assignment'
	| 'asset_movement'
	| 'asset_condition_check'
	| 'asset_maintenance'
	| 'asset_depreciation'
	| 'asset_disposal'
	| 'asset_document'
	| 'tool_set'
	| 'journal_entry'
	| 'accounting_period'
	| 'chart_of_account'
	| 'posting_rule'
	| 'cost_center'
	| 'credit_memo'
	| 'ar_open_item'
	// P7-1: approval and export targets (sale, procurement, payment,
	// human_resource; exports carry who/what/when, never the content).
	| 'quotation'
	| 'sales_order'
	| 'purchase_order'
	| 'payment'
	| 'expense_claim'
	| 'cash_advance'
	| 'payroll_run'
	| 'export'
	// P7-3 (K1): owner self-approvals of these documents.
	| 'purchase_request'
	| 'purchase_return'
	| 'sales_return'
	| 'leave_request'
	| 'overtime_request'
	// M09-7 (K1): owner self-approval of an advance settlement.
	| 'expense_settlement'
	// M09-16 (KF-K2): a cancelled manual cash/bank movement.
	| 'cash_bank_transaction'
	// ERP-0254 (M11): investor records.
	| 'investor'
	| 'investor_agreement'
	| 'investor_fund_transaction'
	| 'loan_installment'
	// ERP-0254 part B2: profit sharing, settlements and yearly reports.
	| 'profit_sharing_settings'
	| 'profit_sharing_period'
	| 'profit_sharing_line'
	| 'project_fund_settlement'
	| 'investor_report'
	// U-16: a bulk schedule delete (target id `from..to`).
	| 'schedule';

/** One audited action (mirrors the `audit.audit_logs.action` enum). */
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

/**
 * One entry to append to the audit ledger.
 *
 * @remarks
 * This is the repository's write DTO — the service fills it in, the
 * repository persists it.
 */
export type TAuditEntry = {
	actorUserId: string;
	actorEmail?: string | null;
	action: AuditAction;
	targetType: TAuditTargetType;
	targetId: string;
	organizationId?: string | null;
	meta?: Record<string, unknown>;
	/** Caller request context; extracted from the real request headers. */
	request?: { ip?: string | null; userAgent?: string | null };
	/**
	 * Personal API key of the request (ADR-0034). Filled by the audit service
	 * from the request context when the caller does not set it.
	 */
	apiKeyId?: string | null;
};

/**
 * Validated filters for a ledger read. All filters are optional and ANDed.
 *
 * @remarks
 * Page settings come from {@link TPaginationRequest}; the tenant filter is a
 * plain column match, not the tri-state balance scope, because the ledger's
 * `organization_id` is nullable (system rows have no tenant).
 */
export type TAuditPaginationRequest = TPaginationRequest & {
	action?: AuditAction;
	actorUserId?: string;
	targetType?: TAuditTargetType;
	organizationId?: string;
	/** Inclusive lower bound. */
	from?: Date;
	/** Exclusive upper bound. */
	to?: Date;
};

export interface IAuditRepository {
	/**
	 * Appends one immutable audit row.
	 *
	 * @param tx - Caller's transaction; when given, the row commits or rolls
	 * back with the business change (P7-1, OA5 b)
	 */
	insert(entry: TAuditEntry, tx?: TTx): Promise<void>;
	/** Fetches one filtered page of ledger rows, newest first. */
	paginate(
		request: TAuditPaginationRequest,
	): Promise<TPaginationResult<TAuditLogSelect>>;
}
