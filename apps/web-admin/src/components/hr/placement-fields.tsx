import { useTranslation } from 'react-i18next';
import { Field, FieldDescription } from '@ims-erp/ui/components/field';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { FieldLabel } from '@/components/form/field-label';
import { MoneyInput } from '@/components/money-input';
import { FREELANCE_RATE_TYPES, PLACEMENTS, type TFreelanceRateType, type TPlacement } from '@/lib/hr-api';

/**
 * B-45 (KL-1, KL-11): the placement select, office or field, shared by the
 * employee create dialog and edit form.
 */
export function PlacementField({ id, value, onChange }: { id: string; value: TPlacement; onChange: (value: TPlacement) => void }) {
	const { t } = useTranslation(['hr']);
	return (
		<Field>
			<FieldLabel htmlFor={id}>{t('hr:form.placement')}</FieldLabel>
			<Select value={value} onValueChange={(next: string | null) => onChange((next ?? 'office') as TPlacement)}>
				<SelectTrigger id={id} className='w-full'>
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					{PLACEMENTS.map((placement) => (
						<SelectItem key={placement} value={placement}>
							{t(`hr:placement.${placement}`)}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
			<FieldDescription>{t('hr:form.placementHint')}</FieldDescription>
		</Field>
	);
}

/**
 * B-45 (KL-3, KL-4): how a freelance employee is paid, per day (with the
 * daily rate) or per job (lump sum, paid by finance per job). Shown only for
 * the Freelance employment type.
 */
export function FreelanceRateFields({
	idPrefix,
	rateType,
	onRateTypeChange,
	dailyRate,
	onDailyRateChange,
}: {
	idPrefix: string;
	rateType: TFreelanceRateType;
	onRateTypeChange: (value: TFreelanceRateType) => void;
	/** Rupiah text, as the money input keeps it. */
	dailyRate: string;
	onDailyRateChange: (value: string) => void;
}) {
	const { t } = useTranslation(['hr']);
	return (
		<>
			<Field>
				<FieldLabel htmlFor={`${idPrefix}-rate-type`}>{t('hr:form.freelanceRateType')}</FieldLabel>
				<Select value={rateType} onValueChange={(next: string | null) => onRateTypeChange((next ?? 'daily') as TFreelanceRateType)}>
					<SelectTrigger id={`${idPrefix}-rate-type`} className='w-full'>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						{FREELANCE_RATE_TYPES.map((type) => (
							<SelectItem key={type} value={type}>
								{t(`hr:freelanceRate.${type}`)}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
				<FieldDescription>{t('hr:form.freelanceHint')}</FieldDescription>
			</Field>
			{rateType === 'daily' && (
				<Field>
					<FieldLabel htmlFor={`${idPrefix}-daily-rate`}>{t('hr:form.freelanceDailyRate')}</FieldLabel>
					<MoneyInput id={`${idPrefix}-daily-rate`} required value={dailyRate} onValueChange={onDailyRateChange} />
				</Field>
			)}
		</>
	);
}
