import { describe, expect, test } from 'bun:test';
import {
	COMPONENT_UNIT_TRANSITIONS,
	OUT_OF_WAREHOUSE_STATUSES,
	PRODUCT_UNIT_TRANSITIONS,
	unitWriteViolation,
} from '../../src/shared/units/unit-status';

const WAREHOUSE = 'w1';
const inWarehouse = { storageWarehouseId: WAREHOUSE, binId: null };
const outside = { storageWarehouseId: null, binId: null };

/** BE-9-1 / DB-8-1: unit status transitions and the storage warehouse per status. */
describe('unit status rules (ERP-0317)', () => {
	test('a new unit starts in stock and needs its storage warehouse', () => {
		expect(unitWriteViolation(PRODUCT_UNIT_TRANSITIONS, null, 'in_stock', inWarehouse)).toBeNull();
		expect(unitWriteViolation(PRODUCT_UNIT_TRANSITIONS, null, 'in_stock', outside)).toBe('warehouseRequired');
	});

	test('a status outside the warehouse clears the storage warehouse', () => {
		for (const status of OUT_OF_WAREHOUSE_STATUSES) {
			const transitions = COMPONENT_UNIT_TRANSITIONS;
			if (!transitions.in_stock.includes(status)) continue;
			expect(unitWriteViolation(transitions, 'in_stock', status, inWarehouse)).toBe('warehouseNotAllowed');
			expect(unitWriteViolation(transitions, 'in_stock', status, outside)).toBeNull();
		}
	});

	test('damaged may keep or clear the warehouse', () => {
		expect(unitWriteViolation(PRODUCT_UNIT_TRANSITIONS, 'in_stock', 'damaged', inWarehouse)).toBeNull();
		expect(unitWriteViolation(PRODUCT_UNIT_TRANSITIONS, 'in_stock', 'damaged', outside)).toBeNull();
	});

	test('a bin needs a warehouse', () => {
		expect(
			unitWriteViolation(PRODUCT_UNIT_TRANSITIONS, 'in_stock', 'damaged', { storageWarehouseId: null, binId: 'b1' }),
		).toBe('binWithoutWarehouse');
	});

	test('transitions follow the matrix: returned is final, installed is only for components', () => {
		expect(unitWriteViolation(PRODUCT_UNIT_TRANSITIONS, 'returned', 'in_stock', inWarehouse)).toBe('transition');
		expect(unitWriteViolation(PRODUCT_UNIT_TRANSITIONS, 'sold', 'in_stock', inWarehouse)).toBeNull();
		expect(unitWriteViolation(COMPONENT_UNIT_TRANSITIONS, 'in_stock', 'installed', outside)).toBeNull();
		expect(unitWriteViolation(COMPONENT_UNIT_TRANSITIONS, 'installed', 'in_stock', inWarehouse)).toBeNull();
		expect(Object.keys(PRODUCT_UNIT_TRANSITIONS)).not.toContain('installed');
	});
});
