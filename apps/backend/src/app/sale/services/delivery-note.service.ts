import { STOCK_SERVICE_TOKEN } from '@app/inventory/constants/di';
import { EXPORTED_PRODUCT_SERVICE_TOKEN } from '@app/product/constants/di';
import { WAREHOUSE_SERVICE_TOKEN } from '@app/warehouse/constants/di';
import type { ExportedProductService } from '@app/product/services/exported-product.service';
import { SERIAL_UNIT_SERVICE_TOKEN } from '@app/inventory/constants/di';
import { SerialUnitService } from '@app/inventory/services/serial-unit.service';
import type { StockService } from '@app/inventory/services/stock.service';
import type { WarehouseService } from '@app/warehouse/services/warehouse.service';
import { SALE_NUMBERING_SERVICE_TOKEN } from '../constants/di';
import type { SaleNumberingService } from './sale-numbering.service';
import { DOCUMENT_SERVICE_TOKEN } from '@app/document/constants/di';
import { POSTING_SERVICE_TOKEN } from '@app/finance/constants/di';
import type { PostingService } from '@app/finance/services/posting.service';
import { inventoryValue } from '@app/finance/utils/inventory-value';
import { warrantyEndDate } from '@app/project/utils/warranty';
import { PROJECT_LOOKUP_SERVICE_TOKEN } from '@app/project/constants/di';
import type { ProjectLookupService } from '@app/project/services/project-lookup.service';
import type { DocumentService } from '@app/document';
import type {
	TDeliveryNoteItemSelect,
	TOrderItemSelect,
	TOrderSelect,
} from '@drizzle/schemas/sale.schema';
import { businessDateOf } from '@utils/business-date.util';
import { quantityToMilli } from '@utils/money.util';
import type { TPaginationResult } from '@ims-erp/common';
import { type ITransactionRunner, TRANSACTION_RUNNER_TOKEN } from '@providers/database/transaction-runner';
import { inject, injectable } from 'tsyringe';
import { DELIVERY_NOTE_REPOSITORY_TOKEN, SALES_ORDER_REPOSITORY_TOKEN } from '../constants/di';
import type {
	TCreateDeliveryNote,
	TDeliverDeliveryNote,
	TDeliveryNoteListQuery,
} from '../contracts/delivery-note.contract';
import type { IDeliveryNoteRepository, TDeliveryNoteRow } from '../contracts/delivery-note.repository.interface';
import type { ISalesOrderRepository } from '../contracts/sales-order.repository.interface';
import {
	DeliveryNoteBinError,
	DeliveryNoteLineError,
	DeliveryNoteNotFoundError,
	DeliveryNoteOrderNotDeliverableError,
	DeliveryNoteStateError,
	DeliveryNoteWarehouseRequiredError,
} from '../errors/delivery-note.errors';

export type TDeliveryNoteDetail = TDeliveryNoteRow & {
	items: TDeliveryNoteItemSelect[];
	warehouse: { code: string; name: string } | null;
	bin: { code: string; name: string | null } | null;
	/** DB-3-6: the project of the note's order (created or joined). */
	project: { id: string; code: string; stage: string; kind: 'with_installation' | 'without_installation' } | null;
};

/** A warehouse goods can be shipped from, with its active storages. */
export type TShippingWarehouse = {
	id: string;
	code: string;
	name: string;
	storages: { id: string; code: string; name: string | null }[];
};

/** An order that can still be delivered, with what is open per line. */
export type TDeliverableOrder = Pick<TOrderSelect, 'id' | 'code' | 'title' | 'status' | 'orderDate' | 'attention'> & {
	customerName: string;
	customerAddress: string | null;
	customerContact: string | null;
	items: (Pick<TOrderItemSelect, 'id' | 'itemType' | 'itemId' | 'sku' | 'name' | 'unit' | 'quantity' | 'quantityDelivered' | 'unitPrice'> & {
		openQuantity: string;
		isSerialized: boolean;
		isStockTracked: boolean;
	})[];
};

const open = (item: Pick<TOrderItemSelect, 'quantity' | 'quantityDelivered'>) =>
	(Number(quantityToMilli(item.quantity) - quantityToMilli(item.quantityDelivered)) / 1000).toFixed(3);

const noon = (date: string) => new Date(`${date}T12:00:00+07:00`);

/**
 * Delivery notes / surat jalan (ADR-0011 step 5a).
 *
 * @remarks
 * A note is numbered (`SJ`) and allocated against its order lines when
 * prepared, so it can be printed for the driver. Shipping is one unit of
 * work: one `issue` stock movement per stock-tracked line at the moving
 * average (the cost is kept on the line), the listed serial units sold to
 * the order's customer, the note `shipped` and the order `in_progress` — or
 * none of them. Only a prepared note can be cancelled; it gives its
 * quantities back to the order.
 */
