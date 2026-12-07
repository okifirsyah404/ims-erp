import { type FormatIdrOptions, formatIdr as formatSharedIdr, type MinorInput } from '@ims-erp/common/money';

/**
 * Humanizes a machine-formatted identifier for display:
 * `customer_service` → "Customer Service", `member` → "Member",
 * `org-admin` → "Org Admin". Handles snake_case and kebab-case;
 * already-spaced input passes through unchanged. Empty input falls
 * back to the table's dash placeholder.
 */
export function humanizeIdentifier(
	value: string | null | undefined,
): string {
	if (!value) return '—';
	return value
		.replace(/[_-]+/g, ' ')
		.trim()
		.split(/\s+/)
		.map((word) =>
			word.length > 0 ? word[0]!.toUpperCase() + word.slice(1) : word,
		)
		.join(' ');
}

type DateInput = string | number | Date | null | undefined;

const isEnglish = (language?: string) => language?.toLowerCase().startsWith('en') ?? false;

const BUSINESS_DATE = /^\d{4}-\d{2}-\d{2}$/;

const SHORT_DATE: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' };

function toInstant(value: DateInput): Date | null {
	if (value === null || value === undefined || value === '') return null;
	const date = new Date(value);
	return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * An instant as a short Asia/Jakarta date in the UI language (U-8):
 * `"5 Des 2026"` (id), `"5 Dec 2026"` (en). A bare `YYYY-MM-DD` business
 * date is shown as is, without a time-zone shift. Empty or unparsable input
 * falls back to the table's dash placeholder.
 */
export function formatDate(value: DateInput, language?: string): string {
	if (typeof value === 'string' && BUSINESS_DATE.test(value)) return formatBusinessDate(value, language);
	const date = toInstant(value);
	if (!date) return '—';
	return new Intl.DateTimeFormat(isEnglish(language) ? 'en-GB' : 'id-ID', {
		...SHORT_DATE,
		timeZone: 'Asia/Jakarta',
	}).format(date);
}

/**
 * Date and time in Asia/Jakarta (business time), in the UI language (U-8):
 * `"5 Des 2026 14.30"` (id), `"5 Dec 2026, 14:30"` (en).
 * Empty input falls back to the table's dash placeholder.
 */
export function formatDateTime(value: DateInput, language?: string): string {
	const date = toInstant(value);
	if (!date) return '—';
	const english = isEnglish(language);
	const time = new Intl.DateTimeFormat(english ? 'en-GB' : 'id-ID', {
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23',
		timeZone: 'Asia/Jakarta',
	}).format(date);
	return `${formatDate(date, language)}${english ? ', ' : ' '}${time}`;
}

/**
 * A quantity or count in the UI language (U-8): no decimals when whole,
 * up to two otherwise. `1500` → `"1.500"` (id) / `"1,500"` (en),
 * `"2.50"` → `"2,5"` (id). Accepts the decimal strings the API sends.
 */
export function formatNumber(value: number | string | null | undefined, language?: string): string {
	if (value === null || value === undefined || value === '') return '—';
	const number = Number(value);
	if (!Number.isFinite(number)) return '—';
	return new Intl.NumberFormat(isEnglish(language) ? 'en-GB' : 'id-ID', { maximumFractionDigits: 2 }).format(number);
}

/** `DateTimePicker` value (local time) ↔ unix ms. */
export function toDateTimeInput(value: string | number | null): string {
	if (value === null) return '';
	const date = new Date(value);
	const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
	return local.toISOString().slice(0, 16);
}

export function fromDateTimeInput(value: string): number | null {
	return value ? new Date(value).getTime() : null;
}

/**
 * Money on screen through the shared money module (ADR-0032): sen in
 * storage, rupiah on screen. The web admin default is `fraction: 'sen'`
 * (U-8): `formatIdr(250000000)` → "Rp 2.500.000", `formatIdr(123456789)`
 * → "Rp 1.234.567,89". Pass `fraction` explicitly to override.
 */
export function formatIdr(minor: MinorInput, options: FormatIdrOptions = {}): string {
	return formatSharedIdr(minor, { fraction: 'sen', ...options });
}

export { toRupiahNumber } from '@ims-erp/common/money';

/**
 * Minor units as a bare rupiah number for dense tables and reports:
 * `123456789` → `"1.234.567,89"`, `250000000` → `"2.500.000"`,
 * `150000050` → `"1.500.000,50"`.
 *
 * @remarks
 * Replaces the per-file `(minor / 100).toLocaleString()` helpers, which
 * followed the browser locale; money is pinned to `id-ID` like `formatIdr`.
 */
export function formatAmount(minor: MinorInput): string {
	return formatSharedIdr(minor, { fraction: 'sen', prefix: 'none' });
}

/**
 * A business date (`YYYY-MM-DD`, Asia/Jakarta) as a short date in the given
 * language (U-8): `"5 Des 2026"` (id), `"5 Dec 2026"` (en).
 */
export function formatBusinessDate(value: string | null | undefined, language?: string): string {
	if (!value) return '—';
	const date = new Date(`${value.slice(0, 10)}T00:00:00Z`);
	if (Number.isNaN(date.getTime())) return '—';
	return new Intl.DateTimeFormat(isEnglish(language) ? 'en-GB' : 'id-ID', {
		...SHORT_DATE,
		timeZone: 'UTC',
	}).format(date);
}

/**
 * A business date as a long date, for printed documents only:
 * `"5 Desember 2026"` (id), `"5 December 2026"` (en).
 */
export function formatBusinessDateLong(value: string | null | undefined, language?: string): string {
	if (!value) return '—';
	const date = new Date(`${value.slice(0, 10)}T00:00:00Z`);
	if (Number.isNaN(date.getTime())) return '—';
	return new Intl.DateTimeFormat(isEnglish(language) ? 'en-GB' : 'id-ID', {
		dateStyle: 'long',
		timeZone: 'UTC',
	}).format(date);
}

/** Today's business date in Asia/Jakarta, `YYYY-MM-DD` (for `DatePicker`). */
export function todayBusinessDate(): string {
	return new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
}

/** Rupiah typed by a person ↔ integer minor units (ADR-0002, ADR-0032). */
export { fromMinor as minorToRupiah, toMinor as rupiahToMinor } from '@ims-erp/common/money';
