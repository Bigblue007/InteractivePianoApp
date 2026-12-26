# 🔍 Harmonia Desktop — Ultimate QA Report

> **Autor:** Senior QA Architekt / Staff Engineer (AI Agent)
> **Datum:** 2026-06-04
> **Verze analyzované aplikace:** 0.5.1
> **Rozsah:** Kompletní audit — Electron main/preload, React renderer, audio engine, MIDI, UI, song editor

---

## 📊 Executive Summary

**Harmonia Desktop** je architektonicky solidní Electron aplikace s dobře zvoleným stackem (contextBridge, Zustand, SpessaSynth WASM). Projekt je ve fázi MVP s dokončenou migrací na Electron a funkčním audio enginem. Kód obecně dodržuje deklarované standardy z `AGENTS.md`.

### ✅ Co je skvělé
- **Správná Electron bezpečnostní architektura:** `contextIsolation: true`, `nodeIntegration: false`, čistý `contextBridge` s typovými deklaracemi
- **Audio pipeline:** DynamicsCompressorNode na master výstupu, nelineární velocity curve pro MIDI, ořezávání ticha na začátku samplů (`trimStartSilence`)
- **Moderní SF2 syntéza:** SpessaSynth přes AudioWorklet (ne deprecated ScriptProcessorNode)
- **Dobře strukturované Zustand story** s jasným rozdělením odpovědností
- **Sample cachování** s deduplikací napříč SampleLoader/NativeSampleLoader

### 🔥 Co hoří
- **2 kritické memory leaky v audio enginu** (orphaned AudioNodes, race condition v 'ended' eventu)
- **1 bezpečnostní problém** (`sandbox: false`)
- **1 logická chyba** (volání metod na zničeném enginu v `clearAll()`)

---

## 🚨 Kritická zjištění (High/Critical Priority)

### C1 — Memory Leak: Orphaned AudioNodes v SoundFontEngine

**Soubor:** `src/services/audio/SoundFontEngine.ts`, metoda `noteOnPiano()` (ř. ~197-340) a `noteOnDX7()` (ř. ~345-456)

**Popis:** Každé volání `noteOnPiano()` / `noteOnDX7()` vytváří:
- 6× `OscillatorNode`
- 6× `GainNode` (pro obálku každého oscilátoru)
- 1× `GainNode` (mixer)
- 2× `BiquadFilterNode` (lowpass + highshelf / highpass + resonance)

Při `stopNoteImmediately()` (ř. 555) se zastaví oscilátory a smažou reference z Map, ale **filtry a mixer GainNode NEJSOU nikdy odpojeny** od audio grafu. Zůstávají jako orphaned nodes:

```typescript
// Ř. 324-327 SoundFontEngine.ts — filtry se NIKDY neodpojují
mixerGain.connect(filter);
filter.connect(highShelf);
highShelf.connect(this.masterGain);
// ... při stopNoteImmediately() se pouze:
// - zastaví oscilátory (osc.stop())
// - vynuluje gain
// - smaže reference z activeOscillators/activeGainNodes
// ALE filter, highShelf a mixerGain zůstávají v audio grafu!
```

**Dopad:** Při 100+ zahraných notách zůstává v audio grafu 100+ neodpojených BiquadFilter a Gain uzlů. Degraduje výkon — každý uzel v grafu je procesován audio vláknem, i když má nulový vstup.

**Návrh opravy:**
```typescript
// V stopNoteImmediately() — před mazáním referencí:
private stopNoteImmediately(midi: number): void {
  // ... existing oscillator stop code ...
  
  // NOVÉ: Odpojit a vyčistit orphaned audio nodes
  const voice = this.voices.get(midi);
  if (voice) {
    voice.gainNode.disconnect(); // mixer gain
  }
  
  // NOVÉ: Uchovávat reference na filtry a odpojit je
  // (vyžaduje přidat Map<number, { filter, highShelf }> do třídy)
  const filters = this.activeFilters.get(midi);
  if (filters) {
    filters.filter.disconnect();
    filters.highShelf.disconnect();
    this.activeFilters.delete(midi);
  }
  
  // ... existing cleanup ...
}
```

