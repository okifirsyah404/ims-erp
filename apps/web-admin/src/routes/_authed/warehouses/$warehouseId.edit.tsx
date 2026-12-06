import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, useNavigate, useParams } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { SearchX } from 'lucide-react';
import { PageSkeleton } from '@/components/page-skeleton';
import { toast } from '@/components/toast';

import { WarehouseAccessGate } from '@/components/inventory/warehouse-access-gate';
import { WarehouseForm } from '@/components/inventory/warehouse-form';
import { uploadGalleryImages } from '@/lib/image-gallery-api';
import {
	updateWarehouse,
	type TWarehouseCreateInput,
	type TWarehouseUpdateInput,
	warehouseQueryOptions,
} from '@/lib/warehouse-api';

/** `/warehouses/$warehouseId/edit` — edits a warehouse. */
export const Route = createFileRoute(
	'/_authed/warehouses/$warehouseId/edit',
)({
	component: EditWarehousePage,
});

function EditWarehousePage() {
	const { t } = useTranslation(['inventory', 'common', 'warehouse']);
	const { warehouseId } = useParams({ from: Route.id });
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const [submitting, setSubmitting] = useState(false);
	const [formMessage, setFormMessage] = useState<string | null>(null);

	const { data: warehouse, isPending, isError, error: loadError } = useQuery(
		warehouseQueryOptions(warehouseId),
	);

	async function handleSubmit(
		input: TWarehouseCreateInput | TWarehouseUpdateInput,
		imageFiles: File[],
	) {
		setSubmitting(true);
		setFormMessage(null);
		try {
			await updateWarehouse(warehouseId, input as TWarehouseUpdateInput);
			// A failed upload must not lose the saved edit: report it and carry on.
			if (imageFiles.length) {
				const errors = await uploadGalleryImages(`/warehouses/${warehouseId}`, imageFiles);
				if (errors.length) toast.error(errors.join(' '));
			}
			toast.success(t('warehouse:warehouseForm.updated'));
			await Promise.all([
				queryClient.invalidateQueries({ queryKey: ['warehouses'] }),
				queryClient.invalidateQueries({ queryKey: ['image-gallery'] }),
				queryClient.invalidateQueries({
					queryKey: warehouseQueryOptions(warehouseId).queryKey,
				}),
			]);
			void navigate({
				to: '/warehouses/$warehouseId',
				params: { warehouseId },
			});
		} catch (error) {
			setFormMessage(
				error instanceof Error ? error.message : t('common:error.failed'),
			);
		} finally {
			setSubmitting(false);
		}
	}

	if (isPending) return <PageSkeleton cards={1} />;

	if (isError) return <ErrorState error={loadError} bordered />;

	if (!warehouse) {
		return (
			<WarehouseAccessGate>
				<EmptyState icon={SearchX} title={t('warehouse:warehouses.notFound')} bordered />
			</WarehouseAccessGate>
		);
	}

	return (
		<WarehouseAccessGate>
			<WarehouseForm
				warehouse={warehouse}
				submitting={submitting}
				formMessage={formMessage}
				onSubmit={(input, imageFiles) => void handleSubmit(input, imageFiles)}
				onCancel={() =>
					void navigate({
						to: '/warehouses/$warehouseId',
						params: { warehouseId },
					})
				}
			/>
		</WarehouseAccessGate>
	);
}
