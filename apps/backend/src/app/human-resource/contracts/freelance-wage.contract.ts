import type {
	TFreelanceWageDayInsert,
	TFreelanceWageDaySelect,
	TFreelanceWageInsert,
	TFreelanceWageSelect,
} from '@drizzle/schemas/human-resource.schema';
import type { TTx } from '@drizzle/types';
import { z } from 'zod';

/**
 * M09-18 (KL-4): paying a freelance wage from the B-45 recap. Money is IDR
 * minor units, dates Jakarta `YYYY-MM-DD`.
 */

/** How finance pays the wage; the cash/bank account must be linked to the GL. */
const payment = {
	cashBankAccountId: z.uuid(),
	paymentDate: z.iso.date(),
	paymentMethod: z.enum(['bank_transfer', 'cash', 'e_wallet']).default('bank_transfer'),
	notes: z
		.string()
		.trim()
		.max(500)
		.nullish()
		.transform((value) => value || null),
};

/** A daily freelancer: every valid, unpaid day of the period at the daily rate. */
const dailyPaySchema = z
	.object({
		rateType: z.literal('daily'),
		employeeId: z.uuid(),
		from: z.iso.date(),
		to: z.iso.date(),
		...payment,
	})
	.refine((value) => value.from <= value.to, { message: 'from must not be after to', path: ['to'] })
	.refine((value) => (Date.parse(value.to) - Date.parse(value.from)) / 86_400_000 <= 62, {
		message: 'The period is at most 62 days',
		path: ['to'],
	});

/** A lump-sum freelancer: one job of one project. */
const lumpSumPaySchema = z.object({
	rateType: z.literal('lump_sum'),
	employeeId: z.uuid(),
	projectId: z.uuid(),
	amount: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
	description: z.string().trim().min(1).max(300),
	...payment,
});

export const freelanceWagePaySchema = z.discriminatedUnion('rateType', [dailyPaySchema, lumpSumPaySchema]);
export type TFreelanceWagePayBody = z.output<typeof freelanceWagePaySchema>;

export const freelanceWageVoidSchema = z.object({ reason: z.string().trim().min(1).max(500) });

/** The wages of a recap period (`GET /human-resources/freelance-pay/wages`). */
export const freelanceWageListQuerySchema = z
	.object({ from: z.iso.date(), to: z.iso.date(), employeeId: z.uuid().optional() })
	.refine((value) => value.from <= value.to, { message: 'from must not be after to', path: ['to'] });

/** The caller's own wages in the employee portal, newest first. */
export const myFreelanceWageQuerySchema = z.object({
	page: z.coerce.number().int().min(1).default(1),
	limit: z.coerce.number().int().min(1).max(100).default(20),
});

/** A wage as the screens show it: the row and its paid days. */
export type TFreelanceWageView = TFreelanceWageSelect & {
	days: Pick<TFreelanceWageDaySelect, 'workDate' | 'amount' | 'projectCodes'>[];
};

/** The days a live wage already paid, per employee (recap marking). */
export type TPaidDay = { employeeId: string; workDate: string; freelanceWageId: string };

/** Drizzle access to `human_resource.freelance_wages` and `freelance_wage_days`. */
export interface IFreelanceWageRepository {
	insert(row: Omit<TFreelanceWageInsert, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>, tx: TTx): Promise<TFreelanceWageSelect>;
	insertDays(rows: Omit<TFreelanceWageDayInsert, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>[], tx: TTx): Promise<void>;
	/** One live wage of the organization (any organization when `organizationId` is null). */
	findById(organizationId: string | null, id: string, tx?: TTx): Promise<TFreelanceWageSelect | null>;
	/** Locks one live wage (`FOR UPDATE`) inside the caller's transaction. */
	lockById(organizationId: string | null, id: string, tx: TTx): Promise<TFreelanceWageSelect | null>;
	update(id: string, patch: Partial<TFreelanceWageInsert>, tx: TTx): Promise<TFreelanceWageSelect | null>;
	/** Soft-deletes the days of a voided wage so they can be paid again. */
	releaseDays(freelanceWageId: string, tx: TTx): Promise<void>;
	/** Live paid days of the employees between two dates. */
	paidDays(employeeIds: string[], from: string, to: string, tx?: TTx): Promise<TPaidDay[]>;
	/** Days of the given wages. */
	daysOf(freelanceWageIds: string[]): Promise<TFreelanceWageDaySelect[]>;
	/**
	 * Wages of the employees touching a period: daily wages whose period
	 * overlaps it, lump sums created in it. Voided wages included.
	 */
	listForPeriod(employeeIds: string[], from: string, to: string): Promise<TFreelanceWageSelect[]>;
	/** One employee's wages, newest first. */
	pageForEmployee(employeeId: string, page: number, limit: number): Promise<{ rows: TFreelanceWageSelect[]; total: number }>;
}
