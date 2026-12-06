import { currentLanguage } from '@/i18n';
import type { TImportResult } from '@/components/import-dialog';
import { API_URL } from './api-url';
import { organizationHeaders } from './organization-store';
import { fetchOrNetworkError } from '@/lib/network-error';

/**
 * Opening data imports (L-12-D): the template and import endpoints per list.
 * Every import is all rows or none; problems come back per spreadsheet row.
 */
export const OPENING_IMPORTS = {
	customerCompanies: { template: '/customers/companies/import/template', upload: '/customers/companies/import', file: 'template-perusahaan-pelanggan.xlsx' },
	suppliers: { template: '/suppliers/companies/import/template', upload: '/suppliers/companies/import', file: 'template-pemasok.xlsx' },
	products: { template: '/products/import/template', upload: '/products/import', file: 'template-barang.xlsx' },
	openingStock: { template: '/stock/adjustments/import/template', upload: '/stock/adjustments/import', file: 'template-stok-awal.xlsx' },
	employees: { template: '/human-resources/employees/import/template', upload: '/human-resources/employees/import', file: 'template-karyawan.xlsx' },
	// PH-IMPOR (NM-2): the finance part of the opening data.
	accounts: { template: '/finance/ledger/accounts/import/template', upload: '/finance/ledger/accounts/import', file: 'template-akun.xlsx' },
	openingBalances: { template: '/finance/ledger/opening-balances/import/template', upload: '/finance/ledger/opening-balances/import', file: 'template-saldo-awal.xlsx' },
	// PH-IMPOR PR 2: the asset register.
	assets: { template: '/inventory/items/import/template', upload: '/inventory/items/import', file: 'template-aset.xlsx' },
} as const;

export type TOpeningImport = keyof typeof OPENING_IMPORTS;

async function call<T>(path: string, init: RequestInit): Promise<T> {
	const response = await fetchOrNetworkError(`${API_URL}${path}`, {
		credentials: 'include',
		...init,
		headers: { 'Accept-Language': currentLanguage(), ...organizationHeaders(), ...(init.headers ?? {}) },
	});
	const envelope = (await response.json().catch(() => null)) as { data?: T; message?: string; errors?: { message?: string }[] } | null;
	if (!response.ok) throw new Error(envelope?.errors?.[0]?.message ?? envelope?.message ?? 'Request failed');
	return envelope?.data as T;
}

/** Uploads a filled template; the result lists the rows that failed (then nothing was saved). */
export function uploadOpeningImport(
	kind: TOpeningImport,
	file: File,
	query?: Record<string, string>,
): Promise<TImportResult & { adjustmentId?: string; adjustmentCode?: string }> {
	const form = new FormData();
	form.append('file', file);
	const search = query ? `?${new URLSearchParams(query)}` : '';
	return call(`${OPENING_IMPORTS[kind].upload}${search}`, { method: 'POST', body: form });
}

/** Sends the invitation of an employee without a login (an imported one) and links the login. */
export function inviteExistingEmployee(employeeId: string, input: { email?: string | null; organizationRoles?: string[] }) {
	return call<{ id: string; userId: string | null }>(`/human-resources/employees/${employeeId}/invite`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(input),
	});
}
