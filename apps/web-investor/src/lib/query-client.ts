import { QueryClient } from '@tanstack/react-query';

/**
 * The portal's query client. Errors stay with the screen that made them; the
 * `_authed` guard handles a session the portal refuses.
 */
export const queryClient: QueryClient = new QueryClient({
	defaultOptions: {
		queries: {
			staleTime: 30_000,
			refetchOnWindowFocus: false,
		},
	},
});
