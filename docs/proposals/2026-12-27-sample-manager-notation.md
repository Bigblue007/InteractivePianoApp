# Spec Proposal: Reálný SF3 Sample Downloader (SHA-256) & Notace (VexFlow 5 / OSMD 3)

- **ID:** `PROP-20261227-sample-manager-notation`
- **Autor / Iniciátor:** Antigravity (na základě GitHub Epic `#10` a `ADR-0001`)
- **Datum návrhu:** `2026-12-27`
- **Status:** `IMPLEMENTED` *(archivováno `2026-12-27` do [SPEC-sample-manager-notation](../specs/sample-manager-notation-spec.md))*
- **Vazby:** GitHub Epic `#10` | [ADR-0001](../adr/0001-desktop-runtime-and-audio-architecture.md) | [SPEC-core-audio-engine](../specs/core-audio-engine-spec.md) | [SPEC-modern-ui-pixijs](../specs/modern-ui-pixijs-spec.md) | [CONSTRAINTS.md](../CONSTRAINTS.md) | [QA Backlog](../audit/2026-12-26-qa-issues-backlog.md) | [UI Layout Guard](../../.agents/skills/ui-layout-guard-protocol/SKILL.md) | GitHub Epic `#30` *(navazující sjednocená knihovna)*
- **Dotčené moduly:** `src/main/`, `src/preload/`, `src/services/sampleLibrary/`, `src/services/score/`, `src/services/audio/soundBankLoader.ts`, `src/services/audio/AudioRuntime.ts`, `src/stores/`, `src/components/SampleManager/`, `src/components/ScoreView/`, `src/components/MusicXmlViewer/`, `src/components/TopHudBar/`, `src/components/SideDrawer/`, `src/App.tsx`, `package.json`, `eslint.config.mjs`, `docs/CONSTRAINTS.md`

---

## 1. Záměr a Rozsah (Lastenheft / User Requirements)

### 1.1 Problém a Kontext

Po dokončení Epic `#8` ([SPEC-core-audio-engine](../specs/core-audio-engine-spec.md)) a Epic `#9` ([SPEC-modern-ui-pixijs](../specs/modern-ui-pixijs-spec.md)) má Harmonia Desktop moderní audio/MIDI vrstvu (SpessaSynth v4.4 SF3/SF2 + DSP řetězec + Zod v4 presety) i 60–120 FPS PixiJS v8 scénu (React 19 + Tailwind CSS v4 + Zustand v5). V kódu však zůstávají poslední **dvě legacy výjimky** evidované v [CONSTRAINTS.md](../CONSTRAINTS.md) (`EX-003`, `EX-004`) a související auditní nálezy z `2026-12-26`:

1. **`N3` / `EX-004` (`src/services/sampleLibrary/SampleLibraryManager.ts` & `SamplePackRegistry.ts`):**
   - Stahování zvukových bank je pouze falešný `setInterval` mock v RAM.
   - `downloadUrl` ukazují na neexistující placeholder `.zip` odkazy.
   - Odinstalace nemaže žádná data z disku a chybí SHA-256 integritní kontrola, validace binární hlavičky i licenční metadata.
2. **`N5` / `EX-003` (`src/components/SampleManager/SampleManager.tsx`):**
   - Obsahuje 2× `catch (err: any)` a nemá napojení na `useAudioStore` ani `InstrumentSelector` (nainstalovaná banka se neprojeví jako aktivovatelný preset).
3. **`M2` / `L6` / `N7` (`src/services/score/ScoreRenderer.ts` & `ScoreView.tsx`):**
   - Statický 1-taktový VexFlow 4 renderer s fixní šířkou `700px` způsobující horizontální scroll v `w-80` panelu.
   - **Prohozené klíče:** basový klíč vykresluje *nad* houslovým (`y=40` vs. `y=160`).
   - Křehká ruční tabulka `bassClefMap` a rekreace VexFlow objektů na každou změnu bez dirty-checku a bez `requestAnimationFrame` throttlingu.
   - Nulová podpora celých **MusicXML skladeb (`.musicxml` / `.mxl`)** a interaktivního kurzoru.

### 1.2 Klíčové požadavky (Must-Have)

