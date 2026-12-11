import { LICENSING_SERVICE_TOKEN } from '@app/project/constants/di';
import type { LicensingService } from '@app/project/services/licensing.service';
import { appConfig } from '@config/providers/config';
import { isUniqueViolation } from '@drizzle/errors';
import type { TProductCategorySelect, TProductModelSelect as TProductSelect } from '@drizzle/schemas/product.schema';
import { inject, injectable } from 'tsyringe';
import {
	PRODUCT_CATEGORY_REPOSITORY_TOKEN,
	PRODUCT_REPOSITORY_TOKEN,
} from '../constants/di';
import type { IProductUnitRepository } from '../contracts/product-unit.repository.interface';
import type { TListingBody, TProductQuery } from '../contracts/product-listing.contract';
import type { IProductCategoryRepository } from '../contracts/product-category.repository.interface';
import type { IProductRepository } from '../contracts/product.repository.interface';

import { CatalogNotFoundError, DatasheetInvalidError, ListingConflictError } from '../errors/listing.errors';
import { WEBSITE_LISTING_LIMITS as LIMITS } from '@ims-erp/common';
import { type IObjectStorage, OBJECT_STORAGE_TOKEN } from '@providers/s3/object-storage';

/** A real PDF starts with `%PDF-` (the browser-sent type is not trusted). */
function isPdf(bytes: Uint8Array): boolean {
	const magic = [0x25, 0x50, 0x44, 0x46, 0x2d];
	return bytes.length > magic.length && magic.every((byte, index) => bytes[index] === byte);
}
import { queryProducts, stockStatus, toRupiah, type TWebProduct } from '../utils/product-listing';
import type { ProductImageService } from './product-image.service';
import { PRODUCT_IMAGE_SERVICE_TOKEN, PRODUCT_UNIT_REPOSITORY_TOKEN } from '../constants/di';

/** A listing as the admin screen shows it: the product with its listing columns. */
export type TListingView = Pick<
	TProductSelect,
	| 'id'
	| 'sku'
	| 'name'
	| 'sellingPrice'
	| 'slug'
	| 'isPublished'
	| 'publishedAt'
	| 'listingSpecs'
	| 'priceMode'
	| 'priceCaption'
	| 'outOfStockMode'
	| 'leadTimeLabel'
	| 'applications'
	| 'popularity'
	| 'websiteSummary'
	| 'websiteFeatures'
	| 'websiteSpecs'
	| 'isFeatured'
	| 'updatedAt'
> & {
	/** Short-lived URL of the datasheet PDF (ERP-0333); `null` = none. */
	datasheetUrl: string | null;
};

export type TSolution = { slug: string; name: string; description: string; tags: string[] };

/** The website product page (ERP-0333, WP-1 and WP-5). */
export type TWebProductDetail = {
	product: TWebProduct;
	summary: string | null;
	features: string[];
	specTable: { label: string; value: string }[];
	gallery: { url: string; caption: string | null }[];
	datasheetUrl: string | null;
	related: TWebProduct[];
};

/** At most this many related products on the product page (WP-5). */
const RELATED_LIMIT = 4;
const PUBLIC_PREFIX = '/products/public/v1/catalog';

/**
 * The website catalog (M04 stage 1), now a part of inventory.
 *
 * @remarks
 * A listing is a set of columns on `inventory.products` (ADR-0024 Q14): a slug,
 * the specs line, list price or quotation, what to show when nothing is in
 * stock, use-case tags and popularity. Name, category, price, photo and stock
 * are read from the product and its stock every time, so the website never shows
 * stale master data. Only published listings of active, live products are
 * public. Software solutions are the company's own, active licensable
 * applications (M03).
 */
@injectable()
export class ProductListingService {
	constructor(
		@inject(PRODUCT_REPOSITORY_TOKEN)
		private readonly products: Pick<
			IProductRepository,
			'findById' | 'update' | 'listListed' | 'listPublished' | 'findBySlug' | 'findPublishedBySlug'
		>,
		@inject(PRODUCT_CATEGORY_REPOSITORY_TOKEN)
		private readonly categories: Pick<IProductCategoryRepository, 'list'>,
		/** Availability is the product units `in_stock` (ADR-0036: products are always units). */
		@inject(PRODUCT_UNIT_REPOSITORY_TOKEN)
		private readonly units: Pick<IProductUnitRepository, 'countInStock'>,
		@inject(PRODUCT_IMAGE_SERVICE_TOKEN)
		private readonly images: Pick<ProductImageService, 'urlFor' | 'list'>,
		@inject(LICENSING_SERVICE_TOKEN)
		private readonly licensing: Pick<LicensingService, 'listApplications'>,
		@inject(OBJECT_STORAGE_TOKEN)
		private readonly storage: IObjectStorage,
	) {}

