/**
 * TaxService unit tests (ERP-0016).
 *
 * The repository is a hand-written in-memory double; the service rules are
 * what is under test: state-machine edges, draft-only edits, corrections
 * (signed, tax_amount untouched), and rate-window overlap.
 */
import 'reflect-metadata';
import { afterEach, beforeEach, describe, expect, setSystemTime, test } from 'bun:test';
import { TaxService, withholdingPeriodOf } from '../../src/app/tax/services/tax.service';
import {
	taxTypeCreateSchema,
	taxTypeUpdateSchema,
	withholdingCreateSchema,
	withholdingListQuerySchema,
	withholdingPatchSchema,
} from '../../src/app/tax/contracts/tax.contract';
import {
	TaxRateNotFoundError,
	TaxTypeInUseError,
	TaxTypeLockedError,
	WithholdingCreditAmountLockedError,
	WithholdingCreditNotExportableError,
	WithholdingTransitionError,
} from '../../src/app/tax/errors/tax.errors';
import { CoretaxExportService } from '../../src/app/tax/services/coretax-export.service';
import { ExportedTaxService } from '../../src/app/tax/services/exported-tax.service';
import { baseFromTaxMinor, computeTaxAmountMinor } from '../../src/app/tax/utils/tax-math';
import type {
	TTaxCorrectionSelect,
	TTaxRecordSelect,
	TTaxSelect,
	TWithholdingTaxRecordSelect,
} from '@drizzle/schemas/tax.schema';

const ORG = 'org-1';
const ACTOR = 'user-1';
const ctx = { organizationId: ORG, actorUserId: ACTOR };

function taxTypeRow(overrides: Partial<TTaxSelect> = {}): TTaxSelect {
	return {
		id: 'tt-1',
		organizationId: ORG,
		code: 'PPN',
		name: 'PPN',
		taxType: 'ppn_output',
		rate: '11',
		baseType: 'gross',
		isInclusive: false,
		effectiveFrom: '2026-01-01',
		effectiveTo: null,
		isActive: true,
		createdAt: new Date(),
		updatedAt: new Date(),
		deletedAt: null,
		...overrides,
	} as TTaxSelect;
}

function taxRecordRow(overrides: Partial<TTaxRecordSelect> = {}): TTaxRecordSelect {
	return {
		id: 'tr-1',
		organizationId: ORG,
		code: 'TR-202601-AAAAAAAA',
		taxTypeId: 'tt-1',
		periodYear: 2026,
		periodMonth: 1,
		taxableBase: 100_000_000,
		taxAmount: 11_000_000,
		filingStatus: 'draft',
		verifiedBy: null,
		filedOn: null,
		notes: null,
		createdAt: new Date(),
		updatedAt: new Date(),
		deletedAt: null,
		...overrides,
	} as TTaxRecordSelect;
}

/** In-memory store + repo double covering only what the tests exercise. */
function makeHarness() {
	const types = new Map<string, TTaxSelect>([['tt-1', taxTypeRow()]]);
	const records = new Map<string, TTaxRecordSelect>([['tr-1', taxRecordRow()]]);
	const corrections: TTaxCorrectionSelect[] = [];
	let correctionSequence = 0;
	const taxRefs = new Map<string, number>();
	const receiptRefs = new Map<string, number>();
	const paymentRefs = new Map<string, number>();

	const repo = {
		findTaxTypesByCode: async () => [...types.values()],
		paginateTaxTypes: async () => ({
			data: [...types.values()],
			meta: { page: 1, limit: 20, total: types.size, totalPages: 1 },
		}),
		findTaxTypeById: async (_org: string, id: string) => types.get(id) ?? null,
		insertTaxType: async (row: Record<string, unknown>) => {
			const created = taxTypeRow({ id: 'tt-new', ...row } as never);
			types.set(created.id, created);
			return created;
		},
		updateTaxType: async (org: string, id: string, patch: Record<string, unknown>) => {
			const row = types.get(id);
			if (!row || row.organizationId !== org) return null;
			const updated = { ...row, ...patch, updatedAt: new Date() } as TTaxSelect;
			types.set(id, updated);
			return updated;
		},
		softDeleteTaxType: async (_org: string, id: string) => types.delete(id),
		countReferencesByTaxTypeIds: async (_org: string, ids: readonly string[]) =>
			pick(taxRefs, ids),
		paginateTaxRecords: async () => ({
			data: [...records.values()],
			meta: { page: 1, limit: 20, total: records.size, totalPages: 1 },
		}),
		findTaxRecordById: async (_org: string, id: string) => records.get(id) ?? null,
		findTaxRecordByPeriod: async () => null,
		insertTaxRecord: async (row: Record<string, unknown>) => {
			const created = taxRecordRow({ id: 'tr-new', ...row } as never);
			records.set(created.id, created);
			return created;
		},
		updateDraftTaxRecord: async (
			org: string,
			id: string,
			patch: Record<string, unknown>,
		) => {
			const row = records.get(id);
			if (!row || row.organizationId !== org || row.filingStatus !== 'draft')
				return null;
			const updated = { ...row, ...patch, updatedAt: new Date() };
			records.set(id, updated);
			return updated;
		},
		transitionTaxRecord: async (
			org: string,
			id: string,
			from: string,
			to: string,
			extra: Record<string, unknown>,
		) => {
			const row = records.get(id);
			if (!row || row.organizationId !== org || row.filingStatus !== from)
				return null;
			const updated = { ...row, filingStatus: to, ...extra, updatedAt: new Date() };
			records.set(id, updated);
			return updated;
		},
		recap: async () => ({ lines: [], totalNetPayable: 0 }),
		listCorrections: async () => corrections,
		insertCorrection: async (row: Record<string, unknown>) => {
			correctionSequence += 1;
			const created = {
				id: `corr-${correctionSequence}`,
				...row,
				createdAt: new Date(),
			} as TTaxCorrectionSelect;
			corrections.push(created);
			return created;
		},
		paginateWithholding: async () => ({
			data: [] as TWithholdingTaxRecordSelect[],
			meta: { page: 1, limit: 20, total: 0, totalPages: 1 },
		}),
		findWithholdingById: async () => null,
		insertWithholding: async () => null,
		updateRecordedWithholding: async () => null,
		transitionWithholding: async () => null,
	};

	/** Cross-module doubles (M10-1): sale receipts and payments per tax id. */
	const invoices = {
		countReceiptsByWithholdingTaxIds: async (_org: string, ids: readonly string[]) =>
			pick(receiptRefs, ids),
	};
	const payments = {
		countByWithholdingTaxIds: async (_org: string, ids: readonly string[]) =>
			pick(paymentRefs, ids),
	};
	const service = () => new TaxService(repo as never, invoices, payments);

	return {
		repo: repo as never,
		service,
		invoices,
		payments,
		types,
		records,
		corrections,
		taxRefs,
		receiptRefs,
		paymentRefs,
	};
}