#### Větev A — Reálný SF3/SF2 Sample Downloader & Správce
- [x] **Electron Main Process downloader a úložiště (`userData/soundfonts/`):**
  - Stahování výhradně přes `https:` z explicitní doménové bílé listiny (včetně ověření každého HTTP redirectu).
  - Streamovaný zápis do dočasného souboru `.part`, kontrola stropu `MAX_DOWNLOAD_BYTES` (`512 MB`), podpora zrušení přes `AbortController`.
  - **SHA-256 verifikace** (`node:crypto`) vůči katalogovému otisku a validace binární hlavičky (`RIFF/sfbk` pro SF2/SF3/SFOGG, `RIFF/DLS ` pro DLS).
  - Atomické přejmenování na cílový soubor, perzistentní Zod-validovaný `manifest.json` a bezpečná odinstalace (`resolveSafeRelativePath` + `assertRealPathWithinRoots` + `fs.rm`).
- [x] **Lokální import uživatelských `.sf3` / `.sf2` / `.sfogg` / `.dls`:**
  - Výběr souboru přes nativní Electron `dialog.showOpenDialog` v Main procesu (renderer nikdy nepředává libovolnou cestu k zápisu), výpočet SHA-256, validace hlavičky, kopie do `userData/soundfonts/user/` a okamžitá dostupnost jako presetu.
- [x] **Dynamické napojení na Audio Engine:**
  - Nainstalované i importované banky automaticky registrují Zod-validované `SoundPreset` položky (`sourceRoot: 'userData'`) do `useAudioStore` / `InstrumentSelector`.
  - Invalidace RAM cache v `CachedSoundBankLoader` (`evictCacheEntry()`) při odinstalaci s bezpečným fallbackem na `DEFAULT_PRESET_ID`, pokud uživatel smaže právě aktivní banku.
- [x] **Zero Legacy Exceptions:**
  - Úplné odstranění `EX-003` (`SampleManager.tsx`) a `EX-004` (`SampleLibraryManager.ts`) z [CONSTRAINTS.md](../CONSTRAINTS.md) a posledního ESLint override z `eslint.config.mjs` (výsledek: **`0` výjimek** v celém projektu).

#### Větev B — Modernizace notace (VexFlow 5 & OSMD 3)
- [x] **VexFlow 5 (`^5.12.0`, MIT, subpath `vexflow/bravura` — 100 % offline) pro `LiveGrandStaffRenderer`:**
  - Korektní klavírní dvoj-osnova (**houslový klíč vždy nahoře, basový klíč vždy dole**), spojené `StaveConnector` (`BRACE` + `SINGLE_LEFT` + `SINGLE_RIGHT`).
  - Čisté diatonické mapování MIDI → pitch + předznamenání (`#` / `b` dle zvolené tóniny), podpora `8va` (`>= MIDI 96`) a `8vb` (`< MIDI 36`) přes VexFlow 5 `TextBracket` a konfigurovatelný split point (výchozí `C4` = `60`).
  - **Dirty-check + `requestAnimationFrame` throttling** + `ResizeObserver` (responzivní šířka v `SideDrawer` bez horizontálního scrollu) + podpora Dark / Light / Paper tématu + deterministický `dispose()`.
- [x] **OpenSheetMusicDisplay (`opensheetmusicdisplay ^3.0.0`, BSD-3-Clause) pro `OsmdScoreService` + `MusicXmlViewer`:**
  - Nativní načítání `.musicxml`, `.xml` i komprimovaných `.mxl` (Fail-Fast limit `15 MB`), `osmd.destroy()`, container-aware `autoResize`, `zoom` (`0.5–1.6`), `osmd.setLogLevel('warn')`.
  - Interaktivní kurzor (`show` / `hide`, `Předchozí` / `Další`, `Reset`), extrakce MIDI not pod kurzorem (`NotesUnderCursor()`) s živým zvýrazněním na PixiJS klaviatuře (`PianoSceneBridge.setHighlightedNotes`).
  - Základní **Follow / Step-through** režim (kurzor postoupí na další krok po zahrání požadovaných not pod kurzorem na MIDI / QWERTY).
  - Navrhovaný desktop layout: **4. režim scény `Noty`** v `TopHudBar` (horní scrollovatelný OSMD 3 panel `flex-1 min-h-0 overflow-y-auto` + spodní živá PixiJS klaviatura) při dodržení `h-screen w-screen overflow-hidden`.
  - Čisté Zod kontrakty (`NotationDocumentSchema`, `ScoreCursorSnapshotSchema`) připravené pro navazující GitHub Epic `#30` (`unified-music-library`).

### 1.3 Hranice záběru (Out of Scope / Co v této fázi neděláme)

