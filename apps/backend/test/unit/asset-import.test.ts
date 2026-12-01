/**
 * PH-IMPOR PR 2 (NM-2): the asset register from a template, all rows or none,
 * every row checked. Only the register is written (Dafrin 2026-12-01): the
 * monthly depreciation run capitalizes an asset with a cost.
 */
import 'reflect-metadata';
import { describe, expect, test } from 'bun:test';
import { AssetImportService } from '../../src/app/inventory/services/asset-import.service';

const HEADER = 'nama,kode_kategori,jenis,nomor_seri,tanggal_perolehan,harga_perolehan,nilai_sisa,umur_manfaat_bulan,kondisi,lokasi,keterangan';
const csv = (lines: string[]) => new File([[HEADER, ...lines].join('\n')], 'aset.csv', { type: 'text/csv' });
const actor = { userId: 'aqim', email: 'aqim@example.com' };

function harness(taken: string[] = []) {
	const created: Array<Record<string, unknown>> = [];
	const audited: Array<Record<string, unknown>> = [];
	let seq = 0;
	let committed = false;
	const service = new AssetImportService(
		{
			serialsTaken: async (_org: string, serials: string[]) => serials.filter((serial) => taken.includes(serial)),
			create: async (row: Record<string, unknown>) => {
				created.push(row);
				return { ...row, id: `item-${created.length}` } as never;
			},
		} as never,
		{ findByCode: async (_org: string, code: string) => (code.toUpperCase() === 'IT' ? ({ id: 'cat-it' } as never) : null) } as never,
		{ next: async () => `AST-2612-${String(++seq).padStart(4, '0')}` } as never,
		{
			run: async <T>(work: (tx: unknown) => Promise<T>) => {
				const result = await work('tx');
				committed = true;
				return result;
			},
		} as never,
		{ record: async (entry: Record<string, unknown>) => void audited.push(entry) } as never,
	);
	return { service, created, audited, committed: () => committed };
}

describe('asset register import (PH-IMPOR)', () => {
	test('wrong rows reject the whole file and are named', async () => {
		const h = harness(['SN-EXIST']);
		const result = await h.service.import(
			{ organizationId: 'org-1', actor },
			csv([
				'Laptop A,IT,komputer,SN-1,2026-01-15,"15.000.000","1.000.000",48,baik,Kantor,',
				',XX,roket,SN-EXIST,15-01-2026,abc,,0,hancur,,', // name, category, kind, serial, date, amount, life, condition
				'Laptop B,IT,it,SN-1,,,,,,,', // serial repeated in the file
				'Bor,,alat,,2026-02-01,"1.000.000","2.000.000",,,,', // salvage above cost
			]),
		);
		expect(result.imported).toBe(0);
		expect(result.errors.map((e) => `${e.row}:${e.code}`)).toEqual([
			'3:categoryUnknown',
			'3:nameInvalid',
			'3:kindInvalid',
			'3:serialTaken',
			'3:dateInvalid',
			'3:amountInvalid',
			'3:usefulLifeInvalid',
			'3:conditionInvalid',
			'4:serialTaken',
			'5:amountInvalid',
		]);
		expect(h.created).toHaveLength(0);
		expect(h.committed()).toBe(false);
	});

	test('a clean file registers every asset with an AST code, ready, book value = cost, audited', async () => {
		const h = harness();
		const result = await h.service.import(
			{ organizationId: 'org-1', actor },
			csv(['Laptop A,IT,komputer,SN-1,2026-01-15,"15.000.000","1.000.000",48,baik,Kantor,', 'Bor listrik,,alat,,,,,,,Gudang,']),
		);
		expect(result).toEqual({ imported: 2, errors: [] });
		expect(h.created.map((row) => [row.code, row.itemKind, row.itemCategoryId, row.acquisitionCost, row.bookValue, row.status, row.condition])).toEqual([
			['AST-2612-0001', 'it', 'cat-it', 1_500_000_000, 1_500_000_000, 'ready', 'good'],
			['AST-2612-0002', 'tool', null, 0, 0, 'ready', 'good'],
		]);
		expect(h.created[0]).toMatchObject({ salvageValue: 100_000_000, usefulLifeMonths: 48, serialNumber: 'SN-1', locationDescription: 'Kantor' });
		expect(h.audited.map((entry) => entry.action)).toEqual(['asset.created', 'asset.created']);
	});
});
