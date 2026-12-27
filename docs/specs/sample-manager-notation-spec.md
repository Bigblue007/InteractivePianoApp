# Specifikace: Reálný SF3 Sample Downloader (SHA-256) & Notace (VexFlow 5 / OSMD 3)

- **ID:** `SPEC-sample-manager-notation`
- **Status:** `IMPLEMENTED`
- **Datum archivace:** `2026-12-27`
- **Zdrojový návrh:** [2026-12-27-sample-manager-notation.md](../proposals/2026-12-27-sample-manager-notation.md)
- **Vazby:** GitHub Epic `#10` (sub-issues `#35`–`#43`) | [ADR-0001](../adr/0001-desktop-runtime-and-audio-architecture.md) | [SPEC-core-audio-engine](./core-audio-engine-spec.md) | [SPEC-modern-ui-pixijs](./modern-ui-pixijs-spec.md) | [CONSTRAINTS.md](../CONSTRAINTS.md)

---

## 1. Přehled architektury

### Větev A — Reálný SF3/SF2 Sample Downloader & Správce
- **Electron Main Process (`src/main/samples/`):**
  - `SampleStorageService.ts` — správa `userData/soundfonts/`, Zod-validovaný `manifest.json`, bezpečný `uninstall` přes `resolveSafeRelativePath` + `assertRealPathWithinRoots` + `fs.rm`, a lokální import `.sf3` / `.sf2` / `.sfogg` / `.dls` přes nativní `dialog.showOpenDialog` (renderer nikdy nepředává libovolnou cestu k zápisu).
  - `SampleDownloadService.ts` — stahování výhradně přes `https:` z explicitní doménové bílé listiny (vč. ověření každého HTTP redirectu), `.part` streaming do dočasného souboru, podpora zrušení přes `AbortController`, kontrola `MAX_DOWNLOAD_BYTES` (`512 MB`), `node:crypto` **SHA-256** verifikace, kontrola binární hlavičky (`RIFF/sfbk` / `RIFF/DLS `) a atomický `rename`.
- **Renderer (`src/services/sampleLibrary/`, `src/stores/`, `src/components/SampleManager/`):**
  - `officialSampleCatalog.ts` — katalog spuštěný s ověřeným `MuseScore_General.sf3` (`MIT`, OSUOSL) a zapinovaným reálným SHA-256 (`0` placeholder URL).
  - `soundFontHeaderValidator.ts` — validátor binárních hlaviček (`RIFF/sfbk`, `RIFF/DLS `).
  - `SampleLibraryClient.ts` — IPC klient nad `window.electronAPI.samples` se striktní Zod validací.
  - `samplePresetMapper.ts` — převod `InstalledSamplePack` → `SoundPreset` (`sourceRoot: 'userData'`).
  - `src/stores/useSampleLibraryStore.ts` — registrace dynamických presetů do `useAudioStore` a propojení s `CachedSoundBankLoader.evictCacheEntry()` v `AudioRuntime.ts` (vč. bezpečného fallbacku na `DEFAULT_PRESET_ID` při odinstalaci aktivní banky).
  - `src/components/SampleManager/SampleManager.tsx` — přepsáno na Tailwind v4 (`0× any`), licenční štítky a atribuce, progress + `Zrušit`, lokální import, `Aktivovat` / `Odstranit`.

### Větev B — Modernizace notace (VexFlow 5 & OSMD 3)
- **VexFlow 5 (`vexflow@^5.12.0`, `vexflow/bravura`, MIT):**
  - `src/services/score/midiToStaffMapper.ts` — čisté diatonické mapování MIDI → houslový/basový klíč, tóniny a předznamenání (`#` / `b`), `8va` (`>= MIDI 96`) / `8vb` (`< MIDI 36`), split point (výchozí `C4` = `60`), dirty-check fingerprint.
  - `src/services/score/LiveGrandStaffRenderer.ts` — houslový klíč vždy nahoře, basový vždy dole, `StaveConnector` (`BRACE` + `SINGLE_LEFT` + `SINGLE_RIGHT`), `TextBracket` `8va`/`8vb`, `requestAnimationFrame` throttling, `ResizeObserver`, podpora témat a `dispose()`.
  - `src/components/ScoreView/ScoreView.tsx` — živá dvoj-osnova v `SideDrawer → Akordy`.
