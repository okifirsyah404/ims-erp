/**
 * The investor schema contract (M11-4, ADR-0033), tested without a database.
 *
 * @remarks
 * - Every status vocabulary exported for the services is exactly what the
 *   table's CHECK allows, so a value added on one side only fails here.
 * - The schema stays inside its module: no foreign key leaves `investor`, and
 *   the file imports no other module's schema (ADR-0014, ADR-0024).
 * - No table carries `organization_id` (single organization, grill G16).
 */
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getTableConfig, PgDialect, type PgTable } from 'drizzle-orm/pg-core';
import * as schema from '../../drizzle/schemas/investor.schema';

const TABLES: PgTable[] = [
	schema.investors,
	schema.agreements,
	schema.fundTransactions,
	schema.loanInstallments,
	schema.profitSharingSettings,
	schema.profitSharingPeriods,
	schema.profitSharingLines,
	schema.projectFundSettlements,
	schema.investorReports,
	schema.investorCodeNumberings,
];

function checkSql(table: PgTable, name: string): string {
	const found = getTableConfig(table).checks.find((check) => check.name === name);
	if (!found) throw new Error(`check ${name} not found`);
	return dialect.sqlToQuery(found.value).sql;
}

const dialect = new PgDialect();

/** The quoted literals of an `IN (...)` check, in order. */
function allowed(sql: string): string[] {
	return [...sql.matchAll(/'([a-z_]+)'/g)].map((match) => match[1]!);
}

describe('investor schema vocabularies match their CHECKs', () => {
	const cases: Array<[string, PgTable, string, readonly string[]]> = [
		['investor status', schema.investors, 'investors_status_check', schema.INVESTOR_STATUSES],
		['agreement kind', schema.agreements, 'agreements_kind_check', schema.AGREEMENT_KINDS],
		['agreement status', schema.agreements, 'agreements_status_check', schema.AGREEMENT_STATUSES],
		['loan return type', schema.agreements, 'agreements_return_type_check', schema.LOAN_RETURN_TYPES],
		['fund direction', schema.fundTransactions, 'fund_transactions_direction_check', schema.FUND_DIRECTIONS],
		['fund source', schema.fundTransactions, 'fund_transactions_source_check', schema.FUND_SOURCES],
		['fund status', schema.fundTransactions, 'fund_transactions_status_check', schema.FUND_TRANSACTION_STATUSES],
		['installment status', schema.loanInstallments, 'loan_installments_status_check', schema.LOAN_INSTALLMENT_STATUSES],
		['frequency', schema.profitSharingSettings, 'profit_sharing_settings_frequency_check', schema.PROFIT_SHARING_FREQUENCIES],
		['period status', schema.profitSharingPeriods, 'profit_sharing_periods_status_check', schema.PROFIT_SHARING_PERIOD_STATUSES],
		['line status', schema.profitSharingLines, 'profit_sharing_lines_status_check', schema.PROFIT_SHARING_LINE_STATUSES],
		['settlement status', schema.projectFundSettlements, 'project_fund_settlements_status_check', schema.PROJECT_FUND_SETTLEMENT_STATUSES],
		['report status', schema.investorReports, 'reports_status_check', schema.INVESTOR_REPORT_STATUSES],
	];
	for (const [label, table, check, vocabulary] of cases) {
		test(label, () => {
			expect(allowed(checkSql(table, check))).toEqual([...vocabulary]);
		});
	}
});

describe('investor schema boundary', () => {
	test('every table lives in the investor schema and no FK leaves it', () => {
		for (const table of TABLES) {
			const config = getTableConfig(table);
			expect(config.schema).toBe('investor');
			for (const foreignKey of config.foreignKeys) {
				expect(getTableConfig(foreignKey.reference().foreignTable).schema).toBe('investor');
			}
		}
	});

	test('company-wide: no table has organization_id (G16)', () => {
		for (const table of TABLES) {
			const names = getTableConfig(table).columns.map((column) => column.name);
			expect(names).not.toContain('organization_id');
		}
	});

	test('the schema file imports no other module schema', () => {
		const source = readFileSync(join(import.meta.dir, '../../drizzle/schemas/investor.schema.ts'), 'utf8');
		expect(source).not.toMatch(/from '\.\/[a-z-]+\.schema'/);
		expect(source).not.toMatch(/@drizzle\/schemas\//);
	});

	test('cross-module ids are nullable plain columns (ADR-0014)', () => {
		const logical: Array<[PgTable, string]> = [
			[schema.investors, 'user_id'],
			[schema.agreements, 'project_id'],
			[schema.fundTransactions, 'proof_document_id'],
			[schema.fundTransactions, 'cash_bank_account_id'],
			[schema.fundTransactions, 'journal_entry_id'],
			[schema.fundTransactions, 'payment_id'],
			[schema.loanInstallments, 'payment_id'],
			[schema.loanInstallments, 'journal_entry_id'],
			[schema.profitSharingPeriods, 'journal_entry_id'],
			[schema.profitSharingLines, 'payment_id'],
			[schema.projectFundSettlements, 'project_id'],
		];
		for (const [table, name] of logical) {
			const column = getTableConfig(table).columns.find((candidate) => candidate.name === name);
			expect(column?.notNull).toBe(false);
		}
	});
});
