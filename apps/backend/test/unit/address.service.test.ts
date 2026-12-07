import { describe, expect, test } from 'bun:test';

import type {
	IAddressRepository,
	TAddressCreateData,
	TAddressUpdateData,
} from '../../src/app/location/contracts/address.repository.interface';
import type { IVillageRepository } from '../../src/app/location/contracts/village.repository.interface';
import {
	AddressCoordinatesError,
	AddressNotFoundError,
	AddressOwnerInvalidError,
	AddressTagInvalidError,
	AddressValidationError,
} from '../../src/app/location/errors/address.errors';
import { AddressService } from '../../src/app/location/services/address.service';
import type { TAddressSelect } from '@drizzle/schemas/location.schema';

function row(overrides: Partial<TAddressSelect> = {}): TAddressSelect {
	return {
		id: 'address-1',
		ownerType: 'warehouse',
		ownerId: 'warehouse-1',
		tags: [],
		label: null,
		addressLine: 'Jl. Contoh 1',
		villageId: null,
		postalCode: null,
		contactName: null,
		contactPhone: null,
		rt: null,
		rw: null,
		latitude: null,
		longitude: null,
		point: null,
		createdAt: new Date('2026-01-01'),
		updatedAt: null,
		deletedAt: null,
		...overrides,
	};
}

function makeService(existing: TAddressSelect | null = null) {
	const calls: Array<{ name: string; args: unknown[] }> = [];
	const created = row({ tags: ['default'] });
	const repository: IAddressRepository = {
		async listByOwner(...args) {
			calls.push({ name: 'listByOwner', args });
			return [existing ?? row()];
		},
		async findById(...args) {
			calls.push({ name: 'findById', args });
			return existing;
		},
		async create(...args) {
			calls.push({ name: 'create', args });
			return created;
		},
		async update(...args) {
			calls.push({ name: 'update', args });
			return existing;
		},
		async softDelete(...args) {
			calls.push({ name: 'softDelete', args });
			return true;
		},
		async clearDefault(...args) {
			calls.push({ name: 'clearDefault', args });
		},
		async measureDistances(...args) {
			calls.push({ name: 'measureDistances', args });
			return [{ addressId: 'address-1', distanceMeters: 12 }];
		},
	};
	const villages = {
		async findById(id: string) {
			return id === 'village-1' ? { id } : null;
		},
		async findVillagePaths(ids: string[]) {
			return ids.map((id) => ({
				villageId: id,
				villageName: 'Desa',
				districtId: 'district-1',
				districtName: 'Kecamatan',
				regencyId: 'regency-1',
				regencyName: 'Kabupaten',
				provinceId: 'province-1',
				provinceName: 'Provinsi',
			}));
		},
	} as unknown as IVillageRepository;
	const service = new AddressService(repository, villages);
	return { service, calls, repository };
}

describe('AddressService', () => {
	test('create normalizes tags and keeps one default', async () => {
		const { service, calls } = makeService();
		await service.create({
			ownerType: 'warehouse',
			ownerId: 'warehouse-1',
			addressLine: '  Jl. Contoh 1 ',
			tags: ['Default', 'default', 'home'],
			latitude: -6.2,
			longitude: 106.8,
		});

		expect(calls[0]).toEqual({
			name: 'clearDefault',
			args: ['warehouse', 'warehouse-1', null, undefined],
		});
		const create = calls[1] as unknown as { args: [TAddressCreateData] };
		expect(create.args[0].tags).toEqual(['default', 'home']);
		expect(create.args[0].addressLine).toBe('Jl. Contoh 1');
	});

	test('create without a default does not clear the previous one', async () => {
		const { service, calls } = makeService();
		await service.create({
			ownerType: 'warehouse',
			ownerId: 'warehouse-1',
			addressLine: 'Jl. Lain',
		});
		expect(calls.map((call) => call.name)).toEqual(['create']);
	});

	test('unknown tag is rejected', async () => {
		const { service } = makeService();
		await expect(
			service.create({
				ownerType: 'warehouse',
				ownerId: 'warehouse-1',
				addressLine: 'Jl. Contoh',
				tags: ['garage'],
			}),
		).rejects.toBeInstanceOf(AddressTagInvalidError);
	});

	test('one-sided or out-of-range coordinates are rejected', async () => {
		const { service } = makeService();
		await expect(
			service.create({
				ownerType: 'warehouse',
				ownerId: 'warehouse-1',
				addressLine: 'Jl. Contoh',
				latitude: -6.2,
			}),
		).rejects.toBeInstanceOf(AddressCoordinatesError);
		await expect(
			service.create({
				ownerType: 'warehouse',
				ownerId: 'warehouse-1',
				addressLine: 'Jl. Contoh',
				latitude: 91,
				longitude: 106,
			}),
		).rejects.toBeInstanceOf(AddressCoordinatesError);
	});

	test('empty address line and unknown owner are rejected', async () => {
		const { service } = makeService();
		await expect(
			service.create({
				ownerType: 'warehouse',
				ownerId: 'warehouse-1',
				addressLine: '   ',
			}),
		).rejects.toBeInstanceOf(AddressValidationError);
		await expect(
			service.listByOwner('garage' as never, 'owner-1'),
		).rejects.toBeInstanceOf(AddressOwnerInvalidError);
	});

	test('a village must exist when given', async () => {
		const { service } = makeService();
		await expect(
			service.create({
				ownerType: 'warehouse',
				ownerId: 'warehouse-1',
				addressLine: 'Jl. Contoh',
				villageId: 'missing',
			}),
		).rejects.toBeInstanceOf(AddressValidationError);
	});

	test('missing address update is a 404', async () => {
		const { service } = makeService(null);
		await expect(
			service.update('missing', { addressLine: 'Jl. Baru' }),
		).rejects.toBeInstanceOf(AddressNotFoundError);
	});

	test('update sends both coordinates and clears the old default', async () => {
		const { service, calls } = makeService(row({ tags: ['home'] }));
		await service.update('address-1', {
			tags: ['default', 'home'],
			latitude: -7,
			longitude: 110,
		});
		expect(calls[1]).toEqual({
			name: 'clearDefault',
			args: ['warehouse', 'warehouse-1', 'address-1', undefined],
		});
		const update = calls[2] as unknown as { args: [string, TAddressUpdateData] };
		expect(update.args[1]).toMatchObject({
			tags: ['default', 'home'],
			latitude: -7,
			longitude: 110,
		});
	});

	test('setDefault rejects an address of another owner', async () => {
		const { service } = makeService(row({ ownerId: 'other' }));
		await expect(
			service.setDefault('warehouse', 'warehouse-1', 'address-1'),
		).rejects.toBeInstanceOf(AddressNotFoundError);
	});

	test('measureDistances delegates to the repository', async () => {
		const { service, calls } = makeService();
		const distances = await service.measureDistances(
			['address-1'],
			{ latitude: -6.2, longitude: 106.8 },
		);
		expect(distances).toEqual([{ addressId: 'address-1', distanceMeters: 12 }]);
		expect(calls[0]?.name).toBe('measureDistances');
	});
});
