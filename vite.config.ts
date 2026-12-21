import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Two builds from the same source:
//   vite build                 the site: hashed files, the 3D libraries in a chunk of their own
//   vite build --mode single   one script and one stylesheet with nothing left outside them, which
//                              scripts/assemble.ts folds into a single HTML file (npm run single)
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: mode === 'single'
    ? {
      outDir: 'dist-single',
      target: 'es2020',
      cssCodeSplit: false,
      modulePreload: false,
      assetsInlineLimit: 1e8,
      chunkSizeWarningLimit: 4000,
      rollupOptions: { output: { entryFileNames: 'app.js', assetFileNames: 'app.[ext]', codeSplitting: false } },
    }
    : {
      target: 'es2020',
      chunkSizeWarningLimit: 1500,
      rollupOptions: { output: { codeSplitting: { groups: [{ name: 'three', test: /node_modules[\\/](three|@react-three|postprocessing|three-stdlib|n8ao|maath|troika)/ }] } } },
    },
}));
