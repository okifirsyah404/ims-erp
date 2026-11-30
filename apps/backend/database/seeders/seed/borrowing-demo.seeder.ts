/**
 * M06-1 demo data for the borrowable unit list (dev only).
 *
 * @remarks
 * - One `approved` request, not issued yet, for AST-SEED-002 (borrower Fahri,
 *   approved by Agus). The unit keeps `status = 'ready'` until issue, so the
 *   list must hide it: UAT step 2. AST-SEED-001 (`borrowed`) proves the other
 *   half.
 * - AST-SEED-004 is placed on shelf B1 of the organization warehouse, so the
 *   list shows a `warehouse / storage` location: UAT step 1.
 *
 * Idempotent: the request is anchored on its demo code (outside the numbering
 * series), the shelf placement only fills an empty `storage_id`. A second run
 * inserts nothing.
 */
import { and, eq, isNull } from 'drizzle-orm';
import pino from 'pino';
import { isProductionEnv } from '../../../config/providers/env';
import { drizzleDB } from '../../../drizzle/db';
import { organizations, users } from '../../../drizzle/schemas/auth.schema';
import {
	borrowingItems,
	borrowingRequestEvents,
	borrowingRequests,
	items,
} from '../../../drizzle/schemas/inventory.schema';
import { warehouses, warehouseStorages } from '../../../drizzle/schemas/warehouse.schema';
import { SEED_ORGANIZATION_SLUG } from './organization.seeder';

const logger = pino({
	timestamp: false,
	formatters: {
		level: (label) => ({ level: label }),
	},
});

const DEMO = {
	requestCode: 'PJM-SEED-001',
	reservedItemCode: 'AST-SEED-002',
	shelvedItemCode: 'AST-SEED-004',
	warehouseCode: 'WH-MAIN',
	storageCode: 'B1',
	borrowerEmail: 'fahri.seed@example.com',
	approverEmail: 'agus.seed@example.com',
} as const;

const DAY_MS = 86_400_000;

/** Dev only; skipped when the organization, the units or the seed people are missing. */
export async function seedBorrowingDemo(): Promise<void> {
	if (isProductionEnv()) {
		logger.info('Borrowing demo skipped in production');
		return;
	}
	const [organization] = await drizzleDB
		.select({ id: organizations.id })
		.from(organizations)
		.where(eq(organizations.slug, SEED_ORGANIZATION_SLUG))
		.limit(1);
	if (!organization) {
		logger.info('Borrowing demo skipped: the seed organization is missing');
		return;
	}
	const shelved = await placeOnShelf(organization.id);
	const inserted = await ensureApprovedRequest(organization.id);
	logger.info({ inserted, shelved }, 'Borrowing demo seeded');
}

/** Puts AST-SEED-004 on shelf B1 when it has no storage yet. Returns 1 when it moved. */
async function placeOnShelf(organizationId: string): Promise<number> {
	const [storage] = await drizzleDB
		.select({ id: warehouseStorages.id, warehouseId: warehouseStorages.warehouseId })
		.from(warehouseStorages)
		.innerJoin(warehouses, eq(warehouses.id, warehouseStorages.warehouseId))
		.where(
			and(
				eq(warehouses.code, DEMO.warehouseCode),
				eq(warehouseStorages.code, DEMO.storageCode),
				isNull(warehouses.deletedAt),
				isNull(warehouseStorages.deletedAt),
			),
		)
		.limit(1);
	if (!storage) return 0;
	const moved = await drizzleDB
		.update(items)
		.set({ storageId: storage.id, updatedAt: new Date() })
		.where(
			and(
				eq(items.organizationId, organizationId),
				eq(items.code, DEMO.shelvedItemCode),
				eq(items.warehouseId, storage.warehouseId),
				isNull(items.storageId),
				isNull(items.deletedAt),
			),
		)
		.returning({ id: items.id });
	return moved.length;
}

/** Inserts the approved, not yet issued request. Returns 1 when inserted. */
async function ensureApprovedRequest(organizationId: string): Promise<number> {
	const [existing] = await drizzleDB
		.select({ id: borrowingRequests.id })
		.from(borrowingRequests)
		.where(
			and(
				eq(borrowingRequests.organizationId, organizationId),
				eq(borrowingRequests.code, DEMO.requestCode),
				isNull(borrowingRequests.deletedAt),
			),
		)
		.limit(1);
	if (existing) return 0;

	const [unit] = await drizzleDB
		.select({ id: items.id, warehouseId: items.warehouseId, storageId: items.storageId, status: items.status })
		.from(items)
		.where(
			and(
				eq(items.organizationId, organizationId),
				eq(items.code, DEMO.reservedItemCode),
				isNull(items.deletedAt),
			),
		)
		.limit(1);
	const [borrower] = await drizzleDB
		.select({ id: users.id })
		.from(users)
		.where(eq(users.email, DEMO.borrowerEmail))
		.limit(1);
	const [approver] = await drizzleDB
		.select({ id: users.id })
		.from(users)
		.where(eq(users.email, DEMO.approverEmail))
		.limit(1);
	if (!unit || unit.status !== 'ready' || !unit.warehouseId || !borrower || !approver) {
		logger.info('Borrowing demo request skipped: the unit is not ready or a seed person is missing');
		return 0;
	}

	const now = Date.now();
	const requestedAt = new Date(now - 2 * DAY_MS);
	const approvedAt = new Date(now - DAY_MS);
	const dueAt = new Date(now + 7 * DAY_MS);
	await drizzleDB.transaction(async (tx) => {
		const [request] = await tx
			.insert(borrowingRequests)
			.values({
				organizationId,
				code: DEMO.requestCode,
				status: 'approved',
				purpose: 'internal_use',
				borrowerType: 'user',
				borrowerUserId: borrower.id,
				requestedBy: borrower.id,
				requestedAt,
				approvedBy: approver.id,
				approvedAt,
				dueAt,
				notes: 'Demo M06-1: disetujui, belum diserahkan',
				createdAt: requestedAt,
			})
			.returning({ id: borrowingRequests.id });
		await tx.insert(borrowingItems).values({
			organizationId,
			borrowingRequestId: request!.id,
			borrowingId: null,
			itemId: unit.id,
			originWarehouseId: unit.warehouseId,
			originStorageId: unit.storageId,
			dueAt,
			createdAt: requestedAt,
		});
		await tx.insert(borrowingRequestEvents).values([
			{
				borrowingRequestId: request!.id,
				eventType: 'requested',
				actorUserId: borrower.id,
				occurredAt: requestedAt,
				note: null,
			},
			{
				borrowingRequestId: request!.id,
				eventType: 'approved',
				actorUserId: approver.id,
				occurredAt: approvedAt,
				note: null,
			},
		]);
	});
	return 1;
}
