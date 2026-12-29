# 🔍 Průběžný Quality Audit — Harmonia Desktop (`v0.7.1`)

> **Datum provedení auditu:** 2026-12-29 | **Analyzovaná verze:** `0.7.1` (po Epic `#8`, `#9`, `#10` a `#45`)
> **Související issue:** `#46` | **Předchozí baseline audit:** [2026-12-26-audit-report.md](./2026-12-26-audit-report.md)
> **Účel:** Komplexní ověření kvality, bezpečnosti, pokrytí testy, velikosti bundlu, výkonu a otevřených problémů před zahájením velkých OpenSpec epiců (`#30`, `#32`, `#11`).

---

## 1. Executive Summary — Posun `v0.5.1` → `v0.7.1`

Od baseline auditu [2026-12-26-audit-report.md](./2026-12-26-audit-report.md) prošel projekt zásadní architektonickou transformací (ADR-0001 **Varianta C+**):

| Dimenze | Baseline `v0.5.1` (`2026-12-26`) | Aktuální stav `v0.7.1` (`2026-12-29`) | Hodnocení |
|---|---|---|---|
| **Porušení `CONSTRAINTS.md` Floor** | `17 + 7` nálezů (vč. Path Traversal, `sandbox: false`, fake stubu) | **`0`** aktivních porušení Floor | ✅ Vyřešeno |
| **Legacy výjimky** | `4` (`EX-001` až `EX-004`) | **`0`** výjimek | ✅ Vyřešeno |
| **TypeScript / ESLint** | ESLint rozbitý (`exit code 2`) | `typecheck` (4× tsconfig) + ESLint 9 (`--max-warnings 0`): **`0` chyb** | ✅ Zelená |
| **Unit & integrační testy (Vitest)** | `0` testů | **`41` testovacích souborů / `273` testů** (`100 % PASS`, `3.79 s`) | ✅ Zelená |
| **E2E layout & WCAG suite** | `0` testů | Playwright Chromium (`5/5 PASS`) + Electron smoke (`1/1 PASS`, `sandbox: true`) | ✅ Zavedeno |
| **Audio Engine** | Ořezané MP3 samply (2,5 s), clicks/pops | **SpessaSynth v4.4** (`48 kHz`, SF3/SF2/SFOGG/DLS) + DSP + SHA-256 downloader | ✅ Modernizováno |
| **UI, Grafika & Notace** | 18 ručních `.css`, SVG klaviatura, rozbitý VexFlow 4 | Tailwind v4 + **PixiJS v8** (60–120 FPS) + **VexFlow 5** + **OSMD 3** | ✅ Modernizováno |

### 5 hlavních nových nálezů tohoto auditu (založena nová GitHub Issues `#48`–`#52`)

1. **`#48` (P1 / Security, `agent:antigravity`):** `read-sample-file` v [src/main/index.ts](../../src/main/index.ts) má povolený celý kořen `userData` (vč. `secrets/openrouter-api-key.bin`), `samples:download-pack` přijímá celý objekt `entry` místo `packId`, existují nepoužívané IPC handlery (`list-sample-files`, `get-resources-path`) a chybí `will-navigate` / `will-attach-webview` a `Content-Security-Policy` v [index.html](../../index.html).
2. **`#49` (P1 / UI & A11y, `agent:antigravity`):** Rozšířená 40stavová Playwright + `axe-core` matice prošla v Dark režimu **`20/20`** i v layoutu **`40/40`**, ale ve Světlém režimu (*Slonovina & Papír*) odhalila **`18/20` selhání** na `serious` `color-contrast` (`< 4.5:1`), která základní E2E sada nezachytila (v Light režimu netestovala záložky `SideDrawer` ani modály).
3. **`#50` (P1 / Security & Deps, `agent:antigravity`):** `pnpm audit` hlásí **`40` zranitelností** (`3 critical, 22 high, 14 moderate, 1 low`). V produkčních `dependencies` je pouze **`1 moderate`** (přes nepoužívaný `electron-updater@^6.8.3`); zbylých **`39`** pochází z `devDependencies` (`vitest@^3.2.4` a `electron-builder@^26.8.1`).
4. **`#51` (P1 / Build & Performance, `agent:antigravity`):** Vstupní renderer chunk `out/renderer/assets/index-CYRu2wkt.js` má **`6 806,43 kB`** (`145 215` řádků) ze dvou důvodů: `electron-vite` má ve výchozím nastavení vypnutou minifikaci (`minify: false`) a těžké notační knihovny `vexflow` (`1 588,9 kB` raw) + `opensheetmusicdisplay` (`1 466,9 kB` raw) jsou importovány staticky při startu aplikace.
5. **`#52` (P2 / Cleanup & Docs, `agent:kilo`):** V repozitáři zůstalo několik prokazatelně mrtvých souborů/typů (`AudioInitButton.tsx`, `AudioManager.tsx`, `useChordLibraryStore.ts`, `src/utils/midi.ts`, `scripts/trim-samples.ps1`) a drobný dokumentační drift (`AGENTS.md` §6–7, `index.html`, `src/config/version.ts`).