- Cloudová synchronizace, online úložiště nebo vlastní server pro hosting sample bank.
- Multi-GB nekomprimované SFZ knihovny s disk-streamingem (až případná Fáze 2+ s `napi-rs` + `sfizz`).
- Sjednocená perzistentní knihovna `LibraryItem` (`userData/library/`), Lead Sheets a AI extrakce (řeší Epic `#30` a `#11`).
- Plná obousměrná časová mapa taktů (`barMap`) synchronizující MusicXML s Falling Notes a MIDI přehráváním v reálném čase (řeší Epic `#30`; v Epic `#10` je krokový kurzor + zvýraznění na klaviatuře + Follow step-through).
- Editace notového zápisu a export do PDF / MusicXML.

---

## 2. Technické řešení & Datové kontrakty (Pflichtenheft)

### 2.1 Datové struktury & Schémata (Zod v4 / TypeScript)

#### A. Sample Library & Manifest (`src/services/sampleLibrary/schemas/samplePack.schema.ts`)

```typescript
import { z } from 'zod';
import {
  SoundFontRelativePathSchema,
  VelocityCurveSchema,
} from '../../audio/schemas/soundPreset.schema';

export const SamplePackIdSchema = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]{1,63}$/, {
    message: 'ID balíčku musí obsahovat malá písmena, číslice nebo pomlčky (2–64 znaků)',
  });

export const Sha256HexSchema = z
  .string()
  .regex(/^[a-f0-9]{64}$/i, {
    message: 'SHA-256 hash musí být přesně 64 hexadecimálních znaků',
  });

export const SampleLicenseIdSchema = z.enum([
  'MIT',
  'CC-BY-3.0',
  'CC0-1.0',
  'Public-Domain',
  'Local-User',
]);

export const SampleFormatSchema = z.enum(['sf3', 'sf2', 'sfogg', 'dls']);

export const SampleFxProfileSchema = z.enum([
  'concert-hall',
  'epiano',
  'organ',
  'strings',
]);

export const SamplePresetTemplateSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(80),
  category: z.enum(['piano', 'epiano', 'organ', 'strings', 'synth', 'layered']),
  description: z.string().max(240).optional(),
  bank: z.number().int().min(0).max(16383),
  program: z.number().int().min(0).max(127),
  velocityCurve: VelocityCurveSchema,
  fxProfile: SampleFxProfileSchema,
});

export const ALLOWED_DOWNLOAD_HOSTS: readonly string[] = [
  'ftp.osuosl.org',
  'github.com',
  'objects.githubusercontent.com',
];

export const AllowedHttpsDownloadUrlSchema = z
  .string()
  .url()
  .refine(
    (rawUrl) => {
      try {
        const parsed = new URL(rawUrl);
        return (
          parsed.protocol === 'https:' &&
          ALLOWED_DOWNLOAD_HOSTS.includes(parsed.hostname.toLowerCase())
        );
      } catch {
        return false;
      }
    },
    { message: 'URL pro stažení musí používat https: a whitelistovanou doménu' },
  );

export const SamplePackCatalogEntrySchema = z.object({
  schemaVersion: z.literal(1),
  id: SamplePackIdSchema,
  name: z.string().min(1).max(100),
  description: z.string().min(1).max(320),
  version: z.string().min(1).max(32),
  format: SampleFormatSchema,
  fileName: z
    .string()
    .regex(/^[a-zA-Z0-9._\- ]+\.(sf2|SF2|sf3|SF3|sfogg|dls|DLS)$/),
  sizeBytes: z.number().int().positive().max(512 * 1024 * 1024),
  downloadUrl: AllowedHttpsDownloadUrlSchema,
  sha256: Sha256HexSchema,
  licenseId: SampleLicenseIdSchema,
  licenseUrl: z.string().url(),
  attribution: z.string().min(1).max(240),
  presets: z.array(SamplePresetTemplateSchema).min(1),
});

export const InstalledSamplePackSchema = z.object({
  packId: SamplePackIdSchema,
  source: z.enum(['catalog', 'local-import']),
  name: z.string().min(1).max(100),
  version: z.string().min(1).max(32),
  format: SampleFormatSchema,
  relativePath: SoundFontRelativePathSchema,
  sizeBytes: z.number().int().positive().max(512 * 1024 * 1024),
  sha256: Sha256HexSchema,
  licenseId: SampleLicenseIdSchema,
  attribution: z.string().min(1).max(240),
  installedAtIso: z.string().datetime(),
  presets: z.array(SamplePresetTemplateSchema).min(1),
});

export const SampleManifestSchema = z.object({
  schemaVersion: z.literal(1),
  packs: z.array(InstalledSamplePackSchema),
});

export const DownloadProgressEventSchema = z.object({
  packId: SamplePackIdSchema,
  phase: z.enum([
    'connecting',
    'downloading',
    'verifying',
    'installing',
    'completed',
    'cancelled',
    'error',
  ]),
  receivedBytes: z.number().int().nonnegative(),
  totalBytes: z.number().int().positive().optional(),
  percent: z.number().min(0).max(100),
  errorMessage: z.string().max(500).optional(),
});

export const DownloadPackRequestSchema = z.object({
  entry: SamplePackCatalogEntrySchema,
});

export type SamplePackCatalogEntry = z.infer<typeof SamplePackCatalogEntrySchema>;
export type InstalledSamplePack = z.infer<typeof InstalledSamplePackSchema>;
export type SampleManifest = z.infer<typeof SampleManifestSchema>;
export type DownloadProgressEvent = z.infer<typeof DownloadProgressEventSchema>;
export type DownloadPackRequest = z.infer<typeof DownloadPackRequestSchema>;
```

