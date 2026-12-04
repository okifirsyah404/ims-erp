import { Button } from '@ims-erp/ui/components/button';
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from '@ims-erp/ui/components/card';
import { createFileRoute, redirect } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { resetAndNavigate } from '@/lib/account-switch';
import { authClient, getSession } from '@/lib/auth-client';
import { EMPLOYEE_PORTAL_URL } from '@/lib/employee-portal-only';

/**
 * "Use the employee portal" page (B-51, rule B51-7).
 *
 * @remarks
 * The `_authed` guard sends a technician or freelancer with an employee
 * record here instead of web-admin. The session is kept, so the employee
 * portal (same backend) stays signed in; signing out here signs out of both.
 */
export const Route = createFileRoute('/employee-portal')({
	beforeLoad: async () => {
		const { data } = await getSession().catch(() => ({ data: null }));
		if (!data) throw redirect({ to: '/login' });
	},
	component: EmployeePortalPage,
});

function EmployeePortalPage() {
	const { t } = useTranslation('auth');

	async function handleSignOut() {
		await authClient.signOut();
		resetAndNavigate('/login');
	}

	return (
		<div className='flex min-h-svh items-center justify-center bg-muted p-6'>
			<Card className='w-full max-w-md'>
				<CardHeader>
					<CardTitle>{t('employeePortal.title')}</CardTitle>
					<CardDescription>{t('employeePortal.body')}</CardDescription>
				</CardHeader>
				<CardContent className='flex flex-col gap-2 sm:flex-row'>
					<Button
						className='flex-1'
						onClick={() => window.location.assign(EMPLOYEE_PORTAL_URL)}
					>
						{t('employeePortal.open')}
					</Button>
					<Button className='flex-1' variant='outline' onClick={() => void handleSignOut()}>
						{t('employeePortal.signOut')}
					</Button>
				</CardContent>
			</Card>
		</div>
	);
}