/** The subset of a reference map that the batch asked for. */
function pick(source: Map<string, number>, ids: readonly string[]): Map<string, number> {
	return new Map([...source].filter(([id]) => ids.includes(id)));
}

describe('TaxService — record state machine', () => {
	let service: TaxService;
	let records: Map<string, TTaxRecordSelect>;

	beforeEach(() => {
		const harness = makeHarness();
		service = harness.service();
		records = harness.records;
	});

	test('draft → verified → filed succeeds and stamps verifier and date', async () => {
		await service.transitionTaxRecord('tr-1', 'verified', null, ctx);
		expect(records.get('tr-1')?.filingStatus).toBe('verified');
		expect(records.get('tr-1')?.verifiedBy).toBe(ACTOR);

		await service.transitionTaxRecord('tr-1', 'filed', '2026-02-10', ctx);
		expect(records.get('tr-1')?.filingStatus).toBe('filed');
		expect(records.get('tr-1')?.filedOn).toBe('2026-02-10');
	});

	test('draft → filed is rejected (verification cannot be skipped)', async () => {
		await expect(
			service.transitionTaxRecord('tr-1', 'filed', null, ctx),
		).rejects.toThrow();
		expect(records.get('tr-1')?.filingStatus).toBe('draft');
	});

	test('filed → verified is rejected (filed is terminal)', async () => {
		records.set('tr-1', taxRecordRow({ filingStatus: 'filed', filedOn: '2026-02-01' }));
		await expect(
			service.transitionTaxRecord('tr-1', 'verified', null, ctx),
		).rejects.toThrow();
	});

	test('a record in another tenant cannot be transitioned', async () => {
		// The repository is tenant-scoped, so the row reads as absent and the
		// transition fails as an illegal edge rather than leaking existence.
		await expect(
			service.transitionTaxRecord('tr-1', 'verified', null, {
				organizationId: 'org-other',
				actorUserId: ACTOR,
			}),
		).rejects.toThrow('That status change is not allowed');
		expect(records.get('tr-1')?.filingStatus).toBe('draft');
	});
});

describe('TaxService — draft-only edits', () => {
	let service: TaxService;
	let records: Map<string, TTaxRecordSelect>;
	let harness: ReturnType<typeof makeHarness>;

	beforeEach(() => {
		harness = makeHarness();
		service = harness.service();
		records = harness.records;
	});

	test('a new base recomputes the tax at the rate (M10-2, OC2)', async () => {
		records.set(
			'tr-1',
			taxRecordRow({ taxableBase: 1_000_000_000, taxAmount: 110_000_000 }),
		);
		const row = await service.updateDraftTaxRecord(
			'tr-1',
			{ taxableBase: 1_200_000_000 },
			ctx,
		);
		// Rp 12,000,000 × PPN 11% = Rp 1,320,000
		expect(row.taxableBase).toBe(1_200_000_000);
		expect(row.taxAmount).toBe(132_000_000);
	});

	test('a tax amount sent with the base is ignored', async () => {
		const row = await service.updateDraftTaxRecord(
			'tr-1',
			{ taxableBase: 200_000_000, taxAmount: 1 },
			ctx,
		);
		expect(row.taxAmount).toBe(22_000_000);
	});

	test('the rate is the one effective on the first day of the period', async () => {
		harness.types.set(
			'tt-1',
			taxTypeRow({ effectiveFrom: '2025-01-01', effectiveTo: '2026-01-31' }),
		);
		harness.types.set(
			'tt-2',
			taxTypeRow({ id: 'tt-2', rate: '12', effectiveFrom: '2026-02-01' }),
		);
		records.set('tr-1', taxRecordRow({ periodMonth: 2 }));
		const row = await service.updateDraftTaxRecord(
			'tr-1',
			{ taxableBase: 100_000_000 },
			ctx,
		);
		expect(row.taxAmount).toBe(12_000_000);
	});

	test('a notes-only edit keeps the stored tax amount', async () => {
		records.set('tr-1', taxRecordRow({ taxAmount: 10_999_900 }));
		const row = await service.updateDraftTaxRecord('tr-1', { notes: 'cek' }, ctx);
		expect(row.notes).toBe('cek');
		expect(row.taxAmount).toBe(10_999_900);
	});

	test('a patch with only a tax amount writes nothing', async () => {
		const before = records.get('tr-1');
		const row = await service.updateDraftTaxRecord('tr-1', { taxAmount: 1 }, ctx);
		expect(row).toBe(before!);
		expect(records.get('tr-1')?.taxAmount).toBe(11_000_000);
	});

	test('no covering rate refuses the edit and stores nothing', async () => {
		harness.types.set('tt-1', taxTypeRow({ isActive: false }));
		await expect(
			service.updateDraftTaxRecord('tr-1', { taxableBase: 200_000_000 }, ctx),
		).rejects.toBeInstanceOf(TaxRateNotFoundError);
		expect(records.get('tr-1')?.taxableBase).toBe(100_000_000);
	});

	test('creating a record ignores a sent tax amount (OC2)', async () => {
		const row = await service.createTaxRecord(
			{
				taxTypeId: 'tt-1',
				periodYear: 2026,
				periodMonth: 3,
				taxableBase: 1_000_000_000,
				taxAmount: 1,
			},
			ctx,
		);
		expect(row.taxAmount).toBe(110_000_000);
	});

	test('a verified record is locked; changes go through corrections', async () => {
		records.set('tr-1', taxRecordRow({ filingStatus: 'verified', verifiedBy: ACTOR }));
		await expect(
			service.updateDraftTaxRecord('tr-1', { taxableBase: 1 }, ctx),
		).rejects.toThrow('Tax record is no longer editable');
	});
});

