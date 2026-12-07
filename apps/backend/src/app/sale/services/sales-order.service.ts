import { INVOICE_LOOKUP_SERVICE_TOKEN } from '@app/sale/constants/di';
import type { InvoiceLookupService } from '@app/sale/services/invoice-lookup.service';
import { SALE_NUMBERING_SERVICE_TOKEN } from '../constants/di';
import type { SaleNumberingService } from './sale-numbering.service';
import { DOCUMENT_SERVICE_TOKEN } from '@app/document/constants/di';
import { EVENT_SERVICE_TOKEN } from '@app/automation/constants/di';
import type { EventService } from '@app/automation/services/event.service';
import { quotationStatusEvent } from '../utils/quotation-status-event';
import type { DocumentService } from '@app/document';
import { EXPORTED_PROJECT_SERVICE_TOKEN } from '@app/project/constants/di';
import type { ExportedProjectService, TProjectBadge } from '@app/project/services/exported-project.service';
import { USER_SERVICE_TOKEN } from '@app/user/constants/di';
import type { UserService } from '@app/user/services/user.service';
import { isUniqueViolation } from '@drizzle/errors';
import type {
	TOrderStatusHistorySelect,
	TOrderItemSelect,
	TOrderSelect,
} from '@drizzle/schemas/sale.schema';
import { businessDateOf } from '@utils/business-date.util';
import type { TPaginationResult } from '@ims-erp/common';
import { inject, injectable } from 'tsyringe';
import { inTransaction, type ITransactionRunner, TRANSACTION_RUNNER_TOKEN } from '@providers/database/transaction-runner';
import { DELIVERY_NOTE_REPOSITORY_TOKEN, QUOTATION_REPOSITORY_TOKEN, SALES_ORDER_REPOSITORY_TOKEN } from '../constants/di';
import type { IDeliveryNoteRepository } from '../contracts/delivery-note.repository.interface';
import { SalesOrderDeliveredError } from '../errors/delivery-note.errors';
import type { IQuotationRepository } from '../contracts/quotation.repository.interface';
import type { TCreateSalesOrderRequest, TSalesOrderListQuery } from '../contracts/sales-order.contract';
import type { ISalesOrderRepository } from '../contracts/sales-order.repository.interface';
import { QuotationNotFoundError } from '../errors/quotation.errors';
import {
	SalesOrderBilledError,
	SalesOrderExistsError,
	SalesOrderHasProjectWorkError,
	SalesOrderNotCancellableError,
	SalesOrderNotFoundError,
	SalesOrderQuotationNotReadyError,
} from '../errors/sales-order.errors';

export type TSalesOrderContext = {
	actorUserId: string;
	/**
	 * Holders of `sales_order:approve|export` (sales manager, owner, auditor)
	 * and billing staff (`invoice:read`) see every order; everyone else only
	 * the orders of their own SPHs.
	 */
	canViewAll: boolean;
	/** `quotation:approve|export` — may turn anyone's SPH into an order. */
	canUseAnyQuotation: boolean;
	/** DB-3-6: the resolved organization, for the first PIC check of a new project. */
	organizationId?: string | null;
};

export type TPerson = { userId: string; name: string };

export type TSalesOrderDetail = TOrderSelect & {
	items: TOrderItemSelect[];
	history: (TOrderStatusHistorySelect & { by: TPerson | null })[];
	salesPerson: TPerson | null;
	/** DB-3-6: the project the order belongs to. */
	project: TProjectBadge | null;
};

/** DB-3-6: a new order with the project it created or joined. */
export type TSalesOrderCreated = TOrderSelect & { project: TProjectBadge; projectCreated: boolean };

/**
 * Sales order use cases (M02, ADR-0011 step 3d).
 *
 * @remarks
 * Orders are company-wide and come only from an approved or sent SPH: they
 * copy its customer, lines and amounts, are `confirmed` at once, and make
 * the SPH "Deal" (`won`) in the same transaction; cancelling an order
 * reopens the SPH. No journals are posted here (accounting consumes these
 * documents later).
 */
@injectable()
export class SalesOrderService {
	constructor(
		@inject(SALES_ORDER_REPOSITORY_TOKEN)
		private readonly orders: ISalesOrderRepository,
		@inject(QUOTATION_REPOSITORY_TOKEN)
		private readonly quotations: Pick<IQuotationRepository, 'findById' | 'findItems' | 'findSections'>,
		@inject(SALE_NUMBERING_SERVICE_TOKEN)
		private readonly numbering: Pick<SaleNumberingService, 'next'>,
		@inject(USER_SERVICE_TOKEN)
		private readonly users: Pick<UserService, 'getUser'>,
		@inject(INVOICE_LOOKUP_SERVICE_TOKEN)
		private readonly invoices: Pick<InvoiceLookupService, 'hasLiveInvoices'>,
		@inject(DELIVERY_NOTE_REPOSITORY_TOKEN)
		private readonly deliveries: Pick<IDeliveryNoteRepository, 'hasLiveNotes'>,
		/** DB-3-6: the order creates, joins or releases its project through the project contract. */
		@inject(EXPORTED_PROJECT_SERVICE_TOKEN)
		private readonly projects: Pick<ExportedProjectService, 'createForOrder' | 'attachOrder' | 'releaseOrder' | 'badge'>,
		/** ERP-0044: issued orders are recorded in the document registry. */
		@inject(DOCUMENT_SERVICE_TOKEN)
		private readonly documents: Pick<DocumentService, 'register' | 'voidBySource'>,
		/** P7-5: document number + write in one transaction; optional for unit tests built by hand. */
		@inject(TRANSACTION_RUNNER_TOKEN)
		private readonly transactions?: ITransactionRunner,
		/** ADR-0034 Q33: `quotation.won`; optional for unit tests built by hand. */
		@inject(EVENT_SERVICE_TOKEN)
		private readonly events?: Pick<EventService, 'publish'>,
	) {}

