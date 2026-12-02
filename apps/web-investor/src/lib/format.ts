import { formatIdr } from '@ims-erp/common/money';

/**
 * Display helpers. Money comes only from the shared money module (ADR-0032):
 * sen in storage, rupiah on screen, never a local `/ 100`.
 */
export { formatIdr, fromMinor as minorToRupiah, toMinor as rupiahToMinor, toRupiahNumber } from '@ims-erp/common/money';

/** Rupiah without sen, the way the portal shows balances. */
export function formatAmount(minor: number | null | undefined): string {
	if (minor === null || minor === undefined) return '—';
	return formatIdr(minor, { fraction: 'auto' });
}

const locale = (language?: string) => (language === 'en' ? 'en-GB' : 'id-ID');

/** A business date (`YYYY-MM-DD`, Asia/Jakarta) as a medium date in the UI language. */
export function formatBusinessDate(value: string | null | undefined, language?: string): string {
	if (!value) return '—';
	return new Intl.DateTimeFormat(locale(language), { dateStyle: 'medium', timeZone: 'UTC' }).format(
		new Date(`${value}T00:00:00Z`),
	);
}

/** A timestamp in Asia/Jakarta (business time), in the UI language. */
export function formatDateTime(value: string | number | null | undefined, language?: string): string {
	if (value === null || value === undefined || value === '') return '—';
	return new Intl.DateTimeFormat(locale(language), {
		dateStyle: 'medium',
		timeStyle: 'short',
		timeZone: 'Asia/Jakarta',
	}).format(new Date(value));
}

/** Basis points as a percentage label: `3000` → `30%`, `1250` → `12,5%` (id). */
export function formatBps(bps: number | null | undefined, language?: string): string {
	if (bps === null || bps === undefined) return '—';
	return new Intl.NumberFormat(locale(language), { style: 'percent', maximumFractionDigits: 2 }).format(bps / 10_000);
}

/** A percentage number (`12.5` = 12.5 %) with an explicit sign when asked. */
export function formatPercent(value: number | null | undefined, language?: string, signed = false): string {
	if (value === null || value === undefined || !Number.isFinite(value)) return '—';
	const text = new Intl.NumberFormat(locale(language), { maximumFractionDigits: 2 }).format(value);
	return `${signed && value > 0 ? '+' : ''}${text}%`;
}

/** Today's business date in Asia/Jakarta, `YYYY-MM-DD`. */
export function todayBusinessDate(at: number = Date.now()): string {
	return new Date(at + 7 * 3_600_000).toISOString().slice(0, 10);
}

/** The current Jakarta year. */
export function currentBusinessYear(at: number = Date.now()): number {
	return Number(todayBusinessDate(at).slice(0, 4));
}
