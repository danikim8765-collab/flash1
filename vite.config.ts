import { defineConfig } from 'vite';
// Relative base so the build works at https://<user>.github.io/<repo>/ and from any sub-folder.
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 1500, assetsInlineLimit: 2048, rolldownOptions: { input: ['index.html', 'admin.html'] } },
  server: { host: '127.0.0.1', hmr: false },
});
