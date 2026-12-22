import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { cadPlugin } from './scripts/packed-cad.mjs'

export default defineConfig({
  base: './',
  plugins: [react(), cadPlugin()],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 750,
    rollupOptions: {
      output: {
        manualChunks: (id) => {
          if (
            /\/scene\/(chipPhysics|coolantDrops|stockContact|collisionMesh|cuttingGeometry)\.[jt]s$/.test(id)
          )
            return 'cutting'
          if (id.includes('node_modules/three/')) return 'three'
          if (id.endsWith('/cad/eugene-flood.json')) return 'flood'
          if (id.includes('smm-cad/')) return id.includes('haas-05-0002') ? 'vise' : 'holders'
        },
      },
    },
  },
})
