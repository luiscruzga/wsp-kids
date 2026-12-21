import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    testTimeout: 30000,
    hookTimeout: 60000,
    // tests never read the developer's .env (it may hold production keys and URLs): dotenv/config loads this
    // missing file instead, and the database URLs are blanked in case they come from the shell
    env: { DOTENV_CONFIG_PATH: '.env.test-none', DATABASE_URL: '', POSTGRES_URL: '', PGLITE_DIR: 'memory://', AUTH_MODE: 'mock', MOCK_SHOW_CODES: 'true', NODE_ENV: 'test' },
  },
});
