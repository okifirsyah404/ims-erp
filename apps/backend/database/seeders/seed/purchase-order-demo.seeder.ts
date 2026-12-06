import { rupiah } from '@ims-erp/common/money';
import { and, eq, isNull, ne, or } from 'drizzle-orm';
import pino from 'pino';
import { drizzleDB } from '../../../drizzle/db';
import { componentModels } from '../../../drizzle/schemas/inventory.schema';
import { purchaseOrderItems, purchaseOrders } from '../../../drizzle/schemas/procurement.schema';
import { supplierCompanies } from '../../../drizzle/schemas/supplier.schema';
import { isProductionEnv } from '../../../config/providers/env';

const logger = pino({
	timestamp: false,
	formatters: {
		level: (label) => ({ level: label }),
	},
});

/**
 * An approved purchase order for the PH-PO screens (FU6): a new PO line for
 * the same item starts at this "last purchase price" instead of the item's
 * master purchase price. The code is demo-only (outside the numbering series)
 * and is the anchor. Amounts are integer IDR minor units (ADR-0002).
 */
const DEMO = {
	code: 'DEMO/PO/PHPO/0001',
	subject: 'Demo: harga beli terakhir (PH-PO)',
	supplierCode: 'HIT',
	sku: 'CMP-PSU-12V',
	quantity: '10.000',
	unitPrice: rupiah(200_000),
} as const;

/** Jakarta business date `days` from today. */
function businessDate(days: number): string {
	return new Date(Date.now() + 7 * 3_600_000 + days * 86_400_000).toISOString().slice(0, 10);
}

/** Dev only; idempotent on the demo code; skipped when the supplier or the item is missing. */
export async function seedPurchaseOrderDemo(): Promise<void> {
	if (isProductionEnv()) {
		logger.info('Purchase order demo skipped in production');
		return;
	}
	const [existing] = await drizzleDB
		.select({ id: purchaseOrders.id })
		.from(purchaseOrders)
		.where(and(eq(purchaseOrders.code, DEMO.code), isNull(purchaseOrders.deletedAt)))
		.limit(1);
	if (existing) {
		await correctDemoAmounts(existing.id);
		logger.info({ inserted: 0 }, 'Purchase order demo seeded');
		return;
	}
	const [supplier] = await drizzleDB
		.select({ id: supplierCompanies.id, code: supplierCompanies.code, name: supplierCompanies.name })
		.from(supplierCompanies)
		.where(and(eq(supplierCompanies.code, DEMO.supplierCode), isNull(supplierCompanies.deletedAt)))
		.limit(1);
	// ERP-0292: the demo item is a component model (ADR-0036).
	const product = await drizzleDB
		.select({ id: componentModels.id, sku: componentModels.sku, name: componentModels.name, unit: componentModels.unitLabel })
		.from(componentModels)
		.where(and(eq(componentModels.sku, DEMO.sku), isNull(componentModels.deletedAt)))
		.limit(1)
		.then(([row]) => (row ? { ...row, kind: 'component' as const } : undefined));
	if (!supplier || !product) {
		logger.info('Purchase order demo skipped: the demo supplier or item is missing');
		return;
	}
	const lineTotal = Math.round(Number(DEMO.quantity) * DEMO.unitPrice);
	const now = new Date();
	const [order] = await drizzleDB
		.insert(purchaseOrders)
		.values({
			code: DEMO.code,
			supplierCompanyId: supplier.id,
			supplierSnapshot: {
				code: supplier.code,
				name: supplier.name,
				address: null,
				taxId: null,
				phone: null,
				email: null,
				picName: null,
				picTitle: null,
				picPhone: null,
				picEmail: null,
			},
			category: 'hardware',
			subject: DEMO.subject,
			status: 'approved',
			orderDate: businessDate(-10),
			vatMode: 'none',
			vatRateBps: 0,
			subtotal: lineTotal,
			taxTotal: 0,
			grandTotal: lineTotal,
			currencyCode: 'IDR',
			approvedAt: now,
			createdAt: now,
			updatedAt: now,
		})
		.returning({ id: purchaseOrders.id });
	await drizzleDB.insert(purchaseOrderItems).values({
		purchaseOrderId: order!.id,
		productId: product.id,
		// ERP-0291: the catalog item pair names the same id (ADR-0036).
		itemType: product.kind,
		itemId: product.id,
		sku: product.sku,
		name: product.name,
		unit: product.unit,
		quantity: DEMO.quantity,
		unitPrice: DEMO.unitPrice,
		lineTotal,
		createdAt: now,
		updatedAt: now,
	});
	logger.info({ inserted: 1 }, 'Purchase order demo seeded');
}

/**
 * M06-3: a demo order seeded before the fix holds the rupiah figure as sen.
 * The seed amounts always win on this dev row; once correct, nothing changes.
 */
async function correctDemoAmounts(orderId: string): Promise<void> {
	const lineTotal = Math.round(Number(DEMO.quantity) * DEMO.unitPrice);
	await drizzleDB
		.update(purchaseOrders)
		.set({ subtotal: lineTotal, grandTotal: lineTotal, updatedAt: new Date() })
		.where(
			and(
				eq(purchaseOrders.id, orderId),
				or(ne(purchaseOrders.subtotal, lineTotal), ne(purchaseOrders.grandTotal, lineTotal)),
			),
		);
	await drizzleDB
		.update(purchaseOrderItems)
		.set({ unitPrice: DEMO.unitPrice, lineTotal, updatedAt: new Date() })
		.where(
			and(
				eq(purchaseOrderItems.purchaseOrderId, orderId),
				eq(purchaseOrderItems.sku, DEMO.sku),
				or(ne(purchaseOrderItems.unitPrice, DEMO.unitPrice), ne(purchaseOrderItems.lineTotal, lineTotal)),
			),
		);
}