@injectable()
export class DeliveryNoteService {
	constructor(
		@inject(DELIVERY_NOTE_REPOSITORY_TOKEN)
		private readonly notes: IDeliveryNoteRepository,
		@inject(SALES_ORDER_REPOSITORY_TOKEN)
		private readonly orders: Pick<
			ISalesOrderRepository,
			'findById' | 'findItems' | 'paginate' | 'allocateDelivery' | 'markInProgress'
		>,
		@inject(STOCK_SERVICE_TOKEN)
		private readonly stock: Pick<StockService, 'postMovement' | 'resolveScope'>,
		@inject(EXPORTED_PRODUCT_SERVICE_TOKEN)
		private readonly items: Pick<ExportedProductService, 'getProduct'> & Partial<Pick<ExportedProductService, 'setInstallationPeriod'>>,
		/** Unit custody stayed in inventory when the product master moved (ADR-0026). */
		@inject(SERIAL_UNIT_SERVICE_TOKEN)
		private readonly units: Pick<SerialUnitService, 'inStockSerials' | 'sellUnits' | 'averageCostOf'>,
		@inject(SALE_NUMBERING_SERVICE_TOKEN)
		private readonly numbering: Pick<SaleNumberingService, 'next'>,
		@inject(TRANSACTION_RUNNER_TOKEN)
		private readonly transactions: ITransactionRunner,
		@inject(WAREHOUSE_SERVICE_TOKEN)
		private readonly warehouses: Pick<WarehouseService, 'paginate' | 'getWarehouse'>,
		/** ERP-0044: shipped delivery notes are recorded in the registry. */
		@inject(DOCUMENT_SERVICE_TOKEN)
		private readonly documents: Pick<DocumentService, 'register' | 'voidBySource'>,
		/** ERP-0137: shipping posts COGS at the moving-average cost. */
		@inject(POSTING_SERVICE_TOKEN)
		private readonly posting?: Pick<PostingService, 'postBusinessEvent'>,
		/** ERP-0137: an order with a live project books project COGS with `project_id`. */
		@inject(PROJECT_LOOKUP_SERVICE_TOKEN)
		private readonly projects?: Pick<ProjectLookupService, 'liveProjectOfOrder'>,
	) {}

	list(query: TDeliveryNoteListQuery): Promise<TPaginationResult<TDeliveryNoteRow>> {
		return this.notes.paginate(query);
	}

	async get(id: string): Promise<TDeliveryNoteDetail> {
		const note = await this.notes.findById(id);
		if (!note) throw new DeliveryNoteNotFoundError();
		const [items, warehouse, project] = await Promise.all([
			this.notes.findItems(id),
			note.warehouseId ? this.warehouses.getWarehouse(note.warehouseId).catch(() => null) : Promise.resolve(null),
			this.projects ? this.projects.liveProjectOfOrder(note.orderId) : Promise.resolve(null),
		]);
		const bin = warehouse?.storages.find((storage) => storage.id === note.binId) ?? null;
		return {
			...note,
			items,
			warehouse: warehouse ? { code: warehouse.code, name: warehouse.name } : null,
			bin: bin ? { code: bin.code, name: bin.name } : null,
			project: project ? { id: project.id, code: project.code, stage: project.stage, kind: project.kind } : null,
		};
	}

	/** Active warehouses with their active storages, for the delivery form. */
	async shippingWarehouses(): Promise<TShippingWarehouse[]> {
		const page = await this.warehouses.paginate({ page: 1, limit: 100, isActive: true });
		return Promise.all(
			page.data.map(async (warehouse) => {
				const detail = await this.warehouses.getWarehouse(warehouse.id);
				return {
					id: warehouse.id,
					code: warehouse.code,
					name: warehouse.name,
					storages: detail.storages
						.filter((storage) => storage.isActive && !storage.deletedAt)
						.map((storage) => ({ id: storage.id, code: storage.code, name: storage.name })),
				};
			}),
		);
	}

	/** Serials of the in-stock units of a catalog item in a warehouse (to pick from). */
	inStockSerials(itemType: 'product' | 'component', itemId: string, warehouseId: string): Promise<string[]> {
		return this.units.inStockSerials(itemId, warehouseId, itemType);
	}

