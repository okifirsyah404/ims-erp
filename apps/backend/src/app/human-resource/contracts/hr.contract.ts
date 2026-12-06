import type { TAccountDetail } from '@app/user/services/exported-user.service';
import { z } from 'zod';
import { organizationRoleSchema } from '@ims-erp/common';
import {
	EMPLOYMENT_STATUSES,
	EMPLOYMENT_TYPES,
	FREELANCE_RATE_TYPES,
	PLACEMENTS,
	WORK_TYPES,
	type TEmployeeSelect,
} from '@drizzle/schemas/human-resource.schema';
import type { TPaginationResult } from '@ims-erp/common';

/**
 * Request schemas for the employee API (`/hr/employees`, ERP-0034).
 *
 * @remarks
 * Parsed at the controller boundary before any service call. Business dates
 * are Jakarta `YYYY-MM-DD` strings, stored as instants at midnight.
 */

const optionalText = (max: number) =>
	z
		.string()
		.trim()
		.max(max)
		.nullish()
		.transform((value) => (value ? value : null));

/** PTKP statuses (ERP-0138); `NULL` on the employee counts as TK/0. */
export const EMPLOYEE_PTKP_STATUSES = ['TK/0', 'TK/1', 'TK/2', 'TK/3', 'K/0', 'K/1', 'K/2', 'K/3'] as const;

/** Identity/contact fields a caller can set on create and update. */
export const employeeBaseSchema = z.object({
	employeeCode: z
		.string()
		.trim()
		.max(32)
		.nullish()
		.transform((value) => (value ? value : null))
		.describe('Employee code; the next `EMP-…` number is reserved when omitted'),
	fullName: z.string().trim().min(1).max(200).describe('Full name'),
	nickname: optionalText(100).describe('Nickname'),
	gender: z.enum(['male', 'female']).nullish().describe('Kept on the login, so it is only stored once the employee has one'),
	birthDate: z.iso.date().nullish().describe('Birth date, `YYYY-MM-DD`; kept on the login'),
	birthPlace: optionalText(200).describe('Birth place; kept on the login'),
	nationalId: optionalText(32).describe('NIK. Ignored on update unless the caller holds `employee:read_private`'),
	/** NPWP; private like the NIK (ERP-0138). */
	taxId: optionalText(32).describe('NPWP. Ignored on update unless the caller holds `employee:read_private`'),
	ptkpStatus: z.enum(EMPLOYEE_PTKP_STATUSES).nullish().describe('PTKP status for PPh 21; empty counts as TK/0'),
	bpjsHealthNumber: optionalText(32).describe('BPJS Kesehatan number'),
	bpjsEmploymentNumber: optionalText(32).describe('BPJS Ketenagakerjaan number'),
	maritalStatus: z
		.enum(['single', 'married', 'divorced', 'widowed'])
		.nullish()
		.describe('Marital status; kept on the login'),
	email: z.email().max(320).nullish().describe('Email; on create it is also the address the invitation is sent to and must not belong to another employee'),
	phone: optionalText(100).describe('Phone number'),
	employmentStatus: z.enum(EMPLOYMENT_STATUSES).default('active').describe('active, inactive or terminated'),
	employmentType: z.enum(EMPLOYMENT_TYPES).default('permanent').describe('Employment type; `freelance` has no leave quota, overtime or monthly salary'),
	workType: z.enum(WORK_TYPES).default('onsite').describe('onsite, remote or hybrid'),
	/** B-45 (KL-1): office or field (default office). */
	placement: z.enum(PLACEMENTS).default('office').describe('Where the employee works by default: office or field'),
	/** B-45 (KL-4): freelance only; dropped for any other employment type. */
	freelanceRateType: z.enum(FREELANCE_RATE_TYPES).nullish().describe('Freelance only: paid `daily` (default) or `lump_sum`; dropped for any other employment type'),
	/** B-45 (KL-4): IDR minor units per valid day; required when paid daily. */
	freelanceDailyRate: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).nullish().describe('Freelance paid daily: rate per valid day in IDR minor units (required then)'),
	hireDate: z.iso.date().nullish().describe('Hire date, `YYYY-MM-DD`'),
	terminationDate: z.iso.date().nullish().describe('Termination date, `YYYY-MM-DD`'),
	managerEmployeeId: z.uuid().nullish().describe('Manager: an employee of the same organization or company level'),
});

/** Invite-first creation: employee fields plus the invitation payload. */
export const createEmployeeSchema = employeeBaseSchema.extend({
	/** Target organization; omit for a company-level employee (admins only). */
	organizationId: z.string().min(1).nullish().describe('Target organization; omit for a company-level employee (application admins only)'),
	/** Organization roles granted on claim (org path only; default `member`). */
	organizationRoles: z.array(organizationRoleSchema).min(1).optional().describe('Organization roles granted when the invitation is claimed (default `member`); the caller may only grant roles their own role may assign'),
});

/**
 * Patch: everything optional, identity columns never change here.
 *
 * @remarks
 * B-45-F1: the defaulted fields are redeclared without their default, so a
 * patch that omits them leaves them as they are (`.partial()` alone kept the
 * defaults and reset employment status, type, work type and placement).
 */
