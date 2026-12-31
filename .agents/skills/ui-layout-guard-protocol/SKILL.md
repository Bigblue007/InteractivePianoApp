---
name: ui-layout-guard-protocol
description: "Vizuální audit, ochrana layoutu a prevence přetékání či překrývání prvků v desktop UI. Triggery: layout, ui, css, tailwind, overflow, scroll, překryv, z-index, vizuální audit."
---

# UI Layout Guard & Visual Audit Protocol (Harmonia Desktop)

> **Cíl:** Stabilní desktop-first rozhraní bez nechtěného horizontálního scrollu, bez překrývání HUD ovládacích prvků s klaviaturou/falling notes a s čistou hierarchií vrstev.

---

## 1. Pravidlo 1: Striktní uzavření viewportu a Single-Scroll-Owner

Kořen okna Harmonia Desktop nesmí nikdy nechtěně přetékat mimo viewport a každý pohled má **jediného vlastníka vertikálního scrollu**:
```tsx
<div className="h-screen w-screen overflow-hidden flex flex-col bg-background text-foreground">
  <Header className="shrink-0" />
  <main className="flex-1 min-w-0 min-h-0 flex overflow-hidden">
    {/* Scéna (Falling Notes / Notace) + Boční panely */}
  </main>
  <PianoDock className="shrink-0" />
</div>
```
- **Zákaz `h-[calc(100vh-...)]`:** Výška panelů musí vycházet z flex rodiče (`h-full min-h-0`), nikdy z pevně odečtené výšky hlavičky.
- **Single-Scroll-Owner:** Každý posuvný vnitřní panel (knihovna skladeb, Live Mix, Settings sekce, správce zvuků) **MUSÍ mít `min-h-0 overflow-y-auto`**. Žádný aktivní vertikální scrollovací kontejner nesmí obalovat další dlouhý vertikální scrollovací kontejner.
- Žádné negativní margin hacky v `cm`/`mm` ani duplicitní CSS bloky.

## 2. Pravidlo 2: Flexbox Overflow Prevention (`min-w-0`) & Header bez ořezu

- Každý flex potomek s proměnným textem, názvem MIDI zařízení, názvem skladby nebo tabulkou **MUSÍ mít `min-w-0`** (případně `overflow-hidden truncate`).
- Tlačítka a badge v `<header>` / `TopHudBar` musí používat `whitespace-nowrap`, aby se na užších šířkách nelámaly do 2–3 řádků a nepřetékaly (`header.scrollWidth <= header.clientWidth`).

## 3. Pravidlo 3: Sémantická Z-Index Stupnice (0–60)

Zákaz hodnot typu `z-[9999]`:

| Vrstva | Hodnota | Použití v Harmonia Desktop |
|---|---|---|
| Base / Canvas | `z-0` | Hlavní scéna: Falling Notes Canvas / WebGPU, klaviatura, notová osnova |
| Dropdown / Popover | `z-10` | Výběr nástroje, MIDI zařízení, presetů, akordů |
| Sticky HUD | `z-20` | Horní transport lišta (play/pause, tempo, nahrávání, pedály) |
| Drawer / Side Panel | `z-30` | Výsuvný panel: Knihovna skladeb, AI Coach, Sound Designer, Webkamera overlay |
| Backdrop | `z-40` | Ztmavené pozadí pod modály (`fixed inset-0 bg-black/60`) |
| Modal | `z-50` | Nastavení (OpenRouter klíč, MIDI mapování), Správce zvukových knihoven, In-App Logger |
| Toast / Banner | `z-60` | Kritické chyby audia/MIDI, notifikace o exportu videa |

## 4. Pravidlo 4: Oddělení 60–120 FPS scény od React HUD

- Real-time vykreslování padajících not, podsvícení kláves a částic patří do Canvas/PixiJS vrstvy s vlastním `requestAnimationFrame` tickerem — nesmí spouštět React re-render celé aplikace při každém MIDI `noteOn`/`noteOff`.

## 5. Pravidlo 5: Automatizovaný Playwright + `@axe-core/playwright` Audit

Při změnách shellu, navigace, stylů, témat nebo modálů ověřuj produkční build (`pnpm run test:e2e`):

1. **Testovací matice (nikdy jen výchozí obrazovka):**
   - Všechny klíčové pohledy, záložky `SideDrawer` i modály (`SettingsModal`, `SampleManager`, `DiagnosticsPanel`, `WelcomeDialog`) × **Light i Dark režim** × min. **2–3 desktop rozlišení** (`1920×1080`, `1366×768` / `1280×720`, příp. `1024×768`).
   - Netestuj Light režim jen na úvodní obrazovce — kontrastní chyby se často skrývají na vedlejších záložkách a modálech.
2. **Povinné aserce:**
   - `0` horizontální overflow dokumentu (`scrollWidth <= clientWidth`) i `<header>` / `TopHudBar`,
   - `0` vnořených vertikálních scrollbarů a žádný překryv modálů/dropdownů s transport lištou či klaviaturou,
   - `0` `console.error` a `0` `pageerror`,
   - `0` critical/serious nálezů WCAG 2.1 AA (`wcag2a`, `wcag2aa` přes `@axe-core/playwright`), kontrast ≥ 4.5:1 a viditelný klávesový focus.
3. **Vizuální kontrola screenshotů:**
   - Screenshoty ukládej do `test-results/` (mimo git) a u velkých UI změn zkontroluj klíčové PNG vizuálně.
4. **Lokalizační determinismus (`multi-locale` `cs`/`en`):**
   - V `playwright.config.ts` drž explicitní `locale: 'cs-CZ'`, aby CI v headless `en-US` nerozbíjelo testy.
   - Preferuj stabilní selektory (`id`, `data-testid`, ARIA role) místo textových selektorů v jednom jazyce; u změn textů ověř E2E smoke testem přepnutí jazyka (`cs` ↔ `en`) a `0` horizontálního overflow u delších českých překladů.
