// Must stay the first import: loads the `Reflect.getMetadata` polyfill before
// anything pulls in tsyringe. A module of its own, not `import 'reflect-metadata'`
// here: see src/reflect-polyfill.ts. `test/unit/entrypoint-order.test.ts` fails
// if an import sorter moves this line.
import './reflect-polyfill';

import { toCorsMatchers } from '@config/loaders/config.loader';
import { appConfig } from '@config/providers/config';
import { registerProvider } from '@di/provider';
import { ensurePostgisExtension } from '@drizzle/datatypes/geo';
import { drizzleDB } from '@drizzle/db';
import { cors } from '@elysiajs/cors';
import { DEFAULT_LANGUAGE, LANGUAGE_CODES, en, id } from '@ims-erp/locales';
import { pinoLogger } from '@providers/logger/logger';
import { requestLogger } from '@providers/logger/request-logger';
import { Elysia } from 'elysia';
import { i18next } from 'elysia-i18next';
import { createInstance } from 'i18next';
import { container } from 'tsyringe';
import { prepareDatabase } from '../database/startup';
import { registerModules } from './app';
import { createApp } from './app/app';
import {
	startBackgroundJobs,
	stopBackgroundJobs,
} from './app/background-jobs';

// Infrastructure first (Drizzle, Redis), then every module and authorization
// (src/app/index.ts).
registerProvider(container);
registerModules(container);

/**
 * Dedicated i18next instance for API messages.
 *
 * @remarks
 * An explicit instance, not the module singleton: `bun:test` files and any
 * additional Elysia app in the same process would otherwise share and mutate
 * the same instance. `fallbackLng` + `supportedLngs` make an unsupported
 * `Accept-Language` fall back to English instead of activating a language that
 * has no resources.
 */
const apiI18n = createInstance();

/**
 * Migrations, then the missing reference data, before anything touches the
 * database or the server listens (database/startup; switches
 * `DB_MIGRATE_ON_START` / `DB_SEED_ON_START`). A failure exits the process:
 * the server never serves on a half-migrated or unseeded database, and the
 * container's restart loop keeps the error visible.
 */
await prepareDatabase().catch((error: unknown) => {
	pinoLogger.fatal({ err: error }, 'Database preparation failed; exiting');
	process.exit(1);
});

/**
 * PostGIS is a database capability, not a table, so it cannot live in the
 * Drizzle baseline: the custom migration `20261125201740_postgis_extension`
 * creates it, and this call is the safety net for a database where that
 * migration ran without superuser rights. When the database is a plain
 * Postgres the app still boots and only site check-in fails, which is a far
 * better failure than a dead server.
 */
await ensurePostgisExtension(drizzleDB).then((ready) =>
	ready
		? pinoLogger.info('PostGIS ready (field attendance)')
		: pinoLogger.warn(
				'PostGIS unavailable: site attendance check-in will fail',
			),
);

/**
 * Root Elysia application. The i18n plugin is mounted first so every controller
 * and guard inherited from `createApp()` below receives request-scoped `t`.
 *
 * @remarks
 * Split of responsibilities: this file fills the DI graph (`registerProvider`
 * and `registerModules` from `app/index.ts`) and applies cross-cutting
 * plugins; `app/app.ts` mounts the controllers. The `createApp()` call
 * happens here, after registration, so the controllers' `container.resolve`
 * calls run against a populated container.
 */
const bootstrap = new Elysia()
	// `elysia-i18next@4` ships declarations generated against a different
	// Elysia version; using it directly collapses every route handler's
	// context to `any`. This cast restores Elysia's own inference. The cost is
	// that `t` is untyped in handlers — key correctness is still guarded by
	// the locale parity test and the dead-key scan.
	.use(
		i18next({
			instance: apiI18n,
			initOptions: {
				fallbackLng: DEFAULT_LANGUAGE,
				supportedLngs: [...LANGUAGE_CODES],
				keySeparator: false,
				nsSeparator: ':',
				interpolation: { escapeValue: false },
				resources: { en, id } as never,
			},
		}) as unknown as (app: Elysia) => Elysia,
	)
	.use(requestLogger)
	.use(
		cors({
			// Browser cross-origin requests from the web-admin dev server need
			// credentialed CORS; never use a wildcard alongside credentials.
			// Origins come only from the comma-separated `CORS_ORIGINS` env
			// value; a `https://*.domain` entry allows one subdomain label
			// (toCorsMatchers). When it is unset or blank, only the web app's
			// own origin is allowed.
			origin: toCorsMatchers(
				appConfig.app.corsOrigins ?? [
					appConfig.app.webUrl ?? appConfig.app.url ?? 'http://localhost:5173',
				],
			),
			credentials: true,
			allowedHeaders: ['Content-Type', 'x-organization-id', 'Accept-Language'],
			methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
		}),
	)
	.use(createApp())
	.listen(appConfig.app.port);

// Background BullMQ workers and repeatable jobs (src/app/background-jobs.ts).
// After `createApp()`: workers resolve services from the populated container.
await startBackgroundJobs();

process.on('SIGTERM', stopBackgroundJobs);

pinoLogger.info(
	`🦊 Elysia is running at ${bootstrap.server?.hostname}:${bootstrap.server?.port}`,
);
