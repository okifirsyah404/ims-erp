import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { EmptyState } from '@/components/empty-state';
import { toast } from '@/components/toast';
import { formatBusinessDate, formatIdr } from '@/lib/format';
import { MEAL_ZONES, setVisitMealZone, type TMealAllowance, type TMealZone } from '@/lib/project-api';
import { usePermission } from '@/lib/use-permission';

/**
 * B-48 step 3 (BP-2): the daily meal allowance of a project, computed by the
 * server from verified site check-ins × the Settings → Travel rates. Display
 * only: it is not a recorded cost and is not part of the cost total.
 *
 * @remarks
 * Rendered only when the server returned costs (`project:read_cost`). The
 * zone of each day is picked by the technician at check-in; a caller holding
 * `project:assign` (owner, project manager) corrects it here, and the server
 * enforces the same permission.
 */
export function ProjectMealAllowanceCard({ projectId, allowance }: { projectId: string; allowance: TMealAllowance }) {
	const { t, i18n } = useTranslation(['projects', 'common']);
	const queryClient = useQueryClient();
	const canCorrect = usePermission('project.assign');
	const [busyId, setBusyId] = useState<string | null>(null);
	const unmarked = allowance.byPerson.reduce((sum, person) => sum + person.unmarkedDays, 0);
	const rate = (value: number | null) => (value === null ? t('projects:meal.rateUnset') : formatIdr(value));
	const zoneLabel = (zone: TMealZone | null) =>
		zone === 'in_town'
			? t('projects:meal.zoneInTown')
			: zone === 'out_of_town'
				? t('projects:meal.zoneOutOfTown')
				: t('projects:meal.zoneNone');

	const correct = async (attendanceId: string, zone: TMealZone) => {
		setBusyId(attendanceId);
		try {
			await setVisitMealZone(projectId, attendanceId, zone);
			await queryClient.invalidateQueries({ queryKey: ['projects'] });
			toast.success(t('projects:meal.zoneSaved'));
		} catch (cause) {
			toast.error(cause instanceof Error ? cause.message : t('common:error.failed'));
		} finally {
			setBusyId(null);
		}
	};

	return (
		<Card>
			<CardHeader>
				<CardTitle>{t('projects:meal.title')}</CardTitle>
				<CardDescription>{t('projects:meal.hint')}</CardDescription>
			</CardHeader>
			<CardContent className='space-y-4'>
				<p className='text-sm text-muted-foreground'>
					{t('projects:meal.rates', { inTown: rate(allowance.rates.inTown), outOfTown: rate(allowance.rates.outOfTown) })}
				</p>
				{allowance.days.length === 0 ? (
					<EmptyState title={t('projects:meal.empty')} size='sm' />
				) : (
					<>
						<div className='overflow-x-auto'>
							<table className='w-full text-sm'>
								<thead>
									<tr className='border-b text-left text-muted-foreground'>
										<th className='py-1 font-medium'>{t('projects:meal.person')}</th>
										<th className='py-1 text-right font-medium'>{t('projects:meal.inTownDays')}</th>
										<th className='py-1 text-right font-medium'>{t('projects:meal.outOfTownDays')}</th>
										<th className='py-1 text-right font-medium'>{t('projects:meal.unmarkedDays')}</th>
										<th className='py-1 text-right font-medium'>{t('projects:meal.amount')}</th>
									</tr>
								</thead>
								<tbody>
									{allowance.byPerson.map((row) => (
										<tr key={row.employee.id} className='border-b'>
											<td className='py-1'>{row.employee.name || row.employee.code}</td>
											<td className='py-1 text-right tabular-nums'>{row.inTownDays}</td>
											<td className='py-1 text-right tabular-nums'>{row.outOfTownDays}</td>
											<td className='py-1 text-right tabular-nums'>{row.unmarkedDays}</td>
											<td className='py-1 text-right tabular-nums'>{formatIdr(row.amount)}</td>
										</tr>
									))}
									<tr className='font-medium'>
										<td className='py-1' colSpan={4}>
											{t('projects:meal.total')}
										</td>
										<td className='py-1 text-right tabular-nums'>{formatIdr(allowance.total)}</td>
									</tr>
								</tbody>
							</table>
						</div>
						{unmarked > 0 && (
							<p className='text-sm text-amber-700 dark:text-amber-400'>{t('projects:meal.unmarkedHint', { count: unmarked })}</p>
						)}
						<div>
							<p className='mb-1 text-sm font-medium'>{t('projects:meal.days')}</p>
							{canCorrect && <p className='mb-2 text-xs text-muted-foreground'>{t('projects:meal.zoneHint')}</p>}
							<div className='overflow-x-auto'>
								<table className='w-full text-sm'>
									<thead>
										<tr className='border-b text-left text-muted-foreground'>
											<th className='py-1 font-medium'>{t('projects:meal.date')}</th>
											<th className='py-1 font-medium'>{t('projects:meal.person')}</th>
											<th className='py-1 font-medium'>{t('projects:meal.zone')}</th>
										</tr>
									</thead>
									<tbody>
										{allowance.days.map((day) => (
											<tr key={day.attendanceId} className='border-b last:border-0'>
												<td className='py-1'>{formatBusinessDate(day.businessDate, i18n.language)}</td>
												<td className='py-1'>{day.employee.name || day.employee.code}</td>
												<td className='py-1'>
													{canCorrect ? (
														<Select
															value={day.mealZone ?? ''}
															disabled={busyId === day.attendanceId}
															onValueChange={(value) => void correct(day.attendanceId, value as TMealZone)}
														>
															<SelectTrigger
																className='h-8 w-40'
																aria-label={`${t('projects:meal.zone')} ${day.businessDate}`}
															>
																<SelectValue placeholder={t('projects:meal.zoneNone')} />
															</SelectTrigger>
															<SelectContent>
																{MEAL_ZONES.map((zone) => (
																	<SelectItem key={zone} value={zone}>
																		{zoneLabel(zone)}
																	</SelectItem>
																))}
															</SelectContent>
														</Select>
													) : (
														zoneLabel(day.mealZone)
													)}
												</td>
											</tr>
										))}
									</tbody>
								</table>
							</div>
						</div>
					</>
				)}
			</CardContent>
		</Card>
	);
}
