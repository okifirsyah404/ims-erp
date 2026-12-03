import { z } from 'zod';
import {
	BORROWER_TYPES,
	BORROWING_EVENT_TYPES,
	BORROWING_PURPOSES,
	BORROWING_REQUEST_EVENT_TYPES,
	BORROWING_REQUEST_STATUSES,
	BORROWING_STATUSES,
	GUEST_ID_TYPES,
	RETURN_CONDITIONS,
} from '@drizzle/schemas/inventory.schema';
import { docEnum, docId, docTimestamp, docUserId } from '@http/openapi-fields';

/**
 * Response bodies of the borrowing routes (`/inventory/borrowing-requests`,
 * `/inventory/borrowings`) as `/docs` publishes them.
 *
 * @remarks
 * Same rules as `item-response.contract.ts`: they describe what the services
 * return and the controller checks each against the service type.
 */

/** `data` of the request routes before the view is assembled (a row of `inventory.borrowing_requests`). */
export const borrowingRequestSchema = z
	.object({
		id: docId('Request id'),
		organizationId: z.string().nullable(),
		code: z.string().describe('Request number from the borrowing numbering'),
		status: docEnum(
			BORROWING_REQUEST_STATUSES,
			'`draft` -> `requested` -> `approved` (or `rejected`); `cancelled` before issue. Issuing creates the borrowing document',
		),
		purpose: docEnum(BORROWING_PURPOSES),
		borrowerType: docEnum(BORROWER_TYPES, 'Who borrows: a staff `user`, a `customer` or a `guest`'),
		toolSetId: z.string().nullable().describe('Tool set lent as a whole; the request then has one line per member'),
		borrowerUserId: docUserId('Borrowing user (`user` borrower)').nullable(),
		borrowerCustomerId: z.string().nullable().describe('Borrowing customer (`customer` borrower, `customer.customers`)'),
		guestName: z.string().nullable().describe('Guest identity; personal data, nulled after the retention window'),
		guestPhone: z.string().nullable(),
		guestIdType: docEnum(GUEST_ID_TYPES, 'Kind of identity document the guest showed').nullable(),
		guestIdNumber: z.string().nullable().describe('Withheld (null) from callers without `asset_borrowing:mark_lost`'),
		guestAddressText: z.string().nullable().describe('Withheld (null) from callers without `asset_borrowing:mark_lost`'),
		guestIdDocumentRef: z.string().nullable().describe('Withheld (null) from callers without `asset_borrowing:mark_lost`'),
		requestedBy: docUserId('User who raised the request').nullable(),
		requestedAt: docTimestamp('When the request was submitted').nullable(),
		approvedBy: docUserId('User who approved it').nullable(),
		approvedAt: docTimestamp().nullable(),
		dueAt: docTimestamp('When the units are due back'),
		notes: z.string().nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp().nullable(),
		deletedAt: docTimestamp().nullable(),
	})
	.meta({ id: 'BorrowingRequest' })
	.describe('A request to borrow assets');

/** A row of `GET /inventory/borrowing-requests`: the request with a card photo and the borrower name. */
export const borrowingRequestListRowSchema = z
	.intersection(
		borrowingRequestSchema,
		z.object({
			borrowerName: z.string().nullable().describe('Name of the borrowing user or customer; null for a guest or when unknown'),
			imageUrl: z.string().nullable().describe('Short-lived signed URL of the first requested asset photo'),
		}),
	)
	.meta({ id: 'BorrowingRequestListRow' })
	.describe('A request as listed, with the borrower name and a card photo');

/** The issue and return document (a row of `inventory.borrowings`). */
export const borrowingSchema = z
	.object({
		id: docId('Borrowing id'),
		organizationId: z.string().nullable(),
		code: z.string().describe('Number from the borrowing numbering (`BRW-`)'),
		borrowingRequestId: docId('The request that was issued'),
		status: docEnum(BORROWING_STATUSES, '`issued` -> `partially_returned` -> `returned` -> `closed`'),
		issuedBy: docUserId('User who handed the units over').nullable(),
		issuedAt: docTimestamp().nullable(),
		dueAt: docTimestamp('When the open units are due back'),
		closedBy: docUserId().nullable(),
		closedAt: docTimestamp('When the borrowing was closed; starts the guest data retention clock').nullable(),
		notes: z.string().nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp().nullable(),
		deletedAt: docTimestamp().nullable(),
	})
	.meta({ id: 'Borrowing' })
	.describe('The issue and return document of an approved request');

