import type { TTx } from '@drizzle/types';
import { type IObjectStorage, OBJECT_STORAGE_TOKEN } from '@providers/s3/object-storage';
import { type ITransactionRunner, TRANSACTION_RUNNER_TOKEN } from '@providers/database/transaction-runner';
import { inject, injectable } from 'tsyringe';
import { CHART_OF_ACCOUNT_REPOSITORY_TOKEN, POSTING_RULE_SERVICE_TOKEN, TRAVEL_SETTING_REPOSITORY_TOKEN } from '../constants/di';
import type { IChartOfAccountRepository } from '../contracts/chart-of-account.repository.interface';
import type {
	ITravelSettingRepository,
	TPreparedTravelLine,
	TTravelLineInput,
	TTravelSettingsUpdate,
	TTravelSettingsView,
} from '../contracts/travel-setting.contract';
import { ExpenseClaimAccountError } from '../errors/expense.errors';
import { TravelReasonRequiredError, TravelReceiptFileError, TravelReceiptRequiredError } from '../errors/travel.errors';
import { cleanReceiptFileName, RECEIPT_FILE_MAX_BYTES, sniffReceiptFile } from '../utils/receipt-file.util';
import { checkTravelLimits, TRAVEL_REASON_MIN_LENGTH, travelReceiptRequired } from '../utils/travel-limit.util';
import type { PostingRuleService } from './posting-rule.service';

/** Presigned receipt links live this long (seconds). */
const RECEIPT_URL_TTL_SECONDS = 600;

/**
 * Travel settings and travel lines (M09-19, BP-2 to BP-5).
 *
 * @remarks
 * - Settings -> Travel: the owner sets the two meal allowances (B-48 reads
 *   them for the daily allowance) and at most one limit per category.
 * - {@link TravelSettingService.prepareLines} turns portal lines into rows
 *   for a settlement or claim: the limit check (a line over the limit needs
 *   a reason, BP-4), the receipt rule (every category but meal, BP-3), the
 *   expense account (the `project_cogs` rule for the category, the same
 *   account a project cost form entry would use, BP-1/BP-5) and the
 *   uploaded receipt. Everything is validated before the first upload.
 */
@injectable()
export class TravelSettingService {
	constructor(
		@inject(TRAVEL_SETTING_REPOSITORY_TOKEN) private readonly repo: ITravelSettingRepository,
		@inject(TRANSACTION_RUNNER_TOKEN) private readonly transactions: ITransactionRunner,
		@inject(OBJECT_STORAGE_TOKEN) private readonly storage: Pick<IObjectStorage, 'put' | 'presignGet'>,
		@inject(POSTING_RULE_SERVICE_TOKEN) private readonly rules: Pick<PostingRuleService, 'resolveAccountId'>,
		@inject(CHART_OF_ACCOUNT_REPOSITORY_TOKEN) private readonly accounts: Pick<IChartOfAccountRepository, 'findAccountById'>,
	) {}

	async get(organizationId: string, tx?: TTx): Promise<TTravelSettingsView> {
		const [settings, limits] = await Promise.all([this.repo.findSettings(organizationId, tx), this.repo.listLimits(organizationId, tx)]);
		return {
			mealAllowanceInTown: settings?.mealAllowanceInTown ?? null,
			mealAllowanceOutOfTown: settings?.mealAllowanceOutOfTown ?? null,
			limits: limits.map((limit) => ({ travelCategory: limit.travelCategory, unit: limit.unit, limitAmount: limit.limitAmount })),
			updatedAt: settings?.updatedAt ?? null,
		};
	}

	/**
	 * Saves the settings in one transaction: the meal allowances, then the
	 * limits as a set (changed rows updated, new ones inserted, the rest
	 * soft-deleted).
	 */
	async update(ctx: { organizationId: string; actorUserId: string }, input: TTravelSettingsUpdate): Promise<TTravelSettingsView> {
		return this.transactions.run(async (tx) => {
			await this.repo.saveSettings(
				ctx.organizationId,
				{ mealAllowanceInTown: input.mealAllowanceInTown, mealAllowanceOutOfTown: input.mealAllowanceOutOfTown, updatedBy: ctx.actorUserId },
				tx,
			);
			const live = await this.repo.listLimits(ctx.organizationId, tx);
			for (const limit of input.limits) {
				const existing = live.find((row) => row.travelCategory === limit.travelCategory);
				if (!existing) {
					await this.repo.insertLimit({ organizationId: ctx.organizationId, ...limit, updatedBy: ctx.actorUserId }, tx);
				} else if (existing.unit !== limit.unit || existing.limitAmount !== limit.limitAmount) {
					await this.repo.updateLimit(existing.id, { unit: limit.unit, limitAmount: limit.limitAmount, updatedBy: ctx.actorUserId }, tx);
				}
			}
			for (const row of live) {
				if (!input.limits.some((limit) => limit.travelCategory === row.travelCategory)) {
					await this.repo.removeLimit(row.id, ctx.actorUserId, tx);
				}
			}
			return this.get(ctx.organizationId, tx);
		});
	}

