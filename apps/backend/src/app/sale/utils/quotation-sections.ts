/**
 * DB-11-1 (ERP-0329): pure helpers for quotation sections (titled groups of
 * lines). Section totals are computed here, never stored.
 */
import type { TQuotationItemSelect, TQuotationSectionSelect } from '@drizzle/schemas/sale.schema';
import type { TQuotationSectionData } from '../contracts/quotation.repository.interface';
import { sectionTotal } from './quotation-totals';

/**
 * Groups the lines under their sections, in the sections' order, each with
 * its total. A line whose section is missing (never expected) is kept in the
 * last section so nothing vanishes from the SPH.
 */
export function groupSections<TItem extends TQuotationItemSelect>(
	sections: readonly TQuotationSectionSelect[],
	items: readonly TItem[],
): (TQuotationSectionSelect & { total: number; items: TItem[] })[] {
	const known = new Set(sections.map((section) => section.id));
	const last = sections[sections.length - 1]?.id;
	return sections.map((section) => {
		const own = items.filter(
			(item) => item.sectionId === section.id || (section.id === last && !known.has(item.sectionId)),
		);
		return { ...section, total: sectionTotal(own), items: own };
	});
}

/**
 * The sections of a quotation with their lines (notes included), stripped of
 * row columns, ready to insert under another quotation: a revision copies
 * them as they are.
 */
export function copySections(
	sections: readonly TQuotationSectionSelect[],
	items: readonly TQuotationItemSelect[],
): TQuotationSectionData[] {
	return sections.map((section) => ({
		title: section.title,
		items: items
			.filter((item) => item.sectionId === section.id)
			.map(
				({
					id: _i,
					quotationId: _q,
					sectionId: _sec,
					sortOrder: _s,
					createdAt: _c,
					updatedAt: _u,
					deletedAt: _d,
					...item
				}) => item,
			),
	}));
}
