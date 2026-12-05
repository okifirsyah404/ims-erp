import { asc, desc, type AnyColumn, type SQL } from 'drizzle-orm';

/** Sort direction accepted by the list contracts. */
export type TSortDirection = 'asc' | 'desc';

/**
 * Builds the `orderBy` clauses for a whitelisted server-side sort.
 *
 * @remarks
 * The sort key is looked up in `columns`, never interpolated into SQL, so a
 * caller can only order by the columns a contract enum allows. The id column
 * is always the last clause: two rows with the same sort value stay in a
 * stable order, so pages never repeat or skip a row.
 *
 * @param columns - Contract key → Drizzle column of the sorted table
 * @param idColumn - Primary key used as the stable tie-breaker
 * @param sort - Whitelisted sort key
 * @param order - Sort direction applied to both the column and the id
 * @returns The clauses for `.orderBy(...)`
 */
export function orderByColumns<TKey extends string>(
	columns: Record<TKey, AnyColumn>,
	idColumn: AnyColumn,
	sort: TKey,
	order: TSortDirection,
): SQL[] {
	const direction = order === 'desc' ? desc : asc;
	return [direction(columns[sort]), direction(idColumn)];
}
