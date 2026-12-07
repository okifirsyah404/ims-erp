import { useTranslation } from 'react-i18next';
import { erpRoleLabel } from '@ims-erp/common';

import { Checkbox } from '@ims-erp/ui/components/checkbox';
import { Field, FieldLabel } from '@ims-erp/ui/components/field';

/**
 * Toggles one role in a role list (U-14): adds it when checked, removes it
 * otherwise, never duplicates it.
 */
export function toggleRole(roles: readonly string[], role: string, checked: boolean): string[] {
	const without = roles.filter((current) => current !== role);
	return checked ? [...without, role] : without;
}

/**
 * Multi-role checkboxes (P7-4 pattern, shared since U-14).
 *
 * @remarks
 * Renders one checkbox per role in `options`, the roles the caller may hand
 * out (the shared ladder in `@ims-erp/common`); the server re-checks every
 * assignment. Used by the role dialog of `/admin/users`, the new-employee
 * dialog and the employee edit form, so every role picker looks the same.
 */
export function RoleCheckboxes({
	idPrefix,
	options,
	value,
	onChange,
	invalid,
	describedBy,
	className = 'grid grid-cols-2 gap-2 sm:grid-cols-3',
}: {
	/** Prefix of the checkbox ids; the first checkbox gets `${idPrefix}-first` for focus. */
	idPrefix: string;
	options: readonly string[];
	value: readonly string[];
	onChange: (roles: string[]) => void;
	invalid?: boolean;
	/** `id` of the error or hint the group points at. */
	describedBy?: string;
	/** Grid classes; a narrow dialog uses fewer columns so labels are not cut. */
	className?: string;
}) {
	const { i18n } = useTranslation();
	return (
		<div role='group' aria-invalid={invalid || undefined} aria-describedby={describedBy} className={className}>
			{options.map((role, index) => {
				const id = index === 0 ? `${idPrefix}-first` : `${idPrefix}-${role}`;
				return (
					<Field key={role} orientation='horizontal' className='rounded-md border px-3 py-2 has-[[data-checked]]:bg-accent'>
						<Checkbox id={id} checked={value.includes(role)} onCheckedChange={(checked) => onChange(toggleRole(value, role, checked === true))} />
						<FieldLabel htmlFor={id} className='cursor-pointer'>
							{erpRoleLabel(role, i18n.language)}
						</FieldLabel>
					</Field>
				);
			})}
		</div>
	);
}
