import type { ProjectKind, ProjectStage } from '../../../drizzle/schemas/project.schema';

/**
 * BE-3-6 (ERP-0328) demo deals, kept apart from the seeder so a unit test can
 * check them without a database.
 */

export const VAT_BPS = 1100;

/** One seeded deal: SPH (won) → sales order → its project, or the project it joins. */
export type TDemoDeal = {
	quotationCode: string;
	orderCode: string;
	title: string;
	kind: ProjectKind;
	/** Rupiah minor units before VAT (ADR-0002). */
	base: number;
	/** The project this order creates; `null` = it joins {@link TDemoDeal.joins}. */
	projectCode: string | null;
	/** Code of the project a renewal or add-on order joins. */
	joins: string | null;
	line: string;
};

/**
 * BE-3-6 (ERP-0328) demo deals. Codes are demo-only, outside the numbering
 * series, and are the seeder anchors. Amounts are integer IDR minor units.
 */
export const DEMO_DEALS: readonly TDemoDeal[] = [
	{
		quotationCode: 'DEMO/QT/B36/0001',
		orderCode: 'DEMO/SO/B36/0001',
		title: 'Demo: Instalasi access door lobi (proyek dengan instalasi)',
		kind: 'with_installation',
		base: 2_500_000_000,
		projectCode: 'DEMO/PRJ/B36/0001',
		joins: null,
		line: 'Paket access door + instalasi',
	},
	{
		quotationCode: 'DEMO/QT/B36/0002',
		orderCode: 'DEMO/SO/B36/0002',
		title: 'Demo: Perpanjangan lisensi aplikasi (bergabung ke proyek lobi)',
		kind: 'with_installation',
		base: 300_000_000,
		projectCode: null,
		joins: 'DEMO/PRJ/B36/0001',
		line: 'Perpanjangan lisensi 1 tahun',
	},
	{
		quotationCode: 'DEMO/QT/B36/0003',
		orderCode: 'DEMO/SO/B36/0003',
		title: 'Demo: Pengiriman kartu akses (proyek tanpa instalasi)',
		kind: 'without_installation',
		base: 150_000_000,
		projectCode: 'DEMO/PRJ/B36/0002',
		joins: null,
		line: 'Kartu akses MIFARE (100 pcs)',
	},
];

/** Default checklist per kind (the same stages as the project module's defaults). */
export const DEMO_TASKS: Record<ProjectKind, { title: string; stage: ProjectStage }[]> = {
	with_installation: [
		{ title: 'Survei lokasi & jadwal pekerjaan', stage: 'preparation' },
		{ title: 'Pengiriman barang ke lokasi (surat jalan)', stage: 'delivery' },
		{ title: 'Instalasi perangkat', stage: 'installation' },
		{ title: 'Uji fungsi sistem', stage: 'testing' },
		{ title: 'Training operator', stage: 'training' },
		{ title: 'BAST ditandatangani pelanggan', stage: 'handover' },
	],
	without_installation: [
		{ title: 'Persiapan barang & jadwal pengiriman', stage: 'preparation' },
		{ title: 'Pengiriman barang ke pelanggan (surat jalan)', stage: 'delivery' },
		{ title: 'BAST ditandatangani pelanggan', stage: 'handover' },
	],
};

/** VAT (half-up to the sen) and grand total of a demo deal. */
export function demoTotals(base: number): { tax: number; grand: number } {
	const tax = Math.round((base * VAT_BPS) / 10_000);
	return { tax, grand: base + tax };
}
