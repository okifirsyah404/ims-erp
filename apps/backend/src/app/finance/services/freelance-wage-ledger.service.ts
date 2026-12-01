import type { TTx } from '@drizzle/types';
import { inject, injectable } from 'tsyringe';
import { POSTING_SERVICE_TOKEN } from '../constants/di';
import type { PostingService } from './posting.service';

/** One project's share of a freelance wage (IDR minor units). */
export type TFreelanceWageProjectShare = { projectId: string; amount: number };

/**
 * The freelance wage journal (M09-18, KL-4): finance's contract for the Human
 * Resource module, posted inside HR's pay transaction.
 *
 * @remarks
 * A freelance wage is a project labour cost, not payroll: Dr Upah Tenaga Lepas
 * Proyek (one line per project, dimension `projectId`) / Cr Utang Upah Tenaga
 * Lepas. The payment that follows clears the payable (Dr payable / Cr cash).
 * Voiding the wage reverses this entry through {@link PostingService.reverse}.
 * Kept apart from `ExportedFinanceService` like `PayrollLedgerService`, so it
 * only depends on the posting service.
 */
@injectable()
export class FreelanceWageLedgerService {
	constructor(@inject(POSTING_SERVICE_TOKEN) private readonly posting: Pick<PostingService, 'postBusinessEvent' | 'reverse'>) {}

	/** Posts the accrual and returns its journal entry id. */
	async postAccrual(
		tx: TTx,
		input: {
			organizationId: string;
			actorUserId: string;
			wageId: string;
			employeeId: string;
			entryDate: string;
			description: string;
			shares: TFreelanceWageProjectShare[];
		},
	): Promise<string> {
		const total = input.shares.reduce((sum, share) => sum + share.amount, 0);
		const party = { partyType: 'employee', partyId: input.employeeId };
		const { entry } = await this.posting.postBusinessEvent(tx, {
			organizationId: input.organizationId,
			entryDate: input.entryDate,
			sourceModule: 'human_resource',
			sourceType: 'freelance_wage',
			sourceId: input.wageId,
			idempotencyKey: `freelance_wage:${input.wageId}`,
			eventType: 'payroll.freelance_wage_recorded',
			description: input.description,
			actorUserId: input.actorUserId,
			lines: [
				...input.shares.map((share) => ({
					role: 'freelance_wage_expense',
					debit: share.amount,
					credit: 0,
					projectId: share.projectId,
					...party,
				})),
				{ role: 'freelance_wage_payable', debit: 0, credit: total, ...party },
			],
		});
		return entry.id;
	}

	/** Reverses the accrual of a voided wage (append-only mirrored entry). */
	async reverseAccrual(tx: TTx, organizationId: string, journalEntryId: string, actorUserId: string, reason: string): Promise<void> {
		await this.posting.reverse(tx, organizationId, journalEntryId, actorUserId, {
			description: `Freelance wage voided: ${reason}`.slice(0, 500),
		});
	}
}
