/**
 * Demo data of the investor module (M11-4, A-10, IV-7).
 *
 * @remarks
 * Pure data, no database import, so `test/unit/investor-seeder.data.test.ts`
 * can assert it against the schema CHECKs without a connection. The seeder
 * (`investor.seeder.ts`) writes it.
 *
 * - Names are pseudonyms (IV-7), never real people.
 * - Every money movement that is received sits in November 2026, the open
 *   demo month (`accounting-period-demo`), into BANK-BCA.
 * - Codes use a `SEED` series that the numbering service never produces.
 */
import { rupiah } from '@ims-erp/common/money';
import type {
	FundDirection,
	FundSource,
	FundTransactionStatus,
	LoanReturnType,
	ProfitSharingFrequency,
} from '@drizzle/schemas/investor.schema';

export type TDemoFund = {
	code: string;
	direction: FundDirection;
	source: FundSource;
	status: FundTransactionStatus;
	amount: number;
	/** Business date the money moved (received only). */
	effectiveDate?: string;
	/** Business date the investor says it sent the money (requests). */
	transferDate?: string;
	note: string;
};

export type TDemoInvestor = {
	code: string;
	name: string;
	email: string;
	phone: string;
	taxId: string;
	address: string;
	bankName: string;
	bankAccountNumber: string;
	bankAccountHolder: string;
	capital: {
		agreementCode: string;
		startsOn: string;
		funds: TDemoFund[];
	};
	loan?: {
		agreementCode: string;
		signedOn: string;
		principalAmount: number;
		returnType: LoanReturnType;
		returnRateBps: number;
		installmentCount: number;
		firstDueDate: string;
		disbursement: TDemoFund;
	};
	projectFund?: {
		agreementCode: string;
		signedOn: string;
		committedAmount: number;
		marginShareBps: number;
		deposit: TDemoFund;
	};
	/**
	 * ERP-0254: the portal login. `claimed` = an active login with the app
	 * role `investor` linked to the investor (dev-only password, printed by
	 * the seeder); `invited` = a pending `investor` invitation.
	 */
	portal: { kind: 'claimed'; username: string; password: string } | { kind: 'invited' };
};

export const INVESTOR_DEMO = {
	actorEmail: 'aqim.seed@example.com',
	/** Cash/bank account every received deposit lands in. */
	bankCode: 'BANK-BCA',
	/**
	 * ERP-0254: installment 1 of Budi's loan is paid through the real payment
	 * chain on this date (November 2026 is the open demo month; the
	 * installment is due 15 December, paid early).
	 */
	firstInstallmentPaymentDate: '2026-11-30',
	settings: {
		effectiveFrom: '2026-10-01',
		frequency: 'quarterly' as ProfitSharingFrequency,
		/** 30% of the distributable profit to the capital investors (G6). */
		investorShareBps: 3_000,
		/** 20% kept as the company reserve (G8). */
		reserveBps: 2_000,
		/** Rp 50.000.000 kept on the cash/bank ledger (G8, G10). */
		minCashBalance: rupiah(50_000_000),
		note: 'Pengaturan contoh (seed): kuartalan, investor 30%, cadangan 20%, kas minimum Rp 50.000.000.',
	},
	investors: [
		{
			code: 'IVS-SEED-001',
			name: 'Bapak Budi Santoso',
			email: 'budi.santoso.investor@example.com',
			phone: '+6281200000101',
			taxId: '01.234.567.8-901.000',
			address: 'Jl. Contoh Investor No. 1, Bandung',
			bankName: 'BCA',
			bankAccountNumber: '1234567890',
			bankAccountHolder: 'Budi Santoso',
			capital: {
				agreementCode: 'IVA-SEED-001',
				startsOn: '2026-11-04',
				funds: [
					{
						code: 'IVF-SEED-001',
						direction: 'in',
						source: 'initial',
						status: 'received',
						amount: rupiah(500_000_000),
						effectiveDate: '2026-11-04',
						note: 'Modal awal saat Budi didaftarkan (seed).',
					},
					{
						code: 'IVF-SEED-002',
						direction: 'in',
						source: 'portal_request',
						status: 'submitted',
						amount: rupiah(100_000_000),
						transferDate: '2026-11-20',
						note: 'Request tambah modal dari portal, menunggu persetujuan Aqim (seed).',
					},
					{
						code: 'IVF-SEED-003',
						direction: 'out',
						source: 'portal_request',
						status: 'submitted',
						amount: rupiah(25_000_000),
						note: 'Request penarikan modal dari portal, menunggu persetujuan Aqim (seed).',
					},
				],
			},
			loan: {
				agreementCode: 'IVA-SEED-002',
				signedOn: '2026-11-05',
				principalAmount: rupiah(100_000_000),
				returnType: 'percent_per_year',
				returnRateBps: 1_000,
				installmentCount: 12,
				firstDueDate: '2026-12-15',
				disbursement: {
					code: 'IVF-SEED-004',
					direction: 'in',
					source: 'owner_entry',
					status: 'received',
					amount: rupiah(100_000_000),
					effectiveDate: '2026-11-05',
					note: 'Pinjaman Budi diterima (seed).',
				},
			},
			projectFund: {
				agreementCode: 'IVA-SEED-003',
				signedOn: '2026-11-06',
				committedAmount: rupiah(50_000_000),
				marginShareBps: 1_500,
				deposit: {
					code: 'IVF-SEED-005',
					direction: 'in',
					source: 'owner_entry',
					status: 'received',
					amount: rupiah(50_000_000),
					effectiveDate: '2026-11-06',
					note: 'Dana proyek PRJ-DEMO-001 dari Budi diterima (seed).',
				},
			},
			// ERP-0254: Budi already claimed his portal login (dev-only password).
			portal: { kind: 'claimed', username: 'budi_investor', password: 'investor123456' },
		},
		{
			code: 'IVS-SEED-002',
			name: 'Ibu Sari Wulandari',
			email: 'sari.wulandari.investor@example.com',
			phone: '+6281200000102',
			taxId: '02.345.678.9-012.000',
			address: 'Jl. Contoh Investor No. 2, Jakarta',
			bankName: 'Mandiri',
			bankAccountNumber: '9876543210',
			bankAccountHolder: 'Sari Wulandari',
			capital: {
				agreementCode: 'IVA-SEED-004',
				startsOn: '2026-11-10',
				funds: [
					{
						code: 'IVF-SEED-006',
						direction: 'in',
						source: 'initial',
						status: 'received',
						amount: rupiah(250_000_000),
						effectiveDate: '2026-11-10',
						note: 'Modal awal saat Sari didaftarkan (seed).',
					},
				],
			},
			// ERP-0254: Sari's portal invitation is still pending.
			portal: { kind: 'invited' },
		},
	] satisfies TDemoInvestor[] as TDemoInvestor[],
};
