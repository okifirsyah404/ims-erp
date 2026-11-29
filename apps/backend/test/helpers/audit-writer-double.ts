import { AuditWriter } from '@shared/audit';
import type { TAuditEntry } from '@app/audit/contracts/audit.repository.interface';
import type { TTx } from '@drizzle/types';

/**
 * No-op audit double for module service tests.
 *
 * @remarks
 * Records every `record()` and `recordInTx()` call so tests can assert audit
 * behavior without a database. `record` stays fire-and-forget (never
 * throws). `recordInTx` keeps the mandatory contract (P7-1): set
 * {@link AuditWriterDouble.failInTx} to make it throw, so a test can prove
 * that the caller's transaction aborts. Entries written in a transaction
 * also land in {@link AuditWriterDouble.txEntries} with the handle they
 * received.
 *
 * ADR-0026 moved the writer to `@shared/audit`, so the double extends the
 * shared class instead of the deleted `inventory-audit.writer` and feeds it a
 * capturing `AuditService` stand-in.
 */
export class AuditWriterDouble extends AuditWriter {
	readonly entries: TAuditEntry[];
	readonly txEntries: Array<{ entry: TAuditEntry; tx: TTx }>;
	/** When set, `recordInTx` throws this error instead of recording. */
	declare failInTx: Error | null;

	constructor() {
		const entries: TAuditEntry[] = [];
		const txEntries: Array<{ entry: TAuditEntry; tx: TTx }> = [];
		const self: { failInTx: Error | null } = { failInTx: null };
		super({
			record: async (entry: TAuditEntry) => {
				entries.push(entry);
			},
			recordInTx: async (entry: TAuditEntry, tx: TTx) => {
				if (self.failInTx) throw self.failInTx;
				entries.push(entry);
				txEntries.push({ entry, tx });
			},
		} as never);
		this.entries = entries;
		this.txEntries = txEntries;
		// `failInTx` is read through `self` so the stand-in sees updates made
		// on the double after construction.
		Object.defineProperty(this, 'failInTx', {
			get: () => self.failInTx,
			set: (value: Error | null) => {
				self.failInTx = value;
			},
		});
	}

	/** Entries for one action, e.g. `item.created`. */
	forAction(action: string): TAuditEntry[] {
		return this.entries.filter((entry) => entry.action === action);
	}
}
