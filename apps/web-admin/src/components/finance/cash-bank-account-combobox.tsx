import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { OptionCombobox } from '@/components/form/option-combobox';
import type { TCashBankAccount } from '@/lib/finance-api';

/**
 * Searchable picker over the active cash/bank accounts the screen already
 * holds (U-7 rule 8): one box, typed into, instead of a plain select.
 *
 * @remarks
 * The value is the account id (`''` when nothing is picked). `exclude` drops
 * one account (the "from" account of a transfer).
 */
export function CashBankAccountCombobox({
	id,
	accounts,
	value,
	onChange,
	exclude,
	invalid,
	required,
	activeOnly = true,
}: {
	id: string;
	accounts: readonly TCashBankAccount[];
	value: string;
	onChange: (id: string) => void;
	exclude?: string;
	invalid?: boolean;
	required?: boolean;
	/** Offer only active accounts (default); reconciliation lists all. */
	activeOnly?: boolean;
}) {
	const { t } = useTranslation('finance');
	const options = useMemo(
		() =>
			accounts
				.filter((account) => (account.isActive || !activeOnly) && account.id !== exclude)
				.map((account) => ({ id: account.id, label: account.name, hint: account.code })),
		[accounts, exclude, activeOnly],
	);
	return (
		<OptionCombobox
			id={id}
			options={options}
			value={value}
			onChange={onChange}
			placeholder={t('cashBank.pickAccount')}
			invalid={invalid}
			required={required}
		/>
	);
}