	/** Confirmed and in-progress orders with something left to deliver. */
	async deliverableOrders(search?: string): Promise<TDeliverableOrder[]> {
		const pages = await Promise.all(
			(['confirmed', 'in_progress'] as const).map((status) =>
				this.orders.paginate({ page: 1, limit: 50, status, search, sort: 'createdAt', order: 'desc' }),
			),
		);
		const result = await Promise.all(
			pages
				.flatMap((page) => page.data)
				.map(async (order) => {
					const lines = await this.orders.findItems(order.id);
					const items = await Promise.all(
						lines.map(async (line) => {
							const item = line.itemId ? await this.items.getProduct(line.itemId).catch(() => null) : null;
							return {
								id: line.id,
								itemType: line.itemType,
								itemId: line.itemId,
								sku: line.sku,
								name: line.name,
								unit: line.unit,
								quantity: line.quantity,
								quantityDelivered: line.quantityDelivered,
								unitPrice: line.unitPrice,
								openQuantity: open(line),
								isSerialized: item?.isSerialized ?? false,
								isStockTracked: item?.isStockTracked ?? false,
							};
						}),
					);
					const snapshot = order.customerSnapshot;
					return {
						id: order.id,
						code: order.code,
						title: order.title,
						status: order.status,
						orderDate: order.orderDate,
						attention: order.attention,
						customerName: snapshot.name,
						customerAddress: [snapshot.addressLine, snapshot.postalCode].filter(Boolean).join(' ') || null,
						customerContact: [snapshot.phone, snapshot.email].filter(Boolean).join(' / ') || null,
						items,
					};
				}),
		);
		return result.filter((order) => order.items.some((item) => quantityToMilli(item.openQuantity) > 0n));
	}

	/**
	 * Prepares (and numbers) a delivery note against an order.
	 *
	 * @throws {DeliveryNoteOrderNotDeliverableError} The order is not confirmed / in progress
	 * @throws {DeliveryNoteLineError} A line is unknown, over the open quantity, or
	 * misses its serials (or they are not in stock in the warehouse)
	 * @throws {DeliveryNoteBinError} The storage is not one of the warehouse's
	 */
	async create(actorUserId: string, body: TCreateDeliveryNote): Promise<TDeliveryNoteDetail> {
		const order = await this.orders.findById(body.orderId);
		if (!order || (order.status !== 'confirmed' && order.status !== 'in_progress')) {
			throw new DeliveryNoteOrderNotDeliverableError();
		}
		await this.stock.resolveScope(body.warehouseId);
		if (body.binId) {
			const warehouse = await this.warehouses.getWarehouse(body.warehouseId);
			if (!warehouse.storages.some((storage) => storage.id === body.binId && storage.isActive)) {
				throw new DeliveryNoteBinError();
			}
		}
		const orderItems = new Map((await this.orders.findItems(order.id)).map((item) => [item.id, item]));

		const lines = await Promise.all(
			body.lines.map(async (line, index) => {
				const orderItem = orderItems.get(line.orderItemId);
				if (!orderItem) throw new DeliveryNoteLineError('unknown', index + 1);
				if (quantityToMilli(line.quantity) > quantityToMilli(open(orderItem))) {
					throw new DeliveryNoteLineError('over', index + 1);
				}
				const item = orderItem.itemId ? await this.items.getProduct(orderItem.itemId).catch(() => null) : null;
				const serials = line.serialNumbers ?? [];
				if (item?.isSerialized) {
					const units = Number(line.quantity);
					if (!Number.isInteger(units) || serials.length !== units || new Set(serials).size !== serials.length) {
						throw new DeliveryNoteLineError('serials', index + 1);
					}
					const available = new Set(await this.units.inStockSerials(item.id, body.warehouseId));
					if (serials.some((serial) => !available.has(serial))) throw new DeliveryNoteLineError('notInStock', index + 1);
				}
				return { line, orderItem, serials: item?.isSerialized ? serials : [] };
			}),
		);

		const deliveryDate = body.deliveryDate ?? businessDateOf();
		const snapshot = order.customerSnapshot;

		const created = await this.transactions.run(async (tx) => {
			// P7-5 (T-1): numbered inside the delivery's transaction (no gap).
			const code = await this.numbering.next('delivery_note', { date: noon(deliveryDate), tx });
			const allocation = await this.orders.allocateDelivery(
				order.id,
				lines.map(({ line }) => ({ orderItemId: line.orderItemId, quantity: line.quantity })),
				{},
				tx,
			);
			if (!allocation.ok) {
				if (allocation.reason === 'overDelivered') throw new DeliveryNoteLineError('over', allocation.line ?? 1);
				throw new DeliveryNoteOrderNotDeliverableError();
			}
			const { note } = await this.notes.create(
				{
					code,
					orderId: order.id,
					warehouseId: body.warehouseId,
					binId: body.binId ?? null,
					deliveryDate,
					projectName: body.projectName ?? order.title,
					projectLocation: body.projectLocation,
					recipientName: body.recipientName ?? snapshot.name,
					recipientAddress: body.recipientAddress ?? ([snapshot.addressLine, snapshot.postalCode].filter(Boolean).join(' ') || null),
					recipientPic: body.recipientPic ?? order.attention,
					recipientContact: body.recipientContact ?? ([snapshot.phone, snapshot.email].filter(Boolean).join(' / ') || null),
					driverName: body.driverName,
					vehicleNumber: body.vehicleNumber,
					notes: body.notes,
					createdBy: actorUserId,
				},
				lines.map(({ line, orderItem, serials }, index) => ({
					orderItemId: orderItem.id,
					itemType: orderItem.itemType,
					itemId: orderItem.itemId,
					sku: orderItem.sku,
					name: orderItem.name,
					unit: orderItem.unit,
					quantity: line.quantity,
					unitPrice: orderItem.unitPrice,
					serialNumbers: serials.length ? serials : null,
					remarks: line.remarks,
					sortOrder: index,
				})),
				tx,
			);
			return note;
		});
		return this.get(created.id);
	}

