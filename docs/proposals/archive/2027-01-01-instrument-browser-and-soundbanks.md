# Spec Proposal: Zvukové banky (128+ GM / Multi-Preset SF2/SF3) & Instrument Browser

- **ID:** `PROP-20270101-instrument-browser-and-soundbanks`
- **Související Issue:** `#68` (Fáze 2.6 v [ROADMAP.md](../ROADMAP.md))
- **Autor / Iniciátor:** Uživatel & Antigravity
- **Datum návrhu:** 2027-01-01
- **Status:** `IMPLEMENTED` (`2027-01-01` — archivováno do `docs/specs/instrument-browser-and-soundbanks-spec.md`)
- **Interaktivní HTML prototyp UI:** [2027-01-01-instrument-browser.html](../prototypes/2027-01-01-instrument-browser.html)
- **Dotčené moduly:** `scripts/`, `electron-builder.yml`, `.gitignore`, `.github/workflows/release.yml`, `native/harmonia-audio/src/`, `src/main/`, `src/preload/`, `src/services/sampleLibrary/`, `src/services/audio/`, `src/config/`, `src/stores/`, `src/components/InstrumentSelector/`, `src/components/InstrumentBrowser/`, `src/components/SampleManager/`, `src/components/TopHudBar/`, `src/locales/`, `tests/e2e/`

---

## 1. Záměr a Rozsah (Lastenheft / User Requirements)

### 1.1 Problém a Kontext
Po dokončení nativního low-latency audio enginu (`#62`) je v Harmonia Desktop k dispozici kvalitní SF3 banka `MuseScore_General.sf3` (MIT licence, 39,9 MB, 128+ General MIDI nástrojů), avšak současný stav má čtyři výrazné limity:

1. **Legacy `.SF2` jako výchozí banka a neověřená licence:** Aplikace startuje na `public/soundfonts/Piano.SF2` a obsahuje 4 staré `.SF2` soubory (`6,7 MB`), z nichž část nese názvy komerčního hardwaru (`SC88`, `Roland`) bez ověřené volné licence.
2. **Skrytý katalog & pomalé přepnutí na SF3:** `MuseScore_General.sf3` se už dnes v [sf3_loader.rs](../../native/harmonia-audio/src/sf3_loader.rs) dekomprimuje **celá** do RAM na 1 vlákně CPU (~2–3 s), ale [officialSampleCatalog.ts](../../src/services/sampleLibrary/officialSampleCatalog.ts) z ní vystavuje pouze 3 ručně zapsané presety (a lokálně importované `.sf2`/`.sf3` vystavují jen 1 preset `0:0`). Aplikace si navíc nepamatuje poslední zvolený preset, takže po každém startu začíná znovu na `Piano.SF2`.
3. **Neškálovatelné UI pro desítky až stovky nástrojů:** Současný [InstrumentSelector.tsx](../../src/components/InstrumentSelector/InstrumentSelector.tsx) je prostý `DropdownSelect` bez vyhledávání, kategorií, oblíbených a rozlišení původu zvuku. [SampleManager.tsx](../../src/components/SampleManager/SampleManager.tsx) navíc pod kartou banky vykresluje plochý `<ul>` seznam všech presetů, který by se při 128+ nástrojích vizuálně rozpadl.
4. **Chybějící jasná příprava na více typů zdrojů:** Uživatel potřebuje na první pohled odlišit původ zvuku (`SF3`, `SF2`, `Synth`, `Layered`) s čistou architektonickou cestou pro budoucí `SFZ` (`#64`) a případné externí pluginy.

### 1.2 Klíčové požadavky (Must-Have)
- [ ] **Výchozí přibalená banka `MuseScore_General.sf3` (Varianta 1 — mimo Git):**
  - Soubor `public/soundfonts/MuseScore_General.sf3` je vyloučen z Gitu (`.gitignore`) a spravován deterministickým skriptem `scripts/sync-default-soundbank.mjs` s přísnou **SHA-256** verifikací (`5b85b6c2c61d10b2b91cddd41efcce7b25cd31c8271d511c73afafbef20b6fa3`) a whitelistovanou HTTPS URL (`ftp.osuosl.org`).
  - `electron-builder.yml` a `.github/workflows/release.yml` přibalí `MuseScore_General.sf3` do `resources/soundfonts/` ve Windows NSIS i Linux AppImage instalátorech.
  - V prostředích bez stažené `.sf3` banky (např. headless CI / web E2E mód) aplikace automaticky a bez chyby startuje na interním `Acoustic Piano (Synth)`.
