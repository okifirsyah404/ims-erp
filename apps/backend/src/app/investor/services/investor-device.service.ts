import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import {
	hashDeviceToken,
	newDeviceToken,
	signDeviceToken,
	TRUSTED_DEVICE_TTL_MS,
} from '@authorization/investor-device-cookie';
import type { IInvestorPortalResolver, TPortalInvestor } from '@authorization/investor-portal-resolver';
import type { ICacheClient } from '@cache/cache.client';
import { CACHE_CLIENT_TOKEN } from '@di/tokens';
import type { TTrustedDeviceSelect } from '@drizzle/schemas/investor.schema';
import type { LanguageCode } from '@ims-erp/locales';
import type { IPasswordChangeListener } from '@providers/better-auth/password-change';
import { inject, injectable } from 'tsyringe';
import type { AuditWriter, TAuditActor } from '@shared/audit';
import {
	INVESTOR_AUDIT_WRITER_TOKEN,
	INVESTOR_DEVICE_CODE_MAILER_TOKEN,
	INVESTOR_REPOSITORY_TOKEN,
	INVESTOR_TRUSTED_DEVICE_REPOSITORY_TOKEN,
} from '../constants/di';
import type { IInvestorRepository } from '../contracts/investor.repository.interface';
import type { TDeviceVerifyBody, TTrustedDeviceView } from '../contracts/portal.contract';
import type { ITrustedDeviceRepository } from '../contracts/portal.repository.interface';
import {
	InvestorDeviceCodeError,
	InvestorDeviceNotFoundError,
	InvestorDeviceRateLimitError,
} from '../errors/portal.errors';

/** A device code works 5 minutes (decision 14). */
export const DEVICE_CODE_TTL_SECONDS = 300;
/** Wrong attempts allowed per code. */
export const DEVICE_CODE_MAX_ATTEMPTS = 5;
/** One new code per investor per minute. */
export const DEVICE_CODE_RESEND_SECONDS = 60;
/** `last_used_at` is rewritten at most this often, not on every request. */
const TOUCH_INTERVAL_MS = 5 * 60 * 1000;

/** Sends the device code email; tests pass a double. */
export type TInvestorDeviceCodeMailer = (input: {
	to: string;
	name: string;
	code: string;
	language?: LanguageCode;
}) => Promise<void>;

/** Default mailer: renders the code email and puts it on the mail queue. */
export const queueInvestorDeviceCodeMail: TInvestorDeviceCodeMailer = async (input) => {
	const [{ renderInvestorDeviceCodeEmail }, { dispatchMail }] = await Promise.all([
		import('@providers/mailer/mailer.templates'),
		import('@providers/mailer/mailer.queue'),
	]);
	await dispatchMail({
		to: input.to,
		...(await renderInvestorDeviceCodeEmail({ name: input.name, code: input.code, language: input.language })),
	});
};

/** The open challenge of an investor, kept in Redis (never the code itself). */
type TPendingChallenge = { codeHash: string; attempts: number; expiresAt: number };

const challengeKey = (investorId: string) => `investor:device-code:${investorId}`;
const resendKey = (investorId: string) => `investor:device-code-sent:${investorId}`;
/** Salted with the investor, so the same code of two investors never hashes alike. */
const hashCode = (investorId: string, code: string) => createHash('sha256').update(`${investorId}:${code}`).digest('hex');

/**
 * Trusted devices of the investor portal (ERP-0254, IV-9, decision 14).
 *
 * @remarks
 * - {@link challenge}: an 8-digit code, emailed, kept hashed in Redis for 5
 *   minutes; one new code per minute.
 * - {@link verify}: the right code (at most 5 tries) creates a
 *   `trusted_devices` row valid 30 days and returns the signed cookie value;
 *   only the SHA-256 of the device token is stored.
 * - Also the guard's {@link IInvestorPortalResolver} (investor of a login,
 *   device of a cookie) and the {@link IPasswordChangeListener} that revokes
 *   every device of the investor when its password changes.
 */
@injectable()
export class InvestorDeviceService implements IInvestorPortalResolver, IPasswordChangeListener {
	/** Clock; tests move it. */
	now: () => Date = () => new Date();

	constructor(
		@inject(INVESTOR_TRUSTED_DEVICE_REPOSITORY_TOKEN) private readonly devices: ITrustedDeviceRepository,
		@inject(INVESTOR_REPOSITORY_TOKEN)
		private readonly investors: Pick<IInvestorRepository, 'findByUserId' | 'revokeTrustedDevices'>,
		@inject(CACHE_CLIENT_TOKEN) private readonly cache: Pick<ICacheClient, 'get' | 'set' | 'del'>,
		@inject(INVESTOR_DEVICE_CODE_MAILER_TOKEN) private readonly mailCode: TInvestorDeviceCodeMailer,
		/** Device verification and revocation are audited; optional so unit tests may omit it. */
		@inject(INVESTOR_AUDIT_WRITER_TOKEN) private readonly audit?: Pick<AuditWriter, 'record'>,
	) {}

	/** One audit row for a device change (the writer never throws into the request). */
	private async recordDevice(
		action: 'investor_device.verified' | 'investor_device.revoked',
		actor: TAuditActor | undefined,
		investorId: string,
		deviceId: string,
		meta: Record<string, unknown> = {},
	): Promise<void> {
		if (!actor) return;
		await this.audit?.record({
			actor,
			action,
			targetType: 'investor',
			targetId: investorId,
			organizationId: null,
			meta: { deviceId, ...meta },
		});
	}

	/* ------------------------------------------------------- guard resolver */

