import { createFileRoute } from '@tanstack/react-router';
import { ForgotPasswordForm } from '@/components/form/forgot-password-form';

/**
 * `/forgot-password` (decision 13): the emailed link comes back to this app's
 * `/reset-password`. A reset revokes every trusted device (decision 14).
 */
export const Route = createFileRoute('/forgot-password/')({
	component: ForgotPasswordPage,
});

function ForgotPasswordPage() {
	return (
		<div className='flex min-h-svh flex-col items-center justify-center bg-muted p-6 md:p-10'>
			<div className='w-full max-w-sm'>
				<ForgotPasswordForm />
			</div>
		</div>
	);
}
