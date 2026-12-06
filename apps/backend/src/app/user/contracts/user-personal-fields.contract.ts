import { z } from 'zod';

/**
 * Personal fields owned by `auth.users` (ERP-0034). They moved out of
 * `hr.employees` because they describe the person, not the employment.
 *
 * @remarks
 * `gender` is the closed API contract `male | female`. `birthDate` is a
 * Jakarta `YYYY-MM-DD` business date stored as an instant at midnight.
 */
export const GENDERS = ['male', 'female'] as const;
export const MARITAL_STATUSES = ['single', 'married', 'divorced', 'widowed'] as const;

export const userPersonalFieldsSchema = z.object({
	gender: z.enum(GENDERS).nullable(),
	birthDate: z.date().nullable(),
	birthPlace: z.string().nullable(),
	maritalStatus: z.enum(MARITAL_STATUSES).nullable(),
});

export type TUserPersonalFields = z.infer<typeof userPersonalFieldsSchema>;

/** Patch: only the keys present are written; absent keys stay untouched. */
export type TUserPersonalFieldsPatch = Partial<TUserPersonalFields>;

/**
 * Body of `PATCH /users/me/personal` (U-14): the signed-in user edits their
 * own personal data from `/accounts`. Only the keys sent change; `null`
 * clears a field. `birthDate` is a Jakarta `YYYY-MM-DD` business date.
 */
export const updateSelfPersonalSchema = z.object({
	gender: z.enum(GENDERS).nullish().describe('`male` or `female`; null clears it'),
	birthDate: z.iso.date().nullish().describe('Birth date, `YYYY-MM-DD`; null clears it'),
	birthPlace: z
		.string()
		.trim()
		.max(200)
		.nullish()
		.transform((value) => (value === undefined ? undefined : value || null))
		.describe('Birth place; empty or null clears it'),
	maritalStatus: z.enum(MARITAL_STATUSES).nullish().describe('`single`, `married`, `divorced` or `widowed`; null clears it'),
});

export type TUpdateSelfPersonal = z.output<typeof updateSelfPersonalSchema>;

/** A Jakarta `YYYY-MM-DD` business date as the instant at its midnight. */
export function birthDateOf(value: string | null): Date | null {
	return value ? new Date(`${value}T00:00:00+07:00`) : null;
}

/** The storage patch of a self-service body: only the keys that were sent. */
export function selfPersonalPatch(input: TUpdateSelfPersonal): TUserPersonalFieldsPatch {
	return {
		...(input.gender !== undefined ? { gender: input.gender } : {}),
		...(input.birthDate !== undefined ? { birthDate: birthDateOf(input.birthDate) } : {}),
		...(input.birthPlace !== undefined ? { birthPlace: input.birthPlace } : {}),
		...(input.maritalStatus !== undefined ? { maritalStatus: input.maritalStatus } : {}),
	};
}
