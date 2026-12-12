import { publicApiGuard } from '@authorization/public-api-auth';
import { type AssertDoc, type DocFits, queryDoc, rawResponseDoc, requestBodyDoc, responseDoc, securityDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { ok, okPaginated } from '@http/response';
import { container } from 'tsyringe';
import { z } from 'zod';
import { PRODUCT_LISTING_SERVICE_TOKEN } from '../constants/di';
import {
	cartSchema,
	productQuerySchema,
	searchQuerySchema,
	slugImageParamSchema,
	slugParamSchema,
	slugsQuerySchema,
	webCartPriceSchema,
	webCategorySchema,
	webFacetsSchema,
	webPricingSchema,
	webProductDetailSchema,
	webProductSchema,
	webSearchSchema,
	webSolutionSchema,
	webStockSchema,
} from '../contracts/product-listing.contract';
import type { ProductListingService } from '../services/product-listing.service';
import type { TWebProduct } from '../utils/product-listing';

type TReturn<K extends keyof ProductListingService> = ProductListingService[K] extends (...args: never[]) => Promise<infer R> ? R : never;

/** `/docs` must match what the service returns (L-18). */
export type TPublicCatalogDocs = [
	AssertDoc<DocFits<TWebProduct, typeof webProductSchema>>,
	AssertDoc<DocFits<TReturn<'getProductDetail'>, typeof webProductDetailSchema>>,
	AssertDoc<DocFits<TReturn<'listCategories'>[number], typeof webCategorySchema>>,
	AssertDoc<DocFits<TReturn<'getFacets'>, typeof webFacetsSchema>>,
	AssertDoc<DocFits<TReturn<'getStock'>, typeof webStockSchema>>,
	AssertDoc<DocFits<TReturn<'getPricing'>, typeof webPricingSchema>>,
	AssertDoc<DocFits<TReturn<'listSolutions'>[number], typeof webSolutionSchema>>,
	AssertDoc<DocFits<TReturn<'search'>, typeof webSearchSchema>>,
	AssertDoc<DocFits<TReturn<'priceCart'>, typeof webCartPriceSchema>>,
];

/** Every website route: the website key, and 401/429 from the key check. */
const keyed = (summary: string, description: string, data: z.ZodType, extra: Record<string, unknown> = {}, errors: number[] = []) => ({
	summary,
	description,
	...securityDoc('websiteApiKey'),
	...extra,
	...responseDoc(data, { errors: [401, 429, ...errors] }),
});

/**
 * Public website catalog (`/products/public/v1/catalog` M04 stage 1): the website's
 * `CatalogSource` contract. Server-to-server with the website key
 * (`publicApi`), except the product photo, which the visitor's browser
 * loads: it only redirects to a short-lived URL of a published product's
 * photo. Money is whole rupiah.
 */
export class PublicCatalogController {
	/**
	 * @param prefix - The mount path: /products/public/v1/catalog.
	 */
	static plugin(prefix = '/products/public/v1/catalog') {
		const service = container.resolve(PRODUCT_LISTING_SERVICE_TOKEN);
		const slug = (params: unknown) => slugParamSchema.parse(params).slug;
		/** The query with repeated keys (`?slug=a&slug=b`) kept as arrays. */
		const query = (request: Request) => {
			const params = new URL(request.url).searchParams;
			const result: Record<string, string | string[]> = {};
			for (const key of new Set(params.keys())) {
				const values = params.getAll(key);
				result[key] = values.length > 1 ? values : values[0]!;
			}
			return result;
		};

		return domainPlugin({ name: `public-catalog:${prefix}`, prefix, tags: ['Public Website'] })
			.use(publicApiGuard())
			.get('/products', async ({ request }) => okPaginated(await service.listProducts(productQuerySchema.parse(query(request)))), {
				publicApi: true,
				detail: {
					summary: 'List published products',
					description:
						'listProducts: filter, sort and page the published products (listed, published, active and live) by text, category, availability, application tag and price (whole rupiah).',
					...securityDoc('websiteApiKey'),
					...queryDoc(productQuerySchema),
					...responseDoc(webProductSchema, { paginated: true, errors: [401, 429] }),
				},
			})
			.get('/products/:slug', async ({ params }) => ok(await service.getProduct(slug(params))), {
				publicApi: true,
				detail: keyed(
					'Get a published product',
					'getProduct: one published product by slug; 404 when the slug is unknown or the product is hidden, inactive or archived.',
					webProductSchema,
					{},
					[404],
				),
			})
			.get('/products/:slug/detail', async ({ params }) => ok(await service.getProductDetail(slug(params))), {
				publicApi: true,
				detail: keyed(
					'Get the product page of a published product',
					'getProductDetail (ERP-0333): the product card plus the summary, feature bullets, specification table, photo gallery (cover first), datasheet link and up to four other published products of the same category. 404 when the slug is unknown or the product is hidden, inactive or archived. Gallery and datasheet links are absolute https redirect URLs and are left out on http deployments.',
					webProductDetailSchema,
					{},
					[404],
				),
			})
			.get(
				'/products/:slug/image',
				async ({ params, redirect }) => redirect(await service.imageUrl(slug(params)), 302),
				{
					detail: {
						summary: 'Redirect to the product photo',
						description:
							'Product photo: redirects (302) to a short-lived URL of a published product’s photo. Needs no key, because the visitor’s browser loads it; 404 when the product is not published or has no photo.',
						...rawResponseDoc({ status: 302, description: 'Redirect to the photo' }, [404]),
					},
				},
			)
			.get(
				'/products/:slug/images/:imageId',
				async ({ params, redirect }) => {
					const parsed = slugImageParamSchema.parse(params);
					return redirect(await service.galleryImageUrl(parsed.slug, parsed.imageId), 302);
				},
				{
					detail: {
						summary: 'Redirect to a gallery photo',
						description:
							'ERP-0333: redirects (302) to a short-lived URL of one gallery photo of a published product. Needs no key (the visitor’s browser loads it); 404 when the product is not published or the photo is not in its gallery.',
						...rawResponseDoc({ status: 302, description: 'Redirect to the photo' }, [404]),
					},
				},
			)
			.get(
				'/products/:slug/datasheet',
				async ({ params, redirect }) => redirect(await service.datasheetUrl(slug(params)), 302),
				{
					detail: {
						summary: 'Redirect to the product datasheet',
						description:
							'ERP-0333: redirects (302) to a short-lived download URL of a published product’s datasheet PDF. Needs no key; 404 when the product is not published or has no datasheet.',
						...rawResponseDoc({ status: 302, description: 'Redirect to the PDF' }, [404]),
					},
				},
			)
			.get(
				'/categories/:slug/image',
				async ({ params, redirect }) => redirect(await service.categoryImageUrl(slug(params)), 302),
				{
					detail: {
						summary: 'Redirect to a category image',
						description:
							'ERP-0333: redirects (302) to a short-lived URL of an active category’s website image. Needs no key; 404 when the category is unknown, inactive or has no image.',
						...rawResponseDoc({ status: 302, description: 'Redirect to the image' }, [404]),
					},
				},
			)
			.get('/categories', async () => ok(await service.listCategories()), {
				publicApi: true,
				detail: keyed(
					'List categories with published products',
					'listCategories: the active categories that have at least one published product, with their product counts.',
					z.array(webCategorySchema),
				),
			})
			.get('/facets', async () => ok(await service.getFacets()), {
				publicApi: true,
				detail: keyed(
					'Get the catalog facets',
					'getFacets: the number of published products in total, per category slug and per stock status, for the filter sidebar.',
					webFacetsSchema,
				),
			})
			.get('/stock', async ({ request }) => ok(await service.getStock(slugsQuerySchema.parse(query(request)).slug)), {
				publicApi: true,
				detail: keyed(
					'Get the stock status of products',
					'getStock: the stock status (and lead time label when set) of each requested published slug (repeat `slug`, at most 100); unknown or hidden slugs are left out.',
					webStockSchema,
					queryDoc(slugsQuerySchema),
				),
			})
			.get('/pricing', async ({ request }) => ok(await service.getPricing(slugsQuerySchema.parse(query(request)).slug)), {
				publicApi: true,
				detail: keyed(
					'Get the prices of products',
					'getPricing: the whole-rupiah price of each requested published slug (repeat `slug`, at most 100); `null` means price on quotation. Unknown or hidden slugs are left out.',
					webPricingSchema,
					queryDoc(slugsQuerySchema),
				),
			})
			.get('/solutions', async () => ok(await service.listSolutions()), {
				publicApi: true,
				detail: keyed(
					'List software solutions',
					'listSolutions: the company’s own active licensable applications (M03), shown next to the products on the website.',
					z.array(webSolutionSchema),
				),
			})
			.get('/search', async ({ query }) => {
				const { q, limit } = searchQuerySchema.parse(query);
				return ok(await service.search(q, limit));
			}, {
				publicApi: true,
				detail: keyed(
					'Search the catalog',
					'search: published products (most popular first), categories and solutions whose text contains `q`; `limit` caps each of the three lists. An empty `q` matches everything.',
					webSearchSchema,
					queryDoc(searchQuerySchema),
				),
			})
			.post('/cart/price', async ({ body }) => ok(await service.priceCart(cartSchema.parse(body).lines)), {
				publicApi: true,
				detail: keyed(
					'Price a shopping cart',
					'priceCart: prices a cart on the server in whole rupiah. Unknown, unpublished or quotation-only lines cost nothing and are flagged `available: false`, as are products that are out of stock.',
					webCartPriceSchema,
					requestBodyDoc(cartSchema),
				),
			});
	}
}
