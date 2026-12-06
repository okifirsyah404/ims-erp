import ExcelJS from 'exceljs';
import type { TPaginationResult } from '@ims-erp/common';
import { DEFAULT_LANGUAGE, en, id, LANGUAGE_CODES } from '@ims-erp/locales';
import { createInstance, type TFunction } from 'i18next';
import { type ApiKey, resolveLanguage } from '@providers/i18n/translator';
import { businessDateOf } from '@utils/business-date.util';

/**
 * Export of a main list as `.xlsx` (M12-16-D, KF-R5).
 *
 * @remarks
 * A list export is the same filtered list the screen shows, every page of it
 * up to {@link EXPORT_ROW_LIMIT} rows, with the column headers in the request
 * language. Each module keeps its columns next to its controller; the
 * service that collects the rows writes the `export.performed` audit entry.
 */

/** The most rows one export writes; a larger list needs narrower filters. */
export const EXPORT_ROW_LIMIT = 5000;

const PAGE_SIZE = 100;

/**
 * Status and type vocabularies whose labels the web already translates; a
 * cell with `labels` shows `<prefix>.<value>` in the request language.
 */
export type TExportLabels =
	| 'finance:status'
	| 'finance:aging.bucket'
	| 'admin:audit.actions'
	| 'crm:customerType'
	| 'crm:customerStatus'
	| 'hr:status'
	| 'hr:employmentType'
	| 'hr:workType';

/** Resolves a namespaced key (`api:…`, `hr:…`) in the request language. */
export type TExportTranslate = (key: string) => string;

/** One column: an `api` translation key for the header and how to read the cell. */
export type TExportColumn<T> = {
	header: ApiKey;
	value: (row: T) => string | number | null | undefined;
	/** Show the translated label of a vocabulary code instead of the code. */
	labels?: TExportLabels;
	/** IDR minor units shown as whole rupiah with thousands separators. */
	money?: boolean;
	width?: number;
};

/** Every row of a paginated list, page by page, up to {@link EXPORT_ROW_LIMIT}. */
export async function collectPages<T>(fetchPage: (page: number, limit: number) => Promise<TPaginationResult<T>>): Promise<T[]> {
	const rows: T[] = [];
	for (let page = 1; rows.length < EXPORT_ROW_LIMIT; page += 1) {
		const result = await fetchPage(page, PAGE_SIZE);
		rows.push(...result.data);
		if (page >= result.meta.totalPages || result.data.length === 0) break;
	}
	return rows.slice(0, EXPORT_ROW_LIMIT);
}

/** A one-sheet workbook: a bold, frozen header row and one row per record. */
export async function listWorkbook<T>(
	sheetName: string,
	columns: readonly TExportColumn<T>[],
	rows: readonly T[],
	t: TExportTranslate,
): Promise<Uint8Array> {
	const workbook = new ExcelJS.Workbook();
	const sheet = workbook.addWorksheet(sheetName.slice(0, 31));
	sheet.addRow(columns.map((column) => t(`api:${column.header}`))).font = { bold: true };
	sheet.views = [{ state: 'frozen', ySplit: 1 }];
	for (const row of rows) {
		sheet.addRow(
			columns.map((column) => {
				const value = column.value(row);
				if (value === null || value === undefined) return '';
				if (column.labels) {
					const key = `${column.labels}.${value}`;
					const label = t(key);
					// An unknown code keeps its raw value rather than showing a key.
					return label && label !== key && !label.endsWith(`.${value}`) ? label : String(value);
				}
				return column.money && typeof value === 'number' ? value / 100 : value;
			}),
		);
	}
	columns.forEach((column, index) => {
		const target = sheet.getColumn(index + 1);
		target.width = column.width ?? 20;
		if (column.money) target.numFmt = '#,##0';
	});
	return new Uint8Array(await workbook.xlsx.writeBuffer());
}

const translators = new Map<string, TFunction>();

/**
 * The translator of the request language over every namespace (`api:` headers,
 * `hr:`/`finance:`/`crm:` vocabulary labels), with the same bundles and
 * fallback as the Elysia plugin. One instance per language, built once.
 */
export function exportTranslator(headers: Headers | undefined): TExportTranslate {
	const lng = resolveLanguage(headers?.get('accept-language'));
	let t = translators.get(lng);
	if (!t) {
		const instance = createInstance();
		void instance.init({
			lng,
			fallbackLng: DEFAULT_LANGUAGE,
			supportedLngs: [...LANGUAGE_CODES],
			keySeparator: false,
			nsSeparator: ':',
			interpolation: { escapeValue: false },
			resources: { en, id } as never,
		});
		t = instance.t.bind(instance) as TFunction;
		translators.set(lng, t);
	}
	const fixed = t;
	return (key) => fixed(key) as string;
}

/** The `.xlsx` download, named `<list>-<YYYY-MM-DD>.xlsx`. */
export function xlsxDownload(bytes: Uint8Array, list: string, date: string): Response {
	return new Response(new Blob([bytes as BlobPart]), {
		headers: {
			'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
			'Content-Disposition': `attachment; filename="${list}-${date}.xlsx"`,
		},
	});
}

/** Today's business date (Asia/Jakarta) as `YYYY-MM-DD`, for the file name. */
export function exportDate(at: Date = new Date()): string {
	return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(at);
}

/**
 * The Jakarta business date (`YYYY-MM-DD`) of a date column.
 *
 * @remarks
 * Service DTOs are typed with ISO strings but carry the Drizzle `Date` until
 * JSON serialisation, so an export column can receive either (U-14: the
 * employee export failed with HTTP 500 on `Date.slice`). A plain
 * `YYYY-MM-DD` string is returned as is; a `Date` or an ISO timestamp is
 * read in Asia/Jakarta, because ERP date columns hold Jakarta midnight.
 */
export function dayOf(value: Date | string | null | undefined): string | null {
	if (!value) return null;
	if (typeof value === 'string' && /^d{4}-d{2}-d{2}$/.test(value)) return value;
	return businessDateOf(value instanceof Date ? value : new Date(value));
}
