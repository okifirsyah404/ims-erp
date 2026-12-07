/**
 * Which warehouses a stock reader may see (BE-8-2, ERP-0322).
 *
 * @remarks
 * The unit lists and the material balance list are guarded by `stock:read`
 * and then narrowed to the caller's warehouses: an application admin sees
 * every warehouse; a person in charge (PIC) of one or more warehouses sees
 * only those; a `stock:read` holder who is in charge of no warehouse keeps
 * the role-wide view (one organization, ADR-0031). The PIC grants are read
 * through {@link IWarehousePicResolver}, the same port the warehouse guard
 * uses, so no module reads another module's tables.
 */
import { GLOBAL_ADMIN_ROLE, hasAppRole } from '@providers/better-auth/ac/admin-ac';
import type { ErpContext } from './elysia-auth';
import type { IWarehousePicResolver } from './warehouse-pic-resolver';

/**
 * The warehouse ids the caller is limited to, or `undefined` for every warehouse.
 *
 * @param erp - The guard-resolved caller
 * @param pic - The person-in-charge lookup
 */
export async function readableWarehouseIds(
	erp: Pick<ErpContext, 'session'>,
	pic: IWarehousePicResolver,
): Promise<string[] | undefined> {
	if (hasAppRole(erp.session.user.role, GLOBAL_ADMIN_ROLE)) return undefined;
	const managed = await pic.listWarehouseIdsForUser(erp.session.user.id);
	return managed.length > 0 ? managed : undefined;
}

/**
 * Applies a read scope to a requested warehouse filter.
 *
 * @param scope - From {@link readableWarehouseIds}
 * @param requested - The `warehouseId` / `storageWarehouseId` the caller asked for
 * @returns The warehouse ids to filter by (`undefined` = no filter; an empty
 * array = nothing visible, for a warehouse outside the caller's scope)
 */
export function narrowWarehouses(scope: string[] | undefined, requested: string | undefined): string[] | undefined {
	if (requested) return !scope || scope.includes(requested) ? [requested] : [];
	return scope;
}
