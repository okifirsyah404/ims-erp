import { migrate } from 'drizzle-orm/bun-sql/migrator';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type { drizzleDB } from '../../drizzle/db';
import { embeddedMigrations } from './migrations.generated';

/**
 * Apply every pending migration embedded in the build.
 *
 * @remarks
 * The SQL is embedded (`migrations.generated.ts`), so this works in the
 * compiled image, which has no `database/migrations` folder. It is written to
 * a private temp folder in the layout drizzle expects and handed to drizzle's
 * own `migrate()`, so the hashes and the `drizzle.__drizzle_migrations` rows
 * are exactly what `drizzle-kit migrate` writes: either tool can migrate the
 * same database. The caller holds the advisory lock (see `prepareDatabase`).
 *
 * @returns the names of the migrations embedded in the build
 */
export async function runEmbeddedMigrations(db: typeof drizzleDB): Promise<string[]> {
	const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ims-erp-migrations-'));
	try {
		for (const [name, content] of embeddedMigrations) {
			fs.mkdirSync(path.join(folder, name));
			fs.writeFileSync(path.join(folder, name, 'migration.sql'), content);
		}
		await migrate(db, { migrationsFolder: folder });
		return embeddedMigrations.map(([name]) => name);
	} finally {
		fs.rmSync(folder, { recursive: true, force: true });
	}
}
