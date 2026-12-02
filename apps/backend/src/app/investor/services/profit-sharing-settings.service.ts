import {
	PROFIT_SHARING_FREQUENCIES,
	type ProfitSharingFrequency,
	type TProfitSharingSettingsSelect,
} from '@drizzle/schemas/investor.schema';
import { type ITransactionRunner, TRANSACTION_RUNNER_TOKEN } from '@providers/database/transaction-runner';
import type { AuditWriter } from '@shared/audit';
import { businessDateOf } from '@utils/business-date.util';
import { inject, injectable } from 'tsyringe';
import { INVESTOR_AUDIT_WRITER_TOKEN, INVESTOR_PROFIT_SHARING_SETTINGS_REPOSITORY_TOKEN } from '../constants/di';
import type { TInvestorActor } from '../contracts/investor-actor';
import type { TProfitSharingSettingsCreateBody, TProfitSharingSettingsState } from '../contracts/profit-sharing.contract';
import type { IProfitSharingSettingsRepository } from '../contracts/profit-sharing.repository.interface';
import { ProfitSharingSettingsUsedError } from '../errors/profit-sharing.errors';
import { nextEffectiveFrom } from '../utils/profit-sharing-calendar';

const actorOf = (actor: TInvestorActor) => ({ userId: actor.userId, email: actor.email, ip: actor.ip, userAgent: actor.userAgent });

/** The version in effect on `date`: the latest one effective on or before it. */
export function versionAt(
	versions: readonly TProfitSharingSettingsSelect[],
	date: string,
): TProfitSharingSettingsSelect | null {
	let found: TProfitSharingSettingsSelect | null = null;
	for (const version of versions) {
		if (version.effectiveFrom <= date && (!found || version.effectiveFrom > found.effectiveFrom)) found = version;
	}
	return found;
}

/**
 * The versioned profit-sharing settings (ERP-0254, G6–G11): frequency,
 * investor share, reserve and minimum cash balance.
 *
 * @remarks
 * A change never touches a running period: the new version takes effect at
 * the next calendar boundary after today of the larger of the current and the
 * new frequency (`nextEffectiveFrom`). Saving again before that date replaces
 * the pending version (same date), and drops any later pending version: the
 * latest decision wins. A version a calculated period uses is never replaced.
 */
@injectable()
export class ProfitSharingSettingsService {
	constructor(
		@inject(INVESTOR_PROFIT_SHARING_SETTINGS_REPOSITORY_TOKEN) private readonly settings: IProfitSharingSettingsRepository,
		@inject(INVESTOR_AUDIT_WRITER_TOKEN) private readonly audit: Pick<AuditWriter, 'recordInTx'>,
		@inject(TRANSACTION_RUNNER_TOKEN) private readonly transactions: ITransactionRunner,
	) {}

	async state(today: string = businessDateOf()): Promise<TProfitSharingSettingsState> {
		const versions = await this.settings.listAll();
		const current = versionAt(versions, today);
		const nextFrom = Object.fromEntries(
			PROFIT_SHARING_FREQUENCIES.map((frequency) => [frequency, nextEffectiveFrom(today, frequency, current?.frequency ?? null)]),
		) as Record<ProfitSharingFrequency, string>;
		return { versions, current, nextEffectiveFrom: nextFrom };
	}

	/** Saves a new version effective from the next boundary; see the class remarks. */
	async create(
		actor: TInvestorActor,
		body: TProfitSharingSettingsCreateBody,
		today: string = businessDateOf(),
	): Promise<TProfitSharingSettingsSelect> {
		return this.transactions.run(async (tx) => {
			const versions = await this.settings.listAll(tx);
			const current = versionAt(versions, today);
			const effectiveFrom = nextEffectiveFrom(today, body.frequency, current?.frequency ?? null);
			const pending = versions.filter((version) => version.effectiveFrom >= effectiveFrom);
			for (const version of pending) {
				if (await this.settings.isUsed(version.id, tx)) throw new ProfitSharingSettingsUsedError();
			}
			const values = {
				frequency: body.frequency,
				investorShareBps: body.investorShareBps,
				reserveBps: body.reserveBps,
				minCashBalance: body.minCashBalance,
				note: body.note,
				createdBy: actor.userId,
			};
			const sameDate = pending.find((version) => version.effectiveFrom === effectiveFrom);
			for (const version of pending) {
				if (version !== sameDate) await this.settings.softDelete(version.id, tx);
			}
			const saved = sameDate
				? ((await this.settings.update(sameDate.id, values, tx)) ?? sameDate)
				: await this.settings.insert({ effectiveFrom, ...values }, tx);
			await this.audit.recordInTx(
				{
					actor: actorOf(actor),
					action: 'profit_sharing_settings.updated',
					targetType: 'profit_sharing_settings',
					targetId: saved.id,
					organizationId: actor.organizationId,
					meta: {
						effectiveFrom,
						frequency: body.frequency,
						investorShareBps: body.investorShareBps,
						reserveBps: body.reserveBps,
						minCashBalance: body.minCashBalance,
						previous: current ? { frequency: current.frequency, investorShareBps: current.investorShareBps, reserveBps: current.reserveBps } : null,
						replaced: pending.map((version) => version.id),
					},
				},
				tx,
			);
			return saved;
		});
	}
}
