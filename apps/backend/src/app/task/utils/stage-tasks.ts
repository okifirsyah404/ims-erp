import type { ProjectKind, ProjectStage } from '@drizzle/schemas/project.schema';

/**
 * Default checklist of a new project, one task per stage of its kind
 * (2026-11-04, DB-3-6). Seeded through `ExportedTaskService.seedStageTasks`
 * when the project is created (ADR-0035, Q10).
 */
export const DEFAULT_STAGE_TASKS: Record<ProjectKind, { title: string; stage: ProjectStage }[]> = {
	with_installation: [
		{ title: 'Survei lokasi & jadwal pekerjaan', stage: 'preparation' },
		{ title: 'Pengiriman barang ke lokasi (surat jalan)', stage: 'delivery' },
		{ title: 'Instalasi perangkat', stage: 'installation' },
		{ title: 'Uji fungsi sistem', stage: 'testing' },
		{ title: 'Training operator', stage: 'training' },
		{ title: 'BAST ditandatangani pelanggan', stage: 'handover' },
	],
	without_installation: [
		{ title: 'Persiapan barang & jadwal pengiriman', stage: 'preparation' },
		{ title: 'Pengiriman barang ke pelanggan (surat jalan)', stage: 'delivery' },
		{ title: 'BAST ditandatangani pelanggan', stage: 'handover' },
	],
};