#### B. Rozšíření IPC kontraktu (`src/preload/types.d.ts`)

```typescript
export interface SamplesAPI {
  listInstalled: () => Promise<InstalledSamplePack[]>;
  downloadPack: (request: DownloadPackRequest) => Promise<InstalledSamplePack>;
  cancelDownload: (packId: string) => Promise<void>;
  uninstallPack: (packId: string) => Promise<void>;
  importLocalSoundFont: () => Promise<InstalledSamplePack | null>;
  onDownloadProgress: (listener: (event: DownloadProgressEvent) => void) => () => void;
}

export interface ElectronAPI {
  // ... stávající metody
  samples: SamplesAPI;
}
```

*(Poznámka: `downloadPack` v Main procesu navíc ověří `request.entry` přes `DownloadPackRequestSchema` a `resolveSafeRelativePath` uvnitř `userData/soundfonts/`; `cancelDownload` a `uninstallPack` validují `SamplePackIdSchema`.)*

#### C. Notace & OSMD 3 kurzor (`src/services/score/schemas/notation.schema.ts`)

```typescript
import { z } from 'zod';
import { MidiNoteSchema } from '../../audio/schemas/soundPreset.schema';

export const MAX_MUSICXML_FILE_BYTES = 15 * 1024 * 1024;

export const KeySignatureSchema = z.enum([
  'C',
  'G',
  'D',
  'A',
  'E',
  'B',
  'F#',
  'F',
  'Bb',
  'Eb',
  'Ab',
  'Db',
  'Gb',
  'Am',
  'Em',
  'Bm',
  'Dm',
  'Gm',
  'Cm',
]);

export const AccidentalPreferenceSchema = z.enum(['auto', 'sharp', 'flat']);

export const GrandStaffOptionsSchema = z.object({
  splitMidi: z.number().int().min(36).max(84).default(60),
  keySignature: KeySignatureSchema.default('C'),
  accidentalPreference: AccidentalPreferenceSchema.default('auto'),
  showOctaveBrackets: z.boolean().default(true),
  theme: z.enum(['light', 'dark', 'paper']).default('light'),
});

export const NotationDocumentSchema = z.object({
  id: z.string().min(1).max(64),
  title: z.string().min(1).max(160),
  composer: z.string().max(120).optional(),
  format: z.enum(['musicxml', 'xml', 'mxl']),
  fileName: z.string().min(1).max(200),
  sizeBytes: z.number().int().positive().max(MAX_MUSICXML_FILE_BYTES),
});

export const ScoreCursorSnapshotSchema = z.object({
  measureIndex: z.number().int().nonnegative(),
  stepIndex: z.number().int().nonnegative(),
  isEndReached: z.boolean(),
  notesUnderCursor: z.array(MidiNoteSchema),
  trebleNotes: z.array(MidiNoteSchema),
  bassNotes: z.array(MidiNoteSchema),
});

export type KeySignature = z.infer<typeof KeySignatureSchema>;
export type AccidentalPreference = z.infer<typeof AccidentalPreferenceSchema>;
export type GrandStaffOptions = z.infer<typeof GrandStaffOptionsSchema>;
export type NotationDocument = z.infer<typeof NotationDocumentSchema>;
export type ScoreCursorSnapshot = z.infer<typeof ScoreCursorSnapshotSchema>;
```

### 2.2 Ověřené knihovny a závislosti (k `2026-12-27`)

