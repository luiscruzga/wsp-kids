// Vercel entrypoint (zero-config Hono): default export of the app.
import { createApp } from './create-app.js';

const app = createApp();
export default app;
