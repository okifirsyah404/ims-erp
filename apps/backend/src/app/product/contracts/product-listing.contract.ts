import { z } from 'zod';
import { OUT_OF_STOCK_MODES, PRICE_MODES } from '@drizzle/schemas/product.schema';

/**
 * The website catalog (M04 stage 1; listing columns live on `inventory.products` since ADR-0024 Q14): admin listing schemas, the public query
 * schemas (the website's `CatalogSource` contract). Public money is whole rupiah, as the website expects.
 */

const optionalText = (max: number) =>
	z
		.string()
		.trim()
		.max(max)
		.nullish()
		.transform((value) => (value ? value : null));

export const listingBodySchema = z.object({
	slug: z
		.string()
		.trim()
		.toLowerCase()
		.min(2)
		.max(120)
		.regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Lowercase letters, digits and single dashes')
		.describe('Website slug (lower-case letters, digits, single dashes), unique among live products'),
	specs: optionalText(400).describe('One-line specification shown on the website; empty becomes `null`'),
	priceMode: z.enum(PRICE_MODES).default('list').describe('`list` shows the selling price (needs a selling price above zero); `rfq` shows the caption and asks for a quotation'),
	priceCaption: optionalText(120).describe('Text shown next to or instead of the price; empty becomes `null`'),
	outOfStockMode: z.enum(OUT_OF_STOCK_MODES).default('request').describe('What the website shows when nothing is in stock: `out`, `preorder` or `request`'),
	leadTimeLabel: optionalText(60).describe('Lead time text shown for preorder or request; empty becomes `null`'),
	applications: z.array(z.string().trim().min(1).max(80)).max(20).default([]).describe('Use-case tags (at most 20)'),
	popularity: z.number().int().min(0).max(1_000_000).default(0).describe('Sort weight for the popular order (higher first)'),
});

export const publishSchema = z.object({ published: z.boolean().describe('`true` shows the listing on the website, `false` hides it') });
export const idParamSchema = z.object({ id: z.uuid() });
export const slugParamSchema = z.object({ slug: z.string().trim().min(1).max(120) });

const many = (inner: z.ZodType<string>) =>
	z
		.union([inner, z.array(inner)])
		.optional()
		.transform((value) => (value === undefined ? [] : Array.isArray(value) ? value : [value]));

export const STOCK_STATUSES = ['ready', 'preorder', 'request', 'out'] as const;
export type TStockStatus = (typeof STOCK_STATUSES)[number];
export const SORTS = ['popular', 'newest', 'price-asc', 'price-desc'] as const;

export const productQuerySchema = z.object({
	q: z.string().trim().max(100).optional(),
	category: many(z.string().max(120)),
	availability: many(z.enum(STOCK_STATUSES)),
	application: many(z.string().max(80)),
	min: z.coerce.number().min(0).optional(),
	max: z.coerce.number().min(0).optional(),
	sort: z.enum(SORTS).default('popular'),
	page: z.coerce.number().int().min(1).default(1),
	limit: z.coerce.number().int().min(1).max(60).default(12),
});

export const slugsQuerySchema = z.object({ slug: many(z.string().max(120)).pipe(z.array(z.string()).max(100)) });
export const searchQuerySchema = z.object({ q: z.string().trim().max(100).default(''), limit: z.coerce.number().int().min(1).max(20).default(6) });
export const cartSchema = z.object({
	lines: z
		.array(z.object({ productSlug: z.string().max(120), quantity: z.number().int().min(1).max(10_000), options: z.record(z.string(), z.string()).optional() }))
		.max(100),
});

export type TListingBody = z.output<typeof listingBodySchema>;
export type TProductQuery = z.output<typeof productQuerySchema>;


// ---------------------------------------------------------------------------
// Response bodies of the public catalog, for `/docs` (L-18). The type checks
// in `controllers/public-catalog.controller.ts` keep them equal to what
// `ProductListingService` returns. Money is whole rupiah.
// ---------------------------------------------------------------------------

export const webProductSchema = z.object({
	slug: z.string(),
	name: z.string(),
	categorySlug: z.string(),
	category: z.string(),
	shortCategory: z.string(),
	specs: z.string().describe('One-line specification'),
	stock: z.enum(STOCK_STATUSES),
	priceCaption: z.string(),
	price: z.number().nullable().describe('Whole rupiah; null = price on quotation'),
	rating: z.number(),
	applications: z.array(z.string()).describe('Use-case tags'),
	popularity: z.number(),
	listedAt: z.string().describe('ISO date-time the listing was published'),
	image: z.string().optional().describe('Absolute URL of the photo redirect (https deployments only)'),
});

export const webCategorySchema = z.object({ slug: z.string(), name: z.string(), productCount: z.number() });

export const webFacetsSchema = z.object({
	total: z.number(),
	categories: z.record(z.string(), z.number()).describe('Product count per category slug'),
	availability: z.record(z.string(), z.number()).describe('Product count per stock status'),
});

export const webStockSchema = z.array(
	z.object({ slug: z.string(), status: z.enum(STOCK_STATUSES), leadTimeLabel: z.string().optional() }),
);

export const webPricingSchema = z.array(
	z.object({ slug: z.string(), price: z.number().nullable().describe('Whole rupiah; null = quotation'), currency: z.literal('IDR') }),
);

export const webSolutionSchema = z.object({ slug: z.string(), name: z.string(), description: z.string(), tags: z.array(z.string()) });

export const webSearchSchema = z.object({
	products: z.array(
		z.object({ slug: z.string(), name: z.string(), category: z.string(), price: z.number().nullable(), image: z.string().optional() }),
	),
	categories: z.array(webCategorySchema),
	solutions: z.array(webSolutionSchema),
});

export const webCartPriceSchema = z.object({
	lines: z.array(
		z.object({
			productSlug: z.string(),
			quantity: z.number(),
			unitPrice: z.number().nullable().describe('Whole rupiah; null = unknown, unpublished or quotation only'),
			lineTotal: z.number(),
			available: z.boolean(),
		}),
	),
	subtotal: z.number(),
});
