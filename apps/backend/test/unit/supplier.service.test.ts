/**
 * Supplier module unit tests.
 *
 * @remarks
 *.Repository doubles only: no database. Covers the rules the services own —
 * unique company code, activation guards, single primary PIC per company,
 * `ExportedSupplierService` snapshot and bank-detail transport.
 */
import { beforeEach, describe, expect, test } from 'bun:test';
import type {
	TSupplierCompanySelect,
	TSupplierSelect,
} from '@drizzle/schemas/supplier.schema';
import {
	type TSupplierCompanyCreateInput,
	type TSupplierCompanyUpdateInput,
	type TSupplierCreateInput,
	type TSupplierUpdateInput,
} from '../../src/app/supplier/contracts/supplier.contract';
import type {
	TSupplierCompanyPaginationRequest,
	TSupplierPaginationRequest,
} from '../../src/app/supplier/contracts/supplier.repository.interface';
import type {
	ISupplierCompanyRepository,
	ISupplierRepository,
} from '../../src/app/supplier/contracts/supplier.repository.interface';
import type { TAddressView } from '../../src/app/location/contracts/address.repository.interface';
import {
	SupplierAddressNotFoundError,
	SupplierCompanyCodeTakenError,
	SupplierCompanyNotFoundError,
} from '../../src/app/supplier/errors/supplier.errors';
import { SupplierService } from '../../src/app/supplier/services/supplier.service';
import {
	ExportedSupplierService,
} from '../../src/app/supplier/services/exported-supplier.service';

class FakeCompanies implements ISupplierCompanyRepository {
	rows: TSupplierCompanySelect[] = [];
	private seq = 0;

	private row(partial: Partial<TSupplierCompanySelect>): TSupplierCompanySelect {
		this.seq += 1;
		return {
			id: `c${this.seq}`,
			code: 'SUP1',
			name: 'PT Sumber',
			legalName: null,
			supplierType: 'company',
			taxId: null,
			email: null,
			phone: null,
			website: null,
			bankName: 'BCA',
			bankAccountNumber: '123',
			bankAccountHolder: 'PT Sumber',
			status: 'active',
			notes: null,
			createdBy: null,
			createdAt: new Date(),
			updatedAt: new Date(),
			deletedAt: null,
			...partial,
		};
	}

	async paginate(request: TSupplierCompanyPaginationRequest) {
		const rows = this.rows.filter((row) => row.deletedAt === null);
		return {
			meta: {
				page: request.page,
				limit: request.limit,
				total: rows.length,
				totalPages: Math.ceil(rows.length / request.limit),
			},
			data: rows,
		};
	}

	async findById(id: string) {
		return this.rows.find((row) => row.id === id && row.deletedAt === null) ?? null;
	}

	async findByTaxIds(taxIds: string[]) {
		return this.rows.filter((row) => row.taxId !== null && taxIds.includes(row.taxId) && row.deletedAt === null);
	}

	async findByCode(code: string) {
		return (
			this.rows.find((row) => row.code === code && row.deletedAt === null) ??
			null
		);
	}

	async findLongestCode() {
		const live = this.rows.filter((row) => row.deletedAt === null).map((row) => row.code);
		return live.sort((a, b) => b.length - a.length || a.localeCompare(b))[0] ?? null;
	}

	async create(data: TSupplierCompanyCreateInput & { createdBy: string }) {
		const row = this.row({ ...data } as Partial<TSupplierCompanySelect>);
		this.rows.push(row);
		return row;
	}

	async update(id: string, patch: TSupplierCompanyUpdateInput) {
		const row = await this.findById(id);
		if (!row) return null;
		Object.assign(row, patch);
		return row;
	}

	async transitionStatus(
		id: string,
		from: 'active' | 'inactive',
		to: 'active' | 'inactive',
	) {
		const row = this.rows.find(
			(candidate) => candidate.id === id && candidate.status === from,
		);
		if (!row) return null;
		row.status = to;
		return row;
	}
}

