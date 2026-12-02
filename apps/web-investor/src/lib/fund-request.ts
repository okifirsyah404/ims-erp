import { toMinor } from '@ims-erp/common/money';
import type { TFundTransaction } from '@/lib/portal-api';

/** Why an amount typed on the request form cannot be sent. */
export type TAmountProblem = 'required' | 'invalid' | 'notPositive' | 'exceedsAvailable';

export type TAmountCheck = { ok: true; minor: number } | { ok: false; problem: TAmountProblem };

/**
 * Converts the canonical rupiah string of a `MoneyInput` into minor units and
 * checks it for a fund request.
 *
 * @param value - Canonical rupiah text (`"1500000.5"`)
 * @param available - Withdrawal ceiling in minor units; omit for deposits
 * @remarks
 * The conversion is `toMinor` from the shared money module (ADR-0032), so the
 * portal never multiplies by 100 itself. The backend re-checks every rule.
 */
export function checkRequestAmount(value: string, available?: number): TAmountCheck {
	if (value.trim() === '') return { ok: false, problem: 'required' };
	const minor = toMinor(value);
	if (!Number.isSafeInteger(minor)) return { ok: false, problem: 'invalid' };
	if (minor <= 0) return { ok: false, problem: 'notPositive' };
	if (available !== undefined && minor > available) return { ok: false, problem: 'exceedsAvailable' };
	return { ok: true, minor };
}

/** Only a request still `submitted` may be cancelled by the investor (decision 3). */
export function canCancelRequest(fund: Pick<TFundTransaction, 'status' | 'source'>): boolean {
	return fund.status === 'submitted' && fund.source === 'portal_request';
}
