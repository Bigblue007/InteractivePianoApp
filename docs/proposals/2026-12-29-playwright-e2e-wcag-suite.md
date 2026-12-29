# Spec Proposal: Playwright E2E, vizuální layout a WCAG 2.1 AA (axe-core) test suite

- **ID:** `PROP-20261229-playwright-e2e-wcag-suite`
- **Autor / Iniciátor:** Antigravity (Issue #45)
- **Datum návrhu:** 2026-12-29
- **Status:** `IMPLEMENTED` (Gate G2 schválen — Varianta A: Chromium E2E + WCAG v CI, Electron smoke lokálně)
- **Dotčené moduly:** `playwright.config.ts`, `tests/e2e/ui-layout.spec.ts`, `tests/e2e/electron-smoke.spec.ts`, `package.json`, `tsconfig.node.json`, `eslint.config.mjs`, `.gitignore`, `.github/workflows/ci.yml`, `docs/CONSTRAINTS.md`

---

## 1. Záměr a Rozsah (Lastenheft / User Requirements)

### 1.1 Problém a Kontext
Harmonia Desktop (`v0.7.0`) má kompletní unit testování přes Vitest, striktní TypeScript, ESLint a produkční `electron-vite` build, ale chybí jí automatizovaná end-to-end verifikace běžícího UI. U desktopové aplikace s PixiJS v8 (WebGL2), OSMD 3 (MusicXML), více režimy scény, tmavým/světlým motivem a sandboxovaným Electron preloadem je nutné deterministicky zachytit:
- běhové chyby (`console.error`, `pageerror`),
- strukturální layout regrese (`scrollWidth > offsetWidth`, nechtěné vnořené scrollbary, přetečení v `TopHudBar` a `SideDrawer`),
- porušení přístupnosti WCAG 2.1 AA (`critical` / `serious` nálezy),
- funkční rozbití přepínání režimů scény, notového prohlížeče OSMD 3 a modálů,
- rozbití Electron `sandbox: true` izolace nebo IPC mostu `window.electronAPI`.

### 1.2 Klíčové požadavky (Must-Have)
- [x] **`playwright.config.ts` a npm skripty:** Produkční renderer servírovaný přes `node ./node_modules/vite/bin/vite.js preview --outDir out/renderer --host 127.0.0.1 --port 4173 --strictPort`, Chromium spouštěný se SwiftShader WebGL2 flags (`--use-gl=angle`, `--use-angle=swiftshader`, `--enable-unsafe-swiftshader`, `--ignore-gpu-blocklist`) pro headless PixiJS v8. Skripty `test:e2e` a `test:e2e:electron` v `package.json`.
- [x] **Strukturální layout a motivy (`tests/e2e/ui-layout.spec.ts`):** Ověření viewportů `1920×1080` a `1280×720` v Dark i Light režimu — `0` `console.error` / `pageerror`, `scrollWidth <= offsetWidth` na root kontejneru, detekce nechtěných vnořených scrollbarů a kontrola přetečení v `TopHudBar` i `SideDrawer`.
- [x] **Funkční E2E smoke:** Po zavření `WelcomeDialog` (ve web preview režimu) ověřit všechny 4 režimy scény (`Volná hra | Falling Notes | Cvičení | Noty`), načtení `demo-prelude-c.musicxml` v OSMD 3, krokování kurzoru (`Další` / `Předchozí` / `Reset`), přepnutí `Noty` → `Volná hra` → `Noty` se zachováním/obnovením stavu partitury a otevření/zavření `DiagnosticsModal` i `SampleManager`.
- [x] **WCAG 2.1 AA audit (`@axe-core/playwright`):** Kontrola pomocí `withTags(['wcag2a', 'wcag2aa'])` napříč pohledy a modály — `0` `critical` a `0` `serious` nálezů + uložení strukturovaného JSON reportu do `test-results/wcag-audit-report.json`.
- [x] **Lehký Electron IPC smoke (`tests/e2e/electron-smoke.spec.ts`):** Spuštění přes `_electron.launch({ args: ['out/main/index.js'] })`, ověření `window.electronAPI` (`isElectron === true`), `sandbox: true` izolace (absence `window.require` a Node globalů v rendereru), IPC round-trip (`getAppDataPath` / `secrets.isAvailable`) a `0` `pageerror`.
- [x] **CI a hygiena repozitáře:** Nový E2E layout/WCAG job v `.github/workflows/ci.yml` (instalace Playwright Chromium, `pnpm run build`, `pnpm run test:e2e`, upload artefaktu `test-results/` při selhání), doplnění `test-results/` a `playwright-report/` do `.gitignore` a aktualizace `docs/CONSTRAINTS.md`.

### 1.3 Hranice záběru (Out of Scope / Co v této fázi neděláme)
- Pixel-diff screenshot testy (`toHaveScreenshot`) napříč různými OS font renderery.
- Testování fyzických MIDI zařízení a reálného audio výstupu reproduktorů.
- Plná replikace celé UI/WCAG matice uvnitř Electronu v CI bez grafického serveru.

---

## 2. Technické řešení & Datové kontrakty (Pflichtenheft)

### 2.1 Datové struktury & Schémata (TypeScript)
```typescript
export interface LayoutMetrics {
  viewportWidth: number;
  viewportHeight: number;
  theme: 'dark' | 'light';
  documentScrollWidth: number;
  documentOffsetWidth: number;
  topHudOverflowX: boolean;
  sideDrawerOverflowX: boolean;
  unexpectedNestedScrollContainers: string[];
}

export interface WcagViolationSummary {
  id: string;
  impact: 'minor' | 'moderate' | 'serious' | 'critical' | null;
  description: string;
  helpUrl: string;
  nodesCount: number;
}

export interface WcagViewAuditResult {
  view: string;
  theme: 'dark' | 'light';
  viewport: string;
  violations: WcagViolationSummary[];
  criticalCount: number;
  seriousCount: number;
}

export interface WcagAuditReport {
  generatedAt: string;
  tags: string[];
  results: WcagViewAuditResult[];
  totalCritical: number;
  totalSerious: number;
}
```

### 2.2 Zvolené knihovny a závislosti (ověřeno přes Context7)
- `@playwright/test` (verze `^1.58.x` / aktuální npm latest při instalaci, licence Apache-2.0, zdroj: Context7 `/microsoft/playwright`, ověřeno 2026-12-29) — `defineConfig`, `webServer` pro `vite preview`, `_electron.launch` pro Electron smoke test.
- `@axe-core/playwright` (verze `^4.11.x` / aktuální npm latest při instalaci, licence MPL-2.0, zdroj: Context7 `/dequelabs/axe-core-npm`, ověřeno 2026-12-29) — `new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()`.

### 2.3 Architektonický dopad & Komponenty
- **Konfigurace Playwrightu:** `playwright.config.ts` — oddělené projekty:
  - `chromium-renderer` (používá `webServer` nad `out/renderer`, testuje `tests/e2e/ui-layout.spec.ts`),
  - `electron-smoke` (bez závislosti na `webServer`, testuje `tests/e2e/electron-smoke.spec.ts`).
- **Důležitý build detail:** `electron-vite build` zapisuje produkční renderer do `out/renderer` (nikoli `dist/`), takže `vite preview --outDir out/renderer --host 127.0.0.1 --port 4173 --strictPort` nepotřebuje duplicitní `build:web`.
- **Izolace Vitestu vs. Playwrightu:** Ověřit/nastavit, aby `pnpm test` (`vitest run`) vyloučil `tests/e2e/**` a nikdy nespouštěl Playwright `.spec.ts` soubory.
- **TypeScript & ESLint:** `playwright.config.ts` zahrnout do `tsconfig.node.json` a zajistit, aby všechny nové soubory prošly `pnpm run typecheck` i `pnpm run lint` (`--max-warnings 0`).
- **Skripty v `package.json`:**
  - `"test:e2e": "playwright test --project=chromium-renderer"`
  - `"test:e2e:electron": "playwright test --project=electron-smoke"`
- **CI workflow:** `.github/workflows/ci.yml` — samostatný job pro Chromium E2E layout & WCAG nad buildem `out/renderer`.
- **Kvalitní laťka:** `docs/CONSTRAINTS.md` — doplnit vymáhaný řádek pro `pnpm run test:e2e` a změřitelné pokrytí E2E/WCAG.
- **Ignorované výstupy:** `.gitignore` — doplnit `test-results/` a `playwright-report/`.

### 2.4 Open Questions / Nejasnosti
- [x] **Otázka pro Gate G2:** Má `.github/workflows/ci.yml` spouštět v CI pouze Chromium E2E + WCAG (`pnpm run test:e2e`), nebo také `pnpm run test:e2e:electron` pod `xvfb-run`? — **Rozhodnutí (2026-12-29): Varianta A** — v CI běží Chromium E2E + WCAG (`pnpm run test:e2e`); Electron IPC smoke (`pnpm run test:e2e:electron`) je připraven pro lokální spouštění.

---

## 3. Ochranné mantinely (Guardrails)

- [x] **Fail-Fast:** Testy nesmí tiše polyfillovat chybějící DOM prvky ani potlačovat `console.error` / `pageerror`; jakákoli `critical` nebo `serious` WCAG chyba způsobí fail.
- [x] **Bezpečnost:** Žádná tajemství ani API klíče v testech; Electron smoke test explicitně ověřuje `sandbox: true` izolaci (`window.electronAPI.isElectron === true` a absence Node globalů v rendereru).
- [x] **UI Layout:** Ověření `h-screen w-screen overflow-hidden`, `min-w-0` u flex prvků, nepřítomnost horizontálního přetečení v `TopHudBar` a `SideDrawer` a detekce nechtěných vnořených scrollbarů.
- [x] **CONSTRAINTS Floor:** Žádné `as any`, `as unknown as`, `@ts-ignore`, `eslint-disable`, skipnuté testy ani absolutní cesty v dokumentaci a konfiguracích.

---

## 4. Kontrolní seznam implementace (Tasklist — Vertical Slices)

- [x] **Task 1 (`XS`, agent: Antigravity):** Instalace `@playwright/test` a `@axe-core/playwright` (`pnpm add -D`), aktualizace `.gitignore` (`test-results/`, `playwright-report/`) a přidání skriptů `test:e2e` / `test:e2e:electron` do `package.json` (`verify: pnpm exec playwright --version`).
- [x] **Task 2 (`S`, agent: Antigravity):** Vytvoření `playwright.config.ts` (projekty `chromium-renderer` se SwiftShader flags a `electron-smoke`), úprava `tsconfig.node.json` / `eslint.config.mjs` a vyloučení `tests/e2e/**` z Vitestu (`verify: pnpm run typecheck && pnpm run lint && pnpm test`).
- [x] **Task 3 (`M`, agent: Antigravity):** Implementace `tests/e2e/ui-layout.spec.ts` — layout/overflow/nested-scrollbar kontroly pro `1920×1080` a `1280×720` (Dark/Light), funkční smoke všech 4 režimů scény, OSMD 3 `demo-prelude-c.musicxml` + krokování kurzoru + přepnutí `Noty` → `Volná hra` → `Noty`, `DiagnosticsModal`, `SampleManager`, WCAG 2.1 AA přes `@axe-core/playwright` a zápis `test-results/wcag-audit-report.json` (`verify: pnpm run build && pnpm run test:e2e`).
- [x] **Task 4 (`S`, agent: Antigravity):** Implementace `tests/e2e/electron-smoke.spec.ts` (`_electron.launch` nad `out/main/index.js`, ověření `window.electronAPI`, `sandbox: true`, IPC round-trip, `0` `pageerror`) (`verify: pnpm run test:e2e:electron`).
- [x] **Task 5 (`S`, agent: Antigravity):** Zapojení E2E layout/WCAG jobu do `.github/workflows/ci.yml` (s uploadem `test-results/` při selhání) a aktualizace `docs/CONSTRAINTS.md` (`verify: kontrola YAML a relativních cest`).
- [x] **Checkpoint:** Plná verifikace dle Issue #45 a `docs/CONSTRAINTS.md`: `pnpm run typecheck && pnpm run lint && pnpm test && pnpm run build && pnpm run test:e2e`.
