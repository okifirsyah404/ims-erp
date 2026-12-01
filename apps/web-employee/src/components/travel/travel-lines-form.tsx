import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@ims-erp/ui/components/button';
import { Field, FieldDescription, FieldLabel } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { NativeSelect, NativeSelectOption } from '@ims-erp/ui/components/native-select';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { Camera, Plus, Trash2, TriangleAlert } from 'lucide-react';
import { businessDate } from '@/lib/date';
import type { TTravelLimits } from '@/lib/finance-portal-api';
import { formatIdr } from '@/lib/format';
import {
	NIGHTS_MAX,
	NIGHTS_MIN,
	receiptProblem,
	receiptRequired,
	TRAVEL_CATEGORIES,
	TRAVEL_LINES_MAX,
	TRAVEL_REASON_MIN_LENGTH,
	TRAVEL_TRANSPORT_KINDS,
	type TTravelCategory,
	type TTravelTransportKind,
} from '@/lib/travel-limits';
import { newTravelLine, type TTravelLineDraft, travelLinesTotal, travelVerdicts } from '@/lib/travel-lines';
/**
 * The travel lines of a settlement or a claim (M09-19, BP-3 to BP-5): one
 * card per expense with its date, category, amount and receipt photo.
 *
 * @remarks
 * Controlled: the page owns `lines`. The rule of every field is shown before
 * it is filled (RF-30); a line over its travel limit shows the limit and asks
 * for a reason, as the server will (BP-4). The daily meal allowance is not
 * claimed here: it is paid from valid check-ins.
 */
export function TravelLinesForm({
	idPrefix,
	lines,
	onChange,
	limits,
	limitsFailed,
}: {
	/** Unique per form on the page, for the field ids. */
	idPrefix: string;
	lines: TTravelLineDraft[];
	onChange: (lines: TTravelLineDraft[]) => void;
	limits: TTravelLimits | undefined;
	/** The limits could not be loaded: the form still works, the server checks. */
	limitsFailed?: boolean;
}) {
	const { t } = useTranslation('employee');
	const verdicts = travelVerdicts(lines, limits);
	const update = (key: number, patch: Partial<TTravelLineDraft>) =>
		onChange(lines.map((line) => (line.key === key ? { ...line, ...patch } : line)));
	const ruleOf = (category: TTravelCategory) => limits?.limits.find((limit) => limit.travelCategory === category);
	const allowance = (value: number | null | undefined) => (value == null ? '—' : formatIdr(value));
	const hasAllowance = limits != null && (limits.mealAllowanceInTown != null || limits.mealAllowanceOutOfTown != null);

	return (
		<div className='space-y-3'>
			<div className='space-y-1'>
				<p className='text-sm font-medium'>{t('travel.lines')}</p>
				<p className='text-xs text-muted-foreground'>{t('travel.linesHint')}</p>
				{limitsFailed ? <p className='text-xs text-amber-700 dark:text-amber-400'>{t('travel.limitsUnavailable')}</p> : null}
			</div>

			<ol className='space-y-3'>
				{lines.map((line, index) => {
					const id = `${idPrefix}-${line.key}`;
					const verdict = verdicts[index];
					const rule = ruleOf(line.travelCategory);
					const needsReceipt = receiptRequired(line.travelCategory);
					const fileProblem = line.receipt ? receiptProblem(line.receipt) : null;
					return (
						<li
							key={line.key}
							className={[
								'space-y-3 rounded-lg border p-3',
								verdict?.isOverLimit ? 'border-amber-500/60' : '',
							].join(' ')}
						>
							<div className='flex items-center justify-between gap-2'>
								<p className='text-sm font-medium'>{t('travel.line', { n: index + 1 })}</p>
								<Button
									type='button'
									size='sm'
									variant='ghost'
									disabled={lines.length <= 1}
									onClick={() => onChange(lines.filter((item) => item.key !== line.key))}
								>
									<Trash2 className='size-4' />
									{t('travel.removeLine')}
								</Button>
							</div>

							<div className='grid gap-3 sm:grid-cols-2'>
								<Field>
									<FieldLabel htmlFor={`${id}-date`}>{t('travel.date')}</FieldLabel>
									<Input
										id={`${id}-date`}
										type='date'
										required
										max={businessDate()}
										value={line.expenseDate}
										onChange={(event) => update(line.key, { expenseDate: event.target.value })}
									/>
									<FieldDescription>{t('travel.dateHint')}</FieldDescription>
								</Field>
								<Field>
									<FieldLabel htmlFor={`${id}-category`}>{t('travel.category')}</FieldLabel>
									<NativeSelect
										id={`${id}-category`}
										className='w-full'
										value={line.travelCategory}
										onChange={(event) => update(line.key, { travelCategory: event.target.value as TTravelCategory })}
									>
										{TRAVEL_CATEGORIES.map((category) => (
											<NativeSelectOption key={category} value={category}>
												{t(`travelCategory.${category}`)}
											</NativeSelectOption>
										))}
									</NativeSelect>
									<FieldDescription>
										{line.travelCategory === 'meal' ? t('travel.mealHint') : t('travel.categoryHint')}
										{line.travelCategory === 'meal' && hasAllowance
											? ` ${t('travel.mealAllowance', {
													inTown: allowance(limits?.mealAllowanceInTown),
													outOfTown: allowance(limits?.mealAllowanceOutOfTown),
												})}`
											: ''}
									</FieldDescription>
								</Field>

								{line.travelCategory === 'transport' ? (
									<Field>
										<FieldLabel htmlFor={`${id}-transport`}>{t('travel.transportKind')}</FieldLabel>
										<NativeSelect
											id={`${id}-transport`}
											className='w-full'
											value={line.transportKind}
											onChange={(event) => update(line.key, { transportKind: event.target.value as TTravelTransportKind })}
										>
											{TRAVEL_TRANSPORT_KINDS.map((kind) => (
												<NativeSelectOption key={kind} value={kind}>
													{t(`transportKind.${kind}`)}
												</NativeSelectOption>
											))}
										</NativeSelect>
										<FieldDescription>{t('travel.transportKindHint')}</FieldDescription>
									</Field>
								) : null}

								{line.travelCategory === 'accommodation' ? (
									<Field>
										<FieldLabel htmlFor={`${id}-nights`}>{t('travel.nights')}</FieldLabel>
										<Input
											id={`${id}-nights`}
											type='number'
											inputMode='numeric'
											required
											min={NIGHTS_MIN}
											max={NIGHTS_MAX}
											step={1}
											value={line.nights}
											onChange={(event) => update(line.key, { nights: event.target.value })}
										/>
										<FieldDescription>{t('travel.nightsHint', { min: NIGHTS_MIN, max: NIGHTS_MAX })}</FieldDescription>
									</Field>
								) : null}

								<Field className='sm:col-span-2'>
									<FieldLabel htmlFor={`${id}-description`}>{t('travel.description')}</FieldLabel>
									<Input
										id={`${id}-description`}
										required
										maxLength={300}
										value={line.description}
										onChange={(event) => update(line.key, { description: event.target.value })}
									/>
									<FieldDescription>{t('travel.descriptionHint')}</FieldDescription>
								</Field>

								<Field>
									<FieldLabel htmlFor={`${id}-amount`}>{t('travel.amount')}</FieldLabel>
									<Input
										id={`${id}-amount`}
										type='number'
										inputMode='numeric'
										required
										min={1}
										step={1}
										value={line.amount}
										onChange={(event) => update(line.key, { amount: event.target.value })}
									/>
									<FieldDescription>
										{t('travel.amountHint')}
										{rule
											? ` ${
													rule.unit === 'per_night'
														? t('travel.limitPerNight', { amount: formatIdr(rule.limitAmount) })
														: rule.unit === 'per_day'
															? t('travel.limitPerDay', { amount: formatIdr(rule.limitAmount) })
															: t('travel.limitPerLine', { amount: formatIdr(rule.limitAmount) })
												}`
											: ''}
									</FieldDescription>
								</Field>

								<ReceiptPicker
									id={`${id}-receipt`}
									file={line.receipt}
									required={needsReceipt}
									problem={fileProblem}
									onPick={(file) => update(line.key, { receipt: file })}
								/>
							</div>

							{verdict?.isOverLimit ? (
								<div className='space-y-2 rounded-md border border-amber-500/50 bg-amber-50 p-3 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200'>
									<p className='flex items-start gap-2 text-sm'>
										<TriangleAlert className='mt-0.5 size-4 shrink-0' />
										{t('travel.overLimit', { limit: formatIdr(verdict.limitAmount ?? 0) })}
									</p>
									<Field>
										<FieldLabel htmlFor={`${id}-reason`}>{t('travel.reason')}</FieldLabel>
										<Textarea
											id={`${id}-reason`}
											required
											rows={2}
											maxLength={500}
											value={line.overLimitReason}
											onChange={(event) => update(line.key, { overLimitReason: event.target.value })}
										/>
										<FieldDescription>{t('travel.reasonHint', { min: TRAVEL_REASON_MIN_LENGTH })}</FieldDescription>
									</Field>
								</div>
							) : null}
						</li>
					);
				})}
			</ol>

			<div className='flex flex-wrap items-center justify-between gap-2'>
				<Button
					type='button'
					variant='outline'
					disabled={lines.length >= TRAVEL_LINES_MAX}
					onClick={() => onChange([...lines, newTravelLine()])}
				>
					<Plus className='size-4' />
					{t('travel.addLine')}
				</Button>
				<p className='text-sm'>
					{t('travel.total')}: <span className='font-semibold'>{formatIdr(travelLinesTotal(lines))}</span>
				</p>
			</div>
		</div>
	);
}

