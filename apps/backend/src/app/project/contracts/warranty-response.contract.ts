import { z } from 'zod';
import { docDate, docId, docTimestamp, docUserId } from '@http/openapi-fields';
import { projectDocumentItemSchema } from './project-response.contract';

/**
 * Response bodies of the warranty controller (`/warranties`) as `/docs` publishes them.
 *
 * @remarks
 * They describe what the service returns (a drizzle row, JSON-encoded); the
 * controller checks each against the service's return type with
 * `AssertDoc<DocFits<.>>`. Nothing here validates a response.
 */

/** Shape of a `project.warranties` row. */
const warrantyShape = {
	id: docId('Certificate id'),
	code: z.string().describe('Certificate number, issued from the issue date with the customer code'),
	projectId: docId('Project the certificate belongs to (one live certificate per project)'),
	handoverId: docId('The BAST the warranty starts at'),
	customerId: z.string().nullable(),
	companyId: z.string().nullable(),
	issueDate: docDate('Date the certificate was issued'),
	startDate: docDate('Warranty start: the date of the chosen BAST'),
	months: z.number().int().describe('Warranty length in months'),
	endDate: docDate('Warranty end: the day before the start date `months` later'),
	productSummary: z.string(),
	projectName: z.string(),
	projectLocation: z.string().nullable(),
	projectOwner: z.string(),
	items: z.array(projectDocumentItemSchema),
	coverage: z.string().describe('What is covered; one item per line, `o ` / `- ` lines are sub-items, `**.**` is bold'),
	exclusions: z.string(),
	serviceTerms: z.string(),
	createdBy: docUserId().nullable(),
	createdAt: docTimestamp(),
	updatedAt: docTimestamp(),
	deletedAt: docTimestamp().nullable(),
};

/** `data` of the certificate routes: a warranty certificate (Surat Keterangan Garansi). */
export const warrantyCertificateSchema = z.object(warrantyShape).describe('A warranty certificate of a project').meta({ id: 'WarrantyCertificate' });

/** A certificate as listed across projects. */
export const warrantyCertificateRowSchema = z
	.object({ ...warrantyShape, projectCode: z.string(), customerName: z.string() })
	.describe('A warranty certificate with its project code and customer')
	.meta({ id: 'WarrantyCertificateRow' });

/** `data` of `GET /warranties/projects/:projectId/draft`: prefilled fields, not saved. */
export const warrantyDraftSchema = z
	.object({
		handoverId: z.string().nullable().describe('Always null: the caller picks the BAST'),
		issueDate: docDate('Today'),
		months: z.number().int().describe('Default warranty length'),
		productSummary: z.string(),
		projectName: z.string(),
		projectLocation: z.string().nullable(),
		projectOwner: z.string(),
		items: z.array(projectDocumentItemSchema).describe('One row per shipped order line with serial numbers; the order lines when nothing shipped yet'),
		coverage: z.string().describe('From the company profile, else the default text'),
		exclusions: z.string(),
		serviceTerms: z.string(),
	})
	.describe('Prefilled fields of a new warranty certificate');