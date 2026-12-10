import type {
	TDeliveryNoteInsert,
	TDeliveryNoteItemInsert,
	TDeliveryNoteItemSelect,
	TDeliveryNoteSelect,
} from '@drizzle/schemas/sale.schema';
import type { TTx } from '@drizzle/types';
import type { TPaginationResult } from '@ims-erp/common';
import type { TDeliveryNoteListQuery } from './delivery-note.contract';

export type TDeliveryNoteHeaderData = Omit<
	TDeliveryNoteInsert,
	| 'id'
	| 'status'
	| 'createdAt'
	| 'updatedAt'
	| 'deletedAt'
	| 'shippedAt'
	| 'shippedBy'
	| 'receivedAt'
	| 'receiverName'
	| 'cancelledAt'
	| 'cancelledBy'
	| 'cancellationReason'
>;
export type TDeliveryNoteItemData = Omit<
	TDeliveryNoteItemInsert,
	'id' | 'deliveryNoteId' | 'unitCost' | 'movementId' | 'createdAt' | 'updatedAt' | 'deletedAt'
>;

/** A note as listed: with its order number and customer. */
export type TDeliveryNoteRow = TDeliveryNoteSelect & {
	orderCode: string;
	customerId: string | null;
	customerName: string;
};

/**
 * Persistence port for `sales.delivery_notes` and their lines (live rows
 * only). Writes join the caller's unit of work (`tx`): a note commits with
 * its order allocation, and a shipment with its stock movements and serial
 * units, or not at all. State changes are guarded on the current status
 * inside the update (`null` = the note was no longer in that state).
 */
export interface IDeliveryNoteRepository {
	/** ERP-0320: the units of one delivery note line (`sale.delivery_note_item_units`); one row per unit, exactly one unit id set. */
	recordUnits(lineId: string, units: ReadonlyArray<{ productUnitId: string | null; componentUnitId: string | null }>, tx: TTx): Promise<void>;
	paginate(query: TDeliveryNoteListQuery): Promise<TPaginationResult<TDeliveryNoteRow>>;
	findById(id: string): Promise<TDeliveryNoteRow | null>;
	findItems(deliveryNoteId: string): Promise<TDeliveryNoteItemSelect[]>;
	/** Whether the order has any prepared, shipped or delivered note. */
	hasLiveNotes(orderId: string): Promise<boolean>;
	create(
		header: TDeliveryNoteHeaderData,
		items: TDeliveryNoteItemData[],
		tx: TTx,
	): Promise<{ note: TDeliveryNoteSelect; items: TDeliveryNoteItemSelect[] }>;
	/** `prepared → shipped`. */
	markShipped(id: string, actorUserId: string, tx: TTx): Promise<TDeliveryNoteSelect | null>;
	/** Records the issue movement and its cost on a line. */
	setLineIssue(lineId: string, data: { movementId: string; unitCost: number }, tx: TTx): Promise<void>;
	/** `shipped → delivered`. */
	markDelivered(id: string, data: { receiverName: string; receivedAt: Date }): Promise<TDeliveryNoteSelect | null>;
	/** `prepared → cancelled`. */
	cancel(id: string, actorUserId: string, reason: string, tx: TTx): Promise<TDeliveryNoteSelect | null>;
	/** Value of each shipped / delivered note of an order at its issue cost (IDR minor units). */
	shippedValues(orderId: string): Promise<TShippedNoteValue[]>;
	/** Lines of the order's shipped / delivered notes, oldest first. */
	shippedLines(orderId: string): Promise<TDeliveryNoteItemSelect[]>;
	/** BE-3-5: ids of the product units recorded on the shipped / delivered notes of these orders. */
	shippedProductUnitIds(orderIds: string[]): Promise<string[]>;
	/** The latest shipped / delivered line carrying this serial, with its order and customer. */
	findShipmentBySerial(serialNumber: string): Promise<TSerialShipment | null>;
}

export type TSerialShipment = {
	orderId: string;
	customerId: string | null;
	description: string;
	deliveryNoteCode: string;
	shippedAt: Date | null;
};

export type TShippedNoteValue = { id: string; code: string; shippedAt: Date | null; value: number };
