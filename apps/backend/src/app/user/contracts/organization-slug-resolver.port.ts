/**
 * Cross-module port: resolve an organization slug to its id.
 *
 * @remarks
 * Consumed by the invitation pipeline so bulk invite rows (spreadsheet
 * files) can carry a human-readable `organizationSlug` instead of a UUID.
 * Implemented by the organization module's adapter over
 * `OrganizationRepository.findBySlug`; `user` never imports `organization`.
 */
export interface IOrganizationSlugResolverPort {
	/** Null when no live (non-soft-deleted) organization has this slug. */
	resolveIdBySlug(slug: string): Promise<string | null>;

	/**
	 * The id of the single live organization (K12: this ERP serves exactly
	 * one company). Null when there is none, or when more than one is live
	 * — the caller must not guess which one an invitation belongs to.
	 */
	resolveSoleOrganizationId(): Promise<string | null>;
}
