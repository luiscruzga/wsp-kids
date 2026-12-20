// Vercel entrypoint (zero-config Hono): default export of the app.
// The direct `hono` import lets Vercel's framework detection find this entrypoint.
import type { Hono } from 'hono';
import { createApp } from './create-app.js';

const app: Hono<any> = createApp();
export default app;
