/**
 * Whole or decimal rupiah as typed in an import sheet (`1.500.000`,
 * `1500000,50`) → IDR minor units; empty = 0; invalid = `null`.
 */
export function rupiahMinor(value: string): number | null {
	if (value.trim() === '') return 0;
	const normalized = value.replace(/[Rp\s]/gi, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
	if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
	return Math.round(Number(normalized) * 100);
}
