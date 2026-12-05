import type {
	TEmployeeAdvanceSelect,
	TExpenseSettlementItemSelect,
	TExpenseSettlementSelect,
} from '@drizzle/schemas/finance.schema';
import type { TTx } from '@drizzle/types';
import type { TPaginationResult } from '@ims-erp/common';
import { z } from 'zod';

const money = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);

export const advanceCreateSchema = z.object({
	employeeId: z.uuid().describe('Employee the advance is for; must be active, with an open task in an active project (in `projectId` when given) and no other disbursed, unsettled advance'),
	projectId: z.uuid().nullish().describe('Project the advance is for; the employee needs an open task in it').transform((v) => v ?? null),
	amount: money.positive().describe('Advance amount in IDR minor units (rupiah x 100), above 0'),
	requestDate: z.iso.date().describe('Request date, `YYYY-MM-DD`'),
	purpose: z.string().trim().min(1).max(500).describe('What the advance is for'),
});

/**
 * An advance requested from the employee portal (PH-PORTAL, RO6): the
 * employee is the caller and the request date is today in Jakarta, both set
 * by the server.
 */
export const ownAdvanceRequestSchema = z.object({
	projectId: z.uuid().nullish().describe('Project the advance is for; the caller needs an open task in it').transform((v) => v ?? null),
	amount: money.positive().describe('Advance amount in IDR minor units (rupiah x 100), above 0'),
	purpose: z.string().trim().min(1).max(500).describe('What the advance is for'),
});

export const ownAdvanceListQuerySchema = z.object({
	page: z.coerce.number().int().min(1).default(1).describe('Page number, from 1'),
	limit: z.coerce.number().int().min(1).max(100).default(20).describe('Rows per page, 1 to 100'),
});

export const settlementItemSchema = z.object({
	expenseDate: z.iso.date().describe('Day the expense was incurred, `YYYY-MM-DD`'),
	/** Expense account code, as on expense claim items. */
	categoryCode: z.string().trim().min(1).max(32).describe('Code of an active, postable expense account of the chart of accounts'),
	description: z.string().trim().max(500).nullish().describe('What the expense was for').transform((v) => v ?? null),
	amount: money.describe('Amount before tax in IDR minor units'),
	taxAmount: money.default(0).describe('Input tax of the line in IDR minor units; defaults to 0'),
});

export const settlementCreateSchema = z.object({
	employeeAdvanceId: z.uuid().describe('The disbursed advance being settled; it must have no other draft or submitted settlement'),
	settlementDate: z.iso.date().describe('Settlement date, `YYYY-MM-DD`; also the date of the approval journal'),
	notes: z.string().trim().max(1000).nullish().describe('Free-text notes').transform((v) => v ?? null),
	items: z.array(settlementItemSchema).min(1).max(200).describe('Expense lines (1 to 200); `totalAmount` is derived from them'),
});

export const ADVANCE_SORT_FIELDS = ['code', 'status', 'createdAt'] as const;

export const advanceListQuerySchema = z.object({
	page: z.coerce.number().int().min(1).default(1).describe('Page number, from 1'),
	limit: z.coerce.number().int().min(1).max(100).default(20).describe('Rows per page, 1 to 100'),
	status: z.string().max(20).optional().describe('Only rows in this status'),
	employeeId: z.uuid().optional().describe('Only rows of this employee'),
	sort: z.enum(ADVANCE_SORT_FIELDS).default('createdAt').describe('Sort column; shared by advances and settlements'),
	order: z.enum(['asc', 'desc']).default('desc').describe('Sort direction'),
});
export type TAdvanceCreate = z.output<typeof advanceCreateSchema>;
export type TOwnAdvanceRequest = z.output<typeof ownAdvanceRequestSchema>;
export type TOwnAdvanceListQuery = z.output<typeof ownAdvanceListQuerySchema>;
export type TSettlementCreate = z.output<typeof settlementCreateSchema>;
export type TAdvanceListQuery = z.output<typeof advanceListQuerySchema>;

/** A settlement with its lines; `receiptUrl` is a short-lived link to the line's receipt (M09-19). */
export type TSettlementDetail = TExpenseSettlementSelect & { items: Array<TExpenseSettlementItemSelect & { receiptUrl: string | null }> };

/** Persistence port of employee advances and their settlements (ERP-0144). */
export interface IEmployeeAdvanceRepository {
	paginateAdvances(organizationId: string, query: TAdvanceListQuery): Promise<TPaginationResult<TEmployeeAdvanceSelect>>;
	findAdvance(organizationId: string, id: string, tx?: TTx): Promise<TEmployeeAdvanceSelect | null>;
	/**
	 * M09-7 (FU12): another live advance of the employee that was disbursed
	 * and is not settled yet, or `null`.
	 */
	findDisbursedAdvanceOfEmployee(organizationId: string, employeeId: string, exceptId?: string, tx?: TTx): Promise<TEmployeeAdvanceSelect | null>;
	insertAdvance(row: Omit<typeof import('@drizzle/schemas/finance.schema').employeeAdvances.$inferInsert, 'createdAt' | 'updatedAt'>, tx?: TTx): Promise<TEmployeeAdvanceSelect>;
	updateAdvance(organizationId: string, id: string, patch: Partial<TEmployeeAdvanceSelect>, tx?: TTx): Promise<TEmployeeAdvanceSelect | null>;
	paginateSettlements(organizationId: string, query: TAdvanceListQuery): Promise<TPaginationResult<TExpenseSettlementSelect>>;
	findSettlement(organizationId: string, id: string, tx?: TTx): Promise<TExpenseSettlementSelect | null>;
	listSettlementsForAdvance(organizationId: string, advanceId: string, tx?: TTx): Promise<TExpenseSettlementSelect[]>;
	insertSettlement(
		row: Omit<typeof import('@drizzle/schemas/finance.schema').expenseSettlements.$inferInsert, 'createdAt' | 'updatedAt'>,
		tx?: TTx,
	): Promise<TExpenseSettlementSelect>;
	updateSettlement(organizationId: string, id: string, patch: Partial<TExpenseSettlementSelect>, tx?: TTx): Promise<TExpenseSettlementSelect | null>;
	listSettlementItems(organizationId: string, settlementId: string, tx?: TTx): Promise<TExpenseSettlementItemSelect[]>;
	insertSettlementItems(
		rows: Array<Omit<typeof import('@drizzle/schemas/finance.schema').expenseSettlementItems.$inferInsert, 'createdAt' | 'updatedAt'>>,
		tx?: TTx,
	): Promise<TExpenseSettlementItemSelect[]>;
}
