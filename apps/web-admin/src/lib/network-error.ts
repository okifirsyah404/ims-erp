import { networkError } from '@/lib/api-error';

/**
 * `fetch` that turns a request which never reached the server (offline,
 * server down, DNS or CORS failure) into an {@link ApiError} with the
 * translated `common:error.network` message (U-5), instead of the browser's
 * raw "Failed to fetch" / "NetworkError" / "Load failed".
 *
 * @remarks
 * An aborted request (TanStack Query cancelling a stale query) is rethrown
 * unchanged so callers still see the `AbortError`.
 */
export async function fetchOrNetworkError(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
	try {
		return await fetch(input, init);
	} catch (cause) {
		if (cause instanceof Error && cause.name === 'AbortError') throw cause;
		throw networkError(cause);
	}
}
