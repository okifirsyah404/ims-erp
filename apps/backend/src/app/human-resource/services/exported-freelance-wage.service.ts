import type { TTx } from '@drizzle/types';
import { inject, injectable } from 'tsyringe';
import { FREELANCE_WAGE_REPOSITORY_TOKEN } from '../constants/di';
import type { IFreelanceWageRepository } from '../contracts/freelance-wage.contract';

/**
 * Freelance wage contract for the payment module (M09-18).
 *
 * @remarks
 * Repository-only, so `PaymentService` can depend on it while
 * `FreelanceWageService` depends on the payment service, without a DI cycle
 * (`elysia-module` rule: exported facades break service cycles). A wage is
 * payable in full, once, while it is `recorded`.
 */
@injectable()
export class ExportedFreelanceWageService {
	constructor(@inject(FREELANCE_WAGE_REPOSITORY_TOKEN) private readonly wages: IFreelanceWageRepository) {}

	/** What a disbursement may allocate to the wage, or null when it is not payable. */
	async payable(organizationId: string, id: string, tx?: unknown): Promise<{ outstanding: number; exact: true; employeeId: string } | null> {
		const wage = await this.wages.findById(organizationId, id, tx as TTx | undefined);
		if (!wage || wage.status !== 'recorded') return null;
		return { outstanding: wage.amount, exact: true, employeeId: wage.employeeId };
	}

	/** Marks the wage paid by the executed payment. */
	async markPaid(organizationId: string, id: string, paymentId: string, tx: TTx): Promise<void> {
		const wage = await this.wages.findById(organizationId, id, tx);
		if (!wage || wage.status !== 'recorded') return;
		await this.wages.update(id, { status: 'paid', paymentId, paidAt: new Date() }, tx);
	}
}
