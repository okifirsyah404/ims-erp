import { useQueries } from '@tanstack/react-query';
import { useMemo } from 'react';

import { accountsQueryOptions, type TAccount, type TAccountType } from '@/lib/finance-api';

/**
 * Shared pieces of the searchable account picker (M09-2, ERP-0211): filters,
 * the label format, the search parameters and the id-label lookup. Kept out of
 * `account-combobox.tsx` so that file only exports a component.
 */

/** What a screen needs to show and submit one chart-of-accounts row. */
export type TAccountRef = Pick<TAccount, 'id' | 'code' | 'name'>;

/** Server-side filters an account picker may keep (OB2: type and postable stay usable). */
export type TAccountPickerFilter = {
	accountType?: TAccountType;
	isActive?: boolean;
	isPostable?: boolean;
};

/** Accounts a journal line may take: active and postable (the posting service rule). */
export const POSTABLE_ACCOUNT_FILTER: TAccountPickerFilter = { isActive: true, isPostable: true };

/** Active, postable expense accounts (settlements, claims, budgets, bill expense account). */
export const EXPENSE_ACCOUNT_FILTER: TAccountPickerFilter = { accountType: 'expense', isActive: true, isPostable: true };

/** Rows per search: small on purpose, the user narrows by typing (server caps at 100). */
export const ACCOUNT_SEARCH_LIMIT = 20;

/** Server cap of the `ids` lookup and of `limit` (`accountListQuerySchema`). */
const ACCOUNT_LOOKUP_LIMIT = 100;

/** `code — name`, the one label every account picker and table uses. */
export const accountLabel = (account: Pick<TAccountRef, 'code' | 'name'>) =>
	`${account.code} — ${account.name}`;

/**
 * Query parameters of one picker search (M09-2, ERP-0211): the typed text
 * goes to the server as `search`, the page stays at {@link ACCOUNT_SEARCH_LIMIT}.
 */
export function accountSearchParams(query: string, filter: TAccountPickerFilter = {}) {
	const search = query.trim();
	return {
		page: 1,
		limit: ACCOUNT_SEARCH_LIMIT,
		...filter,
		...(search ? { search } : {}),
	};
}

/** Stable `combine` of {@link useAccountLabels}: same data, same Map. */
function combineLabels(results: { data?: { rows: TAccount[] } }[]): Map<string, TAccountRef> {
	return new Map(
		results.flatMap((result) => result.data?.rows ?? []).map(({ id, code, name }) => [id, { id, code, name }]),
	);
}

/**
 * Labels of accounts a screen holds only by id (picker values, table cells).
 *
 * @remarks
 * Looks the ids up through the `ids` filter in chunks of 100, with no
 * active/postable filter so an archived account still gets its label. An id
 * that is not returned (deleted account) is simply missing from the map.
 */
export function useAccountLabels(ids: ReadonlyArray<string | null | undefined>): Map<string, TAccountRef> {
	const unique = useMemo(
		() => [...new Set(ids.filter((id): id is string => typeof id === 'string' && id !== ''))].sort(),
		[ids],
	);
	const chunks = useMemo(() => {
		const out: string[][] = [];
		for (let index = 0; index < unique.length; index += ACCOUNT_LOOKUP_LIMIT) {
			out.push(unique.slice(index, index + ACCOUNT_LOOKUP_LIMIT));
		}
		return out;
	}, [unique]);
	return useQueries({
		queries: chunks.map((chunk) => ({
			...accountsQueryOptions({ page: 1, limit: ACCOUNT_LOOKUP_LIMIT, ids: chunk }),
			staleTime: 60_000,
		})),
		combine: combineLabels,
	});
}

