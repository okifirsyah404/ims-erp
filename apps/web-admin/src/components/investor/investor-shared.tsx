import { useQuery } from '@tanstack/react-query';
import { Info } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { ApiError } from '@/lib/api-error';
import { cashBankAccountsQueryOptions } from '@/lib/finance-api';
import {
	INVESTOR_PAYMENT_METHODS,
	type TAgreementKind,
	type TAgreementStatus,
	type TFundDirection,
	type TFundSource,
	type TFundStatus,
	type TInstallmentStatus,
	type TInvestorPaymentMethod,
	type TInvestorStatus,
	type TInvitationStatus,
	type TLineStatus,
	type TLoanReturnType,
	type TPeriodStatus,
	type TPortalStatus,
	type TProfitSharingFrequency,
	type TReportStatus,
	type TSettlementStatus,
} from '@/lib/investor-api';

/**
 * Shared pieces of the investor pages (ERP-0254): status labels with their
 * meaning and next step (RF-32), the page header with its one-line
 * explanation (RF-29), column hints (RF-30) and the cash/bank picker.
 */

type TBadgeVariant = 'default' | 'secondary' | 'outline' | 'destructive';

/**
 * Labels of the server vocabularies. Each group composes its own key from the
 * server value (`DYNAMIC_PREFIXES` in the locale dead-key test).
 */
export function useInvestorLabels() {
	const { t } = useTranslation(['finance']);
	return {
		investorStatus: (value: TInvestorStatus) => t(`finance:investor.status.${value}`),
		portal: (value: TPortalStatus) => t(`finance:investor.portal.${value}`),
		portalHint: (value: TPortalStatus) => t(`finance:investor.portalHint.${value}`),
		kind: (value: TAgreementKind) => t(`finance:investor.kind.${value}`),
		agreementStatus: (value: TAgreementStatus) => t(`finance:investor.agreementStatus.${value}`),
		agreementStatusHint: (value: TAgreementStatus) => t(`finance:investor.agreementStatusHint.${value}`),
		returnType: (value: TLoanReturnType) => t(`finance:investor.returnType.${value}`),
		direction: (value: TFundDirection) => t(`finance:investor.direction.${value}`),
		source: (value: TFundSource) => t(`finance:investor.source.${value}`),
		fundStatus: (value: TFundStatus) => t(`finance:investor.fundStatus.${value}`),
		fundStatusHint: (value: TFundStatus) => t(`finance:investor.fundStatusHint.${value}`),
		installmentStatus: (value: TInstallmentStatus) => t(`finance:investor.installmentStatus.${value}`),
		frequency: (value: TProfitSharingFrequency) => t(`finance:investor.frequency.${value}`),
		periodStatus: (value: TPeriodStatus) => t(`finance:investor.periodStatus.${value}`),
		periodStatusHint: (value: TPeriodStatus) => t(`finance:investor.periodStatusHint.${value}`),
		lineStatus: (value: TLineStatus) => t(`finance:investor.lineStatus.${value}`),
		settlementStatus: (value: TSettlementStatus) => t(`finance:investor.settlementStatus.${value}`),
		settlementStatusHint: (value: TSettlementStatus) => t(`finance:investor.settlementStatusHint.${value}`),
		reportStatus: (value: TReportStatus) => t(`finance:investor.reportStatus.${value}`),
		reportStatusHint: (value: TReportStatus) => t(`finance:investor.reportStatusHint.${value}`),
		invitationStatus: (value: TInvitationStatus) => t(`finance:investor.invitationStatus.${value}`),
		method: (value: TInvestorPaymentMethod) => t(`finance:payments.method.${value}`),
	};
}

const VARIANT: Record<string, TBadgeVariant> = {
	active: 'default',
	received: 'default',
	paid: 'default',
	published: 'default',
	approved: 'secondary',
	submitted: 'secondary',
	scheduled: 'secondary',
	pending: 'secondary',
	invited: 'secondary',
	draft: 'outline',
	completed: 'outline',
	inactive: 'outline',
	none: 'outline',
	skipped: 'outline',
	withdrawn: 'outline',
	cancelled: 'outline',
	rejected: 'destructive',
};

