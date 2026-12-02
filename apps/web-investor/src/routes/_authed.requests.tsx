import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@ims-erp/ui/components/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@ims-erp/ui/components/tabs';
import { useConfirm } from '@/components/confirm-dialog';
import { SectionCard } from '@/components/dashboard/section-card';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { FundTable } from '@/components/fund-table';
import { SectionSkeleton } from '@/components/page-skeleton';
import { FundRequestForm } from '@/components/requests/fund-request-form';
import { toast } from '@/components/toast';
import { canCancelRequest } from '@/lib/fund-request';
import {
	cancelFundRequest,
	PORTAL_QUERY_KEY,
	portalFundsQueryOptions,
	portalMeQueryOptions,
	type TFundTransaction,
} from '@/lib/portal-api';

/**
 * Request (`/requests`): "Tambah modal" and "Penarikan" forms, and the
 * investor's own requests with their status; a request still `submitted` can
 * be cancelled after a confirmation (decision 3).
 */
export const Route = createFileRoute('/_authed/requests')({
	component: RequestsPage,
});

const PAGE_SIZE = 20;

function RequestsPage() {
	const { t } = useTranslation(['investor', 'common']);
	const confirm = useConfirm();
	const queryClient = useQueryClient();
	const [page, setPage] = useState(1);
	const me = useQuery(portalMeQueryOptions);
	const funds = useQuery(portalFundsQueryOptions(page, PAGE_SIZE));
	// Capital balance minus pending withdrawals (decision 3), computed by the backend.
	const available = me.data?.withdrawable;

	const cancel = useMutation({
		mutationFn: (fund: TFundTransaction) => cancelFundRequest(fund.id),
		onSuccess: async () => {
			toast.success(t('requests.cancelled'));
			await queryClient.invalidateQueries({ queryKey: PORTAL_QUERY_KEY });
		},
		onError: (error) => toast.error(error instanceof Error ? error.message : t('common:error.failed')),
	});

	async function askCancel(fund: TFundTransaction) {
		const ok = await confirm({
			title: t('requests.cancelConfirmTitle'),
			description: t('requests.cancelConfirmDescription', { code: fund.code }),
			confirmLabel: t('requests.cancelConfirm'),
			destructive: true,
		});
		if (ok) cancel.mutate(fund);
	}

	const totalPages = funds.data?.pagination.totalPages ?? 1;

	return (
		<div className='flex flex-col gap-4 md:gap-6'>
			<div>
				<h2 className='text-2xl font-semibold tracking-tight'>{t('requests.title')}</h2>
				<p className='text-sm text-muted-foreground'>{t('requests.description')}</p>
			</div>
			<div className='grid gap-4 lg:grid-cols-[minmax(0,420px)_1fr] lg:items-start'>
				<SectionCard title={t('nav.requests')}>
					<Tabs defaultValue='in'>
						<TabsList className='mb-4 w-full'>
							<TabsTrigger value='in'>{t('requests.tabDeposit')}</TabsTrigger>
							<TabsTrigger value='out'>{t('requests.tabWithdrawal')}</TabsTrigger>
						</TabsList>
						<TabsContent value='in'>
							<FundRequestForm direction='in' />
						</TabsContent>
						<TabsContent value='out'>
							{available === undefined ? (
								me.isError ? (
									<ErrorState error={me.error} size='sm' />
								) : (
									<SectionSkeleton />
								)
							) : (
								<FundRequestForm direction='out' available={available} />
							)}
						</TabsContent>
					</Tabs>
				</SectionCard>
				<SectionCard title={t('requests.listTitle')}>
					{funds.isPending ? (
						<SectionSkeleton lines={5} />
					) : funds.isError ? (
						<ErrorState error={funds.error} size='sm' />
					) : funds.data.data.length === 0 ? (
						<EmptyState size='sm' title={t('requests.empty')} />
					) : (
						<div className='flex flex-col gap-3'>
							<FundTable
								funds={funds.data.data}
								action={(fund) =>
									canCancelRequest(fund) ? (
										<Button
											variant='outline'
											size='sm'
											disabled={cancel.isPending}
											onClick={() => void askCancel(fund)}
										>
											{t('requests.cancel')}
										</Button>
									) : null
								}
							/>
							{totalPages > 1 ? (
								<div className='flex items-center justify-between gap-2 text-sm'>
									<Button variant='outline' size='sm' disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
										{t('common:action.previous')}
									</Button>
									<span className='text-muted-foreground'>
										{t('pagination.page', { page, total: totalPages })}
									</span>
									<Button
										variant='outline'
										size='sm'
										disabled={page >= totalPages}
										onClick={() => setPage((p) => p + 1)}
									>
										{t('common:action.next')}
									</Button>
								</div>
							) : null}
						</div>
					)}
				</SectionCard>
			</div>
		</div>
	);
}