- [ ] **Kompletní odstranění legacy `.SF2` & zachování `Synth` + `Layered`:**
  - Smazání všech 4 legacy souborů z repozitáře (`Piano.SF2`, `SC88 E.Piano.SF2`, `Organ_B3.SF2`, `Roland Rock Organ.SF2`) a jejich presetů.
  - Zachování všech interních `Synth` enginů (`acoustic-piano`, `fm-epiano`, `warm-pad`) jako instantního 0ms fallbacku i vrstvy pro `Layered`.
  - Aktualizace presetu `Concert Grand + Warm Pad (Layered)` tak, aby používal `MuseScore_General.sf3` (`bank: 0, program: 0`) + `warm-pad` synth (s bezpečným fallbackem, pokud SF3 není dostupné).
- [ ] **Rychlý multi-preset RIFF/SF2/SF3 parser (`phdr`):**
  - Zero-dependency parser v Electron Main procesu (`src/main/samples/soundFontPresetParser.ts`), který čte pouze RIFF strukturu a `pdta/phdr` chunk přes offset seek (**přeskakuje `sdta` audio data** → čtení < 100 KB, doba < 5 ms na 40 MB souboru).
  - Funguje jednotně pro přibalenou `MuseScore_General.sf3`, katalogové banky i lokálně importované `.sf2`/`.sf3` soubory.
  - Automaticky doplňuje a migruje presety u již existujících záznamů v `userData/soundfonts/manifest.json` (pokud uživatel už dříve stáhl `MuseScore_General.sf3` nebo importoval lokální SF2/SF3, po aktualizaci okamžitě uvidí všechny její nástroje).
  - Inteligentní mapování General MIDI `bank:program` do přehledných kategorií, výchozích DSP FX profilů a velocity křivek; zachování ručních kurátorovaných popisů/FX profilů pro hlavní klavírní presety (`Concert Grand`, `Electric Piano`, `Warm Strings`).
- [ ] **Zrychlení startu a přepínání SF3:**
  - Paralelní dekódování Ogg Vorbis samplů v [sf3_loader.rs](../../native/harmonia-audio/src/sf3_loader.rs) pomocí čistého `std::thread::scope` (**0 nových Rust závislostí**) se zachováním deterministického pořadí `shdr` záznamů.
  - Perzistence posledního zvoleného `activePresetId`, oblíbených (`favoritePresetIds`) a naposledy použitých (`recentPresetIds`) v `localStorage` přes Zod v4 schéma (`harmonia:instrument-preferences:v1`).
  - Neblokující background pre-warm výchozí / naposledy použité SF3 banky po startu Electron okna (`audio-native:prewarm-soundfont` přes `UtilityProcess`), aby při prvním úhozu už byla banka dekódována v `SoundFontCache`.
  - Zachování jednotné `-20 dBFS` RMS normalizace napříč všemi nově zpřístupněnými nástroji (s ochranou proti tichým/bicím presetům při kalibraci).