	/** Short-lived URL of a datasheet key (attachment download), or `null`. */
	private datasheetLink(row: TProductSelect, expiresIn = 300): string | null {
		const key = row.websiteDatasheetObjectKey;
		if (!key) return null;
		const fileName = `${row.slug ?? row.sku}-datasheet.pdf`;
		return this.storage.presignGet(key, { fileName, expiresIn });
	}

	private toView(row: TProductSelect): TListingView {
		return {
			id: row.id,
			sku: row.sku,
			name: row.name,
			sellingPrice: row.sellingPrice,
			slug: row.slug,
			isPublished: row.isPublished,
			publishedAt: row.publishedAt,
			listingSpecs: row.listingSpecs,
			priceMode: row.priceMode,
			priceCaption: row.priceCaption,
			outOfStockMode: row.outOfStockMode,
			leadTimeLabel: row.leadTimeLabel,
			applications: row.applications,
			popularity: row.popularity,
			websiteSummary: row.websiteSummary,
			websiteFeatures: row.websiteFeatures,
			websiteSpecs: row.websiteSpecs,
			isFeatured: row.isFeatured,
			datasheetUrl: this.datasheetLink(row),
			updatedAt: row.updatedAt,
		};
	}

	// Admin -------------------------------------------------------------------

	async listListings(): Promise<TListingView[]> {
		return (await this.products.listListed()).map((row) => this.toView(row));
	}

	/** The product must be live and active, and a list price needs a selling price. */
	private async assertListable(
		productId: string,
		priceMode: TListingBody['priceMode'],
	): Promise<TProductSelect> {
		const product = await this.products.findById(productId);
		if (!product || !product.isActive) throw new ListingConflictError('itemUnavailable');
		if (priceMode === 'list' && product.sellingPrice <= 0) throw new ListingConflictError('noPrice');
		return product;
	}

	private conflict(error: unknown): never {
		if (isUniqueViolation(error)) throw new ListingConflictError('slug');
		throw error;
	}

	/** Creates or replaces the listing of a product; a first save stays unpublished. */
	async saveListing(productId: string, body: TListingBody): Promise<TListingView> {
		await this.assertListable(productId, body.priceMode);
		const owner = await this.products.findBySlug(body.slug);
		if (owner && owner.id !== productId) throw new ListingConflictError('slug');
		try {
			const updated = await this.products.update(productId, {
				slug: body.slug,
				listingSpecs: body.specs,
				priceMode: body.priceMode,
				priceCaption: body.priceCaption,
				outOfStockMode: body.outOfStockMode,
				leadTimeLabel: body.leadTimeLabel,
				applications: body.applications,
				popularity: body.popularity,
				websiteSummary: body.summary,
				websiteFeatures: body.features,
				websiteSpecs: body.specTable,
				isFeatured: body.featured,
			});
			if (!updated) throw new CatalogNotFoundError('listing');
			return this.toView(updated);
		} catch (error) {
			this.conflict(error);
		}
	}

	/**
	 * Replaces (or, with `null`, removes) the datasheet PDF of a listing (WP-1).
	 *
	 * @remarks
	 * Every upload gets a fresh object key; the previous file is left in
	 * storage, like replaced photos.
	 * @throws {CatalogNotFoundError} When the product has no listing
	 * @throws {DatasheetInvalidError} When the file is not a PDF or too large
	 */
	async setDatasheet(productId: string, file: File | null): Promise<TListingView> {
		const current = await this.products.findById(productId);
		if (!current?.slug) throw new CatalogNotFoundError('listing');
		let key: string | null = null;
		if (file) {
			const bytes = new Uint8Array(await file.arrayBuffer());
			if (!isPdf(bytes)) throw new DatasheetInvalidError(LIMITS.datasheetMb);
			key = `product/datasheets/${productId}/${crypto.randomUUID()}.pdf`;
			await this.storage.put(key, bytes, 'application/pdf');
		}
		const updated = await this.products.update(productId, { websiteDatasheetObjectKey: key });
		if (!updated) throw new CatalogNotFoundError('listing');
		return this.toView(updated);
	}

	async setPublished(productId: string, published: boolean): Promise<TListingView> {
		const current = await this.products.findById(productId);
		if (!current?.slug) throw new CatalogNotFoundError('listing');
		if (published) await this.assertListable(productId, current.priceMode as TListingBody['priceMode']);
		const updated = await this.products.update(productId, {
			isPublished: published,
			// The first publication is the "listed at" date of the website.
			publishedAt: published ? (current.publishedAt ?? new Date()) : current.publishedAt,
		});
		if (!updated) throw new CatalogNotFoundError('listing');
		return this.toView(updated);
	}

