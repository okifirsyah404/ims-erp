/**
 * Flat loan schedule of an investor loan (M11-4, IV-4, grill G14).
 *
 * @remarks
 * Pure helper, no I/O: the seeder uses it now and the investor service
 * (M11-5) will generate `investor.loan_installments` with it when a loan is
 * activated.
 *
 * - The principal is split evenly over the installments; leftover sen go to
 *   the first installments (`splitEvenly`).
 * - `percent_per_year`: the yearly return (`percentOf`, half-even, ADR-0032)
 *   is split evenly over 12 months and installment `i` takes month `i mod 12`,
 *   so a 12-month loan returns exactly one yearly return and a 24-month loan
 *   exactly two.
 * - `fixed_amount`: the whole return is split evenly over the installments.
 * - Installments are monthly from `firstDueDate`, on the same day of month,
 *   clamped to the month end (31 Jan -> 28/29 Feb).
 */
import { percentOf, splitEvenly } from '@ims-erp/common/money';
import { DateTime } from 'luxon';
import type { LoanReturnType } from '@drizzle/schemas/investor.schema';

export type TLoanScheduleInput = {
	/** Principal in IDR minor units, > 0. */
	principalAmount: number;
	returnType: LoanReturnType;
	/** `percent_per_year` only: yearly return in basis points. */
	returnRateBps?: number | null;
	/** `fixed_amount` only: total return in IDR minor units. */
	returnAmount?: number | null;
	installmentCount: number;
	/** Business date `YYYY-MM-DD` of installment 1. */
	firstDueDate: string;
};

export type TLoanScheduleRow = {
	sequence: number;
	dueDate: string;
	principalAmount: number;
	returnAmount: number;
	totalAmount: number;
};

const MONTHS_PER_YEAR = 12;

/**
 * Builds the flat installment schedule.
 *
 * @throws RangeError when the input cannot form a schedule (non-positive
 * principal or count, a missing rate/amount for the return type, a bad date).
 */
export function buildFlatLoanSchedule(input: TLoanScheduleInput): TLoanScheduleRow[] {
	const { principalAmount, returnType, installmentCount, firstDueDate } = input;
	if (!Number.isSafeInteger(principalAmount) || principalAmount <= 0) {
		throw new RangeError(`principalAmount must be positive minor units, got ${principalAmount}`);
	}
	if (!Number.isSafeInteger(installmentCount) || installmentCount <= 0) {
		throw new RangeError(`installmentCount must be a positive integer, got ${installmentCount}`);
	}
	const first = DateTime.fromISO(firstDueDate, { zone: 'Asia/Jakarta' });
	if (!first.isValid) throw new RangeError(`firstDueDate is not a date: ${firstDueDate}`);

	const principals = splitEvenly(principalAmount, installmentCount);
	let returns: number[];
	if (returnType === 'percent_per_year') {
		const bps = input.returnRateBps;
		if (bps === null || bps === undefined) throw new RangeError('returnRateBps is required for percent_per_year');
		const monthly = splitEvenly(percentOf(principalAmount, bps), MONTHS_PER_YEAR);
		returns = principals.map((_, index) => monthly[index % MONTHS_PER_YEAR]!);
	} else {
		const amount = input.returnAmount;
		if (amount === null || amount === undefined || !Number.isSafeInteger(amount) || amount < 0) {
			throw new RangeError('returnAmount (non-negative minor units) is required for fixed_amount');
		}
		returns = splitEvenly(amount, installmentCount);
	}

	return principals.map((principal, index) => {
		const returnPart = returns[index]!;
		return {
			sequence: index + 1,
			// Luxon clamps to the month end when the day does not exist.
			dueDate: first.plus({ months: index }).toISODate()!,
			principalAmount: principal,
			returnAmount: returnPart,
			totalAmount: principal + returnPart,
		};
	});
}
