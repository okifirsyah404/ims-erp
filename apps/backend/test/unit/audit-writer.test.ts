/**
 * P7-1: the mandatory audit path.
 *
 * `recordInTx` writes on the caller's transaction and throws, so a failed
 * audit write aborts the business change and leaves no row behind (OA5 b,
 * UAT 3). `record` stays fire-and-forget. Self-approvals are the ordinary
 * `*.approved` action with `meta.self_approved = true` (OA7 form a).
 *
 * No database: an in-memory unit of work buffers writes and only commits
 * them when the work resolves, which is exactly the rollback contract of
 * `ITransactionRunner`.
 */
import { describe, expect, test } from 'bun:test';
import type { TTx } from '@drizzle/types';
import type { ITransactionRunner } from '@providers/database/transaction-runner';
import { AuditRepository } from '../../src/app/audit/repositories/audit.repository';
import { AuditService, type TAuditEntry } from '../../src/app/audit/services/audit.service';
import type { IAuditRepository } from '../../src/app/audit/contracts/audit.repository.interface';
import { AuditWriter } from '../../src/shared/audit/audit.writer';
import { AuditWriterDouble } from '../helpers/audit-writer-double';
import { runWithRequestContext, setRequestApiKeyId } from '../../src/http/request-context';

const ACTOR = { userId: 'owner-1', email: 'owner@example.com', ip: '10.0.0.1', userAgent: 'bun-test' };

/**
 * In-memory store with transactional semantics: rows written through a
 * transaction handle become visible only when the unit of work resolves.
 */
function makeStore(options: { failAudit?: boolean } = {}) {
	const committed = { business: [] as string[], audit: [] as TAuditEntry[] };
	type FakeTx = { business: string[]; audit: TAuditEntry[] };

	const runner: ITransactionRunner = {
		run: async (work) => {
			const pending: FakeTx = { business: [], audit: [] };
			const result = await work(pending as unknown as TTx);
			committed.business.push(...pending.business);
			committed.audit.push(...pending.audit);
			return result;
		},
	};
	const repository: IAuditRepository = {
		insert: async (entry, tx) => {
			if (options.failAudit) throw new Error('audit store down');
			if (!tx) {
				committed.audit.push(entry);
				return;
			}
			(tx as unknown as FakeTx).audit.push(entry);
		},
		paginate: async () => {
			throw new Error('not used');
		},
	};
	const writer = new AuditWriter(new AuditService(repository));
	return { committed, runner, writer };
}

/** A business change plus its mandatory audit entry in one unit of work. */
async function approveQuotation(
	store: ReturnType<typeof makeStore>,
	quotationId: string,
): Promise<void> {
	await store.runner.run(async (tx) => {
		(tx as unknown as { business: string[] }).business.push(`approved:${quotationId}`);
		await store.writer.recordInTx(
			{
				actor: ACTOR,
				action: 'quotation.approved',
				targetType: 'quotation',
				targetId: quotationId,
				organizationId: 'org-1',
				meta: AuditWriter.selfApproved({ code: 'SPH-0001' }),
			},
			tx,
		);
	});
}

describe('AuditWriter.recordInTx (P7-1, OA5 b)', () => {
	test('commits the audit row together with the business change', async () => {
		const store = makeStore();

		await approveQuotation(store, 'q-1');

		expect(store.committed.business).toEqual(['approved:q-1']);
		expect(store.committed.audit).toHaveLength(1);
		expect(store.committed.audit[0]).toMatchObject({
			actorUserId: 'owner-1',
			actorEmail: 'owner@example.com',
			action: 'quotation.approved',
			targetType: 'quotation',
			targetId: 'q-1',
			organizationId: 'org-1',
			meta: { code: 'SPH-0001', self_approved: true },
			request: { ip: '10.0.0.1', userAgent: 'bun-test' },
		});
	});

	test('a failed audit write throws and the business change rolls back', async () => {
		const store = makeStore({ failAudit: true });

		await expect(approveQuotation(store, 'q-2')).rejects.toThrow('audit store down');

		// UAT 3: nothing survives, neither the approval nor an audit row.
		expect(store.committed.business).toEqual([]);
		expect(store.committed.audit).toEqual([]);
	});
});

