import * as dotenv from 'dotenv';
import * as dotenvExpand from 'dotenv-expand';
import * as path from 'node:path';
import { z } from 'zod';

import { EnvConfigSchema, type TEnvConfig } from '../schemas/config.schema.js';

/**
 * Resolve the workspace-local `.env`. Env files are decentralized per app,
 * so we only look in the backend workspace itself — never above it.
 */
function findEnvPath(): string {
	return path.resolve(process.cwd(), '.env');
}

/**
 * Parse a CORS allowlist from a comma-separated env value, e.g.
 *
 *   CORS_ORIGINS = http://localhost:5173, https://app.example.com, https://*.example.com
 *
 * Every entry is an origin: scheme + host (+ optional port), no path, query
 * or hash. A host may start with `*.` to allow any single subdomain label
 * (`https://*.example.com` allows `https://a.example.com`, not
 * `https://example.com` or `https://a.b.example.com`); the wildcard needs at
 * least two labels after it (or `localhost`), so `https://*.com` is refused.
 * Whitespace and trailing slashes are trimmed, empty entries and duplicates
 * dropped. An unset or blank value returns null (the caller falls back to the
 * app's own web URL). A malformed entry throws, so a typo fails the boot
 * loudly instead of silently loosening or dropping the allowlist.
 *
 * @returns normalized entries (strings; see {@link toCorsMatchers}), or null
 */
export function parseCorsOrigins(
	raw: string | null | undefined,
): string[] | null {
	const entries = (raw ?? '')
		.split(',')
		.map((entry) => entry.trim().replace(/\/+$/, ''))
		.filter((entry) => entry.length > 0);
	if (entries.length === 0) return null;

	const normalized = entries.map((entry) => ({ entry, origin: normalizeCorsEntry(entry) }));
	const invalid = normalized.filter((item) => item.origin === null).map((item) => item.entry);
	if (invalid.length > 0) {
		throw new Error(
			`Invalid CORS_ORIGINS: ${invalid.join(', ')} — every entry must be an ` +
				'http(s) origin without path/query, optionally with a leading "*." ' +
				'subdomain wildcard, comma separated ' +
				'(e.g. "http://localhost:5173,https://app.example.com,https://*.example.com").',
		);
	}
	return [...new Set(normalized.map((item) => item.origin as string))];
}

/** Placeholder label that stands in for `*` while the URL parser validates the rest. */
const WILDCARD_PLACEHOLDER = 'corswildcard0';

/**
 * One entry as the `Origin` header would spell it, or null when invalid.
 * `URL.origin` lowercases the host and drops a default port, matching the
 * header browsers send.
 */
function normalizeCorsEntry(entry: string): string | null {
	const wildcard = /^(https?:\/\/)\*\.(.+)$/i.exec(entry);
	const candidate = wildcard ? `${wildcard[1]}${WILDCARD_PLACEHOLDER}.${wildcard[2]}` : entry;
	if (!z.url().safeParse(candidate).success) return null;
	const url = new URL(candidate);
	if (
		!['http:', 'https:'].includes(url.protocol) ||
		url.pathname !== '/' ||
		url.search !== '' ||
		url.hash !== '' ||
		url.username !== '' ||
		url.password !== '' ||
		url.hostname.includes('*')
	) {
		return null;
	}
	if (!wildcard) return url.origin;

	// Only a leading `*.` on a DNS name: no IP literals, and no wildcard
	// directly under a top-level domain (`*.com`).
	const labels = url.hostname.split('.').slice(1);
	const isDnsName = labels.every((label) => /^[a-z0-9-]+$/.test(label)) && !/^\d+$/.test(labels[labels.length - 1] ?? '');
	if (!isDnsName || (labels.length < 2 && labels[0] !== 'localhost')) return null;
	return url.origin.replace(`//${WILDCARD_PLACEHOLDER}.`, '//*.');
}

/**
 * The `origin` option for the CORS plugin: exact entries stay strings, a
 * `*.` entry becomes an anchored RegExp over the whole `Origin` header that
 * matches exactly one DNS label in place of `*` (dots escaped, same scheme
 * and port).
 */
export function toCorsMatchers(origins: readonly string[]): Array<string | RegExp> {
	return origins.map((origin) => {
		if (!origin.includes('://*.')) return origin;
		const [scheme, rest] = origin.split('://*.') as [string, string];
		const escaped = rest.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
		return new RegExp(`^${scheme}://[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\\.${escaped}$`);
	});
}