| Balíček | Verze | Licence | Zdroj ověření | Účel |
|---|---|---|---|---|
| `vexflow` | `^5.12.0` *(upgrade z `^4.0.3`)* | **MIT** | npm registry & VexFlow 5 docs (`2026-12-27`) | Offline SMuFL rendering přes subpath **`vexflow/bravura`** (`document.fonts.ready`), `StaveConnector`, `TextBracket` s validací `setDashed(true, [5, 5])` |
| `opensheetmusicdisplay` | `^3.0.0` *(nová závislost)* | **BSD-3-Clause** | npm registry & OSMD 3.0.0 release notes (`2026-12-27`) | Nativní `.musicxml` / `.xml` / `.mxl` (interní `jszip 3.10.2`), izolovaný VexFlow build bez globálního `Array.prototype` znečištění, `osmd.destroy()`, container-aware `autoResize`, `osmd.cursor` |
| `spessasynth_lib` / `spessasynth_core` | `^4.4.13` / `^4.4.16` *(již v projektu)* | **Apache-2.0** | Repo `package.json` (`2026-12-26`) | Nativní podpora SF3 / SF2 / SFOGG / DLS načítaných z `userData` |
| `zod` | `^4.6.7` *(již v projektu)* | **MIT** | Repo `package.json` (`2026-12-26`) | Fail-Fast validace všech schémat a IPC kontraktů |
| Node.js built-ins (Main) | Electron runtime | **MIT** | Electron / Node docs | `node:crypto` (SHA-256), `node:fs/promises`, `node:stream/web`, `dialog.showOpenDialog`, `fetch` — **žádná** nová HTTP ani archivační závislost pro přímé `.sf3` |

> **Technické riziko k ověření v Task 1:** `opensheetmusicdisplay@3.0.0` uvádí tranzitivní dependency `@types/vexflow@^1.2.38`. Při instalaci je nutné okamžitě ověřit `pnpm run typecheck`, aby nedocházelo ke kolizi typů s vlastními `.d.ts` soubory z `vexflow@5.12.0` (`exports["./bravura"]`).

### 2.3 Licenční a zdrojové ověření SF3 Sample Bank (k `2026-12-27`)

| Banka / Zdroj | Formát & Velikost | Licence | Stav ověření (`2026-12-27`) | Poznámka |
|---|---|---|---|---|
| **`MuseScore_General.sf3` (`v0.2.0`)** | Přímý `.sf3` (`39 900 972 B`, ~38,1 MB) | **MIT** (derived from FluidR3) | **Ověřeno `HEAD 200 OK`** na `https://ftp.osuosl.org/pub/musescore/soundfont/MuseScore_General/MuseScore_General.sf3` | Není třeba dekomprimovat. Přesný SHA-256 hash bude spočítán a zapinován v **Task 2** z reálného artefaktu (v návrhu záměrně nefabulujeme smyšlený hash). Exponuje minimálně 3 presety (`Concert Grand`, `Electric Piano`, `Warm Strings`). |
| **`Salamander Grand Piano V3`** *(Yamaha C5, 16 velocity vrstev, Alexander Holm)* | Upstream: **SFZ** / **`.tar.xz` SF2** (~180 MB) | **CC-BY 3.0** *(povinná atribuce)* | Ověřeno na `sfzinstruments/SalamanderGrandPiano` a `freepats.zenvoid.org` | Oficiální upstream **nepublikuje** přímý `.sf3` soubor; pro přímé SF3 stažení je potřeba buď vlastní konverze/hosting v GitHub Release, nebo dekomprese `.tar.xz`. |
| **`Splendid Grand Piano`** *(Steinway)* | Upstream: **SFZ** | **Public Domain / CC0** | Ověřeno na `smpldsnds/sfzinstruments-splendid-grand-piano` | Oficiální upstream **nepublikuje** přímý `.sf3` soubor. |
| **Lokální uživatelské banky** | `.sf3` / `.sf2` / `.sfogg` / `.dls` | `Local-User` *(odpovědnost uživatele)* | Lokální import | Bezpečný import přes nativní Electron `dialog.showOpenDialog` do `userData/soundfonts/user/`. |

### 2.4 Architektonický dopad & Datové toky

