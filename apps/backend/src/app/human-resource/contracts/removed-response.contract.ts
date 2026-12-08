import { z } from 'zod';

/** `data` of the salary-period and salary-record deletes. */
export const removedSchema = z.object({ removed: z.literal(true) }).describe('Confirms the soft delete');
