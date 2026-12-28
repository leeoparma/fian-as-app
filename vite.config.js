import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig({
  plugins: [react()],
  build: { rollupOptions: { output: {
    // .mjs sai como .js: módulo servido com tipo errado é recusado pelo navegador
    assetFileNames: a => /\.mjs$/.test(a.name || '') ? 'assets/[name]-[hash].js' : 'assets/[name]-[hash][extname]',
  } } },
})