export function loadEnvConfig(
	options?: dotenv.DotenvConfigOptions,
): TEnvConfig {
	const result = dotenv.config({
		path: options?.path ?? findEnvPath(),
		...options,
	});

	if (
		result.error &&
		(result.error as NodeJS.ErrnoException).code !== 'ENOENT'
	) {
		throw result.error;
	}

	dotenvExpand.expand(result);

	return EnvConfigSchema.parse({
		instance: {
			env: process.env.NODE_ENV ?? 'development',
			timezone: process.env.TZ ?? 'UTC',
		},

		app: {
			name: process.env.APP_NAME,
			id: process.env.APP_ID,
			secret: process.env.APP_SECRET,
			host: process.env.APP_HOST ?? '0.0.0.0',
			port: Number(process.env.APP_PORT ?? 3000),
			url: process.env.APP_URL || null,
			webUrl: process.env.WEB_ADMIN_URL || null,
			portalUrl: process.env.WEB_CUSTOMER_PORTAL_URL || null,
			employeeWebUrl: process.env.WEB_EMPLOYEE_URL || null,
			// ERP-0254: investor invitation links open the investor portal.
			investorWebUrl: process.env.WEB_INVESTOR_URL || null,
			logLevel: process.env.APP_LOG_LEVEL || null,
			// Encrypts stored secrets (webhook signing secrets, ADR-0034).
			key: process.env.APP_KEY || null,
			// Allowlist of credentialed CORS origins: comma-separated
			// `CORS_ORIGINS`. Null = unset or blank; callers fall back to the
			// web URL.
			corsOrigins: parseCorsOrigins(process.env.CORS_ORIGINS),
			// Self-hosted DiceBear API by default (docker-compose `dicebear`
			// service). Point at https://api.dicebear.com to use the public one.
			avatarApiUrl: process.env.AVATAR_API_URL || 'https://api.dicebear.com',
		},

		database: {
			host: process.env.POSTGRES_HOST,
			port: Number(process.env.POSTGRES_PORT ?? 5432),
			user: process.env.POSTGRES_USER,
			password: process.env.POSTGRES_PASSWORD,
			db: process.env.POSTGRES_DB,
			url: process.env.POSTGRES_URL || null,
			// On by default: every server start migrates, then seeds the
			// missing reference data (database/startup). `false` turns off.
			migrateOnStart: process.env.DB_MIGRATE_ON_START?.toLowerCase() !== 'false',
			seedOnStart: process.env.DB_SEED_ON_START?.toLowerCase() !== 'false',
		},

		redis: {
			host: process.env.REDIS_HOST ?? 'localhost',
			port: Number(process.env.REDIS_PORT ?? 6379),
			user: process.env.REDIS_USER || null,
			password: process.env.REDIS_PASSWORD || null,
			db: process.env.REDIS_DB == null ? null : Number(process.env.REDIS_DB),
			queueDb:
				process.env.REDIS_QUEUE_DB == null
					? 1
					: Number(process.env.REDIS_QUEUE_DB),
			url: process.env.REDIS_URL || null,
			cacheTtl:
				process.env.REDIS_CACHE_TTL == null
					? 5 * 60
					: Number(process.env.REDIS_CACHE_TTL),
		},

		s3: {
			accessKey: process.env.S3_ACCESS_KEY,
			secretKey: process.env.S3_SECRET_KEY,
			region: process.env.S3_REGION,
			bucket: process.env.S3_BUCKET,
			endpoint: process.env.S3_ENDPOINT || null,
			usePathStyle:
				process.env.S3_USE_PATH_STYLE == null
					? null
					: process.env.S3_USE_PATH_STYLE.toLowerCase() === 'true',
		},

		mail: {
			provider: process.env.MAIL_PROVIDER || null,
			// A transport block is only populated when its key env var is
			// present, so the resolver can auto-detect which provider to use.
			smtp: process.env.MAIL_SMTP_HOST
				? {
						host: process.env.MAIL_SMTP_HOST,
						port: Number(process.env.MAIL_SMTP_PORT ?? 587),
						user: process.env.MAIL_SMTP_USER || null,
						password: process.env.MAIL_SMTP_PASSWORD || null,
						secure:
							process.env.MAIL_SMTP_SECURE == null
								? null
								: process.env.MAIL_SMTP_SECURE.toLowerCase() === 'true',
					}
				: null,
			resend: process.env.MAIL_RESEND_API_KEY
				? { apiKey: process.env.MAIL_RESEND_API_KEY }
				: null,
			from: process.env.MAIL_FROM || null,
		},

		auth: {
			// First-admin bootstrap; empty = unset. The startup seed refuses these
			// defaults while no admin exists (database/startup/admin-credentials.ts).
			seedAdminEmail: process.env.INITIAL_ADMIN_EMAIL || 'admin@example.com',
			seedAdminUsername: process.env.INITIAL_ADMIN_USERNAME || 'admin',
			seedAdminPassword: process.env.INITIAL_ADMIN_PASSWORD || 'admin123456',
			social: {
				google: {
					clientId: process.env.GOOGLE_CLIENT_ID || null,
					clientSecret: process.env.GOOGLE_CLIENT_SECRET || null,
				},
			},
		},

		// ADR-0034 (BE-5-2): private targets only for local tests; the secrets
		// at rest use `app.key` (APP_KEY).
		webhooks: {
			allowPrivateTargets: process.env.WEBHOOK_ALLOW_PRIVATE_TARGETS?.toLowerCase() === 'true',
		},

		pdf: {
			// ERP-0067: headless Chromium for server-side PDFs; unset = no PDFs.
			chromiumPath: process.env.PDF_CHROMIUM_PATH || null,
			renderBaseUrl: process.env.PDF_RENDER_BASE_URL || process.env.WEB_ADMIN_URL || null,
			linkDays: process.env.PDF_LINK_DAYS == null ? 30 : Number(process.env.PDF_LINK_DAYS),
		},

		scheduler: {
			// Off by default: a unit test or a one-off script must never open a
			// Redis worker connection.
			enabled:
				process.env.SCHEDULER_ENABLED == null
					? false
					: process.env.SCHEDULER_ENABLED.toLowerCase() === 'true',
			lateSweepCron: process.env.SCHEDULER_LATE_SWEEP_CRON ?? '*/15 * * * *',
			retentionSweepCron:
				process.env.SCHEDULER_RETENTION_SWEEP_CRON ?? '0 3 * * *',
			// M04: daily license.due reminders, Asia/Jakarta clock (08:00 WIB).
			licenseDueCron: process.env.SCHEDULER_LICENSE_DUE_CRON ?? '0 8 * * *',
			salesFollowUpCron: process.env.SCHEDULER_SALES_FOLLOW_UP_CRON ?? '0 8 * * 1-5',
			billDueCron: process.env.SCHEDULER_BILL_DUE_CRON ?? '0 8 * * *',
			// ERP-0120: daily payroll draft tick (Asia/Jakarta, 01:00 WIB); the tick checks the payday.
			payrollCron: process.env.SCHEDULER_PAYROLL_CRON ?? '0 1 * * *',
			// B-44 (LK-3): the evening daily-report reminder, 16:00 Jakarta.
			workReportReminderCron: process.env.SCHEDULER_WORK_REPORT_REMINDER_CRON ?? '0 16 * * *',
			// ERP-0254: investor installment reminders (H-7, H-0), 08:00 Jakarta.
			investorInstallmentDueCron: process.env.SCHEDULER_INVESTOR_INSTALLMENT_DUE_CRON ?? '0 8 * * *',
			// B-35: the morning reminder for project tasks due tomorrow, 07:00 Jakarta.
			projectTaskDueCron: process.env.SCHEDULER_PROJECT_TASK_DUE_CRON ?? '0 7 * * *',
			// ADR-0034: business events older than 90 days are purged, 03:30 Jakarta.
			eventRetentionCron: process.env.SCHEDULER_EVENT_RETENTION_CRON ?? '30 3 * * *',
			guestPiiRetentionMonths:
				process.env.GUEST_PII_RETENTION_MONTHS == null
					? 24
					: Number(process.env.GUEST_PII_RETENTION_MONTHS),
			notificationRetentionCron:
				process.env.SCHEDULER_NOTIFICATION_RETENTION_CRON ?? '0 4 * * *',
			notificationRetentionDays:
				process.env.NOTIFICATION_RETENTION_DAYS == null
					? 90
					: Number(process.env.NOTIFICATION_RETENTION_DAYS),
		},

		paymentGateway: {
			provider: process.env.PAYMENT_GATEWAY_PROVIDER || null,
			expiryHours:
				process.env.PAYMENT_GATEWAY_EXPIRY_HOURS == null
					? 24
					: Number(process.env.PAYMENT_GATEWAY_EXPIRY_HOURS),
			successRedirectUrl: process.env.PAYMENT_GATEWAY_SUCCESS_URL || null,
			// A provider block is only populated when its key vars are present.
			xendit:
				process.env.PAYMENT_GATEWAY_XENDIT_SECRET_KEY &&
				process.env.PAYMENT_GATEWAY_XENDIT_CALLBACK_TOKEN
					? {
							baseUrl:
								process.env.PAYMENT_GATEWAY_XENDIT_BASE_URL ||
								'https://api.xendit.co',
							secretKey: process.env.PAYMENT_GATEWAY_XENDIT_SECRET_KEY,
							callbackToken: process.env.PAYMENT_GATEWAY_XENDIT_CALLBACK_TOKEN,
						}
					: null,
			singapay:
				process.env.PAYMENT_GATEWAY_SINGAPAY_PARTNER_ID &&
				process.env.PAYMENT_GATEWAY_SINGAPAY_CLIENT_SECRET
					? {
							baseUrl:
								process.env.PAYMENT_GATEWAY_SINGAPAY_BASE_URL ||
								'https://sandbox-payment-b2b.singapay.id',
							partnerId: process.env.PAYMENT_GATEWAY_SINGAPAY_PARTNER_ID,
							clientId: process.env.PAYMENT_GATEWAY_SINGAPAY_CLIENT_ID ?? '',
							clientSecret: process.env.PAYMENT_GATEWAY_SINGAPAY_CLIENT_SECRET,
							accountId: process.env.PAYMENT_GATEWAY_SINGAPAY_ACCOUNT_ID ?? '',
							webhookPath:
								process.env.PAYMENT_GATEWAY_SINGAPAY_WEBHOOK_PATH ||
								'/payments/gateway/singapay/webhook',
						}
					: null,
			fake: process.env.PAYMENT_GATEWAY_FAKE_SECRET
				? { secret: process.env.PAYMENT_GATEWAY_FAKE_SECRET }
				: null,
		},
	});
}
