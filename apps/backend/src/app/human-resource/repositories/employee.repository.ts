import { DRIZZLE_TOKEN } from '@di/provider';
import {
	employees,
	type TEmployeeInsert,
	type TEmployeeSelect,
} from '@drizzle/schemas/human-resource.schema';
import type { TTx } from '@drizzle/types';
import type { TPaginationResult } from '@ims-erp/common';
import { and, asc, count, eq, ilike, inArray, isNotNull, isNull, ne, or, sql } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import { inject, injectable } from 'tsyringe';
import { paginationResult } from '@utils/pagination.util';
import type {
	IEmployeeRepository,
} from '../contracts/employee.repository.interface';
import type {
	TEmployeePaginationRequest,
	TEmployeePickerRow,
} from '../contracts/hr.contract';

/**
 * Drizzle implementation of {@link IEmployeeRepository}.
 *
 * @remarks
 * Every read filters soft-deleted rows. Company-level employees are rows
 * with `organization_id IS NULL`; the service decides which callers may see
 * or change them.
 */
@injectable()
export class EmployeeRepository implements IEmployeeRepository {
	constructor(@inject(DRIZZLE_TOKEN) private readonly database: BunSQLDatabase) {}

	/**
	 * Fetches one page of employees visible to the caller.
	 *
	 * @param request - Page settings, filters and the resolved scope branches
	 */
	async paginate(
		request: TEmployeePaginationRequest,
	): Promise<TPaginationResult<TEmployeeSelect>> {
		const { page, limit, search, status, organizationId, scope } = request;
		// U-14 (RU-7): the archived view lists soft-deleted rows instead.
		const conditions = [request.archived === 'yes' ? isNotNull(employees.deletedAt) : isNull(employees.deletedAt)];

		if (scope === 'company') {
			conditions.push(isNull(employees.organizationId));
		} else if (request.organizationIds !== null) {
			const scopes = request.organizationIds.length
				? [inArray(employees.organizationId, request.organizationIds)]
				: [];
			if (request.includeCompany) scopes.push(isNull(employees.organizationId));
			// At least one branch must exist, else nothing matches.
			conditions.push(scopes.length ? or(...scopes)! : sql`false`);
		}

		if (scope === 'organization') {
			conditions.push(eq(employees.organizationId, organizationId ?? ''));
		} else if (organizationId && scope !== 'company') {
			conditions.push(eq(employees.organizationId, organizationId));
		}

		if (status) conditions.push(eq(employees.employmentStatus, status));
		if (request.employmentType) conditions.push(eq(employees.employmentType, request.employmentType));
		if (request.workType) conditions.push(eq(employees.workType, request.workType));
		if (request.login === 'yes') conditions.push(isNotNull(employees.userId));
		if (request.login === 'no') conditions.push(isNull(employees.userId));
		if (request.userIds) {
			conditions.push(request.userIds.length ? inArray(employees.userId, request.userIds) : sql`false`);
		}
		if (search) {
			conditions.push(
				or(
					ilike(employees.fullName, `%${search}%`),
					ilike(employees.employeeCode, `%${search}%`),
					ilike(employees.email, `%${search}%`),
				)!,
			);
		}

		const where = and(...conditions);
		const [rows, [totals]] = await Promise.all([
			this.database
				.select()
				.from(employees)
				.where(where)
				.orderBy(...this.orderOf(request), asc(employees.id))
				.limit(limit)
				.offset((page - 1) * limit),
			this.database
				.select({ value: count() })
				.from(employees)
				.where(where),
		]);

		const total = Number(totals?.value ?? 0);
		return paginationResult(request, total, rows);
	}

	/** Whitelisted sort column; nulls (no hire date) always last. */
	private orderOf(request: TEmployeePaginationRequest) {
		const column = {
			fullName: employees.fullName,
			employeeCode: employees.employeeCode,
			hireDate: employees.hireDate,
			createdAt: employees.createdAt,
		}[request.sortBy ?? 'fullName'];
		return [request.sortDir === 'desc' ? sql`${column} desc nulls last` : sql`${column} asc nulls last`];
	}

	async findById(id: string, tx?: TTx): Promise<TEmployeeSelect | null> {
		const [row] = await (tx ?? this.database)
			.select()
			.from(employees)
			.where(and(eq(employees.id, id), isNull(employees.deletedAt)))
			.limit(1);
		return row ?? null;
	}

	async findByUserId(userId: string, tx?: TTx): Promise<TEmployeeSelect | null> {
		const [row] = await (tx ?? this.database)
			.select()
			.from(employees)
			.where(and(eq(employees.userId, userId), isNull(employees.deletedAt)))
			.limit(1);
		return row ?? null;
	}

	listActiveWithLogin(organizationId?: string): Promise<TEmployeeSelect[]> {
		return this.database
			.select()
			.from(employees)
			.where(
				and(
					isNull(employees.deletedAt),
					isNotNull(employees.userId),
					eq(employees.employmentStatus, 'active'),
					organizationId ? or(eq(employees.organizationId, organizationId), isNull(employees.organizationId)) : undefined,
				),
			)
			.orderBy(asc(employees.fullName));
	}