class FakePeople implements ISupplierRepository {
	rows: TSupplierSelect[] = [];
	private seq = 0;

	private row(partial: Partial<TSupplierSelect>): TSupplierSelect {
		this.seq += 1;
		return {
			id: `p${this.seq}`,
			companyId: null,
			name: 'Budi',
			title: null,
			phone: null,
			email: null,
			isPrimary: false,
			status: 'active',
			notes: null,
			createdBy: null,
			createdAt: new Date(),
			updatedAt: new Date(),
			deletedAt: null,
			...partial,
		};
	}

	async paginate(request: TSupplierPaginationRequest) {
		const rows = this.rows.filter(
			(row) =>
				row.deletedAt === null &&
				(request.companyId ? row.companyId === request.companyId : true),
		);
		return {
			meta: {
				page: request.page,
				limit: request.limit,
				total: rows.length,
				totalPages: Math.ceil(rows.length / request.limit),
			},
			data: rows,
		};
	}

	async findById(id: string) {
		return this.rows.find((row) => row.id === id && row.deletedAt === null) ?? null;
	}

	async create(data: TSupplierCreateInput & { createdBy: string }) {
		if (data.isPrimary && data.companyId) {
			for (const row of this.rows) {
				if (row.companyId === data.companyId) row.isPrimary = false;
			}
		}
		const row = this.row({ ...data } as Partial<TSupplierSelect>);
		this.rows.push(row);
		return row;
	}

	async update(id: string, patch: TSupplierUpdateInput) {
		const row = await this.findById(id);
		if (!row) return null;
		if (patch.isPrimary && row.companyId) {
			for (const other of this.rows) {
				if (other.companyId === row.companyId && other.id !== id) {
					other.isPrimary = false;
				}
			}
		}
		Object.assign(row, patch);
		return row;
	}

	async softDelete(id: string) {
		const row = await this.findById(id);
		if (!row) return false;
		row.deletedAt = new Date();
		return true;
	}
}

/** Numbering double: records the organization it was asked for. */
class FakeSupplierNumbering {
	calls: { codeType: string; organizationId: string | null | undefined }[] = [];
	private seq = 0;

	async next(codeType: string, _tx?: unknown, _date?: Date, organizationId?: string | null) {
		this.calls.push({ codeType, organizationId });
		this.seq += 1;
		return `IMS-ORG-SUP-${String(this.seq).padStart(5, '0')}`;
	}
}

/** Address service double: owner-scoped views, village ids recorded. */
class FakeAddresses {
	rows: TAddressView[] = [];
	villageIds: string[] = [];
	private seq = 0;

	private row(
		ownerType: string,
		ownerId: string,
		partial: Record<string, unknown>,
	): TAddressView {
		this.seq += 1;
		return {
			id: `a${this.seq}`,
			ownerType,
			ownerId,
			tags: [],
			isDefault: false,
			label: null,
			addressLine: 'Jl. Mawar 1',
			villageId: null,
			postalCode: null,
			contactName: null,
			contactPhone: null,
			rt: null,
			rw: null,
			latitude: null,
			longitude: null,
			point: null,
			villagePath: null,
			createdAt: new Date(),
			updatedAt: new Date(),
			deletedAt: null,
			...partial,
		} as TAddressView;
	}

	async listByOwner(ownerType: string, ownerId: string) {
		return this.rows.filter(
			(row) =>
				row.ownerType === ownerType &&
				row.ownerId === ownerId &&
				row.deletedAt === null,
		);
	}

	async create(data: Record<string, unknown>) {
		if (data.villageId) this.villageIds.push(String(data.villageId));
		const tags = (data.tags as string[] | undefined) ?? [];
		const row = this.row(String(data.ownerType), String(data.ownerId), {
			...data,
			tags,
			isDefault: tags.includes('default'),
		});
		this.rows.push(row);
		return row;
	}

