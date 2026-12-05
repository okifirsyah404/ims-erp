import { Funnel } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { Checkbox } from '@ims-erp/ui/components/checkbox';
import { Field, FieldLabel } from '@ims-erp/ui/components/field';
import {
	Popover,
	PopoverContent,
	PopoverHeader,
	PopoverTitle,
	PopoverTrigger,
} from '@ims-erp/ui/components/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import type { TListFilters } from '@/lib/list-state-store';
import { LEAD_SOURCES, LEAD_STATUSES, type TLeadSource, type TLeadStatus } from '@/lib/lead-api';

/** The filters the lead list stores in the shared list state. */
export type TLeadFilters = {
	status?: TLeadStatus;
	source?: TLeadSource;
	assigned?: 'me' | 'unassigned';
	followUpDue?: boolean;
};

export function leadFiltersOf(filters: TListFilters): TLeadFilters {
	return {
		status: filters.status as TLeadStatus | undefined,
		source: filters.source as TLeadSource | undefined,
		assigned: filters.assigned as 'me' | 'unassigned' | undefined,
		followUpDue: filters.followUpDue === true ? true : undefined,
	};
}

export function countLeadFilters(filters: TLeadFilters): number {
	return [filters.status, filters.source, filters.assigned, filters.followUpDue].filter(Boolean).length;
}

/**
 * One Filters dropdown for the lead list (All User Interface: filters use a
 * single dropdown pattern). Drafts apply on demand; Reset clears them.
 */
export function LeadFiltersPopover({
	filters,
	canManage,
	onApply,
	onReset,
}: {
	filters: TLeadFilters;
	/** The assigned filter only exists for callers with `lead:assign`. */
	canManage: boolean;
	onApply: (next: TLeadFilters) => void;
	onReset: () => void;
}) {
	const { t } = useTranslation(['crm', 'common']);
	const [open, setOpen] = useState(false);
	const [status, setStatus] = useState<TLeadStatus | undefined>(filters.status);
	const [source, setSource] = useState<TLeadSource | undefined>(filters.source);
	const [assigned, setAssigned] = useState<'me' | 'unassigned' | undefined>(filters.assigned);
	const [followUpDue, setFollowUpDue] = useState(filters.followUpDue === true);
	const activeCount = countLeadFilters(filters);

	function handleOpenChange(nextOpen: boolean) {
		if (nextOpen) {
			setStatus(filters.status);
			setSource(filters.source);
			setAssigned(filters.assigned);
			setFollowUpDue(filters.followUpDue === true);
		}
		setOpen(nextOpen);
	}

	return (
		<Popover open={open} onOpenChange={handleOpenChange}>
			<PopoverTrigger
				render={
					<Button variant={activeCount > 0 ? 'default' : 'outline'}>
						<Funnel data-icon='inline-start' />
						{t('crm:leads.filters')}
						{activeCount > 0 ? ` (${activeCount})` : ''}
					</Button>
				}
			/>
			<PopoverContent align='start' className='w-72'>
				<PopoverHeader>
					<PopoverTitle>{t('crm:leads.filtersTitle')}</PopoverTitle>
				</PopoverHeader>
				<div className='flex flex-col gap-3'>
					<div className='flex flex-col gap-1'>
						<span className='text-xs text-muted-foreground'>{t('crm:lead.status')}</span>
						<Select
							value={status ?? 'all'}
							onValueChange={(value: string | null) =>
								setStatus(value === null || value === 'all' ? undefined : (value as TLeadStatus))
							}
						>
							<SelectTrigger className='w-full'>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value='all'>{t('crm:leads.allStatuses')}</SelectItem>
								{LEAD_STATUSES.map((value) => (
									<SelectItem key={value} value={value}>
										{t(`crm:leadStatus.${value}`)}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>
					<div className='flex flex-col gap-1'>
						<span className='text-xs text-muted-foreground'>{t('crm:lead.source')}</span>
						<Select
							value={source ?? 'all'}
							onValueChange={(value: string | null) =>
								setSource(value === null || value === 'all' ? undefined : (value as TLeadSource))
							}
						>
							<SelectTrigger className='w-full'>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value='all'>{t('crm:leads.allSources')}</SelectItem>
								{LEAD_SOURCES.map((value) => (
									<SelectItem key={value} value={value}>
										{t(`crm:leadSource.${value}`)}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>
					{canManage && (
						<div className='flex flex-col gap-1'>
							<span className='text-xs text-muted-foreground'>{t('crm:lead.assignee')}</span>
							<Select
								value={assigned ?? 'all'}
								onValueChange={(value: string | null) =>
									setAssigned(
										value === null || value === 'all' ? undefined : (value as 'me' | 'unassigned'),
									)
								}
							>
								<SelectTrigger className='w-full'>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value='all'>{t('crm:leads.assignedAll')}</SelectItem>
									<SelectItem value='me'>{t('crm:leads.assignedMe')}</SelectItem>
									<SelectItem value='unassigned'>{t('crm:leads.assignedNone')}</SelectItem>
								</SelectContent>
							</Select>
						</div>
					)}
					<Field orientation='horizontal' className='w-auto'>
						<Checkbox
							id='lead-filter-follow-up-due'
							checked={followUpDue}
							onCheckedChange={(checked) => setFollowUpDue(checked === true)}
						/>
						<FieldLabel htmlFor='lead-filter-follow-up-due'>{t('crm:leads.followUpDue')}</FieldLabel>
					</Field>
				</div>
				<div className='mt-1 flex items-center justify-between gap-2'>
					<Button
						variant='ghost'
						size='sm'
						onClick={() => {
							onReset();
							setOpen(false);
						}}
					>
						{t('crm:leads.resetFilters')}
					</Button>
					<Button
						size='sm'
						onClick={() => {
							onApply({
								status,
								source,
								assigned: canManage ? assigned : undefined,
								followUpDue: followUpDue ? true : undefined,
							});
							setOpen(false);
						}}
					>
						{t('crm:leads.applyFilters')}
					</Button>
				</div>
			</PopoverContent>
		</Popover>
	);
}
