import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { BastForm } from '@/components/projects/bast-form';
import { ErrorState } from '@/components/empty-state';
import { SectionSkeleton } from '@/components/page-skeleton';
import { toast } from '@/components/toast';
import { FormDialog } from '@/components/form/form-dialog';
import { bastDraftQueryOptions, createBast } from '@/lib/handover-api';

/** Create-BAST dialog for one project, prefilled from the deal. */
export function BastCreateDialog({
	open,
	onOpenChange,
	projectId,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	projectId: string;
}) {
	const { t } = useTranslation(['projects', 'common']);
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const draft = useQuery(bastDraftQueryOptions(projectId));
	const [busy, setBusy] = useState(false);
	const [formMessage, setFormMessage] = useState<string | null>(null);

	return (
		<FormDialog
			open={open}
			onOpenChange={onOpenChange}
			title={t('projects:bast.new')}
			description={t('projects:bast.newHint')}
			className='sm:max-w-3xl'
		>
			{draft.isError ? (
				<ErrorState error={draft.error} bordered />
			) : draft.data ? (
				<BastForm
					initial={draft.data}
					submitLabel={t('projects:bast.issue')}
					busy={busy}
					formMessage={formMessage}
					onCancel={() => onOpenChange(false)}
					onSubmit={async (input) => {
						setBusy(true);
						setFormMessage(null);
						try {
							const created = await createBast(projectId, input);
							await queryClient.invalidateQueries({ queryKey: ['projects'] });
							toast.success(t('projects:bast.issued'));
							onOpenChange(false);
							void navigate({ to: '/projects/$projectId/bast/$bastId/print', params: { projectId, bastId: created.id } });
						} catch (cause) {
							setFormMessage(cause instanceof Error ? cause.message : t('common:error.failed'));
						} finally {
							setBusy(false);
						}
					}}
				/>
			) : (
				<SectionSkeleton lines={6} />
			)}
		</FormDialog>
	);
}
