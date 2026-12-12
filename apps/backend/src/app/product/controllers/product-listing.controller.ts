import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { noContent, ok } from '@http/response';
import { WEBSITE_LISTING_LIMITS } from '@ims-erp/common';
import { container } from 'tsyringe';
import { z } from 'zod';
import { DatasheetInvalidError } from '../errors/listing.errors';
import { PRODUCT_LISTING_SERVICE_TOKEN } from '../constants/di';
import { listingBodySchema, publishSchema } from '../contracts/product-listing.contract';
import { productListingSchema } from '../contracts/product-response.contract';
import { idParamSchema } from '../contracts/product.contract';
import type { TListingView } from '../services/product-listing.service';

/** `/docs` must match the listing view the service returns. */
export type TProductListingDocs = [AssertDoc<DocFits<TListingView, typeof productListingSchema>>];

const NO_LISTING = 'The product has no listing (`catalog.notFound.listing`)';
const BAD_DATASHEET = 'The `file` field is missing, empty, over 10 MB or not a PDF (`catalog.listing.datasheetInvalid`)';

/** The uploaded datasheet file, size-checked; the PDF check is the service's. */
function datasheetFrom(body: unknown): File {
	const file = body && typeof body === 'object' ? (body as Record<string, unknown>).file : undefined;
	if (!(file instanceof File) || file.size === 0 || file.size > WEBSITE_LISTING_LIMITS.datasheetMb * 1024 * 1024) {
		throw new DatasheetInvalidError(WEBSITE_LISTING_LIMITS.datasheetMb);
	}
	return file;
}
const UNLISTABLE =
	'The product is archived or inactive (`catalog.listing.itemUnavailable`), or a list price is chosen but the product has no selling price (`catalog.listing.noPrice`)';

/**
 * Admin controller of the website catalog (`/product-listings`, M04
 * stage 1). A listing is the listing columns of one product, addressed by the
 * product id. Reading needs `catalog:read`; saving `catalog:create|update`;
 * publishing or hiding `catalog:publish`; removing `catalog:archive`.
 */
export class ProductListingController {
	static plugin() {
		const service = container.resolve(PRODUCT_LISTING_SERVICE_TOKEN);
		const id = (params: unknown) => idParamSchema.parse(params).id;

		return domainPlugin({
			name: 'product-listings',
			prefix: '/product-listings',
			tags: ['Product'],
			guards: 'erp',
		})
			.get('', async () => ok(await service.listListings()), {
				erp: { permission: ['catalog:read'] },
				detail: routeDoc({
					summary: 'List website listings',
					description:
						'The live products that have a website listing (a slug), newest edit first, published or not (not paginated). Name, category, price, photo and stock shown on the website are always read from the product, so they are not repeated here.',
					permission: ['catalog:read'],
					response: productListingSchema.array(),
				}),
			})
			.put(
				'/:id',
				async ({ params, body }) => ok(await service.saveListing(id(params), listingBodySchema.parse(body))),
				{
					erp: { permission: ['catalog:update'] },
					detail: routeDoc({
						summary: 'Save the listing of a product',
						description:
							'Creates or replaces the listing columns of a product (slug, specs, price mode and caption, out-of-stock mode, lead time, use-case tags, popularity). A first save stays unpublished; later saves keep the published state. The product must be live and active, and the slug must not belong to another product.',
						permission: ['catalog:update'],
						params: idParamSchema,
						body: listingBodySchema,
						response: productListingSchema,
						errors: {
							404: 'The listing could not be saved because the product disappeared meanwhile (`catalog.notFound.listing`)',
							409: 'Another product already uses this slug (`catalog.listing.slug`)',
							422: UNLISTABLE,
						},
					}),
				},
			)
			.put(
				'/:id/datasheet',
				async ({ params, body }) => ok(await service.setDatasheet(id(params), datasheetFrom(body))),
				{
					erp: { permission: ['catalog:update'] },
					detail: routeDoc({
						summary: 'Replace the datasheet PDF of a listing',
						description:
							'ERP-0333 (WP-1): uploads the datasheet shown as "Download datasheet" on the website product page. The file must be a real PDF (checked by its first bytes) of at most 10 MB; it is stored under a fresh key.',
						permission: ['catalog:update'],
						params: idParamSchema,
						upload: { field: 'file', description: 'The datasheet PDF, at most 10 MB' },
						response: productListingSchema,
						errors: { 404: NO_LISTING, 422: BAD_DATASHEET },
					}),
				},
			)
			.delete(
				'/:id/datasheet',
				async ({ params }) => ok(await service.setDatasheet(id(params), null)),
				{
					erp: { permission: ['catalog:update'] },
					detail: routeDoc({
						summary: 'Remove the datasheet of a listing',
						description: 'ERP-0333 (WP-1): clears the datasheet; the website hides its download button.',
						permission: ['catalog:update'],
						params: idParamSchema,
						response: productListingSchema,
						errors: { 404: NO_LISTING },
					}),
				},
			)
			.post(
				'/:id/publish',
				async ({ params, body }) => ok(await service.setPublished(id(params), publishSchema.parse(body).published)),
				{
					erp: { permission: ['catalog:publish'] },
					detail: routeDoc({
						summary: 'Publish or hide a listing',
						description:
							'`published: true` shows the listing on the website; the first publication sets `publishedAt` (the "listed at" date), which later publications keep. `published: false` hides it. Publishing re-checks that the product is live, active and priced for its price mode.',
						permission: ['catalog:publish'],
						params: idParamSchema,
						body: publishSchema,
						response: productListingSchema,
						errors: { 404: NO_LISTING, 422: UNLISTABLE },
					}),
				},
			)
			.delete(
				'/:id',
				async ({ params }) => {
					await service.removeListing(id(params));
					return noContent();
				},
				{
					erp: { permission: ['catalog:archive'] },
					detail: routeDoc({
						summary: 'Remove a listing',
						description: 'Clears the slug and hides the listing; the product itself stays. Answers `data: null`.',
						permission: ['catalog:archive'],
						params: idParamSchema,
						response: z.null(),
						successDescription: 'Removed; `data` is null',
						errors: { 404: NO_LISTING },
					}),
				},
			);
	}
}