---

### C2 — Memory Leak: Race condition v 'ended' eventu SimpleSampler

**Soubor:** `src/services/audio/SimpleSampler.ts`, metoda `playNoteImmediately()` (ř. ~172-260) a `stopNoteWithReleaseTrigger()` (ř. ~270-330)

**Popis:** `AudioBufferSourceNode` má `addEventListener('ended', ...)`. Když se `noteOff()` zavolá před dokončením samplu, `stopNoteWithReleaseTrigger()` volá `voice.sourceNode.stop()`. Při zastavení přes `.stop()` se `'ended'` event **nemusí vždy vyvolat** (záleží na implementaci prohlížeče), takže `removeVoice()` se nezavolá a voice zůstane v `activeVoices` mapě navždy.

```typescript
// Ř. 248-250 — 'ended' event listener
sourceNode.addEventListener('ended', () => {
  this.removeVoice(midi, voice);
});

// Ř. 291-294 — stopNoteWithReleaseTrigger volá stop()
voice.sourceNode.stop(); // 'ended' event se nemusí spustit při explicitním stop()
```

**Dopad:** Při rychlém hraní (staccato) se hromadí mrtvé voice objekty v `activeVoices` mapě. Časem může dojít k nárůstu paměti.

**Návrh opravy:**
```typescript
// V stopNoteWithReleaseTrigger — explicitně zavolat removeVoice po stop()
private stopNoteWithReleaseTrigger(midi: number): void {
  const voices = this.activeVoices.get(midi);
  if (!voices) return;

  for (const voice of voices) {
    try {
      const now = this.audioContext.currentTime;
      voice.gainNode.gain.cancelScheduledValues(now);
      voice.gainNode.gain.setValueAtTime(0, now);
      voice.sourceNode.stop();
      
      // Přehrát Release Trigger (existující kód)
      // ...
    } catch (e) {
      // ignore
    }
    // NOVÉ: Explicitně odstranit voice bez ohledu na 'ended' event
    this.removeVoice(midi, voice);
  }
  this.activeVoices.delete(midi); // explicitní vyčištění
}
```

---

### C3 — Bezpečnost: `sandbox: false` v Electron BrowserWindow

**Soubor:** `src/main/index.ts`, ř. 14

```typescript
webPreferences: {
  preload: join(__dirname, '../preload/index.mjs'),
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: false  // ⚠️ NESPLŇUJE Electron Security Guidelines
}
```

**Dopad:** Renderer proces nemá sandbox ochranu. V kombinaci s `contextIsolation: true` a `nodeIntegration: false` je riziko částečně mitigováno, ale nesplňuje to oficiální Electron Security Guidelines pro produkční aplikace.

**Návrh opravy:** Změnit na `sandbox: true`. Ověřit, že preload script funguje v sandboxovaném režimu (electron-vite by to měl podporovat). Pokud sandbox nelze zapnout kvůli omezením některé knihovny, zdokumentovat důvod.

---

### C4 — Logická chyba: `usePianoStore.clearAll()` volá metody na zničeném enginu

**Soubor:** `src/stores/usePianoStore.ts`, ř. 51-63

```typescript
clearAll: () => {
    const engine = getAudioEngine();
    if (engine) {
      engine.dispose();        // Zničí engine
      engine.setSustain(false); // ⚠️ Voláno na již zničeném enginu!
    }
    set({ activeNotes: new Set(), sustain: false });
  },
```

**Dopad:** `dispose()` vyčistí všechny vnitřní struktury (sampler = null, synth zničen). Následné volání `setSustain(false)` iteruje přes `sustainPool` a `voices` mapy, které už jsou prázdné — funkčně to neublíží, ale je to logická chyba indikující nedostatečné pochopení lifecycle.

**Návrh opravy:**
```typescript
clearAll: () => {
    const engine = getAudioEngine();
    if (engine) {
      engine.setSustain(false); // NEJDŘÍV uvolnit sustain
      engine.dispose();         // PAK zničit
    }
    set({ activeNotes: new Set(), sustain: false });
  },
```

