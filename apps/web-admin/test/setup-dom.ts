/**
 * Registers a happy-dom window before any test file loads (bunfig `preload`).
 *
 * @remarks
 * Bun runs every test file in one process with one module cache. When a
 * file that renders without a DOM (`data-table.test.tsx`, `renderToString`)
 * ran before the DOM tests, the React modules were already loaded without a
 * `window`, and `account-combobox.test.tsx` never received its query data on
 * the Linux CI runner (ERP-0212, PR #213). Registering the DOM once, first,
 * gives every file the same environment whatever the file order.
 */
import { GlobalRegistrator } from '@happy-dom/global-registrator';

// A real origin like the dev server's: on `about:blank` `location.origin` is
// "null", and `new URL(absolute, "null")` throws (presigned URL helpers).
GlobalRegistrator.register({ url: 'http://localhost:5173/' });
