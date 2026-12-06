/**
 * U-20 (RU-14): the leave form is JSON, or `multipart/form-data` when it
 * carries the attachment (field `file`); the other fields are the same. An
 * empty multipart field reads as `null`, like an omitted JSON one.
 */
export function leaveForm(body: unknown): { fields: Record<string, unknown>; file: File | undefined } {
	const { file, ...fields } = (body ?? {}) as Record<string, unknown>;
	return {
		fields: Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, value === '' ? null : value])),
		file: file instanceof File ? file : undefined,
	};
}
