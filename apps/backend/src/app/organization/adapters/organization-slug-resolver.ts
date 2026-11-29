import { inject, injectable } from 'tsyringe';
import type { IOrganizationSlugResolverPort } from '@app/user/contracts/organization-slug-resolver.port';
import { ORGANIZATION_REPOSITORY_TOKEN } from '../constants/di';
import type { IOrganizationRepository } from '../contracts/organization.repository.interface';

/**
 * Organization adapter for the user module's slug resolver port: bulk
 * invite rows may carry `organizationSlug` instead of a UUID.
 */
@injectable()
export class OrganizationSlugResolverAdapter implements IOrganizationSlugResolverPort {
	constructor(
		@inject(ORGANIZATION_REPOSITORY_TOKEN)
		private readonly organizations: IOrganizationRepository,
	) {}

	async resolveIdBySlug(slug: string): Promise<string | null> {
		const organization = await this.organizations.findBySlug(slug);
		return organization?.id ?? null;
	}

	/**
	 * K12 (PH-UNDANG): the one live organization. The live total is checked
	 * so a second live organization is refused instead of silently picking
	 * the first.
	 */
	async resolveSoleOrganizationId(): Promise<string | null> {
		const page = await this.organizations.paginate({ page: 1, limit: 1 });
		return page.meta.total === 1 ? (page.data[0]?.id ?? null) : null;
	}
}