/** Status badge with its meaning and next step as a tooltip (RF-32). */
export function StatusBadge({ value, label, hint }: { value: string; label: string; hint?: string }) {
	return (
		<Badge variant={VARIANT[value] ?? 'outline'} title={hint}>
			{label}
		</Badge>
	);
}

/** Page title, one-line explanation (RF-29) and the primary actions. */
export function InvestorPageHeader({
	title,
	description,
	actions,
}: {
	title: ReactNode;
	description: ReactNode;
	actions?: ReactNode;
}) {
	return (
		<div className='flex flex-wrap items-start justify-between gap-4'>
			<div>
				<h1 className='text-xl font-semibold'>{title}</h1>
				<p className='text-muted-foreground text-sm'>{description}</p>
			</div>
			{actions ? <div className='flex flex-wrap gap-2'>{actions}</div> : null}
		</div>
	);
}

/** Column header with an (i) explaining what the figure means (RF-30). */
export function HintHeader({ label, hint }: { label: string; hint: string }) {
	return (
		<span className='inline-flex items-center gap-1' title={hint}>
			{label}
			<Info className='size-3.5 text-muted-foreground' aria-label={hint} />
		</span>
	);
}

/** Active cash/bank accounts (`/finance/cash-banks/accounts`), labelled code — name. */
export function CashBankSelect({
	id,
	value,
	onChange,
	invalid,
}: {
	id: string;
	value: string;
	onChange: (accountId: string) => void;
	invalid?: boolean;
}) {
	const { t } = useTranslation(['finance']);
	const accounts = useQuery(cashBankAccountsQueryOptions());
	return (
		<Select value={value} onValueChange={(next: string | null) => onChange(next ?? '')}>
			<SelectTrigger id={id} className='w-full' aria-invalid={invalid || undefined}>
				<SelectValue placeholder={t('finance:investor.common.cashBankPlaceholder')} />
			</SelectTrigger>
			<SelectContent>
				{(accounts.data ?? [])
					.filter((account) => account.isActive)
					.map((account) => (
						<SelectItem key={account.id} value={account.id}>
							{account.code} — {account.name}
						</SelectItem>
					))}
			</SelectContent>
		</Select>
	);
}

/** Payment method of a payout. */
export function PaymentMethodSelect({
	id,
	value,
	onChange,
}: {
	id: string;
	value: TInvestorPaymentMethod;
	onChange: (method: TInvestorPaymentMethod) => void;
}) {
	const labels = useInvestorLabels();
	return (
		<Select value={value} onValueChange={(next: string | null) => onChange((next ?? 'bank_transfer') as TInvestorPaymentMethod)}>
			<SelectTrigger id={id} className='w-full'>
				<SelectValue />
			</SelectTrigger>
			<SelectContent>
				{INVESTOR_PAYMENT_METHODS.map((method) => (
					<SelectItem key={method} value={method}>
						{labels.method(method)}
					</SelectItem>
				))}
			</SelectContent>
		</Select>
	);
}

/**
 * The words for a failed action (RF-19, RF-27): a lost connection, a server
 * fault with its reference, or the server's own message.
 */
export function useActionError() {
	const { t } = useTranslation(['common']);
	return (error: unknown): string => {
		if (error instanceof ApiError) {
			if (error.isNetworkError) return t('common:form.networkError');
			if (error.ref) return t('common:form.serverError', { ref: error.ref });
			return error.message;
		}
		return error instanceof Error ? error.message : t('common:error.failed');
	};
}

/** One figure in a label/value grid (detail pages). */
export function Fact({ label, value }: { label: ReactNode; value: ReactNode }) {
	return (
		<div className='flex flex-col gap-0.5'>
			<span className='text-muted-foreground text-xs'>{label}</span>
			<span className='text-sm'>{value}</span>
		</div>
	);
}