	private async requireVisible(ctx: TSalesOrderContext, id: string): Promise<TOrderSelect> {
		const order = await this.orders.findById(id);
		if (!order || (!ctx.canViewAll && order.salesPersonUserId !== ctx.actorUserId)) {
			throw new SalesOrderNotFoundError();
		}
		return order;
	}

	private async people(userIds: (string | null)[]): Promise<Map<string, TPerson>> {
		const ids = [...new Set(userIds.filter((id): id is string => !!id))];
		const found = await Promise.all(ids.map((id) => this.users.getUser(id)));
		return new Map(
			found.flatMap((user) => (user ? [[user.id, { userId: user.id, name: user.name }] as const] : [])),
		);
	}

	list(ctx: TSalesOrderContext, query: TSalesOrderListQuery): Promise<TPaginationResult<TOrderSelect>> {
		return this.orders.paginate({ ...query, salesPersonUserId: ctx.canViewAll ? undefined : ctx.actorUserId });
	}

	async get(ctx: TSalesOrderContext, id: string): Promise<TSalesOrderDetail> {
		const order = await this.requireVisible(ctx, id);
		const [items, history, project] = await Promise.all([
			this.orders.findItems(id),
			this.orders.findHistory(id),
			this.projects.badge(order.projectId),
		]);
		const people = await this.people([order.salesPersonUserId, ...history.map((entry) => entry.changedBy)]);
		const person = (userId: string | null) => (userId ? (people.get(userId) ?? null) : null);
		return {
			...order,
			items,
			history: history.map((entry) => ({ ...entry, by: person(entry.changedBy) })),
			salesPerson: person(order.salesPersonUserId),
			project,
		};
	}

	/** The live order of an SPH, for the quotation detail page. */
	async liveOrderOf(quotationId: string): Promise<Pick<TOrderSelect, 'id' | 'code' | 'status'> | null> {
		const order = await this.orders.findLiveByQuotation(quotationId);
		return order ? { id: order.id, code: order.code, status: order.status } : null;
	}

