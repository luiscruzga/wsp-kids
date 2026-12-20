import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    testTimeout: 30000,
    hookTimeout: 60000,
    env: { PGLITE_DIR: 'memory://', AUTH_MODE: 'mock', MOCK_SHOW_CODES: 'true', NODE_ENV: 'test' },
  },
});
