/**
 * The per-kind catalog and unit tables (ERP-0290, ADR-0036, DB-8-1, DB-8-3,
 * DB-9-1), tested without a database.
 *
 * @remarks
 * - The exported unit status and removal reason vocabularies are exactly what
 *   the CHECKs allow, so a value added on one side only fails here.
 * - The status/storage-warehouse rule of both unit tables holds in their CHECKs.
 * - Intra-schema foreign keys only: the product tables point at `product`, the
 *   inventory tables at `inventory` (ADR-0014, ADR-0024).
 */
import { describe, expect, test } from 'bun:test';
import { getTableConfig, PgDialect, type PgTable } from 'drizzle-orm/pg-core';
import * as finance from '../../drizzle/schemas/finance.schema';
import * as inventory from '../../drizzle/schemas/inventory.schema';
import * as procurement from '../../drizzle/schemas/procurement.schema';
import * as product from '../../drizzle/schemas/product.schema';
import * as project from '../../drizzle/schemas/project.schema';
import * as sale from '../../drizzle/schemas/sale.schema';
import * as ticket from '../../drizzle/schemas/ticket.schema';

const dialect = new PgDialect();

function checkSql(table: PgTable, name: string): string {
	const found = getTableConfig(table).checks.find((check) => check.name === name);
	if (!found) throw new Error(`check ${name} not found`);
	return dialect.sqlToQuery(found.value).sql;
}

/** The quoted literals of a check, in order. */
function allowed(sql: string): string[] {
	return [...sql.matchAll(/'([a-z_]+)'/g)].map((match) => match[1]!);
}

describe('unit vocabularies match their CHECKs', () => {
	const cases: Array<[string, PgTable, string, readonly string[]]> = [
		['product unit status', product.productUnits, 'product_units_status_check', product.PRODUCT_UNIT_STATUSES],
		['component unit status', inventory.componentUnits, 'component_units_status_check', inventory.COMPONENT_UNIT_STATUSES],
		[
			'install removal reason',
			product.installedComponents,
			'installed_components_removal_reason_check',
			product.INSTALL_REMOVAL_REASONS,
		],
	];
	for (const [label, table, check, vocabulary] of cases) {
		test(label, () => {
			expect(allowed(checkSql(table, check))).toEqual([...vocabulary]);
		});
	}

	test('component units are the product unit statuses plus installed', () => {
		expect([...inventory.COMPONENT_UNIT_STATUSES]).toEqual([...product.PRODUCT_UNIT_STATUSES, 'installed']);
	});
});

describe('storage warehouse follows the unit status', () => {
	test('product units: out-of-warehouse statuses are every status but in_stock and damaged', () => {
		const out = allowed(checkSql(product.productUnits, 'product_units_out_of_warehouse_check'));
		expect(out).toEqual(product.PRODUCT_UNIT_STATUSES.filter((status) => status !== 'in_stock' && status !== 'damaged'));
		expect(checkSql(product.productUnits, 'product_units_in_stock_warehouse_check')).toContain(
			"status <> 'in_stock' OR storage_warehouse_id IS NOT NULL",
		);
		expect(checkSql(product.productUnits, 'product_units_bin_check')).toContain(
			'storage_warehouse_id IS NOT NULL OR bin_id IS NULL',
		);
	});

	test('component units: installed has no storage warehouse either', () => {
		const out = allowed(checkSql(inventory.componentUnits, 'component_units_out_of_warehouse_check'));
		expect(out).toEqual(
			inventory.COMPONENT_UNIT_STATUSES.filter((status) => status !== 'in_stock' && status !== 'damaged'),
		);
		expect(out).toContain('installed');
	});

	test('no unit table has a warehouse_id column', () => {
		for (const table of [product.productUnits, inventory.componentUnits]) {
			const names = getTableConfig(table).columns.map((column) => column.name);
			expect(names).toContain('storage_warehouse_id');
			expect(names).not.toContain('warehouse_id');
		}
	});
});

