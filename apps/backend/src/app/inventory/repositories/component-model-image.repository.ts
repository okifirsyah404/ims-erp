import { DRIZZLE_TOKEN } from '@di/provider';
import { componentModelImages } from '@drizzle/schemas/inventory.schema';
import { GalleryRepositoryBase } from '@shared/media';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import { inject, injectable } from 'tsyringe';

/** Gallery rows of `inventory.component_model_images` (ADR-0036). */
@injectable()
export class ComponentModelImageRepository extends GalleryRepositoryBase {
	constructor(@inject(DRIZZLE_TOKEN) database: BunSQLDatabase) {
		super(database, componentModelImages, 'componentModelId');
	}
}
