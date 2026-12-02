/**
 * Cross-module port of the investor invitation claim (ERP-0254, ADR-0033
 * G19), implemented by the Investor module with a repository-only facade.
 *
 * @remarks
 * The user module owns the login and the invitation; the investor module owns
 * `investor.investors.user_id`. The claim calls this port so neither module
 * imports the other's repository and no service cycle forms.
 */
export interface IInvestorClaimPort {
	/** Values the claim form prefills for the investor with this email (the phone), or null. */
	prefill(email: string): Promise<{ phone: string | null } | null>;
	/** Links the claimed login to the live investor holding this email. */
	linkUser(email: string, userId: string): Promise<void>;
}
