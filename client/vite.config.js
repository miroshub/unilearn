import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// vite settings: react support, and in development send /api calls to the express server
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // stop with an error if 5173 is busy instead of quietly moving to 5174
    // 5174 isnt in ALLOWED_ORIGINS so the clerk token would get refused ("Please sign in")
    strictPort: true,
    proxy: {
      '/api': 'http://localhost:3000',
      '/healthz': 'http://localhost:3000',
    },
  },
});
