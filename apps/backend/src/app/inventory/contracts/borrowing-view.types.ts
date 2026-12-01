import type {
	TBorrowingItemSelect,
	TBorrowingRequestSelect,
	TBorrowingSelect,
} from '@drizzle/schemas/inventory.schema';
import type { TBorrowingItemInput } from './borrowing.repository.interface';

/** Who is acting, and what they may bypass. */
export type TBorrowingActor = {
	actorUserId: string;
	/**
	 * The actor's membership roles in the resolved organization (M06-2, K1):
	 * only `owner` approves, issues from `requested`, or cancels a request
	 * someone else raised. From the guard-resolved membership, never client input.
	 */
	roles: readonly string[];
	/** Holding `asset_borrowing:issue`: may skip approval entirely. */
	canIssue: boolean;
	/** Holding `asset_borrowing:mark_lost` (or app admin): sees guest PII. */
	canSeeGuestPii: boolean;
};

/** Input for raising a borrowing request. */
export type TBorrowingCreateInput = {
	branch: 'user' | 'customer' | 'guest';
	purpose: 'rental' | 'internal_use' | 'testing' | 'warranty_service';
	dueAt: Date;
	borrowerUserId?: string | null;
	borrowerCustomerId?: string | null;
	guestName?: string | null;
	guestPhone?: string | null;
	guestIdType?: 'ktp' | 'sim' | 'passport' | 'other' | null;
	guestIdNumber?: string | null;
	guestAddressText?: string | null;
	guestIdDocumentRef?: string | null;
	notes?: string | null;
	/** Lend a whole tool set (Q37): it expands to one item per member unit. */
	toolSetId?: string | null;
	items: TBorrowingItemInput[];
};

/** One row of a request list: the request plus the card's display photo. */
export type TBorrowingRequestListItem = TBorrowingRequestSelect & {
	/** First requested item's photo object key; the controller turns it into `imageUrl`. */
	imageObjectKey: string | null;
	/** PH-PINJAM (OD4): the borrowing user's or customer's name; `null` for a guest or when unknown. */
	borrowerName: string | null;
};

/** ERP-0250: one choice in the borrower picker. */
export type TBorrowerOption = {
	id: string;
	name: string;
	/** Second line: customer code, or the employee's placement. */
	detail: string | null;
};

/**
 * PH-PINJAM (OD4): names for the ids a request carries, so the screens never
 * show a raw id. Resolved through the owning modules' contracts.
 */
export type TBorrowingNames = {
	/** User id → name (borrower, requester, approver, actors). */
	people: Record<string, string>;
	/** The borrowing customer's name, when the borrower is a customer. */
	customer: string | null;
	/** Asset id → code, name and serial number. */
	units: Record<string, { code: string; name: string; serialNumber: string | null }>;
	/** Warehouse id → name. */
	warehouses: Record<string, string>;
};

/** One timeline entry, from either half of the lifecycle. */
export type TBorrowingTimelineEvent = {
	id: string;
	/** `request` before issue, `borrowing` after. */
	scope: 'request' | 'borrowing';
	borrowingItemId: string | null;
	eventType: string;
	movementId: string | null;
	actorUserId: string | null;
	occurredAt: Date;
	note: string | null;
};

/** A request as returned to a client, with its borrowing (once issued) and the PII projection applied. */
export type TBorrowingView = TBorrowingRequestSelect & {
	/** The issue document; `null` until the request is issued. */
	borrowing: TBorrowingSelect | null;
	items: TBorrowingItemSelect[];
	events: TBorrowingTimelineEvent[];
	/** `true` when guest identity fields were withheld from this caller. */
	guestIdentityRedacted: boolean;
	/** PH-PINJAM (OD4): display names for the ids above. */
	names: TBorrowingNames;
};

/**
 * One unit a borrower may request (M06-1, OD1/X7): identity and location only.
 *
 * @remarks
 * Deliberately carries **no value column** (acquisition cost, book value,
 * salvage value, depreciation): the list is guarded by `asset_borrowing:create`,
 * not `asset:read`, so it must never become a back door into the register.
 */
export type TBorrowableUnit = {
	id: string;
	code: string;
	name: string;
	serialNumber: string | null;
	warehouseId: string | null;
	storageId: string | null;
	locationDescription: string | null;
	/** Resolved through the warehouse module; `null` when unknown or archived. */
	warehouseName: string | null;
	/** The storage (bin) name, or its code; `null` when not placed in one. */
	storageName: string | null;
};

/** Result of one sweep pass. */
export type TSweepResult = {
	/** Items marked late, or requests whose PII was nulled. */
	processed: number;
	/** Rows examined but skipped because another pass won. */
	skipped: number;
};
