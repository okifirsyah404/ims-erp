import { useTranslation } from 'react-i18next';

import type { NamespaceKey } from '@ims-erp/locales';

/** Label keys of the placeholders (no interpolation, unlike `placeholders.hint`). */
export type TPlaceholderLabelKey = Exclude<Extract<NamespaceKey<'procurement'>, `placeholders.${string}`>, 'placeholders.hint'>;

/**
 * The `{{placeholders}}` purchase order terms and notes may hold (ERP-0165),
 * as a collapsible reference next to the text fields.
 *
 * @remarks
 * The names are the ones `@ims-erp/common` resolves on print and the backend
 * validates on save; keep this list in step with `PO_PLACEHOLDERS` and
 * `PO_PERCENT_PLACEHOLDERS`.
 */
export const PLACEHOLDERS: { token: string; labelKey: TPlaceholderLabelKey }[] = [
	{ token: '{{grand_total}}', labelKey: 'placeholders.grandTotal' },
	{ token: '{{grand_total_pct:N}}', labelKey: 'placeholders.grandTotalPct' },
	{ token: '{{grand_total_rest:N}}', labelKey: 'placeholders.grandTotalRest' },
	{ token: '{{subtotal}}', labelKey: 'placeholders.subtotal' },
	{ token: '{{tax_total}}', labelKey: 'placeholders.taxTotal' },
	{ token: '{{vat_rate}}', labelKey: 'placeholders.vatRate' },
	{ token: '{{po_number}}', labelKey: 'placeholders.poNumber' },
	{ token: '{{order_date}}', labelKey: 'placeholders.orderDate' },
	{ token: '{{expected_delivery_date}}', labelKey: 'placeholders.expectedDeliveryDate' },
	{ token: '{{subject}}', labelKey: 'placeholders.subject' },
	{ token: '{{supplier_name}}', labelKey: 'placeholders.supplierName' },
	{ token: '{{supplier_quote_ref}}', labelKey: 'placeholders.supplierQuoteRef' },
	{ token: '{{supplier_quote_date}}', labelKey: 'placeholders.supplierQuoteDate' },
	{ token: '{{project_name}}', labelKey: 'placeholders.projectName' },
	{ token: '{{buyer_pic}}', labelKey: 'placeholders.buyerPic' },
	{ token: '{{company_name}}', labelKey: 'placeholders.companyName' },
];

/** Placeholder name (`grand_total_pct`) to its label key. */
const LABEL_BY_NAME = new Map(PLACEHOLDERS.map(({ token, labelKey }) => [token.slice(2, -2).split(':')[0]!, labelKey]));

/**
 * The text with every placeholder written as its label in brackets, e.g.
 * `DP 50% sebesar {{grand_total_pct:50}}` reads "DP 50% sebesar [50% dari total
 * pesanan]" (F84: no raw tokens on screen). Unknown names stay as typed.
 * Returns the reader, so it follows the UI language.
 */
export function useReadablePlaceholders(): (text: string) => string {
	const { t } = useTranslation('procurement');
	return (text) => text.replace(/\{\{\s*([a-z_]+)(?::\s*([0-9.,]+))?\s*\}\}/g, (match, name: string, percent?: string) => {
		const key = LABEL_BY_NAME.get(name);
		if (!key) return match;
		const label = t(key);
		return `[${percent ? label.replace('N', percent) : label}]`;
	});
}

/** Whether a text holds at least one placeholder. */
export const hasPlaceholder = (text: string) => /\{\{[^}]+\}\}/.test(text);