### Potvrzený stav již otevřených issues
- **`#44` zvýšeno na `priority:high`:** Kořenová příčina pádu `Cannot read properties of null (reading 'clear')` a `[BindGroup]` varování byla potvrzena v [src/services/visual/PianoStageApp.ts](../../src/services/visual/PianoStageApp.ts) (řádky `142–146` a `322–327`).
- **`#47` (P0/P1 UX bug):** Potvrzeno v [src/services/input/qwertyMapper.ts](../../src/services/input/qwertyMapper.ts) — `IGNORED_TARGET_SELECTOR` blokuje `button`, `select` i `input`, takže fokus po kliknutí myší vypíná QWERTY hru i `Space` sustain.
- **`#33` / `#34`:** Potvrzeno jako hardwarový ghosting/rollover fyzické membránové klávesnice (komentář v `#33`); software cesta nemá limit na 3 noty.

---

## 2. AC #1 — Playwright E2E, Strukturální Layout & WCAG 2.1 AA Audit

### 2.1 Výsledky základní E2E sady (`#45`)

| Testovací projekt | Příkaz | Výsledek | Poznámka |
|---|---|---|---|
| `chromium-renderer` | `pnpm run test:e2e` | **`5 / 5 PASS`** | Na Windows nutno spouštět s `CI=1`, jinak `webServer` `gracefulShutdown: SIGTERM` v [playwright.config.ts](../../playwright.config.ts) po testech visí (řeší `#49`). |
| `electron-smoke` | `pnpm run test:e2e:electron` | **`1 / 1 PASS`** (`801 ms`) | Ověřeno `window.electronAPI`, `isElectron: true`, `getAppDataPath`, `secrets.isAvailable`, `sandbox: true` (`hasRequireGlobal: false`, `hasProcessGlobal: false`), `0` `pageerror`. |

### 2.2 Rozšířená 40stavová matice (`1920×1080` & `1280×720` × `dark`/`light` × 10 pohledů)

Testované pohledy v každé kombinaci rozlišení a tématu:
- 4 záložky `SideDrawer`: `Knihovna`, `Akordy`, `DSP & Scéna`, `Moje palety`
- 4 režimy scény: `Volná hra`, `Falling Notes`, `Cvičení`, `Noty` (vč. načtené OSMD 3 ukázky `demo-prelude-c.musicxml`)
- 2 modály: `DiagnosticsModal`, `SampleManager`

**Výsledky:**
- **Layout & overflow (`scrollWidth <= offsetWidth`, `TopHudBar`, `SideDrawer`):** **`40 / 40 PASS`** (`0` přetečení).
- **Chyby konzole & stránky:** **`0` `console.error`**, **`0` `pageerror`** (pouze očekávaná WebGL/WebGPU info varování ve SwiftShader headless prostředí).
- **WCAG 2.1 AA — Dark režim (*Konzertní Eben*):** **`20 / 20 PASS`** (`0` `critical`, `0` `serious`).
- **WCAG 2.1 AA — Light režim (*Slonovina & Papír*):** **`2 / 20 PASS`, `18 / 20 FAIL` (`serious` `color-contrast` `< 4.5:1`)**

### 2.3 Nalezené kontrastní defekty ve Světlém režimu (Issue `#49`)

