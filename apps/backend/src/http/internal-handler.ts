/**
 * The application's own request handler, for in-process calls (ADR-0034,
 * BE-5-4).
 *
 * @remarks
 * `createApp()` registers `app.handle` here. The filtered API document reads
 * `/docs/json` through it, and an MCP tool call is replayed as the HTTP request
 * of its route with the caller's own `Authorization` header, so permission,
 * key scope, ownership and audit apply exactly as for a direct API call.
 */
type THandler = (request: Request) => Promise<Response>;

let handler: THandler | null = null;

/** Called once by `createApp()`. */
export function setInternalHandler(next: THandler): void {
	handler = next;
}

/** Runs a request through the application; throws before `createApp()` ran. */
export function internalFetch(request: Request): Promise<Response> {
	if (!handler) throw new Error('The application handler is not registered yet');
	return handler(request);
}
