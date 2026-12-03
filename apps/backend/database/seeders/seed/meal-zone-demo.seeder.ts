import { and, eq, isNull } from 'drizzle-orm';
import pino from 'pino';
import { drizzleDB } from '../../../drizzle/db';
import { siteAttendances } from '../../../drizzle/schemas/project.schema';
import { isProductionEnv } from '../../../config/providers/env';

const logger = pino({
	timestamp: false,
	formatters: {
		level: (label) => ({ level: label }),
	},
});

/** The demo freelancer's check-ins (`freelance-demo.seeder.ts`). */
const DEMO_NOTE = 'Demo B-45';

/**
 * B-48 step 3 (BP-2): marks the demo freelancer's three verified check-ins on
 * `PRJ-DEMO-001` as out of town, so the project cost card shows a daily meal
 * allowance (3 x the Settings -> Travel out-of-town rate) on a database seeded
 * before the zone existed.
 *
 * @remarks
 * - Dev only; idempotent: only rows still unmarked are touched, so a second
 *   run updates 0 rows. A fresh database already gets the zone from
 *   `freelance-demo.seeder.ts`.
 * - The other demo visits (B-39, M09-18) stay unmarked on purpose: the card
 *   shows them as "not marked" and the correction can be tried on them.
 */
export async function seedMealZoneDemo(): Promise<void> {
	if (isProductionEnv()) return;
	const updated = await drizzleDB
		.update(siteAttendances)
		.set({ mealZone: 'out_of_town', updatedAt: new Date() })
		.where(and(eq(siteAttendances.note, DEMO_NOTE), isNull(siteAttendances.mealZone), isNull(siteAttendances.deletedAt)))
		.returning({ id: siteAttendances.id });
	logger.info({ updated: updated.length }, 'Meal zone demo seeded');
}
