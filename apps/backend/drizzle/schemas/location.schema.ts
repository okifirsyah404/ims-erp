import {
	unixTimestamp,
	unixTimestampNullable,
} from '@drizzle/datatypes/unix-timestamp';
import { defineRelationsPart, sql } from 'drizzle-orm';
import {
	check,
	geometry,
	index,
	numeric,
	pgSchema,
	text,
	uniqueIndex,
	uuid,
	varchar,
} from 'drizzle-orm/pg-core';

export const locationSchema = pgSchema('location');

export const province = locationSchema.table(
	'provinces',
	{
		id: uuid('id')
			.primaryKey()
			.default(sql`uuidv7()`),
		code: varchar('code', { length: 20 }).notNull().unique(),
		name: text('name').notNull(),
		createdAt: unixTimestamp('created_at').notNull(),
		updatedAt: unixTimestampNullable('updated_at').$onUpdate(() => new Date()),
		deletedAt: unixTimestampNullable('deleted_at'),
	},
	(table) => [
		index('province_name_idx').on(table.name),
		uniqueIndex('province_code_idx').on(table.code),
	],
);

export const regency = locationSchema.table(
	'regencies',
	{
		id: uuid('id')
			.primaryKey()
			.default(sql`uuidv7()`),
		code: varchar('code', { length: 20 }).notNull().unique(),
		name: text('name').notNull(),
		createdAt: unixTimestamp('created_at').notNull(),
		updatedAt: unixTimestampNullable('updated_at').$onUpdate(() => new Date()),
		deletedAt: unixTimestampNullable('deleted_at'),
		provinceId: uuid('province_id').references(() => province.id, {
			onDelete: 'cascade',
		}),
	},
	(table) => [
		index('regency_name_idx').on(table.name),
		uniqueIndex('regency_code_idx').on(table.code),
	],
);

export const district = locationSchema.table(
	'districts',
	{
		id: uuid('id')
			.primaryKey()
			.default(sql`uuidv7()`),
		code: varchar('code', { length: 20 }).notNull().unique(),
		name: text('name').notNull(),
		createdAt: unixTimestamp('created_at').notNull(),
		updatedAt: unixTimestampNullable('updated_at').$onUpdate(() => new Date()),
		deletedAt: unixTimestampNullable('deleted_at'),
		regencyId: uuid('regency_id').references(() => regency.id, {
			onDelete: 'cascade',
		}),
	},
	(table) => [
		index('district_name_idx').on(table.name),
		uniqueIndex('district_code_idx').on(table.code),
	],
);

export const village = locationSchema.table(
	'villages',
	{
		id: uuid('id')
			.primaryKey()
			.default(sql`uuidv7()`),
		code: varchar('code', { length: 20 }).notNull().unique(),
		name: text('name').notNull(),
		createdAt: unixTimestamp('created_at').notNull(),
		updatedAt: unixTimestampNullable('updated_at').$onUpdate(() => new Date()),
		deletedAt: unixTimestampNullable('deleted_at'),
		districtId: uuid('district_id').references(() => district.id, {
			onDelete: 'cascade',
		}),
	},
	(table) => [
		index('village_name_idx').on(table.name),
		uniqueIndex('village_code_idx').on(table.code),
	],
);

/** Owner vocabulary for the polymorphic address table. */
export const ADDRESS_OWNER_TYPES = [
	'company',
	'customer_person',
	'customer_company',
	'supplier_person',
	'supplier_company',
	'warehouse',
	'project',
	'employee',
] as const;

