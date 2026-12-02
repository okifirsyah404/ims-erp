import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ClaimInvestorForm } from '@/components/form/claim-investor-form';
import { PageSkeleton } from '@/components/page-skeleton';
import { claimTargetProblem } from '@/lib/claim';
import { PORTAL_QUERY_KEY, resolveClaimToken } from '@/lib/portal-api';
import { queryClient } from '@/lib/query-client';

/**
 * Public investor invitation claim (`/invite/:token`, decision 12).
 *
 * @remarks
 * Resolves the token with the same public endpoint web-admin uses, refuses a
 * token whose type is not `investor`, then collects username, password and
 * phone. The claim response sets the session cookie; `/` then runs the
 * `_authed` guard, which sends a new device to `/verify-device` first.
 */
export const Route = createFileRoute('/invite/$token')({
	component: InviteClaimPage,
});

function InviteClaimPage() {
	const { token } = Route.useParams();
	const navigate = useNavigate();
	const { t } = useTranslation(['claim', 'investor']);
	const target = useQuery({
		queryKey: ['claim-target', token],
		queryFn: () => resolveClaimToken(token),
		retry: false,
		staleTime: Infinity,
	});

	if (target.isPending) {
		return (
			<div className='flex min-h-svh items-center justify-center bg-muted p-6'>
				<div className='w-full max-w-sm'>
					<PageSkeleton cards={1} />
				</div>
			</div>
		);
	}

	const notInvestor = target.data ? claimTargetProblem(target.data) === 'not-investor' : false;
	if (target.isError || !target.data || notInvestor) {
		return (
			<div className='flex min-h-svh flex-col items-center justify-center gap-4 bg-muted p-6 text-center'>
				<h1 className='text-xl font-semibold'>
					{notInvestor ? t('investor:claim.notInvestorTitle') : t('invalidTitle')}
				</h1>
				<p className='max-w-sm text-sm text-muted-foreground'>
					{notInvestor
						? t('investor:claim.notInvestor')
						: target.error instanceof Error
							? target.error.message
							: t('invalid')}
				</p>
				<Link
					to='/login'
					search={{ redirect: undefined, error: undefined }}
					className='inline-flex h-9 items-center justify-center rounded-md border border-input bg-transparent px-4 text-sm font-medium shadow-xs hover:bg-accent'
				>
					{t('backToLogin')}
				</Link>
			</div>
		);
	}

	return (
		<div className='flex min-h-svh flex-col items-center justify-center bg-muted p-6 md:p-10'>
			<div className='w-full max-w-sm'>
				<ClaimInvestorForm
					token={token}
					target={target.data}
					onSuccess={() => {
						// A brand-new session: no cached portal answer may survive it.
						queryClient.removeQueries({ queryKey: PORTAL_QUERY_KEY });
						void navigate({ to: '/' });
					}}
				/>
			</div>
		</div>
	);
}
