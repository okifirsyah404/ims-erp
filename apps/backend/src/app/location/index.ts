/**
 * Public entry point of the location module.
 *
 * @remarks
 * Exports the module's HTTP surface as a single Elysia factory
 * (`locationModule()`) plus the composition-root registration, so
 * `src/app/app.ts` only mounts `.use(locationModule())` and never lists
 * the module's controllers individually. Mirrors every other module
 * entry point.
 */
import Elysia from 'elysia';

import { LocationController } from './controllers/location.controller';

export { registerLocation } from './container';
export { ExportedLocationService } from './services/exported-location.service';
export { AddressService } from './services/address.service';
export { ADDRESS_SERVICE_TOKEN } from './constants/di';
export type { TAddressView, TAddressOwnerType } from './contracts/address.repository.interface';
export type { TVillagePath } from './contracts/village.repository.interface';

/** Elysia instance mounting every location controller, in route order. */
export function locationModule() {
	return new Elysia({ name: 'location' }).use(LocationController.plugin());
}
