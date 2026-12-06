import { DRIZZLE_TOKEN } from '@di/provider';
import { productComponents, type TProductComponentSelect } from '@drizzle/schemas/product.schema';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import { and, asc, eq, isNull, max } from 'drizzle-orm';
import { inject, injectable } from 'tsyringe';
import type {
	IProductComponentRepository,
	TProductComponentLine,
} from '../contracts/product-component.repository.interface';

/** Drizzle implementation of {@link IProductComponentRepository}. */
@injectable()
export class ProductComponentRepository implements IProductComponentRepository {
	constructor(@inject(DRIZZLE_TOKEN) private readonly database: BunSQLDatabase) {}

	list(productModelId: string): Promise<TProductComponentSelect[]> {
		return this.database
			.select()
			.from(productComponents)
			.where(and(eq(productComponents.productModelId, productModelId), isNull(productComponents.deletedAt)))
			.orderBy(asc(productComponents.sortOrder), asc(productComponents.createdAt));
	}

	async findRow(productModelId: string, rowId: string): Promise<TProductComponentSelect | null> {
		const [row] = await this.database
			.select()
			.from(productComponents)
			.where(
				and(
					eq(productComponents.id, rowId),
					eq(productComponents.productModelId, productModelId),
					isNull(productComponents.deletedAt),
				),
			)
			.limit(1);
		return row ?? null;
	}

	async add(productModelId: string, line: TProductComponentLine): Promise<TProductComponentSelect> {
		const [{ last }] = await this.database
			.select({ last: max(productComponents.sortOrder) })
			.from(productComponents)
			.where(and(eq(productComponents.productModelId, productModelId), isNull(productComponents.deletedAt)));
		const [row] = await this.database
			.insert(productComponents)
			.values({
				productModelId,
				itemType: line.itemType,
				itemId: line.itemId,
				quantity: line.quantity.toFixed(3),
				sortOrder: last === null ? 0 : Number(last) + 1,
				createdAt: new Date(),
			})
			.returning();
		return row;
	}

	async updateQuantity(rowId: string, quantity: number): Promise<void> {
		await this.database
			.update(productComponents)
			.set({ quantity: quantity.toFixed(3), updatedAt: new Date() })
			.where(and(eq(productComponents.id, rowId), isNull(productComponents.deletedAt)));
	}

	async remove(rowId: string): Promise<void> {
		const now = new Date();
		await this.database
			.update(productComponents)
			.set({ deletedAt: now, updatedAt: now })
			.where(and(eq(productComponents.id, rowId), isNull(productComponents.deletedAt)));
	}

	async replace(productModelId: string, lines: TProductComponentLine[]): Promise<void> {
		await this.database.transaction(async (tx) => {
			const now = new Date();
			await tx
				.update(productComponents)
				.set({ deletedAt: now, updatedAt: now })
				.where(and(eq(productComponents.productModelId, productModelId), isNull(productComponents.deletedAt)));
			if (!lines.length) return;
			await tx.insert(productComponents).values(
				lines.map((line, index) => ({
					productModelId,
					itemType: line.itemType,
					itemId: line.itemId,
					quantity: line.quantity.toFixed(3),
					sortOrder: index,
					createdAt: now,
				})),
			);
		});
	}
}
