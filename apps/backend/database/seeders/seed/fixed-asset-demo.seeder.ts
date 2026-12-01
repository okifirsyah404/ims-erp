import { and, eq, isNull } from 'drizzle-orm';
import pino from 'pino';
import { drizzleDB } from '../../../drizzle/db';
import { organizations, users } from '../../../drizzle/schemas/auth.schema';
import { fixedAssetBooks } from '../../../drizzle/schemas/finance.schema';
import { items } from '../../../drizzle/schemas/inventory.schema';
import { isProductionEnv } from '../../../config/providers/env';
import { drizzleTransactionRunner } from '../../../src/providers/database/transaction-runner';
import { AccountingPeriodRepository } from '../../../src/app/finance/repositories/accounting-period.repository';
import { ChartOfAccountRepository } from '../../../src/app/finance/repositories/chart-of-account.repository';
import { FinanceCodeNumberingRepository } from '../../../src/app/finance/repositories/code-numbering.repository';
import { CostCenterRepository } from '../../../src/app/finance/repositories/cost-center.repository';
import { DepreciationRepository } from '../../../src/app/finance/repositories/depreciation.repository';
import { FixedAssetBookRepository } from '../../../src/app/finance/repositories/fixed-asset.repository';
import { JournalRepository } from '../../../src/app/finance/repositories/journal.repository';
import { PostingRuleRepository } from '../../../src/app/finance/repositories/posting-rule.repository';
import { FinanceNumberingService } from '../../../src/app/finance/services/finance-numbering.service';
import { FixedAssetService } from '../../../src/app/finance/services/fixed-asset.service';
import { PostingRuleService } from '../../../src/app/finance/services/posting-rule.service';
import { PostingService } from '../../../src/app/finance/services/posting.service';
import { ItemRepository } from '../../../src/app/inventory/repositories/item.repository';
import { SEED_ORGANIZATION_SLUG } from './organization.seeder';

const logger = pino({
	timestamp: false,
	formatters: {
		level: (label) => ({ level: label }),
	},
});

/**
 * The capitalized demo asset (M06-14). November 2026 is the open demo month
 * (`accounting-period-demo`); October is locked, so the date sits in November.
 */
const DEMO = {
	itemCode: 'AST-SEED-006',
	capitalizedOn: '2026-11-01',
	actorEmail: 'aqim.seed@example.com',
} as const;

/**
 * One fixed-asset book with its capitalization journal (M06-14, A-10).
 *
 * @remarks
 * - Dev only. Runs after `seedChartOfAccounts` (posting rules, including
 *   `capitalization_counterpart`) and `seedAccountingPeriodDemo` (open
 *   November 2026).
 * - The seeder runs outside the DI container, so the posting chain is wired
 *   by hand over `drizzleDB`; the journal goes through `PostingService`
 *   like any other posting, so the ledger stays balanced and the period
 *   check applies.
 * - Idempotent: anchored on the live book of the item; the posting
 *   idempotency key `fixed_asset_capitalization:<item>` also replays.
 * - No depreciation entry is seeded: the UAT runs November itself from
 *   Finance -> Fixed assets, which also capitalizes the other register
 *   items automatically.
 */
export async function seedFixedAssetDemo(): Promise<void> {
	if (isProductionEnv()) {
		logger.info('Fixed asset demo skipped in production');
		return;
	}
	const [organization] = await drizzleDB
		.select({ id: organizations.id })
		.from(organizations)
		.where(eq(organizations.slug, SEED_ORGANIZATION_SLUG))
		.limit(1);
	const [actor] = await drizzleDB.select({ id: users.id }).from(users).where(eq(users.email, DEMO.actorEmail)).limit(1);
	if (!organization || !actor) {
		logger.info('Fixed asset demo skipped: the seed organization or owner is missing');
		return;
	}
	const [item] = await drizzleDB
		.select({ id: items.id })
		.from(items)
		.where(and(eq(items.organizationId, organization.id), eq(items.code, DEMO.itemCode), isNull(items.deletedAt)))
		.limit(1);
	if (!item) {
		logger.info({ code: DEMO.itemCode }, 'Fixed asset demo skipped: the demo item is missing');
		return;
	}
	const [book] = await drizzleDB
		.select({ id: fixedAssetBooks.id })
		.from(fixedAssetBooks)
		.where(and(eq(fixedAssetBooks.organizationId, organization.id), eq(fixedAssetBooks.itemId, item.id), isNull(fixedAssetBooks.deletedAt)))
		.limit(1);
	if (book) {
		logger.info({ inserted: 0 }, 'Fixed asset demo seeded');
		return;
	}

	const accounts = new ChartOfAccountRepository(drizzleDB);
	const rules = new PostingRuleService(new PostingRuleRepository(drizzleDB), accounts);
	const numbering = new FinanceNumberingService(new FinanceCodeNumberingRepository(drizzleDB), { requireDocumentCode: async () => 'DEV' } as never);
	const journals = new JournalRepository(drizzleDB);
	const posting = new PostingService(
		drizzleDB,
		accounts,
		journals,
		new AccountingPeriodRepository(drizzleDB),
		numbering,
		new CostCenterRepository(drizzleDB),
		rules,
	);
	const itemRepository = new ItemRepository(drizzleDB);
	const service = new FixedAssetService(
		new FixedAssetBookRepository(drizzleDB),
		new DepreciationRepository(drizzleDB),
		{
			// Only `capitalize` runs here; it reads the item (and its view reads it again).
			getItem: async (id: string) => {
				const row = await itemRepository.findById(id);
				if (!row) throw new Error(`Seed item ${id} not found`);
				return { ...row, warehouseName: null };
			},
			getItemIncludingArchived: async (id: string) => {
				const row = await itemRepository.findByIdIncludingArchived(id);
				if (!row) throw new Error(`Seed item ${id} not found`);
				return { ...row, warehouseName: null };
			},
		} as never,
		accounts,
		rules,
		posting,
		drizzleTransactionRunner(drizzleDB),
		journals,
	);
	const counterpartAccountId = await rules.resolveAccountId(organization.id, {
		eventType: 'finance.asset_capitalized',
		role: 'capitalization_counterpart',
		discriminatorType: null,
		discriminatorValue: null,
	});
	await service.capitalize({ organizationId: organization.id, actorUserId: actor.id }, item.id, {
		capitalizedOn: DEMO.capitalizedOn,
		counterpartAccountId,
		fiscalGroup: 'kelompok_1',
	});
	logger.info({ inserted: 1, code: DEMO.itemCode }, 'Fixed asset demo seeded');
}