| Vzor tříd | Barvy (text na pozadí) | Naměřený kontrast | Požadavek | Zasažené komponenty / pohledy |
|---|---|---|---|---|
| `bg-h-brand text-h-bg` | `#eae6de` na `#b06d1a` | **`3.34 : 1`** | `≥ 4.5 : 1` | `ChordSelector`, `DspStageTab`, `PaletteEditorTab`, `MusicXmlViewer`, `DiagnosticsModal`, `SampleManager` |
| `bg-h-wait text-h-bg` | `#eae6de` na `#c97a16` | **`2.68 : 1`** | `≥ 4.5 : 1` | Aktivní přepínač `Wait Mode` v [TopHudBar.tsx](../../src/components/TopHudBar/TopHudBar.tsx) (režim `Cvičení`) |
| `bg-h-success/20 text-h-success` | `#1b8756` na `#d1e7dd` | **`3.48 : 1`** | `≥ 4.5 : 1` | Odznak `AA OK` v [PaletteEditorTab.tsx](../../src/components/SideDrawer/PaletteEditorTab.tsx) (a obdobný styl v `LibraryTab`) |
| `bg-h-brand/15 text-h-brand` | `#b06d1a` na `#e1d4c1` | **`2.85 : 1`** | `≥ 4.5 : 1` | Tónované odznaky v [MusicXmlViewer.tsx](../../src/components/MusicXmlViewer/MusicXmlViewer.tsx), `DiagnosticsModal`, `SampleManager` |

> **Poznámka:** Základní `ui-layout.spec.ts` tento problém nezachytil, protože ve Světlém režimu kontroloval pouze výchozí pohled (`Volná hra` + záložka `Knihovna`). Rozšíření E2E matice je součástí Issue **`#49`**.

---

## 3. AC #2 — Bezpečnostní audit závislostí (`pnpm audit`) & Electron Main/IPC hranic

### 3.1 `pnpm audit` (625 závislostí: 91 prod, 533 dev, 121 optional)

Celkem **`40` advisories** (`3 critical | 22 high | 14 moderate | 1 low`), rozpad podle zdroje:

| Zdroj v `package.json` | Typ | Zranitelné balíčky | Závažnost | Doporučená náprava (`#50`) |
|---|---|---|---|---|
| `electron-updater@^6.8.3` | **prod** | `semver <7.8.6` (`GHSA-rfgr-cjwv-66j6`) | `1 moderate` | **Odstranit** — balíček není nikde v `src/` importován. |
| `vitest@^3.2.4` | dev | `tinypool <2.1.2` (`2× critical`), vnořený `vite <=6.4.3` (`1× critical, 1× high, 6× moderate, 1× low`), `esbuild <=0.24.2` (`1× moderate`), `vitest`/`@vitest/mocker <4.1.12` (`2× moderate`) | `3 critical, 1 high, 9 moderate, 1 low` | Upgrade `vitest` + `@vitest/coverage-v8` na řadu `>=4.1.12`. |
| `electron-builder@^26.8.1` | dev | `tar <8.0.2` (`21× high, 1× moderate`), `minimatch <11.0.8` (`2× moderate`), `semver <7.8.6` (`1× moderate`) | `21 high, 4 moderate` | Bezpečné `pnpm.overrides` (`tar >=8.0.2`, `minimatch >=11.0.8`, `semver >=7.8.6`) + ověření `package:win`. |

**Důležité:** V produkčním runtime kódu aplikace je **`0` critical a `0` high** zranitelností.

### 3.2 Forenzní revize Electron Main / Preload / IPC hranic

Revize souborů [src/main/index.ts](../../src/main/index.ts), [src/main/samples/SampleDownloadService.ts](../../src/main/samples/SampleDownloadService.ts), [src/main/samples/SampleStorageService.ts](../../src/main/samples/SampleStorageService.ts), [src/main/security/pathValidator.ts](../../src/main/security/pathValidator.ts), [src/main/security/secretStore.ts](../../src/main/security/secretStore.ts), [src/preload/index.ts](../../src/preload/index.ts) a [index.html](../../index.html):

**Ověřené silné pojistky:**
- ✅ `app.enableSandbox()`, `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`.
- ✅ `assertRealPathWithinRoots()` používá `realpath()` a brání symlink bypassu i Path Traversal útokům (`\0`, `..`, absolutní cesty).
- ✅ `SecretStore` používá async OS keychain (`safeStorage` / DPAPI / libsecret), práva `0o600` a **nevystavuje** `getSecret` přes IPC.
- ✅ `SampleDownloadService` provádí manuální kontrolu přesměrování (`redirect: 'manual'`, max 5 hopů) proti HTTPS bílé listině, limituje velikost streamu na `512 MB`, ověřuje RIFF/sfbk/DLS hlavičku i SHA-256 hash a maže `.part` při chybě/zrušení.
- ✅ `SampleStorageService` zapisuje `manifest.json` atomicky přes `.tmp` + `rename` a chrání `uninstallPack()` přes `realpath` kontrolu.
- ✅ `setWindowOpenHandler` povoluje pouze `http:`/`https:` přes `shell.openExternal` a vrací `{ action: 'deny' }`.

