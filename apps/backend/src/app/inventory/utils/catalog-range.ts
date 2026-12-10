/**
 * Stock range filter of a catalog list as an id set (ADR-0036).
 *
 * @remarks
 * When 0 is inside the range, every item without stock matches too, so the
 * filter excludes the out-of-range ids instead of including the in-range ones.
 *
 * @param totals - Stock per item id (items without stock are absent = 0)
 * @returns `null` when no bound is given
 */
export function rangeFilter(
	totals: ReadonlyMap<string, number>,
	min: number | undefined,
	max: number | undefined,
): { mode: 'in' | 'notIn'; ids: string[] } | null {
	if (min === undefined && max === undefined) return null;
	const inRange = (value: number) => (min === undefined || value >= min) && (max === undefined || value <= max);
	const entries = [...totals.entries()];
	if (inRange(0)) return { mode: 'notIn', ids: entries.filter(([, value]) => !inRange(value)).map(([id]) => id) };
	return { mode: 'in', ids: entries.filter(([, value]) => inRange(value)).map(([id]) => id) };
}