describe('TaxService — corrections', () => {
	let service: TaxService;
	let records: Map<string, TTaxRecordSelect>;
	let corrections: TTaxCorrectionSelect[];

	beforeEach(() => {
		const harness = makeHarness();
		service = harness.service();
		records = harness.records;
		corrections = harness.corrections;
	});

	test('a correction on a verified record is signed and flips it to corrected', async () => {
		records.set('tr-1', taxRecordRow({ filingStatus: 'verified', verifiedBy: ACTOR }));
		const correction = await service.addCorrection(
			'tr-1',
			{ amount: -500_000, reason: 'Over-declared base', evidenceDocumentId: null },
			ctx,
		);
		expect(correction.amount).toBe(-500_000);
		expect(correction.createdBy).toBe(ACTOR);
		expect(records.get('tr-1')?.filingStatus).toBe('corrected');
		// tax_amount is untouched by design (D15).
		expect(records.get('tr-1')?.taxAmount).toBe(11_000_000);
		expect(corrections).toHaveLength(1);
	});

	test('a draft record cannot take a correction; edit it instead', async () => {
		await expect(
			service.addCorrection(
				'tr-1',
				{ amount: 1, reason: 'x', evidenceDocumentId: null },
				ctx,
			),
		).rejects.toThrow();
		expect(corrections).toHaveLength(0);
		expect(records.get('tr-1')?.filingStatus).toBe('draft');
	});
});

describe('TaxService — rate windows', () => {
	test('a second active row for the same code that overlaps is rejected', async () => {
		const harness = makeHarness();
		harness.types.set(
			'tt-1',
			taxTypeRow({ effectiveFrom: '2026-01-01', effectiveTo: '2026-12-31' }),
		);
		harness.types.set(
			'tt-2',
			taxTypeRow({ id: 'tt-2', effectiveFrom: '2026-03-01', effectiveTo: null }),
		);
		const service = harness.service();
		await expect(
			service.createTaxType(
				{
					code: 'PPN',
					name: 'PPN new',
					taxType: 'ppn',
					rate: '12',
					baseType: 'gross',
					isInclusive: false,
					effectiveFrom: '2026-06-01',
					effectiveTo: null,
					isActive: true,
				},
				ctx,
			),
		).rejects.toThrow('overlaps');
	});

	test('a non-overlapping successor window is accepted', async () => {
		const harness = makeHarness();
		harness.types.set(
			'tt-1',
			taxTypeRow({ effectiveFrom: '2026-01-01', effectiveTo: '2026-12-31' }),
		);
		const service = harness.service();
		const created = await service.createTaxType(
			{
				code: 'PPN',
				name: 'PPN new',
				taxType: 'ppn',
				rate: '12',
				baseType: 'gross',
				isInclusive: false,
				effectiveFrom: '2027-01-01',
				effectiveTo: null,
				isActive: true,
			},
			ctx,
		);
		expect(created.rate).toBe('12');
	});
});

describe('TaxService — preview', () => {
	test('previews tax from the rate effective on the given date', async () => {
		const harness = makeHarness();
		const service = harness.service();
		const preview = await service.previewTax(ORG, {
			taxTypeId: 'tt-1',
			taxableBase: 122_500,
			date: '2026-06-15',
		});
		// 2%... no: PPN 11% of 1,225.00 = 134.75 -> half-up 135 IDR
		expect(preview.taxAmount).toBe(13_500);
		expect(preview.rate).toBe('11');
	});
});

/** A start date that is always in the future, so the row is not yet in force. */
const FUTURE = '2999-01-01';
/** A start date that is always in the past, so the row is in force. */
const PAST = '2000-01-01';

describe('TaxService — tax types use the server vocabulary (M10-1)', () => {
	test('the create contract accepts `pph` and rejects the old `vat`', () => {
		const base = { code: 'PPH23-UAT', name: 'PPh 23', rate: '2', effectiveFrom: FUTURE };
		expect(taxTypeCreateSchema.safeParse({ ...base, taxType: 'pph' }).success).toBe(true);
		expect(taxTypeCreateSchema.safeParse({ ...base, taxType: 'vat' }).success).toBe(false);
	});

	test('the update contract accepts rate, base and inclusive flag but not code, kind or start date', () => {
		expect(
			taxTypeUpdateSchema.safeParse({ rate: '2.5', baseType: 'net', isInclusive: true }).success,
		).toBe(true);
		expect(taxTypeUpdateSchema.safeParse({ code: 'X' }).success).toBe(false);
		expect(taxTypeUpdateSchema.safeParse({ taxType: 'pph' }).success).toBe(false);
		expect(taxTypeUpdateSchema.safeParse({ effectiveFrom: FUTURE }).success).toBe(false);
	});

	test('creating a PPh 2% rate row succeeds', async () => {
		const harness = makeHarness();
		harness.types.clear();
		const created = await harness.service().createTaxType(
			{
				code: 'PPH23-UAT',
				name: 'PPh 23',
				taxType: 'pph',
				rate: '2',
				baseType: 'gross',
				isInclusive: false,
				effectiveFrom: FUTURE,
				effectiveTo: null,
				isActive: true,
			},
			ctx,
		);
		expect(created.taxType).toBe('pph');
		expect(created.rate).toBe('2');
	});
});

