import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDateTime } from '@/lib/format';

import { Badge } from '@ims-erp/ui/components/badge';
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
import { Field, FieldGroup } from '@ims-erp/ui/components/field';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { FormField } from '@/components/form/form-field';
import { acceptOrFocus, causeMessage, summaryItems, type TFormErrors } from '@/components/procurement/form-utils';
import { Input } from '@ims-erp/ui/components/input';
import { NativeSelect, NativeSelectOption } from '@ims-erp/ui/components/native-select';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableCard } from '@/components/data-table/data-table-card';
import { ErrorState } from '@/components/empty-state';
import { SectionSkeleton } from '@/components/page-skeleton';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { RowActions } from '@/components/data-table/row-actions';
import { Pencil, Plus, Star } from 'lucide-react';
import { toast } from '@/components/toast';
import {
	createGateway,
	GATEWAY_MODES,
	GATEWAY_PROVIDERS,
	gatewaysQueryOptions,
	setDefaultGateway,
	updateGateway,
	type TGateway,
	type TGatewayMode,
	type TGatewayProvider,
} from '@/lib/payment-api';

/**
 * The configured payment gateways. Secrets are write-only: the list shows only
 * whether one is loaded (and its last four characters), and the dialogs use
 * password inputs that are never pre-filled.
 */
