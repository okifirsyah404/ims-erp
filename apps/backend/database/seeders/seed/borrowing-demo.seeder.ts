/**
 * Borrowing demo data (dev only): M06-1 borrowable unit list and M06-2 (K1)
 * self-approval.
 *
 * @remarks
 * - PJM-SEED-001, `approved`, not issued yet, for AST-SEED-002 (borrower Fahri,
 *   approved by Agus). The unit keeps `status = 'ready'` until issue, so the
 *   list must hide it: M06-1 UAT step 2. AST-SEED-001 (`borrowed`) proves the
 *   other half.
 * - AST-SEED-004 is placed on shelf B1 of the organization warehouse, so the
 *   list shows a `warehouse / storage` location: M06-1 UAT step 1.
 * - PJM-SEED-002, `requested` by Agus (project manager) for AST-SEED-005:
 *   Agus pressing Approve is refused (M06-2 UAT step 1).
 * - PJM-SEED-003, `requested` by Aqim (owner) for AST-SEED-006: Aqim approves
 *   it and the Audit Log shows "approved by its creator" (M06-2 UAT step 2).
 *   Requested units stay on the borrowable list (the approver decides).
 *
 * Idempotent: each request is anchored on its demo code (outside the numbering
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
	shelvedItemCode: 'AST-SEED-004',
	warehouseCode: 'WH-MAIN',
	storageCode: 'B1',
} as const;

/** One demo request; `approverEmail` set means it is already approved. */
type TDemoRequest = {
	code: string;
	itemCode: string;
	borrowerEmail: string;
	requesterEmail: string;
	approverEmail: string | null;
	notes: string;
};

const DEMO_REQUESTS: readonly TDemoRequest[] = [
	{
		code: 'PJM-SEED-001',
		itemCode: 'AST-SEED-002',
		borrowerEmail: 'fahri.seed@example.com',
		requesterEmail: 'fahri.seed@example.com',
		approverEmail: 'agus.seed@example.com',
		notes: 'Demo M06-1: disetujui, belum diserahkan',
	},
	{
		code: 'PJM-SEED-002',
		itemCode: 'AST-SEED-005',
		borrowerEmail: 'agus.seed@example.com',
		requesterEmail: 'agus.seed@example.com',
		approverEmail: null,
		notes: 'Demo M06-2: diajukan Agus (PM); Agus tidak boleh menyetujui sendiri',
	},
	{
		code: 'PJM-SEED-003',
		itemCode: 'AST-SEED-006',
		borrowerEmail: 'aqim.seed@example.com',
		requesterEmail: 'aqim.seed@example.com',
		approverEmail: null,
		notes: 'Demo M06-2: diajukan Aqim (Pemilik); boleh disetujui sendiri, tercatat di Log Audit',
	},
];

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
	let inserted = 0;
	for (const spec of DEMO_REQUESTS) inserted += await ensureRequest(organization.id, spec);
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


/**
 * Inserts one demo request, `approved` when the spec names an approver and
 * `requested` otherwise. Returns 1 when inserted, 0 when it exists or a
 * prerequisite (ready placed unit, seed person) is missing.
 */
async function ensureRequest(organizationId: string, spec: TDemoRequest): Promise<number> {
	const [existing] = await drizzleDB
		.select({ id: borrowingRequests.id })
		.from(borrowingRequests)
		.where(
			and(
				eq(borrowingRequests.organizationId, organizationId),
				eq(borrowingRequests.code, spec.code),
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
				eq(items.code, spec.itemCode),
				isNull(items.deletedAt),
			),
		)
		.limit(1);
	const borrower = await findUserId(spec.borrowerEmail);
	const requester = await findUserId(spec.requesterEmail);
	const approver = spec.approverEmail ? await findUserId(spec.approverEmail) : null;
	if (
		!unit ||
		unit.status !== 'ready' ||
		!unit.warehouseId ||
		!borrower ||
		!requester ||
		(spec.approverEmail && !approver)
	) {
		logger.info({ code: spec.code }, 'Borrowing demo request skipped: the unit is not ready or a seed person is missing');
		return 0;
	}

	const now = Date.now();
	const requestedAt = new Date(now - 2 * DAY_MS);
	const approvedAt = approver ? new Date(now - DAY_MS) : null;
	const dueAt = new Date(now + 7 * DAY_MS);
	await drizzleDB.transaction(async (tx) => {
		const [request] = await tx
			.insert(borrowingRequests)
			.values({
				organizationId,
				code: spec.code,
				status: approver ? 'approved' : 'requested',
				purpose: 'internal_use',
				borrowerType: 'user',
				borrowerUserId: borrower,
				requestedBy: requester,
				requestedAt,
				approvedBy: approver,
				approvedAt,
				dueAt,
				notes: spec.notes,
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
				actorUserId: requester,
				occurredAt: requestedAt,
				note: null,
			},
			...(approver && approvedAt
				? [
						{
							borrowingRequestId: request!.id,
							eventType: 'approved' as const,
							actorUserId: approver,
							occurredAt: approvedAt,
							note: null,
						},
					]
				: []),
		]);
	});
	return 1;
}

async function findUserId(email: string): Promise<string | null> {
	const [row] = await drizzleDB.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
	return row?.id ?? null;
}