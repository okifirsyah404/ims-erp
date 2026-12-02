import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { isDeviceUnverified, PORTAL_QUERY_KEY } from '@/lib/portal-api';

/**
 * A portal call refused because this device is no longer trusted (the trust
 * expired, was revoked on another device, or the password changed): drop the
 * cached portal answers and send the investor to the code page, back to the
 * same URL afterwards. Every other error stays with the screen that made it.
 */
function onPortalError(error: unknown): void {
	if (!isDeviceUnverified(error) || typeof window === 'undefined') return;
	queryClient.removeQueries({ queryKey: PORTAL_QUERY_KEY });
	if (window.location.pathname === '/verify-device') return;
	const back = `${window.location.pathname}${window.location.search}`;
	window.location.assign(`/verify-device?redirect=${encodeURIComponent(back)}`);
}

export const queryClient: QueryClient = new QueryClient({
	queryCache: new QueryCache({ onError: onPortalError }),
	mutationCache: new MutationCache({ onError: onPortalError }),
	defaultOptions: {
		queries: {
			staleTime: 30_000,
			refetchOnWindowFocus: false,
		},
	},
});
