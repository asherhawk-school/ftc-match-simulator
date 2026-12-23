import { defineConfig } from 'vitest/config';

// Physics tests simulate many seconds of driving. The long limit keeps a busy computer from failing them.
export default defineConfig({ test: { testTimeout: 300_000, hookTimeout: 60_000 } });
