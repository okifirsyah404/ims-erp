import { z } from 'zod';
import {
	MANUAL_COST_CATEGORIES, COST_PAYMENT_SOURCES, TRANSPORT_KINDS,
	EVIDENCE_KINDS,
	PROJECT_STAGES,
	PROJECT_STATUSES,
	TASK_STATUSES,
} from '@drizzle/schemas/project.schema';

/**
 * Request schemas for projects (`/projects`, M07, ADR-0011 step 6a).
 * Business dates are Jakarta `YYYY-MM-DD` strings; money is IDR minor units.
 */

const optionalText = (max: number, description?: string) => {
	const text = z.string().trim().max(max);
	return (description ? text.describe(description) : text).nullish().transform((value) => (value ? value : null));
};

const businessDate = z.iso.date();

export const createProjectSchema = z.object({
	orderId: z.uuid().describe('The deal (sales order) the project delivers; it must be live and have no live project yet'),
	picUserId: z.string().min(1).describe('User id of the person in charge; must be an organization member allowed to manage projects (`project:update`)'),
	siteName: optionalText(200, 'Name of the work site'),
	targetStartDate: businessDate.describe('Planned start date, `YYYY-MM-DD`').nullish(),
	targetEndDate: businessDate.describe('Planned end date, `YYYY-MM-DD`; not before the start date').nullish(),
	notes: optionalText(4000, 'Internal notes'),
});

export const updateProjectSchema = z.object({
	picUserId: z.string().min(1).describe('User id of the person in charge; must be an organization member allowed to manage projects (`project:update`)'),
	siteName: optionalText(200, 'Name of the work site'),
	targetStartDate: businessDate.describe('Planned start date, `YYYY-MM-DD`').nullish(),
	targetEndDate: businessDate.describe('Planned end date, `YYYY-MM-DD`; not before the start date').nullish(),
	stage: z.enum(PROJECT_STAGES).describe('Work stage; `warranty` is reached only by closing the project, so it is stored as `handover`'),
	notes: optionalText(4000, 'Internal notes'),
});

/** Server-side sort of the project list (whitelisted columns, id tie-breaker). */
const projectSortSchema = z
	.enum(['code', 'title', 'status', 'stage', 'targetStartDate', 'targetEndDate', 'createdAt'])
	.default('createdAt');
const projectOrderSchema = z.enum(['asc', 'desc']).default('desc');

export const projectListQuerySchema = z.object({
	page: z.coerce.number().int().min(1).default(1).describe('Page number, from 1'),
	limit: z.coerce.number().int().min(1).max(100).default(20).describe('Rows per page, 1 to 100'),
	search: z.string().trim().max(100).optional().describe('Text matched against project code, title, customer name, deal code and site name'),
	status: z.enum(PROJECT_STATUSES).optional().describe('Only projects with this status'),
	stage: z.enum(PROJECT_STAGES).optional().describe('Only projects at this stage'),
	/** B-40: one customer's projects (the customer page history). */
	customerId: z.uuid().optional().describe("Only this customer's projects (the customer page history)"),
	sort: projectSortSchema.describe('Sort column'),
	order: projectOrderSchema.describe('Sort direction'),
});

/** `GET /projects/open-deals` query. */
export const openDealsQuerySchema = z.object({
	search: z.string().trim().max(100).optional().describe('Text matched against the deal code, quotation code, title, customer PO number and customer name'),
});

/** Server-side sort of the BAST list (whitelisted columns, id tie-breaker). */
const bastSortSchema = z.enum(['code', 'bastDate', 'status', 'createdAt']).default('createdAt');
const bastOrderSchema = z.enum(['asc', 'desc']).default('desc');

/** `GET /projects/basts` query. */
export const bastListQuerySchema = z.object({
	page: z.coerce.number().int().min(1).default(1).describe('Page number, from 1'),
	limit: z.coerce.number().int().min(1).max(100).default(20).describe('Rows per page, 1 to 100'),
	search: z.string().trim().max(100).optional().describe('Text matched against the BAST code, customer company, work title and project code'),
	sort: bastSortSchema.describe('Sort column'),
	order: bastOrderSchema.describe('Sort direction'),
});

