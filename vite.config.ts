import { defineConfig } from 'vite';

// Relative base so the build runs from any path: a domain root, a subfolder, or GitHub Pages.
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
});
