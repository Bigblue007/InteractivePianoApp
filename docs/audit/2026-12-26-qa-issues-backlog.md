# 🧾 Forenzní QA Matice & Návrh GitHub Issues Backlogu

> **Datum ověření:** 2026-12-26 (read-only kontrola vůči commitu `6847007`)
> **Stav GitHub repozitáře `Bigblue007/InteractivePianoApp`:** `0` otevřených/uzavřených Issues, `0` Pull Requestů.
> **Související dokument:** [2026-12-26-audit-report.md](./2026-12-26-audit-report.md)

---

## 1. Ověření všech 17 nálezů z `docs/QA_ULTIMATE_REPORT.md`

| ID | Původní název | Verdikt | Přesný důkaz v kódu | Doporučení (Varianta C/B vs. A) | Vhodný agent |
|---|---|---|---|---|---|
| **C1** | Memory leak: Orphaned AudioNodes v `SoundFontEngine` | 🔴 **STÁLE EXISTUJE** | [SoundFontEngine.ts](../../src/services/audio/SoundFontEngine.ts#L324-L328) & [L548-L586](../../src/services/audio/SoundFontEngine.ts#L548-L586) — `filter`, `highShelf`, `highPass`, `resonance`, `mixerGain` se nikdy neodpojují. | **Zahodit při výměně enginu** (nebo GH Issue `bug`, `audio` u Varianty A). | Kilo Code (A) / N/A (B, C) |
| **C2** | Memory leak: Race condition v `ended` eventu `SimpleSampler` | 🔴 **STÁLE EXISTUJE** | [SimpleSampler.ts](../../src/services/audio/SimpleSampler.ts#L248-L250) & [L274-L323](../../src/services/audio/SimpleSampler.ts#L274-L323) — plus chybí odpojení `rtGain`/`pedalGain` a `masterGain` v `dispose()`. | **Celý `SimpleSampler` nahradit** (`sfizz` / SpessaSynth / `smplr`). | N/A (B, C) |
| **C3** | Bezpečnost: `sandbox: false` v Electronu | 🔴 **STÁLE EXISTUJE** | [src/main/index.ts](../../src/main/index.ts#L16) (`sandbox: false`). | **Povinný GH Issue** (`security`, `priority:high`) pro Electron (A, C). | Antigravity |
| **C4** | Logická chyba: `clearAll()` volá `setSustain` po `dispose()` | 🔴 **STÁLE EXISTUJE** | [usePianoStore.ts](../../src/stores/usePianoStore.ts#L73-L79). | GH Issue (`bug`, trivial 5 min) u A; vyřeší nový store u B/C. | Kilo Code |
| **C5** | Chybějící error handling v `noteOn()` | 🔴 **STÁLE EXISTUJE** | [usePianoStore.ts](../../src/stores/usePianoStore.ts#L27-L42) — UI aktivuje klávesu i bez načteného zvuku. | GH Issue (`bug`, `ux`) nebo součást nového audio/store kontraktu. | Kilo Code |
| **M1** | `@ts-ignore`, `as any`, `as unknown as` | 🟡 **STÁLE EXISTUJE** | [SoundFontEngine.ts](../../src/services/audio/SoundFontEngine.ts#L116), [L139](../../src/services/audio/SoundFontEngine.ts#L139), [L334](../../src/services/audio/SoundFontEngine.ts#L334), [L450](../../src/services/audio/SoundFontEngine.ts#L450); [MobileNotSupported.tsx](../../src/components/MobileNotSupported/MobileNotSupported.tsx#L12) (+ navíc `N5`). | **Povinný GH Issue** (`tech-debt`, `typing`) + vymáhání ESLintem. | Kilo Code |
| **M2** | `ScoreRenderer`: rekreace VexFlow objektů při každé změně | 🟡 **STÁLE EXISTUJE** | [ScoreRenderer.ts](../../src/services/score/ScoreRenderer.ts#L27-L148) (navíc **basový klíč vykresluje NAD houslovým** v `L54-L55`). | Nahradit čistým VexFlow 5 / OSMD 3 modulem (`feat`, `notation`). | Antigravity |
| **M3** | MIDI: chybí automatický hotplug | 🟡 **STÁLE EXISTUJE** | [MIDIManager.ts](../../src/services/midi/MIDIManager.ts#L165-L171) jen loguje do konzole. | **Povinný GH Issue** (`feat`, `midi`). | Kilo Code (A/C) / Antigravity (B) |
| **M4** | `AudioContextManager.close()` se nikdy nevolá | 🟡 **STÁLE EXISTUJE** | [AudioContextManager.ts](../../src/services/audio/AudioContextManager.ts#L57-L63) — neexistuje `before-quit` hook v `src/main/index.ts`. | GH Issue (`bug`, `lifecycle`). | Kilo Code |
| **M5** | Code smell: `AudioVoice.sourceNode` castován na `AudioBufferSourceNode` | 🟡 **STÁLE EXISTUJE** | [SoundFontEngine.ts](../../src/services/audio/SoundFontEngine.ts#L334), [L450](../../src/services/audio/SoundFontEngine.ts#L450). | Zaniká s refaktoringem audio enginu. | Kilo Code |
| **M6** | Song Editor: destruktivní `importSongs()` | 🟡 **STÁLE EXISTUJE** | [useEditorStore.ts](../../song-editor/src/stores/useEditorStore.ts#L64-L74) (`set({ songs: validSongs })`). | Rozhodnout, zda `song-editor/` integrovat do hlavní aplikace, nebo zrušit. | Kilo Code |
| **L1** | Produkční `console.log` (skutečný počet: **68**) | 🟢 **STÁLE EXISTUJE** | 68 výskytů napříč `src/`. | Nahradit AIDD v1.1 **In-App Loggerem** (`src/utils/logger.ts`). | Kilo Code |
| **L2** | Duplicitní Tonal.js akordová logika | 🟢 **STÁLE EXISTUJE** | [chordUtils.ts](../../src/utils/chordUtils.ts) vs. [ChordDetector.ts](../../src/services/chord/ChordDetector.ts). | Sloučit do jednotného `music-theory` modulu + přidat unit testy. | Kilo Code |
| **L3** | `SoundFontEngine` porušuje SRP (696 řádků, 3 enginy) | 🟢 **STÁLE EXISTUJE** | [SoundFontEngine.ts](../../src/services/audio/SoundFontEngine.ts) (696 řádků). | Rozdělit na čistý `AudioBackend` interface + nezávislé implementace. | Antigravity |
| **L4** | Hardcodované audio konstanty | 🟢 **STÁLE EXISTUJE** | Gainy, filtry, velocity exponent roztroušené v `SoundFontEngine`, `SimpleSampler`, `usePianoStore`. | Nahradit Zod schématem **Sound Presetu**. | Antigravity |
| **L5** | Song Editor bez ErrorBoundary | 🟢 **STÁLE EXISTUJE** | [song-editor/src/App.tsx](../../song-editor/src/App.tsx) (žádný ErrorBoundary v editoru ani v hlavní aplikaci). | Přidat globální React ErrorBoundary + In-App Logger report. | Kilo Code |
| **L6** | `ScoreRenderer` bez `rAF` throttlingu | 🟢 **STÁLE EXISTUJE** | [ScoreRenderer.ts](../../src/services/score/ScoreRenderer.ts) renderuje synchronně na každé volání. | Vyřešit v novém VexFlow 5 / OSMD 3 modulu. | Kilo Code |

---

## 2. Nově objevené nálezy z tohoto auditu (`N1–N7`)

| ID | Závažnost | Nález | Důkaz v kódu | Navrhovaný GH Issue | Vhodný agent |
|---|---|---|---|---|---|
| **N1** | 🔥 **CRITICAL (Security)** | **Path Traversal v IPC:** `read-sample-file` a `list-sample-files` přijímají libovolnou cestu z rendereru bez validace root adresáře. | [src/main/index.ts](../../src/main/index.ts#L45-L64) | `security: restrict IPC file access to allowed resource and userData roots` | Antigravity |
| **N2** | 🔥 **HIGH (DX / Guardrail)** | **Nefunkční ESLint:** `npm run lint` padá s `exit code 2` (`ESLint couldn't find a configuration file`). | [package.json](../../package.json) (`eslint 8.55.0`), žádný `.eslintrc*` ani `eslint.config.*`. | `chore: add ESLint configuration and enforce zero warnings` | Antigravity |
| **N3** | 🔥 **HIGH (Functional)** | **Falešný `SampleLibraryManager`:** Stahování a instalace balíčků je jen `setInterval` mock v RAM; odinstalace nic nemaže z disku. | [SampleLibraryManager.ts](../../src/services/sampleLibrary/SampleLibraryManager.ts#L99-L148) | `feat: implement real sample/soundfont downloader with SHA256 verification and disk storage` | Antigravity |
| **N4** | 🔥 **HIGH (CI & Tests)** | **0 testů & rozbité GitHub Actions:** Chybí `ci.yml`, Vitest i Playwright; [release.yml](../../.github/workflows/release.yml) má Node 18 a publikuje webové `dist/**`. | [release.yml](../../.github/workflows/release.yml), 0 `*.test.*` souborů. | `chore(ci): add GitHub Actions CI pipeline (lint, typecheck, test, build) and fix release workflow` | Antigravity |
| **N5** | 🟡 **MEDIUM (Types)** | **Další 2× `any`** v `SampleManager.tsx` (`catch (err: any)`), které QA report nezachytil. | [SampleManager.tsx](../../src/components/SampleManager/SampleManager.tsx#L38), [L55](../../src/components/SampleManager/SampleManager.tsx#L55). | Sloučit do issue pro M1 (`typing`). | Kilo Code |
| **N6** | 🟡 **MEDIUM (Git / AIDD)** | **Nekonzistentní stav Gitu:** Nezamergovaná větev `desktop/electron-migration`, uncommitted úprava `vercel.json`, untracked `QA_ULTIMATE_REPORT.md`, chybějící `.gitattributes`. | `git status -sb`, `git branch -a`. | `chore(aidd): bootstrap AIDD v1.1 governance, .gitattributes, AGENTS.md, .kilorules and skills` | Antigravity |
| **N7** | 🟢 **LOW (Docs / Audio UX)** | **Zastaralé `ARCHITECTURE.md` / `AGENTS.md` + prohozený basový/houslový klíč v `ScoreRenderer`.** | [ARCHITECTURE.md](../../ARCHITECTURE.md), [AGENTS.md](../../AGENTS.md), [ScoreRenderer.ts](../../src/services/score/ScoreRenderer.ts#L54-L55). | Aktualizovat při Fázi 0 (AIDD setup) a při refaktoru notace. | Kilo Code |