	listFreelance(organizationId: string): Promise<TEmployeeSelect[]> {
		return this.database
			.select()
			.from(employees)
			.where(
				and(
					isNull(employees.deletedAt),
					eq(employees.employmentType, 'freelance'),
					or(eq(employees.organizationId, organizationId), isNull(employees.organizationId)),
				),
			)
			.orderBy(asc(employees.fullName));
	}

	listByIds(ids: string[]): Promise<TEmployeeSelect[]> {
		if (ids.length === 0) return Promise.resolve([]);
		return this.database
			.select()
			.from(employees)
			.where(and(isNull(employees.deletedAt), inArray(employees.id, ids)));
	}

	async findByUserAndOrganization(
		userId: string,
		organizationId: string,
		tx?: TTx,
	): Promise<TEmployeeSelect | null> {
		const [row] = await (tx ?? this.database)
			.select()
			.from(employees)
			.where(
				and(
					eq(employees.userId, userId),
					eq(employees.organizationId, organizationId),
					isNull(employees.deletedAt),
				),
			)
			.limit(1);
		return row ?? null;
	}

	async listByUserId(userId: string, tx?: TTx): Promise<TEmployeeSelect[]> {
		return (tx ?? this.database)
			.select()
			.from(employees)
			.where(and(eq(employees.userId, userId), isNull(employees.deletedAt)))
			.orderBy(asc(employees.createdAt));
	}

	async findByEmail(email: string, tx?: TTx): Promise<TEmployeeSelect | null> {
		const [row] = await (tx ?? this.database)
			.select()
			.from(employees)
			.where(and(eq(employees.email, email), isNull(employees.deletedAt)))
			.limit(1);
		return row ?? null;
	}

	async codeTaken(
		organizationId: string | null,
		employeeCode: string,
		excludeId?: string,
	): Promise<boolean> {
		const conditions = [
			isNull(employees.deletedAt),
			eq(employees.employeeCode, employeeCode),
			organizationId === null
				? isNull(employees.organizationId)
				: eq(employees.organizationId, organizationId),
		];
		if (excludeId) conditions.push(ne(employees.id, excludeId));
		const [row] = await this.database
			.select({ value: count() })
			.from(employees)
			.where(and(...conditions));
		return Number(row?.value ?? 0) > 0;
	}

	async managerExists(id: string, organizationId: string | null): Promise<boolean> {
		const conditions = [
			eq(employees.id, id),
			isNull(employees.deletedAt),
			organizationId === null
				? isNull(employees.organizationId)
				: or(
						isNull(employees.organizationId),
						eq(employees.organizationId, organizationId),
					)!,
		];
		const [row] = await this.database
			.select({ value: count() })
			.from(employees)
			.where(and(...conditions));
		return Number(row?.value ?? 0) > 0;
	}

	async insert(data: TEmployeeInsert, tx?: TTx): Promise<TEmployeeSelect> {
		const [row] = await (tx ?? this.database).insert(employees).values(data).returning();
		return row;
	}

	async update(
		id: string,
		data: Partial<TEmployeeInsert>,
		tx?: TTx,
	): Promise<TEmployeeSelect | null> {
		const [row] = await (tx ?? this.database)
			.update(employees)
			.set({ ...data, updatedAt: new Date() })
			.where(and(eq(employees.id, id), isNull(employees.deletedAt)))
			.returning();
		return row ?? null;
	}

	async findArchivedById(id: string): Promise<TEmployeeSelect | null> {
		const [row] = await this.database
			.select()
			.from(employees)
			.where(and(eq(employees.id, id), isNotNull(employees.deletedAt)))
			.limit(1);
		return row ?? null;
	}

	async restore(id: string): Promise<TEmployeeSelect | null> {
		const [row] = await this.database
			.update(employees)
			.set({ deletedAt: null, updatedAt: new Date() })
			.where(and(eq(employees.id, id), isNotNull(employees.deletedAt)))
			.returning();
		return row ?? null;
	}

	async softDelete(id: string, tx?: TTx): Promise<void> {
		await (tx ?? this.database)
			.update(employees)
			.set({ deletedAt: new Date(), updatedAt: new Date() })
			.where(and(eq(employees.id, id), isNull(employees.deletedAt)));
	}

	async picker(
		organizationIds: string[],
		search: string | undefined,
		limit: number,
	): Promise<TEmployeePickerRow[]> {
		const conditions = [
			isNull(employees.deletedAt),
			or(
				inArray(employees.organizationId, organizationIds),
				isNull(employees.organizationId),
			)!,
		];
		if (search) conditions.push(ilike(employees.fullName, `%${search}%`));
		return this.database
			.select({
				id: employees.id,
				employeeCode: employees.employeeCode,
				fullName: employees.fullName,
				organizationId: employees.organizationId,
			})
			.from(employees)
			.where(and(...conditions))
			.orderBy(asc(employees.fullName))
			.limit(limit);
	}
}