	async update(id: string, patch: Record<string, unknown>) {
		const row = this.rows.find((candidate) => candidate.id === id);
		if (!row) return null;
		Object.assign(row, patch);
		return row;
	}

	async softDelete(id: string) {
		const row = this.rows.find((candidate) => candidate.id === id);
		if (!row) return false;
		row.deletedAt = new Date();
		return true;
	}
}
describe('SupplierService', () => {
	let companies: FakeCompanies;
	let people: FakePeople;
	let numbering: FakeSupplierNumbering;
	let addresses: FakeAddresses;
	let service: SupplierService;

	beforeEach(() => {
		companies = new FakeCompanies();
		people = new FakePeople();
		numbering = new FakeSupplierNumbering();
		addresses = new FakeAddresses();
		service = new SupplierService(
			companies,
			people,
			numbering as never,
			addresses as never,
		);
	});

	test('an empty code is generated with the caller organization', async () => {
		const company = await service.createCompany(
			{ name: 'PT Acme', supplierType: 'company', paymentTermsDays: 0 } as TSupplierCompanyCreateInput,
			'u1',
			'org-1',
		);
		expect(company.code).toBe('IMS-ORG-SUP-00001');
		expect(numbering.calls).toEqual([{ codeType: 'supplier_company', organizationId: 'org-1' }]);
	});

	test('a typed code is kept and nothing is allocated', async () => {
		const company = await service.createCompany(
			{ code: 'HIT', name: 'PT Hit', supplierType: 'company', paymentTermsDays: 0 } as TSupplierCompanyCreateInput,
			'u1',
			'org-1',
		);
		expect(company.code).toBe('HIT');
		expect(numbering.calls).toHaveLength(0);
	});

	test('rejects a duplicate company code', async () => {
		await service.createCompany(
			{ code: 'ACME', name: 'PT Acme', supplierType: 'company', paymentTermsDays: 0 } as TSupplierCompanyCreateInput,
			'u1',
		);
		expect(
			service.createCompany(
				{ code: 'ACME', name: 'PT Lain', supplierType: 'company', paymentTermsDays: 0 } as TSupplierCompanyCreateInput,
				'u1',
			),
		).rejects.toBeInstanceOf(SupplierCompanyCodeTakenError);
	});

	test('activation guards return 409 on the same status', async () => {
		const company = await service.createCompany(
			{ code: 'ACME', name: 'PT Acme', supplierType: 'company', paymentTermsDays: 0 } as TSupplierCompanyCreateInput,
			'u1',
		);
		expect(service.setCompanyActive(company.id, true)).rejects.toThrowError();
		const updated = await service.setCompanyActive(company.id, false);
		expect(updated?.status).toBe('inactive');
	});

	test('unknown company id surfaces SupplierCompanyNotFoundError', () => {
		expect(service.getCompany('missing')).rejects.toBeInstanceOf(
			SupplierCompanyNotFoundError,
		);
	});

	test('a new primary PIC clears the previous one', async () => {
		const company = await service.createCompany(
			{ code: 'ACME', name: 'PT Acme', supplierType: 'company', paymentTermsDays: 0 } as TSupplierCompanyCreateInput,
			'u1',
		);
		const first = await service.createPerson(
			{ name: 'A', isPrimary: true, companyId: company.id } as TSupplierCreateInput,
			'u1',
		);
		const second = await service.createPerson(
			{ name: 'B', isPrimary: true, companyId: company.id } as TSupplierCreateInput,
			'u1',
		);
		expect(first.isPrimary).toBe(false);
		expect(second.isPrimary).toBe(true);
	});

	test('removing a person is a soft delete', async () => {
		const person = await service.createPerson(
			{ name: 'A' } as TSupplierCreateInput,
			'u1',
		);
		await service.removePerson(person.id);
		expect(await people.findById(person.id)).toBeNull();
	});

	test('a company address is created owner-scoped and the village is validated', async () => {
		const company = await service.createCompany(
			{ code: 'ACME', name: 'PT Acme', supplierType: 'company' } as TSupplierCompanyCreateInput,
			'u1',
		);
		const address = await service.addCompanyAddress(company.id, {
			tags: ['office', 'default'],
			addressLine: 'Jl. Mawar 1',
			villageId: 'v1',
			postalCode: null,
			label: null,
			contactName: null,
			contactPhone: null,
			latitude: null,
			longitude: null,
		});
		expect(address.ownerId).toBe(company.id);
		expect(address.isDefault).toBe(true);
		expect(addresses.villageIds).toEqual(['v1']);
		expect(await service.getCompany(company.id)).toMatchObject({
			addresses: [expect.objectContaining({ addressLine: 'Jl. Mawar 1' })],
		});
	});

	test('an unknown company id is refused for address creation', () => {
		expect(
			service.addCompanyAddress('missing', {
				tags: ['office'],
				addressLine: 'Jl. Mawar 1',
				villageId: null,
				postalCode: null,
				label: null,
				contactName: null,
				contactPhone: null,
				latitude: null,
				longitude: null,
			}),
		).rejects.toBeInstanceOf(SupplierCompanyNotFoundError);
	});

	test('updating or removing a missing address throws SupplierAddressNotFoundError', async () => {
		const company = await service.createCompany(
			{ code: 'ACME', name: 'PT Acme', supplierType: 'company' } as TSupplierCompanyCreateInput,
			'u1',
		);
		expect(
			service.updateCompanyAddress(company.id, 'missing', {}),
		).rejects.toBeInstanceOf(SupplierAddressNotFoundError);
		expect(
			service.removeCompanyAddress(company.id, 'missing'),
		).rejects.toBeInstanceOf(SupplierAddressNotFoundError);
	});

	test('a person address is created owner-scoped', async () => {
		const person = await service.createPerson(
			{ name: 'A' } as TSupplierCreateInput,
			'u1',
		);
		const address = await service.addPersonAddress(person.id, {
			tags: ['office'],
			addressLine: 'Jl. Melati 2',
			villageId: null,
			postalCode: null,
			label: null,
			latitude: null,
			longitude: null,
		});
		expect(address.ownerId).toBe(person.id);
	});
});

