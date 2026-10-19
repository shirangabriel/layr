import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { selectionSyncPlugin } from './vite-plugin-selection.ts'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), selectionSyncPlugin()],
})
