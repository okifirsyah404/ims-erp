import type { z } from 'zod';
import type { TRowError } from './import-file';

/**
 * The zod issues of one imported row as row errors (L-12-D).
 *
 * @remarks
 * Each issue is reported once per field, with the code `<field>Invalid`
 * (translated by the web admin as `common:import.error.<code>`) and the cell
 * text the user typed. A field without its own code reports `valueInvalid`.
 *
 * @param row - The spreadsheet row number
 * @param error - The failed parse of the row
 * @param cells - The typed text per field name, for the error value
 * @param codes - The error code per field name
 */
export function rowIssues(
	row: number,
	error: z.ZodError,
	cells: Record<string, string>,
	codes: Record<string, string>,
): TRowError[] {
	const seen = new Set<string>();
	const issues: TRowError[] = [];
	for (const issue of error.issues) {
		const field = String(issue.path[0] ?? '');
		if (seen.has(field)) continue;
		seen.add(field);
		issues.push({ row, code: codes[field] ?? 'valueInvalid', value: cells[field] ?? '' });
	}
	return issues;
}

/** The cells of a row by column name, in template order; missing cells are empty. */
export function cellsOf<K extends string>(columns: readonly K[], cells: string[]): Record<K, string> {
	return Object.fromEntries(columns.map((column, index) => [column, (cells[index] ?? '').trim()])) as Record<K, string>;
}
