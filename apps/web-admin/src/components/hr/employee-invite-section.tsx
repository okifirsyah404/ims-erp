import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { Field, FieldLabel } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { RoleCombobox } from '@/components/invite/role-combobox';
import { toast } from '@/components/toast';
import type { TEmployee } from '@/lib/hr-api';
import { inviteExistingEmployee } from '@/lib/import-api';
import { useGrantableOrgRoles } from '@/lib/use-caller-org-roles';

/**
 * L-12-D: invites an employee without a login (for example an imported one).
 * The invitation goes to the email below (the record's email by default) with
 * the chosen organization roles; the roles the caller may hand out follow the
 * same ladder as every invitation, and the server checks it again.
 */
export function EmployeeInviteSection({ employee }: { employee: TEmployee }) {
	const { t } = useTranslation(['hr', 'common']);
	const queryClient = useQueryClient();
	const [email, setEmail] = useState(employee.email ?? '');
	const [roles, setRoles] = useState<string[]>([]);
	const { roles: grantable } = useGrantableOrgRoles(employee.organizationId ?? null);
	const invite = useMutation({
		mutationFn: () =>
			inviteExistingEmployee(employee.id, { email: email.trim() || null, organizationRoles: roles.length > 0 ? roles : undefined }),
		onSuccess: async () => {
			toast.success(t('hr:invite.sent', { email: email.trim() }));
			await queryClient.invalidateQueries({ queryKey: ['hr', 'employees'] });
		},
		onError: (error: Error) => toast.error(error.message),
	});

	return (
		<form
			className='space-y-3 rounded-md border p-3'
			onSubmit={(event) => {
				event.preventDefault();
				invite.mutate();
			}}
		>
			<p className='text-sm text-muted-foreground'>{t('hr:invite.hint')}</p>
			<Field>
				<FieldLabel htmlFor='employee-invite-email'>{t('hr:invite.email')}</FieldLabel>
				<Input id='employee-invite-email' type='email' required maxLength={320} value={email} onChange={(event) => setEmail(event.target.value)} />
			</Field>
			<Field>
				<FieldLabel htmlFor='employee-invite-roles'>{t('hr:invite.roles')}</FieldLabel>
				<RoleCombobox id='employee-invite-roles' roles={grantable} value={roles} onChange={setRoles} placeholder={t('hr:invite.rolesPlaceholder')} />
			</Field>
			<div className='flex justify-end'>
				<Button type='submit' disabled={invite.isPending || !email.trim()}>
					{t('hr:invite.submit')}
				</Button>
			</div>
		</form>
	);
}
