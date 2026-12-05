import { z } from 'zod';
import { inventoryPaginationSchema } from './pagination.contract';

/**
 * Request schemas for the borrowing workflow.
 *
 * @remarks
 * The body never carries `organizationId`, `status`, `code`, or any of the
 * `requested_by` / `approved_by` / `issued_by` actor columns: all are decided by
 * the service from the guard-resolved context, because a client that could set
 * them could approve its own borrowing or issue its own assets.
 *
 * The three borrower paths are modelled as a **discriminated union on
 * `borrowerType`**, so an inconsistent body (a guest with a `borrowerUserId`)
 * is rejected at the edge with a 400 rather than reaching the service's
 * identity check, which exists for defence in depth.
 */

/** The borrower paths, matching `inventory.borrowing_requests.borrower_type`. */
export const BORROWER_TYPES = ['user', 'customer', 'guest'] as const;

/** The borrowing purposes (D8). */
export const BORROWING_PURPOSES = [
	'rental',
	'internal_use',
	'testing',
	'warranty_service',
] as const;

/** The condition an asset comes back in. */
export const RETURN_CONDITIONS = ['good', 'damaged', 'incomplete'] as const;

/** Guest identity document kinds. */
export const GUEST_ID_TYPES = ['ktp', 'sim', 'passport', 'other'] as const;

/** One requested asset. */
export const borrowingItemSchema = z.object({
	/** The physical asset. Borrowing is serialized-only (D1). */
	itemId: z.string().uuid().describe('The asset to borrow; it must be ready and placed in a warehouse'),
	/** Per-line due date; defaults to the header's. */
	dueAt: z.coerce.date().nullable().optional().describe('Due date of this unit; defaults to the request due date'),
	siteAddressText: z.string().max(1000).nullable().optional().describe('Where the unit will be used'),
	projectId: z.string().uuid().nullable().optional().describe('Project the unit is used on'),
	notes: z.string().max(1000).nullable().optional(),
});

/**
 * A registered-user borrower.
 *
 * @remarks
 * `borrowerUserId` is required: the user must exist in `auth.users`, but that
 * reference is logical (no cross-module FK), so the service cannot verify
 * existence today and records what the client asserts.
 */
export const userBorrowerSchema = z.object({
	borrowerType: z.literal('user').describe('A staff member'),
	borrowerUserId: z.string().min(1).describe('User id of the borrower (pick one with GET /inventory/borrowing-requests/borrower-options?type=user)'),
});

/** A registered-customer borrower (`customer.customers.id`, logical ref). */
export const customerBorrowerSchema = z.object({
	borrowerType: z.literal('customer').describe('A customer'),
	borrowerCustomerId: z.uuid().describe('Customer id of the borrower (pick one with GET /inventory/borrowing-requests/borrower-options?type=customer)'),
});

/**
 * A guest borrower.
 *
 * @remarks
 * Name, phone, and ID number are all required - the schema CHECK enforces the
 * same triple, and the field values are KTP-class personal data subject to the
 * retention sweep (11).
 */
export const guestBorrowerSchema = z.object({
	borrowerType: z.literal('guest').describe('Someone without an account; name, phone and ID number are required'),
	guestName: z.string().min(1).max(200).describe('Full name'),
	guestPhone: z.string().min(1).max(40),
	guestIdType: z.enum(GUEST_ID_TYPES).nullable().optional().describe('Kind of identity document shown'),
	guestIdNumber: z.string().min(1).max(64).describe('Identity document number; personal data, nulled after the retention window'),
	guestAddressText: z.string().max(1000).nullable().optional(),
	guestIdDocumentRef: z.string().max(500).nullable().optional().describe('Reference to a stored copy of the identity document'),
});

