/**
 * Completeness gate: every controller file of the backend is mounted by a
 * module of the OpenAPI coverage test, so a new controller cannot ship without
 * its `routeDoc` being held to the rules (`openapi-coverage.test.ts`).
 *
 * @remarks
 * A static check on purpose: it needs no container and cannot be skipped by
 * `OPENAPI_MODULES`. A controller that must stay out of the document says so
 * in {@link EXEMPT} with the reason.
 */
import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** Controller files that are not part of the staff or external API document, with why. */
const EXEMPT: Record<string, string> = {
	'hr-context.ts': 'not a controller: a helper of the human-resource controllers',
};

const APP = join(import.meta.dir, '../../src/app');
const MODULES_DIR = join(import.meta.dir, 'openapi-modules');

/** `<module>/controllers/<file>.ts` of every controller under `src/app`. */
function controllerFiles(): string[] {
	const found: string[] = [];
	for (const module of readdirSync(APP)) {
		const dir = join(APP, module, 'controllers');
		if (!statSync(join(APP, module)).isDirectory()) continue;
		try {
			for (const file of readdirSync(dir)) if (file.endsWith('.ts') && !EXEMPT[file]) found.push(`${module}/controllers/${file.replace(/\.ts$/, '')}`);
		} catch {
			// a module without controllers
		}
	}
	return found.sort();
}

describe('OpenAPI completeness', () => {
	const mounted = readdirSync(MODULES_DIR)
		.filter((file) => file.endsWith('.ts') && file !== 'index.ts' && file !== 'types.ts')
		.map((file) => readFileSync(join(MODULES_DIR, file), 'utf8'))
		.join('\n');

	test('every controller file is mounted by a module of the coverage test', () => {
		const files = controllerFiles();
		expect(files.length).toBeGreaterThan(90);
		const missing = files.filter((file) => !mounted.includes(`src/app/${file}'`));
		expect({ missing }).toEqual({ missing: [] });
	});

	test('every module file is listed in the index', () => {
		const index = readFileSync(join(MODULES_DIR, 'index.ts'), 'utf8');
		const files = readdirSync(MODULES_DIR).filter((file) => file.endsWith('.ts') && file !== 'index.ts' && file !== 'types.ts');
		const missing = files.filter((file) => !index.includes(`'./${file.replace(/\.ts$/, '')}'`));
		expect({ missing }).toEqual({ missing: [] });
	});
});
