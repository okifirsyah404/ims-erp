import { z } from 'zod';
import { docEnum, docId } from '@http/openapi-fields';

/**
 * Response bodies of the employee salary payee account routes
 * (`/finance/employee-bank-accounts`) as `/docs` publishes them.
 *
 * @remarks
 * The controller checks them against the service return types with
 * `AssertDoc<DocFits<.>>`. Nothing here validates a response.
 */

/** `data` of the list, create and update routes: one payee account of an employee. */
export const employeeBankAccountViewSchema = z
	.object({
		id: docId('Payee account id'),
		code: z.string().describe('Generated code (`employee_bank_account` numbering)'),
		employeeId: docId('Employee the account belongs to').nullable(),
		accountType: docEnum(['bank', 'ewallet']),
		bankName: z.string().nullable().describe('Bank or e-wallet name'),
		bankCode: z.string().nullable(),
		accountNumber: z.string().nullable().describe('Account number; only the last four digits unless the caller holds `employee:read_private`'),
		accountHolder: z.string().nullable(),
		isPrimary: z.boolean().describe('The account salary is paid to; exactly one per employee with accounts'),
		isActive: z.boolean(),
		masked: z.boolean().describe('true when `accountNumber` is masked for this caller'),
	})
	.meta({ id: 'BankAccountEmployee' })
	.describe("An employee's salary payee account");

/** `data` of the delete route. */
export const employeeBankAccountRemovedSchema = z.object({ removed: z.literal(true) }).describe('The account was soft-deleted');