---

### C5 — Chybějící error handling: UI se aktualizuje i při selhání audio

**Soubor:** `src/stores/usePianoStore.ts`, metoda `noteOn()` (ř. 22-32)

```typescript
noteOn: (midi: MIDINote, velocity = 127) => {
    const transformedVelocity = transformVelocity(velocity);
    const engine = getAudioEngine();
    if (engine) {
      engine.noteOn(midi, transformedVelocity); // Může selhat (není načten soundfont)
    }
    // Stav se aktualizuje vždy, i když zvuk selže:
    set((state) => {
      const newActiveNotes = new Set(state.activeNotes);
      newActiveNotes.add(midi);
      return { activeNotes: newActiveNotes };
    });
  },
```

**Dopad:** Klávesa se vizuálně "zapne", i když zvukový engine selhal nebo není inicializován. Uživatel vidí stisk, ale neslyší tón.

**Návrh opravy:** Přidat návratovou hodnotu z `engine.noteOn()` indikující úspěch, nebo kontrolovat `engine.isLoaded` před vizuální aktualizací.

---

## 🟡 Střední zjištění (Medium Priority / Tech Debt)

### M1 — Porušení standardu: `@ts-ignore`, `as any`, `as unknown as`

**Soubor:** `src/services/audio/SoundFontEngine.ts`, ř. 116, 139 — 2× `@ts-ignore`
**Soubor:** `src/components/MobileNotSupported/MobileNotSupported.tsx`, ř. 12 — `as any`
**Soubor:** `src/services/audio/SoundFontEngine.ts`, ř. 336, 456 — `as unknown as AudioBufferSourceNode`

**Problém:** `AGENTS.md` explicitně vyžaduje "Striktní TypeScript (no `any`)". Tyto výskyty porušují vlastní standard.

**Návrh opravy:**
- `@ts-ignore` na ř. 116 a 139: Nahradit správným typováním — deklarovat `import.meta.env.BASE_URL` v `vite-env.d.ts` a `setSystemParameter` přidat do typů `WorkletSynthesizer` (nebo použít deklaraci rozhraní `patch`).
- `as any`: Použít `screen.orientation as ScreenOrientation` (správný typ z Web API).
- `as unknown as AudioBufferSourceNode`: Odstranit — `voice.sourceNode` by měl být `AudioNode | null`, ne `AudioBufferSourceNode`.

---

### M2 — ScoreRenderer: Zbytečná rekreace VexFlow objektů

**Soubor:** `src/services/score/ScoreRenderer.ts`, metoda `renderNotes()`

**Problém:** Při každé změně aktivních not se vytváří nové `Stave`, `StaveNote`, `Voice`, `Formatter` objekty. Při rychlém hraní (např. 120 BPM, 4 noty na dobu) to znamená ~8 alokací za sekundu. Zatímco to přímo neblokuje audio vlákno (Web Audio API běží v samostatném vlákně), UI thread je zatěžován zbytečným garbage collection.

**Návrh opravy:**
1. Přidat dirty-check: porovnat nové `midiNotes` s předchozími, renderovat jen při změně
2. Použít `requestAnimationFrame` throttling pro omezení frekvence překreslování
3. Zvážit `React.memo` / `useMemo` pro ScoreView komponentu

---

### M3 — MIDI: Chybí automatický hotplug handling

**Soubor:** `src/services/midi/MIDIManager.ts`, metoda `setupEventListeners()` (ř. 152-163)

```typescript
this.access.onstatechange = (event) => {
  const port = event.port;
  if (port && port.type === 'input' && port.state === 'connected') {
    console.log('Nové MIDI zařízení připojeno:', port.name);
    // ⚠️ Neaktualizuje store — uživatel nevidí nové zařízení!
  }
};
```

**Problém:** Při připojení/odpojení MIDI zařízení za běhu aplikace se neaktualizuje `useMIDIStore`. Uživatel musí ručně kliknout na refresh.