export const taskBodySchema = z.object({
	title: z.string().trim().min(1).max(300).describe('What has to be done'),
	stage: z.enum(PROJECT_STAGES).describe('Stage of the project the task belongs to'),
	assigneeUserId: z.string().min(1).nullish().describe('User id of the assignee; a member who can work tasks or an active employee with a login'),
	dueDate: businessDate.describe('Due date, `YYYY-MM-DD`').nullish(),
	/** B-45 (KL-9): optional field start time HH:MM (Asia/Jakarta); lateness that day counts from it. */
	fieldStartTime: z
		.string()
		.regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Expected HH:MM')
		.nullish()
		.or(z.literal('').transform(() => null))
		.describe('Optional field start time `HH:MM` (Asia/Jakarta); lateness that day counts from it. Empty string clears it'),
});

export const taskStatusSchema = z.object({ status: z.enum(TASK_STATUSES).describe('New status of the task') });

/** Multipart: `file`, `kind`, optional `taskId` and `note`. */
export const evidenceUploadSchema = z.object({
	file: z.instanceof(File).describe('The evidence file: JPG, PNG, WebP or PDF, at most 15 MB (type is detected from the content)'),
	kind: z.enum(EVIDENCE_KINDS).describe('What the file proves; closing needs `testing`, `training` and `bast`'),
	taskId: z.uuid().optional().or(z.literal('').transform(() => undefined)).describe('Task of the same project the file belongs to'),
	note: z.string().trim().max(500).optional().describe('Short note'),
});

/** The text fields of the evidence upload form (the file is documented separately). */
export const evidenceUploadFieldsSchema = evidenceUploadSchema.omit({ file: true });

/** Multipart: the cost fields and an optional receipt (`nota`). */
export const costFieldsSchema = z.object({
	// M09-18: `labor` comes only from a freelance wage, never from this form.
	category: z.enum(MANUAL_COST_CATEGORIES).describe('Cost category; `labor` is not accepted (it comes only from a freelance wage)'),
	/** B-48 (BP-5): fuel, toll, parking or other; transport costs only. */
	transportKind: z.enum(TRANSPORT_KINDS).optional().or(z.literal('').transform(() => undefined)).describe('What a transport cost was for; only with category `transport`'),
	/** B-48: the employee the cost belongs to (per-person view); empty = project-wide. */
	employeeId: z.uuid().optional().or(z.literal('').transform(() => undefined)).describe('Employee the cost belongs to (per-person view); empty means project-wide'),
	costDate: businessDate.describe('Date of the expense, `YYYY-MM-DD`'),
	amount: z.coerce.number().int().min(1).max(Number.MAX_SAFE_INTEGER).describe('Amount in IDR minor units (rupiah x 100)'),
	description: z.string().trim().min(1).max(300).describe('What the money was spent on'),
	receipt: z.instanceof(File).optional().describe('Receipt (`nota`): JPG, PNG, WebP or PDF, at most 15 MB'),
	/** Who paid; decides the credit side of the journal (ERP-0141). */
	paymentSource: z.enum(COST_PAYMENT_SOURCES).default('employee_claim').describe('Who paid; decides the credit side of the journal: claims payable, petty cash or bank'),
	reference: z.string().trim().max(100).optional().describe('Free reference (receipt or invoice number)'),
});

export const costBodySchema = costFieldsSchema.refine((body) => !body.transportKind || body.category === 'transport', {
	message: 'A transport detail is only for a transport cost',
	path: ['transportKind'],
});

/** The text fields of the cost form (the optional receipt is documented separately). */
export const costFormFieldsSchema = costFieldsSchema.omit({ receipt: true });

export const reasonSchema = z.object({ reason: z.string().trim().min(1).max(1000).describe('Why (kept on the record)') });

export const projectIdParamSchema = z.object({ id: z.uuid().describe('Project id') });
export const projectChildParamSchema = z.object({ id: z.uuid().describe('Project id'), childId: z.uuid().describe('Id of the task, evidence file or cost inside the project') });

export type TCreateProjectRequest = z.output<typeof createProjectSchema>;
export type TUpdateProjectRequest = z.output<typeof updateProjectSchema>;
export type TProjectListQuery = z.output<typeof projectListQuerySchema>;
export type TTaskBodyRequest = z.output<typeof taskBodySchema>;
export type TEvidenceUploadRequest = z.output<typeof evidenceUploadSchema>;
export type TCostBodyRequest = z.output<typeof costBodySchema>;
