import { describe, expect, mock, test } from 'bun:test';
import type { TEmployeeSelect } from '../../drizzle/schemas/human-resource.schema';
import type { TUserSelect } from '../../drizzle/schemas/auth.schema';
import { employeeListQuerySchema } from '../../src/app/human-resource/contracts/hr.contract';
import { CompanyEmployeeForbiddenError, EmployeeNotFoundError, EmployeeRestoreConflictError } from '../../src/app/human-resource/errors/hr.errors';
import { EmployeeService, type TEmployeeContext } from '../../src/app/human-resource/services/employee.service';
import { UserPersonalFieldsAdapter } from '../../src/app/user/adapters/user-personal-fields';
import { birthDateOf, selfPersonalPatch, updateSelfPersonalSchema } from '../../src/app/user/contracts/user-personal-fields.contract';
import type { IUserAuthGateway } from '../../src/app/user/contracts/user-auth.gateway.interface';
import type { IUserRepository } from '../../src/app/user/contracts/user.repository.interface';
import { UserNotFoundError } from '../../src/app/user/errors/user.errors';
import { UserService } from '../../src/app/user/services/user.service';

/**
 * U-14 (ERP-0278): the employee page. Archived employees are listed and
 * restored (RU-7); personal data is edited by the person on `/accounts`
 * (RU-6) and every personal write drops the cached profile.
 */

const ORG = 'org-1';
const ctx: TEmployeeContext = {
	actor: { userId: 'hr', email: 'hr@x', ip: null, userAgent: null },
	organizationId: ORG,
	isPlatformAdmin: false,
	canManage: true,
	canReadPrivate: false,
};

function employee(overrides: Partial<TEmployeeSelect> = {}): TEmployeeSelect {
	return {
		id: 'e1',
		organizationId: ORG,
		userId: null,
		employeeCode: 'EMP-00001',
		fullName: 'Ami',
		nationalId: '3201234567890123',
		deletedAt: new Date('2026-12-01T00:00:00Z'),
		...overrides,
	} as TEmployeeSelect;
}

function restoreService(archived: TEmployeeSelect | null, opts: { codeTaken?: boolean; loginHolder?: TEmployeeSelect | null } = {}) {
	const restored: string[] = [];
	const repository = {
		findArchivedById: async () => archived,
		codeTaken: async () => opts.codeTaken ?? false,
		findByUserId: async () => opts.loginHolder ?? null,
		restore: async (id: string) => {
			restored.push(id);
			return archived ? { ...archived, deletedAt: null } : null;
		},
	};
	const personal = { get: async () => null, update: async () => undefined };
	const service = new EmployeeService(repository as never, {} as never, personal as never, {} as never);
	return { service, restored };
}

describe('U-14 archived employees (RU-7)', () => {
	test('the list query takes archived=yes and defaults to the live employees', () => {
		expect(employeeListQuerySchema.parse({}).archived).toBe('no');
		expect(employeeListQuerySchema.parse({ archived: 'yes' }).archived).toBe('yes');
		expect(() => employeeListQuerySchema.parse({ archived: 'maybe' })).toThrow();
	});

	test('restore clears the archive and returns the employee, masked like every read', async () => {
		const { service, restored } = restoreService(employee());
		const result = await service.restore(ctx, 'e1');
		expect(restored).toEqual(['e1']);
		expect(result.deletedAt).toBeNull();
		expect(result.nationalId).toBe('••••••••••••0123');
	});

	test('a live employee holding the code or the login blocks the restore', async () => {
		await expect(restoreService(employee(), { codeTaken: true }).service.restore(ctx, 'e1')).rejects.toBeInstanceOf(EmployeeRestoreConflictError);
		const withLogin = employee({ userId: 'user-1' });
		await expect(restoreService(withLogin, { loginHolder: employee({ id: 'e2', deletedAt: null }) }).service.restore(ctx, 'e1')).rejects.toBeInstanceOf(
			EmployeeRestoreConflictError,
		);
	});

	test('not archived, another organization, or company-level without admin: refused', async () => {
		await expect(restoreService(null).service.restore(ctx, 'e1')).rejects.toBeInstanceOf(EmployeeNotFoundError);
		await expect(restoreService(employee({ organizationId: 'org-2' })).service.restore(ctx, 'e1')).rejects.toBeInstanceOf(EmployeeNotFoundError);
		await expect(restoreService(employee({ organizationId: null })).service.restore(ctx, 'e1')).rejects.toBeInstanceOf(CompanyEmployeeForbiddenError);
		const { service, restored } = restoreService(employee({ organizationId: null }));
		await service.restore({ ...ctx, isPlatformAdmin: true }, 'e1');
		expect(restored).toEqual(['e1']);
	});
});

describe('U-14 personal data on /accounts (RU-6)', () => {
	test('the body keeps only the keys sent; empty birth place and null clear', () => {
		expect(selfPersonalPatch(updateSelfPersonalSchema.parse({ gender: 'female' }))).toEqual({ gender: 'female' });
		expect(selfPersonalPatch(updateSelfPersonalSchema.parse({ birthPlace: '  ', maritalStatus: null }))).toEqual({ birthPlace: null, maritalStatus: null });
		expect(selfPersonalPatch(updateSelfPersonalSchema.parse({ birthDate: '1995-03-01' })).birthDate?.toISOString()).toBe('1995-02-28T17:00:00.000Z');
		expect(birthDateOf(null)).toBeNull();
		expect(() => updateSelfPersonalSchema.parse({ gender: 'other' })).toThrow();
		expect(() => updateSelfPersonalSchema.parse({ birthDate: '01/03/1995' })).toThrow();
	});

	function userService(user: TUserSelect | null) {
		const update = mock(async () => user);
		const repository = { findById: async () => user, update } as unknown as IUserRepository;
		return { service: new UserService(repository, {} as IUserAuthGateway), update };
	}

	test('the user writes their own personal data through the repository (which drops the cache)', async () => {
		const { service, update } = userService({ id: 'u1' } as TUserSelect);
		await service.updateSelfPersonal('u1', updateSelfPersonalSchema.parse({ birthPlace: 'Bandung', gender: 'male' }));
		expect(update).toHaveBeenCalledWith('u1', { birthPlace: 'Bandung', gender: 'male' });
	});

	test('an empty body writes nothing; a missing account is not found', async () => {
		const { service, update } = userService({ id: 'u1' } as TUserSelect);
		await service.updateSelfPersonal('u1', updateSelfPersonalSchema.parse({}));
		expect(update).not.toHaveBeenCalled();
		await expect(userService(null).service.updateSelfPersonal('gone', updateSelfPersonalSchema.parse({ gender: 'male' }))).rejects.toBeInstanceOf(UserNotFoundError);
	});

	test('an HR edit of personal data also goes through the repository, so /users/me is not stale', async () => {
		const update = mock(async () => null);
		const adapter = new UserPersonalFieldsAdapter({} as never, { update } as unknown as IUserRepository);
		await adapter.update('u1', { maritalStatus: 'married' });
		expect(update).toHaveBeenCalledWith('u1', { maritalStatus: 'married' });
		await adapter.update('u1', {});
		expect(update).toHaveBeenCalledTimes(1);
	});
});