- [ ] **Škálovatelný Instrument Browser UI (schválený Návrh 1):**
  - **HUD Instrument Pill** v `TopHudBar`: kompaktní tlačítko s Source Badge (`SF3` / `SF2` / `Synth` / `Layered`), názvem aktivního nástroje, indikátorem načítání, rychlou hvězdičkou `★` a šipkou pro **Quick Favorites & Recent Popover** (Oblíbené `★`, Naposledy použité max. 5, tlačítko `Procházet všechny nástroje… (Ctrl+K)` a `Spravovat zvukové banky…`).
  - **Instrument Browser Modal** (`React.lazy`, zkratka `Ctrl+K`, `z-50` nad backdropem `z-40`):
    - Horní lišta: fulltextové vyhledávání (název, GM číslo `000`–`127`, banka) + filtr zdroje (`Vše`, `SF3 / SF2`, `Synth`, `Layered`, neaktivní náhled `SFZ` pro `#64`).
    - Levý sloupec: kategorie s živými počty (`Vše`, `★ Oblíbené`, `Akustická piana`, `Elektrická piana`, `Varhany`, `Kytary & Harfa`, `Smyčce & Orchestr`, `Dechy`, `Baskytary`, `Synthy & Pady`, `Bicí & Perkuse`, `Vrstvené`, `Ostatní`) + filtr banky.
    - Pravý seznam: přehledné řádky s názvem, `GM Bank:Prog` / názvem banky, **Source Badge**, tlačítkem **`▶` Audition** (krátké přehrání C-dur triády / referenčního tónu) a **`★` Oblíbené**.
    - Plná klávesnicová navigace (`↑`/`↓`, `Enter`, `S` pro hvězdičku, `Esc`) a respekt k `StageFocusGuard` (QWERTY pozastaveno v modálu, **MIDI klaviatura hraje živě** pro okamžité testování vybraného zvuku).
  - **Zjednodušený `SampleManager` v `Settings → Audio`:** Karta banky místo plochého seznamu 128 presetů zobrazuje stavový badge (vč. `Výchozí banka` pro přibalenou `MuseScore_General.sf3`), počet nástrojů (CLDR plurál) a akci **`Otevřít v prohlížeči nástrojů`**.
- [ ] **Plná lokalizace (`cs`/`en`) & WCAG 2.1 AA:**
  - Nulový výskyt hardcoded UI textů, nové klíče + CLDR plurály v obou slovnících (`localeParity.test.ts` zelený).
  - E2E audit (`pnpm run test:e2e`) v Dark i Light režimu bez horizontálního overflow a bez WCAG chyb.

### 1.3 Hranice záběru (Out of Scope / Co v této fázi neděláme)
- Podpora SFZ (`sfizz`) — řeší samostatné backlog issue `#64` (zde pouze připravujeme datový typ zdroje `'sfz'` a UI badge pro snadné budoucí napojení).
- Podpora ASIO (`#65`) ani VST/CLAP hostování.
- Uživatelský editor vlastních multi-layer presetů a AI Sound Designer — součást Epic `#11`.
- Rozšiřování oficiálního online katalogu o další desítky externích bank (architektura i parser na ně ale budou 100% připraveny).

---

## 2. Technické řešení & Datové kontrakty (Pflichtenheft)

### 2.1 Datové struktury & Schémata (Zod v4 / TypeScript)

#### A) Rozšíření `soundPreset.schema.ts`
```typescript
export const SoundPresetCategorySchema = z.enum([
  'piano',
  'epiano',
  'organ',
  'guitar',
  'strings',
  'winds',
  'bass',
  'synth',
  'drums',
  'layered',
  'other',
]);

export const SoundSourceBadgeKindSchema = z.enum([
  'sf3',
  'sf2',
  'sfogg',
  'dls',
  'synth',
  'layered',
  'sfz',
]);

export const SoundPresetMetadataSchema = z.object({
  sourceBadge: SoundSourceBadgeKindSchema,
  packId: z.string().min(1).max(64).optional(),
  packName: z.string().min(1).max(100).optional(),
  gmBank: z.number().int().min(0).max(16383).optional(),
  gmProgram: z.number().int().min(0).max(127).optional(),
  isBundledDefault: z.boolean().optional(),
});
```
`SoundPresetSchema` bude obsahovat rozšířenou `category: SoundPresetCategorySchema` a volitelné pole `metadata?: SoundPresetMetadataSchema` (zpětně kompatibilní pro stávající testy, přičemž všechny výchozí i parsované presety `metadata` povinně vyplňují).

