import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import pino from 'pino';
import { drizzleDB } from '../../../drizzle/db';
import { customers } from '../../../drizzle/schemas/customer.schema';
import { projects } from '../../../drizzle/schemas/project.schema';
import { tasks } from '../../../drizzle/schemas/task.schema';
import { orderItems, orders, quotationItems, quotationSections, quotations } from '../../../drizzle/schemas/sale.schema';
import { isProductionEnv } from '../../../config/providers/env';
import { DEMO_DEALS, DEMO_TASKS, demoTotals, VAT_BPS } from './project-per-order-demo.data';

const logger = pino({
	timestamp: false,
	formatters: {
		level: (label) => ({ level: label }),
	},
});

/** Jakarta business date `days` from today. */
function businessDate(days: number): string {
	return new Date(Date.now() + 7 * 3_600_000 + days * 86_400_000).toISOString().slice(0, 10);
}

/**
 * Every sale is a project (BE-3-6): seeds two orders that created their
 * projects (one with installation, one without) and one renewal order that
 * joined the first project, raising its contract value.
 *
 * @remarks
 * - Dev only; idempotent on the demo quotation codes (a second run inserts 0).
 * - Skipped until an active customer exists (no customer is seeded, ERP-0114).
 * - Each deal commits in one transaction: SPH, order, project, link.
 */
export async function seedProjectPerOrderDemo(): Promise<void> {
	if (isProductionEnv()) {
		logger.info('Project per order demo skipped in production');
		return;
	}
	const existing = await drizzleDB
		.select({ code: quotations.code })
		.from(quotations)
		.where(and(inArray(quotations.code, DEMO_DEALS.map((deal) => deal.quotationCode)), isNull(quotations.deletedAt)));
	const seeded = new Set(existing.map((row) => row.code));
	if (seeded.size === DEMO_DEALS.length) {
		logger.info({ inserted: 0 }, 'Project per order demo already seeded');
		return;
	}
	const [customer] = await drizzleDB
		.select({ id: customers.id, code: customers.code, name: customers.name, type: customers.customerType, phone: customers.phone })
		.from(customers)
		.where(and(eq(customers.status, 'active'), isNull(customers.deletedAt)))
		.orderBy(asc(customers.createdAt))
		.limit(1);
	if (!customer) {
		logger.info('Project per order demo skipped: no active customer yet');
		return;
	}
	const snapshot = {
		code: customer.code,
		name: customer.name,
		type: customer.type,
		email: null,
		phone: customer.phone,
		whatsapp: customer.phone,
		taxId: null,
		addressLine: null,
		postalCode: null,
	} as never;

	let inserted = 0;
	for (const [index, deal] of DEMO_DEALS.entries()) {
		if (seeded.has(deal.quotationCode)) continue;
		const { tax, grand } = demoTotals(deal.base);
		const orderDate = businessDate(-30 + index * 10);
		await drizzleDB.transaction(async (tx) => {
			const now = new Date();
			const joined = deal.joins
				? ((await tx.select().from(projects).where(and(eq(projects.code, deal.joins), isNull(projects.deletedAt))).limit(1))[0] ?? null)
				: null;
			if (deal.joins && !joined) throw new Error(`Demo deal ${deal.orderCode} joins ${deal.joins}, which is not seeded`);
			const [quotation] = await tx
				.insert(quotations)
				.values({
					code: deal.quotationCode,
					baseCode: deal.quotationCode,
					title: deal.title,
					customerId: customer.id,
					customerSnapshot: snapshot,
					projectKind: deal.kind,
					projectId: joined?.id ?? null,
					status: 'won',
					quotationDate: orderDate,
					validUntil: businessDate(-30 + index * 10 + 14),
					vatEnabled: true,
					vatRateBps: VAT_BPS,
					subtotal: deal.base,
					discountTotal: 0,
					taxTotal: tax,
					grandTotal: grand,
					closedAt: now,
					createdAt: now,
					updatedAt: now,
				})
				.returning({ id: quotations.id });
			// DB-11-1: one untitled section holds the single line.
			const [section] = await tx
				.insert(quotationSections)
				.values({ quotationId: quotation!.id, title: '', sortOrder: 0, createdAt: now, updatedAt: now })
				.returning({ id: quotationSections.id });
			const [quotationLine] = await tx
				.insert(quotationItems)
				.values({ quotationId: quotation!.id, sectionId: section!.id, name: deal.line, unit: 'paket', quantity: '1', unitPrice: deal.base, discountAmount: 0, lineTotal: deal.base, createdAt: now, updatedAt: now })
				.returning({ id: quotationItems.id });
			const [order] = await tx
				.insert(orders)
				.values({
					code: deal.orderCode,
					quotationId: quotation!.id,
					quotationCode: deal.quotationCode,
					customerId: customer.id,
					customerSnapshot: snapshot,
					projectKind: deal.kind,
					title: deal.title,
					status: 'confirmed',
					orderDate,
					vatEnabled: true,
					vatRateBps: VAT_BPS,
					subtotal: deal.base,
					discountTotal: 0,
					taxTotal: tax,
					grandTotal: grand,
					createdAt: now,
					updatedAt: now,
				})
				.returning({ id: orders.id });
			await tx.insert(orderItems).values({
				orderId: order!.id,
				quotationItemId: quotationLine!.id,
				name: deal.line,
				sectionTitle: '',
				unit: 'paket',
				quantity: '1',
				unitPrice: deal.base,
				discountAmount: 0,
				lineTotal: deal.base,
				createdAt: now,
				updatedAt: now,
			});
			let projectId: string;
			if (joined) {
				// A renewal joins: the contract value grows by its total.
				await tx
					.update(projects)
					.set({ contractValue: joined.contractValue + grand, updatedAt: now })
					.where(eq(projects.id, joined.id));
				projectId = joined.id;
			} else {
				const [project] = await tx
					.insert(projects)
					.values({
						code: deal.projectCode!,
						orderId: order!.id,
						orderCode: deal.orderCode,
						quotationCode: deal.quotationCode,
						customerId: customer.id,
						customerName: customer.name,
						title: deal.title,
						contractValue: grand,
						kind: deal.kind,
						picUserId: null,
						stage: 'preparation',
						status: 'active',
						createdAt: now,
						updatedAt: now,
					})
					.returning({ id: projects.id });
				projectId = project!.id;
				await tx.insert(tasks).values(
					DEMO_TASKS[deal.kind].map((task, position) => ({ ...task, projectId, position, status: 'todo' as const, createdAt: now, updatedAt: now })),
				);
			}
			await tx.update(orders).set({ projectId, updatedAt: now }).where(eq(orders.id, order!.id));
		});
		inserted += 1;
	}
	logger.info({ inserted, customer: customer.code }, 'Project per order demo seeded');
}
