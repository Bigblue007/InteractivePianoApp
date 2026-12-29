# Specifikace: Playwright E2E, vizuální layout & WCAG 2.1 AA Test Suite

- **ID:** `SPEC-e2e-layout-wcag`
- **Status:** `IMPLEMENTED`
- **Datum archivace:** `2026-12-29`
- **Zdrojový návrh:** [2026-12-29-playwright-e2e-wcag-suite.md](../proposals/2026-12-29-playwright-e2e-wcag-suite.md)
- **Vazby:** GitHub Issue `#45` | [CONSTRAINTS.md](../CONSTRAINTS.md) | [ARCHITECTURE.md](../ARCHITECTURE.md)

---

## 1. Přehled architektury

### Konfigurace & Skripty (`playwright.config.ts`, `package.json`)
- **Produkční renderer bez duplicitního buildu:** `webServer` spouští `node ./node_modules/vite/bin/vite.js preview --outDir out/renderer --host 127.0.0.1 --port 4173 --strictPort` přímo nad výstupem `electron-vite build` (s `gracefulShutdown: { signal: 'SIGTERM', timeout: 1000 }` a `PW_SKIP_WEBSERVER=1` pro Electron-only běh).
- **Dva oddělené projekty:**
  - `chromium-renderer` (`pnpm run test:e2e`): headless Chromium se SwiftShader WebGL2 flags (`--use-gl=angle`, `--use-angle=swiftshader`, `--enable-unsafe-swiftshader`, `--ignore-gpu-blocklist`, `--autoplay-policy=no-user-gesture-required`) pro spolehlivé testování PixiJS v8 scény.
  - `electron-smoke` (`pnpm run test:e2e:electron`): přímé spuštění `_electron.launch({ args: ['out/main/index.js'] })` bez závislosti na `webServer`.
- **Izolace test runnerů:** `vitest.config.ts` sbírá pouze `src/**/*.test.{ts,tsx}`, Playwright výhradně `tests/e2e/**/*.spec.ts`. `playwright.config.ts` a `tests/e2e/**/*.ts` jsou pokryty `tsconfig.node.json` (`strict: true`) i `eslint.config.mjs`.

### Testovací sady
- **`tests/e2e/ui-layout.spec.ts`:**
  - Matice `1920×1080` a `1280×720` v Dark i Light režimu (s deterministickým čekáním na `document.getAnimations()` před auditem kontrastu): kontrola `0` `console.error` / `pageerror`, `scrollWidth <= offsetWidth`, přetečení v `TopHudBar` (`<header>`) a `SideDrawer` (`<aside>`) a detekce nechtěných vnořených scrollbarů.
  - Funkční E2E smoke všech 4 režimů scény (`Volná hra | Falling Notes | Cvičení | Noty`), načtení vestavěné CC0 ukázky `demo-prelude-c.musicxml` v OSMD 3, krokování kurzoru (`Další` / `Předchozí` / `Reset kurzoru`), přepnutí `Noty` → `Volná hra` → `Noty` s obnovením partitury a otevření/zavření `DiagnosticsModal` a `SampleManager`.
  - WCAG 2.1 AA audit pomocí `@axe-core/playwright` (`withTags(['wcag2a', 'wcag2aa'])`) s výstupem do `test-results/wcag-audit-report.json`.
- **`tests/e2e/electron-smoke.spec.ts`:**
  - Ověření `window.electronAPI.isElectron === true`, funkční IPC round-trip (`getAppDataPath`, `secrets.isAvailable`), potvrzení `sandbox: true` izolace (`!('require' in window)`, `!('process' in globalThis)`) a `0` `pageerror`.

### CI Pipeline (`.github/workflows/ci.yml` — Varianta A)
- Job `e2e` (`E2E Layout & WCAG (Playwright)`) běží po `validate` na `ubuntu-latest`: `pnpm exec playwright install --with-deps chromium`, `pnpm run build`, `pnpm run test:e2e` a `actions/upload-artifact@v4` (`if: always()`) ukládá `test-results/` na `7` dní.
- Electron IPC smoke (`pnpm run test:e2e:electron`) je určen pro lokální spouštění na vývojovém stroji (bez křehké závislosti na `xvfb-run` v Linux CI).

---

## 2. Datové kontrakty & Guardrails

- **Typy v `tests/e2e/ui-layout.spec.ts`:** `LayoutMetrics`, `WcagViolationSummary`, `WcagViewAuditResult`, `WcagAuditReport`.
- **Výstupní artefakt:** `test-results/wcag-audit-report.json` (zapisován po každém auditu vč. DOM selektorů `targets` u případných nálezů).
- **Guardrails:** `0` `console.error`/`pageerror`, `0` `critical` a `0` `serious` WCAG 2.1 AA nálezů, striktní zákaz `any`, `as unknown as`, `@ts-ignore` a `eslint-disable`, výstupní adresáře `test-results/` a `playwright-report/` jsou v `.gitignore`.

---

## 3. Reálné UI a WCAG chyby zachycené a opravené při zavedení

1. **`src/components/PianoStage/PianoStage.tsx`:** doplněn `role="region"` (oprava WCAG `aria-prohibited-attr`).
2. **`src/components/TopHudBar/TopHudBar.tsx`:** doplněn `aria-label="Průběh skladby"` (oprava WCAG `aria-progressbar-name`) a změna prostředního transport bloku z `min-w-[240px]` na `min-w-0 flex-wrap` (oprava přetečení na `1280×720`, kdy blok v režimu `Falling Notes` překrýval záložku `Cvičení` a blokoval klikání).
3. **`src/components/MusicXmlViewer/MusicXmlViewer.tsx`:** doplněno `role="region" aria-label="Plocha partitury" tabIndex={0}` (oprava WCAG `scrollable-region-focusable`).
4. **`src/components/DiagnosticsModal/DiagnosticsModal.tsx`:** odznak ADR-0001 triggeru změněn na `border border-h-danger/40 bg-h-bg` / `border border-h-success/40 bg-h-bg` (oprava WCAG `color-contrast`).

---

## 4. Ověření

- `pnpm run test:e2e` — **`5/5` PASS** (`20.7s`); `test-results/wcag-audit-report.json`: **`11` pohledů, `totalCritical: 0`, `totalSerious: 0`**.
- `pnpm run test:e2e:electron` — **`1/1` PASS** (`2.3s`).
- `pnpm run typecheck` — **PASS** (`0` chyb).
- `pnpm run lint` — **PASS** (`0` chyb, `0` varování).
- `pnpm test` — **PASS** (`41` test files, `273` tests).
- `pnpm run build` — **PASS**.
