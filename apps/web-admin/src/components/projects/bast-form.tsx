import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { Field, FieldDescription, FieldGroup } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { RequiredLegend } from '@/components/form/field-label';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { FormField } from '@/components/form/form-field';
import { acceptOrFocus, summaryItems, type TFormErrors } from '@/components/procurement/form-utils';
import type { TBastInput } from '@/lib/handover-api';
import { DocumentItemsEditor } from './document-items-editor';

type TParty = 'first' | 'second';

/**
 * BAST form (new and edit). The scope is one item per line; `**…**` prints
 * bold on the document.
 *
 * @remarks
 * P7-6 pattern (U-7e, F52): required fields carry `*` and are checked on
 * submit (no browser tooltips), errors are worded under each field and
 * summed up at the top; `formMessage` keeps a refused save on the form.
 */
export function BastForm({
	initial,
	submitLabel,
	busy,
	formMessage,
	onSubmit,
	onCancel,
}: {
	initial: TBastInput;
	submitLabel: string;
	busy: boolean;
	/** The last refused save, shown at the top of the form. */
	formMessage?: string | null;
	onSubmit: (input: TBastInput) => void;
	onCancel: () => void;
}) {
	const { t } = useTranslation(['projects', 'common']);
	const [value, setValue] = useState<TBastInput>(initial);
	const [scope, setScope] = useState(initial.scope.join('\n'));
	const [errors, setErrors] = useState<TFormErrors>({});
	const required = (label: string) => t('common:formError.required', { label });

	function validate(): TFormErrors {
		const found: TFormErrors = {
			'bast-date': value.bastDate ? undefined : required(t('projects:bast.date')),
			'bast-work': value.workTitle.trim() ? undefined : required(t('projects:bast.workTitle')),
		};
		for (const side of ['first', 'second'] as const) {
			const key = side === 'first' ? 'firstParty' : 'secondParty';
			for (const name of ['Company', 'Name', 'Title'] as const) {
				const text = value[`${key}${name}` as keyof TBastInput] as string;
				found[`bast-${side}-${name}`] = text.trim()
					? undefined
					: required(`${t(`projects:bast.party${name}`)} (${t(side === 'first' ? 'projects:bast.firstParty' : 'projects:bast.secondParty')})`);
			}
		}
		value.items.forEach((item, index) => {
			found[`bast-item-description-${index}`] = item.description.trim()
				? undefined
				: required(`${t('projects:items.description')} ${index + 1}`);
		});
		return found;
	}
	const set = (patch: Partial<TBastInput>) => setValue((current) => ({ ...current, ...patch }));
	const party = (side: TParty) => {
		const key = side === 'first' ? 'firstParty' : 'secondParty';
		const field = (name: 'Company' | 'Name' | 'Title') => `${key}${name}` as keyof TBastInput;
		return (
			<Card>
				<CardHeader>
					<CardTitle>{t(side === 'first' ? 'projects:bast.firstParty' : 'projects:bast.secondParty')}</CardTitle>
				</CardHeader>
				<CardContent>
					<FieldGroup className='grid gap-4 sm:grid-cols-3'>
						{(['Company', 'Name', 'Title'] as const).map((name) => {
							const id = `bast-${side}-${name}`;
							return (
								<FormField key={name} id={id} label={t(`projects:bast.party${name}`)} required error={errors[id] ? required(t(`projects:bast.party${name}`)) : undefined}>
									<Input
										id={id}
										maxLength={name === 'Company' ? 200 : 120}
										aria-invalid={Boolean(errors[id])}
										value={value[field(name)] as string}
										onChange={(event) => set({ [field(name)]: event.target.value } as Partial<TBastInput>)}
									/>
								</FormField>
							);
						})}
					</FieldGroup>
				</CardContent>
			</Card>
		);
	};

	return (
		<form
			noValidate
			className='flex flex-col gap-6'
			onSubmit={(event) => {
				event.preventDefault();
				if (!acceptOrFocus(validate(), setErrors)) return;
				onSubmit({
					...value,
					contractNumber: value.contractNumber?.trim() || null,
					projectName: value.projectName?.trim() || null,
					scope: scope
						.split('\n')
						.map((line) => line.trim())
						.filter(Boolean),
				});
			}}
		>
			<RequiredLegend />
			<FormErrorSummary items={summaryItems(errors)} formMessage={formMessage} />
			<Card>
				<CardHeader>
					<CardTitle>{t('projects:bast.details')}</CardTitle>
				</CardHeader>
				<CardContent>
					<FieldGroup className='grid gap-4 sm:grid-cols-2'>
						<FormField id='bast-date' label={t('projects:bast.date')} required error={errors['bast-date']}>
							<DatePicker id='bast-date' value={value.bastDate} onChange={(bastDate) => set({ bastDate })} />
						</FormField>
						<FormField id='bast-contract' label={t('projects:bast.contractNumber')} optional>
							<Input id='bast-contract' maxLength={120} value={value.contractNumber ?? ''} onChange={(event) => set({ contractNumber: event.target.value })} />
						</FormField>
						<FormField id='bast-work' label={t('projects:bast.workTitle')} required error={errors['bast-work']}>
							<Input
								id='bast-work'
								maxLength={300}
								aria-invalid={Boolean(errors['bast-work'])}
								value={value.workTitle}
								onChange={(event) => set({ workTitle: event.target.value })}
							/>
						</FormField>
						<FormField id='bast-project-name' label={t('projects:bast.projectName')} optional>
							<Input id='bast-project-name' maxLength={200} value={value.projectName ?? ''} onChange={(event) => set({ projectName: event.target.value })} />
						</FormField>
					</FieldGroup>
				</CardContent>
			</Card>
			{party('first')}
			{party('second')}
			<Card>
				<CardHeader>
					<CardTitle>{t('projects:bast.items')}</CardTitle>
				</CardHeader>
				<CardContent>
					<DocumentItemsEditor idPrefix='bast-item' errors={errors} value={value.items} onChange={(items) => set({ items })} />
				</CardContent>
			</Card>
			<Card>
				<CardHeader>
					<CardTitle>{t('projects:bast.scope')}</CardTitle>
				</CardHeader>
				<CardContent>
					<Field>
						<Textarea id='bast-scope' aria-label={t('projects:bast.scope')} rows={6} value={scope} onChange={(event) => setScope(event.target.value)} />
						<FieldDescription>{t('projects:bast.scopeHint')}</FieldDescription>
					</Field>
				</CardContent>
			</Card>
			<div className='flex justify-end gap-2'>
				<Button type='button' variant='outline' onClick={onCancel}>
					{t('common:action.cancel')}
				</Button>
				<Button type='submit' disabled={busy}>
					{submitLabel}
				</Button>
			</div>
		</form>
	);
}
