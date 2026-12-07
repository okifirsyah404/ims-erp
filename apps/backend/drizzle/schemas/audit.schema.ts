/**
 * Audit log schema (audit schema, ERP-owned).
 *
 * Append-only trail for security-relevant user-management events
 * (invitations, claims, role changes, member lifecycle). The actor is a
 * logical reference (`actor_user_id`) so a deleted user never erases the
 * trail. No soft delete, no updates — insert-only by contract.
 */
import { defineRelationsPart } from 'drizzle-orm';
import { bigint, index, jsonb, pgSchema, text } from 'drizzle-orm/pg-core';
import { unixTimestamp } from '@drizzle/datatypes/unix-timestamp';

export const auditSchema = pgSchema('audit');

/**
 * Audit event vocabulary.
 *
 * @remarks
 * A single append-only ledger serves every domain (user-management, inventory,
 * and later assets), so actions are namespaced `<domain>.<event>`. Kept as a
 * const tuple (not a DB enum) per the DBML project rule: status vocabularies
 * are text guarded by application code.
 *
 * Inventory actions (hardening plan Phase I-3 / D3) cover the
 * financial-control events (adjustment workflow, borrowing issue/return/loss,
 * stock posting/reversal — per *operation*, not per ledger row) and
 * master-data CRUD. Master-data entries carry before/after snapshots in
 * `meta`.
 */
