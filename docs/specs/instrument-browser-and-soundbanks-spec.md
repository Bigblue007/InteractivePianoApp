# Specifikace: Zvukové banky (128+ GM / Multi-Preset SF2/SF3) & Instrument Browser

- **Status:** `IMPLEMENTED` (`2027-01-01`, Issue `#68`, Fáze 2.6)
- **Archivovaný návrh:** [2027-01-01-instrument-browser-and-soundbanks.md](../proposals/archive/2027-01-01-instrument-browser-and-soundbanks.md)
- **Interaktivní HTML prototyp:** [2027-01-01-instrument-browser.html](../proposals/prototypes/2027-01-01-instrument-browser.html)

---

## 1. Výchozí zvuková banka & asset pipeline

- **Výchozí desktop banka:** `MuseScore_General.sf3` (`v0.2.0`, `39 900 972 B`, licence **MIT**, `128+` General MIDI nástrojů + GM bicí sady).
- **Synchronizace mimo Git:** `public/soundfonts/MuseScore_General.sf3` je ignorován v `.gitignore`. Skript `scripts/sync-default-soundbank.mjs` (`pnpm run sync:soundbanks`, v `dev` režimu `--optional`) stahuje soubor výhradně z whitelistovaného hostitele `ftp.osuosl.org` a ověřuje přesnou velikost a **SHA-256** hash. `electron-builder.yml` a `.github/workflows/release.yml` (s `actions/cache` podle SHA-256) jej přibalují do `resources/soundfonts/`.
- **Legacy `.SF2` odstraněny:** Všechny 4 neověřené legacy soubory (`Piano.SF2`, `SC88 E.Piano.SF2`, `Organ_B3.SF2`, `Roland Rock Organ.SF2`) byly odstraněny z repozitáře.
- **Interní `Synth` & `Layered`:** `src/config/defaultSoundPresets.ts` zachovává okamžité 0ms fallback presety (`acoustic-piano-synth`, `fm-epiano-synth`, `synth-piano-warm-pad`) pro headless CI / web E2E / offline režim. `src/services/sampleLibrary/samplePresetMapper.ts` nad dostupnou `MuseScore_General.sf3` automaticky odvozuje vrstvené presety `concert-grand-warm-pad` a `epiano-warm-pad`.

---

## 2. Multi-preset RIFF `phdr` parser & GM klasifikace

- **Zero-dependency parser (`src/main/samples/soundFontPresetParser.ts`):** Čte pouze RIFF strukturu a `pdta/phdr` hlavičky přes offset seek (`fs.promises.open`), přeskakuje `sdta` audio data (< 5 ms na 40 MB `.sf3`). Deduplikuje `(bank, program)` a řadí melodické banky vzestupně, GM bicí (`bank === 128`) na konec.
- **GM klasifikátor (`src/services/sampleLibrary/gmPresetClassifier.ts`):** Mapuje `(bank, program)` do 11 kategorií (`piano`, `epiano`, `organ`, `guitar`, `strings`, `winds`, `bass`, `synth`, `drums`, `layered`, `other`), 10 FX profilů a velocity křivek; zachovává stabilní kurátorovaná ID (`musescore-general-concert-grand`, `musescore-general-electric-piano`, `musescore-general-warm-strings`).
- **Auto-discovery & migrace (`src/main/samples/SampleStorageService.ts`):**
  - Detekuje přibalenou banku `source: 'bundled'`, `sourceRoot: 'resources'` v `resources/soundfonts/` a blokuje její odinstalaci.
  - Automaticky parsuje `phdr` při stažení z katalogu, lokálním importu `.sf2`/`.sf3` i při jednorázové migraci starších záznamů v `manifest.json` (`CURRENT_PRESET_DISCOVERY_VERSION = 2`).

---

## 3. Výkon SF3 & paměťová cache (Rust + Electron IPC)

- **Paralelní SF3 dekodér (`native/harmonia-audio/src/sf3_loader.rs`):** Dekóduje Ogg Vorbis bloky paralelně přes `std::thread::scope` (až 8 vláken, 0 nových crates) se zachováním bitově deterministického pořadí `shdr` záznamů.
- **LRU `SoundFontCache` (`native/harmonia-audio/src/engine.rs`):** Drží v RAM až 4 naposledy použité dekomprimované banky (`MAX_SOUNDFONT_CACHE_ENTRIES = 4`); pro GM bicí (`bank == 128`) směruje MIDI zprávy na kanál `9` a kalibruje `-20 dBFS` RMS pomocí bicích not `[36, 38, 42]`.
- **IPC & pre-warm:** Nové Zod-validované kanály `audio-native:prewarm-soundfont`, `audio-native:list-cached-soundfonts`, `audio-native:evict-cached-soundfont` (s `realpath` validací cest v `src/main/index.ts`). `AudioRuntime` předehřívá výchozí banku na pozadí po startu okna a poskytuje `auditionPreset()`.
- **Perzistence (`src/stores/useAudioStore.ts`):** Klíč `harmonia:instrument-preferences:v1` ukládá `lastActivePresetId`, `favoritePresetIds` a `recentPresetIds` (max. 5) s resetem v `resetAllApplicationSettings()`.

---

## 4. Instrument Browser UI, HUD & `SampleManager`

- **HUD tlačítko & Quick Popover (`src/components/InstrumentSelector/InstrumentSelector.tsx`):** Jednotné kompaktní tlačítko `[ SourceBadge  Název  ▾ ]` v `TopHudBar` (při načítání zobrazuje spinner a `Načítám…`, v tooltipu název banky). Otevírá portálovaný `Quick Favorites & Recent` popover (`data-menu-open="true"`, `StageFocusGuard` kompatibilní) s oblíbenými, naposledy použitými a tlačítkem `Procházet všechny nástroje (N)… Ctrl+K`.
- **Instrument Browser Modal (`src/components/InstrumentBrowser/InstrumentBrowserModal.tsx`):** Lazy-loaded (`React.lazy`, zkratka `Ctrl+K`), fulltextové hledání (název, GM číslo `000`–`127`, banka), 11 kategorií + `★ Oblíbené` s živými počty, filtr banky a zdroje (`SF3/SF2`, `Synth`, `Layered`, plán `SFZ`), bicí řazené na konec v pohledu `Vše`, `▶` Audition, `★` Oblíbené, stavová hláška `Načítám banku…`, klávesnicová navigace (`↑↓`, `Enter`, `S`, `Esc`) a živé MIDI zkoušení.
- **Kompaktní `SampleManager` (`src/components/SampleManager/SampleManager.tsx`):** Zobrazuje počet nástrojů (CLDR plurál), štítky `Výchozí banka` a `V paměti` a proklik `Otevřít v prohlížeči nástrojů →` s předfiltrovanou bankou.
- **Lokalizace & E2E:** 100 % parita `cs`/`en` (`localeParity.test.ts`) + Dark/Light WCAG 2.1 AA Playwright audit v `tests/e2e/ui-layout.spec.ts`.