```mermaid
flowchart LR
    subgraph SAMPLES["Větev A — Sample Downloader & Storage"]
        CATALOG["officialSampleCatalog.ts (MIT + SHA-256)"] --> CLIENT["SampleLibraryClient"]
        SMUI["SampleManager.tsx (0x any)"] --> SSTORE["useSampleLibraryStore"]
        SSTORE --> CLIENT
        CLIENT <-->|"ContextBridge IPC (Zod)"| MAIN_DL["SampleDownloadService + SampleStorageService"]
        MAIN_DL -->|"HTTPS whitelist + .part + SHA-256 + RIFF check"| DISK["userData/soundfonts/ + manifest.json"]
        DISK --> LOADER["CachedSoundBankLoader (evictCacheEntry)"]
        SSTORE -->|"Dynamické SoundPreset položky"| ASTORE["useAudioStore / InstrumentSelector"]
        LOADER --> ENGINE["SpessaSynthAudioEngine"]
    end

    subgraph NOTATION["Větev B — VexFlow 5 & OSMD 3"]
        MIDI["Active / Display Notes"] --> MAPPER["midiToStaffMapper.ts"]
        MAPPER --> VF5["LiveGrandStaffRenderer (vexflow/bravura, rAF + dirty-check)"]
        VF5 --> SV["ScoreView.tsx (SideDrawer -> Akordy)"]
        MXML["File (.musicxml / .xml / .mxl, ≤ 15 MB)"] --> OSMD["OsmdScoreService (OSMD 3.0.0)"]
        OSMD --> VSTORE["useScoreViewerStore"]
        VSTORE --> MVIEW["MusicXmlViewer.tsx (Režim scény: Noty)"]
        OSMD -->|"NotesUnderCursor()"| BRIDGE["PianoSceneBridge.setHighlightedNotes"]
        BRIDGE --> PIXI["PianoStage (PixiJS v8)"]
        RT["AudioRuntime (MIDI / QWERTY)"] -.->|"Follow / Step-through"| OSMD
    end
```

**Vazba na navazující Epic `#30` (`unified-music-library`):**
- `NotationDocumentSchema` a `ScoreCursorSnapshotSchema` jsou navrženy jako čisté, znovupoužitelné datové kontrakty bez vazby na UI komponenty, takže je `LibraryItem` (vrstva `sheet-music`) v Epic `#30` převezme přímo beze změn.

### 2.5 Rozhodnutí Gate G2 (schváleno `2026-12-27`)

- [x] **Rozhodnutí 1 — Nové/aktualizované závislosti (`Ask first` dle `AGENTS.md`):**
  **Schváleno `2026-12-27` (Ano):** upgrade **`vexflow`** na **`^5.12.0`** (MIT) a přidání **`opensheetmusicdisplay`** **`^3.0.0`** (BSD-3-Clause).
- [x] **Rozhodnutí 2 — Strategie katalogu SF3 bank (Salamander & Splendid Grand):**
  **Schváleno `2026-12-27` (Volba A):** spustit katalog s okamžitě funkčním, SHA-256 ověřeným **`MuseScore_General.sf3` (MIT, OSUOSL)** + **lokálním importem `.sf3`/`.sf2`/`.sfogg`/`.dls`** a **0 placeholder URL**; pro *Salamander Grand Piano V3 SF3 (CC-BY 3.0)* a *Splendid Grand SF3 (Public Domain)* připravit skript/návod pro jejich vlastní publikaci do GitHub Release (`soundbanks-v1`) repozitáře `Bigblue007/InteractivePianoApp` s pevným SHA-256.
- [x] **Rozhodnutí 3 — Umístění OSMD 3 MusicXML prohlížeče v Desktop Shellu:**
  **Schváleno `2026-12-27` (Volba A):** přidat 4. režim scény **`Noty`** v `TopHudBar` (`Volná hra | Falling Notes | Cvičení | Noty`), kde horní část hlavní scény zobrazí scrollovatelnou OSMD 3 partituru s kurzorem (`flex-1 min-h-0 overflow-y-auto`) a spodní část ponechá živou PixiJS klaviaturu se zvýrazněnými notami pod kurzorem; Live VexFlow 5 dvoj-osnova zůstane v `SideDrawer → Akordy`.
- [x] **Rozhodnutí 4 — Ukázková klavírní `.musicxml` miniatura:**
  **Schváleno `2026-12-27` (Volba A):** přibalit 1 malou Public Domain / CC0 klavírní miniaturu (`public/scores/demo-prelude-c.musicxml` — vlastní jednoduchá 8taktová C-dur dvouruční ukázka, `< 15 kB`, CC0) pro okamžité vyzkoušení OSMD 3 a kurzoru jedním kliknutím.

---

## 3. Ochranné mantinely (Guardrails)

- [x] **Fail-Fast:** Všechna nová schémata validována přes Zod v4; žádné tiché polyfilly `||` / `?? ""` ani prázdné `catch` bloky; selhání SHA-256 nebo hlavičky `RIFF/sfbk` okamžitě smaže `.part` soubor a vrátí srozumitelnou chybu.
- [x] **Bezpečnost IPC & Stahování:**
  - `sandbox: true`, `contextIsolation: true`; renderer nikdy nepíše na disk.
  - Stahování výhradně přes `https:` z explicitní doménové bílé listiny (včetně kontroly každého HTTP redirectu), pevný strop `MAX_DOWNLOAD_BYTES` (`512 MB`) a validace `Content-Length` i skutečně přijatých bajtů.
  - Zápis a mazání výhradně uvnitř `userData/soundfonts/` validované přes `resolveSafeRelativePath` + `assertRealPathWithinRoots`.
  - Načítání `.musicxml` / `.xml` / `.mxl` probíhá v rendereru přes `File` API s limitem `15 MB` (bez nevalidovaných IPC cest).