describe('TaxService — rate lock (M10-1)', () => {
	test('a row not yet in force and not referenced can be re-rated', async () => {
		const harness = makeHarness();
		harness.types.set('tt-1', taxTypeRow({ effectiveFrom: FUTURE, rate: '2.0000' }));
		const row = await harness
			.service()
			.updateTaxType('tt-1', { rate: '2.5', baseType: 'net', isInclusive: true }, ctx);
		expect(row.rate).toBe('2.5');
		expect(row.baseType).toBe('net');
		expect(row.isInclusive).toBe(true);
	});

	test('a row already in force cannot be re-rated', async () => {
		const harness = makeHarness();
		harness.types.set('tt-1', taxTypeRow({ effectiveFrom: PAST }));
		await expect(
			harness.service().updateTaxType('tt-1', { rate: '12' }, ctx),
		).rejects.toBeInstanceOf(TaxTypeLockedError);
		expect(harness.types.get('tt-1')?.rate).toBe('11');
	});

	for (const source of ['taxRefs', 'receiptRefs', 'paymentRefs'] as const) {
		test(`a future row referenced through ${source} cannot be re-rated`, async () => {
			const harness = makeHarness();
			harness.types.set('tt-1', taxTypeRow({ effectiveFrom: FUTURE }));
			harness[source].set('tt-1', 1);
			await expect(
				harness.service().updateTaxType('tt-1', { isInclusive: true }, ctx),
			).rejects.toBeInstanceOf(TaxTypeLockedError);
		});
	}

	test('a locked row still takes name and end-date edits, and an unchanged rate', async () => {
		const harness = makeHarness();
		harness.types.set('tt-1', taxTypeRow({ effectiveFrom: PAST, rate: '11.0000' }));
		harness.paymentRefs.set('tt-1', 3);
		const row = await harness
			.service()
			.updateTaxType('tt-1', { name: 'PPN 2026', effectiveTo: '2030-12-31', rate: '11' }, ctx);
		expect(row.name).toBe('PPN 2026');
		expect(row.effectiveTo).toBe('2030-12-31');
		expect(row.rate).toBe('11');
	});

	test('the list flags each row: in force or referenced is in use, a clean future row is not', async () => {
		const harness = makeHarness();
		harness.types.set('tt-1', taxTypeRow({ effectiveFrom: PAST }));
		harness.types.set('tt-2', taxTypeRow({ id: 'tt-2', effectiveFrom: FUTURE }));
		harness.types.set('tt-3', taxTypeRow({ id: 'tt-3', effectiveFrom: FUTURE }));
		harness.receiptRefs.set('tt-3', 1);
		const page = await harness.service().listTaxTypes({ organizationId: ORG, page: 1, limit: 20 });
		const flags = Object.fromEntries(page.data.map((row) => [row.id, row.inUse]));
		expect(flags).toEqual({ 'tt-1': true, 'tt-2': false, 'tt-3': true });
	});

	test('removal is refused while another module references the row', async () => {
		const harness = makeHarness();
		harness.paymentRefs.set('tt-1', 1);
		await expect(harness.service().removeTaxType('tt-1', ctx)).rejects.toBeInstanceOf(
			TaxTypeInUseError,
		);
		expect(harness.types.has('tt-1')).toBe(true);
	});

	test('a row in force but never referenced can still be removed', async () => {
		const harness = makeHarness();
		harness.types.set('tt-1', taxTypeRow({ effectiveFrom: PAST }));
		await harness.service().removeTaxType('tt-1', ctx);
		expect(harness.types.has('tt-1')).toBe(false);
	});
});

/* ------------------------------------------------------------------ *
 * M10-3 (OC3): bupot period filled from the transaction date
 * ------------------------------------------------------------------ */

function withholdingRow(
	overrides: Partial<TWithholdingTaxRecordSelect> = {},
): TWithholdingTaxRecordSelect {
	return {
		id: 'wht-1',
		organizationId: ORG,
		code: 'WHT-1',
		taxTypeId: 'tt-1',
		counterpartyType: 'PT Contoh',
		counterpartyId: null,
		baseAmount: 1_000_000_00,
		taxAmount: 20_000_00,
		currencyCode: 'IDR',
		transactionDate: '2026-12-15',
		periodYear: 2026,
		periodMonth: 12,
		status: 'recorded',
		taxObjectCode: null,
		withholdingSlipNumber: null,
		counterpartyTaxId: null,
		sourceModule: null,
		sourceId: null,
		coretaxStatus: 'not_exported',
		referenceDocumentType: null,
		referenceDocumentNumber: null,
		referenceDocumentDate: null,
		direction: 'withheld_by_us',
		createdAt: new Date(),
		updatedAt: new Date(),
		deletedAt: null,
		...overrides,
	} as TWithholdingTaxRecordSelect;
}

/** Harness whose withholding repo methods keep rows in memory. */
function makeWithholdingHarness() {
	const harness = makeHarness();
	const rows = new Map<string, TWithholdingTaxRecordSelect>([['wht-1', withholdingRow()]]);
	const repo = harness.repo as unknown as Record<string, unknown>;
	repo.findWithholdingById = async (org: string, id: string) => {
		const row = rows.get(id);
		return row && row.organizationId === org ? row : null;
	};
	repo.insertWithholding = async (row: Record<string, unknown>) => {
		const created = withholdingRow({ id: 'wht-new', ...row } as never);
		rows.set(created.id, created);
		return created;
	};
	repo.updateRecordedWithholding = async (
		org: string,
		id: string,
		patch: Record<string, unknown>,
	) => {
		const row = rows.get(id);
		if (!row || row.organizationId !== org || row.status !== 'recorded') return null;
		const updated = { ...row, ...patch, updatedAt: new Date() } as TWithholdingTaxRecordSelect;
		rows.set(id, updated);
		return updated;
	};
	return { service: harness.service(), rows };
}

