import { inject, injectable } from 'tsyringe';
import type { TOrderSelect, TReturnSelect } from '@drizzle/schemas/sale.schema';
import {
	DELIVERY_NOTE_REPOSITORY_TOKEN,
	QUOTATION_REPOSITORY_TOKEN,
	SALES_ORDER_REPOSITORY_TOKEN,
	SALES_RETURN_REPOSITORY_TOKEN,
} from '../constants/di';
import type { IDeliveryNoteRepository, TDeliveryNoteRow } from '../contracts/delivery-note.repository.interface';
import type { IQuotationRepository } from '../contracts/quotation.repository.interface';
import type { ISalesOrderRepository } from '../contracts/sales-order.repository.interface';
import type { ISalesReturnRepository } from '../contracts/sales-return.repository.interface';

/** What other modules (project) need to know about an order. */
export type TOrderReference = {
	id: string;
	code: string | null;
	status: string;
	customerId: string | null;
	companyId: string | null;
	leadId: string | null;
	/** DB-3-6: the project the order created or joined. */
	projectId: string | null;
};

/** DB-3-6: one order of a project with its SPH, delivery notes and returns (project sales summary). */
export type TProjectOrderDocuments = {
	order: TOrderSelect;
	quotation: { id: string; code: string; revision: number; status: string } | null;
	deliveryNotes: TDeliveryNoteRow[];
	returns: TReturnSelect[];
};
/**
 * Cross-module export facade over sale orders.
 *
 * @remarks
 * `project` resolves `order_id` through this contract before it writes the
 * logical reference (ADR-0014). Repository-only on purpose: it must never
 * depend on a module that itself depends on `sale`.
 */
@injectable()
export class ExportedOrderService {
	constructor(
		@inject(SALES_ORDER_REPOSITORY_TOKEN)
		private readonly orders: Pick<ISalesOrderRepository, 'findById'> & Partial<Pick<ISalesOrderRepository, 'findByProject'>>,
		/** DB-3-6: the documents of a project's orders; optional for older unit tests. */
		@inject(QUOTATION_REPOSITORY_TOKEN)
		private readonly quotations?: Pick<IQuotationRepository, 'findById'>,
		@inject(DELIVERY_NOTE_REPOSITORY_TOKEN)
		private readonly deliveryNotes?: Pick<IDeliveryNoteRepository, 'paginate'>,
		@inject(SALES_RETURN_REPOSITORY_TOKEN)
		private readonly returns?: Pick<ISalesReturnRepository, 'listByOrders'>,
	) {}

	/** The live order, or `null`. */
	async findOrder(id: string): Promise<TOrderReference | null> {
		const order = await this.orders.findById(id);
		if (!order) return null;
		return {
			id: order.id,
			code: order.code,
			status: order.status,
			customerId: order.customerId,
			companyId: order.companyId,
			leadId: order.leadId,
			projectId: order.projectId,
		};
	}

	/**
	 * DB-3-6 (BE-3-6): every live order of a project, the creating order first
	 * (`creatingOrderId`, also when it predates `sale.orders.project_id`),
	 * then renewals and add-ons by order date, each with its SPH, delivery
	 * notes and returns. No caller visibility (the project authorizes).
	 */
	async projectOrders(projectId: string, creatingOrderId: string | null): Promise<TProjectOrderDocuments[]> {
		const joined = this.orders.findByProject ? await this.orders.findByProject(projectId) : [];
		const list = [...joined];
		if (creatingOrderId && !list.some((order) => order.id === creatingOrderId)) {
			const creating = await this.orders.findById(creatingOrderId);
			if (creating && creating.status !== 'cancelled') list.push(creating);
		}
		list.sort((a, b) =>
			a.id === creatingOrderId ? -1 : b.id === creatingOrderId ? 1 : a.orderDate.localeCompare(b.orderDate) || a.createdAt.getTime() - b.createdAt.getTime(),
		);
		const returns = this.returns ? await this.returns.listByOrders(list.map((order) => order.id)) : [];
		return Promise.all(
			list.map(async (order) => {
				const [quotation, notes] = await Promise.all([
					this.quotations ? this.quotations.findById(order.quotationId) : Promise.resolve(null),
					this.deliveryNotes
						? this.deliveryNotes.paginate({ page: 1, limit: 100, orderId: order.id, sort: 'createdAt', order: 'asc' })
						: Promise.resolve(null),
				]);
				return {
					order,
					quotation: quotation ? { id: quotation.id, code: quotation.code, revision: quotation.revision, status: quotation.status } : null,
					deliveryNotes: notes?.data ?? [],
					returns: returns.filter((row) => row.orderId === order.id),
				};
			}),
		);
	}

	/** Whether a live, non-cancelled order exists. */
	async isOrderOpen(id: string): Promise<boolean> {
		const order = await this.findOrder(id);
		return !!order && order.status !== 'cancelled';
	}
}