/** Camera-first receipt input (BP-3); the chosen file name is shown. */
function ReceiptPicker({
	id,
	file,
	required,
	problem,
	onPick,
}: {
	id: string;
	file: File | null;
	required: boolean;
	problem: 'type' | 'size' | null;
	onPick: (file: File | null) => void;
}) {
	const { t } = useTranslation('employee');
	const input = useRef<HTMLInputElement>(null);
	return (
		<Field>
			<FieldLabel htmlFor={id}>{t('travel.receipt')}</FieldLabel>
			<input
				ref={input}
				id={id}
				type='file'
				accept='image/*,application/pdf'
				capture='environment'
				hidden
				onChange={(event) => {
					onPick(event.target.files?.[0] ?? null);
					event.target.value = '';
				}}
			/>
			<div className='flex flex-wrap items-center gap-2'>
				<Button type='button' variant='outline' className='w-full sm:w-auto' onClick={() => input.current?.click()}>
					<Camera className='size-4' />
					{file ? t('travel.receiptReplace') : t('travel.receiptTake')}
				</Button>
				{file ? (
					<Button type='button' size='sm' variant='ghost' onClick={() => onPick(null)}>
						{t('travel.receiptRemove')}
					</Button>
				) : null}
			</div>
			<p className='truncate text-xs'>
				{file ? t('travel.receiptChosen', { name: file.name }) : <span className='text-muted-foreground'>{t('travel.receiptNone')}</span>}
			</p>
			{problem ? (
				<p className='text-xs text-destructive'>{problem === 'type' ? t('travel.receiptType') : t('travel.receiptSize')}</p>
			) : null}
			<FieldDescription>{required ? t('travel.receiptHint') : t('travel.receiptOptionalHint')}</FieldDescription>
		</Field>
	);
}