#### B) Parser `phdr` & rozšíření `samplePack.schema.ts`
```typescript
export const ParsedSoundFontPresetSchema = z.object({
  name: z.string().trim().min(1).max(80),
  bank: z.number().int().min(0).max(16383),
  program: z.number().int().min(0).max(127),
});

export const SampleFxProfileSchema = z.enum([
  'concert-hall',
  'epiano',
  'organ',
  'guitar',
  'strings',
  'winds',
  'bass',
  'synth',
  'drums',
  'neutral',
]);

export const SamplePackSourceSchema = z.enum([
  'bundled',
  'catalog',
  'local-import',
]);
```
- `InstalledSamplePackSchema`:
  - `source` rozšířeno na `SamplePackSourceSchema` (`'bundled' | 'catalog' | 'local-import'`).
  - Přidáno pole `sourceRoot: z.enum(['resources', 'userData']).default('userData')`, aby přibalená banka (`resources/soundfonts/MuseScore_General.sf3`) používala naprosto stejný pipeline jako stažené a importované banky.
  - Přidáno `presetDiscoveryVersion: z.number().int().min(1).optional()` pro deterministickou jednorázovou re-indexaci starších záznamů v `manifest.json`, které měly dříve jen 1 nebo 3 presety.

#### C) Perzistence uživatelských preferencí výběru nástrojů (`useAudioStore.ts`)
```typescript
export const INSTRUMENT_PREFERENCES_STORAGE_KEY = 'harmonia:instrument-preferences:v1';

export const InstrumentPreferencesSchema = z.object({
  lastActivePresetId: z.string().min(1).max(64).nullable().default(null),
  favoritePresetIds: z.array(z.string().min(1).max(64)).max(128).default([]),
  recentPresetIds: z.array(z.string().min(1).max(64)).max(10).default([]),
});
```
- Výchozí `favoritePresetIds` při prvním spuštění (když klíč neexistuje): kurátorovaná pětice (`Concert Grand`, `Concert Grand + Warm Pad`, `Electric Piano`, `Drawbar/Rock Organ`, `Warm Strings`), aby uživatel měl okamžitě užitečný Quick Favorites dropdown.
- Fallback při neexistujícím `lastActivePresetId`:
  1. `musescore-general-concert-grand` (pokud je dostupná přibalená nebo stažená `MuseScore_General.sf3`),
  2. jinak první dostupný klavírní preset z nainstalovaných bank,
  3. jinak `acoustic-piano-synth` (vždy dostupný interní Synth).

#### D) IPC kontrakty (`src/main/index.ts`, `src/preload/`)
- `samples:list-installed` — nově vrací sjednocený seznam zahrnující i přibalenou `bundled` banku `MuseScore_General.sf3` (pokud na disku v `resources/soundfonts/` existuje a projde validací hlavičky) + všechny `userData` banky, včetně dynamicky naparsovaných `presets` z `phdr`.
- **Nový IPC kanál `audio-native:prewarm-soundfont`** (`sourceRoot: 'resources' | 'userData'`, `relativePath: SoundFontRelativePathSchema`):
  - Main proces ověří cestu přes `resolveVerifiedSoundFontPath` (stejná ochrana proti path traversal a symlinkům jako `loadPreset`).
  - Pošle nenáročný RPC příkaz `prewarmSoundFont` do `nativeAudioWorker` → Rust `NativeAudioAddon::prewarm_soundfont(path)`, který naplní `SoundFontCache` na pozadí mimo UI i audio vlákno.
- `samples:uninstall-pack`: zamítne odinstalaci `source === 'bundled'` (Fail-Fast chyba, v UI není tlačítko `Odebrat`).

#### E) General MIDI mapování (`src/services/sampleLibrary/gmPresetClassifier.ts`)
- `bank === 128` → kategorie `'drums'`, FX profil `'drums'`, velocity `'linear'`.
- `bank !== 128` podle `program` (`0..127`):
  - `0..3`, `6..7`: `'piano'` (`concert-hall`, `soft` / `linear`)
  - `4..5`: `'epiano'` (`epiano`, `soft`)
  - `16..23`: `'organ'` (`organ`, `hard`)
  - `24..31`, `46`: `'guitar'` (`guitar`, `linear`)
  - `32..39`: `'bass'` (`bass`, `linear`)
  - `40..45`, `47..55`: `'strings'` (`strings`, `linear`)
  - `56..79`: `'winds'` (`winds`, `linear`)
  - `80..103`: `'synth'` (`synth`, `linear`)
  - `8..15`, `104..119`: `'other'` / `'drums'` (`112..119` melodické perkuse → `'drums'` nebo `'other'`)
  - `120..127` (Sound Effects): `'other'` (`neutral`, `linear`)
