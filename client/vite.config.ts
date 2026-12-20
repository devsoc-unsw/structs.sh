import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import checker from 'vite-plugin-checker';
import { pigment, type PigmentOptions } from '@pigment-css/vite-plugin';
import { structsTheme } from './src/structsThemes';

const pigmentConfig: PigmentOptions = {
  transformLibraries: ['@mui/material'],
  theme: structsTheme,
};

// Pigment 0.0.30 uses native separators in package names but keeps the
// slash before the virtual file. On Windows a missed theme import gives
// MUI an empty object and the debugger crashes while rendering a dialog.
const windowsPigmentImports: Plugin = {
  name: 'windows-pigment-imports',
  enforce: 'pre',
  resolveId(source, importer) {
    if (
      source !== '@pigment-css/react/theme' &&
      source !== '@mui/material-pigment-css/styles.css'
    ) {
      return null;
    }
    return this.resolve(source.replace('/', '\\'), importer, { skipSelf: true });
  },
};

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [
    mode === 'production' && process.platform === 'win32' && windowsPigmentImports,
    ...(mode === 'production' ? [pigment(pigmentConfig)] : []),
    react(),
    checker({ typescript: true }),
  ],
  resolve: {
    tsconfigPaths: true,
  },
  // @yowasp/clang finds its wasm files next to its own script, which
  // pre-bundling would move.
  optimizeDeps: { exclude: ['@yowasp/clang'] },
  worker: { format: 'es' },
  build: { outDir: 'build' },
  server: {
    port: 3000,
    proxy: { '/api': process.env.VITE_CRUMBS_SERVER_URL ?? 'http://127.0.0.1:8080' },
  },
  ...(process.env.VITE_CRUMBS_SERVER_URL
    ? { preview: { proxy: { '/api': process.env.VITE_CRUMBS_SERVER_URL } } }
    : {}),
}));