**Nalezené mezery k utažení (Issue `#48`, P1):**
1. **`getAllowedRoots()` v `src/main/index.ts`:** Povoluje `read-sample-file` čtení z celého `app.getPath('userData')`, kde leží i `secrets/openrouter-api-key.bin` a interní soubory Chromia. Je třeba omezit čtení pouze na podadresář `soundfonts`, povolené přípony (`.sf2/.sf3/.sfogg/.dls`) a limit `512 MB`. Navíc handlery `list-sample-files` a `get-resources-path` nemají v `src/` žádné volající.
2. **`samples:download-pack` důvěřuje objektu z rendereru:** Renderer předává celý `SamplePackCatalogEntry` (`downloadUrl`, `sha256`), přičemž `ALLOWED_DOWNLOAD_HOSTS` zahrnuje `github.com` a `objects.githubusercontent.com`. Main proces by měl přijímat pouze `packId` a záznam číst z `OFFICIAL_SAMPLE_CATALOG`.
3. **Chybějící `will-navigate` / `will-attach-webview` a `Content-Security-Policy`:** Do `src/main/index.ts` doplnit blokaci neautorizovaných navigací a do [index.html](../../index.html) přidat CSP kompatibilní s Electronem, PixiJS v8 a SpessaSynth AudioWorkletem.

---

## 4. AC #3 — Pokrytí Unit & Integračních testů (`vitest run --coverage`, V8)

Pro přesné měření byla přidána dev závislost `@vitest/coverage-v8@3.2.7` (v souladu s `vitest@3.2.7`), skript `pnpm run test:coverage` a ignorování `coverage/` v `.gitignore` i [eslint.config.mjs](../../eslint.config.mjs).

### 4.1 Souhrnné výsledky (`41` souborů, `273` testů)

| Vrstva | % Statements | % Branches | % Functions | % Lines | Pokryté / celkem řádky |
|---|---|---|---|---|---|
| **Celý `src/`** | **`54.09 %`** | **`83.73 %`** | **`81.29 %`** | **`54.09 %`** | `7 273 / 13 446` |
| `src/main` | `71.77 %` | `75.46 %` | `94.59 %` | `71.77 %` | `577 / 804` |
| `src/preload` | `0.00 %` | `0.00 %` | `0.00 %` | `0.00 %` | `0 / 46` *(pokryto `electron-smoke`)* |
| `src/services` | `73.30 %` | `86.73 %` | `86.09 %` | `73.30 %` | `5 583 / 7 617` |
| `src/stores` | `65.88 %` | `74.56 %` | `69.70 %` | `65.88 %` | `504 / 765` |
| `src/utils` | `87.86 %` | `86.05 %` | `94.12 %` | `87.86 %` | `123 / 140` |
| `src/components` (+ `App`/`main`) | `0.00 %` | `3.70 %` | `3.70 %` | `0.00 %` | `0 / 3 585` *(pokryto Playwright E2E)* |
| `other` (`config`/`data`/`types`) | `99.39 %` | `100.00 %` | `100.00 %` | `99.39 %` | `486 / 489` |

### 4.2 Klíčové nepokryté moduly mimo UI
- **`src/services/visual/PianoStageApp.ts` (`428` řádků) + `layers/*` (`552` řádků):** `0 %` unit pokrytí (WebGPU/WebGL wrapper) — souvisí s bugem **`#44`**.
- **`src/services/audio/AudioContextManager.ts` (`73` řádků):** bez přímého unit testu.
- **`src/stores/usePianoStore.ts` (`30.48 %`), `useSongLibraryStore.ts` (`0 %`), `useChordLibraryStore.ts` (`0 %`, mrtvý kód — `#52`).**
- **`src/utils/midi.ts` (`0 %`, mrtvý kód — `#52`).**

---

## 5. AC #4 — Analýza velikosti Renderer Bundlu, Mrtvého kódu & Výkonu

### 5.1 Velikost produkčního buildu (`pnpm run build`)

