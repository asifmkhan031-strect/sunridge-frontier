
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 5173
  },
  build: {
    // Android 9 ships WebView 66; transpile modern syntax (including optional chaining) for it.
    target: 'chrome66',
    cssTarget: 'chrome66',
    outDir: 'dist',
    emptyOutDir: true
  }
});
