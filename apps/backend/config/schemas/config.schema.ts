import { z } from 'zod';

export const InstanceConfigSchema = z.object({
	env: z.enum([
		'local',
		'dev',
		'development',
		'staging',
		'prod',
		'production',
		'test',
	]),
	timezone: z.string().min(1),
});

export const AppConfigSchema = z.object({
	name: z.string().min(1),
	id: z.string().min(1),
	secret: z.string().min(1),
	host: z.string().min(1),
	port: z.number().int().min(1).max(65535),
	url: z.url().nullish(),
	/**
	 * Base URL of the admin web app — where invitation claim links point.
	 * Falls back to `url` when unset (single-origin deployments).
	 */
	webUrl: z.url().nullish(),
	/**
	 * Base URL of the customer portal (website repo, ERP-0022) — where the
	 * portal's "set your password" links point; trusted by Better Auth.
	 */
	portalUrl: z.url().nullish(),
	/**
	 * Base URL of the employee portal (apps/web-employee, B-51) — trusted by
	 * Better Auth so portal sign-ins pass its origin check.
	 */
	employeeWebUrl: z.url().nullish(),
	/**
	 * Base URL of the investor portal (apps/web-investor, ERP-0254) — where
	 * investor invitation links point (`<url>/invite/<token>`).
	 */
	investorWebUrl: z.url().nullish(),
	logLevel: z.enum(['debug', 'info', 'warn', 'error']).nullish(),
	/**
	 * `APP_KEY`: 32-byte key (64 hex chars or base64) that encrypts stored
	 * secrets (the webhook signing secrets, ADR-0034). Null = webhooks cannot
	 * be created or signed.
	 */
	key: z.string().min(1).nullish(),
	/** CORS allowlist parsed from the comma-separated `CORS_ORIGINS` env value. */
	corsOrigins: z.array(z.string()).nullish(),
	/** Base URL of the DiceBear HTTP API used to render avatars. */
	avatarApiUrl: z.url(),
});

export const DatabaseConfigSchema = z.object({
	host: z.string().min(1),
	port: z.number().int().min(1).max(65535),
	user: z.string().min(1),
	password: z.string(),
	db: z.string().min(1),
	url: z.url().nullish(),
	/** `DB_MIGRATE_ON_START`: apply pending migrations before the server listens. */
	migrateOnStart: z.boolean(),
	/** `DB_SEED_ON_START`: insert missing reference data after migrating. */
	seedOnStart: z.boolean(),
});

export const RedisConfigSchema = z.object({
	host: z.string().min(1),
	port: z.number().int().min(1).max(65535),
	user: z.string().nullish(),
	password: z.string().nullish(),
	db: z.number().int().min(0).nullish(),
	queueDb: z.number().int().min(0).nullish(),
	url: z.url().nullish(),
	cacheTtl: z.number().int().min(0),
});

export const S3ConfigSchema = z.object({
	accessKey: z.string().min(1),
	secretKey: z.string().min(1),
	region: z.string().min(1),
	bucket: z.string().min(1),
	endpoint: z.string().url().nullish(),
	usePathStyle: z.boolean().nullish(),
});

export const MailConfigSchema = z.object({
	/**
	 * Explicit transport selection. When null the resolver auto-detects:
	 * resend when an API key is present, else smtp when a host is present.
	 */
	provider: z.enum(['smtp', 'resend']).nullish(),
	smtp: z
		.object({
			host: z.string().min(1),
			port: z.number().int().min(1).max(65535),
			user: z.string().nullish(),
			password: z.string().nullish(),
			secure: z.boolean().nullish(),
		})
		.nullish(),
	resend: z
		.object({
			apiKey: z.string().min(1),
		})
		.nullish(),
	/** Envelope sender, e.g. `"ERP <noreply@example.com>"`. */
	from: z.string().min(1).nullish(),
});

/**
 * Bootstrap/auth configuration. Seed credentials are dev-only defaults
 * overridable by env; values are never logged.
 */
export const AuthConfigSchema = z.object({
	seedAdminEmail: z.string().email(),
	seedAdminUsername: z.string().min(1),
	seedAdminPassword: z.string().min(8),
	/**
	 * Social login providers. A provider is enabled only when both of its
	 * credentials are present; unset vars simply leave it disabled.
	 */
	social: z
		.object({
			google: z
				.object({
					clientId: z.string().min(1).nullish(),
					clientSecret: z.string().min(1).nullish(),
				})
				.nullish(),
		})
		.nullish(),
});

/**
 * Background scheduler configuration (first introduced by S4).
 *
 * @remarks
 * `enabled` defaults to `false` so unit tests and one-off scripts never open a
 * Redis worker connection. `guestPiiRetentionMonths` is the OPEN-2 window,
 * expressed as config rather than a constant in the sweep so the answer can
 * change without a redeploy of new code.
 */
