/**
 * ERP-0333 demo data of the dynamic website catalogue (dev only).
 *
 * @remarks
 * Gives the landing page something real to read from the ERP: category icons,
 * one ERP-only category (to check the catalog filter), published listings
 * with the product-page fields (introduction, features, specification table),
 * four "Unggulan" products and a few units in stock. Fixed values, not faker,
 * so every machine shows the same catalogue. Idempotent: products are
 * anchored on their SKU, listing columns and icons are only written while
 * still empty, so edits made in the ERP survive a re-seed. Photos and
 * datasheets are not seeded (object storage); upload them in the ERP.
 */
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { rupiah } from '@ims-erp/common/money';
import type { TWebsiteSpecRow, WebsiteCategoryIcon } from '@ims-erp/common';
import pino from 'pino';
import { isProductionEnv } from '../../../config/providers/env';
import { drizzleDB } from '../../../drizzle/db';
import { productCategories, productModels, productUnits } from '../../../drizzle/schemas/product.schema';

const logger = pino({ timestamp: false, formatters: { level: (label) => ({ level: label }) } });

/** Icons of the seeded website categories (the landing's former static icons). */
const CATEGORY_ICONS: Readonly<Record<string, WebsiteCategoryIcon>> = {
	'swing-barrier-gate': 'door-open',
	'flap-barrier-gate': 'columns-2',
	'tripod-turnstile': 'rotate-3d',
	'parking-barrier': 'construction',
	'parking-equipment': 'ticket',
	'face-recognition': 'scan-face',
	'rfid-qr-scanner': 'qr-code',
	'access-controllers': 'cpu',
	accessories: 'plug',
};

/** A category that exists only in the ERP, not in the landing's sample data. */
const ERP_ONLY_CATEGORY = {
	slug: 'smart-door-lock',
	name: 'Smart Door Lock',
	shortName: 'Door Locks',
	icon: 'key-round' as WebsiteCategoryIcon,
	sortOrder: 95,
};

type TWebsiteDemoProduct = {
	code: string;
	sku: string;
	name: string;
	categorySlug: string;
	sellingPrice: number;
	purchasePrice: number;
	slug: string;
	specs: string;
	priceMode: 'list' | 'rfq';
	priceCaption: string | null;
	outOfStockMode: 'out' | 'preorder' | 'request';
	leadTimeLabel: string | null;
	applications: string[];
	popularity: number;
	featured: boolean;
	summary: string | null;
	features: string[];
	specTable: TWebsiteSpecRow[];
	/** Units put in stock, so the website shows "Ready stock". */
	serials?: string[];
};

