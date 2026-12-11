/**
 * Website listing vocabulary shared by the ERP, web-admin and the website
 * (ERP-0333, decisions WP-1 and WP-3).
 */

/** Icons a product category card may use on the website (Lucide names). */
export const WEBSITE_CATEGORY_ICONS = [
	'door-open',
	'columns-2',
	'rotate-3d',
	'construction',
	'ticket',
	'scan-face',
	'qr-code',
	'cpu',
	'plug',
	'layout-grid',
	'shield-check',
	'key-round',
	'car',
	'server',
	'smartphone',
	'layers',
	'wrench',
	'tag',
] as const;
export type WebsiteCategoryIcon = (typeof WEBSITE_CATEGORY_ICONS)[number];

/** One row of the technical specification table on the website product page. */
export type TWebsiteSpecRow = { label: string; value: string };

/** Size limits of the website detail fields (WP-1). */
export const WEBSITE_LISTING_LIMITS = {
	summary: 4000,
	features: 20,
	featureLength: 200,
	specs: 40,
	specLabelLength: 80,
	specValueLength: 300,
	datasheetMb: 10,
} as const;
