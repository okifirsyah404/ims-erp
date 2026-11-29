import { inject, injectable } from 'tsyringe';
import { CASH_BANK_REPOSITORY_TOKEN, EMPLOYEE_BANK_ACCOUNT_REPOSITORY_TOKEN } from '../constants/di';
import type { ICashBankRepository } from '../contracts/cash-bank.repository.interface';
import type { IEmployeeBankAccountRepository } from '../contracts/employee-bank-account.contract';

/** The salary payee account another module may print (the payslip). */
export type TPrimaryEmployeeBankAccount = {
	accountType: string;
	bankName: string | null;
	accountNumber: string | null;
	accountHolder: string | null;
};

/** A company bank account as an invoice prints it (B-41): no balances, no ledger link. */
export type TInvoiceBankAccount = { bankName: string; accountNumber: string; accountHolder: string };

/**
 * Repository-only facade other modules use for finance facts (ERP-0122,
 * grill-me Q25).
 *
 * @remarks
 * Depends on finance repositories only, so the Human Resource module can read
 * it while finance validates employees through HR's own repository-only
 * facade: neither side builds a service-to-service cycle (`elysia-module`
 * rule 3.5). The account number is returned in full; the caller masks it for
 * whatever it prints.
 */
@injectable()
export class ExportedFinanceService {
	constructor(
		@inject(EMPLOYEE_BANK_ACCOUNT_REPOSITORY_TOKEN)
		private readonly employeeAccounts: Pick<IEmployeeBankAccountRepository, 'listForEmployee'>,
		@inject(CASH_BANK_REPOSITORY_TOKEN)
		private readonly cashAccounts?: Pick<ICashBankRepository, 'listCashBankAccounts'>,
	) {}

	/**
	 * The accounts an invoice prints (B-41: the public invoice print view has no
	 * session to read them itself): per invoice usage, the primary active
	 * account with a number, otherwise the first one; `null` when none.
	 */
	async invoiceBankAccounts(organizationId: string): Promise<{ vat: TInvoiceBankAccount | null; nonVat: TInvoiceBankAccount | null }> {
		const accounts = this.cashAccounts ? await this.cashAccounts.listCashBankAccounts(organizationId) : [];
		const pick = (usage: 'vat' | 'non_vat'): TInvoiceBankAccount | null => {
			const candidates = accounts.filter((account) => account.isActive && account.invoiceUsage === usage && account.accountNumber);
			const account = candidates.find((candidate) => candidate.isPrimary) ?? candidates[0];
			if (!account) return null;
			return { bankName: account.bankName ?? account.name, accountNumber: account.accountNumber ?? '', accountHolder: account.accountHolder ?? '' };
		};
		return { vat: pick('vat'), nonVat: pick('non_vat') };
	}

	/** The live primary (and active) payee account of an employee, if any. */
	async findPrimaryEmployeeBankAccount(employeeId: string): Promise<TPrimaryEmployeeBankAccount | null> {
		const primary = (await this.employeeAccounts.listForEmployee(employeeId)).find((row) => row.isPrimary && row.isActive);
		if (!primary) return null;
		return {
			accountType: primary.accountType,
			bankName: primary.bankName,
			accountNumber: primary.accountNumber,
			accountHolder: primary.accountHolder,
		};
	}
}
