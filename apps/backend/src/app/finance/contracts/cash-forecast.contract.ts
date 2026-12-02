import type { TCashForecastLineSelect, cashForecastLines } from '@drizzle/schemas/finance.schema';
import { z } from 'zod';

export const forecastLineSchema = z.object({
	expectedDate: z.iso.date().describe('Date the cash is expected, `YYYY-MM-DD`'),
	direction: z.enum(['in', 'out']).describe('`in` is an expected receipt, `out` an expected payment'),
	amount: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).describe('Amount in IDR minor units (rupiah x 100), always positive'),
	description: z.string().trim().min(1).max(300).describe('What the cash is for'),
});

/** Persistence port of the cash forecast (ERP-0149). */
export interface ICashForecastRepository {
	openReceivables(organizationId: string): Promise<Array<{ dueDate: string | null; outstanding: number }>>;
	openPayables(organizationId: string): Promise<Array<{ dueDate: string | null; outstanding: number }>>;
	listLines(organizationId: string, from: string, to: string): Promise<TCashForecastLineSelect[]>;
	insertLine(row: Omit<typeof cashForecastLines.$inferInsert, 'createdAt' | 'updatedAt'>): Promise<TCashForecastLineSelect>;
	removeLine(organizationId: string, id: string): Promise<boolean>;
}
