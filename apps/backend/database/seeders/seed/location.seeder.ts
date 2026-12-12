import {
	district,
	province,
	regency,
	village,
} from '@drizzle/schemas/location.schema';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import { DateTime, Duration } from 'luxon';
import pino from 'pino';
// `type: 'file'` embeds each JSON file in the compiled server binary (the
// runtime image has no seeders folder) and resolves to a path Bun.file reads
// lazily: the 7.3 MB of location data is only parsed when it is seeded.
// TypeScript types a .json import as its content; Bun returns the path.
import districtsFile from '../raw/location/districts.json' with { type: 'file' };
import provincesFile from '../raw/location/provinces.json' with { type: 'file' };
import regenciesFile from '../raw/location/regencies.json' with { type: 'file' };
import villagesFile from '../raw/location/villages.json' with { type: 'file' };

const logger = pino({
	timestamp: false,
	formatters: {
		level: (label) => ({ level: label }),
	},
});

const CHUNK_SIZE = 1_000;

type LocationEntry = { code: string; name: string };
type LocationRow = {
	code: string;
	name: string;
	createdAt: Date;
	provinceId?: string;
	regencyId?: string;
	districtId?: string;
};

const RAW_LOCATION_FILES = {
	'provinces.json': provincesFile,
	'regencies.json': regenciesFile,
	'districts.json': districtsFile,
	'villages.json': villagesFile,
} as unknown as Record<string, string>;

async function readRawLocationData(fileName: keyof typeof RAW_LOCATION_FILES): Promise<LocationEntry[]> {
	return Bun.file(RAW_LOCATION_FILES[fileName]!).json();
}

const drizzleName: unique symbol = Symbol.for('drizzle:Name');

type AnyLocationTable =
	typeof province | typeof regency | typeof district | typeof village;

function tableName(table: AnyLocationTable): string {
	return (table as unknown as Record<typeof drizzleName, string>)[drizzleName];
}

async function insertChunked(
	db: BunSQLDatabase,
	table: AnyLocationTable,
	rows: LocationRow[],
): Promise<number> {
	let inserted = 0;
	const tableStart = DateTime.now();
	const name = tableName(table);

	for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
		const chunk = rows.slice(i, i + CHUNK_SIZE);

		// Insert-missing only: an existing code (even one an admin renamed) is
		// left as it is, so the startup seed never rewrites location data.
		const added = await db
			.insert(table)
			.values(chunk)
			.onConflictDoNothing({ target: table.code })
			.returning({ id: table.id });

		inserted += added.length;
		logger.debug(
			{ table: name, checked: Math.min(i + CHUNK_SIZE, rows.length), total: rows.length },
			'Insert progress',
		);
	}

	const duration = Duration.fromObject({
		milliseconds: DateTime.now().diff(tableStart).milliseconds,
	})
		.shiftTo('seconds', 'milliseconds')
		.toHuman();

	logger.info({ table: name, rows: rows.length, inserted, duration }, 'Table seeded');
	return inserted;
}

function requireParentId(
	entry: LocationEntry,
	parentCode: string,
	parentMap: Map<string, string>,
	parentName: string,
): string {
	const parentId = parentMap.get(parentCode);

	if (!parentId) {
		throw new Error(
			`No ${parentName} found for code "${entry.code}" (prefix "${parentCode}")`,
		);
	}

	return parentId;
}

export async function seedProvinces(db: BunSQLDatabase): Promise<number> {
	const data = await readRawLocationData('provinces.json');
	const rows: LocationRow[] = data.map((entry) => ({
		code: entry.code,
		name: entry.name,
		createdAt: new Date(),
	}));

	return insertChunked(db, province, rows);
}

export async function seedRegencies(
	db: BunSQLDatabase,
	provinceIdByCode: Map<string, string>,
): Promise<number> {
	const data = await readRawLocationData('regencies.json');
	const rows: LocationRow[] = data.map((entry) => ({
		code: entry.code,
		name: entry.name,
		createdAt: new Date(),
		provinceId: requireParentId(
			entry,
			entry.code.slice(0, 2),
			provinceIdByCode,
			'province',
		),
	}));

	return insertChunked(db, regency, rows);
}

export async function seedDistricts(
	db: BunSQLDatabase,
	regencyIdByCode: Map<string, string>,
): Promise<number> {
	const data = await readRawLocationData('districts.json');
	const rows: LocationRow[] = data.map((entry) => ({
		code: entry.code,
		name: entry.name,
		createdAt: new Date(),
		regencyId: requireParentId(
			entry,
			entry.code.slice(0, 4),
			regencyIdByCode,
			'regency',
		),
	}));

	return insertChunked(db, district, rows);
}

export async function seedVillages(
	db: BunSQLDatabase,
	districtIdByCode: Map<string, string>,
): Promise<number> {
	const data = await readRawLocationData('villages.json');
	const rows: LocationRow[] = data.map((entry) => ({
		code: entry.code,
		name: entry.name,
		createdAt: new Date(),
		districtId: requireParentId(
			entry,
			entry.code.slice(0, 6),
			districtIdByCode,
			'district',
		),
	}));

	return insertChunked(db, village, rows);
}

/**
 * Seeds the Indonesian administrative tree (province → village).
 *
 * @remarks
 * Insert-missing only, keyed on the official code: a second run inserts
 * nothing and never changes an existing row.
 *
 * @returns rows inserted across the four tables
 */
export async function seedLocations(db: BunSQLDatabase): Promise<number> {
	let inserted = await seedProvinces(db);
	const provinceIdByCode = new Map(
		(
			await db.select({ code: province.code, id: province.id }).from(province)
		).map((row) => [row.code, row.id]),
	);

	inserted += await seedRegencies(db, provinceIdByCode);
	const regencyIdByCode = new Map(
		(await db.select({ code: regency.code, id: regency.id }).from(regency)).map(
			(row) => [row.code, row.id],
		),
	);

	inserted += await seedDistricts(db, regencyIdByCode);
	const districtIdByCode = new Map(
		(
			await db.select({ code: district.code, id: district.id }).from(district)
		).map((row) => [row.code, row.id]),
	);

	inserted += await seedVillages(db, districtIdByCode);
	return inserted;
}
