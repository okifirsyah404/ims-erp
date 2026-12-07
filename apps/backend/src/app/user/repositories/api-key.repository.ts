import { DRIZZLE_TOKEN } from '@di/provider';
import { apikeys, users } from '@drizzle/schemas/auth.schema';
import { and, count, desc, eq, gt, ilike, inArray, isNull, or, type SQL } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import { inject, injectable } from 'tsyringe';
import { paginationResult } from '@utils/pagination.util';
import { API_KEY_TYPES, type IApiKeyRepository, type TApiKeyListQuery } from '../contracts/api-key.contract';

/**
 * Read side of `auth.apikeys` (ADR-0034, BE-5-3).
 *
 * @remarks
 * Better Auth owns the writes (create, verify, disable); this repository only
 * lists the rows for the keys table and counts a user's active personal keys.
 * The `config_id` is the key kind (`personal`, `website`, `licensing`); the
 * Better Auth `default` config is not an ERP key and is never listed.
 */
@injectable()
export class ApiKeyRepository implements IApiKeyRepository {
	constructor(@inject(DRIZZLE_TOKEN) private readonly database: BunSQLDatabase) {}

	private readonly columns = {
		id: apikeys.id,
		configId: apikeys.configId,
		name: apikeys.name,
		start: apikeys.start,
		referenceId: apikeys.referenceId,
		enabled: apikeys.enabled,
		lastRequest: apikeys.lastRequest,
		expiresAt: apikeys.expiresAt,
		createdAt: apikeys.createdAt,
		permissions: apikeys.permissions,
		metadata: apikeys.metadata,
		ownerName: users.name,
	};

	async paginate(query: TApiKeyListQuery & { referenceId?: string }) {
		const filters: SQL[] = [inArray(apikeys.configId, query.type ? [query.type] : [...API_KEY_TYPES])];
		if (query.referenceId) filters.push(eq(apikeys.referenceId, query.referenceId));
		if (query.search) {
			const term = `%${query.search}%`;
			filters.push(or(ilike(apikeys.name, term), ilike(apikeys.start, term))!);
		}
		const where = and(...filters);
		const [rows, [total]] = await Promise.all([
			this.database
				.select(this.columns)
				.from(apikeys)
				// Personal keys reference a user; machine keys an organization (no match).
				.leftJoin(users, eq(users.id, apikeys.referenceId))
				.where(where)
				.orderBy(desc(apikeys.createdAt))
				.limit(query.limit)
				.offset((query.page - 1) * query.limit),
			this.database.select({ value: count() }).from(apikeys).where(where),
		]);
		return paginationResult(query, total?.value ?? 0, rows);
	}

	async findById(id: string) {
		const [row] = await this.database
			.select(this.columns)
			.from(apikeys)
			.leftJoin(users, eq(users.id, apikeys.referenceId))
			.where(and(eq(apikeys.id, id), inArray(apikeys.configId, [...API_KEY_TYPES])))
			.limit(1);
		return row ?? null;
	}

	async countActivePersonal(userId: string, now: Date) {
		const [row] = await this.database
			.select({ value: count() })
			.from(apikeys)
			.where(
				and(
					eq(apikeys.configId, 'personal'),
					eq(apikeys.referenceId, userId),
					eq(apikeys.enabled, true),
					or(isNull(apikeys.expiresAt), gt(apikeys.expiresAt, now)),
				),
			);
		return row?.value ?? 0;
	}
}