| Výstup | Velikost | Poznámka |
|---|---|---|
| `out/main/index.js` | `36.68 kB` | Electron Main proces |
| `out/preload/index.cjs` | `1.67 kB` | Sandboxed CommonJS preload |
| `out/renderer/index.html` | `0.54 kB` | Vstupní HTML |
| `out/renderer/assets/index-DYvVBgxy.css` | `43.26 kB` | Tailwind CSS v4 |
| `out/renderer/assets/index-CYRu2wkt.js` | **`6 806.43 kB`** | **Monolitický neminifikovaný entry chunk (`145 215` řádků)** |
| 8× PixiJS dynamických chunků | `615.88 kB` | `WebGLRenderer`, `WebGPURenderer`, `RenderTargetSystem`, `browserAll`, aj. |

### 5.2 Rozklad vstupního chunku (`minify: true` simulace bez úpravy kódu)

Při zapnutí minifikace klesne samotný entry chunk z **`6 806,43 kB`** na **`3 916,90 kB`** (**`-42.5 %`**). Největší moduly uvnitř bundlu:

| Modul / knihovna | Velikost (raw před minifikací chunku) | Podíl | Potřebné při startu (`Volná hra` + `Knihovna`)? |
|---|---|---|---|
| `vexflow` | `1 588.9 kB` | `41.5 %` | **Ne** (pouze záložka `SideDrawer -> Akordy`) |
| `opensheetmusicdisplay` | `1 466.9 kB` | `38.3 %` | **Ne** (pouze 4. režim scény `Noty`; navíc obsahuje vlastní interní kopii VexFlow!) |
| `pixi.js` | `875.8 kB` | `22.9 %` | Ano (`PianoStage`) |
| `spessasynth_core` | `711.4 kB` | `18.6 %` | Ano (Audio engine) |
| `react-dom` | `638.4 kB` | `16.7 %` | Ano |
| `app-src` | `428.8 kB` | `11.2 %` | Částečně (`SampleManager`, `DiagnosticsModal`, `MusicXmlViewer` mohou být lazy) |
| `zod` | `238.2 kB` | `6.2 %` | Ano |

**Doporučení (Issue `#51`):** Zapnout `build.minify: true` v [electron.vite.config.ts](../../electron.vite.config.ts) a převést `MusicXmlViewer`, `ScoreView`, `SampleManager` a `DiagnosticsModal` na `React.lazy` + `Suspense` → cílový vstupní chunk **`< 2 200 kB`** (úspora **`> 65 %`**).

### 5.3 Mrtvý kód a dokumentační drift (Issue `#52`, `agent:kilo`)

| Položka | Typ | Nález |
|---|---|---|
| `src/components/AudioInitButton/AudioInitButton.tsx` | mrtvý soubor | `0` referencí v `src/` |
| `src/components/AudioManager/AudioManager.tsx` | mrtvý soubor | vrací `null` (ponecháno jen pro starý import v `App.tsx`) |
| `src/stores/useChordLibraryStore.ts` | mrtvý soubor | `0` referencí v `src/` |
| `src/utils/midi.ts` | mrtvý soubor | `0` referencí v `src/` |
| `src/types/index.ts` (`ActiveNote`, `SoundFontInfo`) | mrtvé typy | používá se pouze `MIDINote` |
| `electron-updater` v `package.json` | mrtvá závislost | `0` importů v `src/`, přináší `semver` advisory (řeší `#50`) |
| `scripts/trim-samples.ps1` + `"trim-samples"` | mrtvý skript | odkazuje na odstraněnou složku `public/samples/piano-acoustic/` |
| `vite.config.ts` (MP3 `#` middleware) | legacy kód | pozůstatek webových MP3 samplů |
| `index.html` & `src/config/version.ts` | drift | starý titulek `Harmonia Demo` a mobilní viewport parametry |
| `AGENTS.md` §6–7 & `docs/ARCHITECTURE.md` | drift | `AGENTS.md` stále uvádí baseline `v0.5.1` a `npm`; `release.yml` je již opravený na `pnpm`/Electron |

*(Pozn.: `src/services/input/ports/AnalogInputProvider.ts` a `src/services/video/ports/VideoExportPort.ts` jsou záměrně připravené budoucí porty s vlastními unit testy — **nemazat**.)*

### 5.4 Audit výkonu & životního cyklu (`#44`, `#47`)