/** Creates a borrowing request. Header fields plus one or more items. */
export const createBorrowingSchema = z
	.object({
		purpose: z.enum(BORROWING_PURPOSES).default('internal_use'),
		dueAt: z.coerce.date().describe('When the units are due back; it must still be in the future when the request is issued'),
		notes: z.string().max(2000).nullable().optional(),
		/**
		 * Lend a whole tool set (D6): the service expands it to one line per
		 * member asset and marks the set `lent`. `lines` may be empty then.
		 */
		toolSetId: z.string().uuid().nullable().optional().describe('Lend a whole tool set: one line per member asset is added'),
		/** Start as a draft instead of raising it immediately. */
		draft: z.boolean().optional().describe('true saves a draft to submit later; otherwise the request is raised as requested'),
		items: z.array(borrowingItemSchema).default([]).describe('Assets to borrow; at least one unless a tool set is given'),
	})
	.and(
		z.discriminatedUnion('borrowerType', [
			userBorrowerSchema,
			customerBorrowerSchema,
			guestBorrowerSchema,
		]),
	);

/** Filters for the borrowing request list. */
export const borrowingRequestListQuerySchema = z.object({
	page: z.coerce.number().int().min(1).default(1).describe('1-based page number'),
	limit: z.coerce.number().int().min(1).max(100).default(20).describe('Rows per page (max 100)'),
	status: z.enum(['draft', 'requested', 'approved', 'rejected', 'cancelled']).optional().describe('Only requests in this status'),
	borrowerType: z.enum(BORROWER_TYPES).optional().describe('Only requests of this borrower type'),
	search: z.string().min(1).optional().describe('Text to look for in the request'),
	sort: z
		.enum(['code', 'status', 'purpose', 'borrowerType', 'dueAt', 'requestedAt', 'createdAt'])
		.default('createdAt')
		.describe('Sort column'),
	order: z.enum(['asc', 'desc']).default('desc').describe('Sort direction'),
});

/** Filters for the borrowing (issue document) list. */
export const borrowingListQuerySchema = z.object({
	page: z.coerce.number().int().min(1).default(1).describe('1-based page number'),
	limit: z.coerce.number().int().min(1).max(100).default(20).describe('Rows per page (max 100)'),
	status: z.enum(['issued', 'partially_returned', 'returned', 'closed']).optional().describe('Only borrowings in this status'),
	search: z.string().min(1).optional().describe('Text to look for in the borrowing'),
	sort: z
		.enum(['code', 'status', 'issuedAt', 'dueAt', 'closedAt', 'createdAt'])
		.default('createdAt')
		.describe('Sort column'),
	order: z.enum(['asc', 'desc']).default('desc').describe('Sort direction'),
});
/** Filters for the borrowable unit list (M06-1): the shared pagination plus a search. */
export const borrowableUnitListQuerySchema = inventoryPaginationSchema.extend({
	search: z.string().trim().min(1).max(100).optional().describe('Text to look for in the unit code, name or serial number'),
});

/**
 * Borrower picker (ERP-0250, OD4): active employees with a login, or active
 * customers, by name. Guarded like the unit picker, so a requester needs no
 * `customer:read` or member list.
 */
export const borrowerOptionsQuerySchema = z.object({
	type: z.enum(['user', 'customer']).describe('user lists active employees with a login; customer lists active customers'),
	search: z.string().trim().min(1).max(100).optional().describe('Name to look for'),
});

/** Body for a return: one line or all, always with a condition. */
export const returnBorrowingSchema = z.object({
	/** Omit to return every open line. */
	borrowingItemId: z.uuid().optional().describe('The line to return; omit to return every open line'),
	condition: z.enum(RETURN_CONDITIONS).describe('Condition the unit comes back in'),
	note: z.string().max(1000).nullable().optional(),
});

/** Body for reporting a line lost. */
export const markLostSchema = z.object({
	borrowingItemId: z.uuid().describe('The line (BorrowingItem id) reported lost'),
	note: z.string().max(1000).nullable().optional(),
});

/** Body for extending the due date. */
export const extendBorrowingSchema = z.object({
	dueAt: z.coerce.date().describe('The new due date'),
});
