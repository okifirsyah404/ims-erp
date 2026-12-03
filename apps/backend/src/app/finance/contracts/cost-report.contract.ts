import { z } from 'zod';

const isoDate = z.iso.date();
const fromDate = isoDate.describe('First day of the range, YYYY-MM-DD (inclusive)');
const toDate = isoDate.describe('Last day of the range, YYYY-MM-DD (inclusive); not before rom');

export const costReportQuerySchema = z
	.object({ from: fromDate, to: toDate })
	.refine((value) => value.from <= value.to, { message: 'from must not be after to' });

export const profitabilityQuerySchema = z
	.object({ from: fromDate, to: toDate, dimension: z.enum(['project', 'customer', 'product', 'business_line']).describe('What to group revenue and cost by; usiness_line is the product category') })
	.refine((value) => value.from <= value.to, { message: 'from must not be after to' });

/** One month of the management pack (ERP-0152). */
export const managementPackQuerySchema = z.object({
	year: z.coerce.number().int().min(2000).max(2100).describe('Year of the month, 2000 to 2100'),
	month: z.coerce.number().int().min(1).max(12).describe('Month, 1 to 12'),
});

/** Path parameter of GET /finance/reports/project-costing/:projectId. */
export const costReportProjectParamSchema = z.object({ projectId: z.uuid().describe('Project id') });

/** Path parameter of DELETE /finance/reports/cash-forecast/lines/:id. */
export const forecastLineParamSchema = z.object({ id: z.uuid().describe('Forecast line id') });

/** Read port of the cost-accounting aggregates (ERP-0147). */
export interface ICostReportRepository {
	/** Revenue and cost per dimension value (ERP-0150); `null` key = lines without it. */
	byDimension(
		organizationId: string,
		from: string,
		to: string,
		dimension: 'project' | 'customer' | 'product',
	): Promise<Array<{ key: string | null; revenue: number; cost: number }>>;
	byProject(organizationId: string, from: string, to: string): Promise<Array<{ projectId: string; revenue: number; cost: number }>>;
	projectAccounts(
		organizationId: string,
		projectId: string,
		from: string,
		to: string,
	): Promise<Array<{ accountId: string; code: string; name: string; accountType: string; amount: number }>>;
	byCostCenter(
		organizationId: string,
		from: string,
		to: string,
	): Promise<Array<{ costCenterId: string | null; code: string | null; name: string | null; revenue: number; cost: number }>>;
}