	/** Removes the listing (the product stays): the slug is cleared and it is hidden. */
	async removeListing(productId: string): Promise<void> {
		const current = await this.products.findById(productId);
		if (!current?.slug) throw new CatalogNotFoundError('listing');
		await this.products.update(productId, { slug: null, isPublished: false });
	}

	// Public (website) --------------------------------------------------------

	/**
	 * Absolute URL of a public redirect under the catalog prefix, only where
	 * the website accepts it (https). Used for photos, gallery images, the
	 * datasheet and category images.
	 */
	private publicLink(path: string): string | undefined {
		const base = appConfig.app.url;
		return base?.startsWith('https://') ? `${base.replace(/\/$/, '')}${PUBLIC_PREFIX}${path}` : undefined;
	}

	private imageLink(slug: string): string | undefined {
		return this.publicLink(`/products/${encodeURIComponent(slug)}/image`);
	}

	/** Every published product, built from the product row and its stock. */
	private async published(): Promise<TWebProduct[]> {
		const rows = await this.products.listPublished();
		const [categories, available] = await Promise.all([
			this.categories.list(true),
			this.units.countInStock(rows.map((row) => row.id)),
		]);
		const categoryById = new Map<string, TProductCategorySelect>(
			categories.map((category) => [category.id, category]),
		);
		return rows.flatMap((row) => {
			if (!row.slug) return [];
			const category = row.productCategoryId ? categoryById.get(row.productCategoryId) : undefined;
			const live = category?.isActive ? category : undefined;
			const image = row.imageObjectKey ? this.imageLink(row.slug) : undefined;
			return [
				{
					slug: row.slug,
					name: row.name,
					categorySlug: live?.slug ?? 'lainnya',
					category: live?.name ?? 'Lainnya',
					shortCategory: live?.shortName ?? live?.name ?? 'Lainnya',
					specs: (row.listingSpecs ?? row.specification ?? row.description ?? '').slice(0, 400),
					stock: stockStatus(
						true,
						available.get(row.id) ?? 0,
						row.outOfStockMode as 'out' | 'preorder' | 'request',
					),
					priceCaption: row.priceCaption ?? '',
					price: row.priceMode === 'list' ? toRupiah(row.sellingPrice) : null,
					applications: row.applications,
					popularity: row.popularity,
					featured: row.isFeatured,
					listedAt: (row.publishedAt ?? row.createdAt).toISOString(),
					...(image ? { image } : {}),
				},
			];
		});
	}

	async listProducts(query: TProductQuery) {
		return queryProducts(await this.published(), query);
	}

	async getProduct(slug: string): Promise<TWebProduct> {
		const product = (await this.published()).find((row) => row.slug === slug);
		if (!product) throw new CatalogNotFoundError('product');
		return product;
	}

	/**
	 * The website product page (WP-1, WP-5): the card, the detail fields, the
	 * gallery (product photos, cover first), the datasheet link and up to four
	 * other published products of the same category, most popular first.
	 *
	 * @throws {CatalogNotFoundError} When the slug is unknown or not published
	 */
	async getProductDetail(slug: string): Promise<TWebProductDetail> {
		const [all, row] = await Promise.all([this.published(), this.products.findPublishedBySlug(slug)]);
		const product = all.find((candidate) => candidate.slug === slug);
		if (!product || !row) throw new CatalogNotFoundError('product');
		const images = await this.images.list(row.id);
		const encoded = encodeURIComponent(slug);
		return {
			product,
			summary: row.websiteSummary,
			features: row.websiteFeatures,
			specTable: row.websiteSpecs,
			gallery: images.flatMap((image) => {
				const url = this.publicLink(`/products/${encoded}/images/${image.id}`);
				return url ? [{ url, caption: image.caption }] : [];
			}),
			datasheetUrl: row.websiteDatasheetObjectKey ? (this.publicLink(`/products/${encoded}/datasheet`) ?? null) : null,
			related: all
				.filter((candidate) => candidate.slug !== slug && candidate.categorySlug === product.categorySlug)
				.sort((a, b) => b.popularity - a.popularity || a.name.localeCompare(b.name))
				.slice(0, RELATED_LIMIT),
		};
	}

	/** Short-lived URL of one gallery image of a published product (public redirect). */
	async galleryImageUrl(slug: string, imageId: string): Promise<string> {
		const product = await this.products.findPublishedBySlug(slug);
		const image = product ? (await this.images.list(product.id)).find((candidate) => candidate.id === imageId) : undefined;
		if (!image?.url) throw new CatalogNotFoundError('product');
		return image.url;
	}

	/** Short-lived URL of a published product's datasheet (public redirect). */
	async datasheetUrl(slug: string): Promise<string> {
		const product = await this.products.findPublishedBySlug(slug);
		const url = product ? this.datasheetLink(product, 3600) : null;
		if (!url) throw new CatalogNotFoundError('product');
		return url;
	}