export const SchedulerConfigSchema = z.object({
	enabled: z.boolean(),
	/** Cron for the late-return sweep; every 15 minutes by default (§8). */
	lateSweepCron: z.string().min(1),
	/** Cron for the guest-PII retention sweep; daily by default (§11). */
	retentionSweepCron: z.string().min(1),
	/** Cron (Asia/Jakarta) for the daily `license.due` reminders; 08:00 by default (M04). */
	licenseDueCron: z.string().min(1),
	/** ERP-0066: lead and quotation follow-up reminders (Asia/Jakarta, weekdays). */
	salesFollowUpCron: z.string().min(1),
	/** ERP-0012: daily `supplier_bill.due` reminders (Asia/Jakarta). */
	billDueCron: z.string().min(1),
	/** ERP-0120: daily payroll draft tick (Asia/Jakarta); the tick checks the configured payday. */
	payrollCron: z.string().min(1),
	workReportReminderCron: z.string().min(1),
	/** ERP-0254: daily investor installment reminders, H-7 and H-0 (Asia/Jakarta). */
	investorInstallmentDueCron: z.string().min(1),
	/** B-35: daily reminder for project tasks due tomorrow (Asia/Jakarta). */
	projectTaskDueCron: z.string().min(1),
	/** ADR-0034 (DB-5-2): daily purge of business events older than 90 days. */
	eventRetentionCron: z.string().min(1),
	/** Guest PII is nulled this many months after `closed_at`. */
	guestPiiRetentionMonths: z.number().int().min(1),
	/** Cron for the read-notification prune; daily by default. */
	notificationRetentionCron: z.string().min(1),
	/** Read notifications are hard-deleted this many days after `read_at`. */
	notificationRetentionDays: z.number().int().min(1),
});

/**
 * ERP-0067: server-side PDFs of print views (headless Chromium).
 *
 * @remarks
 * No Chromium path or no render base URL = PDFs are off and `quotation.sent`
 * goes out without a link. `renderBaseUrl` is where Chromium opens the web
 * admin's public print routes (defaults to `WEB_ADMIN_URL`).
 */
export const PdfConfigSchema = z.object({
	chromiumPath: z.string().min(1).nullable(),
	renderBaseUrl: z.url().nullable(),
	/** Days a generated PDF's public link stays valid. */
	linkDays: z.number().int().min(1).max(365),
});

/**
 * Payment gateway (ERP-0020, ADR-0021). `provider` picks where new checkouts
 * are opened; every provider whose credentials are present can still receive
 * webhooks, so checkouts opened before a switch settle. Null provider = online
 * payment off. Values are secrets and never logged.
 */
export const PaymentGatewayConfigSchema = z.object({
	provider: z.enum(['xendit', 'singapay', 'fake']).nullish(),
	/** Checkout lifetime at the provider. */
	expiryHours: z.number().int().min(1).max(24 * 30),
	/** Where the provider sends the customer after paying (optional). */
	successRedirectUrl: z.string().url().nullish(),
	xendit: z
		.object({
			baseUrl: z.string().url(),
			secretKey: z.string().min(1),
			/** Dashboard "webhook verification token" (x-callback-token). */
			callbackToken: z.string().min(1),
		})
		.nullish(),
	singapay: z
		.object({
			baseUrl: z.string().url(),
			/** Merchant API key, sent as X-PARTNER-ID. */
			partnerId: z.string().min(1),
			clientId: z.string().min(1),
			clientSecret: z.string().min(1),
			/** The merchant account (ULID) that receives the money. */
			accountId: z.string().min(1),
			/** Path + query of the webhook URL as configured at SingaPay (signed). */
			webhookPath: z.string().startsWith('/'),
		})
		.nullish(),
	/** Local only: HMAC secret of the fake provider's webhook. */
	fake: z.object({ secret: z.string().min(16) }).nullish(),
});

/**
 * ADR-0034 (BE-5-2): webhook signing secrets are stored encrypted with
 * `app.key` (`APP_KEY`). `allowPrivateTargets` lets a local receiver
 * (`http://localhost`) be used in development; it must stay off anywhere
 * else (SSRF).
 */
export const WebhookConfigSchema = z.object({
	allowPrivateTargets: z.boolean(),
});

export const EnvConfigSchema = z.object({
	instance: InstanceConfigSchema,
	app: AppConfigSchema,
	database: DatabaseConfigSchema,
	redis: RedisConfigSchema,
	s3: S3ConfigSchema,
	mail: MailConfigSchema,
	auth: AuthConfigSchema,
	scheduler: SchedulerConfigSchema,
	paymentGateway: PaymentGatewayConfigSchema,
	pdf: PdfConfigSchema,
	webhooks: WebhookConfigSchema,
});

export type TInstanceConfig = z.infer<typeof InstanceConfigSchema>;
export type TAppConfig = z.infer<typeof AppConfigSchema>;
export type TDatabaseConfig = z.infer<typeof DatabaseConfigSchema>;
export type TRedisConfig = z.infer<typeof RedisConfigSchema>;
export type TS3Config = z.infer<typeof S3ConfigSchema>;
export type TMailConfig = z.infer<typeof MailConfigSchema>;
export type TAuthConfig = z.infer<typeof AuthConfigSchema>;
export type TSchedulerConfig = z.infer<typeof SchedulerConfigSchema>;
export type TPdfConfig = z.infer<typeof PdfConfigSchema>;
export type TWebhookConfig = z.infer<typeof WebhookConfigSchema>;
export type TPaymentGatewayConfig = z.infer<typeof PaymentGatewayConfigSchema>;
export type TEnvConfig = z.infer<typeof EnvConfigSchema>;
