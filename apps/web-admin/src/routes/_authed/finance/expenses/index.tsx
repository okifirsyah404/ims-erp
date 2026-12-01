import { createFileRoute } from '@tanstack/react-router';

import { AdvancesPanel } from '@/components/finance/advances-panel';
import { ExpenseList } from '@/components/finance/expense-list';

/** `/finance/expenses` - employee expense claims (ERP-0013). */
export const Route = createFileRoute('/_authed/finance/expenses/')({
	component: ExpensesPage,
});

/**
 * Claims, then advances and their settlements with the employee payments that
 * pay them (ERP-0144, M09-7). The advances card was dropped from this page by
 * the 2026-11-28 finance UI rework and restored in M09-7-F1.
 */
function ExpensesPage() {
	return (
		<div className='space-y-6'>
			<ExpenseList />
			<AdvancesPanel />
		</div>
	);
}
