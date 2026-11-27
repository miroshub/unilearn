import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// vite settings for development
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // stop if port 5173 is busy because clerk only accepts this port
    strictPort: true,
    proxy: {
      '/api': 'http://localhost:3000',
      '/healthz': 'http://localhost:3000',
    },
  },
});
