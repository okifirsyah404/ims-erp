import * as dotenv from 'dotenv';
import * as dotenvExpand from 'dotenv-expand';
import * as fs from 'node:fs';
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
 * Path of the CORS allowlist file. Lives next to `.env` in the backend
 * workspace (gitignored — the committed template is `cors.example.json`);
 * override the location with `CORS_CONFIG_PATH` (e.g. a compose bind-mount
 * pointing somewhere else inside the container).
 */
function findCorsPath(): string {
	// Bun and turbo can start the backend with the repo root as cwd, not the
	// workspace: when the file is not there, fall back to this workspace's own
	// `cors.json` instead of silently answering "unset" (which allows every
	// origin).
	if (!process.env.CORS_CONFIG_PATH) {
		const fromCwd = path.resolve(process.cwd(), 'cors.json');
		if (fs.existsSync(fromCwd)) return fromCwd;
		return path.resolve(import.meta.dir, '../../cors.json');
	}
	return path.resolve(process.cwd(), process.env.CORS_CONFIG_PATH);
}

const CorsOriginListSchema = z
	.array(z.string().trim())
	// An origin is scheme + host (+ optional port) — no path, query, or hash.
	.refine(
		(entries) =>
			entries
				.filter((entry) => entry.length > 0)
				.every((entry) => {
					if (!z.url().safeParse(entry).success) return false;
					const url = new URL(entry);
					return url.pathname === '/' && !url.search && !url.hash;
				}),
		{
			message:
				'every entry must be an origin URL without path/query (e.g. https://app.example.com)',
		},
	)
	.transform((entries) => [
		...new Set(
			entries
				.map((entry) => entry.replace(/\/+$/, ''))
				.filter((entry) => entry.length > 0),
		),
	]);

/**
 * Shape of the gitignored `cors.json`:
 *
 *   { "allow": ["https://app.example.com"], "blacklist": ["https://spam.example"] }
 *
 * Both keys are optional; `blacklist` always wins over `allow` (an origin on
 * both lists is blocked). Every origin is scheme + host (+ optional port) —
 * no path, query, or hash.
 */
const CorsFileSchema = z
	.object({
		allow: CorsOriginListSchema.optional(),
		blacklist: CorsOriginListSchema.optional(),
	})
	.refine(
		(file) =>
			(file.allow != null && file.allow.length > 0) ||
			(file.blacklist != null && file.blacklist.length > 0),
		{ message: 'at least one of "allow" or "blacklist" must have entries' },
	)
	.transform((file) => {
		const blocked = new Set(file.blacklist ?? []);
		return (file.allow ?? []).filter((origin) => !blocked.has(origin));
	});

/**
 * Load the CORS allowlist from `cors.json`. A missing file (or an
 * accidentally-mounted directory) is not an error: the caller falls back to
 * the app's own web URL. A malformed file IS an error — a typo must fail the
 * boot loudly instead of silently loosening or dropping the allowlist.
 */
