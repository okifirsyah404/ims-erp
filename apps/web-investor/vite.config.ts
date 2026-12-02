import tailwindcss from '@tailwindcss/vite';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// https://vite.dev/config/
export default defineConfig({
	plugins: [
		tanstackRouter({
			target: 'react',
			autoCodeSplitting: true,
		}),
		tailwindcss(),
		react(),
	],
	resolve: {
		tsconfigPaths: true,
	},
	// 5175: web-admin owns 5173 and web-employee 5174, so all three can run side by side.
	server: { port: 5175 },
	preview: { port: 5175 },
});