- Deterministické ID presetu: `${packId}-b${bank}-p${program}` (s výjimkou zachování stabilních ID pro 3 původní kurátorované presety `MuseScore_General.sf3`: `musescore-general-concert-grand`, `musescore-general-electric-piano`, `musescore-general-warm-strings` pro 100 % zpětnou kompatibilitu!).

#### F) Paralelní SF3 dekodér & RMS kalibrace v Rustu (`native/harmonia-audio/`)
1. **[sf3_loader.rs](../../native/harmonia-audio/src/sf3_loader.rs):**
   - Rozdělení dekódování jednotlivých `shdr` Ogg Vorbis bloků přes `std::thread::scope` na `std::thread::available_parallelism()` vláken (clamp `1..8`).
   - Každé vlákno dekóduje svou podmnožinu indexů do `Vec<Result<Vec<i16>, String>>`; hlavní vlákno výsledky seřadí podle původního indexu a poskládá finální PCM `smpl` + `shdr` — výstup je **bitově identický** se sekvenčním dekodérem.
   - Přidání metody `prewarm_soundfont(&mut self, path: String) -> napi::Result<()>` v `lib.rs`, která zavolá `self.soundfont_cache.get_or_load(&path)` mimo audio vlákno.
2. **[engine.rs](../../native/harmonia-audio/src/engine.rs):**
   - V `calibrate_rms_output_gain`: u bicích / ne-klavírních presetů (např. `bank == 128`), kde C4–E4–G4 (`60, 64, 67`) mohou vyvolat tichý nebo krátký perkusivní hit, zachovat bezpečný spodní práh `rms > 0.002` a rozumné clampování `[0.30, 3.50]`, případně fallback `1.0` u prázdných/FX zvuků.
   - Ošetření přepnutí programu v `configure_synth_program`: pro `bank == 128` (GM Percussion) použít v `rustysynth` MIDI kanál `9` (nebo bank 128 dle chování `rustysynth` — ověřit unit testem proti reálnému `MuseScore_General.sf3` při implementaci!).

### 2.2 Zvolené knihovny a závislosti
- **Žádné nové runtime ani dev závislosti** (ani v `package.json`, ani v `Cargo.toml`!):
  - RIFF/SF2/SF3 `phdr` parser: čistý TypeScript (`node:fs/promises` + `DataView`) — ověřená specifikace SoundFont 2.04 (`phdr` = 38 B záznamy).
  - Paralelní SF3 dekódování: Rust standardní knihovna `std::thread::scope` (stabilní od Rust 1.63).
  - Stávající ověřený stack: `zod` `4.6.7` (MIT), `zustand` `5.1.1` (MIT), `react` `19.3.1` (MIT), `lucide-react` `1.96.0` (ISC), `i18next` `27.2.17` (MIT), `rustysynth` + `lewton` (MIT/Apache-2.0).
  - Výchozí zvuková banka: `MuseScore_General.sf3` v0.2.0 (`39 900 972 B`, licence **MIT**, `ftp.osuosl.org`).

### 2.3 Architektonický dopad & Komponenty
- **Build & Packaging:**
  - `scripts/sync-default-soundbank.mjs` + `package.json` skript `sync:soundbanks` (`pnpm run sync:soundbanks` — stáhne a ověří SHA-256 `public/soundfonts/MuseScore_General.sf3`, pokud ještě neexistuje nebo nesedí hash; voláno v `package:win`, `package:linux` a `release.yml`, lokálně 1× pro vývoj).
  - `.gitignore`: přidat `public/soundfonts/MuseScore_General.sf3` a `public/soundfonts/*.part`.
  - Smazat z Gitu: `public/soundfonts/Piano.SF2`, `public/soundfonts/SC88 E.Piano.SF2`, `public/soundfonts/Organ_B3.SF2`, `public/soundfonts/Roland Rock Organ.SF2`.
  - `.github/workflows/release.yml`: přidat krok `pnpm run sync:soundbanks` před `electron-builder` (s GitHub Actions cache podle SHA-256 hashe!).