	/** Short-lived URL of an active category's website image (public redirect). */
	async categoryImageUrl(slug: string): Promise<string> {
		const category = (await this.categories.list(false)).find((candidate) => candidate.slug === slug);
		const url = category ? this.images.urlFor(category.imageObjectKey) : null;
		if (!url) throw new CatalogNotFoundError('product');
		return url;
	}

	/** Categories that have published products, with their counts, icon and image (WP-3). */
	async listCategories(): Promise<
		{ slug: string; name: string; shortName: string | null; icon: string | null; image: string | null; productCount: number }[]
	> {
		const [products, categories] = await Promise.all([this.published(), this.categories.list(false)]);
		const counts = new Map<string, number>();
		for (const product of products) counts.set(product.categorySlug, (counts.get(product.categorySlug) ?? 0) + 1);
		return categories
			.filter((category) => counts.has(category.slug))
			.map((category) => ({
				slug: category.slug,
				name: category.name,
				shortName: category.shortName,
				icon: category.icon,
				image: category.imageObjectKey
					? (this.publicLink(`/categories/${encodeURIComponent(category.slug)}/image`) ?? null)
					: null,
				productCount: counts.get(category.slug) ?? 0,
			}));
	}

	async getFacets(): Promise<{
		total: number;
		categories: Record<string, number>;
		availability: Record<string, number>;
	}> {
		const products = await this.published();
		const categories: Record<string, number> = {};
		const availability: Record<string, number> = {};
		for (const product of products) {
			categories[product.categorySlug] = (categories[product.categorySlug] ?? 0) + 1;
			availability[product.stock] = (availability[product.stock] ?? 0) + 1;
		}
		return { total: products.length, categories, availability };
	}

	async getStock(slugs: string[]) {
		const wanted = new Set(slugs);
		const [rows, products] = await Promise.all([this.products.listPublished(), this.published()]);
		return products
			.filter((product) => wanted.has(product.slug))
			.map((product) => {
				const row = rows.find((candidate) => candidate.slug === product.slug);
				return {
					slug: product.slug,
					status: product.stock,
					...(row?.leadTimeLabel ? { leadTimeLabel: row.leadTimeLabel } : {}),
				};
			});
	}

	async getPricing(slugs: string[]) {
		const wanted = new Set(slugs);
		return (await this.published())
			.filter((product) => wanted.has(product.slug))
			.map((product) => ({ slug: product.slug, price: product.price, currency: 'IDR' as const }));
	}

	async listSolutions(): Promise<TSolution[]> {
		const applications = await this.licensing.listApplications(false);
		return applications
			.filter((application) => application.source === 'own')
			.map((application) => ({
				slug: application.code.toLowerCase(),
				name: application.name,
				description: application.description ?? '',
				tags: [],
			}));
	}

	async search(q: string, limit: number) {
		const needle = q.toLowerCase();
		const [products, categories, solutions] = await Promise.all([
			this.published(),
			this.listCategories(),
			this.listSolutions(),
		]);
		const hit = (text: string) => !needle || text.toLowerCase().includes(needle);
		return {
			products: products
				.filter((product) => hit(`${product.name} ${product.category} ${product.specs}`))
				.sort((a, b) => b.popularity - a.popularity)
				.slice(0, limit)
				.map(({ slug, name, category, price, image }) => ({
					slug,
					name,
					category,
					price,
					...(image ? { image } : {}),
				})),
			categories: categories.filter((category) => hit(category.name)).slice(0, limit),
			solutions: solutions.filter((solution) => hit(`${solution.name} ${solution.description}`)).slice(0, limit),
		};
	}

	/** Server-side cart pricing: unknown, unpublished or quotation lines cost nothing and are flagged. */
	async priceCart(lines: { productSlug: string; quantity: number }[]) {
		const products = new Map((await this.published()).map((product) => [product.slug, product]));
		const priced = lines.map((line) => {
			const product = products.get(line.productSlug);
			const unitPrice = product?.price ?? null;
			return {
				productSlug: line.productSlug,
				quantity: line.quantity,
				unitPrice,
				lineTotal: unitPrice === null ? 0 : unitPrice * line.quantity,
				available: !!product && product.stock !== 'out' && unitPrice !== null,
			};
		});
		return { lines: priced, subtotal: priced.reduce((sum, line) => sum + line.lineTotal, 0) };
	}

	/** Short-lived URL of a published product's photo (the public image redirect). */
	async imageUrl(slug: string): Promise<string> {
		const product = await this.products.findPublishedBySlug(slug);
		const url = product ? this.images.urlFor(product.imageObjectKey) : null;
		if (!url) throw new CatalogNotFoundError('product');
		return url;
	}
}