**Návrh opravy:**
```typescript
this.access.onstatechange = (event) => {
  const port = event.port;
  if (port?.type === 'input') {
    // Dynamicky importovat store a aktualizovat
    import('../../stores/useMIDIStore').then(({ useMIDIStore }) => {
      const state = useMIDIStore.getState();
      if (port.state === 'connected') {
        state.updateInputState(port.id, 'connected');
      } else if (port.state === 'disconnected') {
        state.updateInputState(port.id, 'disconnected');
      }
    });
  }
};
```

---

### M4 — AudioContextManager.close() definován, ale nikdy nevolán

**Soubor:** `src/services/audio/AudioContextManager.ts`, metoda `close()` (ř. 57-62)

**Problém:** `close()` je statická metoda, která uvolňuje AudioContext zdroje, ale nikde v kódu není volána. Při ukončení aplikace (`app.on('window-all-closed')`) by měl být AudioContext explicitně uzavřen.

**Návrh opravy:**
```typescript
// V src/main/index.ts:
app.on('window-all-closed', function () {
  if (process.platform !== 'darwin') app.quit()
})

// Přidat:
app.on('before-quit', () => {
  BrowserWindow.getAllWindows().forEach(win => {
    win.webContents.send('app-before-quit')
  })
})
```

---

### M5 — Code smell: `as unknown as AudioBufferSourceNode`

**Soubor:** `src/services/audio/SoundFontEngine.ts`, ř. 336, 456

```typescript
this.voices.set(midi, {
  midi,
  gainNode: mixerGain,
  sourceNode: oscillators[0] as unknown as AudioBufferSourceNode, // ⚠️
});
```

**Problém:** `oscillators[0]` je `OscillatorNode`, ne `AudioBufferSourceNode`. Tato typová konverze maskuje strukturální problém — `AudioVoice.sourceNode` by měl být `AudioNode | null`, ne `AudioBufferSourceNode | null`.

**Návrh opravy:** Změnit `AudioVoice.sourceNode` na `AudioNode | null`.

---

### M6 — Song Editor: Destruktivní `importSongs`

**Soubor:** `song-editor/src/stores/useEditorStore.ts`, metoda `importSongs()`

```typescript
importSongs: (songs) => {
  const validSongs = songs.map(...);
  set({ songs: validSongs }); // ⚠️ Přepíše VŠECHNY existující písně!
  get().saveToLocalStorage();
},
```

**Problém:** Import přepíše celý stav, místo aby přidal (merge) nové písně k existujícím. Uživatel, který omylem importuje JSON s 2 písněmi, přijde o všech 20 ručně vytvořených.

**Návrh opravy:** Přidat dialog s volbou "Přidat k existujícím" vs "Nahradit všechny".

---

## 🟢 Nízká zjištění (Low Priority)

### L1 — Produkční console.log
V kódu je 30+ výskytů `console.log`/`console.warn`/`console.error`. Chybí strukturovaný logging mechanismus. Pro produkční build by měly být debug logy odstraněny nebo podmíněny.

### L2 — Duplicitní logika
`src/utils/chordUtils.ts` (funkce `chordToMidiNotes`) a `src/services/chord/ChordDetector.ts` obě používají `@tonaljs/tonal` pro konverzi akordů. Některé konverzní patterny se opakují.

### L3 — SoundFontEngine porušuje SRP
Soubor má ~700 řádků a obsahuje 3 různé audio enginy (syntetický, sampler, SF2/SpessaSynth) v jedné třídě. Každý by měl být samostatnou implementací `SoundFontEngine` interfacu.

### L4 — Hardcodované hodnoty
Gain values (0.7, 1.0, 1.6, 1.8), frekvence filtrů (3000, 5000, 2000), velocity curve exponent (0.55) jsou roztroušené. Měly by být v konfiguračním souboru.

### L5 — Song Editor: `loadFromLocalStorage` v useEffect bez error boundary
Když localStorage obsahuje poškozená data, aplikace tiše spadne. Catch blok pouze loguje chybu.

