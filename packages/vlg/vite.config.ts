/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'

// Porta del server partite VLG (src/server). Si puo' spostare se la 8787 e' occupata.
const PORTA = process.env.PORT ?? '8787'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@shared': fileURLToPath(new URL('./src/shared', import.meta.url)),
    },
  },
  server: {
    host: true, // raggiungibile dal telefono sulla stessa rete
    port: 5199,
    strictPort: true,
    proxy: {
      '/api': `http://localhost:${PORTA}`,
      '/ws': { target: `ws://localhost:${PORTA}`, ws: true },
    },
  },
  build: {
    outDir: 'dist/client',
    target: 'es2022',
  },
})