export const address = locationSchema.table(
	'addresses',
	{
		id: uuid('id')
			.primaryKey()
			.default(sql`uuidv7()`),
		/** Owning module entity kind; validated by the owning module. */
		ownerType: text('owner_type').notNull(),
		/** Polymorphic owner id; no FK, the owning module resolves it. */
		ownerId: uuid('owner_id').notNull(),
		/** Normalized labels, e.g. `default`, `home`, `site`. */
		tags: text('tags')
			.array()
			.notNull()
			.default(sql`'{}'::text[]`),
		label: varchar('label', { length: 100 }),
		addressLine: text('address_line').notNull(),
		/** Intra-schema reference to `location.villages.id`. */
		villageId: uuid('village_id'),
		postalCode: varchar('postal_code', { length: 10 }),
		contactName: text('contact_name'),
		contactPhone: varchar('contact_phone', { length: 30 }),
		rt: varchar('rt', { length: 8 }),
		rw: varchar('rw', { length: 8 }),
		latitude: numeric('latitude', { precision: 10, scale: 7 }),
		longitude: numeric('longitude', { precision: 10, scale: 7 }),
		/**
		 * PostGIS point written from latitude/longitude in the same statement.
		 *
		 * @remarks
		 * `mode: 'xy'` maps to `{ x: longitude, y: latitude }`. `null` when the
		 * address has no coordinates.
		 */
		point: geometry('point', { type: 'point', mode: 'xy', srid: 4326 }),
		createdAt: unixTimestamp('created_at').notNull(),
		updatedAt: unixTimestampNullable('updated_at').$onUpdate(() => new Date()),
		deletedAt: unixTimestampNullable('deleted_at'),
	},
	(table) => [
		index('address_owner_idx').on(table.ownerType, table.ownerId),
		index('address_village_id_idx').on(table.villageId),
		index('address_tags_idx').using('gin', table.tags),
		index('address_point_idx').using('gist', table.point),
		uniqueIndex('address_default_uidx')
			.on(table.ownerType, table.ownerId)
			.where(sql`'default' = ANY(${table.tags}) AND ${table.deletedAt} IS NULL`),
		check(
			'address_owner_type_check',
			sql`${table.ownerType} IN ('company', 'customer_person', 'customer_company', 'supplier_person', 'supplier_company', 'warehouse', 'project', 'employee')`,
		),
		check(
			'address_latitude_check',
			sql`${table.latitude} IS NULL OR ${table.latitude} BETWEEN -90 AND 90`,
		),
		check(
			'address_longitude_check',
			sql`${table.longitude} IS NULL OR ${table.longitude} BETWEEN -180 AND 180`,
		),
		check(
			'address_coordinates_pair_check',
			sql`(${table.latitude} IS NULL) = (${table.longitude} IS NULL)`,
		),
		check(
			'address_point_srid_check',
			sql`${table.point} IS NULL OR ST_SRID(${table.point}) = 4326`,
		),
	],
);

export const locationRelations = defineRelationsPart(
	{
		province,
		regency,
		district,
		village,
	},
	(r) => ({
		province: {
			regency: r.many.regency({
				from: r.province.id,
				to: r.regency.provinceId,
			}),
		},
		regency: {
			province: r.one.province({
				from: r.regency.provinceId,
				to: r.province.id,
			}),
			district: r.many.district({
				from: r.regency.id,
				to: r.district.regencyId,
			}),
		},
		district: {
			regency: r.one.regency({
				from: r.district.regencyId,
				to: r.regency.id,
			}),
			village: r.many.village({
				from: r.district.id,
				to: r.village.districtId,
			}),
		},
		village: {
			district: r.one.district({
				from: r.village.districtId,
				to: r.district.id,
			}),
		},
	}),
);

export type TProvinceInsert = typeof province.$inferInsert;
export type TProvinceSelect = typeof province.$inferSelect;

export type TRegencyInsert = typeof regency.$inferInsert;
export type TRegencySelect = typeof regency.$inferSelect;

export type TDistrictInsert = typeof district.$inferInsert;
export type TDistrictSelect = typeof district.$inferSelect;

export type TVillageInsert = typeof village.$inferInsert;
export type TVillageSelect = typeof village.$inferSelect;

export type TAddressInsert = typeof address.$inferInsert;
export type TAddressSelect = typeof address.$inferSelect;
