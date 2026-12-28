import { defineConfig } from 'vitest/config';
// Relative base so the build works at https://<user>.github.io/<repo>/ and from any sub-folder.
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 1500, assetsInlineLimit: 2048 },
  server: { host: '127.0.0.1', hmr: false },
  // whole races are driven in the tests, and the computers they run on are sometimes half as quick as usual: the limit is there to catch what hangs
  test: { testTimeout: 30_000 },
});