- [x] **Zero `any` / Zero Exceptions:** Úplné odstranění `EX-003` (`SampleManager.tsx`) a `EX-004` (`SampleLibraryManager.ts`) z [CONSTRAINTS.md](../CONSTRAINTS.md) a odstranění výjimky z `eslint.config.mjs`.
- [x] **Výkon & Stabilita Notace:** VexFlow 5 offline (`vexflow/bravura`), `requestAnimationFrame` throttling + dirty-check + `ResizeObserver` + `dispose()`; OSMD 3 `osmd.destroy()` při unmountu (StrictMode-safe) a `setLogLevel('warn')`.
- [x] **UI Layout Guard ([ui-layout-guard-protocol](../../.agents/skills/ui-layout-guard-protocol/SKILL.md)):** `h-screen w-screen overflow-hidden`, `min-w-0` u flex potomků, `min-h-0 overflow-y-auto` u OSMD 3 partitury i Sample Manager modálu, Z-Index stupnice `0–60`, kontrast ≥ `4.5:1`, ověření v rozlišeních `1920×1080` a `1280×720`.
- [x] **Relativní cesty:** `0` absolutních cest v dokumentaci a konfiguraci.

---

## 4. Kontrolní seznam implementace (Tasklist — Vertical Slices)

- [x] **Task 1 (`#35`, `XS`, agent: `antigravity`, závisí na: —):** Upgrade `vexflow@^5.12.0` + instalace `opensheetmusicdisplay@^3.0.0`, kontrola typové kompatibility (`@types/vexflow` vs. `vexflow@5.12.0`), ověření offline `vexflow/bravura` a minimální kompatibilní adaptace stávajícího `ScoreRenderer.ts`.
  - *Soubory:* `package.json`, `pnpm-lock.yaml`, `src/services/score/ScoreRenderer.ts`
  - *Verify:* `pnpm run typecheck && pnpm run lint && pnpm test && pnpm run build`
- [x] **Task 2 (`#36`, `S`, agent: `kilo`, závisí na: —):** Zod v4 kontrakty `src/services/sampleLibrary/schemas/samplePack.schema.ts`, validátor binárních hlaviček `src/services/sampleLibrary/soundFontHeaderValidator.ts` (`RIFF/sfbk/DLS `), katalog `src/services/sampleLibrary/officialSampleCatalog.ts` (s ověřeným `MuseScore_General.sf3` MIT + zapinovaným reálným SHA-256) + unit testy.
  - *Verify:* `pnpm test src/services/sampleLibrary/ && pnpm run typecheck && pnpm run lint`
- [x] **Task 3 (`#37`, `M`, agent: `antigravity`, závisí na: `#36`):** `src/main/samples/SampleStorageService.ts` + `src/main/samples/SampleDownloadService.ts` (HTTPS whitelist + redirect check, `.part` streaming, `AbortController`, SHA-256, hlavička, atomický `rename`, `manifest.json`, bezpečný `uninstall`, `dialog.showOpenDialog` lokální import) + IPC v `src/main/index.ts`, preload v `src/preload/index.ts` & `src/preload/types.d.ts` + Node unit testy.
  - *Verify:* `pnpm test src/main/ && pnpm run typecheck && pnpm run lint && pnpm run build`
- [x] **Task 4 (`#38`, `S`, agent: `kilo`, závisí na: `#36`, `#37`):** `src/services/sampleLibrary/SampleLibraryClient.ts`, `src/stores/useSampleLibraryStore.ts`, dynamická registrace `userData` presetů do `useAudioStore`, metoda `evictCacheEntry()` v `CachedSoundBankLoader` + propojení v `AudioRuntime.ts` + unit testy.
  - *Verify:* `pnpm test src/services/ src/stores/ && pnpm run typecheck && pnpm run lint`
- [x] **Task 5 (`#39`, `S`, agent: `kilo`, závisí na: `#38`):** Přepis `src/components/SampleManager/SampleManager.tsx` (Tailwind v4, 0× `any`, licenční štítky & atribuce, progress + Zrušit, lokální import `.sf3`/`.sf2`, Aktivovat/Odstranit), smazání legacy `SampleLibraryManager.ts` a `SamplePackRegistry.ts`, odstranění `EX-003` a `EX-004` z `docs/CONSTRAINTS.md` a `eslint.config.mjs`.
  - *Verify:* `pnpm run typecheck && pnpm run lint && pnpm test && pnpm run build`
