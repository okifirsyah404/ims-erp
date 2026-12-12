import tailwindcss from '@tailwindcss/vite';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

/** Split a comma-separated env value into trimmed, non-empty entries. */
function csv(value: string | undefined): string[] {
	return (value ?? '')
		.split(',')
		.map((entry) => entry.trim())
		.filter((entry) => entry.length > 0);
}

/**
 * One CORS_ORIGINS entry as a Vite `cors.origin` matcher: an exact origin
 * stays a string; `https://*.example.com` becomes an anchored RegExp that
 * matches exactly one subdomain label (same rule as the backend's
 * `toCorsMatchers`).
 */
function corsOrigin(entry: string): string | RegExp {
	const origin = entry.replace(/\/+$/, '').toLowerCase();
	const wildcard = /^(https?):\/\/\*\.(.+)$/.exec(origin);
	if (!wildcard) return origin;
	const rest = wildcard[2]!.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	return new RegExp(`^${wildcard[1]}:\\/\\/[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\\.${rest}$`);
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
	// Prefix '' reads every key, not only VITE_*; these two are config-only and
	// never reach the client bundle (Vite still exposes VITE_* alone there).
	const env = loadEnv(mode, import.meta.dirname, '');
	// Origins allowed to call the dev/preview server cross-origin, e.g.
	// "https://admin.example.com,http://localhost:3001,https://*.example.com"
	// (a leading "*." allows one subdomain level). Empty = Vite's
	// default (localhost origins only).
	const corsOrigins = csv(env.CORS_ORIGINS).map(corsOrigin);
	// Host names the dev/preview server answers to besides localhost, e.g.
	// "erp.example.test,.ngrok-free.app" (a leading dot allows subdomains).
	const allowedHosts = csv(env.ALLOWED_HOSTS);
	const server = {
		// 5175: web-admin owns 5173 and web-employee 5174, so all three can run side by side.
		port: 5175,
		...(corsOrigins.length > 0 ? { cors: { origin: corsOrigins } } : {}),
		...(allowedHosts.length > 0 ? { allowedHosts } : {}),
	};

	return {
		plugins: [
			tanstackRouter({
				target: 'react',
				autoCodeSplitting: true,
			}),
			tailwindcss(),
			react(),
		],
		resolve: {
			tsconfigPaths: true,
		},
		server,
		preview: server,
	};
});
