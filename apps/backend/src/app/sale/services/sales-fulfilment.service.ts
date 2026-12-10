import type { TDeliveryNoteItemSelect, TOrderItemSelect, TOrderSelect } from '@drizzle/schemas/sale.schema';
import { inject, injectable } from 'tsyringe';
import { DELIVERY_NOTE_REPOSITORY_TOKEN, SALES_ORDER_REPOSITORY_TOKEN } from '../constants/di';
import type { IDeliveryNoteRepository, TSerialShipment, TShippedNoteValue } from '../contracts/delivery-note.repository.interface';
import type { ISalesOrderRepository } from '../contracts/sales-order.repository.interface';

/** Order states a project may run against (a live deal). */
const LIVE_STATUSES = ['confirmed', 'in_progress', 'delivered', 'completed'] as const;

/**
 * Sales contract for the Projects module (ADR-0011 step 6a): the deals
 * projects are created from, and the material value already shipped on
 * them. Depends only on Sales repositories, so Projects can use it while
 * Sales asks Projects whether an order has a live project, without a
 * dependency cycle.
 *
 * @remarks
 * No caller visibility here: Projects authorizes its own routes
 * (`project:*`) and project managers work every deal.
 */
@injectable()
export class SalesFulfilmentService {
	constructor(
		@inject(SALES_ORDER_REPOSITORY_TOKEN)
		private readonly orders: Pick<ISalesOrderRepository, 'findById' | 'findItems' | 'paginate'> &
			Partial<Pick<ISalesOrderRepository, 'findByProject'>>,
		@inject(DELIVERY_NOTE_REPOSITORY_TOKEN)
		private readonly notes: Pick<IDeliveryNoteRepository, 'shippedValues' | 'shippedLines' | 'findShipmentBySerial'> &
			Partial<Pick<IDeliveryNoteRepository, 'shippedProductUnitIds'>>,
	) {}

	/** A live (not cancelled) order, or `null`. */
	async getLiveOrder(id: string): Promise<TOrderSelect | null> {
		const order = await this.orders.findById(id);
		return order && order.status !== 'cancelled' ? order : null;
	}

	/** Live orders, newest first (the deal picker of a new project). */
	async listLiveOrders(search?: string): Promise<TOrderSelect[]> {
		const pages = await Promise.all(
			LIVE_STATUSES.map((status) =>
				this.orders.paginate({ page: 1, limit: 50, status, search, sort: 'createdAt', order: 'desc' }),
			),
		);
		return pages
			.flatMap((page) => page.data)
			.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
	}

	/** DB-3-6: ids of the live orders that belong to a project (created or joined it). */
	async orderIdsOfProject(projectId: string): Promise<string[]> {
		return this.orders.findByProject ? (await this.orders.findByProject(projectId)).map((order) => order.id) : [];
	}

	/** Shipped / delivered notes of an order at their issue cost. */
	shippedMaterials(orderId: string): Promise<TShippedNoteValue[]> {
		return this.notes.shippedValues(orderId);
	}

	/** Any order (also cancelled), for document defaults of an existing project. */
	getOrder(id: string): Promise<TOrderSelect | null> {
		return this.orders.findById(id);
	}

	/** The order's lines (BAST defaults). */
	orderLines(orderId: string): Promise<TOrderItemSelect[]> {
		return this.orders.findItems(orderId);
	}

	/** Lines of the order's shipped / delivered notes with their serials (warranty defaults). */
	shippedLines(orderId: string): Promise<TDeliveryNoteItemSelect[]> {
		return this.notes.shippedLines(orderId);
	}

	/**
	 * BE-3-5: the product units delivered on the shipped / delivered notes of
	 * these orders (`sale.delivery_note_item_units`), so the project can copy
	 * its installation period to them through the product contract.
	 */
	async deliveredProductUnitIds(orderIds: string[]): Promise<string[]> {
		return this.notes.shippedProductUnitIds ? this.notes.shippedProductUnitIds(orderIds) : [];
	}

	/** Where a serial was shipped: order, customer, device (service tickets). */
	findShipmentBySerial(serialNumber: string): Promise<TSerialShipment | null> {
		return this.notes.findShipmentBySerial(serialNumber);
	}
}
