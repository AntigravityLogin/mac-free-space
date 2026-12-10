import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import electron from 'vite-plugin-electron'
import renderer from 'vite-plugin-electron-renderer'
import path from 'path'

export default defineConfig({
  plugins: [
    react(),
    electron({
      entry: 'src/main/index.ts',
      vite: {
        build: {
          outDir: 'dist-electron/main',
          rollupOptions: {
            external: ['electron', 'fs', 'path', 'os', 'child_process', 'crypto', 'util', 'url', 'electron-updater'],
            output: {
              format: 'cjs',
              entryFileNames: 'index.cjs',
              codeSplitting: false
            }
          }
        }
      }
    }),
    electron({
      entry: 'src/preload/index.ts',
      onstart(options) {
        options.reload()
      },
      vite: {
        build: {
          outDir: 'dist-electron/preload',
          rollupOptions: {
            external: ['electron'],
            output: {
              format: 'cjs',
              entryFileNames: 'index.cjs'
            }
          }
        }
      }
    }),
    renderer()
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src')
    }
  }
})