- [x] **Task 6 (`#40`, `S`, agent: `kilo`, závisí na: `#35`):** `src/services/score/schemas/notation.schema.ts` + `src/services/score/midiToStaffMapper.ts` (čistý převod MIDI → houslový/basový klíč, tóniny a předznamenání `#`/`b`, `8va`/`8vb`, split point, dirty-check fingerprint) + unit testy.
  - *Verify:* `pnpm test src/services/score/ && pnpm run typecheck && pnpm run lint`
- [x] **Task 7 (`#41`, `M`, agent: `antigravity`, závisí na: `#35`, `#40`):** `src/services/score/LiveGrandStaffRenderer.ts` (VexFlow 5 `vexflow/bravura`, **treble nahoře / bass dole**, `StaveConnector` `BRACE` + `SINGLE_LEFT` + `SINGLE_RIGHT`, `TextBracket` `8va`/`8vb`, `rAF` throttling + dirty-check + `ResizeObserver` + Dark/Light/Paper téma + `dispose()`) + aktualizace `src/components/ScoreView/ScoreView.tsx` + smazání legacy `ScoreRenderer.ts` + unit testy.
  - *Verify:* `pnpm test src/services/score/ && pnpm run typecheck && pnpm run lint && pnpm run build`
- [x] **Task 8 (`#42`, `M`, agent: `antigravity`, závisí na: `#35`, `#40`):** `src/services/score/OsmdScoreService.ts` (OSMD 3.0.0: `.musicxml`/`.xml`/`.mxl` max `15 MB`, `osmd.destroy()`, `autoResize`, `zoom`, `osmd.cursor`, extrakce `ScoreCursorSnapshot`) + `src/stores/useScoreViewerStore.ts` + propojení zvýraznění not pod kurzorem a Follow / Step-through s `AudioRuntime` / `PianoSceneBridge` + unit testy.
  - *Verify:* `pnpm test src/services/score/ src/stores/ && pnpm run typecheck && pnpm run lint`
- [x] **Task 9 (`#43`, `M`, agent: `antigravity`, závisí na: `#39`, `#41`, `#42`):** `src/components/MusicXmlViewer/MusicXmlViewer.tsx` + 4. režim scény **`Noty`** v `TopHudBar.tsx` / `App.tsx` (split layout: OSMD 3 partitura nahoře + živá PixiJS klaviatura dole, transport kurzoru, zoom, Follow mode, import `.musicxml`/`.mxl` + ukázková CC0 miniatura `public/scores/demo-prelude-c.musicxml`) + aktualizace `docs/ARCHITECTURE.md` a `DiagnosticsModal` (počet nainstalovaných bank).
  - *Verify:* `pnpm run typecheck && pnpm run lint && pnpm test && pnpm run build`
- [x] **Checkpoint (Gate DoD & Vizuální audit):** Kompletní `pnpm run typecheck && pnpm run lint && pnpm test && pnpm run build`, kontrola `0` výjimek v `docs/CONSTRAINTS.md`, `0` absolutních cest v `docs/`, manuální poslechové ověření staženého/importovaného SF3 soundfontu a vizuální audit `ui-layout-guard-protocol` na `1920×1080` a `1280×720`. *(Pozn.: automatizovaný vizuální audit `1920×1080` a `1280×720` PASS; pre-existující PixiJS chyba při tvrdém reloadu evidována jako `#44`.)*

### Paralelní vlny po schválení Gate G2
- **Vlna 1:** paralelně **`#35`** (Task 1, `antigravity`, notace) + **`#36`** (Task 2, `kilo`, sample kontrakty).
- **Vlna 2:** paralelně **`#37`** (Task 3, `antigravity`, Main downloader/storage) + **`#40`** (Task 6, `kilo`, notation schema & mapper).
- **Vlna 3:** paralelně **`#38`** (Task 4, `kilo`, client/store) + **`#41`** (Task 7, `antigravity`, VexFlow 5) + **`#42`** (Task 8, `antigravity`, OSMD 3).
- **Vlna 4:** **`#39`** (Task 5, `kilo`, UI SampleManager & cleanup `EX-003`/`EX-004`).
- **Vlna 5:** **`#43`** (Task 9, `antigravity`, `MusicXmlViewer`, režim `Noty`, `docs/ARCHITECTURE.md`, `DiagnosticsModal`) → **Checkpoint**.
