import type { TTx } from '@drizzle/types';
import type { TPaginationResult } from '@ims-erp/common';
import type { InstallRemovalReason, TInstalledComponentSelect } from '@drizzle/schemas/product.schema';
import type { TInstalledComponentListQuery } from './installed-component.contract';

/** Columns of a new install. */
export type TInstallCreateData = Pick<
	TInstalledComponentSelect,
	'productUnitId' | 'componentUnitId' | 'outOfComposition' | 'notes' | 'installedByUserId'
>;

/** Columns a removal writes. */
export type TInstallRemoveData = {
	removalReason: InstallRemovalReason;
	removedByUserId: string | null;
	notes: string | null;
};

/**
 * Persistence contract of `product.installed_components` (DB-9-1, BE-10-1).
 *
 * @remarks
 * Own-module table; reads skip soft-deleted rows. `component_unit_id` is a
 * logical reference checked by the service through the inventory port.
 */
export interface IInstalledComponentRepository {
	/**
	 * One page of the installs of a product unit.
	 *
	 * @param componentUnitIds - When set, only installs of these component units (search)
	 */
	paginate(
		productUnitId: string,
		query: TInstalledComponentListQuery,
		componentUnitIds?: string[],
	): Promise<TPaginationResult<TInstalledComponentSelect>>;
	findById(installId: string): Promise<TInstalledComponentSelect | null>;
	/** Current (not removed) installs of these component units. */
	currentOfComponentUnits(componentUnitIds: string[]): Promise<TInstalledComponentSelect[]>;
	/** Every install of a component unit, newest first. */
	listOfComponentUnit(componentUnitId: string): Promise<TInstalledComponentSelect[]>;
	create(data: TInstallCreateData, tx?: TTx): Promise<TInstalledComponentSelect>;
	/**
	 * Sets `removed_at` on a current install.
	 *
	 * @returns The row, or `null` when it was already removed
	 */
	markRemoved(installId: string, data: TInstallRemoveData, tx?: TTx): Promise<TInstalledComponentSelect | null>;
}
