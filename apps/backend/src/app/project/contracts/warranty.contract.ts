import type { TTx } from '@drizzle/types';
import { z } from 'zod';
import { documentItemSchema } from '@app/project/contracts/handover.contract';
import type { TPaginationRequest, TPaginationResult } from '@ims-erp/common';
import type { TWarrantyInsert, TWarrantySelect } from '@drizzle/schemas/project.schema';

/**
 * Request schema for warranty certificates
 * (`/warranty-certificates/projects/:projectId`, ADR-0011 step 6b).
 */

const name = (max: number, description?: string) => {
	const text = z.string().trim().min(1).max(max);
	return description ? text.describe(description) : text;
};
const optionalText = (max: number, description?: string) => {
	const text = z.string().trim().max(max);
	return (description ? text.describe(description) : text).nullish().transform((value) => (value ? value : null));
};

export const warrantyBodySchema = z.object({
	/** The BAST the warranty starts at. */
	handoverId: z.uuid().describe('The issued (not cancelled) BAST of this project the warranty starts at'),
	issueDate: z.iso.date().describe('Date the certificate is issued, `YYYY-MM-DD`; the certificate number is issued from this date'),
	months: z.number().int().min(1).max(120).describe('Warranty length in months (1 to 120); it ends the day before the same date that many months after the BAST date'),
	productSummary: name(300, 'Short description of the covered product'),
	projectName: name(300, 'Project name as printed'),
	projectLocation: optionalText(200, 'Site location as printed'),
	projectOwner: name(200, 'Owner of the project (the customer) as printed'),
	items: z.array(documentItemSchema).min(1).max(100).describe('Covered rows (1 to 100)'),
	coverage: name(6000, 'What the warranty covers; one item per line, `o ` / `- ` lines are sub-items'),
	exclusions: name(6000, 'What the warranty does not cover'),
	serviceTerms: name(6000, 'How warranty service is requested and delivered'),
});

export const warrantyProjectParamSchema = z.object({ projectId: z.uuid().describe('Project id') });

/** Server-side sort of the certificate list (whitelisted columns, id tie-breaker). */
const warrantySortSchema = z.enum(['code', 'issueDate', 'startDate', 'endDate', 'createdAt']).default('createdAt');
const warrantyOrderSchema = z.enum(['asc', 'desc']).default('desc');

/** Paginated certificate list (`GET /warranties`). */
export const warrantyListQuerySchema = z.object({
	page: z.coerce.number().int().min(1).default(1).describe('Page number, from 1'),
	limit: z.coerce.number().int().min(1).max(100).default(20).describe('Rows per page, 1 to 100'),
	search: z.string().trim().max(100).optional().describe('Text matched against the certificate code, project name, owner and project code'),
	sort: warrantySortSchema.describe('Sort column'),
	order: warrantyOrderSchema.describe('Sort direction'),
});

export type TWarrantyBodyRequest = z.output<typeof warrantyBodySchema>;

export type TWarrantyData = Omit<TWarrantyInsert, 'id' | 'code' | 'createdBy' | 'createdAt' | 'updatedAt' | 'deletedAt'>;

/** A certificate as listed across projects. */
export type TWarrantyRow = TWarrantySelect & { projectCode: string; customerName: string };

export type TWarrantyPaginationRequest = TPaginationRequest & {
	search?: string;
	/** Only BASTs/certificates of projects the caller is involved in (PIC or a live task, ADR-0035). */
	involved?: { userId: string; projectIds: string[] };
	sort?: 'code' | 'issueDate' | 'startDate' | 'endDate' | 'createdAt';
	order?: 'asc' | 'desc';
};

export type TWarrantyListQuery = z.output<typeof warrantyListQuerySchema>;

/** Persistence port for `aftersales.warranty_certificates` (live rows). */
export interface IWarrantyRepository {
	findByProject(projectId: string): Promise<TWarrantySelect | null>;
	/** Every live certificate of a customer, newest first (portal, ERP-0022). */
	listByCustomer(customerId: string): Promise<TWarrantySelect[]>;
	/** One page of certificates across the visible projects. */
	paginate(request: TWarrantyPaginationRequest): Promise<TPaginationResult<TWarrantyRow>>;
	/** `tx` joins the caller's transaction (number allocation, P7-5). */
	create(code: string, actorUserId: string, data: TWarrantyData, tx?: TTx): Promise<TWarrantySelect>;
	update(id: string, data: TWarrantyData): Promise<TWarrantySelect | null>;
}