const newWithholding = {
	code: 'WHT-NEW',
	taxTypeId: 'tt-1',
	counterpartyType: 'PT Contoh',
	counterpartyId: null,
	baseAmount: 1_000_000_00,
	taxAmount: 20_000_00,
	transactionDate: null as string | null,
	periodYear: null as number | null,
	periodMonth: null as number | null,
};

describe('TaxService — withholding period (M10-3)', () => {
	afterEach(() => {
		setSystemTime();
	});

	test('the period comes from the transaction date when none is sent', async () => {
		const { service } = makeWithholdingHarness();
		const row = await service.createWithholding(
			{ ...newWithholding, transactionDate: '2026-12-15' },
			ctx,
		);
		expect([row.periodYear, row.periodMonth]).toEqual([2026, 12]);
	});

	test('without a date, 31 Jan 23:00 WIB is still the January period', async () => {
		setSystemTime(new Date('2026-01-31T16:00:00Z'));
		const { service } = makeWithholdingHarness();
		const row = await service.createWithholding(newWithholding, ctx);
		expect([row.periodYear, row.periodMonth]).toEqual([2026, 1]);
		expect(row.transactionDate).toBeNull();
	});

	test('without a date, 1 Feb 00:30 WIB (31 Jan in UTC) is the February period', async () => {
		setSystemTime(new Date('2026-01-31T17:30:00Z'));
		const { service } = makeWithholdingHarness();
		const row = await service.createWithholding(newWithholding, ctx);
		expect([row.periodYear, row.periodMonth]).toEqual([2026, 2]);
	});

	test('an explicit period wins over the date (manual correction)', async () => {
		const { service } = makeWithholdingHarness();
		const row = await service.createWithholding(
			{ ...newWithholding, transactionDate: '2027-01-02', periodYear: 2026, periodMonth: 12 },
			ctx,
		);
		expect([row.periodYear, row.periodMonth]).toEqual([2026, 12]);
		expect(row.transactionDate).toBe('2027-01-02');
	});

	test('a new date without a period re-derives the period on update', async () => {
		const { service, rows } = makeWithholdingHarness();
		await service.updateWithholding('wht-1', { transactionDate: '2027-02-03' }, ctx);
		expect([rows.get('wht-1')?.periodYear, rows.get('wht-1')?.periodMonth]).toEqual([2027, 2]);
	});

	test('an explicit period in the patch wins over the new date', async () => {
		const { service, rows } = makeWithholdingHarness();
		await service.updateWithholding(
			'wht-1',
			{ transactionDate: '2027-01-02', periodYear: 2026, periodMonth: 12 },
			ctx,
		);
		expect([rows.get('wht-1')?.periodYear, rows.get('wht-1')?.periodMonth]).toEqual([2026, 12]);
	});

	test('an amount-only edit keeps a hand-corrected period', async () => {
		const { service, rows } = makeWithholdingHarness();
		rows.set('wht-1', withholdingRow({ transactionDate: '2027-01-02', periodYear: 2026, periodMonth: 12 }));
		await service.updateWithholding('wht-1', { taxAmount: 30_000_00 }, ctx);
		expect([rows.get('wht-1')?.periodYear, rows.get('wht-1')?.periodMonth]).toEqual([2026, 12]);
	});

	test('a legacy row without a period gets one on its next edit', async () => {
		const { service, rows } = makeWithholdingHarness();
		rows.set('wht-1', withholdingRow({ transactionDate: '2026-12-15', periodYear: null, periodMonth: null }));
		await service.updateWithholding('wht-1', { taxAmount: 30_000_00 }, ctx);
		expect([rows.get('wht-1')?.periodYear, rows.get('wht-1')?.periodMonth]).toEqual([2026, 12]);
	});

	test('a row past recorded is still locked', async () => {
		const { service, rows } = makeWithholdingHarness();
		rows.set('wht-1', withholdingRow({ status: 'verified' }));
		await expect(
			service.updateWithholding('wht-1', { transactionDate: '2027-02-03' }, ctx),
		).rejects.toThrow();
		expect(rows.get('wht-1')?.periodMonth).toBe(12);
	});

	test('withholdingPeriodOf reads the Jakarta month of a given instant', () => {
		expect(withholdingPeriodOf(null, new Date('2026-12-31T16:59:59Z'))).toEqual({
			periodYear: 2026,
			periodMonth: 12,
		});
		expect(withholdingPeriodOf(null, new Date('2026-12-31T17:00:00Z'))).toEqual({
			periodYear: 2027,
			periodMonth: 1,
		});
	});
});

