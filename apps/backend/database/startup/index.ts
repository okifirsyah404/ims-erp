import pino from 'pino';
import { appConfig } from '../../config/providers/config';
import { drizzleDB } from '../../drizzle/db';
import { redisClient } from '../../src/providers/redis/redis';
import { runInitialSeed } from './initial-seed';
import { runEmbeddedMigrations } from './migrate';

const logger = pino({ timestamp: false, formatters: { level: (label) => ({ level: label }) } });

/**
 * Session advisory lock key held while one server instance migrates and
 * seeds. Any constant works; it only has to be the same in every instance.
 */
export const PREPARE_DATABASE_LOCK_KEY = 7_204_011_001;

/**
 * Bring the database up to date before the server listens: apply pending
 * migrations, then insert missing reference data.
 *
 * @remarks
 * - Runs under a Postgres session advisory lock on one reserved connection,
 *   so when several backend copies start together one migrates and seeds
 *   while the others wait, then find nothing left to do.
 * - Switches: `DB_MIGRATE_ON_START`, `DB_SEED_ON_START` (both default on).
 *   Seeding runs only after migrating, so it never sees an outdated schema.
 * - Redis is flushed only when the seed inserted rows, so a normal restart
 *   keeps the cache and queued jobs. A failed flush is logged, not fatal.
 * - Throws on any failure; the entrypoint logs it and exits, so the server
 *   never serves on a half-migrated or unseeded database.
 */
export async function prepareDatabase(): Promise<void> {
	const { migrateOnStart, seedOnStart } = appConfig.database;
	if (!migrateOnStart) {
		logger.info(
			seedOnStart
				? 'DB_MIGRATE_ON_START=false: skipping migrations and the startup seed (seeding needs migrations on)'
				: 'DB_MIGRATE_ON_START=false: skipping migrations',
		);
		return;
	}

	const reserved = await drizzleDB.$client.reserve();
	try {
		await reserved`SELECT pg_advisory_lock(${PREPARE_DATABASE_LOCK_KEY})`;
		try {
			const names = await runEmbeddedMigrations(drizzleDB);
			logger.info({ embedded: names.length, latest: names[names.length - 1] }, 'Database migrations up to date');

			if (!seedOnStart) {
				logger.info('DB_SEED_ON_START=false: skipping the startup seed');
				return;
			}
			const inserted = await runInitialSeed();
			logger.info({ inserted }, 'Initial data seed complete');
			if (inserted > 0) {
				await redisClient.flushall().then(
					() => logger.info('Redis flushed after seeding new rows'),
					(error: unknown) => logger.warn({ err: error }, 'Redis flush after seeding failed'),
				);
			}
		} finally {
			await reserved`SELECT pg_advisory_unlock(${PREPARE_DATABASE_LOCK_KEY})`;
		}
	} finally {
		reserved.release();
	}
}
