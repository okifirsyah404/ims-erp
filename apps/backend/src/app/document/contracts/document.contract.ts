import {
	CODE_TYPES,
	type CodeType,
} from '@shared/numbering';
import {
	DOCUMENT_STATUSES,
	type DocumentAccessAction,
	type TDocumentSelect,
} from '@drizzle/schemas/document.schema';
import { z } from 'zod';

const optionalText = (max: number, description?: string) =>
	(description ? z.string().trim().max(max).describe(description) : z.string().trim().max(max))
		.nullish()
		.transform((value) => (value ? value : null));

/** Query of the document registry. */
export const documentListQuerySchema = z.object({
	page: z.coerce.number().int().min(1).default(1),
	limit: z.coerce.number().int().min(1).max(100).default(20),
	search: optionalText(200, 'Matches the code or the title'),
	status: z.enum(DOCUMENT_STATUSES).nullish().describe('Only documents in this status'),
	documentType: optionalText(64, 'Only documents of this code type, e.g. `QT`, `INV`'),
	organizationId: optionalText(64, 'Only documents of this organization'),
	module: optionalText(
		200,
		'Only documents of these owning modules, comma-separated, e.g. `sale` or `project,projects` (U-25 quick tabs)',
	),
	issuedFrom: z.iso.date().nullish().describe('Only documents issued on or after this business date `YYYY-MM-DD`'),
	issuedTo: z.iso.date().nullish().describe('Only documents issued on or before this business date `YYYY-MM-DD`'),
});

/** Page settings plus the filters of the document registry listing. */
export type TDocumentPaginationRequest = z.output<typeof documentListQuerySchema>;

/** Issue a document: the code is allocated by the numbering authority. */
export const issueDocumentSchema = z.object({
	/** The code the owning module allocated from its own series (ADR-0024 Q6). */
	code: z.string().trim().min(1).max(40).describe('Code the owning module already allocated from its own series; the document module allocates nothing'),
	/** Code type of that code (`QT`, `INV`, …), for grouping and search. */
	documentType: z.enum(CODE_TYPES).describe('Code type of the code, for grouping and search'),
	title: z.string().trim().min(1).max(500).describe('Printed name of the document'),
	module: optionalText(64, 'Owning module of the source row, e.g. `sales`'),
	sourceType: optionalText(64, 'Source table discriminator, e.g. `quotation`'),
	sourceId: optionalText(128, 'Id of the source row'),
	templateId: z.uuid().nullish().describe('Template the document was made from'),
	/** Omit for a company-wide document (ADR-0011 scope carve-out). */
	organizationId: optionalText(64, 'Owning organization; omit for a company-wide document'),
	/** Business date (Asia/Jakarta); defaults to today. */
	issuedOn: z.iso.date().nullish().describe('Business date `YYYY-MM-DD` (Asia/Jakarta); defaults to today'),
});

export type TIssueDocumentInput = z.output<typeof issueDocumentSchema>;

/** Create a reusable document template (a new version is a new row). */
export const createDocumentTemplateSchema = z.object({
	code: z.string().trim().min(1).max(32).describe('Template code; unique per organization and version'),
	name: z.string().trim().min(1).max(200).describe('Template name'),
	documentType: z.string().trim().min(1).max(64).describe('Document type the template produces'),
	module: optionalText(64, 'Module that uses the template'),
	version: z.coerce.number().int().min(1).default(1).describe('Version number; a new version is a new row'),
	contentTemplate: optionalText(20000, 'Template body'),
	numberingPattern: optionalText(100, 'Display-only numbering pattern; the numbering authority is the code series'),
	organizationId: optionalText(64, 'Owning organization; omit for a company-wide template'),
});

export type TCreateDocumentTemplateInput = z.output<typeof createDocumentTemplateSchema>;

/**
 * A draft document another module opens for one of its rows (ERP-0121): the
 * code comes from the document module's own `document` series, the status is
 * `draft` until it is signed or issued.
 */