	async findByUserId(userId: string): Promise<TPortalInvestor | null> {
		const row = await this.investors.findByUserId(userId);
		return row ? { id: row.id, code: row.code, name: row.name, email: row.email, status: row.status } : null;
	}

	async touchTrustedDevice(investorId: string, tokenHash: string): Promise<{ id: string } | null> {
		const now = this.now();
		const device = await this.devices.findLiveByHash(investorId, tokenHash, now);
		if (!device) return null;
		if (!device.lastUsedAt || now.getTime() - device.lastUsedAt.getTime() > TOUCH_INTERVAL_MS) {
			await this.devices.touch(device.id, now);
		}
		return { id: device.id };
	}

	/* -------------------------------------------------------- verification */

	/**
	 * Emails a new 8-digit code to the investor.
	 *
	 * @throws {InvestorDeviceRateLimitError} A code was sent less than a minute ago
	 */
	async challenge(investor: Pick<TPortalInvestor, 'id' | 'name' | 'email'>, language?: LanguageCode): Promise<{ expiresAt: Date }> {
		const now = this.now().getTime();
		const sent = await this.cache.get<{ sentAt: number }>(resendKey(investor.id));
		if (sent && now - sent.sentAt < DEVICE_CODE_RESEND_SECONDS * 1000) {
			throw new InvestorDeviceRateLimitError(Math.ceil((sent.sentAt + DEVICE_CODE_RESEND_SECONDS * 1000 - now) / 1000));
		}
		const code = String(randomInt(0, 100_000_000)).padStart(8, '0');
		const expiresAt = now + DEVICE_CODE_TTL_SECONDS * 1000;
		await this.cache.set<TPendingChallenge>(
			challengeKey(investor.id),
			{ codeHash: hashCode(investor.id, code), attempts: 0, expiresAt },
			DEVICE_CODE_TTL_SECONDS,
		);
		await this.mailCode({ to: investor.email, name: investor.name, code, language });
		// Only a code that left the building blocks the next one.
		await this.cache.set(resendKey(investor.id), { sentAt: now }, DEVICE_CODE_RESEND_SECONDS);
		return { expiresAt: new Date(expiresAt) };
	}

	/**
	 * Checks the emailed code and trusts the device for 30 days.
	 *
	 * @returns The new device and the signed value of its cookie
	 * @throws {InvestorDeviceCodeError} Wrong code (with the attempts left), or
	 *   no open code (never asked, expired, verified, or out of attempts)
	 */
	async verify(
		investorId: string,
		body: TDeviceVerifyBody,
		actor?: TAuditActor,
	): Promise<{ device: TTrustedDeviceSelect; cookieValue: string }> {
		const key = challengeKey(investorId);
		const pending = await this.cache.get<TPendingChallenge>(key);
		const now = this.now();
		if (!pending || pending.expiresAt <= now.getTime()) {
			if (pending) await this.cache.del(key);
			throw InvestorDeviceCodeError.expired();
		}
		const given = Buffer.from(hashCode(investorId, body.code));
		const expected = Buffer.from(pending.codeHash);
		if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
			const attempts = pending.attempts + 1;
			const attemptsLeft = DEVICE_CODE_MAX_ATTEMPTS - attempts;
			if (attemptsLeft <= 0) await this.cache.del(key);
			else {
				const ttl = Math.max(1, Math.ceil((pending.expiresAt - now.getTime()) / 1000));
				await this.cache.set<TPendingChallenge>(key, { ...pending, attempts }, ttl);
			}
			throw InvestorDeviceCodeError.invalid(Math.max(0, attemptsLeft));
		}
		await this.cache.del(key);
		const token = newDeviceToken();
		const device = await this.devices.insert({
			investorId,
			tokenHash: hashDeviceToken(token),
			label: body.label,
			verifiedAt: now,
			lastUsedAt: now,
			expiresAt: new Date(now.getTime() + TRUSTED_DEVICE_TTL_MS),
		});
		await this.recordDevice('investor_device.verified', actor, investorId, device.id, { label: device.label });
		return { device, cookieValue: signDeviceToken(token) };
	}

	/* ------------------------------------------------------------ profile */

	async list(investorId: string, currentDeviceId: string | null): Promise<TTrustedDeviceView[]> {
		const rows = await this.devices.listLive(investorId, this.now());
		return rows.map((row) => ({
			id: row.id,
			label: row.label,
			verifiedAt: row.verifiedAt,
			lastUsedAt: row.lastUsedAt,
			expiresAt: row.expiresAt,
			current: row.id === currentDeviceId,
		}));
	}

	/**
	 * The investor revokes one of its devices (`revoke_reason = investor`).
	 *
	 * @returns Whether it was the device of this request (its cookie is then cleared)
	 * @throws {InvestorDeviceNotFoundError} Not a live device of this investor
	 */
	async revoke(
		investorId: string,
		deviceId: string,
		currentDeviceId: string | null,
		actor?: TAuditActor,
	): Promise<{ revoked: true; current: boolean }> {
		if (!(await this.devices.revoke(investorId, deviceId, 'investor'))) throw new InvestorDeviceNotFoundError();
		await this.recordDevice('investor_device.revoked', actor, investorId, deviceId, { reason: 'investor' });
		return { revoked: true, current: deviceId === currentDeviceId };
	}

	/* ---------------------------------------------------- password changes */

	/** Every trusted device of the user's investor stops being trusted (decision 14). */
	async passwordChanged(userId: string): Promise<void> {
		const investor = await this.investors.findByUserId(userId);
		if (investor) await this.investors.revokeTrustedDevices(investor.id, 'password_changed');
	}
}
