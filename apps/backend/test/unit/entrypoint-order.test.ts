// Guards the first import of the process entrypoint. The compiled image
// (`bun build --compile`) has no bunfig preload, so the reflect polyfill must
// load before any module that pulls in tsyringe; an import sorter moving it
// down stops the image at startup ("tsyringe requires a reflect polyfill").
// It is its own ES module (src/reflect-polyfill.ts): a CommonJS side-effect
// import written in the entry itself is evaluated after every bundled module.
import { describe, expect, test } from 'bun:test';
import * as fs from 'node:fs';
import * as path from 'node:path';

describe('src/index.ts', () => {
	test('the polyfill module imports reflect-metadata', () => {
		const polyfill = fs.readFileSync(
			path.resolve(import.meta.dir, '../../src/reflect-polyfill.ts'),
			'utf8',
		);
		expect(polyfill).toMatch(/^import 'reflect-metadata';$/m);
	});

	test('imports the reflect polyfill module first', () => {
		const source = fs.readFileSync(
			path.resolve(import.meta.dir, '../../src/index.ts'),
			'utf8',
		);
		const firstImport = source.match(/^import\s[^;]*;/m)?.[0];
		expect(firstImport).toBe("import './reflect-polyfill';");
	});
});
