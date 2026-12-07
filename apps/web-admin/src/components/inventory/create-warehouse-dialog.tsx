import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { ArrowLeft, ArrowRight, MapPin, Warehouse } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import {
	Dialog,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '@ims-erp/ui/components/dialog';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { StepTracker } from '@/components/form/step-tracker';
import { ScrollDialogContent } from '@/components/scroll-dialog-content';
import { toast } from '@/components/toast';
import { uploadGalleryImages } from '@/lib/image-gallery-api';
import { createWarehouse } from '@/lib/warehouse-api';
import {
	type TWarehouseDataErrors,
	type TWarehouseFormValues,
	warehouseAddressInput,
	warehouseFormValues,
} from '@/lib/warehouse-form';
import { WarehouseAddressFields, WarehouseDataFields } from './warehouse-form-fields';

/**
 * Create-warehouse dialog, opened from the warehouse list (WA-7-1).
 *
 * @remarks
 * Two steps over one form state: warehouse data, then the optional address
 * with the shared map picker. `Next` validates step 1 only; `Create` sends
 * one `POST /warehouses` with both. There is no "active" switch: a new
 * warehouse is always active (backend default). Application admins only:
 * the caller gates the trigger, the backend enforces it. The body mounts
 * only while open, so every open starts blank. The photo is uploaded right
 * after the warehouse exists; a failed upload keeps the new warehouse.
 */
export function CreateWarehouseDialog({
	open,
	onOpenChange,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			{open && <CreateWarehouseDialogBody onOpenChange={onOpenChange} />}
		</Dialog>
	);
}

const LAST_STEP = 1;

function CreateWarehouseDialogBody({
	onOpenChange,
}: {
	onOpenChange: (open: boolean) => void;
}) {
	const { t } = useTranslation(['warehouse', 'common']);
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const [values, setValues] = useState<TWarehouseFormValues>(() => warehouseFormValues());
	const [errors, setErrors] = useState<TWarehouseDataErrors>({});
	const [step, setStep] = useState(0);
	const [submitting, setSubmitting] = useState(false);
	const headingRef = useRef<HTMLHeadingElement>(null);
	const firstRender = useRef(true);

	// Move focus to the new step's heading (not on the first open).
	useEffect(() => {
		if (firstRender.current) {
			firstRender.current = false;
			return;
		}
		headingRef.current?.focus();
	}, [step]);
	const [formMessage, setFormMessage] = useState<string | null>(null);

	function patch(next: Partial<TWarehouseFormValues>) {
		setValues((previous) => ({ ...previous, ...next }));
		if ('code' in next || 'name' in next) {
			setErrors((previous) => ({
				...previous,
				...('code' in next ? { code: undefined } : {}),
				...('name' in next ? { name: undefined } : {}),
			}));
		}
	}

	function validateData(): boolean {
		const next: TWarehouseDataErrors = {};
		if (!values.code.trim()) {
			next.code = t('common:formError.required', { label: t('warehouse:warehouseForm.code') });
		}
		if (!values.name.trim()) {
			next.name = t('common:formError.required', { label: t('warehouse:warehouseForm.name') });
		}
		setErrors(next);
		return Object.keys(next).length === 0;
	}

	async function create() {
		setSubmitting(true);
		setFormMessage(null);
		try {
			const created = await createWarehouse({
				code: values.code.trim(),
				name: values.name.trim(),
				isDefault: values.isDefault,
				address: warehouseAddressInput(values) ?? undefined,
			});
			if (created && values.imageFiles.length) {
				const uploadErrors = await uploadGalleryImages(
					`/warehouses/${created.id}`,
					values.imageFiles,
				);
				if (uploadErrors.length) toast.error(uploadErrors.join(' '));
			}
			toast.success(t('warehouse:warehouseForm.created'));
			await queryClient.invalidateQueries({ queryKey: ['warehouses'] });
			onOpenChange(false);
			if (created) {
				void navigate({
					to: '/warehouses/$warehouseId',
					params: { warehouseId: created.id },
				});
			}
		} catch (error) {
			setFormMessage(
				error instanceof Error ? error.message : t('common:error.failed'),
			);
		} finally {
			setSubmitting(false);
		}
	}

	function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (step < LAST_STEP) {
			if (validateData()) setStep(step + 1);
			return;
		}
		// Step 1 may have been reopened through the tracker and emptied.
		if (!validateData()) {
			setStep(0);
			return;
		}
		void create();
	}

	const steps = [
		{ title: t('warehouse:warehouseForm.stepData'), icon: Warehouse },
		{ title: t('warehouse:warehouseForm.stepAddress'), icon: MapPin },
	];

	return (
		<ScrollDialogContent className='sm:max-w-3xl'>
			<DialogHeader>
				<DialogTitle>{t('warehouse:warehouseForm.new')}</DialogTitle>
				<DialogDescription>{t('warehouse:warehouseForm.newDescription')}</DialogDescription>
			</DialogHeader>
			<StepTracker
				steps={steps}
				current={step}
				onStepChange={(next) => !submitting && setStep(next)}
			/>
			<form className='flex flex-col gap-4' onSubmit={handleSubmit} noValidate>
				{/* P7-6: the field problems and a server refusal stay on the form. */}
				<FormErrorSummary
					items={Object.entries(errors).flatMap(([field, text]) => (text ? [{ id: `warehouse-${field}`, text }] : []))}
					formMessage={formMessage}
				/>
				<div
					key={step}
					className='flex flex-col gap-4 animate-in fade-in-0 slide-in-from-right-2 duration-200 motion-reduce:animate-none'
				>
					<h3 ref={headingRef} tabIndex={-1} className='text-sm font-medium outline-none'>
						{steps[step]?.title}
					</h3>
					{step === 0 ? (
						<WarehouseDataFields
							values={values}
							onChange={patch}
							errors={errors}
							disabled={submitting}
						/>
					) : (
						<WarehouseAddressFields values={values} onChange={patch} disabled={submitting} />
					)}
				</div>
				<DialogFooter>
					{step > 0 ? (
						<Button
							type='button'
							variant='outline'
							disabled={submitting}
							onClick={() => setStep(step - 1)}
						>
							<ArrowLeft data-icon='inline-start' />
							{t('common:action.back')}
						</Button>
					) : (
						<Button type='button' variant='outline' onClick={() => onOpenChange(false)}>
							{t('common:action.cancel')}
						</Button>
					)}
					{step < LAST_STEP ? (
						<Button type='submit'>
							{t('common:action.next')}
							<ArrowRight data-icon='inline-end' />
						</Button>
					) : (
						<Button type='submit' disabled={submitting}>
							{submitting
								? t('warehouse:warehouseForm.saving')
								: t('warehouse:warehouseForm.create')}
						</Button>
					)}
				</DialogFooter>
			</form>
		</ScrollDialogContent>
	);
}