/** One borrowed unit (a row of `inventory.borrowing_items`). */
export const borrowingItemSchema = z
	.object({
		id: docId('Line id'),
		organizationId: z.string().nullable(),
		borrowingRequestId: docId('The request'),
		borrowingId: z.string().nullable().describe('The borrowing; null until the request is issued'),
		itemId: docId('The asset borrowed'),
		originWarehouseId: z.string().nullable().describe('Warehouse the unit left; it returns there'),
		originStorageId: z.string().nullable().describe('Storage the unit left'),
		issuedAt: docTimestamp().nullable(),
		dueAt: docTimestamp('When this unit is due back').nullable(),
		returnedAt: docTimestamp().nullable(),
		returnedCondition: docEnum(RETURN_CONDITIONS, 'Condition it came back in').nullable(),
		markedLateAt: docTimestamp('When the overdue sweep flagged it').nullable(),
		markedLostAt: docTimestamp().nullable(),
		lostReportedBy: docUserId().nullable(),
		siteAddressText: z.string().nullable().describe('Where the unit is used'),
		projectId: z.string().nullable().describe('Project it is used on (`project.projects`)'),
		notes: z.string().nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp().nullable(),
		deletedAt: docTimestamp().nullable(),
	})
	.meta({ id: 'BorrowingItem' })
	.describe('One asset on a borrowing request');

/** One entry of the combined timeline of a request and its borrowing. */
export const borrowingTimelineEventSchema = z
	.object({
		id: docId('Event id'),
		scope: z.enum(['request', 'borrowing']).describe('`request` before issue, `borrowing` after'),
		borrowingItemId: z.string().nullable().describe('The line the event is about; null for a whole-document event'),
		eventType: docEnum(
			[...new Set([...BORROWING_REQUEST_EVENT_TYPES, ...BORROWING_EVENT_TYPES])],
			'Request events: requested, approved, rejected, cancelled, due_date_extended. Borrowing events: issued, returned, marked_late, marked_lost, due_date_extended, closed',
		),
		movementId: z.string().nullable().describe('Asset movement the event wrote (issued, returned, marked_lost)'),
		actorUserId: docUserId('User who acted; null for the automatic overdue sweep').nullable(),
		occurredAt: docTimestamp(),
		note: z.string().nullable(),
	})
	.meta({ id: 'BorrowingTimelineEvent' })
	.describe('An entry of the borrowing timeline');

/** Display names for the ids a request view carries. */
const borrowingNamesSchema = z
	.object({
		people: z.record(z.string(), z.string()).describe('User id to name: borrower, requester, approver and event actors'),
		customer: z.string().nullable().describe('Name of the borrowing customer'),
		units: z
			.record(z.string(), z.object({ code: z.string(), name: z.string(), serialNumber: z.string().nullable() }))
			.describe('Asset id to its code, name and serial number'),
		warehouses: z.record(z.string(), z.string()).describe('Warehouse id to name'),
	})
	.describe('Names for the ids of the view, so a screen never shows a raw id');

/** `data` of every route that returns a request with its borrowing, items and timeline. */
export const borrowingViewSchema = z
	.intersection(
		borrowingRequestSchema,
		z.object({
			borrowing: borrowingSchema.nullable().describe('The issue document; null until the request is issued'),
			items: z.array(borrowingItemSchema),
			events: z.array(borrowingTimelineEventSchema).describe('Request and borrowing events, oldest first'),
			guestIdentityRedacted: z.boolean().describe('True when guest identity fields were withheld from this caller'),
			names: borrowingNamesSchema,
		}),
	)
	.meta({ id: 'BorrowingView' })
	.describe('A borrowing request with its items, borrowing document and timeline');

/** A unit the borrower picker offers. */
export const borrowableUnitSchema = z
	.object({
		id: docId('Asset id'),
		code: z.string(),
		name: z.string(),
		serialNumber: z.string().nullable(),
		warehouseId: z.string().nullable(),
		storageId: z.string().nullable(),
		locationDescription: z.string().nullable(),
		warehouseName: z.string().nullable().describe('Null when unknown or archived'),
		storageName: z.string().nullable().describe('Storage name or code; null when not placed in a storage'),
	})
	.meta({ id: 'BorrowingBorrowableUnit' })
	.describe('A unit that may be requested: identity and location only, never its value');

/** One choice of the borrower picker. */
export const borrowerOptionSchema = z.object({
	id: z.string().describe('User id (type `user`) or customer id (type `customer`)'),
	name: z.string(),
	detail: z.string().nullable().describe('Customer code, or the employee placement'),
});
