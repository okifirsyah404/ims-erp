import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { erpRoleLabel } from '@ims-erp/common';

import { Button } from '@ims-erp/ui/components/button';
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '@ims-erp/ui/components/dialog';
import { FieldGroup } from '@ims-erp/ui/components/field';
import { RequiredLegend } from '@/components/form/field-label';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { FormField } from '@/components/form/form-field';
import { focusControl } from '@/lib/form-validation';
import { Spinner } from '@ims-erp/ui/components/spinner';
import { RoleCheckboxes } from '@/components/admin/role-checkboxes';
import { useAssignableOrgRoles } from '@/lib/use-caller-org-roles';

/**
 * Role editor for one user of the company organization (M12-14, KF-R1).
 *
 * @remarks
 * Multi-role checkboxes over the roles the caller may assign
 * (`useAssignableOrgRoles`): the shared ladder in `@ims-erp/common` hides what
 * the server would reject, and the server re-checks it anyway. `owner` is only
 * offered to an owner, which is why the ladder — not a static list — decides.
 *
 * The dialog is mounted only while open, so every open starts from the member's
 * current roles. P7-6 pattern (U-7g, F102): two columns so role names are not
 * cut, "at least one role" is required with its reason worded under the
 * list on submit (Save is never disabled for an empty pick), and a refused
 * save stays on the dialog (`formMessage`).
 */
export function UserRolesDialog({
	open,
	onOpenChange,
	userName,
	organizationId,
	currentRoles,
	onSave,
	saving,
	formMessage,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	userName: string;
	organizationId: string;
	currentRoles: string[];
	onSave: (roles: string[]) => void;
	saving: boolean;
	/** The last refused save, shown at the top of the dialog. */
	formMessage?: string | null;
}) {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			{open && (
				<UserRolesDialogBody
					userName={userName}
					organizationId={organizationId}
					currentRoles={currentRoles}
					onSave={onSave}
					onCancel={() => onOpenChange(false)}
					saving={saving}
					formMessage={formMessage}
				/>
			)}
		</Dialog>
	);
}

function UserRolesDialogBody({
	userName,
	organizationId,
	currentRoles,
	onSave,
	onCancel,
	saving,
	formMessage,
}: {
	userName: string;
	organizationId: string;
	currentRoles: string[];
	onSave: (roles: string[]) => void;
	onCancel: () => void;
	saving: boolean;
	formMessage?: string | null;
}) {
	const { t, i18n } = useTranslation(['admin', 'common']);
	const [roles, setRoles] = useState<string[]>(currentRoles);
	const [rolesError, setRolesError] = useState<string | null>(null);
	const { roles: assignableRoles, isPending } = useAssignableOrgRoles(
		organizationId,
		currentRoles,
	);

	// A role the caller may not hand out stays visible when the member already
	// holds it: removing it is not an escalation, and hiding it would make the
	// list look like it was lost.
	const hiddenRoles = currentRoles.filter(
		(role) => !assignableRoles.includes(role as never),
	);

	return (
		<DialogContent className='sm:max-w-xl'>
			<form
				noValidate
				className='flex flex-col gap-4'
				onSubmit={(event) => {
					event.preventDefault();
					if (roles.length === 0) {
						setRolesError(t('users.rolesDialog.rolesRequired'));
						focusControl('user-role-first');
						return;
					}
					setRolesError(null);
					onSave(roles);
				}}
			>
			<DialogHeader>
				<DialogTitle>{t('users.rolesDialog.title')}</DialogTitle>
				<DialogDescription>
					{t('users.rolesDialog.description', { name: userName })}
				</DialogDescription>
			</DialogHeader>
			{isPending ? (
				<div className='flex justify-center py-6'>
					<Spinner />
				</div>
			) : (
				<FieldGroup>
					<RequiredLegend />
					<FormErrorSummary items={[]} formMessage={formMessage} />
					<FormField id='user-role-first' label={t('users.rolesDialog.roles')} required error={rolesError}>
						<RoleCheckboxes
							idPrefix='user-role'
							options={assignableRoles}
							value={roles}
							onChange={setRoles}
							invalid={Boolean(rolesError)}
							describedBy={rolesError ? 'user-role-first-error' : undefined}
							className='grid grid-cols-1 gap-2 sm:grid-cols-2'
						/>
						{hiddenRoles.length > 0 && (
							<p className='text-xs text-muted-foreground'>
								{t('users.rolesDialog.rolesLocked', {
									roles: hiddenRoles
										.map((role) => erpRoleLabel(role, i18n.language))
										.join(', '),
								})}
							</p>
						)}
						<p className='text-xs text-muted-foreground'>
							{t('users.rolesDialog.hint')}
						</p>
					</FormField>
				</FieldGroup>
			)}
			<DialogFooter>
				<Button type='button' variant='outline' onClick={onCancel} disabled={saving}>
					{t('common:action.cancel')}
				</Button>
				<Button type='submit' disabled={saving || isPending}>
					{saving ? t('common:action.saving') : t('common:action.save')}
				</Button>
			</DialogFooter>
			</form>
		</DialogContent>
	);
}
