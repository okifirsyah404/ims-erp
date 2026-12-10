/**
 * Site check-in radius in the web (WA-3-1, DB-3-3).
 *
 * @remarks
 * The API takes and returns whole metres only; the unit (`m` or `km`) is a
 * form choice that is never stored. These helpers convert between the typed
 * value and metres, validate it, and pick the unit to show a stored value in.
 * Mirrors `DEFAULT_ATTENDANCE_RADIUS_METERS` / `MAX_ATTENDANCE_RADIUS_METERS`
 * of `apps/backend/drizzle/schemas/project.schema.ts`.
 */

/** Radius a project starts with (the backend column default). */
export const DEFAULT_ATTENDANCE_RADIUS_METERS = 50;

/** Largest radius the API accepts, in metres. */
export const MAX_ATTENDANCE_RADIUS_METERS = 10_000;

export const RADIUS_UNITS = ['m', 'km'] as const;
export type TRadiusUnit = (typeof RADIUS_UNITS)[number];

/** A radius as the form holds it: the typed text and the picked unit. */
export type TRadiusDraft = { value: string; unit: TRadiusUnit };

/** Why a typed radius is refused; `null` = valid. */
export type TRadiusError = 'required' | 'invalid' | 'min' | 'max' | null;

/**
 * The typed radius in whole metres: `km × 1000` or the metres, rounded to an
 * integer. `null` when the text is empty or not a number.
 */
export function radiusToMeters(draft: TRadiusDraft): number | null {
	const text = draft.value.trim().replace(',', '.');
	if (text === '') return null;
	const parsed = Number(text);
	if (!Number.isFinite(parsed)) return null;
	return Math.round(draft.unit === 'km' ? parsed * 1000 : parsed);
}

/**
 * The draft that shows a stored radius: km when the metres are a whole
 * multiple of 1000, otherwise metres.
 */
export function radiusFromMeters(meters: number): TRadiusDraft {
	if (meters >= 1000 && meters % 1000 === 0) return { value: String(meters / 1000), unit: 'km' };
	return { value: String(meters), unit: 'm' };
}

/** Validate a typed radius: present, a number, `> 0` after rounding, and at most the maximum. */
export function validateRadius(draft: TRadiusDraft): TRadiusError {
	if (draft.value.trim() === '') return 'required';
	const meters = radiusToMeters(draft);
	if (meters === null) return 'invalid';
	if (meters <= 0) return 'min';
	if (meters > MAX_ATTENDANCE_RADIUS_METERS) return 'max';
	return null;
}

/**
 * A radius for display: `50 m`, `1.5 km` (locale number format and unit
 * symbol from `Intl`, no locale keys needed). Metres from 1000 up show in km.
 */
export function formatRadius(meters: number, language: string): string {
	if (meters >= 1000) {
		return new Intl.NumberFormat(language, { style: 'unit', unit: 'kilometer', unitDisplay: 'short', maximumFractionDigits: 3 }).format(meters / 1000);
	}
	return new Intl.NumberFormat(language, { style: 'unit', unit: 'meter', unitDisplay: 'short', maximumFractionDigits: 0 }).format(meters);
}
