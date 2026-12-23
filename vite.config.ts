import { defineConfig } from 'vite';

// Relative paths, so the finished copy works in any folder of a website.
export default defineConfig({ base: './', build: { chunkSizeWarningLimit: 4000 } });