	/**
	 * Ships a prepared note: stock out at the moving average, serial units
	 * sold, order in progress.
	 *
	 * @throws {DeliveryNoteStateError} The note is not prepared
	 * @throws {InsufficientStockError} Not enough stock in the warehouse (from inventory)
	 * @throws {DeliveryNoteLineError} A serial is no longer in stock there
	 */
	async ship(actor: { userId: string; organizationId: string }, id: string): Promise<TDeliveryNoteDetail> {
		const note = await this.notes.findById(id);
		if (!note) throw new DeliveryNoteNotFoundError();
		if (note.status !== 'prepared') throw new DeliveryNoteStateError('ship');
		// ADR-0014: the database no longer guarantees a warehouse; shipping needs one.
		const warehouseId = note.warehouseId;
		if (!warehouseId) throw new DeliveryNoteWarehouseRequiredError();
		const lines = await this.notes.findItems(id);
		const kinds = await Promise.all(
			lines.map(async (line) => (line.itemId ? await this.items.getProduct(line.itemId).catch(() => null) : null)),
		);
		const occurredAt = noon(note.deliveryDate);
		const project = this.projects ? await this.projects.liveProjectOfOrder(note.orderId) : null;

		await this.transactions.run(async (tx) => {
			const cogs: Array<{ itemType: string; itemId: string; value: number }> = [];
			/** BE-3-5: product units this note delivers (late delivery takes the project's period). */
			const deliveredUnitIds: string[] = [];
			const shipped = await this.notes.markShipped(id, actor.userId, tx);
			if (!shipped) throw new DeliveryNoteStateError('ship');
			for (const [index, line] of lines.entries()) {
				const item = kinds[index];
				if (!item) continue;
				let movementId: string | null = null;
				// Stock moves for stock-tracked items; serial units are sold for
				// serialized ones (the two flags are independent in the master).
				if (item.isStockTracked) {
					const posted = await this.stock.postMovement(
						{
							actorOrganizationId: actor.organizationId,
							warehouseId,
							binId: note.binId,
							itemId: item.id,
							itemType: item.productKind as 'product' | 'component' | 'material',
							movementType: 'issue',
							quantity: line.quantity,
							// Specific identification: a unit issue is valued at the units it takes.
							unitCost: item.isSerialized ? await this.units.averageCostOf(item.id, line.serialNumbers ?? []) : undefined,
							occurredAt,
							referenceType: 'delivery_note',
							referenceId: note.id,
							createdBy: actor.userId,
							notes: `${note.code} · ${note.orderCode}`,
						},
						tx,
					);
					movementId = posted.movement.id;
					if (!item.isSerialized) {
						await this.notes.setLineIssue(line.id, { movementId, unitCost: posted.movement.unitCost ?? 0 }, tx);
						cogs.push({ itemType: item.productKind, itemId: item.id, value: inventoryValue(line.quantity, posted.movement.unitCost) });
					}
				}
				if (item.isSerialized && line.serialNumbers?.length) {
					// B-30 (KF-P2): without a live project the product's standard
					// warranty runs from the delivery date (a project's certificate
					// covers project sales instead).
					const warrantyExpiresOn =
						!project && item.warrantyMonths ? warrantyEndDate(note.deliveryDate, item.warrantyMonths) : null;
					const { missing, units } = await this.units.sellUnits(
						item.id,
						line.serialNumbers,
						{ warehouseId, customerId: note.customerId, movementId, warrantyExpiresOn },
						tx,
					);
					if (missing.length > 0) throw new DeliveryNoteLineError('notInStock', index + 1);
					await this.notes.recordUnits(line.id, units, tx);
					deliveredUnitIds.push(...units.flatMap((unit) => (unit.productUnitId ? [unit.productUnitId] : [])));
					// Specific identification (owner decision 2026-12-07): COGS is the
					// cost of the units that left.
					if (movementId) {
						await this.notes.setLineIssue(line.id, { movementId, unitCost: SerialUnitService.averageCost(units) }, tx);
						cogs.push({ itemType: item.productKind, itemId: item.id, value: SerialUnitService.totalCost(units) });
					}
				}
			}
			// ERP-0137 (grill Q26): Dr COGS (project COGS for a project order) /
			// Cr inventory at the moving-average cost of the issue movements.
			const total = cogs.reduce((sum, line) => sum + line.value, 0);
			if (this.posting && total > 0) {
				const role = project ? 'project_cogs' : 'cogs';
				await this.posting.postBusinessEvent(tx, {
					organizationId: actor.organizationId,
					entryDate: note.deliveryDate,
					sourceModule: 'sale',
					sourceType: 'delivery_note',
					sourceId: note.id,
					idempotencyKey: `delivery_note:${note.id}`,
					eventType: 'sale.delivery_shipped',
					description: `Delivery note ${note.code}`,
					lines: [
						...cogs
							.filter((line) => line.value > 0)
							.map((line) => ({
								role,
								debit: line.value,
								credit: 0,
								itemType: line.itemType,
								itemId: line.itemId,
								projectId: project?.id ?? null,
								// ERP-0150: the customer dimension for profitability.
								partyType: 'customer',
								partyId: note.customerId,
							})),
						...cogs
							.filter((line) => line.value > 0)
							.map((line) => ({ role: 'inventory', debit: 0, credit: line.value, itemType: line.itemType, itemId: line.itemId })),
					],
				});
			}
			// BE-3-5: a delivery of an order whose project already has an
			// installation period gives it to the delivered units (empty values only).
			if (project && (project.installationStartedAt || project.installationFinishedAt) && deliveredUnitIds.length > 0) {
				await this.items.setInstallationPeriod?.(
					deliveredUnitIds,
					{ startedAt: project.installationStartedAt ?? null, finishedAt: project.installationFinishedAt ?? null },
					null,
					tx,
				);
			}
			await this.orders.markInProgress(note.orderId, actor.userId, `delivery note ${note.code} shipped`, tx);
			// ERP-0044: the surat jalan is registered once it actually ships,
			// inside the same transaction as the stock movement.
			await this.documents.register(
				{
					code: note.code,
					title: `Surat Jalan - ${note.customerName}`,
					documentType: 'delivery_note',
					module: 'sale',
					sourceType: 'delivery_note',
					sourceId: note.id,
					organizationId: null,
					issuedOn: note.deliveryDate,
					issuedByUserId: actor.userId,
				},
				tx,
			);
		});
		return this.get(id);
	}

