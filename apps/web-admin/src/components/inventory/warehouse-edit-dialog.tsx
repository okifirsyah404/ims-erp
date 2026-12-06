import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import {
	Dialog,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '@ims-erp/ui/components/dialog';
import { Separator } from '@ims-erp/ui/components/separator';
import { Skeleton } from '@ims-erp/ui/components/skeleton';
import { ErrorState } from '@/components/empty-state';
import { ScrollDialogContent } from '@/components/scroll-dialog-content';
import { toast } from '@/components/toast';
import { uploadGalleryImages } from '@/lib/image-gallery-api';
import {
	type TWarehouseDetail,
	updateWarehouse,
	warehouseQueryOptions,
} from '@/lib/warehouse-api';
import {
	type TWarehouseDataErrors,
	type TWarehouseFormValues,
	warehouseAddressInput,
	warehouseFormValues,
} from '@/lib/warehouse-form';
import { WarehouseAddressFields, WarehouseDataFields } from './warehouse-form-fields';

/**
 * Edit-warehouse dialog, opened from the list card menu and the detail
 * header (WA-7-1, WA-7-2).
 *
 * @remarks
 * The same two field groups as the create dialog in one scrolling form, no
 * step tracker. `Save` sends one `PUT /warehouses/:id` with the data and the
 * address (`address: null` when the street is cleared, BE-8-1). A failed
 * save keeps the dialog open with the server error. `warehouseId` `null`
 * closes the dialog.
 */
export function WarehouseEditDialog({
	warehouseId,
	onOpenChange,
}: {
	warehouseId: string | null;
	onOpenChange: (open: boolean) => void;
}) {
	return (
		<Dialog open={warehouseId !== null} onOpenChange={onOpenChange}>
			{warehouseId !== null && (
				<WarehouseEditDialogBody warehouseId={warehouseId} onOpenChange={onOpenChange} />
			)}
		</Dialog>
	);
}

function WarehouseEditDialogBody({
	warehouseId,
	onOpenChange,
}: {
	warehouseId: string;
	onOpenChange: (open: boolean) => void;
}) {
	const { t } = useTranslation(['warehouse', 'common']);
	const { data: warehouse, isPending, isError, error } = useQuery(
		warehouseQueryOptions(warehouseId),
	);

	return (
		<ScrollDialogContent className='sm:max-w-3xl'>
			<DialogHeader>
				<DialogTitle>{t('warehouse:warehouseForm.edit')}</DialogTitle>
				<DialogDescription>{t('warehouse:warehouseForm.editDescription')}</DialogDescription>
			</DialogHeader>
			{isPending ? (
				<div className='flex flex-col gap-3 pb-4' aria-busy='true'>
					<Skeleton className='h-24 w-full' />
					<Skeleton className='h-9 w-full' />
					<Skeleton className='h-9 w-full' />
				</div>
			) : isError ? (
				<div className='pb-4'>
					<ErrorState error={error} bordered />
				</div>
			) : warehouse ? (
				<WarehouseEditForm warehouse={warehouse} onOpenChange={onOpenChange} />
			) : (
				<p className='pb-4 text-sm text-muted-foreground'>
					{t('warehouse:warehouses.notFound')}
				</p>
			)}
		</ScrollDialogContent>
	);
}

function WarehouseEditForm({
	warehouse,
	onOpenChange,
}: {
	warehouse: TWarehouseDetail;
	onOpenChange: (open: boolean) => void;
}) {
	const { t } = useTranslation(['warehouse', 'common']);
	const queryClient = useQueryClient();
	const [values, setValues] = useState<TWarehouseFormValues>(() => warehouseFormValues(warehouse));
	const [errors, setErrors] = useState<TWarehouseDataErrors>({});
	const [submitting, setSubmitting] = useState(false);

	function patch(next: Partial<TWarehouseFormValues>) {
		setValues((previous) => ({ ...previous, ...next }));
		if ('name' in next) setErrors({});
	}

	async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!values.name.trim()) {
			setErrors({
				name: t('common:formError.required', { label: t('warehouse:warehouseForm.name') }),
			});
			return;
		}
		setSubmitting(true);
		try {
			await updateWarehouse(warehouse.id, {
				name: values.name.trim(),
				isDefault: values.isDefault,
				isActive: values.isActive,
				address: warehouseAddressInput(values),
			});
			// A failed upload must not lose the saved edit: report it and carry on.
			if (values.imageFiles.length) {
				const uploadErrors = await uploadGalleryImages(
					`/warehouses/${warehouse.id}`,
					values.imageFiles,
				);
				if (uploadErrors.length) toast.error(uploadErrors.join(' '));
			}
			toast.success(t('warehouse:warehouseForm.updated'));
			await Promise.all([
				queryClient.invalidateQueries({ queryKey: ['warehouses'] }),
				queryClient.invalidateQueries({ queryKey: ['image-gallery'] }),
				queryClient.invalidateQueries({
					queryKey: warehouseQueryOptions(warehouse.id).queryKey,
				}),
			]);
			onOpenChange(false);
		} catch (error) {
			toast.error(error instanceof Error ? error.message : t('common:error.failed'));
		} finally {
			setSubmitting(false);
		}
	}

	return (
		<form className='flex flex-col gap-4' onSubmit={(event) => void handleSubmit(event)} noValidate>
			<section className='flex flex-col gap-3'>
				<h3 className='text-sm font-medium'>{t('warehouse:warehouseForm.stepData')}</h3>
				<WarehouseDataFields
					values={values}
					onChange={patch}
					errors={errors}
					warehouseId={warehouse.id}
					isEdit
					disabled={submitting}
				/>
			</section>
			<Separator />
			<section className='flex flex-col gap-3'>
				<h3 className='text-sm font-medium'>{t('warehouse:warehouseForm.stepAddress')}</h3>
				<WarehouseAddressFields
					values={values}
					onChange={patch}
					initialVillageId={warehouse.address?.villageId}
					disabled={submitting}
				/>
			</section>
			<DialogFooter>
				<Button type='button' variant='outline' onClick={() => onOpenChange(false)}>
					{t('common:action.cancel')}
				</Button>
				<Button type='submit' disabled={submitting}>
					{submitting ? t('warehouse:warehouseForm.saving') : t('common:action.save')}
				</Button>
			</DialogFooter>
		</form>
	);
}
