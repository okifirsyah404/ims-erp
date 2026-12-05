import { useTranslation } from 'react-i18next';

import type { TPaginationMeta } from '@ims-erp/common';
import {
	Pagination,
	PaginationContent,
	PaginationEllipsis,
	PaginationItem,
	PaginationLink,
	PaginationNext,
	PaginationPrevious,
} from '@ims-erp/ui/components/pagination';
import { cn } from 'cn';

/** A page number or an ellipsis gap marker in the page window. */
type TPageEntry = number | 'ellipsis';

/**
 * Builds the visible page entries for the classic
 * `1 … 4 5 6 … 12` pattern: first and last pages are always shown,
 * a ±1 window surrounds the current page, and ellipses fill the gaps.
 * Small page counts render every number.
 *
 * @example
 * pageWindow(1, 12)  // [1, 2, 3, 'ellipsis', 12]
 * pageWindow(5, 12)  // [1, 'ellipsis', 4, 5, 6, 'ellipsis', 12]
 * pageWindow(12, 12) // [1, 'ellipsis', 10, 11, 12]
 */
export function pageWindow(page: number, totalPages: number): TPageEntry[] {
	if (totalPages <= 7) {
		return Array.from({ length: totalPages }, (_, index) => index + 1);
	}

	const entries: TPageEntry[] = [1];
	// A fixed 3-number window, clamped so it never touches the first/last
	// entries it duplicates (page 1 shows 2 3 4, page 12 shows 10 11 12).
	const start = Math.max(2, Math.min(page - 1, totalPages - 2));
	const end = Math.min(totalPages - 1, start + 2);
	if (start > 2) entries.push('ellipsis');
	for (let number = start; number <= end; number++) entries.push(number);
	if (end < totalPages - 1) entries.push('ellipsis');
	entries.push(totalPages);
	return entries;
}

/**
 * Shared pagination control for web-admin list pages, built on the
 * `@ims-erp/ui` pagination primitives (`PaginationLink` etc.).
 *
 * @remarks
 * Pass the API's `TPaginationMeta` so the page count and total row count come
 * from the server, never from the current rows. `page`/`totalPages` remain as
 * a compatibility fallback for callers that have not moved to `meta` yet.
 * SPA navigation happens through `onClick` with `preventDefault`; an anchor has
 * no `disabled` attribute, so an out-of-range Previous/Next keeps
 * `aria-disabled` and no `href`.
 */
export function PaginationControls({
	meta,
	page,
	totalPages,
	total,
	onPageChange,
	className,
}: {
	/** Server pagination metadata (`{ page, limit, total, totalPages }`). */
	meta?: TPaginationMeta;
	/** 1-based page; fallback when `meta` is absent. */
	page?: number;
	totalPages?: number;
	/** Total matching rows, shown next to the pages when known. */
	total?: number;
	onPageChange: (page: number) => void;
	className?: string;
}) {
	const { t } = useTranslation('common');
	const currentPage = meta?.page ?? page ?? 1;
	const pages = meta?.totalPages ?? totalPages ?? 1;
	const rowCount = meta?.total ?? total;

	if (pages <= 1) return null;

	const go = (next: number) => (event: React.MouseEvent<HTMLAnchorElement>) => {
		event.preventDefault();
		if (next >= 1 && next <= pages) onPageChange(next);
	};

	return (
		<div className={cn('mt-4 flex items-center justify-end gap-2', className)}>
			<span className='text-xs text-muted-foreground'>
				{rowCount != null
					? t('pagination.total', { total: rowCount, page: currentPage, totalPages: pages })
					: t('pagination.summary', { page: currentPage, totalPages: pages })}
			</span>
			<Pagination className='mx-0 w-auto'>
				<PaginationContent>
					<PaginationItem>
						<PaginationPrevious
							text={t('action.previous')}
							href={currentPage > 1 ? '#' : undefined}
							aria-disabled={currentPage <= 1 || undefined}
							tabIndex={currentPage <= 1 ? -1 : undefined}
							onClick={go(currentPage - 1)}
						/>
					</PaginationItem>
					{pageWindow(currentPage, pages).map((entry, index) =>
						entry === 'ellipsis' ? (
							<PaginationItem key={`ellipsis-${index}`}>
								<PaginationEllipsis />
							</PaginationItem>
						) : (
							<PaginationItem key={entry}>
								<PaginationLink
									isActive={entry === currentPage}
									aria-label={t('pagination.goto', { page: entry })}
									href='#'
									onClick={go(entry)}
								>
									{entry}
								</PaginationLink>
							</PaginationItem>
						),
					)}
					<PaginationItem>
						<PaginationNext
							text={t('action.next')}
							href={currentPage < pages ? '#' : undefined}
							aria-disabled={currentPage >= pages || undefined}
							tabIndex={currentPage >= pages ? -1 : undefined}
							onClick={go(currentPage + 1)}
						/>
					</PaginationItem>
				</PaginationContent>
			</Pagination>
		</div>
	);
}