describe('withholding contracts — period pair (M10-3)', () => {
	const body = {
		code: 'WHT-1',
		taxTypeId: '00000000-0000-4000-8000-000000000001',
		baseAmount: 100,
		taxAmount: 2,
	};

	test('create accepts no period, or both parts', () => {
		expect(withholdingCreateSchema.safeParse(body).success).toBe(true);
		expect(
			withholdingCreateSchema.safeParse({ ...body, periodYear: 2026, periodMonth: 12 }).success,
		).toBe(true);
	});

	test('create rejects half a period', () => {
		expect(withholdingCreateSchema.safeParse({ ...body, periodYear: 2026 }).success).toBe(false);
		expect(withholdingCreateSchema.safeParse({ ...body, periodMonth: 12 }).success).toBe(false);
	});

	test('patch accepts both parts and rejects half a period', () => {
		expect(withholdingPatchSchema.safeParse({ periodYear: 2026, periodMonth: 12 }).success).toBe(true);
		expect(withholdingPatchSchema.safeParse({ periodMonth: 12 }).success).toBe(false);
		expect(withholdingPatchSchema.safeParse({ periodYear: 2026, periodMonth: 13 }).success).toBe(false);
	});
});
describe('withholding reference document (M10-9)', () => {
	const body = {
		code: 'WHT-2',
		taxTypeId: '00000000-0000-4000-8000-000000000001',
		baseAmount: 100,
		taxAmount: 2,
	};

	test('create defaults the reference to null and accepts the five Coretax kinds', () => {
		const parsed = withholdingCreateSchema.parse(body);
		expect([parsed.referenceDocumentType, parsed.referenceDocumentNumber, parsed.referenceDocumentDate]).toEqual([null, null, null]);
		for (const kind of ['CommercialInvoice', 'PaymentProof', 'Contract', 'TaxInvoice', 'Other']) {
			expect(withholdingCreateSchema.safeParse({ ...body, referenceDocumentType: kind }).success).toBe(true);
		}
	});

	test('create rejects an unknown kind, an empty number and a bad date', () => {
		expect(withholdingCreateSchema.safeParse({ ...body, referenceDocumentType: 'Invoice' }).success).toBe(false);
		expect(withholdingCreateSchema.safeParse({ ...body, referenceDocumentNumber: '   ' }).success).toBe(false);
		expect(withholdingCreateSchema.safeParse({ ...body, referenceDocumentNumber: 'x'.repeat(101) }).success).toBe(false);
		expect(withholdingCreateSchema.safeParse({ ...body, referenceDocumentDate: '05/11/2026' }).success).toBe(false);
	});

	test('patch may set or clear the reference on its own', () => {
		expect(withholdingPatchSchema.safeParse({ referenceDocumentType: 'Contract' }).success).toBe(true);
		expect(withholdingPatchSchema.safeParse({ referenceDocumentNumber: null }).success).toBe(true);
		expect(withholdingPatchSchema.safeParse({ referenceDocumentDate: '2026-11-05' }).success).toBe(true);
	});

	test('the service stores the reference on create and on edit', async () => {
		const { service } = makeWithholdingHarness();
		const created = await service.createWithholding(
			{
				...newWithholding,
				transactionDate: '2026-12-15',
				referenceDocumentType: 'CommercialInvoice',
				referenceDocumentNumber: 'INV/HIT/0042',
				referenceDocumentDate: '2026-12-01',
			},
			ctx,
		);
		expect(created).toMatchObject({ referenceDocumentType: 'CommercialInvoice', referenceDocumentNumber: 'INV/HIT/0042', referenceDocumentDate: '2026-12-01' });
		const edited = await service.updateWithholding('wht-1', { referenceDocumentType: 'Contract', referenceDocumentNumber: 'SPK/7' }, ctx);
		expect(edited).toMatchObject({ referenceDocumentType: 'Contract', referenceDocumentNumber: 'SPK/7', periodMonth: 12 });
	});
});

/* ------------------------------------------------------------------ *
 * ERP-0258 (M09-17/M10-13): PPh 23 a customer withheld = our tax credit
 * ------------------------------------------------------------------ */

const PPH23 = taxTypeRow({ id: 'tt-pph23', code: 'PPH23', name: 'PPh 23', taxType: 'pph', rate: '2.0000' });

/** A customer's bukti potong on receipt rcp-1: Rp 200.000 of a Rp 10.000.000 service. */
function creditRow(overrides: Partial<TWithholdingTaxRecordSelect> = {}) {
	return withholdingRow({
		id: 'wht-credit',
		code: 'WHT-CREDIT',
		taxTypeId: PPH23.id,
		direction: 'withheld_from_us',
		counterpartyType: 'customer',
		counterpartyId: 'cus-1',
		baseAmount: 1_000_000_000,
		taxAmount: 20_000_000,
		withholdingSlipNumber: 'BP23-0001',
		sourceModule: 'sale',
		sourceId: 'rcp-1',
		...overrides,
	});
}

describe('baseFromTaxMinor (ERP-0258)', () => {
	test('Rp 200.000 withheld at 2% is a Rp 10.000.000 DPP', () => {
		expect(baseFromTaxMinor(20_000_000, '2.0000')).toBe(1_000_000_000);
	});

	test('is the inverse of computeTaxAmountMinor for whole-rupiah tax', () => {
		expect(computeTaxAmountMinor(baseFromTaxMinor(5_000_00, '2.5'), '2.5')).toBe(5_000_00);
	});

	test('rounds half-even to the sen and returns 0 at a zero rate', () => {
		// 1 sen at 3% = 33.33… sen; 1 sen at 8% = 12.5 sen -> 12 (even)
		expect(baseFromTaxMinor(1, '3')).toBe(33);
		expect(baseFromTaxMinor(1, '8')).toBe(12);
		expect(baseFromTaxMinor(3, '8')).toBe(38);
		expect(baseFromTaxMinor(100, '0')).toBe(0);
		expect(() => baseFromTaxMinor(-1, '2')).toThrow(RangeError);
	});
});

describe('ExportedTaxService.recordCustomerWithholding (M10-13)', () => {
	function harness(tax: TTaxSelect | null = PPH23) {
		const inserted: Array<Record<string, unknown>> = [];
		const service = new ExportedTaxService(
			{
				findTaxTypeById: async () => tax,
				insertWithholding: async (row: Record<string, unknown>, tx: unknown) => {
					inserted.push({ ...row, tx });
					return row as never;
				},
			} as never,
			{ next: async () => 'WHT/2026/12/0001' } as never,
		);
		return { service, inserted };
	}
	const input = {
		organizationId: ORG,
		taxTypeId: PPH23.id,
		customerId: 'cus-1',
		receiptId: 'rcp-1',
		receivedDate: '2026-12-03',
		taxAmount: 20_000_000,
		withholdingSlipNumber: 'BP23-0001',
	};

	test("records a withheld_from_us row in the receipt's transaction: customer, DPP, slip, source", async () => {
		const h = harness();
		await h.service.recordCustomerWithholding('tx-1' as never, input);
		expect(h.inserted).toEqual([
			{
				organizationId: ORG,
				code: 'WHT/2026/12/0001',
				taxTypeId: PPH23.id,
				direction: 'withheld_from_us',
				counterpartyType: 'customer',
				counterpartyId: 'cus-1',
				baseAmount: 1_000_000_000,
				taxAmount: 20_000_000,
				transactionDate: '2026-12-03',
				periodYear: 2026,
				periodMonth: 12,
				withholdingSlipNumber: 'BP23-0001',
				sourceModule: 'sale',
				sourceId: 'rcp-1',
				tx: 'tx-1',
			},
		]);
	});

	test('a receipt without a PPh 23 rate cannot record a credit', async () => {
		await expect(harness(null).service.recordCustomerWithholding('tx' as never, input)).rejects.toBeInstanceOf(TaxRateNotFoundError);
		await expect(harness().service.recordCustomerWithholding('tx' as never, { ...input, taxTypeId: null })).rejects.toBeInstanceOf(
			TaxRateNotFoundError,
		);
	});
});