export function PaymentGatewaysPanel({
	canEdit,
	header,
}: {
	canEdit: boolean;
	/** Renders the page header with the "add" action on its right (U-10 D1). */
	header: (action: ReactNode) => ReactNode;
}) {
	const { t, i18n } = useTranslation(['settings', 'common']);
	const queryClient = useQueryClient();
	const { data = [], isPending, isError, error } = useQuery(gatewaysQueryOptions());
	const [dialog, setDialog] = useState<{ gateway: TGateway | null } | null>(null);
	const refresh = () => queryClient.invalidateQueries({ queryKey: gatewaysQueryOptions().queryKey });

	async function makeDefault(gateway: TGateway) {
		try {
			await setDefaultGateway(gateway.id);
			await refresh();
			toast.success(t('settings:paymentGateways.defaultSet'));
		} catch (cause) {
			toast.error(cause instanceof Error ? cause.message : t('common:error.failed'));
		}
	}

	const columns = useMemo<ColumnDef<DataTableFeatures, TGateway, CellData>[]>(() => {
		const base: ColumnDef<DataTableFeatures, TGateway, CellData>[] = [
			{
				id: 'name',
				header: t('settings:paymentGateways.name'),
				cell: ({ row }) => (
					<>
						<div className='font-medium'>{row.original.name}</div>
						<div className='font-mono text-xs text-muted-foreground'>{row.original.code}</div>
					</>
				),
			},
			{
				id: 'provider',
				header: t('settings:paymentGateways.provider'),
				cell: ({ row }) => t(`settings:paymentGateways.providerName.${row.original.provider}`),
			},
			{
				id: 'mode',
				header: t('settings:paymentGateways.mode'),
				cell: ({ row }) =>
					row.original.mode === 'live'
						? t('settings:paymentGateways.modeLive')
						: t('settings:paymentGateways.modeSandbox'),
			},
			{
				id: 'status',
				header: t('settings:paymentGateways.status'),
				cell: ({ row }) => (
					<div className='flex flex-wrap gap-1'>
						<Badge variant={row.original.isActive ? 'default' : 'secondary'}>
							{row.original.isActive ? t('common:status.active') : t('common:status.inactive')}
						</Badge>
						{row.original.isDefault && (
							<Badge variant='outline'>{t('settings:paymentGateways.defaultBadge')}</Badge>
						)}
					</div>
				),
			},
			{
				id: 'secret',
				header: t('settings:paymentGateways.secret'),
				cell: ({ row }) =>
					row.original.hasSecret
						? row.original.secretLast4
							? t('settings:paymentGateways.configuredLast4', { last4: row.original.secretLast4 })
							: t('settings:paymentGateways.configured')
						: t('settings:paymentGateways.notConfigured'),
			},
			{
				id: 'webhookToken',
				header: t('settings:paymentGateways.webhookToken'),
				cell: ({ row }) =>
					row.original.hasWebhookToken
						? t('settings:paymentGateways.configured')
						: t('settings:paymentGateways.notConfigured'),
			},
			{
				id: 'rotatedAt',
				header: t('settings:paymentGateways.rotatedAt'),
				cell: ({ row }) =>
					row.original.rotatedAt
						? formatDateTime(row.original.rotatedAt, i18n.language)
						: t('settings:paymentGateways.neverRotated'),
			},
		];
		if (!canEdit) return base;
		return [
			...base,
			{
				id: 'actions',
				header: t('common:action.actions'),
				meta: { align: 'right' },
				cell: ({ row }) => (
					<RowActions
						label={t('common:action.actions')}
						actions={[
							{
								key: 'default',
								label: t('settings:paymentGateways.makeDefault'),
								icon: Star,
								hidden: row.original.isDefault || !row.original.isActive,
								onSelect: () => void makeDefault(row.original),
							},
							{
								key: 'edit',
								label: t('common:action.edit'),
								icon: Pencil,
								onSelect: () => setDialog({ gateway: row.original }),
							},
						]}
					/>
				),
			},
		];
		// makeDefault only closes over t/refresh, which are stable per render of t.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [canEdit, i18n.language, t]);

	if (isPending || isError) {
		return (
			<div className='flex flex-col gap-4'>
				{header(null)}
				{isPending ? <SectionSkeleton lines={5} /> : <ErrorState error={error} bordered />}
			</div>
		);
	}

	return (
		<div className='flex flex-col gap-4'>
			{header(
				canEdit ? (
					<Button onClick={() => setDialog({ gateway: null })}>
						<Plus data-icon='inline-start' />
						{t('settings:paymentGateways.add')}
					</Button>
				) : null,
			)}
			<DataTableCard>
				{data.length === 0 ? (
					<p className='text-sm text-muted-foreground'>{t('settings:paymentGateways.empty')}</p>
				) : (
					<DataTable columns={columns} data={data} getRowId={(row) => row.id} sortable />
				)}
			</DataTableCard>
			{dialog && (
				<GatewayDialog
					gateway={dialog.gateway}
					onClose={() => setDialog(null)}
					onSaved={() => {
						setDialog(null);
						void refresh();
						toast.success(t('settings:paymentGateways.saved'));
					}}
				/>
			)}
		</div>
	);
}

/**
 * Add or edit a payment gateway (U-7g, F104), P7-6 pattern: code and name
 * are required and checked on submit (no browser tooltips), providers show
 * their brand name, and a refused save stays on the dialog.
 */
function GatewayDialog({
	gateway,
	onClose,
	onSaved,
}: {
	gateway: TGateway | null;
	onClose: () => void;
	onSaved: () => void;
}) {
	const { t } = useTranslation(['settings', 'common']);
	const isNew = gateway === null;
	const [provider, setProvider] = useState<TGatewayProvider>(gateway?.provider ?? 'xendit');
	const [code, setCode] = useState(gateway?.code ?? '');
	const [name, setName] = useState(gateway?.name ?? '');
	const [mode, setMode] = useState<TGatewayMode>(gateway?.mode ?? 'sandbox');
	const [isActive, setIsActive] = useState(gateway?.isActive ?? true);
	// Secrets start empty and are never filled from the server.
	const [secret, setSecret] = useState('');
	const [webhookToken, setWebhookToken] = useState('');
	const [submitting, setSubmitting] = useState(false);
	const [errors, setErrors] = useState<TFormErrors>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);

	function validate(): TFormErrors {
		const required = (label: string) => t('common:formError.required', { label });
		const codeLabel = t('settings:paymentGateways.code');
		const nameLabel = t('settings:paymentGateways.name');
		const secretLength = (value: string, label: string) =>
			value && value.length < 8 ? t('common:formError.minLength', { label, min: 8 }) : undefined;
		return {
			'gateway-code': !isNew
				? undefined
				: !code.trim()
					? required(codeLabel)
					: code.trim().length < 2
						? t('common:formError.minLength', { label: codeLabel, min: 2 })
						: !/^[A-Za-z0-9_-]+$/.test(code.trim())
							? t('common:formError.invalidFormatExample', { label: codeLabel, example: 'xendit-utama' })
							: undefined,
			'gateway-name': !name.trim()
				? required(nameLabel)
				: name.trim().length < 2
					? t('common:formError.minLength', { label: nameLabel, min: 2 })
					: undefined,
			'gateway-secret': secretLength(secret, t('settings:paymentGateways.secret')),
			'gateway-webhook-token': secretLength(webhookToken, t('settings:paymentGateways.webhookToken')),
		};
	}

	async function submit(event: React.FormEvent) {
		event.preventDefault();
		setFormMessage(null);
		if (!acceptOrFocus(validate(), setErrors)) return;
		setSubmitting(true);
		try {
			const secrets = {
				...(secret ? { secret } : {}),
				...(webhookToken ? { webhookToken } : {}),
			};
			if (gateway) {
				await updateGateway(gateway.id, { name, mode, isActive, ...secrets });
			} else {
				await createGateway({ provider, code, name, mode, isActive, ...secrets });
			}
			onSaved();
		} catch (cause) {
			setFormMessage(causeMessage(cause, t('common:error.failed')));
		} finally {
			setSubmitting(false);
		}
	}

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<DialogContent className='sm:max-w-lg'>
				<form noValidate className='flex flex-col gap-4' onSubmit={(event) => void submit(event)}>
					<DialogHeader>
						<DialogTitle>
							{isNew
								? t('settings:paymentGateways.createTitle')
								: t('settings:paymentGateways.editTitle', { name: gateway.name })}
						</DialogTitle>
						<DialogDescription>{t('settings:paymentGateways.dialogDescription')}</DialogDescription>
					</DialogHeader>
					<RequiredLegend />
					<FormErrorSummary items={summaryItems(errors)} formMessage={formMessage} />
					<FieldGroup>
						{isNew && (
							<>
								<FormField id='gateway-provider' label={t('settings:paymentGateways.provider')} required>
									<NativeSelect
										id='gateway-provider'
										className='w-full'
										value={provider}
										onChange={(event) => setProvider(event.target.value as TGatewayProvider)}
									>
										{GATEWAY_PROVIDERS.map((value) => (
											<NativeSelectOption key={value} value={value}>
												{t(`settings:paymentGateways.providerName.${value}`)}
											</NativeSelectOption>
										))}
									</NativeSelect>
								</FormField>
								<FormField
									id='gateway-code'
									label={t('settings:paymentGateways.code')}
									required
									description={t('settings:paymentGateways.codeHint')}
									error={errors['gateway-code']}
								>
									<Input
										id='gateway-code'
										className='font-mono'
										maxLength={32}
										aria-invalid={Boolean(errors['gateway-code'])}
										value={code}
										onChange={(event) => setCode(event.target.value)}
									/>
								</FormField>
							</>
						)}
						<FormField id='gateway-name' label={t('settings:paymentGateways.name')} required error={errors['gateway-name']}>
							<Input
								id='gateway-name'
								maxLength={120}
								aria-invalid={Boolean(errors['gateway-name'])}
								value={name}
								onChange={(event) => setName(event.target.value)}
							/>
						</FormField>
						<FormField id='gateway-mode' label={t('settings:paymentGateways.mode')} required>
							<NativeSelect
								id='gateway-mode'
								className='w-full'
								value={mode}
								onChange={(event) => setMode(event.target.value as TGatewayMode)}
							>
								{GATEWAY_MODES.map((value) => (
									<NativeSelectOption key={value} value={value}>
										{value === 'live'
											? t('settings:paymentGateways.modeLive')
											: t('settings:paymentGateways.modeSandbox')}
									</NativeSelectOption>
								))}
							</NativeSelect>
						</FormField>
						<Field orientation='horizontal'>
							<Checkbox
								id='gateway-active'
								checked={isActive}
								onCheckedChange={(checked) => setIsActive(checked === true)}
							/>
							<FieldLabel htmlFor='gateway-active'>{t('common:status.active')}</FieldLabel>
						</Field>
						<FormField
							id='gateway-secret'
							label={t('settings:paymentGateways.secret')}
							optional
							description={isNew ? t('settings:paymentGateways.secretHintNew') : t('settings:paymentGateways.secretHintRotate')}
							error={errors['gateway-secret']}
						>
							<Input
								id='gateway-secret'
								type='password'
								autoComplete='new-password'
								maxLength={512}
								aria-invalid={Boolean(errors['gateway-secret'])}
								value={secret}
								onChange={(event) => setSecret(event.target.value)}
							/>
						</FormField>
						<FormField
							id='gateway-webhook-token'
							label={t('settings:paymentGateways.webhookToken')}
							optional
							description={isNew ? t('settings:paymentGateways.secretHintNew') : t('settings:paymentGateways.secretHintRotate')}
							error={errors['gateway-webhook-token']}
						>
							<Input
								id='gateway-webhook-token'
								type='password'
								autoComplete='new-password'
								maxLength={512}
								aria-invalid={Boolean(errors['gateway-webhook-token'])}
								value={webhookToken}
								onChange={(event) => setWebhookToken(event.target.value)}
							/>
						</FormField>
					</FieldGroup>
					<DialogFooter>
						<Button type='button' variant='outline' onClick={onClose}>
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
