/**
 * Field builders for the response schemas published in `/docs`.
 *
 * @remarks
 * A response schema is checked against the service's return type with
 * `AssertDoc<DocFits<…>>` (see `openapi.ts`), in both directions. These
 * builders therefore keep the TypeScript type exactly as the service returns
 * it (`string`, `number`) and add the documentation through JSON Schema
 * metadata: a `text` column holding a status vocabulary is a `string`, not a
 * union, so {@link docEnum} lists the values with `.meta({ enum })` instead of
 * narrowing the type.
 */
import { z } from 'zod';

/** A unix-millisecond datetime column as JSON: `Date` is sent as an ISO 8601 string. */
export const docTimestamp = (description?: string) =>
	z.string().meta({ format: 'date-time' }).describe(description ?? 'ISO 8601 timestamp (UTC)');

/** A business date column (`YYYY-MM-DD`, Asia/Jakarta calendar day). */
export const docDate = (description?: string) =>
	z.string().meta({ format: 'date', pattern: '^\\d{4}-\\d{2}-\\d{2}$' }).describe(description ?? 'Business date, `YYYY-MM-DD` (Asia/Jakarta)');

/** An exact integer amount of IDR minor units (rupiah × 100), never a float (ADR-0002). */
export const docMoney = (description?: string) =>
	z.number().int().describe(description ?? 'Amount in IDR minor units (rupiah × 100)');

/** A `text` column with a closed vocabulary: typed `string`, documented with its values. */
export const docEnum = (values: readonly string[], description?: string) =>
	z.string().meta({ enum: [...values] }).describe(description ?? `One of: ${values.join(', ')}`);

/** An identifier (uuid) of a record. */
export const docId = (description?: string) => z.string().meta({ format: 'uuid' }).describe(description ?? 'Record id (uuid)');

/** A user id (Better Auth ids are opaque strings, not uuids). */
export const docUserId = (description?: string) => z.string().describe(description ?? 'Id of a user');