describe('TaxService — customer bukti potong (M10-13)', () => {
	function harness() {
		const base = makeWithholdingHarness();
		const rows = base.rows;
		rows.set('wht-credit', creditRow());
		const h = makeHarness();
		const repo = h.repo as unknown as Record<string, unknown>;
		const requests: Array<Record<string, unknown>> = [];
		repo.paginateWithholding = async (request: Record<string, unknown>) => {
			requests.push(request);
			const data = [...rows.values()].filter((row) => !request.direction || row.direction === request.direction);
			return { data, meta: { page: 1, limit: 20, total: data.length, totalPages: 1 } };
		};
		repo.findWithholdingById = async (_org: string, id: string) => rows.get(id) ?? null;
		repo.updateRecordedWithholding = async (_org: string, id: string, patch: Record<string, unknown>) => {
			const updated = { ...rows.get(id), ...patch } as TWithholdingTaxRecordSelect;
			rows.set(id, updated);
			return updated;
		};
		repo.transitionWithholding = async (_org: string, id: string, _from: string, to: string) => {
			const updated = { ...rows.get(id), status: to } as TWithholdingTaxRecordSelect;
			rows.set(id, updated);
			return updated;
		};
		const lookups: string[] = [];
		const customers = {
			getSnapshot: async ({ customerId }: { customerId?: string | null }) => {
				lookups.push(customerId ?? '');
				return customerId === 'cus-1' ? ({ name: 'PT Pelanggan Jasa' } as never) : null;
			},
		};
		const service = new TaxService(h.repo, h.invoices, h.payments, customers);
		return { service, rows, requests, lookups, repo: h.repo };
	}

	test('the "from customers" filter lists only their bukti potong, named through the customer contract', async () => {
		const h = harness();
		const page = await h.service.listWithholding({ organizationId: ORG, page: 1, limit: 20, direction: 'withheld_from_us' });
		expect(h.requests[0]).toMatchObject({ direction: 'withheld_from_us' });
		expect(page.data.map((row) => [row.code, row.counterpartyName])).toEqual([['WHT-CREDIT', 'PT Pelanggan Jasa']]);
		expect(h.lookups).toEqual(['cus-1']);
	});

	test('without a filter both directions list; our rows keep their free-text counterparty', async () => {
		const h = harness();
		const page = await h.service.listWithholding({ organizationId: ORG, page: 1, limit: 20 });
		expect(page.data.map((row) => [row.direction, row.counterpartyName])).toEqual([
			['withheld_by_us', 'PT Contoh'],
			['withheld_from_us', 'PT Pelanggan Jasa'],
		]);
	});

	test('M10-9-F3: a supplier payment row is named through the supplier contract', async () => {
		const h = harness();
		h.rows.set('wht-sup', { ...creditRow(), id: 'wht-sup', code: 'WHT-SUP', direction: 'withheld_by_us', counterpartyType: 'supplier', counterpartyId: 'sup-1' } as never);
		h.rows.set('wht-gone', { ...creditRow(), id: 'wht-gone', code: 'WHT-GONE', direction: 'withheld_by_us', counterpartyType: 'supplier', counterpartyId: 'sup-x' } as never);
		const suppliers = { findCompanyName: async (id: string) => (id === 'sup-1' ? 'PT Contoh Kunci Digital' : null) };
		const service = new TaxService(h.repo, makeHarness().invoices, makeHarness().payments, undefined, suppliers);
		const page = await service.listWithholding({ organizationId: ORG, page: 1, limit: 20, direction: 'withheld_by_us' });
		expect(page.data.filter((row) => row.counterpartyType === 'supplier').map((row) => [row.code, row.counterpartyName])).toEqual([
			['WHT-SUP', 'PT Contoh Kunci Digital'],
			['WHT-GONE', null],
		]);
	});

	test('a customer bukti potong is verified, never paid', async () => {
		const h = harness();
		await h.service.transitionWithholding('wht-credit', 'verified', ctx);
		expect(h.rows.get('wht-credit')?.status).toBe('verified');
		await expect(h.service.transitionWithholding('wht-credit', 'paid', ctx)).rejects.toBeInstanceOf(WithholdingTransitionError);
		await h.service.transitionWithholding('wht-credit', 'reversed', ctx);
		expect(h.rows.get('wht-credit')?.status).toBe('reversed');
	});

	test('its amount is the receipt journal line: locked; DPP and slip number stay editable', async () => {
		const h = harness();
		await expect(h.service.updateWithholding('wht-credit', { taxAmount: 30_000_000 }, ctx)).rejects.toBeInstanceOf(
			WithholdingCreditAmountLockedError,
		);
		const edited = await h.service.updateWithholding(
			'wht-credit',
			{ taxAmount: 20_000_000, baseAmount: 990_000_000, withholdingSlipNumber: 'BP23-ASLI-7' },
			ctx,
		);
		expect(edited).toMatchObject({ taxAmount: 20_000_000, baseAmount: 990_000_000, withholdingSlipNumber: 'BP23-ASLI-7' });
	});

	test('our own withholding row may still change its amount', async () => {
		const h = harness();
		const edited = await h.service.updateWithholding('wht-1', { taxAmount: 30_000_00 }, ctx);
		expect(edited.taxAmount).toBe(30_000_00);
	});

	test('the Coretax dialog rejects a customer bukti potong', async () => {
		const h = harness();
		const updates: string[] = [];
		const coretax = new CoretaxExportService(
			{
				findWithholdingById: async (_org: string, id: string) => h.rows.get(id) ?? null,
				updateWithholdingCoretax: async (_org: string, id: string) => {
					updates.push(id);
					return h.rows.get(id) ?? null;
				},
			} as never,
			{} as never,
			{} as never,
			{} as never,
		);
		await expect(coretax.updateCoretax(ORG, 'wht-credit', { coretaxStatus: 'exported' })).rejects.toBeInstanceOf(
			WithholdingCreditNotExportableError,
		);
		await coretax.updateCoretax(ORG, 'wht-1', { coretaxStatus: 'exported' });
		expect(updates).toEqual(['wht-1']);
	});

	test('contracts: the list takes a direction, the patch a slip number', () => {
		expect(withholdingListQuerySchema.parse({ direction: 'withheld_from_us' })).toMatchObject({ direction: 'withheld_from_us', page: 1 });
		expect(withholdingListQuerySchema.safeParse({ direction: 'customer' }).success).toBe(false);
		expect(withholdingPatchSchema.safeParse({ withholdingSlipNumber: 'BP23-1' }).success).toBe(true);
		expect(withholdingPatchSchema.safeParse({ withholdingSlipNumber: 'x'.repeat(41) }).success).toBe(false);
	});
});

