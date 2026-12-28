import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react-swc';
import pkg from './package.json';
import surface from './public-api.json';

// Bundle material-react-table's UI but resolve its dependencies from our manifest.
// This keeps the React 19 virtualizer and private MUI X 7 runtime under our control.
const dependencies = [...Object.keys(pkg.dependencies), ...Object.keys(pkg.peerDependencies)];
export default defineConfig({
  base: './',
  plugins: [react()],
  resolve: { conditions: ['source'] },
  css: { postcss: { plugins: [] } },
  build: {
    target: 'es2021',
    lib: {
      entry: Object.fromEntries(
        Object.entries(surface).map(([entry, spec]) => [
          entry === '.' ? 'index' : entry.slice(2),
          fileURLToPath(new URL(spec.source, import.meta.url)),
        ])
      ),
      formats: ['es'],
    },
    rollupOptions: {
      // The icons barrel uses extensionless ESM re-exports. Resolve it at build time
      // and keep just the referenced icons, sharing the host's React and MUI.
      treeshake: { moduleSideEffects: (id) => !id.includes('/@vesoft-inc/icons/es/') },
      external: (id) =>
        !id.includes('?worker') &&
        !id.endsWith('.css') &&
        dependencies.some((name) => id === name || id.startsWith(`${name}/`)),
      output: {
        entryFileNames: '[name].js',
        chunkFileNames: 'chunks/[name]-[hash].js',
        // MRT imports named controls from MUI X 7 directories that native ESM cannot resolve.
        paths: {
          '@mui/x-date-pickers/DatePicker': '@mui/x-date-pickers',
          '@mui/x-date-pickers/DateTimePicker': '@mui/x-date-pickers',
          '@mui/x-date-pickers/TimePicker': '@mui/x-date-pickers',
        },
        manualChunks(id) {
          // Download-only consumers can discard the entire view, including styled components.
          if (id.endsWith('/console/prepareExecutionPlan.ts')) return 'prepareExecutionPlan';
        },
      },
    },
  },
});
