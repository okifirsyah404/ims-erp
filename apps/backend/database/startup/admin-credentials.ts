/**
 * Bootstrap admin values that must never reach a real database: the loader
 * defaults (`config.loader.ts`) and the `.env.example` placeholder.
 */
const DEFAULT_ADMIN_EMAILS = new Set(['admin@example.com']);
const DEFAULT_ADMIN_PASSWORDS = new Set(['admin123456', 'change-me-in-shared-envs']);

/** No admin exists and `INITIAL_ADMIN_*` is unset or still a default value. */
export class InitialAdminCredentialsError extends Error {
	constructor(missing: string[]) {
		super(
			`No admin account exists yet and ${missing.join(', ')} ${missing.length > 1 ? 'are' : 'is'} unset ` +
				'or still the default. Set them in the backend env (the first admin is created from them), ' +
				'or start with DB_SEED_ON_START=false.',
		);
		this.name = 'InitialAdminCredentialsError';
	}
}

/**
 * The `INITIAL_ADMIN_*` variables that are still defaults.
 *
 * @returns variable names to set; empty when the credentials may be used
 */
export function defaultAdminCredentials(input: { email: string; password: string }): string[] {
	const missing: string[] = [];
	if (!input.email || DEFAULT_ADMIN_EMAILS.has(input.email.toLowerCase())) missing.push('INITIAL_ADMIN_EMAIL');
	if (!input.password || DEFAULT_ADMIN_PASSWORDS.has(input.password)) missing.push('INITIAL_ADMIN_PASSWORD');
	return missing;
}
