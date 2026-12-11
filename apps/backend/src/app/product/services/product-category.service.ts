import type { TProductCategorySelect } from '@drizzle/schemas/product.schema';
import { documentImageUrl, storeDocumentImage } from '@providers/s3/document-image';
import { type IObjectStorage, OBJECT_STORAGE_TOKEN } from '@providers/s3/object-storage';
import { inject, injectable } from 'tsyringe';
import { EXPORTED_PRODUCT_SERVICE_TOKEN, PRODUCT_CATEGORY_REPOSITORY_TOKEN } from '../constants/di';
import type {
	TProductCategoryCreateInput,
	TProductCategoryUpdateInput,
} from '../contracts/product-category.contract';
import type { IProductCategoryRepository } from '../contracts/product-category.repository.interface';
import {
	ProductCategoryHasProductsError,
	ProductCategoryNotFoundError,
} from '../errors/product.errors';
import type { ExportedProductService } from './exported-product.service';

/** A category as the admin screens show it: the row plus a short-lived image URL. */
export type TProductCategoryView = TProductCategorySelect & { imageUrl: string | null };

/** Website category images are small cards (ERP-0333, WP-3). */
const CATEGORY_IMAGE_MAX_SIZE = 1200;

/**
 * Product category use cases (ADR-0011): one level, company-wide.
 *
 * @remarks
 * The slug is fixed after creation because the public website links to it.
 * Archiving is refused while live products still use the category; deactivate
 * it instead to stop offering it. The slug check and the live-product count go
 * through the module's export facade, so every caller enforces the same rule
 * (ADR-0026). ERP-0333 (WP-3) adds the website card icon and image; every
 * image upload gets a fresh object key.
 */
@injectable()
export class ProductCategoryService {
	constructor(
		@inject(PRODUCT_CATEGORY_REPOSITORY_TOKEN)
		private readonly repository: IProductCategoryRepository,
		@inject(EXPORTED_PRODUCT_SERVICE_TOKEN)
		private readonly exported: Pick<ExportedProductService, 'assertCategorySlugFree'>,
		@inject(OBJECT_STORAGE_TOKEN)
		private readonly storage: IObjectStorage,
	) {}

	/** Short-lived URL of a category image key, or `null`. */
	imageUrlFor(objectKey: string | null): string | null {
		return documentImageUrl(this.storage, objectKey);
	}

	private view(category: TProductCategorySelect): TProductCategoryView {
		return { ...category, imageUrl: this.imageUrlFor(category.imageObjectKey) };
	}

	async list(includeInactive = false): Promise<TProductCategoryView[]> {
		return (await this.repository.list(includeInactive)).map((category) => this.view(category));
	}

	private async row(id: string): Promise<TProductCategorySelect> {
		const category = await this.repository.findById(id);
		if (!category) throw new ProductCategoryNotFoundError();
		return category;
	}

	async get(id: string): Promise<TProductCategoryView> {
		return this.view(await this.row(id));
	}

	async create(data: TProductCategoryCreateInput): Promise<TProductCategoryView> {
		await this.exported.assertCategorySlugFree(data.slug);
		return this.view(await this.repository.create(data));
	}

	async update(id: string, data: TProductCategoryUpdateInput): Promise<TProductCategoryView> {
		const updated = await this.repository.update(id, data);
		if (!updated) throw new ProductCategoryNotFoundError();
		return this.view(updated);
	}

	/**
	 * Replaces (or, with `null`, removes) the website card image (WP-3).
	 *
	 * @throws {ProductCategoryNotFoundError} When the category is absent or archived
	 */
	async setImage(id: string, file: File | null): Promise<TProductCategoryView> {
		await this.row(id);
		const imageObjectKey = file
			? await storeDocumentImage(this.storage, `product/categories/${id}`, file, { maxSize: CATEGORY_IMAGE_MAX_SIZE })
			: null;
		const updated = await this.repository.update(id, { imageObjectKey });
		if (!updated) throw new ProductCategoryNotFoundError();
		return this.view(updated);
	}

	async archive(id: string): Promise<TProductCategoryView> {
		await this.row(id);
		const live = await this.repository.countLiveProducts(id);
		if (live > 0) throw new ProductCategoryHasProductsError(live);
		const archived = await this.repository.archive(id);
		if (!archived) throw new ProductCategoryNotFoundError();
		return this.view(archived);
	}
}
