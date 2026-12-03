import { z } from 'zod';
import { EMPLOYMENT_STATUSES, EMPLOYMENT_TYPES, FREELANCE_RATE_TYPES, PLACEMENTS, WORK_TYPES } from '@drizzle/schemas/human-resource.schema';
import { docEnum, docId, docMoney, docTimestamp, docUserId } from '@http/openapi-fields';

/**
 * Response bodies of the employee master routes (`/human-resources/employees`)
 * and the employee pickers.
 *
 * @remarks
 * `nationalId` (NIK) and `taxId` (NPWP) are shown in full only to callers with
 * `employee:read_private`; anyone else gets them masked to the last four
 * characters. Every other field is visible to every `employee:read` holder.
 */

/** The login behind an employee, on the detail endpoint only. No credential data. */
export const employeeAccountSchema = z
	.object({
		id: docUserId('Id of the login (`auth.users`)'),
		name: z.string(),
		email: z.string(),
		emailVerified: z.boolean(),
		username: z.string().nullable(),
		displayUsername: z.string().nullable(),
		image: z.string().nullable().describe('Avatar URL, when the login has one'),
		phone: z.string().nullable(),
		bio: z.string().nullable(),
		role: z.string().nullable().describe('Application role(s), comma-joined; `null` for a plain user'),
		status: z.string().describe('Account status of the login'),
		banned: z.boolean(),
		banReason: z.string().nullable(),
		banExpires: z.string().nullable().describe('ISO 8601 timestamp'),
		claimedAt: z.string().nullable().describe('When the invitation was claimed (ISO 8601); `null` while it is pending'),
		createdAt: z.string().describe('ISO 8601 timestamp'),
		updatedAt: z.string().describe('ISO 8601 timestamp'),
	})
	.describe('The login (`auth.users`) linked to the employee');

/** One employee as the API returns it (list rows, detail, create, update, invite). */
export const employeeRecordSchema = z
	.object({
		id: docId(),
		organizationId: z.string().nullable().describe('Owning organization; `null` is a company-level employee (managed by application admins only)'),
		userId: docUserId('Id of the linked login; `null` while the employee has no login (imported, not yet invited)').nullable(),
		employeeCode: z.string().describe('Unique within the organization, e.g. `EMP-00001`'),
		fullName: z.string(),
		nickname: z.string().nullable(),
		nationalId: z.string().nullable().describe('NIK. Masked to the last four characters unless the caller holds `employee:read_private`'),
		taxId: z.string().nullable().describe('NPWP. Masked to the last four characters unless the caller holds `employee:read_private`'),
		ptkpStatus: z.string().nullable().meta({ enum: ['TK/0', 'TK/1', 'TK/2', 'TK/3', 'K/0', 'K/1', 'K/2', 'K/3'] }).describe('PTKP status; `null` counts as TK/0'),
		bpjsHealthNumber: z.string().nullable(),
		bpjsEmploymentNumber: z.string().nullable(),
		email: z.string().nullable(),
		phone: z.string().nullable(),
		photoObjectKey: z.string().nullable().describe('Storage key of the photo (not a URL)'),
		employmentStatus: docEnum(EMPLOYMENT_STATUSES),
		employmentType: docEnum(EMPLOYMENT_TYPES, 'Employment type; `freelance` has no leave quota, overtime or monthly salary'),
		workType: docEnum(WORK_TYPES),
		placement: z.enum(PLACEMENTS).describe('Where the employee works by default: office or field'),
		freelanceRateType: z.enum(FREELANCE_RATE_TYPES).nullable().describe('How a freelance employee is paid; `null` for every other type'),
		freelanceDailyRate: docMoney('Daily rate of a freelance employee paid per day, IDR minor units').nullable(),
		hireDate: docTimestamp('Hire date as an instant at Jakarta midnight (ISO 8601)').nullable(),
		terminationDate: docTimestamp('Termination date as an instant at Jakarta midnight (ISO 8601)').nullable(),
		managerEmployeeId: docId('Manager (another employee of the same organization or company level)').nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp().nullable(),
		gender: z.enum(['male', 'female']).nullable().describe('Personal field kept on the login; `null` while the employee has no login'),
		birthDate: z.string().nullable().describe('Personal field kept on the login: ISO 8601 instant at Jakarta midnight'),
		birthPlace: z.string().nullable().describe('Personal field kept on the login'),
		maritalStatus: z.enum(['single', 'married', 'divorced', 'widowed']).nullable().describe('Personal field kept on the login'),
		account: employeeAccountSchema.nullable().optional().describe('The linked login. Only on the detail endpoint; `null` when the employee has no login'),
		login: z
			.object({
				username: z.string().nullable(),
				image: z.string().nullable(),
			})
			.nullable()
			.optional()
			.describe('Handle and avatar of the login. Only on list rows'),
	})
	.meta({ id: 'EmployeeRecord' });

/** One option of the warehouse PIC picker. */
export const employeePickerRowSchema = z
	.object({
		id: docId(),
		employeeCode: z.string(),
		fullName: z.string(),
		organizationId: z.string().nullable().describe('`null` for a company-level employee'),
	})
	.meta({ id: 'EmployeePickerRow' });

/** `data` of `DELETE /human-resources/employees/:id`. */
export const employeeArchivedSchema = z.object({ archived: z.literal(true) });

/** A person in a picker or a grid row: the same three fields everywhere. */
export const employeePersonRefSchema = z
	.object({
		id: docId(),
		employeeCode: z.string(),
		fullName: z.string(),
	})
	.meta({ id: 'EmployeePersonRef' });

/** `data` of an all-or-nothing spreadsheet import. */
export const employeeImportResultSchema = z
	.object({
		imported: z.number().int().describe('Rows written; 0 when any row had a problem'),
		errors: z
			.array(
				z.object({
					row: z.number().int().describe('Sheet row number'),
					code: z.string().describe('Translation key suffix of the problem, e.g. `duplicate`, `emailTaken`'),
					value: z.string().describe('The offending cell value'),
				}),
			)
			.describe('Every problem found, with its row; empty when the import succeeded'),
	})
	.meta({ id: 'EmployeeImportResult' });
