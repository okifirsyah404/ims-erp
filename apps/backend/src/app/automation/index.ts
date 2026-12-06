/**
 * Public entry point of the automation module (ADR-0034: business events,
 * webhooks and deliveries). `src/app/app.ts` mounts `.use(automationModule())`.
 */
import Elysia from 'elysia';

export { registerAutomation } from './container';

/** Elysia instance mounting every automation controller, in route order. */
export function automationModule() {
	return new Elysia({ name: 'automation' });
}