	/** Records who received a shipped note. */
	async deliver(id: string, body: TDeliverDeliveryNote): Promise<TDeliveryNoteDetail> {
		const note = await this.notes.findById(id);
		if (!note) throw new DeliveryNoteNotFoundError();
		const delivered = await this.notes.markDelivered(id, {
			receiverName: body.receiverName,
			receivedAt: body.receivedAt ?? new Date(),
		});
		if (!delivered) throw new DeliveryNoteStateError('deliver');
		return this.get(id);
	}

	/** Cancels a prepared note and gives its quantities back to the order. */
	async cancel(actorUserId: string, id: string, reason: string): Promise<TDeliveryNoteDetail> {
		const note = await this.notes.findById(id);
		if (!note) throw new DeliveryNoteNotFoundError();
		const lines = await this.notes.findItems(id);
		await this.transactions.run(async (tx) => {
			const cancelled = await this.notes.cancel(id, actorUserId, reason, tx);
			if (!cancelled) throw new DeliveryNoteStateError('cancel');
			await this.orders.allocateDelivery(
				note.orderId,
				lines.map((line) => ({ orderItemId: line.orderItemId, quantity: line.quantity })),
				{ release: true },
				tx,
			);
			// ERP-0044: a cancelled surat jalan is a dead document.
			await this.documents.voidBySource('sale', 'delivery_note', id, tx);
		});
		return this.get(id);
	}
}