describe('ExportedSupplierService', () => {
	let companies: FakeCompanies;
	let people: FakePeople;
	let exported: ExportedSupplierService;

	beforeEach(() => {
		companies = new FakeCompanies();
		people = new FakePeople();
		exported = new ExportedSupplierService(
			companies,
			people,
			new FakeAddresses() as never,
		);
	});

	test('assertActiveCompany rejects unknown ids', () => {
		expect(exported.assertActiveCompany('missing')).rejects.toBeInstanceOf(
			SupplierCompanyNotFoundError,
		);
	});

	test('getPurchaseSnapshot carries code and tax id', async () => {
		const company = await companies.create(
			{
				code: 'ACME',
				name: 'PT Acme',
				taxId: '123456789012345',
			} as TSupplierCompanyCreateInput & { createdBy: string },
		);
		const snapshot = await exported.getPurchaseSnapshot(company.id);
		expect(snapshot.code).toBe('ACME');
		expect(snapshot.taxId).toBe('123456789012345');
	});

	test('getBankDetails transports the bank columns', async () => {
		const company = await companies.create(
			{
				code: 'ACME',
				name: 'PT Acme',
				bankName: 'BCA',
				bankAccountNumber: '1234567890',
				bankAccountHolder: 'PT Acme',
			} as TSupplierCompanyCreateInput & { createdBy: string },
		);
		const details = await exported.getBankDetails(company.id);
		expect(details?.bankName).toBe('BCA');
		expect(details?.bankAccountNumber).toBe('1234567890');
	});
});