describe('TaxService.recap — owed / paid / remaining (M10-11)', () => {
	const recapRow = (overrides: Record<string, unknown>) => ({
		taxRecordId: 'tr-1',
		taxTypeId: 'tt-1',
		code: 'TR-PPH23-2611',
		taxableBase: 30_000_000_00,
		taxAmount: 600_000_00,
		correctionTotal: 0,
		filingStatus: 'verified',
		taxCode: 'PPH23',
		taxKind: 'pph',
		...overrides,
	});

	function recapHarness(
		rows: Array<Record<string, unknown>>,
		payments: Array<{ id: string; taxRecordId: string; amount: number; status: string }>,
	) {
		const harness = makeHarness();
		const repo = harness.repo as unknown as Record<string, unknown>;
		repo.recapForPeriod = async () => rows;
		repo.sumPostedTaxPayments = async (_org: string, ids: string[]) => {
			const totals = new Map<string, number>();
			for (const payment of payments) {
				if (payment.status !== 'posted' || !ids.includes(payment.taxRecordId)) continue;
				totals.set(payment.taxRecordId, (totals.get(payment.taxRecordId) ?? 0) + payment.amount);
			}
			return totals;
		};
		repo.listTaxPayments = async () =>
			payments.map((payment) => ({
				...payment,
				paymentDate: '2026-12-10',
				reference: `NTPN-${payment.id}`,
				reversalReason: payment.status === 'reversed' ? 'NTPN salah ketik' : null,
				cashBankTransactionId: `cb-${payment.id}`,
			}));
		return harness.service();
	}

	test('UAT 1: PPh 23 November Rp 600.000 owed, nothing paid, Rp 600.000 remaining', async () => {
		const recap = await recapHarness([recapRow({})], []).recap(ORG, 2026, 11);
		expect(recap.lines[0]).toMatchObject({
			netPayable: 600_000_00,
			paid: 0,
			remaining: 600_000_00,
			paymentStatus: 'unpaid',
			payments: [],
		});
		expect(recap).toMatchObject({ totalNetPayable: 600_000_00, totalPaid: 0, totalRemaining: 600_000_00 });
	});

	test('UAT 2: after the Rp 600.000 deposit, paid 600.000 and nothing remains', async () => {
		const recap = await recapHarness([recapRow({})], [{ id: 'p1', taxRecordId: 'tr-1', amount: 600_000_00, status: 'posted' }]).recap(
			ORG,
			2026,
			11,
		);
		expect(recap.lines[0]).toMatchObject({ paid: 600_000_00, remaining: 0, paymentStatus: 'paid' });
		expect(recap.lines[0].payments).toEqual([
			{ id: 'p1', amount: 600_000_00, paymentDate: '2026-12-10', reference: 'NTPN-p1', status: 'posted', reversalReason: null, cashBankTransactionId: 'cb-p1' },
		]);
		expect(recap.totalRemaining).toBe(0);
	});

	test('a cancelled deposit is listed but not counted; corrections change what is owed', async () => {
		const recap = await recapHarness(
			[recapRow({ correctionTotal: -100_000_00 })],
			[
				{ id: 'p1', taxRecordId: 'tr-1', amount: 600_000_00, status: 'reversed' },
				{ id: 'p2', taxRecordId: 'tr-1', amount: 200_000_00, status: 'posted' },
			],
		).recap(ORG, 2026, 11);
		expect(recap.lines[0]).toMatchObject({ netPayable: 500_000_00, paid: 200_000_00, remaining: 300_000_00, paymentStatus: 'partial' });
		expect(recap.lines[0].payments.map((payment) => payment.status)).toEqual(['reversed', 'posted']);
	});

	test('PPN input is never deposited: no remaining, status not_payable', async () => {
		const recap = await recapHarness(
			[recapRow({}), recapRow({ taxRecordId: 'tr-2', code: 'TR-PPNIN', taxCode: 'PPN_IN', taxKind: 'ppn_input', taxAmount: 40_000_00 })],
			[],
		).recap(ORG, 2026, 11);
		expect(recap.lines[1]).toMatchObject({ remaining: 0, paymentStatus: 'not_payable' });
		expect(recap.totalRemaining).toBe(600_000_00);
	});
});