const PRODUCTS: readonly TWebsiteDemoProduct[] = [
	{
		code: 'WEB-0001',
		sku: 'EG-SWG-S200',
		name: 'Swing Barrier S200 Glass',
		categorySlug: 'swing-barrier-gate',
		sellingPrice: rupiah(38_500_000),
		purchasePrice: rupiah(29_000_000),
		slug: 'swing-barrier-s200-glass',
		specs: 'ESG-S200 · 900 mm lane · tempered glass wings',
		priceMode: 'list',
		priceCaption: 'per lane',
		outOfStockMode: 'preorder',
		leadTimeLabel: '3–4 weeks',
		applications: ['Office', 'Residential'],
		popularity: 95,
		featured: true,
		summary:
			'A premium bi-directional swing gate with tempered-glass wings and a silent servo drive, built for corporate lobbies, hotels and high-end residences.',
		features: ['Silent brushless servo drive', 'Anti-tailgating infrared array', 'Fire alarm free-swing release', 'Works with RFID, QR and face readers'],
		specTable: [
			{ label: 'Lane width', value: '900 mm (1,200 mm accessible)' },
			{ label: 'Throughput', value: '30 persons/min' },
			{ label: 'Power', value: '220 V AC, 120 W' },
			{ label: 'Cabinet', value: 'SUS304 brushed stainless steel' },
			{ label: 'MCBF', value: '5 million cycles' },
		],
		serials: ['WEB-S200-0001', 'WEB-S200-0002', 'WEB-S200-0003'],
	},
	{
		code: 'WEB-0002',
		sku: 'EG-SWG-S100',
		name: 'Swing Barrier S100 Acrylic',
		categorySlug: 'swing-barrier-gate',
		sellingPrice: rupiah(24_000_000),
		purchasePrice: rupiah(18_000_000),
		slug: 'swing-barrier-s100-acrylic',
		specs: 'ESG-S100 · 600 mm lane · acrylic wings',
		priceMode: 'list',
		priceCaption: 'per lane',
		outOfStockMode: 'request',
		leadTimeLabel: null,
		applications: ['Office', 'Gym'],
		popularity: 60,
		featured: false,
		summary: 'An entry-level swing gate for offices and gyms where a compact lane is enough.',
		features: ['Brushed DC motor', 'Bi-directional passage', 'Emergency power-off release'],
		specTable: [
			{ label: 'Lane width', value: '600 mm' },
			{ label: 'Throughput', value: '25 persons/min' },
			{ label: 'Power', value: '220 V AC, 80 W' },
		],
	},
	{
		code: 'WEB-0003',
		sku: 'EG-FLP-F150',
		name: 'Flap Barrier F150 Slim',
		categorySlug: 'flap-barrier-gate',
		sellingPrice: rupiah(31_000_000),
		purchasePrice: rupiah(23_500_000),
		slug: 'flap-barrier-f150-slim',
		specs: 'EFB-F150 · 150 mm cabinet · 40 persons/min',
		priceMode: 'list',
		priceCaption: 'per lane',
		outOfStockMode: 'preorder',
		leadTimeLabel: '2–3 weeks',
		applications: ['Office', 'Campus'],
		popularity: 90,
		featured: true,
		summary: 'A slim-cabinet flap barrier for high-traffic entrances where every centimetre of lobby counts.',
		features: ['40 persons/min throughput', 'Soft-touch flap with pinch protection', 'LED direction indicators'],
		specTable: [
			{ label: 'Cabinet width', value: '150 mm' },
			{ label: 'Lane width', value: '550 mm' },
			{ label: 'Throughput', value: '40 persons/min' },
			{ label: 'Power', value: '220 V AC, 100 W' },
		],
		serials: ['WEB-F150-0001', 'WEB-F150-0002'],
	},
	{
		code: 'WEB-0004',
		sku: 'EG-TRP-T30',
		name: 'Tripod Turnstile T30',
		categorySlug: 'tripod-turnstile',
		sellingPrice: rupiah(9_800_000),
		purchasePrice: rupiah(7_000_000),
		slug: 'tripod-turnstile-t30',
		specs: 'ETT-T30 · semi-automatic · drop-arm',
		priceMode: 'list',
		priceCaption: 'per unit',
		outOfStockMode: 'out',
		leadTimeLabel: null,
		applications: ['Gym', 'Campus', 'Stadium'],
		popularity: 70,
		featured: false,
		summary: null,
		features: [],
		specTable: [],
	},
	{
		code: 'WEB-0005',
		sku: 'EG-PRK-B6',
		name: 'Parking Barrier B6',
		categorySlug: 'parking-barrier',
		sellingPrice: rupiah(14_500_000),
		purchasePrice: rupiah(10_500_000),
		slug: 'parking-barrier-b6',
		specs: 'EPB-B6 · 6 m boom · 3 s opening',
		priceMode: 'list',
		priceCaption: 'per unit',
		outOfStockMode: 'preorder',
		leadTimeLabel: '2 weeks',
		applications: ['Parking'],
		popularity: 85,
		featured: true,
		summary: 'A 6-metre straight-boom barrier for car parks, with loop-detector safety and a 3-second opening.',
		features: ['3-second opening', 'Loop detector and photocell safety', 'Manual release on power loss'],
		specTable: [
			{ label: 'Boom length', value: '6 m' },
			{ label: 'Opening time', value: '3 s' },
			{ label: 'Motor', value: '24 V DC brushless' },
		],
		serials: ['WEB-B6-0001'],
	},
	{
		code: 'WEB-0006',
		sku: 'EG-PRK-KIOSK',
		name: 'Parking Payment Kiosk',
		categorySlug: 'parking-equipment',
		sellingPrice: rupiah(0),
		purchasePrice: rupiah(0),
		slug: 'parking-payment-kiosk',
		specs: 'QRIS + card · ticket dispenser · 19" touch',
		priceMode: 'rfq',
		priceCaption: 'project pricing',
		outOfStockMode: 'request',
		leadTimeLabel: null,
		applications: ['Parking'],
		popularity: 50,
		featured: false,
		summary: 'A self-service exit kiosk with QRIS and card payment; priced per project after a site survey.',
		features: ['QRIS and debit/credit card', 'Ticket and receipt printer', 'Remote monitoring'],
		specTable: [
			{ label: 'Display', value: '19" capacitive touch' },
			{ label: 'Payments', value: 'QRIS, debit, credit' },
		],
	},
	{
		code: 'WEB-0007',
		sku: 'EG-FACE-PRO2',
		name: 'Face Recognition Terminal Pro 2',
		categorySlug: 'face-recognition',
		sellingPrice: rupiah(6_750_000),
		purchasePrice: rupiah(4_900_000),
		slug: 'face-recognition-pro-2',
		specs: 'EFR-PRO2 · 50,000 faces · mask detection',
		priceMode: 'list',
		priceCaption: 'per unit',
		outOfStockMode: 'preorder',
		leadTimeLabel: '1–2 weeks',
		applications: ['Office', 'Campus', 'Hospital'],
		popularity: 88,
		featured: true,
		summary: 'A 7-inch face terminal that recognises 50,000 faces in under 0.3 seconds, with mask and liveness detection.',
		features: ['Recognition under 0.3 s', 'Liveness and mask detection', 'Wiegand and RS-485 output', 'Attendance export'],
		specTable: [
			{ label: 'Capacity', value: '50,000 faces' },
			{ label: 'Display', value: '7" IPS touch' },
			{ label: 'Interfaces', value: 'Wiegand, RS-485, TCP/IP' },
			{ label: 'Rating', value: 'IP65' },
		],
		serials: ['WEB-FP2-0001', 'WEB-FP2-0002', 'WEB-FP2-0003', 'WEB-FP2-0004'],
	},
	{
		code: 'WEB-0008',
		sku: 'EG-RFID-R10',
		name: 'RFID & QR Reader R10',
		categorySlug: 'rfid-qr-scanner',
		sellingPrice: rupiah(1_250_000),
		purchasePrice: rupiah(850_000),
		slug: 'rfid-qr-reader-r10',
		specs: 'ERR-R10 · 13.56 MHz + QR · Wiegand',
		priceMode: 'list',
		priceCaption: 'per unit',
		outOfStockMode: 'request',
		leadTimeLabel: null,
		applications: ['Office', 'Residential'],
		popularity: 40,
		featured: false,
		summary: 'A compact reader for Mifare cards and QR codes, for doors and gates.',
		features: ['Mifare and QR in one reader', 'Wiegand 26/34 output'],
		specTable: [
			{ label: 'Frequency', value: '13.56 MHz' },
			{ label: 'Output', value: 'Wiegand 26/34' },
		],
	},
	{
		code: 'WEB-0009',
		sku: 'EG-LOCK-L5',
		name: 'Smart Door Lock L5',
		categorySlug: ERP_ONLY_CATEGORY.slug,
		sellingPrice: rupiah(3_200_000),
		purchasePrice: rupiah(2_300_000),
		slug: 'smart-door-lock-l5',
		specs: 'ESL-L5 · fingerprint, card, PIN, app',
		priceMode: 'list',
		priceCaption: 'per unit',
		outOfStockMode: 'request',
		leadTimeLabel: null,
		applications: ['Residential', 'Office'],
		popularity: 30,
		featured: false,
		summary: 'A mortise smart lock for offices and homes, opened by fingerprint, card, PIN or the mobile app.',
		features: ['Fingerprint, card, PIN and app', 'Low-battery alert', 'Mechanical key override'],
		specTable: [
			{ label: 'Users', value: '100 fingerprints, 100 cards' },
			{ label: 'Battery', value: '4 × AA, about 12 months' },
		],
		serials: ['WEB-L5-0001'],
	},
];