describe('catalog and unit tables keep their foreign keys inside their schema', () => {
	const cases: Array<[PgTable, string]> = [
		[product.productModels, 'product'],
		[product.productUnits, 'product'],
		[product.installedComponents, 'product'],
		[inventory.componentCategories, 'inventory'],
		[inventory.materialCategories, 'inventory'],
		[inventory.componentModels, 'inventory'],
		[inventory.componentModelImages, 'inventory'],
		[inventory.componentUnits, 'inventory'],
		[inventory.materials, 'inventory'],
		[inventory.stocks, 'inventory'],
	];
	for (const [table, schemaName] of cases) {
		const config = getTableConfig(table);
		test(`${config.schema}.${config.name}`, () => {
			for (const foreignKey of config.foreignKeys) {
				const target = getTableConfig(foreignKey.reference().foreignTable);
				expect(target.schema).toBe(schemaName);
			}
		});
	}

	test('cross-module ids on the unit tables are nullable', () => {
		const crossModule = ['storage_warehouse_id', 'bin_id', 'customer_id', 'company_id', 'purchase_order_line_id'];
		for (const table of [product.productUnits, inventory.componentUnits]) {
			for (const column of getTableConfig(table).columns.filter((column) => crossModule.includes(column.name))) {
				expect(column.notNull).toBe(false);
			}
		}
		const componentUnitId = getTableConfig(product.installedComponents).columns.find(
			(column) => column.name === 'component_unit_id',
		);
		expect(componentUnitId?.notNull).toBe(false);
	});
});

/* ERP-0291 (DB-8-1, DB-10-1): catalog item pair and unit ids on documents. */

describe('document lines carry a nullable catalog item pair', () => {
	const cases: Array<[PgTable, string]> = [
		[sale.quotationItems, 'item'],
		[sale.orderItems, 'item'],
		[sale.invoiceItems, 'item'],
		[sale.deliveryNoteItems, 'item'],
		[sale.returnItems, 'item'],
		[procurement.purchaseRequestItems, 'item'],
		[procurement.purchaseOrderItems, 'item'],
		[procurement.goodsReceiptItems, 'item'],
		[procurement.purchaseReturnItems, 'item'],
		[finance.supplierBillItems, 'item'],
		[finance.journalLines, 'item'],
		[project.leadItems, 'item'],
		[inventory.stockAdjustmentItems, 'item'],
		[inventory.movements, 'catalog_item'],
		[inventory.inventoryDocuments, 'catalog_item'],
	];
	for (const [table, prefix] of cases) {
		const config = getTableConfig(table);
		test(`${config.schema}.${config.name}`, () => {
			for (const name of [`${prefix}_type`, `${prefix}_id`]) {
				const column = config.columns.find((col) => col.name === name);
				expect(column?.notNull).toBe(false);
			}
			const typeCheck = config.checks.find((check) => check.name.endsWith(`${prefix}_type_check`));
			expect(allowed(dialect.sqlToQuery(typeCheck!.value).sql)).toEqual(['product', 'component', 'material']);
			expect(config.checks.some((check) => check.name.endsWith(`${prefix}_pair_check`))).toBe(true);
		});
	}
});

describe('unit child tables hold exactly one unit id', () => {
	const cases: PgTable[] = [
		sale.deliveryNoteItemUnits,
		sale.returnItemUnits,
		procurement.goodsReceiptItemUnits,
		procurement.purchaseReturnItemUnits,
		inventory.stockAdjustmentItemUnits,
		inventory.movementUnits,
	];
	for (const table of cases) {
		const config = getTableConfig(table);
		test(`${config.schema}.${config.name}`, () => {
			const check = config.checks.find((item) => item.name.endsWith('_one_unit_check'));
			expect(dialect.sqlToQuery(check!.value).sql).toContain(
				// ERP-0295: an adjustment's added serial has no unit until the adjustment posts.
				config.name === 'stock_adjustment_item_units' ? 'product_unit_id IS NULL OR component_unit_id IS NULL' : '(product_unit_id IS NULL) <> (component_unit_id IS NULL)',
			);
			for (const foreignKey of config.foreignKeys) {
				expect(getTableConfig(foreignKey.reference().foreignTable).schema).toBe(config.schema);
			}
		});
	}

	test('ticket.tickets points at at most one unit', () => {
		const config = getTableConfig(ticket.tickets);
		const check = config.checks.find((item) => item.name === 'tickets_one_unit_check');
		expect(dialect.sqlToQuery(check!.value).sql).toContain('product_unit_id IS NULL OR component_unit_id IS NULL');
	});
});