export const updateEmployeeSchema = employeeBaseSchema.partial().extend({
	employmentStatus: z.enum(EMPLOYMENT_STATUSES).optional(),
	employmentType: z.enum(EMPLOYMENT_TYPES).optional(),
	workType: z.enum(WORK_TYPES).optional(),
	placement: z.enum(PLACEMENTS).optional(),
	employeeCode: z
		.string()
		.trim()
		.min(1)
		.max(32)
		.nullish()
		.transform((value) => (value ? value : null)),
});

/** Sort fields of the employee table (a whitelist; never raw input in SQL). */
export const EMPLOYEE_SORT_FIELDS = ['fullName', 'employeeCode', 'hireDate', 'createdAt'] as const;

export const employeeListQuerySchema = z.object({
	page: z.coerce.number().int().min(1).default(1).describe('Page number, from 1'),
	limit: z.coerce.number().int().min(1).max(100).default(20).describe('Rows per page, at most 100'),
	search: z.string().trim().max(100).optional().describe('Matches name, code or email (case-insensitive, partial)'),
	status: z.enum(EMPLOYMENT_STATUSES).optional().describe('Only this employment status'),
	organizationId: z.string().min(1).optional().describe('Only employees of this organization'),
	/** `company` selects only company-level (`organization_id IS NULL`). */
	scope: z.enum(['all', 'organization', 'company']).default('all').describe('`all`, `organization` (the caller\'s own) or `company` (company-level employees only)'),
	employmentType: z.enum(EMPLOYMENT_TYPES).optional().describe('Only this employment type'),
	workType: z.enum(WORK_TYPES).optional().describe('Only this work type'),
	placement: z.enum(PLACEMENTS).optional().describe('Accepted, but the list does not filter by placement yet'),
	/** On `auth.users` (ERP-0034): resolved to user ids through the user module. */
	gender: z.enum(['male', 'female']).optional().describe('Only this gender (kept on the login)'),
	maritalStatus: z.enum(['single', 'married', 'divorced', 'widowed']).optional().describe('Only this marital status (kept on the login)'),
	/** `yes`: has a login; `no`: no login (`user_id IS NULL`). */
	login: z.enum(['yes', 'no']).optional().describe('`yes`: has a login; `no`: no login yet (imported, not invited)'),
	/** U-14 (RU-7): `yes` lists the archived (soft-deleted) employees instead of the live ones. */
	archived: z.enum(['yes', 'no']).default('no').describe('`yes`: only archived employees (to restore them); `no`: live employees'),
	sortBy: z.enum(EMPLOYEE_SORT_FIELDS).default('fullName').describe('Sort field'),
	sortDir: z.enum(['asc', 'desc']).default('asc').describe('Sort direction'),
});

export const idParamSchema = z.object({ id: z.uuid().describe('Employee id') });

/** Picker query: warehouse form asks for candidates of the linked orgs. */
export const employeePickerQuerySchema = z.object({
	organizationIds: z
		.string()
		.min(1)
		.transform((value) =>
			value
				.split(',')
				.map((id) => id.trim())
				.filter(Boolean),
		)
		.describe('Comma-separated organization ids whose employees are offered (company-level employees are always included)'),
	search: z.string().trim().max(100).optional().describe('Matches the name (case-insensitive, partial)'),
	limit: z.coerce.number().int().min(1).max(100).default(20).describe('At most this many candidates'),
});

export type TCreateEmployee = z.output<typeof createEmployeeSchema>;
export type TUpdateEmployee = z.output<typeof updateEmployeeSchema>;
export type TEmployeeListQuery = z.output<typeof employeeListQuerySchema>;

/**
 * Page settings and filters of the employee listing, plus the caller's scope.
 *
 * @remarks
 * `organizationIds`/`includeCompany` are resolved by the service from the
 * caller's context, not supplied by the client.
 */
export type TEmployeePaginationRequest = TEmployeeListQuery & {
	/** Restrict to these organization ids (null = company-level only). */
	organizationIds: string[] | null;
	/** Include company-level rows (organization_id IS NULL). */
	includeCompany: boolean;
	/** Only these user ids (a personal-field filter matched them); `null` = no such filter. */
	userIds?: string[] | null;
};
export type TEmployeePickerQuery = z.output<typeof employeePickerQuerySchema>;

/** Picker row: minimal dropdown payload. */
export type TEmployeePickerRow = {
	id: string;
	employeeCode: string;
	fullName: string;
	organizationId: string | null;
};

/** Employee as the API returns it (dates as ISO strings). */
export type TEmployeeDto = TEmployeeSelect & {
	createdAt: string;
	updatedAt: string;
	deletedAt: string | null;
	birthDate: string | null;
	hireDate: string | null;
	terminationDate: string | null;
	/**
	 * The linked login (`auth.users`), on the detail endpoint only: `null`
	 * when the employee has no login, absent on lists.
	 */
	account?: TAccountDetail | null;
	/** Avatar and handle of the login, on list rows (the table identity cell). */
	login?: { username: string | null; image: string | null } | null;
};

export type TEmployeePage = TPaginationResult<TEmployeeDto>;

/** L-12-D: invites an employee without a login (e.g. imported); email defaults to the record. */
export const inviteExistingEmployeeSchema = z.object({
	email: z.email().max(320).nullish().describe('Login email; defaults to the email of the employee record'),
	organizationRoles: z.array(organizationRoleSchema).min(1).optional().describe('Organization roles granted when the invitation is claimed; the caller may only grant roles their own role may assign'),
});
