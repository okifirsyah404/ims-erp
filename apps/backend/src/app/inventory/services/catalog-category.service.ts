import type { TPaginationResult } from '@ims-erp/common';
import { inject, injectable } from 'tsyringe';
import { COMPONENT_CATEGORY_REPOSITORY_TOKEN, MATERIAL_CATEGORY_REPOSITORY_TOKEN } from '../constants/di';
import type {
	TCatalogCategoryCreateInput,
	TCatalogCategoryListQuery,
	TCatalogCategoryUpdateInput,
} from '../contracts/catalog-category.contract';
import type { ICatalogCategoryRepository, TCatalogCategory } from '../contracts/catalog-category.repository.interface';
import {
	CatalogCategoryInUseError,
	CatalogCategoryNameTakenError,
	CatalogCategoryNotFoundError,
} from '../errors/catalog.errors';

/**
 * Category use cases of one inventory catalog (BE-9-3): one level,
 * company-wide, unique name among live rows.
 *
 * @remarks
 * Archiving is refused while live items of the catalog use the category;
 * deactivating it stops offering it instead. Products keep their own list in
 * the `product` module (`/product-categories`).
 */
abstract class CatalogCategoryService {
	constructor(protected readonly repository: ICatalogCategoryRepository) {}

	paginate(query: TCatalogCategoryListQuery): Promise<TPaginationResult<TCatalogCategory>> {
		return this.repository.paginate(query);
	}

	/** @throws {CatalogCategoryNotFoundError} When absent or archived */
	async get(id: string): Promise<TCatalogCategory> {
		const category = await this.repository.findById(id);
		if (!category) throw new CatalogCategoryNotFoundError();
		return category;
	}

	/** @throws {CatalogCategoryNameTakenError} When a live category has the name */
	async create(data: TCatalogCategoryCreateInput): Promise<TCatalogCategory> {
		if (await this.repository.findByName(data.name)) throw new CatalogCategoryNameTakenError();
		return this.repository.create(data);
	}

	/**
	 * @throws {CatalogCategoryNotFoundError} When absent or archived
	 * @throws {CatalogCategoryNameTakenError} When another live category has the new name
	 */
	async update(id: string, data: TCatalogCategoryUpdateInput): Promise<TCatalogCategory> {
		await this.get(id);
		if (data.name !== undefined) {
			const other = await this.repository.findByName(data.name);
			if (other && other.id !== id) throw new CatalogCategoryNameTakenError();
		}
		const updated = await this.repository.update(id, data);
		if (!updated) throw new CatalogCategoryNotFoundError();
		return updated;
	}

	/**
	 * @throws {CatalogCategoryNotFoundError} When absent or archived
	 * @throws {CatalogCategoryInUseError} When live items still use it
	 */
	async archive(id: string): Promise<TCatalogCategory> {
		await this.get(id);
		const live = await this.repository.countLiveItems(id);
		if (live > 0) throw new CatalogCategoryInUseError(live);
		const archived = await this.repository.archive(id);
		if (!archived) throw new CatalogCategoryNotFoundError();
		return archived;
	}
}

/** Component categories (`inventory.component_categories`). */
@injectable()
export class ComponentCategoryService extends CatalogCategoryService {
	constructor(@inject(COMPONENT_CATEGORY_REPOSITORY_TOKEN) repository: ICatalogCategoryRepository) {
		super(repository);
	}
}

/** Material categories (`inventory.material_categories`). */
@injectable()
export class MaterialCategoryService extends CatalogCategoryService {
	constructor(@inject(MATERIAL_CATEGORY_REPOSITORY_TOKEN) repository: ICatalogCategoryRepository) {
		super(repository);
	}
}
