// The compiled server migrates from database/startup/migrations.generated.ts,
// not from the migrations folder (the runtime image has none). This fails when
// a migration was generated without re-running the manifest generator:
//   bun scripts/gen-migration-manifest.ts
import { describe, expect, test } from 'bun:test';
import * as fs from 'node:fs';
import * as path from 'node:path';

import { embeddedMigrations } from '../../database/startup/migrations.generated';
import { listMigrationNames } from '../../scripts/gen-migration-manifest';

const migrationsDir = path.resolve(import.meta.dir, '../../database/migrations');

describe('embedded migration manifest', () => {
	test('lists every migration folder, in apply order', () => {
		expect(embeddedMigrations.map(([name]) => name)).toEqual(listMigrationNames(migrationsDir));
	});

	test('embeds the current content of every migration.sql', () => {
		for (const [name, content] of embeddedMigrations) {
			expect(content).toBe(fs.readFileSync(path.join(migrationsDir, name, 'migration.sql'), 'utf8'));
		}
	});
});
