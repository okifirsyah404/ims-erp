import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { Checkbox } from '@ims-erp/ui/components/checkbox';
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '@ims-erp/ui/components/dialog';
import { Field, FieldError } from '@ims-erp/ui/components/field';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { focusControl } from '@/lib/form-validation';
import { Input } from '@ims-erp/ui/components/input';
import { toast } from '@/components/toast';
import {
	archiveStorage,
	createStorage,
	updateStorage,
	type TWarehouseStorage,
} from '@/lib/warehouse-api';

/**
 * Create-or-edit storage dialog.
 *
 * @remarks
 * One dialog for both modes: `storage` present means edit (code immutable),
 * absent means create. The backend enforces the same rules — unique code per
 * warehouse and no writes into an inactive warehouse — and their messages
 * surface here as toasts via the thrown Error.
 */
export function StorageDialog({
	warehouseId,
	storage,
	open,
	onOpenChange,
}: {
	warehouseId: string;
	storage?: TWarehouseStorage;
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const { t } = useTranslation(['inventory', 'common', 'warehouse']);
	const queryClient = useQueryClient();
	const isEdit = storage !== undefined;

	const [code, setCode] = useState(storage?.code ?? '');
	const [name, setName] = useState(storage?.name ?? '');
	const [binType, setBinType] = useState(storage?.binType ?? '');
	const [capacity, setCapacity] = useState(storage?.capacity ?? '');
	const [isActive, setIsActive] = useState(storage?.isActive ?? true);
	const [submitting, setSubmitting] = useState(false);
	const [codeError, setCodeError] = useState<string | null>(null);
	const [formMessage, setFormMessage] = useState<string | null>(null);

	// Resync the fields whenever a different storage opens.
	useEffect(() => {
		if (open) {
			setCode(storage?.code ?? '');
			setName(storage?.name ?? '');
			setBinType(storage?.binType ?? '');
			setCapacity(storage?.capacity ?? '');
			setIsActive(storage?.isActive ?? true);
			setCodeError(null);
			setFormMessage(null);
		}
	}, [open, storage]);

	async function handleSubmit() {
		setFormMessage(null);
		if (!isEdit && !code.trim()) {
			setCodeError(t('common:formError.required', { label: t('warehouse:warehouses.storageCode') }));
			return focusControl('storage-code');
		}
		setCodeError(null);
		setSubmitting(true);
		try {
			if (isEdit && storage) {
				await updateStorage(warehouseId, storage.id, {
					name: name || null,
					binType: binType || null,
					capacity: capacity || null,
					isActive,
				});
				toast.success(t('warehouse:warehouses.storageUpdated'));
			} else {
				await createStorage(warehouseId, {
					code,
					name: name || null,
					binType: binType || null,
					capacity: capacity || null,
					isActive,
				});
				toast.success(t('warehouse:warehouses.storageCreated'));
			}
			await queryClient.invalidateQueries({ queryKey: ['warehouses'] });
			onOpenChange(false);
		} catch (error) {
			setFormMessage(
				error instanceof Error ? error.message : t('common:error.failed'),
			);
		} finally {
			setSubmitting(false);
		}
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>
						{isEdit
							? t('warehouse:warehouses.editStorage')
							: t('warehouse:warehouses.addStorage')}
					</DialogTitle>
					<DialogDescription>
						{storage?.code ? (
							<span className='font-mono'>{storage.code}</span>
						) : (
							t('warehouse:warehouses.storageCodeHint')
						)}
					</DialogDescription>
				</DialogHeader>
				<form
					noValidate
					className='flex flex-col gap-4'
					onSubmit={(event) => {
						event.preventDefault();
						void handleSubmit();
					}}
				>
					<RequiredLegend />
					<FormErrorSummary items={[]} formMessage={formMessage} />
					<Field data-invalid={codeError ? true : undefined}>
						<FieldLabel htmlFor='storage-code' required={!isEdit}>
							{t('warehouse:warehouses.storageCode')}
						</FieldLabel>
						<Input
							id='storage-code'
							value={code}
							onChange={(event) => setCode(event.target.value)}
							disabled={isEdit}
							aria-invalid={codeError ? true : undefined}
							maxLength={32}
						/>
						{codeError && <FieldError>{codeError}</FieldError>}
					</Field>
					<Field>
						<FieldLabel htmlFor='storage-name' optional>
							{t('warehouse:warehouses.storageName')}
						</FieldLabel>
						<Input
							id='storage-name'
							value={name}
							onChange={(event) => setName(event.target.value)}
						/>
					</Field>
					<Field>
						<FieldLabel htmlFor='storage-bin-type' optional>
							{t('warehouse:warehouses.binType')}
						</FieldLabel>
						<Input
							id='storage-bin-type'
							value={binType}
							onChange={(event) => setBinType(event.target.value)}
						/>
					</Field>
					<Field>
						<FieldLabel htmlFor='storage-capacity' optional>
							{t('warehouse:warehouses.capacity')}
						</FieldLabel>
						<Input
							id='storage-capacity'
							type='number'
							min='0'
							step='0.001'
							value={capacity}
							onChange={(event) => setCapacity(event.target.value)}
						/>
					</Field>
					<Field orientation='horizontal'>
						<Checkbox
							id='storage-is-active'
							checked={isActive}
							onCheckedChange={(checked) => setIsActive(checked === true)}
						/>
						<FieldLabel htmlFor='storage-is-active'>
							{t('warehouse:warehouseForm.isActive')}
						</FieldLabel>
					</Field>
					<DialogFooter>
						<Button
							type='button'
							variant='outline'
							onClick={() => onOpenChange(false)}
						>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' disabled={submitting}>
							{submitting ? t('common:action.saving') : t('common:action.save')}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}

/**
 * Archive-storage helper hook.
 *
 * @remarks
 * Small enough to inline at one call site, kept as a hook so the storage
 * tab stays declarative about its mutations.
 */
export function useArchiveStorage(warehouseId: string) {
	const { t } = useTranslation(['inventory', 'common', 'warehouse']);
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (storageId: string) => archiveStorage(warehouseId, storageId),
		onSuccess: async () => {
			toast.success(t('warehouse:warehouses.storageArchived'));
			await queryClient.invalidateQueries({ queryKey: ['warehouses'] });
		},
		onError: (mutationError: Error) => toast.error(mutationError.message),
	});
}