describe('AuditService paths', () => {
	test('recordInTx passes the transaction handle to the repository', async () => {
		const seen: Array<TTx | undefined> = [];
		const service = new AuditService({
			insert: async (_entry: TAuditEntry, tx?: TTx) => {
				seen.push(tx);
			},
		} as unknown as IAuditRepository);
		const tx = { marker: 'tx' } as unknown as TTx;

		await service.recordInTx(
			{ actorUserId: 'u', action: 'export.performed', targetType: 'export', targetId: 'customers' },
			tx,
		);

		expect(seen).toEqual([tx]);
	});

	test('record swallows a failed write (optional events stay fire-and-forget)', async () => {
		const service = new AuditService({
			insert: async () => {
				throw new Error('audit store down');
			},
		} as unknown as IAuditRepository);

		await expect(
			service.record({ actorUserId: 'u', action: 'user.deactivated', targetType: 'user', targetId: 'u-2' }),
		).resolves.toBeUndefined();
	});
});

describe('AuditService API key (ADR-0034, BE-5-3)', () => {
	function capture() {
		const rows: TAuditEntry[] = [];
		const service = new AuditService({
			insert: async (entry: TAuditEntry) => {
				rows.push(entry);
			},
		} as unknown as IAuditRepository);
		return { rows, service };
	}
	const entry = { actorUserId: 'u', action: 'export.performed', targetType: 'export', targetId: 'customers' } as const;

	test('an entry written during a key request carries the key id', async () => {
		const { rows, service } = capture();
		await runWithRequestContext({}, async () => {
			setRequestApiKeyId('key-1');
			await service.record({ ...entry });
			await service.recordInTx({ ...entry }, {} as TTx);
		});
		expect(rows.map((row) => row.apiKeyId)).toEqual(['key-1', 'key-1']);
	});

	test('a session request or a worker writes no key id', async () => {
		const { rows, service } = capture();
		await runWithRequestContext({}, () => service.record({ ...entry }));
		await service.record({ ...entry });
		expect(rows.map((row) => row.apiKeyId)).toEqual([null, null]);
	});
});

describe('AuditRepository.insert', () => {
	function fakeDatabase(label: string, calls: string[]) {
		return {
			insert: () => ({
				values: async () => {
					calls.push(label);
				},
			}),
		};
	}

	test('writes on the transaction handle when one is given', async () => {
		const calls: string[] = [];
		const repository = new AuditRepository(fakeDatabase('db', calls) as never);

		await repository.insert(
			{ actorUserId: 'u', action: 'export.performed', targetType: 'export', targetId: 'x' },
			fakeDatabase('tx', calls) as never,
		);
		await repository.insert({
			actorUserId: 'u',
			action: 'export.performed',
			targetType: 'export',
			targetId: 'x',
		});

		expect(calls).toEqual(['tx', 'db']);
	});
});

describe('AuditWriter.selfApproved (OA7 form a)', () => {
	test('adds self_approved without dropping the caller meta', () => {
		expect(AuditWriter.selfApproved({ amount: 150_000_00 })).toEqual({
			amount: 150_000_00,
			self_approved: true,
		});
		expect(AuditWriter.selfApproved()).toEqual({ self_approved: true });
	});
});

describe('AuditWriterDouble (test helper)', () => {
	test('records recordInTx entries and can be told to fail', async () => {
		const double = new AuditWriterDouble();
		const tx = { marker: 'tx' } as unknown as TTx;
		const input = {
			actor: ACTOR,
			action: 'payment.approved' as const,
			targetType: 'payment' as const,
			targetId: 'p-1',
		};

		await double.recordInTx(input, tx);
		expect(double.forAction('payment.approved')).toHaveLength(1);
		expect(double.txEntries[0]?.tx).toBe(tx);

		double.failInTx = new Error('forced');
		await expect(double.recordInTx(input, tx)).rejects.toThrow('forced');
		expect(double.txEntries).toHaveLength(1);
	});
});