- **OpenSheetMusicDisplay 3 (`opensheetmusicdisplay@^3.0.0`, BSD-3-Clause):**
  - `src/services/score/OsmdScoreService.ts` — nativní načítání `.musicxml` / `.xml` / `.mxl` (limit `15 MB`), `osmd.destroy()`, `autoResize`, zoom (`0.5–1.6`), `setLogLevel('warn')`, kurzor (`show`/`hide`/`previous`/`next`/`reset`), extrakce `ScoreCursorSnapshot` (`NotesUnderCursor()`) a Follow / Step-through.
  - `src/stores/useScoreViewerStore.ts` — stav dokumentu, zoomu, kurzoru a Follow režimu.
  - `src/components/MusicXmlViewer/MusicXmlViewer.tsx` — scrollovatelná partitura (`flex-1 min-h-0 overflow-y-auto`), transport kurzoru, zoom (`50–160 %`), `Follow`, import souborů a načtení vestavěné CC0 ukázky `public/scores/demo-prelude-c.musicxml` (`8 908 B`, 8 taktů, C dur, dvouruční).
  - Automatické obnovení naposledy načtené partitury a pozice kurzoru při přepnutí mezi režimy scény.
- **Desktop Shell & Diagnostika:**
  - `StageMode` rozšířen o `'score'` — 4. režim **`Noty`** v `TopHudBar.tsx` / `App.tsx` (split layout: horní `MusicXmlViewer` + spodní `h-[172px]` keyboard-only PixiJS klaviatura bez zničení WebGPU/WebGL kontextu).
  - `DiagnosticsModal.tsx` zobrazuje počet nainstalovaných/importovaných zvukových bank (celkem, `Katalog`, `Import`) v UI i v Markdown exportu.

---

## 2. Klíčové datové kontrakty & Guardrails

- **Sample Library (`src/services/sampleLibrary/schemas/samplePack.schema.ts`):** `SamplePackIdSchema`, `Sha256HexSchema`, `SampleLicenseIdSchema`, `SampleFormatSchema`, `SampleFxProfileSchema`, `SamplePresetTemplateSchema`, `AllowedHttpsDownloadUrlSchema`, `SamplePackCatalogEntrySchema`, `InstalledSamplePackSchema`, `SampleManifestSchema`, `DownloadProgressEventSchema`, `DownloadPackRequestSchema`.
- **IPC (`src/preload/types.d.ts`):** `SamplesAPI` (`listInstalled`, `downloadPack`, `cancelDownload`, `uninstallPack`, `importLocalSoundFont`, `onDownloadProgress`).
- **Notace (`src/services/score/schemas/notation.schema.ts`):** `KeySignatureSchema`, `AccidentalPreferenceSchema`, `GrandStaffOptionsSchema`, `NotationDocumentSchema`, `ScoreCursorSnapshotSchema`, `MAX_MUSICXML_FILE_BYTES = 15 * 1024 * 1024`.
- **Guardrails:** Fail-Fast Zod validace, `sandbox: true` / `contextIsolation: true`, `MAX_DOWNLOAD_BYTES = 512 MB`, `0` placeholder URL, `h-screen w-screen overflow-hidden`, `min-w-0` / `min-h-0 overflow-y-auto`, Z-Index stupnice `0–60`, `0` absolutních cest v dokumentaci.

---

## 3. Odstraněný technický dluh

- Smazány legacy soubory `SampleLibraryManager.ts`, `SamplePackRegistry.ts` a `ScoreRenderer.ts`.
- Odstraněny poslední legacy výjimky **`EX-003`** (`SampleManager.tsx`) a **`EX-004`** (`SampleLibraryManager.ts`) z [CONSTRAINTS.md](../CONSTRAINTS.md) i z `eslint.config.mjs` → **`0` legacy výjimek** v celém projektu.

---

## 4. Ověření & navazující epicy

- **Sub-issues `#35`–`#43`** dokončeny a uzavřeny (`typecheck`, `lint` s `0` varováními, `test` — `41` testovacích souborů / `273` testů, `build` = exit code `0`).
- **Vizuální audit (`ui-layout-guard-protocol`):** ověřeno v Chrome na `1920×1080` a `1280×720` (`scrollWidth <= offsetWidth`, `0` OSMD/React chyb, `DiagnosticsModal` i přepnutí `Noty` ↔ `Volná hra`).
- **Navazující otevřená issues / epicy:** `#44` (oprava pre-existující PixiJS chyby při tvrdém reloadu & `[BindGroup]` varování), `#30` (Jednotná hudební knihovna), `#31` (Chord Inversions), `#32` (MIDI recording & Piano Roll editor), `#11` (OpenRouter AI Coach).
