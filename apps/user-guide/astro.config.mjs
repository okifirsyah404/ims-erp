// @ts-check
import starlight from '@astrojs/starlight';
import { defineConfig } from 'astro/config';

// User guide for Entragate ERP staff (NM-8), one book per role. Written in
// Indonesian: the site is single-language with Indonesian UI strings.
export default defineConfig({
	integrations: [
		starlight({
			title: 'Panduan Entragate ERP',
			locales: {
				root: { label: 'Bahasa Indonesia', lang: 'id' },
			},
			sidebar: [
				{ label: 'Mulai di sini', items: [{ autogenerate: { directory: 'mulai' } }] },
				{ label: 'Pemilik', items: [{ autogenerate: { directory: 'pemilik' } }] },
				{ label: 'Penjualan & Admin kantor', items: [{ autogenerate: { directory: 'penjualan' } }] },
				{ label: 'Pengadaan & Gudang', items: [{ autogenerate: { directory: 'pengadaan-gudang' } }] },
				{ label: 'Proyek & Teknisi', items: [{ autogenerate: { directory: 'proyek' } }] },
				{ label: 'Keuangan & Pajak', items: [{ autogenerate: { directory: 'keuangan' } }] },
				{ label: 'SDM', items: [{ autogenerate: { directory: 'sdm' } }] },
				{ label: 'Portal karyawan', items: [{ autogenerate: { directory: 'portal-karyawan' } }] },
				{ label: 'Portal pelanggan', items: [{ autogenerate: { directory: 'portal-pelanggan' } }] },
				{ label: 'Alur lengkap', items: [{ autogenerate: { directory: 'alur-lengkap' } }] },
			],
		}),
	],
});
