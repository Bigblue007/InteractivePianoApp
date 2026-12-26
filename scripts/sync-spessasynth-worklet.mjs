import console from 'node:console'
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const sourcePath = resolve(
  repoRoot,
  'node_modules',
  'spessasynth_lib',
  'dist',
  'spessasynth_processor.min.js',
)
const targetPath = resolve(repoRoot, 'public', 'spessasynth_processor.min.js')

if (!existsSync(sourcePath)) {
  console.error(
    '[sync-spessasynth-worklet] Missing source AudioWorklet processor at node_modules/spessasynth_lib/dist/spessasynth_processor.min.js. Run "pnpm install" first.',
  )
  process.exit(1)
}

mkdirSync(dirname(targetPath), { recursive: true })

if (existsSync(targetPath)) {
  const sourceBytes = readFileSync(sourcePath)
  const targetBytes = readFileSync(targetPath)
  if (sourceBytes.equals(targetBytes)) {
    console.info(
      '[sync-spessasynth-worklet] public/spessasynth_processor.min.js is already up to date.',
    )
    process.exit(0)
  }
}

copyFileSync(sourcePath, targetPath)
console.info(
  '[sync-spessasynth-worklet] Synced node_modules/spessasynth_lib/dist/spessasynth_processor.min.js -> public/spessasynth_processor.min.js.',
)