	/** A short-lived link to a stored receipt, or `null`. */
	receiptUrl(storageKey: string | null, fileName: string | null): string | null {
		return storageKey
			? this.storage.presignGet(storageKey, { fileName: fileName ?? 'nota', expiresIn: RECEIPT_URL_TTL_SECONDS, inline: true })
			: null;
	}

	/**
	 * Validates and prepares portal travel lines (see the class remarks).
	 * `receipts` maps a 0-based line index to its file; `keyPrefix` places the
	 * stored files (for example `finance/claims/<uuid>`).
	 */
	async prepareLines(
		organizationId: string,
		eventType: 'finance.advance_settled' | 'finance.expense_claim_approved',
		lines: readonly TTravelLineInput[],
		receipts: ReadonlyMap<number, File>,
		keyPrefix: string,
	): Promise<TPreparedTravelLine[]> {
		const { limits } = await this.get(organizationId);
		const verdicts = checkTravelLimits(lines, limits);
		lines.forEach((line, index) => {
			if (verdicts[index]!.isOverLimit && (line.overLimitReason ?? '').length < TRAVEL_REASON_MIN_LENGTH) {
				throw new TravelReasonRequiredError(index + 1);
			}
		});
		const files = new Map<number, { file: File; contentType: string; ext: string }>();
		for (const [index, line] of lines.entries()) {
			const file = receipts.get(index);
			if (!file || file.size === 0) {
				if (file && file.size === 0) throw new TravelReceiptFileError(index + 1, 'empty');
				if (travelReceiptRequired(line.travelCategory)) throw new TravelReceiptRequiredError(index + 1);
				continue;
			}
			if (file.size > RECEIPT_FILE_MAX_BYTES) throw new TravelReceiptFileError(index + 1, 'size');
			const type = sniffReceiptFile(new Uint8Array(await file.slice(0, 16).arrayBuffer()));
			if (!type) throw new TravelReceiptFileError(index + 1, 'type');
			files.set(index, { file, ...type });
		}
		const accountCodes = new Map<string, string>();
		for (const category of new Set(lines.map((line) => line.travelCategory))) {
			accountCodes.set(category, await this.expenseAccountCode(organizationId, eventType, category));
		}

		const prepared: TPreparedTravelLine[] = [];
		for (const [index, line] of lines.entries()) {
			const stored = files.get(index);
			let receipt: { key: string; name: string; type: string } | null = null;
			if (stored) {
				const key = `${keyPrefix}/${crypto.randomUUID()}.${stored.ext}`;
				await this.storage.put(key, stored.file, stored.contentType);
				receipt = { key, name: cleanReceiptFileName(stored.file.name), type: stored.contentType };
			}
			const verdict = verdicts[index]!;
			prepared.push({
				expenseDate: line.expenseDate,
				categoryCode: accountCodes.get(line.travelCategory)!,
				description: line.description,
				amount: line.amount,
				taxAmount: 0,
				travelCategory: line.travelCategory,
				transportKind: line.travelCategory === 'transport' ? line.transportKind : null,
				nights: line.travelCategory === 'accommodation' ? line.nights : null,
				isOverLimit: verdict.isOverLimit,
				limitAmount: verdict.limitAmount,
				overLimitReason: verdict.isOverLimit ? line.overLimitReason : null,
				receiptStorageKey: receipt?.key ?? null,
				receiptFileName: receipt?.name ?? null,
				receiptContentType: receipt?.type ?? null,
			});
		}
		return prepared;
	}

	/**
	 * The expense account of a travel category: the `project_cogs` rule for
	 * the cost category (event-specific first, then the `'*'` default), so a
	 * travel cost lands where a project cost form entry would. It must be an
	 * active, postable expense account.
	 */
	private async expenseAccountCode(organizationId: string, eventType: string, category: string): Promise<string> {
		const accountId = await this.rules.resolveAccountId(organizationId, {
			eventType,
			role: 'project_cogs',
			discriminatorType: 'cost_category',
			discriminatorValue: category,
		});
		const account = await this.accounts.findAccountById(organizationId, accountId);
		if (!account || account.accountType !== 'expense' || !account.isActive || !account.isPostable) {
			throw new ExpenseClaimAccountError(account?.code ?? category);
		}
		return account.code;
	}
}