	/**
	 * Turns an approved or sent SPH into a confirmed order; the SPH becomes
	 * "Deal". DB-3-6 (BE-3-6): in the same transaction the order creates its
	 * project (`ExportedProjectService.createForOrder`), or joins the
	 * existing project the SPH names (`attachOrder`, the contract value
	 * grows by the order total); a failed order leaves no project.
	 *
	 * @throws {QuotationNotFoundError} The SPH is missing or not the caller's
	 * @throws {SalesOrderExistsError} It already has a live order
	 * @throws {SalesOrderQuotationNotReadyError} It is not approved or sent
	 */
	async create(ctx: TSalesOrderContext, body: TCreateSalesOrderRequest): Promise<TSalesOrderCreated> {
		const quotation = await this.quotations.findById(body.quotationId);
		if (!quotation || (!ctx.canUseAnyQuotation && quotation.createdBy !== ctx.actorUserId)) {
			throw new QuotationNotFoundError();
		}
		if (quotation.status === 'won') throw new SalesOrderExistsError();
		if (quotation.status !== 'approved' && quotation.status !== 'sent') {
			throw new SalesOrderQuotationNotReadyError();
		}
		const [lines, sections] = await Promise.all([
			this.quotations.findItems(quotation.id),
			this.quotations.findSections(quotation.id),
		]);
		// DB-11-1: each order line keeps the title of its SPH section, so its print can group the same way.
		const sectionTitles = new Map(sections.map((section) => [section.id, section.title]));
		const orderDate = body.orderDate ?? businessDateOf();
		// P7-5 (T-1): number, order and registry entry commit together (no gap).
		try {
			const created = await inTransaction(this.transactions, async (tx) => {
				const code = await this.numbering.next('order', { date: new Date(`${orderDate}T12:00:00+07:00`), tx });
				const order = await this.orders.createFromQuotation(
					{
						code,
						quotationId: quotation.id,
						quotationCode: quotation.code,
						customerId: quotation.customerId,
						companyId: quotation.companyId,
						leadId: quotation.leadId,
						customerSnapshot: quotation.customerSnapshot,
						projectKind: quotation.projectKind,
						customerPoNumber: body.customerPoNumber,
						title: quotation.title,
						attention: quotation.attention,
						orderDate,
						deliveryDate: body.deliveryDate ?? null,
						paymentTerms: quotation.paymentTerms,
						paymentSchedule: quotation.paymentSchedule,
						guarantee: quotation.guarantee,
						vatEnabled: quotation.vatEnabled,
						vatRateBps: quotation.vatRateBps,
						subtotal: quotation.subtotal,
						discountTotal: quotation.discountTotal,
						taxTotal: quotation.taxTotal,
						grandTotal: quotation.grandTotal,
						currencyCode: quotation.currencyCode,
						salesPersonUserId: quotation.createdBy,
						notes: body.notes,
						createdBy: ctx.actorUserId,
					},
					lines.map((line) => ({
						quotationItemId: line.id,
						itemType: line.itemType,
						itemId: line.itemId,
						sku: line.sku,
						name: line.name,
						specification: line.specification,
						sectionTitle: sectionTitles.get(line.sectionId) ?? null,
						note: line.note,
						unit: line.unit,
						quantity: line.quantity,
						unitPrice: line.unitPrice,
						discountAmount: line.discountAmount,
						lineTotal: line.lineTotal,
					})),
					ctx.actorUserId,
					tx,
				);
				if (!order) throw new SalesOrderQuotationNotReadyError();
				// DB-3-6: every order belongs to a project, created or joined in this transaction.
				const projectCreated = !quotation.projectId;
				const project = quotation.projectId
					? await this.projects.attachOrder(quotation.projectId, { grandTotal: order.grandTotal }, tx)
					: await this.projects.createForOrder(
							{
								id: order.id,
								code: order.code,
								quotationCode: order.quotationCode,
								leadId: order.leadId,
								customerId: order.customerId,
								companyId: order.companyId,
								customerName: order.customerSnapshot.name,
								title: order.title,
								grandTotal: order.grandTotal,
								projectKind: order.projectKind,
							},
							{ userId: ctx.actorUserId, organizationId: ctx.organizationId },
							tx,
						);
				const linked = (await this.orders.setProject(order.id, project.id, tx)) ?? { ...order, projectId: project.id };
				// ERP-0044: the confirmed order is registered with the same code.
				await this.documents.register(
					{
						code: order.code,
						title: `Pesanan Penjualan - ${order.customerSnapshot.name}`,
						documentType: 'order',
						module: 'sale',
						sourceType: 'sales_order',
						sourceId: order.id,
						organizationId: null,
						issuedOn: order.orderDate,
						issuedByUserId: ctx.actorUserId,
					},
					tx,
				);
				return {
					...linked,
					project: { id: project.id, code: project.code, stage: project.stage, kind: project.kind },
					projectCreated,
				};
			});
			// After the commit: the SPH is "Deal" (never fails the order).
			await this.events?.publish(
				'quotation.won',
				{ type: 'quotation', id: quotation.id },
				quotationStatusEvent({ ...quotation, status: 'won' }, { salesOrder: { id: created.id, code: created.code } }),
			);
			return created;
		} catch (error) {
			if (isUniqueViolation(error)) throw new SalesOrderExistsError();
			throw error;
		}
	}

	/**
	 * Confirmed → cancelled with a reason; the SPH is reopened. DB-3-6: the
	 * order that created its project cancels that project in the same
	 * transaction while it is an empty `preparation` project with no other
	 * order; otherwise the cancel is refused. A joining order only lowers the
	 * project's contract value.
	 *
	 * @throws {SalesOrderHasProjectWorkError} The creating order's project has work or other orders
	 */
	async cancel(ctx: TSalesOrderContext, id: string, reason: string): Promise<TOrderSelect> {
		const order = await this.requireVisible(ctx, id);
		// Void the invoices first: an order that was billed stays.
		if (await this.invoices.hasLiveInvoices(id)) throw new SalesOrderBilledError();
		// Cancel the prepared delivery notes first; shipped goods keep the order.
		if (await this.deliveries.hasLiveNotes(id)) throw new SalesOrderDeliveredError();
		// DB-3-6: renewals or add-ons that joined the project keep it alive.
		const others = order.projectId ? (await this.orders.findByProject(order.projectId)).filter((other) => other.id !== id) : [];
		const cancelled = await inTransaction(this.transactions, async (tx) => {
			const row = await this.orders.cancel(id, ctx.actorUserId, reason, tx);
			if (!row) throw new SalesOrderNotCancellableError();
			const release = await this.projects.releaseOrder(
				{ id: row.id, code: row.code, grandTotal: row.grandTotal, projectId: row.projectId },
				{ actorUserId: ctx.actorUserId, hasOtherOrders: others.length > 0 },
				reason,
				tx,
			);
			if (release.outcome === 'blocked') throw new SalesOrderHasProjectWorkError();
			return row;
		});
		// ERP-0044: a cancelled order is a dead document in the registry.
		await this.documents.voidBySource('sale', 'order', id);
		return cancelled;
	}
}