/**
 * Seeds the website catalogue demo (skipped in production).
 *
 * @param warehouseId - Warehouse that holds the demo units in stock; `null` skips the units
 */
export async function seedWebsiteCatalogDemo(warehouseId: string | null): Promise<void> {
	if (isProductionEnv()) return;
	const now = new Date();

	// Category icons, only where none was chosen yet.
	let icons = 0;
	for (const [slug, icon] of Object.entries(CATEGORY_ICONS)) {
		const updated = await drizzleDB
			.update(productCategories)
			.set({ icon, updatedAt: now })
			.where(and(eq(productCategories.slug, slug), isNull(productCategories.icon), isNull(productCategories.deletedAt)))
			.returning({ id: productCategories.id });
		icons += updated.length;
	}

	// The ERP-only category.
	const [hasCategory] = await drizzleDB
		.select({ id: productCategories.id })
		.from(productCategories)
		.where(and(eq(productCategories.slug, ERP_ONLY_CATEGORY.slug), isNull(productCategories.deletedAt)))
		.limit(1);
	if (!hasCategory) {
		await drizzleDB.insert(productCategories).values({ ...ERP_ONLY_CATEGORY, createdAt: now, updatedAt: now });
	}

	const categoryRows = await drizzleDB
		.select({ id: productCategories.id, slug: productCategories.slug })
		.from(productCategories)
		.where(isNull(productCategories.deletedAt));
	const categoryIds = new Map(categoryRows.map((row) => [row.slug, row.id]));

	// Products with their listing.
	const existing = await drizzleDB
		.select({ id: productModels.id, sku: productModels.sku, slug: productModels.slug })
		.from(productModels)
		.where(and(inArray(productModels.sku, PRODUCTS.map((p) => p.sku)), isNull(productModels.deletedAt)));
	const bySku = new Map(existing.map((row) => [row.sku, row]));
	let created = 0;
	let listed = 0;
	for (const seed of PRODUCTS) {
		let row = bySku.get(seed.sku);
		if (!row) {
			const [inserted] = await drizzleDB
				.insert(productModels)
				.values({
					organizationId: null,
					code: seed.code,
					sku: seed.sku,
					name: seed.name,
					productCategoryId: categoryIds.get(seed.categorySlug) ?? null,
					unitLabel: 'unit',
					sellingPrice: seed.sellingPrice,
					purchasePrice: seed.purchasePrice,
					warrantyMonths: 12,
					currencyCode: 'IDR',
					createdAt: now,
					updatedAt: now,
				})
				.returning({ id: productModels.id, sku: productModels.sku, slug: productModels.slug });
			row = inserted!;
			created++;
		}
		// A listing set up (or removed and re-made) in the ERP is left alone.
		if (row.slug) continue;
		await drizzleDB
			.update(productModels)
			.set({
				slug: seed.slug,
				isPublished: true,
				publishedAt: now,
				listingSpecs: seed.specs,
				priceMode: seed.priceMode,
				priceCaption: seed.priceCaption,
				outOfStockMode: seed.outOfStockMode,
				leadTimeLabel: seed.leadTimeLabel,
				applications: seed.applications,
				popularity: seed.popularity,
				websiteSummary: seed.summary,
				websiteFeatures: seed.features,
				websiteSpecs: seed.specTable,
				isFeatured: seed.featured,
				updatedAt: now,
			})
			.where(eq(productModels.id, row.id));
		listed++;
	}

	// Units in stock, anchored on the serial number.
	let units = 0;
	if (warehouseId) {
		const serials = PRODUCTS.flatMap((p) => p.serials ?? []);
		const have = new Set(
			(
				await drizzleDB
					.select({ serialNumber: productUnits.serialNumber })
					.from(productUnits)
					.where(and(inArray(productUnits.serialNumber, serials), isNull(productUnits.deletedAt)))
			).map((row) => row.serialNumber),
		);
		const models = await drizzleDB
			.select({ id: productModels.id, sku: productModels.sku, purchasePrice: productModels.purchasePrice })
			.from(productModels)
			.where(and(inArray(productModels.sku, PRODUCTS.map((p) => p.sku)), isNull(productModels.deletedAt)));
		const modelBySku = new Map(models.map((row) => [row.sku, row]));
		const missing = PRODUCTS.flatMap((seed) => {
			const model = modelBySku.get(seed.sku);
			return model ? (seed.serials ?? []).filter((serial) => !have.has(serial)).map((serialNumber) => ({ model, serialNumber })) : [];
		});
		if (missing.length > 0) {
			await drizzleDB.insert(productUnits).values(
				missing.map(({ model, serialNumber }) => ({
					productModelId: model.id,
					serialNumber,
					status: 'in_stock',
					storageWarehouseId: warehouseId,
					acquiredOn: '2026-11-01',
					supplierWarrantyExpiresOn: '2027-11-01',
					unitCost: model.purchasePrice,
					createdAt: now,
					updatedAt: now,
				})),
			);
		}
		units = missing.length;
	}

	// The seeded door controller (`seedProduct`) gets a listing too, so an existing
	// ERP product with real units shows up on the website.
	const controller = await drizzleDB
		.update(productModels)
		.set({
			slug: 'door-access-controller',
			isPublished: true,
			publishedAt: now,
			listingSpecs: 'Single door · TCP/IP · 12 V DC',
			priceCaption: 'per unit',
			outOfStockMode: 'request',
			applications: ['Office'],
			popularity: 20,
			websiteSummary: 'A single-door access controller with TCP/IP and Wiegand inputs, managed from the Entragate software.',
			websiteFeatures: ['TCP/IP and Wiegand', 'Offline event buffer', 'Exit button and door sensor inputs'],
			websiteSpecs: [
				{ label: 'Doors', value: '1' },
				{ label: 'Power', value: '12 V DC' },
			],
			updatedAt: now,
		})
		.where(and(eq(productModels.sku, 'CTRL-DOOR-01'), isNull(productModels.slug), isNull(productModels.deletedAt)))
		.returning({ id: productModels.id });

	logger.info(
		{ inserted: created + units + (hasCategory ? 0 : 1), products: created, listings: listed + controller.length, units, icons },
		'Website catalogue demo seeded',
	);
}
