import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig({
  base: './', plugins: [react()],
  optimizeDeps: { include:['pptxgenjs','html-to-image'] },
  build: { assetsInlineLimit: 20000000 },
  server: { port: 5173, strictPort: true },
})
