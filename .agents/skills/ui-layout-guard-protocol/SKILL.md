---
name: ui-layout-guard-protocol
description: "Vizuální audit, ochrana layoutu a prevence přetékání či překrývání prvků v desktop UI. Triggery: layout, ui, css, tailwind, overflow, scroll, překryv, z-index, vizuální audit."
---

# UI Layout Guard & Visual Audit Protocol (Harmonia Desktop)

> **Cíl:** Stabilní desktop-first rozhraní bez nechtěného horizontálního scrollu, bez překrývání HUD ovládacích prvků s klaviaturou/falling notes a s čistou hierarchií vrstev.

---

## 1. Pravidlo 1: Striktní uzavření viewportu (Strict Viewport Containment)

Kořen okna Harmonia Desktop nesmí nikdy nechtěně přetékat mimo viewport:
```tsx
<div className="h-screen w-screen overflow-hidden flex flex-col bg-background text-foreground">
  <Header className="flex-shrink-0" />
  <main className="flex-1 min-h-0 flex overflow-hidden">
    {/* Scéna (Falling Notes / Notace) + Boční panely */}
  </main>
  <PianoDock className="flex-shrink-0" />
</div>
```
- Každý posuvný vnitřní panel (např. knihovna skladeb, AI Coach chat, správce zvuků) **MUSÍ mít `min-h-0 overflow-y-auto`**.
- Žádné negativní margin hacky v `cm`/`mm` ani duplicitní CSS bloky.

## 2. Pravidlo 2: Flexbox Overflow Prevention (`min-w-0`)

- Každý flex potomek s proměnným textem, názvem MIDI zařízení, názvem skladby nebo tabulkou **MUSÍ mít `min-w-0`** (případně `truncate`).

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

## 5. Pravidlo 5: Vizuální verifikace

Při změně layoutu ověř minimálně ve 2 desktop rozlišeních (`1920x1080` a `1280x720`):
- `document.documentElement.scrollWidth <= document.documentElement.offsetWidth`
- žádný překryv modálů nebo dropdownů s transport lištou či klaviaturou
- kontrast ≥ 4.5:1 a viditelný klávesový focus.
