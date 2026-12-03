import { z } from 'zod';
import { docId, docTimestamp } from '@http/openapi-fields';

/**
 * Response bodies of the location routes (`/locations`) as `/docs` publishes
 * them. The controller checks them against the drizzle row types with
 * `AssertDoc<DocFits<.>>`.
 */

/** Columns every level of the tree shares. */
const base = {
	id: docId(),
	code: z.string().describe('Official administrative code, unique within its level'),
	name: z.string().describe('Name of the area'),
	createdAt: docTimestamp(),
	updatedAt: docTimestamp('When the row last changed').nullable(),
	deletedAt: docTimestamp('Soft-delete stamp. Always null here: deleted rows are never served').nullable(),
};

/** A province (provinsi), the root of the tree. */
export const provinceSchema = z.object(base).meta({ id: 'LocationProvince' }).describe('A province, the top level of the administrative tree');

/** A regency or city (kabupaten/kota). */
export const regencySchema = z
	.object({ ...base, provinceId: docId('Parent province').nullable() })
	.meta({ id: 'LocationRegency' })
	.describe('A regency or city, child of a province');

/** A district (kecamatan). */
export const districtSchema = z
	.object({ ...base, regencyId: docId('Parent regency').nullable() })
	.meta({ id: 'LocationDistrict' })
	.describe('A district, child of a regency');

/** A village (desa/kelurahan). */
export const villageSchema = z
	.object({ ...base, districtId: docId('Parent district').nullable() })
	.meta({ id: 'LocationVillage' })
	.describe('A village, child of a district; the lowest level');
