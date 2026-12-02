import type { TProjectSettlementView } from '../contracts/profit-sharing.contract';
import type { TSettlementRow } from '../contracts/profit-sharing.repository.interface';

/** The one project lookup the settlement views need (`ProjectLookupService.getProject`). */
export type TProjectLabelLookup = {
	getProject(id: string): Promise<{ code: string; title: string } | null>;
};

/**
 * Settlement rows with their project code and title, asked once per project
 * from the project module (the investor tables keep only the project id).
 */
export async function toSettlementViews(rows: TSettlementRow[], projects: TProjectLabelLookup): Promise<TProjectSettlementView[]> {
	const ids = [...new Set(rows.flatMap((row) => (row.projectId ? [row.projectId] : [])))];
	const labels = new Map(await Promise.all(ids.map(async (id) => [id, await projects.getProject(id)] as const)));
	return rows.map((row) => {
		const project = row.projectId ? labels.get(row.projectId) : null;
		return { ...row, projectCode: project?.code ?? null, projectTitle: project?.title ?? null };
	});
}