- **Native Rust (`native/harmonia-audio/src/`):**
  - `sf3_loader.rs`: paralelní dekódování přes `std::thread::scope` + unit test shody výstupu.
  - `engine.rs` / `lib.rs`: `prewarm_soundfont`, ověření kanálu pro `bank == 128` (bicí).
- **Main & Preload (`src/main/`, `src/preload/`):**
  - `src/main/samples/soundFontPresetParser.ts` (+ `.test.ts`): rychlý RIFF `phdr` parser bez čtení `sdta`.
  - `src/main/samples/SampleStorageService.ts`: detekce a expozice přibalené `bundled` banky `MuseScore_General.sf3` + automatické parsování `phdr` při `commitDownloadedPack`, `importLocalSoundFont` a jednorázové migraci `listInstalled()`.
  - `src/main/audio/NativeAudioService.ts` + `nativeAudioWorker.ts` + `src/main/index.ts` + `src/preload/{index.ts,types.d.ts}`: podpora `prewarmSoundFont`.
- **Services & Stores (`src/services/`, `src/stores/`):**
  - `src/services/sampleLibrary/gmPresetClassifier.ts` (+ `.test.ts`): klasifikace GM `bank:program` → kategorie, FX profil, velocity curve, kurátorované přepisy.
  - `src/services/sampleLibrary/samplePresetMapper.ts`: podpora `sourceRoot: 'resources' | 'userData'`, `metadata` (Source Badge, `gmBank`, `gmProgram`, `packName`), generování `Concert Grand + Warm Pad (Layered)` nad dostupným koncertním pianem.
  - `src/config/defaultSoundPresets.ts`: odstranění 4 legacy SF2 presetů; ponechání `acoustic-piano-synth`, `fm-epiano-synth` (a `DEFAULT_FALLBACK_PRESET_ID = 'acoustic-piano-synth'`, `DEFAULT_BUNDLED_PRESET_ID = 'musescore-general-concert-grand'`).
  - `src/stores/useAudioStore.ts`: `favoritePresetIds`, `recentPresetIds`, `lastActivePresetId`, akce `toggleFavoritePreset`, `recordRecentPreset`, perzistence `harmonia:instrument-preferences:v1`.
  - `src/services/audio/AudioRuntime.ts`: výběr počátečního presetu (`lastActivePresetId` → `musescore-general-concert-grand` → `acoustic-piano-synth`), background `prewarmDefaultSoundFont()`, metoda `auditionPreset(presetId)` (krátký C-dur akord 60-64-67 pro tlačítko `▶`).
- **UI (`src/components/`):**
  - `src/components/InstrumentSelector/InstrumentSelector.tsx`: přepracováno na kompaktní **HUD Instrument Pill** (Source Badge + název + rychlá `★` + Quick Favorites & Recent popover).
  - `src/components/InstrumentBrowser/InstrumentBrowserModal.tsx` (+ pomocné moduly `instrumentFilter.ts`, `SourceBadge.tsx`): lazy-loaded modální prohlížeč (`Ctrl+K`), kategorie, bank filtr, source filtr, fulltext, `★`, `▶` audition, klávesnicová navigace, napojení na `StageFocusGuard`.
  - `src/components/SampleManager/SampleManager.tsx`: kompaktní karty bank (počet nástrojů, badge `Výchozí banka`, akce `Otevřít v prohlížeči nástrojů` s předfiltrováním na danou banku).
  - `src/App.tsx`: globální zkratka `Ctrl+K` pro otevření/zavření `InstrumentBrowserModal` (analogicky k `Ctrl+,` pro `SettingsModal`).
- **Lokalizace & E2E (`src/locales/`, `tests/e2e/`):**
  - Nové klíče + CLDR plurály (`presetsCount_one/few/other`, `resultsCount_one/few/other`) v `src/locales/{cs,en}/{hud,modals,music}.json`.
  - Rozšíření `tests/e2e/ui-layout.spec.ts` o stavy **Quick Favorites Popover** a **Instrument Browser Modal** v Dark i Light režimu (WCAG 2.1 AA + `0` overflow).