- ✅ **Real-time oddělení:** `PianoSceneBridge` drží stav mimo React render cyklus; `LiveGrandStaffRenderer` používá `rAF` + dirty-check fingerprint; `CachedSoundBankLoader` má generation counter pro bezpečnou evikci cache.
- ⚠️ **Potvrzená příčina `#44` (`priority:high`):** V [src/services/visual/PianoStageApp.ts](../../src/services/visual/PianoStageApp.ts) předává `destroy()` do `app.destroy(true, { children: true, texture: true, textureSource: true })` příznak `textureSource: true`, což ve WebGPU uvolňuje ještě navázané `TextureSource` objekty (`[BindGroup]` varování). Při StrictMode unmountu během běžícího `await app.init()` zároveň dochází k předčasnému `destroy()` / `clear()` nad `null` referencí.
- ⚠️ **Potvrzená příčina `#47`:** `IGNORED_TARGET_SELECTOR` v [src/services/input/qwertyMapper.ts](../../src/services/input/qwertyMapper.ts) blokuje všechny `<button>`, `<select>` a `<input>` prvky, takže fokus po kliknutí myší na UI vypíná QWERTY klaviaturu i `Space` sustain pedál.

---

## 6. AC #5 — Kompletní Backlog & Doporučené pořadí realizace

### Vlna 1 — P0/P1 Stabilizace (před zahájením Epiců `#30`, `#32`, `#11`)

| Issue | Priorita | Agent | Obsah | Závislosti / poznámka |
|---|---|---|---|---|
| **`#47`** | `priority:high` | `agent:antigravity` | DAW Focus Guard + vlastní ARIA `DropdownSelect` (oprava blokování QWERTY/sustain) | Nezávislé |
| **`#44`** | `priority:high` *(zvýšeno)* | `agent:antigravity` | Oprava PixiJS `clear` pádu při reloadu a `[BindGroup]` varování | Nezávislé |
| **`#48`** | `priority:high` *(nové)* | `agent:antigravity` | Zpřístupnění/utažení Main/IPC (`userData/soundfonts`), `packId` katalog, `will-navigate`, CSP | Nezávislé |
| **`#49`** | `priority:high` *(nové)* | `agent:antigravity` | Oprava 18 WCAG 2.1 AA kontrastních chyb ve Světlém režimu + rozšíření E2E matice + Windows Playwright exit | Koordinovat s `#47` |
| **`#50`** | `priority:high` *(nové)* | `agent:antigravity` | `pnpm audit` `40 → 0 high/critical` + odstranění nepoužitého `electron-updater` | Nezávislé |
| **`#51`** | `priority:high` *(nové)* | `agent:antigravity` | Zapnutí `build.minify: true` a `React.lazy` pro OSMD 3, VexFlow 5 a modály (`6.81 MB → < 2.2 MB`) | Po `#49` / `#47` (kvůli `App.tsx`) |
| **`#52`** | `priority:medium` *(nové)* | `agent:kilo` | Odstranění mrtvého legacy kódu a srovnání dokumentačního driftu | Ideální atomický úkol pro Kilo Code |

### Vlna 2 — Drobná vylepšení a uzavření diagnostiky

| Issue | Priorita | Agent | Obsah |
|---|---|---|---|
| **`#31`** | `priority:medium` | `agent:antigravity` | Podpora obratů akordů (Chord Inversions + slash notace) |
| **`#33`** | `priority:medium` | — | Doplnit unit test 4 současných not v `qwertyMapper.test.ts` a uzavřít jako HW ghosting (odkaz na `#34`) |

### Vlna 3 — Velké OpenSpec Epicy (po dokončení Vlny 1)

| Pořadí | Issue | Priorita | Obsah |
|---|---|---|---|
| 1 | **`#30`** | `priority:high` | `[Epic]` Jednotný systém hudební knihovny (`LibraryItem`: chord progressions, MIDI, MusicXML, lead sheets, nahrávky) |
| 2 | **`#32`** (+ **`#34`**) | `priority:high` | `[Epic]` Přepracování UX (auto)nahrávání MIDI, správy pokusů a Piano Roll MIDI editor (vč. 88klávesového mapování `#34`) |
| 3 | **`#11`** | `priority:medium` | `[Epic]` AI Piano Coach & Sound Designer přes OpenRouter (Main IPC + `safeStorage` `SecretStore`) |