export const AUDIT_ACTIONS = [
	'invitation.sent',
	'invitation.resent',
	'invitation.cancelled',
	'invitation.deleted',
	'invitation.claimed',
	'user.precreated',
	'user.deactivated',
	'user.restored',
	'user.deleted',
	'role.created',
	'role.updated',
	'role.deleted',
	'member.added',
	'member.removed',
	'member.roleChanged',
	'org.created',
	// --- inventory: financial-control events ---
	'stock_adjustment.created',
	'stock_adjustment.submitted',
	'stock_adjustment.approved',
	'stock_adjustment.rejected',
	'stock_adjustment.cancelled',
	'stock_adjustment.posted',
	'borrowing.created',
	'borrowing.approved',
	'borrowing.rejected',
	'borrowing.issued',
	'borrowing.returned',
	'borrowing.lost',
	'borrowing.cancelled',
	'borrowing.closed',
	'stock.posted',
	'stock.reversed',
	// --- inventory: master-data CRUD ---
	'item.created',
	'item.updated',
	'item.archived',
	// ERP-0317 (ADR-0036): a product or component unit added or edited.
	'item_unit.created',
	'item_unit.updated',
	'product.componentInstalled',
	'product.componentRemoved',
	'warehouse.created',
	'warehouse.updated',
	'warehouse.archived',
	// Historical only (BE-8-3 / DB-7-1 removed the organization links): no
	// longer written, kept so older audit rows stay filterable and labelled.
	'warehouse.linked',
	'warehouse.unlinked',
	// ADR-0017: person-in-charge grants, admin-only and audited.
	'warehouse.manager_assigned',
	'warehouse.manager_removed',
	'storage.created',
	'storage.updated',
	'storage.archived',
	// --- assets (M06, hardening plan Part II) ---
	'asset_category.created',
	'asset_category.updated',
	'asset_category.archived',
	'asset.created',
	'asset.updated',
	'asset.deactivated',
	'asset.reactivated',
	'asset.archived',
	'asset.borrowed',
	'asset.returned',
	'asset.lost',
	'asset.moved',
	'asset.placed',
	'asset.transferred',
	'asset.disposed',
	'asset.condition_recorded',
	'asset.serviced',
	'asset.depreciated',
	'asset.disposal_requested',
	'asset.disposal_approved',
	'asset.disposal_executed',
	'asset.disposal_cancelled',
	// M06-6 (OD6): approve/execute found the item borrowed and cancelled the disposal.
	'asset.disposal_auto_cancelled',
	'asset.tool_set_created',
	'asset.tool_set_updated',
	'asset.tool_set_archived',
	// --- finance GL foundation (ERP-0127..0130, ADR-0030) ---
	'journal.drafted',
	'journal.updated',
	'journal.submitted',
	'journal.approved',
	'journal.rejected',
	'journal.voided',
	'journal.reversed',
	'accounting_period.closed',
	'accounting_period.locked',
	'accounting_period.reopened',
	'chart_of_account.created',
	'chart_of_account.updated',
	'chart_of_account.archived',
	'posting_rule.created',
	'posting_rule.updated',
	'posting_rule.archived',
	'cost_center.created',
	'cost_center.updated',
	'cost_center.archived',
	// --- receivables (ERP-0135) ---
	'credit_memo.created',
	'credit_memo.applied',
	'credit_memo.voided',
	'receivable.write_off_requested',
	'receivable.write_off_cancelled',
	'receivable.write_off_approved',
	// --- P7-1 (OA6, OA7 a): approvals and exports. A self-approval is the
	// same `*.approved` action with `meta.self_approved = true`, never a
	// separate action. Writers for these modules are registered per module
	// (`*_AUDIT_WRITER_TOKEN`); the call sites land in P7-3 and M12-16. ---
	'quotation.approved',
	'sales_order.approved',
	'purchase_order.approved',
	'payment.approved',
	'expense_claim.approved',
	'cash_advance.approved',
	'payroll.approved',
	'export.performed',
	// --- P7-3 (K1): the other approval flows of the shared maker-checker
	// rule; written only for an owner self-approval (meta.self_approved). ---
	'purchase_request.approved',
	'purchase_return.approved',
	'sales_return.approved',
	'leave.approved',
	'overtime.approved',
	// --- U-16 (RU-10, ERP-0280): HR deleted the schedules of several employees
	// over a date range at once; meta carries from, to, employeeIds, removed. ---
	'schedule.bulk_deleted',
	// --- M09-3 (OB7, ERP-0213): every payment transition is audited; the
	// approval keeps the P7-1 `payment.approved` above. ---
	'payment.created',
	'payment.submitted',
	'payment.executed',
	'payment.voided',
	// --- M09-7 (OB9, ERP-0218): an owner approving the settlement of an
	// advance they submitted (K1, meta.self_approved); the advance itself
	// keeps the P7-1 `cash_advance.approved` above. ---
	'expense_settlement.approved',
	// --- M09-16 (KF-K2, ERP-0230): a wrong manual cash/bank movement
	// cancelled with a reason (mirrored journal, balance restored). ---
	'cash_bank_transaction.reversed',
	// --- ERP-0254 (M11, ADR-0033): investors, agreements, money movements and
	// payouts. Owner decisions on portal requests carry meta.self_approved
	// when the owner decides a request they entered. ---
	'investor.created',
	'investor.updated',
	'investor.deactivated',
	'investor.activated',
	'investor.invited',
	'investor.invitation_cancelled',
	'investor_agreement.created',
	'investor_agreement.activated',
	'investor_agreement.cancelled',
	'investor_fund.created',
	'investor_fund.received',
	'investor_fund.approved',
	'investor_fund.rejected',
	'investor_fund.cancelled',
	'investor_fund.paid',
	'loan_installment.paid',
	'investor_export.performed',
	// --- ERP-0254 part B2: profit sharing, project-fund settlements and the
	// yearly investor reports (vocabulary only, no DDL: `action` is text). ---
	'profit_sharing_settings.updated',
	'profit_sharing_period.calculated',
	'profit_sharing_period.approved',
	'profit_sharing_period.published',
	'profit_sharing_period.cancelled',
	'profit_sharing_line.paid',
	'project_fund_settlement.created',
	'project_fund_settlement.approved',
	'project_fund_settlement.cancelled',
	'project_fund_settlement.paid',
	'investor_report.created',
	'investor_report.updated',
	'investor_report.published',
	'investor_report.withdrawn',
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const auditLogs = auditSchema.table(
	'audit_logs',
	{
		id: text('id').primaryKey(),
		/** Logical reference to auth.users.id — cross-module FK omitted by rule. */
		actorUserId: text('actor_user_id'),
		/** Denormalized actor display (email) for readability without joins. */
		actorEmail: text('actor_email'),
		action: text('action').notNull(),
		/** e.g. 'invitation' | 'user' | 'role' | 'member' | 'organization'. */
		targetType: text('target_type').notNull(),
		targetId: text('target_id').notNull(),
		/** Tenant scope; null for global (app-admin) actions. */
		organizationId: text('organization_id'),
		/** Action-specific payload (before/after, emails, role names). */
		meta: jsonb('meta').$type<Record<string, unknown>>(),
		ipAddress: text('ip_address'),
		userAgent: text('user_agent'),
		/**
		 * Logical reference to auth.apikeys.id: the personal API key that
		 * authenticated the request (ADR-0034, DB-5-3); null for a session.
		 */
		apiKeyId: text('api_key_id'),
		createdAt: unixTimestamp('created_at').notNull(),
	},
	(table) => [
		index('audit_logs_created_at_idx').on(table.createdAt),
		index('audit_logs_organization_id_idx').on(table.organizationId),
		index('audit_logs_actor_user_id_idx').on(table.actorUserId),
		index('audit_logs_action_idx').on(table.action),
		index('audit_logs_target_idx').on(table.targetType, table.targetId),
		index('audit_logs_api_key_id_idx').on(table.apiKeyId),
	],
);

export const auditLogRelations = defineRelationsPart({ auditLogs }, () => ({}));

export type TAuditLogSelect = typeof auditLogs.$inferSelect;
export type TAuditLogInsert = typeof auditLogs.$inferInsert;