### 2.4 Dopad na AIDD & Quality Gates
- **`.gitignore`:** Přidání `public/soundfonts/MuseScore_General.sf3` a `public/soundfonts/*.part`, aby 40 MB binárka nikdy nevstoupila do Gitu.
- **CI vs. Release pipeline:**
  - `ci.yml` (`validate` & `e2e`) poběží rychle bez stahování 40 MB souboru — díky čistému Synth fallbacku a syntetickým fixture testům v `soundFontPresetParser.test.ts` (a volitelnému integračnímu testu, pokud soubor lokálně existuje).
  - `release.yml` spustí `pnpm run sync:soundbanks` s cache klíčem dle SHA-256 před `electron-builder`, aby každý vydaný instalátor obsahoval ověřený `MuseScore_General.sf3`.
- **Dokumentace (při `spec_archive`):** Aktualizace `docs/ARCHITECTURE.md`, `docs/specs/README.md`, `docs/specs/sample-manager-notation-spec.md` a `docs/CHANGELOG.md` (`## [Unreleased]`).
- **`CONSTRAINTS.md` Floor:** Bez oslabení; stávající checky (`constraints:check`, `typecheck`, `lint`, `test`, `localeParity`, `check:native`, `build`, `test:e2e`) plně pokrývají změnu.

### 2.5 Open Questions / Body k potvrzení na Gate G2
1. **Klávesová zkratka pro Instrument Browser:** Preferuješ `Ctrl+K` (univerzální command-palette standard) nebo `Ctrl+I` (Instruments)? V prototypu je aktivní `Ctrl+K` (můžeme povolit i obojí nebo jen jednu).
2. **Bicí sady (`Bank 128`, Percussion):** Zobrazovat je v samostatné kategorii `Bicí & Perkuse` (jako v prototypu), nebo je ve výchozím pohledu `Vše` odfiltrovat na konec seznamu, aby nepřekážely při výběru melodických nástrojů?
3. **Karta `MuseScore_General.sf3` v `Settings → Audio`:** Zobrazit ji v `SampleManager` jako přibalenou nemazatelnou kartu s badgem `Výchozí banka · 128+ nástrojů` a tlačítkem `Otevřít v prohlížeči nástrojů` (takto je navrženo v HTML prototypu)?

---

## 3. Ochranné mantinely (Guardrails)

- [ ] **Fail-Fast:** Všechny vstupy (RIFF `phdr` parser, `InstrumentPreferencesSchema`, `SamplePackSchema`, IPC `prewarm-soundfont`) validovány Zod v4 / striktními hranicemi bez tichých polyfillů.
- [ ] **Bezpečnost:** `sync-default-soundbank.mjs` povoluje výhradně `https://ftp.osuosl.org/...` a ověřuje přesný SHA-256 hash; `prewarm-soundfont` prochází `assertRealPathWithinRoots` + `assertAllowedSoundFontExtension`.
- [ ] **UI Layout:** `InstrumentBrowserModal` má `Single-Scroll-Owner` (`min-h-0 overflow-y-auto` uvnitř flex kontejneru), `min-w-0` + `truncate` na všech proměnných textech, Z-index vrstvy `z-40`/`z-50` a `TopHudBar` bez přetékání i na `1280×720` / `1024×768`.
- [ ] **Focus Guard & Live Audition:** `InstrumentBrowserModal` nese `role="dialog" aria-modal="true"` (automaticky pozastaví QWERTY přes `StageFocusGuard`, zatímco MIDI vstup hraje živě bez přerušení).
- [ ] **i18n & Texty:** Všechny nové UI texty, tooltipy, `aria-label` a CLDR plurály doplněny současně do `cs` i `en` a ověřeny `pnpm test -- localeParity`.
- [ ] **Real-Time Rust Audio Guardrails:** Paralelní SF3 dekódování i `prewarm_soundfont` běží **výhradně mimo audio callback vlákno**; žádné `.unwrap()` ani `#[allow(clippy::...)]`.

---

## 4. Kontrolní seznam implementace (Tasklist — Vertical Slices)

- [ ] **Task 1 (`S`, 4 soubory, agent: Antigravity):** Build & asset pipeline — `scripts/sync-default-soundbank.mjs`, `.gitignore`, `package.json`, `.github/workflows/release.yml` + smazání 4 legacy `.SF2` z `public/soundfonts/`.
  - *Verify:* `pnpm run sync:soundbanks && pnpm run constraints:check`
