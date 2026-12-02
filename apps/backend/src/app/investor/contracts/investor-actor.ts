/**
 * Who acts on an admin investor route: the signed-in staff member and the
 * organization of the request. The investor tables are company-wide; the
 * organization id is only for the finance and payment contracts and the
 * audit trail.
 */
export type TInvestorActor = {
	userId: string;
	email: string;
	organizationId: string;
	ip?: string | null;
	userAgent?: string | null;
};