export function loadCorsOrigins(corsPath?: string): string[] | null {
	const resolved = corsPath ?? findCorsPath();
	let raw: string;
	try {
		raw = fs.readFileSync(resolved, 'utf8');
	} catch (error) {
		// ENOENT: file absent. EISDIR: compose creates a directory when the
		// bind-mount source does not exist on the host — treat both as "unset".
		const code = (error as NodeJS.ErrnoException).code;
		if (code === 'ENOENT' || code === 'EISDIR') return null;
		throw error;
	}

	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch (error) {
		throw new Error(
			`Invalid CORS allowlist at ${resolved} — JSON parse failed: ${(error as Error).message}`,
		);
	}

	const result = CorsFileSchema.safeParse(parsed);
	if (!result.success) {
		const detail = result.error.issues
			.map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
			.join('; ');
		throw new Error(
			`Invalid CORS allowlist at ${resolved} — ${detail}. ` +
				'Expected a JSON object like {"allow": ["https://app.example.com"], "blacklist": []}.',
		);
	}

	// An empty effective allowlist is meaningful ("block every origin"), so
	// only a missing/unreadable file maps to null (caller-side fallback).
	return result.data;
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
			webUrl: process.env.APP_WEB_URL || null,
			portalUrl: process.env.PORTAL_URL || null,
			// ERP-0254: investor invitation links open the investor portal.
			investorWebUrl: process.env.INVESTOR_WEB_URL || null,
			logLevel: process.env.APP_LOG_LEVEL || null,
			// Allowlist of credentialed CORS origins, loaded from the
			// gitignored `cors.json` (template: `cors.example.json`). Null =
			// missing or empty file; callers fall back to the web URL.
			corsOrigins: loadCorsOrigins(),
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
			// Dev-only bootstrap credentials; override via env in any shared env.
			seedAdminEmail: process.env.INITIAL_ADMIN_EMAIL ?? 'admin@example.com',
			seedAdminUsername: process.env.INITIAL_ADMIN_USERNAME ?? 'admin',
			seedAdminPassword: process.env.INITIAL_ADMIN_PASSWORD ?? 'admin123456',
			social: {
				google: {
					clientId: process.env.GOOGLE_CLIENT_ID || null,
					clientSecret: process.env.GOOGLE_CLIENT_SECRET || null,
				},
			},
		},

		integrations: {
			// M04: the n8n webhook that receives ERP events, and the shared
			// secret of its HMAC signature. Server config only; never logged.
			n8nWebhookUrl: process.env.N8N_WEBHOOK_URL || null,
			n8nWebhookSecret: process.env.N8N_WEBHOOK_SECRET || null,
			// M04 stage 2: WAHA posts chats to the ERP and sends the replies;
			// the AI provider is optional (none = hand every chat to an admin).
			wahaUrl: process.env.WAHA_URL || null,
			wahaApiKey: process.env.WAHA_API_KEY || null,
			wahaSession: process.env.WAHA_SESSION || 'default',
			wahaWebhookSecret: process.env.WAHA_WEBHOOK_SECRET || null,
			aiBaseUrl: process.env.AI_BASE_URL || null,
			aiApiKey: process.env.AI_API_KEY || null,
			aiModel: process.env.AI_MODEL || null,
		},

		pdf: {
			// ERP-0067: headless Chromium for server-side PDFs; unset = no PDFs.
			chromiumPath: process.env.PDF_CHROMIUM_PATH || null,
			renderBaseUrl: process.env.PDF_RENDER_BASE_URL || process.env.APP_WEB_URL || null,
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
				process.env.XENDIT_SECRET_KEY && process.env.XENDIT_CALLBACK_TOKEN
					? {
							baseUrl: process.env.XENDIT_BASE_URL || 'https://api.xendit.co',
							secretKey: process.env.XENDIT_SECRET_KEY,
							callbackToken: process.env.XENDIT_CALLBACK_TOKEN,
						}
					: null,
			singapay:
				process.env.SINGAPAY_PARTNER_ID && process.env.SINGAPAY_CLIENT_SECRET
					? {
							baseUrl:
								process.env.SINGAPAY_BASE_URL ||
								'https://sandbox-payment-b2b.singapay.id',
							partnerId: process.env.SINGAPAY_PARTNER_ID,
							clientId: process.env.SINGAPAY_CLIENT_ID ?? '',
							clientSecret: process.env.SINGAPAY_CLIENT_SECRET,
							accountId: process.env.SINGAPAY_ACCOUNT_ID ?? '',
							webhookPath:
								process.env.SINGAPAY_WEBHOOK_PATH ||
								'/payments/gateway/singapay/webhook',
						}
					: null,
			fake: process.env.PAYMENT_GATEWAY_FAKE_SECRET
				? { secret: process.env.PAYMENT_GATEWAY_FAKE_SECRET }
				: null,
		},
	});
}