### L6 — ScoreRenderer na main thread
Vykreslování VexFlow běží na UI threadu. Při velmi rychlém přísunu MIDI událostí (>200 BPM, husté akordy) může způsobovat UI lag, ale neblokuje audio (Web Audio je v samostatném vlákně).

---

## 🗺️ Actionable Roadmap

### Fáze 1 — Okamžitá oprava (1-3 dny)

| Priorita | ID | Úkol | Soubor(y) | Odhad |
|----------|-----|------|-----------|-------|
| 🔥 | C1 | Opravit memory leak orphaned AudioNodes | `SoundFontEngine.ts` | 2h |
| 🔥 | C2 | Opravit race condition v 'ended' eventu | `SimpleSampler.ts` | 1h |
| 🔥 | C4 | Opravit pořadí volání v clearAll() | `usePianoStore.ts` | 15min |
| 🔥 | C5 | Přidat error handling pro selhání noteOn | `usePianoStore.ts` | 1h |
| 🟡 | M4 | Implementovat volání close() při quit | `main/index.ts` | 1h |

### Fáze 2 — Bezpečnost a typová čistota (3-5 dnů)

| Priorita | ID | Úkol | Soubor(y) | Odhad |
|----------|-----|------|-----------|-------|
| 🔥 | C3 | Aktivovat sandbox: true | `main/index.ts` | 2h (vč. testování) |
| 🟡 | M1 | Odstranit @ts-ignore a as any | `SoundFontEngine.ts`, `MobileNotSupported.tsx` | 3h |
| 🟡 | M5 | Opravit typ AudioVoice.sourceNode | `types.ts`, `SoundFontEngine.ts` | 30min |

### Fáze 3 — Stabilizace a výkon (1-2 týdny)

| Priorita | ID | Úkol | Soubor(y) | Odhad |
|----------|-----|------|-----------|-------|
| 🟡 | M2 | Dirty-checking pro ScoreRenderer | `ScoreRenderer.ts`, `ScoreView/` | 4h |
| 🟡 | M3 | MIDI hotplug handling | `MIDIManager.ts`, `useMIDIStore.ts` | 3h |
| 🟡 | M6 | Merge strategie pro Song Editor import | `useEditorStore.ts` | 2h |
| 🟢 | L6 | requestAnimationFrame throttling pro ScoreRenderer | `ScoreRenderer.ts` | 2h |

### Fáze 4 — Refaktoring a architektura (2-4 týdny)

| Priorita | ID | Úkol | Soubor(y) | Odhad |
|----------|-----|------|-----------|-------|
| 🟢 | L3 | Rozdělit SoundFontEngine na 3 třídy | `SoundFontEngine.ts` → `SyntheticEngine.ts`, `SamplerEngine.ts`, `SF2Engine.ts` | 8h |
| 🟢 | L2 | Extrahovat sdílenou logiku do `src/utils/chordUtils.ts` | `chordUtils.ts`, `ChordDetector.ts` | 2h |
| 🟢 | L4 | Extrahovat konfigurační konstanty | Nový `src/config/audioSettings.ts` | 2h |
| 🟢 | L1 | Implementovat strukturovaný logger | Nový `src/utils/logger.ts` | 3h |
| 🟢 | L5 | Přidat ErrorBoundary pro Song Editor | `song-editor/src/App.tsx` | 1h |

---

## 📋 Kontrolní seznam před releasem

- [ ] Všechny AudioNodes jsou odpojeny při noteOff (C1, C2)
- [ ] `sandbox: true` v produkčním buildu (C3)
- [ ] AudioContext je explicitně uzavřen při quit (M4)
- [ ] Nula výskytů `@ts-ignore` a `as any` v `src/` (M1)
- [ ] MIDI zařízení se automaticky detekují při hotplug (M3)
- [ ] `npm run lint` prochází s `--max-warnings 0`
- [ ] `electron-builder` build prošel pro Windows i Linux
- [ ] 30min manuální smoke test: hraní přes MIDI, přepínání nástrojů, sustain pedál