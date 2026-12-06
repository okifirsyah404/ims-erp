import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';

/**
 * Month picker with the month names in the screen language (F41, U-7 rule 6):
 * the user picks "Maret" instead of typing `3`. The value is the month number
 * 1-12.
 */
export function MonthSelect({
	id,
	value,
	onChange,
	className,
	invalid,
}: {
	id?: string;
	value: number;
	onChange: (month: number) => void;
	className?: string;
	invalid?: boolean;
}) {
	const { i18n } = useTranslation();
	const name = useMemo(() => {
		const format = new Intl.DateTimeFormat(i18n.language === 'en' ? 'en-GB' : 'id-ID', { month: 'long', timeZone: 'UTC' });
		return (month: number) => format.format(Date.UTC(2000, month - 1, 1));
	}, [i18n.language]);
	return (
		<Select value={String(value)} onValueChange={(next: string | null) => next && onChange(Number(next))}>
			<SelectTrigger id={id} className={className} aria-invalid={invalid || undefined}>
				<SelectValue>{name(value)}</SelectValue>
			</SelectTrigger>
			<SelectContent>
				{Array.from({ length: 12 }, (_, index) => index + 1).map((month) => (
					<SelectItem key={month} value={String(month)}>
						{name(month)}
					</SelectItem>
				))}
			</SelectContent>
		</Select>
	);
}
