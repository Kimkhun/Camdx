import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// For local UI work: WEB_API_TARGET=<url of the running stack> npm run dev
const target = process.env.WEB_API_TARGET;

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: { assetsInlineLimit: 0 },
  server: target ? { proxy: { '/api': { target } } } : {},
});
