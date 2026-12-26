# Specifikace: Moderní UI & 60–120 FPS PixiJS v8 Scéna

- **ID:** `SPEC-modern-ui-pixijs`
- **Status:** `IMPLEMENTED`
- **Datum archivace:** `2026-12-26`
- **Zdrojový návrh:** [2026-12-26-modern-ui-pixijs.md](../proposals/2026-12-26-modern-ui-pixijs.md)
- **Vazby:** GitHub Epic `#9` (sub-issues `#20`–`#28`, navazující bugfix `#29`) | [ADR-0001](../adr/0001-desktop-runtime-and-audio-architecture.md) | [SPEC-core-audio-engine](./core-audio-engine-spec.md) | [CONSTRAINTS.md](../CONSTRAINTS.md)

---

## 1. Přehled architektury

Desktopové uživatelské rozhraní Harmonia Desktop (React `19.3.1` + Zustand `5.1.1` + Tailwind CSS `4.3.5` + `lucide-react`) je přísně odděleno od real-time grafické a audio smyčky:

- **Zero-React-Render vrstva & PixiJS v8 scéna (`src/services/visual/`):**
  - `pianoSceneBridge.ts` — izolovaný most bez závislosti na Reactu/PixiJS (`Uint8Array(128)` `noteVelocities` / `autoActiveNotes`, `Float64Array(128)` `noteOnTimestamps`, `freePlayLiveNotes`, pedály `CC64/66/67`, `highlightedNotes`, `waitTargetNotes`, strike/renderStats listenery).
  - `PianoStageApp.ts` + `src/components/PianoStage/PianoStage.tsx` — async `Application.init({ preference: 'webgpu' })` s fallbackem na WebGL2, StrictMode-safe `destroy()`, `ResizeObserver`, pointer glissando a telemetrie FPS / `rendererType`.
  - `layers/KeyboardLayer.ts`, `layers/FallingNotesLayer.ts` (podporuje **Falling Notes** pro skladby/cvičení i **Free Play Rising Notes** pro volnou hru), `layers/ParticleEffectsLayer.ts` (`ParticleContainer` s object poolem `240` částic).
  - `stageLayout.ts`, `keyboardGeometry.ts`, `schemas/visualConfig.schema.ts` (Zod v4).
- **Vstupy & cvičení (`src/services/input/`, `src/services/practice/`):**
  - `qwertyMapper.ts` — mapování přes fyzický `KeyboardEvent.code`, 2 oktávy, posun oktáv, `Space` sustain (`CC64`), ignorování vstupů/modálů, `blur` cleanup.
  - `keyboardRangeAdapter.ts` — adaptace pro rozsahy `25 / 49 / 61 / 88` kláves (`octave-fold` / `highlight-edge`).
  - `schemas/noteSequence.schema.ts`, `midiSongParser.ts` (`spessasynth_core` `BasicMIDI.fromArrayBuffer`, limit `10 MB`, konverze akordových progresí), `playbackEngine.ts` (tempo `0.25–2.0×`, A-B loop, hand filter, **Wait Mode**).
  - `midiRecorder.ts` — `MidiSessionRecorder` s auto-recordem ve Volné hře, záznamem `CC64` sustainu, převodem na `NoteSequence` a exportem do standardního `.mid` (SMF Format 0).
- **Future-ready porty:**
  - `src/services/video/ports/VideoExportPort.ts` (WebCodecs capability detection + Zod config schéma).
  - `src/services/input/ports/AnalogInputProvider.ts` (WebHID / `AnalogSense` port).
- **Stav & Desktop Shell:**
  - Zustand v5 story: `src/stores/useVisualStore.ts`, `src/stores/usePracticeStore.ts`.
  - `src/App.tsx` (`h-screen w-screen overflow-hidden`, Z-Index `0–60`), `src/components/TopHudBar/TopHudBar.tsx`, `src/components/SideDrawer/` (`LibraryTab`, `ChordsTab`, `DspStageTab` vč. Live DSP FX Mixeru, `PaletteEditorTab` **`Moje palety`**).
  - `src/components/DiagnosticsModal/DiagnosticsModal.tsx` rozšířen o telemetrii `Grafika & PixiJS v8` (vč. Markdown exportu).

---

## 2. Vlastní 2 barevné palety (Dark & Light)

Jediným zdrojem globálních stylů je `src/index.css` (`@import "tailwindcss";` + `@theme`):

- **Tmavý režim (`[data-theme="dark"]` — „Konzertní Eben“):** `--h-bg: #111317`, `--h-surface: #181b22`, `--h-elevated: #212530`, `--h-border: #2d3342`, `--h-text: #f2f0eb`, `--h-muted: #9ca3b5`, `--h-brand: #d49b4b`, `--h-rh: #4f8ef7`, `--h-lh: #2ea88a`, `--h-wait: #e5a93b`, `--h-success: #34c78a`, `--h-danger: #e85d63`.
- **Světlý režim (`[data-theme="light"]` — „Slonovina & Papír“):** `--h-bg: #eae6de`, `--h-surface: #f7f4ee`, `--h-elevated: #ffffff`, `--h-border: #dcd6c8`, `--h-text: #1c1e24`, `--h-muted: #5c6270`, `--h-brand: #b06d1a`, `--h-rh: #2463c4`, `--h-lh: #1a7f68`, `--h-wait: #c97a16`, `--h-success: #1b8756`, `--h-danger: #c93842`.
- Další originální páry: `nordic-slate` a `safir-pergamen`; v tabu `Moje palety` je živý editor všech 10 tokenů s WCAG kontrastem a exportem CSS (perzistence v `localStorage` validovaná přes `ThemePreferencesSchema`).

---

## 3. Odstraněný technický dluh

- Smazáno `17` ručních `.css` souborů (CSS bundle klesl z `76.00 kB` na `38.60 kB`).
- Smazána legacy SVG klaviatura `src/components/PianoKeyboard/` a nevyužívaný `src/utils/deviceDetection.ts`.
- Odstraněn zastaralý ESLint override pro `AudioInitButton.tsx` z `eslint.config.mjs`.

---

## 4. Ověření & navazující epicy

- **Sub-issues `#20`–`#28` + bugfix `#29`** dokončeny a uzavřeny (`typecheck`, `lint`, `test` — `28` souborů / `183` testů, `build` = exit code `0`).
- **Navazující otevřené Epicy:** `#30` (Jednotná hudební knihovna), `#31` (Chord Inversions), `#32` (Přepracování UX MIDI recordingu & Piano Roll editor), `#10` (SF3 downloader & VexFlow 5 / OSMD 3), `#11` (OpenRouter AI Coach).
