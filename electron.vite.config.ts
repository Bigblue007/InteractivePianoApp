import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

// Načíst verzi z package.json
const packageJson = JSON.parse(readFileSync('./package.json', 'utf-8'))
const appVersion = packageJson.version

export default defineConfig({
  main: {
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/main/index.ts'),
          nativeAudioWorker: resolve(__dirname, 'src/main/audio/nativeAudioWorker.ts'),
        },
      },
    },
  },
  preload: {
    build: {
      rollupOptions: {
        output: {
          format: 'cjs',
          entryFileNames: '[name].cjs',
        },
      },
    },
  },
  renderer: {
    root: '.',
    build: {
      minify: true,
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'index.html'),
        },
        output: {
          manualChunks(id) {
            const normalizedId = id.replace(/\\/g, '/')
            if (normalizedId.includes('/node_modules/opensheetmusicdisplay/')) {
              return 'vendor-osmd'
            }
            if (normalizedId.includes('/node_modules/vexflow/')) {
              return 'vendor-vexflow'
            }
            return undefined
          },
        },
      },
    },
    define: {
      __APP_VERSION__: JSON.stringify(appVersion),
    },
    plugins: [react(), tailwindcss()],
    assetsInclude: [
      '**/*.mp3',
      '**/*.SF2',
      '**/*.sf2',
      '**/*.sf3',
      '**/*.SF3',
      '**/*.sfogg',
      '**/*.dls',
      '**/*.DLS',
    ],
    server: {
      port: 5178,
    },
  },
})