- [ ] **Task 2 (`M`, 3 soubory, agent: Antigravity):** Rust paralelní SF3 dekodér (`std::thread::scope` v `sf3_loader.rs`), `prewarm_soundfont` v `lib.rs` a ověření `bank == 128` (bicí) + RMS kalibrace v `engine.rs`.
  - *Verify:* `pnpm run check:native && pnpm run build:native`
- [ ] **Task 3 (`M`, 4 soubory, agent: Antigravity):** Zero-dependency RIFF/SF2/SF3 `phdr` parser (`src/main/samples/soundFontPresetParser.ts` + testy) a GM klasifikátor (`src/services/sampleLibrary/gmPresetClassifier.ts` + testy).
  - *Verify:* `pnpm test -- soundFontPresetParser gmPresetClassifier`
- [ ] **Task 4 (`M`, 4 soubory, agent: Antigravity):** Rozšíření schémat (`soundPreset.schema.ts`, `samplePack.schema.ts`), `samplePresetMapper.ts`, `defaultSoundPresets.ts` (odstranění legacy SF2, ponechání Synth + Layered nad MuseScore SF3 s fallbackem).
  - *Verify:* `pnpm run typecheck && pnpm test -- soundPreset samplePack samplePresetMapper`
- [ ] **Task 5 (`M`, 5 soubory, agent: Antigravity):** Electron Main & Preload — detekce `bundled` `MuseScore_General.sf3` a auto-discovery `phdr` v `SampleStorageService.ts` (vč. migrace `manifest.json`), `prewarmSoundFont` v `NativeAudioService.ts`, `nativeAudioWorker.ts`, `src/main/index.ts`, `src/preload/`.
  - *Verify:* `pnpm run typecheck && pnpm test -- SampleStorageService SampleDownloadService`
- [ ] **Task 6 (`S`, 3 soubory, agent: Kilo / Antigravity):** Store & Runtime — perzistence `lastActivePresetId`, `favoritePresetIds`, `recentPresetIds` v `useAudioStore.ts`, chytrý výchozí preset + `prewarmDefaultSoundFont()` + `auditionPreset()` v `AudioRuntime.ts`, `useSampleLibraryStore.ts`.
  - *Verify:* `pnpm test -- useAudioStore useSampleLibraryStore AudioRuntime`
- [ ] **Task 7 (`S`, 4 soubory, agent: Kilo):** Lokalizace `cs`/`en` (`hud.json`, `modals.json`, `music.json`) vč. CLDR plurálů a kategorií.
  - *Verify:* `pnpm run typecheck && pnpm test -- localeParity`
- [ ] **Task 8 (`M`, 5 soubory, agent: Antigravity):** Nové UI — `SourceBadge.tsx`, `instrumentFilter.ts` (+ testy), `InstrumentBrowserModal.tsx` (lazy-loaded, `Ctrl+K`, klávesnicová navigace, audition, Favorites), přepracovaný `InstrumentSelector.tsx` (HUD pill + Quick Favorites/Recent popover) a napojení v `App.tsx`.
  - *Verify:* `pnpm run typecheck && pnpm run lint && pnpm test -- instrumentFilter`
- [ ] **Task 9 (`S`, 2 soubory, agent: Kilo):** Redesign karet v `SampleManager.tsx` (kompaktní shrnutí počtu nástrojů, badge `Výchozí banka`, proklik do `InstrumentBrowserModal` s předfiltrovanou bankou).
  - *Verify:* `pnpm run typecheck && pnpm run lint && pnpm test`
- [ ] **Task 10 (`S`, 2 soubory, agent: Antigravity):** Rozšíření E2E WCAG 2.1 AA auditu (`tests/e2e/ui-layout.spec.ts`) o Quick Favorites popover a Instrument Browser Modal (Dark + Light) + kompletní DoD verifikace.
  - *Verify:* `pnpm run constraints:check && pnpm run typecheck && pnpm run lint && pnpm test && pnpm run check:native && pnpm run build && pnpm run test:e2e`
