import { QueryClientProvider } from '@tanstack/react-query';
import { createRouter, RouterProvider } from '@tanstack/react-router';
import { StrictMode } from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';

import { ThemeProvider } from './components/theme-provider';
import { setupI18n } from './i18n';
import { queryClient } from './lib/query-client';
import { routeTree } from './routeTree.gen';

const router = createRouter({ routeTree });

declare module '@tanstack/react-router' {
	interface Register {
		router: typeof router;
	}
}

const rootElement = document.getElementById('root')!;
if (!rootElement.innerHTML) {
	const root = ReactDOM.createRoot(rootElement);
	// i18next forbids `t()` before init resolves; mounting waits for it.
	void setupI18n().then(() => {
		root.render(
			<StrictMode>
				<ThemeProvider defaultTheme='system' storageKey='ui-theme'>
					<QueryClientProvider client={queryClient}>
						<RouterProvider router={router} />
					</QueryClientProvider>
				</ThemeProvider>
			</StrictMode>,
		);
	});
}
