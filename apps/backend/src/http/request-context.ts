import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Per-request facts that shared layers need but that are not passed through
 * every service call (ADR-0034, BE-5-3).
 *
 * @remarks
 * `createApp()` opens one mutable store per request in a synchronous
 * `onRequest` hook, so every later continuation of that request sees it; the
 * ERP guard fills `apiKeyId` when the caller authenticated with a personal API
 * key, and the audit writer copies it onto every entry. Outside a request (a
 * queue worker, a unit test) there is no store and the getters return `null`.
 */
export type TRequestContext = {
	/** `auth.apikeys.id` of the personal key that authenticated the request. */
	apiKeyId?: string | null;
};

const storage = new AsyncLocalStorage<TRequestContext>();

/** Opens a fresh store for the current request (called from `onRequest`). */
export function enterRequestContext(): void {
	storage.enterWith({});
}

/** Runs `work` inside its own store (tests, workers). */
export function runWithRequestContext<T>(context: TRequestContext, work: () => T): T {
	return storage.run(context, work);
}

/** Records the personal API key of the current request; a no-op outside one. */
export function setRequestApiKeyId(apiKeyId: string): void {
	const store = storage.getStore();
	if (store) store.apiKeyId = apiKeyId;
}

/** The personal API key of the current request, or `null`. */
export function currentApiKeyId(): string | null {
	return storage.getStore()?.apiKeyId ?? null;
}