export type TDraftDocumentInput = {
	/** Free document type of the owning module, e.g. `employment_agreement`. */
	documentType: string;
	title: string;
	module: string;
	sourceType: string;
	sourceId: string;
	/** `null` = company-wide. */
	organizationId: string | null;
};

/** A registry row with its live files, for an owning module's screens. */
export type TSourceDocument = TDocumentSelect & { files: TDocumentFileView[] };

/**
 * One already-issued business document to record in the registry (ERP-0044).
 *
 * @remarks
 * Not a request schema: this is the internal contract other modules call, so
 * it takes the code they already allocated instead of allocating another one.
 */
export type TRegisterDocumentInput = {
	/** Code the owning module allocated for the same row. */
	code: string;
	documentType: CodeType;
	/** Defaults to `code`. */
	title?: string | null;
	/** Owning module, e.g. `sales`. */
	module: string;
	/** Source table discriminator, e.g. `quotation`. */
	sourceType: string;
	/** Source row id. */
	sourceId: string;
	/** `null` = company-wide. */
	organizationId: string | null;
	/** Business date (Asia/Jakarta); defaults to today when null. */
	issuedOn?: string | null;
	issuedByUserId?: string | null;
	templateId?: string | null;
};

/** The `codeType` of an issued document is always one of the code types. */
export type TDocumentCodeType = CodeType;

/** Create a public share link: the token is generated server-side. */
export const createDocumentShareSchema = z.object({
	/** Days until the link stops working; the cap is one year. */
	expiresInDays: z.coerce.number().int().min(1).max(365).default(30).describe('Days until the link stops working (1-365)'),
});

export type TCreateDocumentShareInput = z.output<typeof createDocumentShareSchema>;

/** One file of a document as the client sees it (plus a download URL). */
export type TDocumentFileView = {
	id: string;
	fileName: string;
	mimeType: string | null;
	sizeBytes: number;
	uploadedAt: string;
	/** Short-lived presigned URL; reading the file appends a download row. */
	url: string;
};

/** The newest file of a registry row, for the card thumbnail. */
export type TDocumentPreviewView = {
	fileId: string;
	fileName: string;
	mimeType: string | null;
	/** Short-lived inline presigned URL; never appends an access-trail row. */
	url: string;
};

/** A registry row as the list screen sees it: with its newest file's preview. */
export type TDocumentListRow = TDocumentSelect & {
	preview: TDocumentPreviewView | null;
	/** Signatures recorded on the document (U-25 "1/2" column). */
	signedCount: number;
	/** Pending, not yet expired signature requests of the document. */
	pendingSignatureCount: number;
};

/** One share link as the client sees it. */
export type TDocumentShareView = {
	id: string;
	token: string;
	sharedAt: string;
	expiresAt: string | null;
	isRevoked: boolean;
};

/** The document detail screen: registry row, files, links and the access trail. */
export type TDocumentDetail = TDocumentSelect & {
	files: TDocumentFileView[];
	shares: TDocumentShareView[];
	accessTrail: {
		id: string;
		action: DocumentAccessAction;
		accessedAt: string;
		accessedByUserId: string | null;
	}[];
};

/** What a public share link exposes - never the organization or the trail. */
export type TPublicDocumentView = {
	code: string;
	documentType: string;
	title: string;
	issuedOn: string | null;
	status: string;
	files: { fileName: string; mimeType: string | null; sizeBytes: number; url: string }[];
};

/** `TPublicDocumentView` for `/docs` (L-18); checked against the type in the controller. */
export const publicDocumentViewSchema = z.object({
	code: z.string(),
	documentType: z.string(),
	title: z.string(),
	issuedOn: z.string().nullable().describe('YYYY-MM-DD'),
	status: z.string(),
	files: z.array(
		z.object({
			fileName: z.string(),
			mimeType: z.string().nullable(),
			sizeBytes: z.number(),
			url: z.string().describe('Short-lived signed URL (inline)'),
		}),
	),
});
