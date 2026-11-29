# SV 1845 Esslingen – Volleyball DJ Soundboard: Technische Gesamtdokumentation

Stand der Analyse: Release **v1.16.1** (`master` @ Commit `1938a35`).  
Zweck: Vollständige, faktenbasierte technische Wissensbasis für UX/UI-, Architektur- und Feature-Analysen ohne direkten Repository-Zugriff.

---

## 1. Release-, Deployment- & Tech-Stack-Steckbrief

### 1.1 Release-Stand, Git-Historie & Versionsquellen
- **Aktiver Branch & Remote:** `master` (aktuell mit `origin/master` unter `https://github.com/Ewo3000/Volleyball-Soundboard.git`), letzter Commit `1938a35` (`fix(v1.16.1): make header scoreboard minimalist and coupled to soundboard buttons`).
- **Git-Tags & Branches:** Im Repository existieren aktuell **keine Git-Tags** (`git tag -l` ist leer). Neben `master` existieren drei lokale Feature-Branches (`feat/action-bar-layout-v1.6` @ `37dbb08`, `feat/soundboard-adjustments` @ `2bcb9cc`, `feat/volleyball-dj-soundboard` @ `bdae2a3`) sowie kein separater `gh-pages`-Branch.
- **Versions-Inkonsistenz:**
  - `version.json`: `"version": "1.16.1"`, `"buildTime": "2026-11-22T01:22:00Z"`
  - `sw.js`: `CACHE_NAME = 'sv1845-dj-v1.16.1'` (Header-Kommentar `Version: 1.16.1`)
  - `js/app.js`: `APP_VERSION = '1.16.1'`
  - `index.html`: Anzeige `SV 1845 Volleyball DJ · v1.16.1` im Einstellungsdialog
  - `package.json`: **`"version": "1.0.0"`** (`"name": "volleyball-dj-sv1845"`, nicht mit Release-Stand `1.16.1` synchronisiert)

### 1.2 Build-, Test- & Hosting-Konfiguration
- **Build-Setup:** Kein Bundler (kein Vite, Webpack, Rollup oder esbuild), kein TypeScript, kein Transpiler, kein CSS-Präprozessor und kein Linter/Formatter (kein ESLint/Prettier). Die Anwendung wird unkompiliert als statisches Vanilla-HTML5/CSS3/ES-Modules-Projekt (`"type": "module"` in `package.json`) ausgeliefert.
- **Abhängigkeiten:** `package.json` deklariert **keine** `dependencies` oder `devDependencies`.
- **Code-Umfang (Produktionsartefakte):** 14 Laufzeitdateien (`index.html`, `manifest.webmanifest`, `version.json`, `sw.js`, `css/app.css`, 8 Module unter `js/`, `assets/logo.jpg`). Der Quellcode (`index.html`, `sw.js`, `css/app.css`, `js/*.js`) umfasst **11.163 LOC** (~345 KB unkomprimiert, zzgl. 42 KB `assets/logo.jpg`).
- **Test- & Dev-Skripte (`package.json`):**
  - `npm test` -> `node --test tests/*.test.js` (nativer Node.js Test Runner, ausgeführt unter Node `v26.13.1` über 19 Testdateien: **165 Tests in 21 Suites, 165 bestanden, 0 fehlgeschlagen, 0 übersprungen**).
  - `npm run serve` -> `npx serve .`
- **CI/CD & Hosting:** Keine `.github/workflows` im Web-App-Repository. Das Repository ist auf direktes statisches Hosting aus `master` (z. B. GitHub Pages ab Root mit relativen Pfaden wie `./`, `./sw.js`, `./version.json`) ausgelegt.

### 1.3 Technologien & genutzte Browser-/Web-APIs
- **Frontend-Stack:** Semantisches HTML5, Vanilla CSS3 (Custom Properties, Grid, Flexbox, `dvh`-Einheiten, `env(safe-area-inset-*)`), natives ECMAScript (ES Modules).
- **Web Audio API:** `AudioContext` / `webkitAudioContext`, `MediaElementAudioSourceNode`, `GainNode`, `BiquadFilterNode` (3-Band-EQ: `lowshelf`, `peaking`, `highshelf`), `DynamicsCompressorNode` (Ceiling-Limiter), `AnalyserNode` (Visualizer & VU-Meter), `OscillatorNode` (Bluetooth-Keep-Alive & SFX-Synth), `AudioBufferSourceNode` & `decodeAudioData` (Loudness-Analyse & Custom-SFX-Overlay).
- **HTML5 Media & Blob/URL API:** `HTMLAudioElement` (`new Audio(objectUrl)`), `URL.createObjectURL()` / `URL.revokeObjectURL()`.
- **Persistenz & Offline-APIs:** `IndexedDB` (`SV1845_DJ_DB`, v1), `localStorage` (Theme-Key `sv1845_theme`), `ServiceWorker` (`navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })`), Cache Storage API (`caches`), Web App Manifest (`manifest.webmanifest`).
- **Hardware-, System- & Dialog-APIs:**
  - Screen Wake Lock API (`navigator.wakeLock.request('screen')`)
  - Media Session API (`navigator.mediaSession.metadata`, `playbackState`, `setActionHandler` für `pause` und `stop`)
  - Fullscreen API (`requestFullscreen` / `exitFullscreen`, bei Auto-Fullscreen zusätzlich `webkitRequestFullscreen`)
  - Native `<dialog>`-API (`showModal()`, `close()`, `closedby="any"` + Pointer-Fallback)
  - File API & Drag and Drop API (`<input type="file" webkitdirectory directory multiple>`, `File.text()`, `File.arrayBuffer()`, `DataTransfer.files`)
  - Vibration API (`navigator.vibrate`), Fetch API (`./version.json`), `matchMedia('(prefers-reduced-motion: reduce)')`, `requestAnimationFrame`.

---

## 2. Architektur, Datenhaltung & Offline-/Sync-Logik

### 2.1 Code-Struktur & Verantwortlichkeiten
| Datei | Umfang | Verantwortung |
| :--- | :--- | :--- |
| `index.html` | 814 LOC (45 KB) | Gesamtes DOM-Gerüst (Splash, Dropzone, Header, 7-Spalten-Grid, Desktop-Footer, Mobile-Pad, Drawer, FX-Overlay, 5 Modals/Dialogs) + synchrones Inline-Theme-Bootscript (Z. 15–35) gegen FOUC. |
| `css/app.css` | 4.377 LOC (102 KB) | Basis-Layout, 3 Themes (`classic`, `m3-expressive`, `light-hall`), Animationen (FX, Splash, Visualizer, Sanduhr), Responsive-Regeln und `@media (forced-colors: active)`. |
| `js/app.js` | 3.782 LOC (124 KB) | Zentraler Controller: Modul-State, DOM-Rendering (`innerHTML`), Event-Delegation, Audio-Lifecycle-Callbacks, Timer, FX-Erzeugung, Scrubber/EQ/SFX/Settings/Context-Modals, Shortcuts, JSON-Backup, Mini-Spielstand, Update-Check, `initApp()`. |
| `js/audio-engine.js` | 925 LOC (28 KB) | `AudioEngine`-Klasse (Web-Audio-Graph, Fade-In/Out, Hard-Cut, EQ-Presets, RMS-Normalisierung `computeNormalizationGain()`, `pickLeastPlayedRandomTrack()`, Analyser-Auswertung, Custom-SFX-Playback, Bluetooth-Keep-Alive). |
| `js/sfx-engine.js` | 267 LOC (10 KB) | `SFX_DEFINITIONS` und `synthesizeOneShotSfx()` zur reinen Web-Audio-Synthese von 6 Stadion-Effekten mit automatischer Node-Trennung. |
| `js/db.js` | 368 LOC (11 KB) | Persistenz-Abstraktion mit `IndexedDBStorageEngine` und `MemoryStorageEngine` (Fallback für Umgebungen ohne `indexedDB`, z. B. Node-Tests) sowie `getDefaultStorage()`. |
| `js/file-loader.js` | 164 LOC (6,1 KB) | `CATEGORY_DEFS` (14 Keys), `SUFFIX_RULES` (15 Regeln), `isSfxFolderPath()`, `detectCategory()`, `cleanTrackTitle()`, `parseTrackFromFilename()`, `categorizeTracks()`. |
| `js/theme.js` | 170 LOC (5,3 KB) | Theme-Verwaltung (`classic`, `m3-expressive`, `light-hall`), `localStorage`-Persistenz, `<meta>`-Tag-Sync (`theme-color`, `color-scheme`), `CustomEvent('themechange')`. |
| `js/demo-sounds.js` | 121 LOC (4,6 KB) | `DEMO_TRACK_DEFINITIONS` (18 Tracks), `generateSineWavBuffer()` (8-Bit Mono 8 kHz PCM RIFF-WAV), `createDemoSoundpack()`. |
| `js/wake-lock.js` | 63 LOC (1,6 KB) | `WakeLockManager` inkl. automatischer Re-Akquise bei `visibilitychange -> visible`. |
| `sw.js` | 112 LOC (3,1 KB) | Service Worker für Pre-Caching, veraltete-Cache-Bereinigung, Cache-First/Network-First-Routing und Offline-Navigationsfallback. |

### 2.2 Audio-Signalgraph (`AudioEngine`)
```text
[HTMLAudioElement]
   └─> MediaElementAudioSourceNode
         └─> trackGain (20ms Fade-In, normGain * customGain, 3s/50ms/80ms Fade-Out)
               └─> eqLow (80 Hz lowshelf)
                     └─> eqMid (1000 Hz peaking, Q=0.9)
                           └─> eqHigh (4000 Hz highshelf)
                                 └─> compressor (DynamicsCompressor: -2 dB, knee 3, ratio 12, attack 15ms, release 150ms)
                                       ▲
   [One-Shot SFX Bus (Synth/Custom)] ──┘
                                       └─> masterGain (Master-Volume 0..1) ──┬─> audioCtx.destination
                                                                             └─> analyser (Side-Tap, fftSize=64)

[Bluetooth Keep-Alive Oscillator (20 Hz Sine, Gain 0.00003)] ───────────────────> audioCtx.destination
```

### 2.3 State-Management
Es gibt kein reaktives State-Framework. Der Zustand liegt in exportierten Modul-Variablen in `js/app.js` und in den Instanzen `audioEngine` / `wakeLock`:
- **Mediathek & Ansicht:** `allTracks` (Array), `categorized` (`Map<categoryId, Track[]>`), `currentZoom` (`70..120`, Default `100`), `isHeaderCollapsed` (`boolean`), `currentSearchQuery` (`string`), `activeTriggerBtn` (`HTMLElement|null`), `contextMenuTrackId` (`string|null`).
- **Playback, Timer & Modi:** `isWarmupMode` (`boolean`), `isStopFading` (`boolean`), `pauseAutoFadeEnabled` (`boolean`, Default `true`), `shortcutsEnabled` (`boolean`, Default `true`), `timeoutRemainingSec`, `pauseRemainingSec`, `pauseTotalSec`, `isUserScrubbing`.
- **Scoreboard:** `isScoreboardVisible` (`boolean`), `scoreboardState` (`{ home: 0, guest: 0 }`), `lastScoreEvent` (`{ side, timestamp } | null`).
- **Rendering-Strategie:** Imperative DOM-Manipulation. Strukturänderungen (Upload, Löschen, Kategorie-/Pin-Änderung, Demo-Load) rufen `renderAll()` auf, was `categorizeTracks(allTracks)` ausführt und Spalten, Drawer, Custom-SFX-Grid, Pause-Slots und Status-Badge via `innerHTML` komplett neu aufbaut.

### 2.4 Datenmodelle & Persistenz-Schicht

#### IndexedDB (`SV1845_DJ_DB`, Version `1`)
1. **Object Store `tracks` (`keyPath: 'id'`):**
   ```json
   {
     "id": "track_1700000000000_abc1234 | demo_<filename>",
     "name": "Original_Dateiname_ACE.mp3",
     "cleanTitle": "Original Dateiname",
     "category": "ass_angriff | block | gegner | sonstiges | spass_extras | timeout | walkon | pause | sixseven | sfx",
     "assignedCategory": "sonstiges_1 | sonstiges_2 | sonstiges_3 | null",
     "suffix": "_ACE",
     "pinned": false,
     "playCount": 0,
     "lastPlayed": 0,
     "blob": "<File | Blob | Uint8Array>",
     "type": "audio/mpeg",
     "normGain": 1.15,
     "customGain": 1.0,
     "normVersion": 2
   }
   ```
   Hinweis: `blob` (Original-Audiodatei) wird vollständig in IndexedDB gespeichert; es gibt kein Streaming von externen Servern.

2. **Object Store `settings` (`keyPath: 'key'`, Datensätze `{ key, value }`):**
   | Key | Typ | Default | Verwendet in |
   | :--- | :--- | :--- | :--- |
   | `volume` | `number` (`0..100`) | `100` | `applyVolume()` / `initApp()` |
   | `sfxVolume` | `number` (`20..100`) | `90` | `applySfxVolume()` / `initApp()` |
   | `autoNormalize` | `boolean` | `true` | `applyAutoNormalize()` / `initApp()` |
   | `eqPreset` | `string` | `'neutral'` | `applyEqPreset()` / `initApp()` |
   | `zoom` | `number` (`70..120`) | `100` | `applyZoom()` / `initApp()` |
   | `headerCollapsed` | `boolean` | `false` | `setHeaderCollapsed()` / `initApp()` |
   | `btKeepAlive` | `boolean` | `false` | `applyBluetoothKeepAlive()` / `initApp()` |
   | `shortcutsEnabled` | `boolean` | `true` | `applyShortcutsEnabled()` / `initApp()` |
   | `scoreboardVisible` | `boolean` | `false` | `setScoreboardVisible()` / `initApp()` |
   | `scoreboardState` | `{ home: number, guest: number }` | `{ home: 0, guest: 0 }` | `persistScoreboardState()` / `initApp()` |

#### `localStorage` & In-Memory-Caches
- **`localStorage`:** Nur `sv1845_theme` (`'classic' | 'm3-expressive' | 'light-hall'`), um das Theme synchron im `<head>` vor dem ersten Paint zu setzen.
- **In-Memory (`AudioEngine`):** `_sfxBufferCache` (`Map<trackId, AudioBuffer>`) für dekodierte Custom-SFX-Puffer; `_fadingChains` (`Set`) für laufende Fade-Out-Ketten; `currentObjectUrl` (`string|null`).
- **URL-State & Backend:** Kein URL-Routing oder Hash-State; kein Backend/Sync-Server. Einziger Netzwerkaufruf im Normalbetrieb ist der optionale Update-Check via `fetch('./version.json?_t=<timestamp>', { cache: 'no-store' })`.

#### Import-/Export-Formate
- **Audio-Import:** Akzeptiert Dateien mit `file.type.startsWith('audio/')` oder Endung `.mp3`, `.wav`, `.ogg`, `.m4a`, `.aac`, `.flac`, `.wma`. Duplikate werden case-insensitiv über `file.name.toLowerCase()` abgewiesen.
- **JSON-Backup (`sv1845-soundboard-backup-YYYY-MM-DD.json`):**
  ```json
  {
    "app": "sv1845-volleyball-dj",
    "version": "1.16.1",
    "exportedAt": "2026-11-24T20:00:00.000Z",
    "settings": {
      "volume": 100,
      "sfxVolume": 90,
      "autoNormalize": true,
      "eqPreset": "neutral",
      "zoom": 100,
      "headerCollapsed": false,
      "theme": "classic",
      "btKeepAlive": false,
      "shortcutsEnabled": true,
      "pauseAutoFade": true,
      "scoreboardVisible": false
    },
    "tracksMeta": {
      "dateiname.mp3": {
        "customGain": 1.2,
        "pinned": true,
        "category": "ass_angriff",
        "suffix": "_ACE",
        "cleanTitle": "Dateiname"
      }
    }
  }
  ```
  - Export enthält bewusst **keine** Audio-Blobs, keine `playCount`-Werte und keinen `scoreboardState`.
  - Import (`importSettingsBackup`) wendet vorhandene `settings`-Felder direkt an und aktualisiert `tracksMeta` für bereits in `allTracks` geladene Tracks (Matching über `track.name.toLowerCase()`).

### 2.5 Offline- & PWA-Caching (`sw.js`)
- **Pre-Cache (`CACHE_NAME = 'sv1845-dj-v1.16.1'`):** `./`, `index.html`, `manifest.webmanifest`, `version.json`, `css/app.css`, `js/app.js`, `js/theme.js`, `js/db.js`, `js/file-loader.js`, `js/audio-engine.js`, `js/sfx-engine.js`, `js/wake-lock.js`, `js/demo-sounds.js`, `assets/logo.jpg`.
- **Lifecycle:** `install` ruft `self.skipWaiting()` auf; `activate` löscht alle Caches mit `key !== CACHE_NAME` und ruft `self.clients.claim()` auf; `message` unterstützt `{ type: 'SKIP_WAITING' }`.
- **Fetch-Strategie (nur `GET`):**
  1. Requests mit `version.json` in der URL: **Network-First** (`fetch(..., { cache: 'no-store' })`) mit Cache-Fallback.
  2. Alle übrigen Requests: **Cache-First** (`caches.match(req)` -> Fallback `caches.match(req, { ignoreSearch: true })` -> `fetch(req)` mit dynamischem Speichern bei `status === 200` und `http*` -> bei Offline-Navigationsrequests/`Accept: text/html` Fallback auf `index.html` bzw. `./`).
- **Manueller Update-Check (`handleCheckUpdate`):** Fragt `./version.json?_t=...` ab und triggert `registration.update()`. Weicht `remoteVersion !== APP_VERSION` ab oder existiert ein `waiting`/`installing` Service Worker, wird per `confirm()` ein Reload angeboten, der alle Caches löscht, `SKIP_WAITING` sendet und `window.location.reload()` ausführt.

---

## 3. Funktionsumfang (Kern-Features & User-Flows)

### 3.1 App-Start, Autoplay-Unlock, Vollbild & Geräteschutz
- **Auslöser:** `DOMContentLoaded` -> `initApp()`.
- **Ablauf:** Startet `#startup-splash` (1.600 ms Auto-Dismiss; sofort überspringbar per Klick, Touch oder `Escape`/`Enter`/`Space`). Lädt Tracks und 10 Settings aus IndexedDB, initialisiert Theme, registriert Service Worker (`./sw.js`, `updateViaCache: 'none'`), bindet Events und rendert die UI.
- **Browser-Restriktionen (Autoplay, Fullscreen, Wake Lock):**
  - Auf das erste `pointerdown`/`touchstart` am `document` (einmalig `{ once: true }`) sowie bei jedem `handlePlayTrack()`/`playOneShotSfx()`/`playOneShotTrack()` wird `audioEngine.initAudioContext()` ausgeführt und bei `suspended`/`interrupted` `audioCtx.resume()` aufgerufen.
  - Ein eigener `statechange`-Listener am `AudioContext` sowie ein `visibilitychange -> visible`-Listener in `js/app.js` reaktivieren einen unterbrochenen `AudioContext` automatisch (z. B. nach Bluetooth-Routing-Wechsel oder Bildschirmsperre).
  - `requestAutoFullscreen()` wird bei Splash-Dismiss sowie einmalig beim ersten `pointerdown` auf `#app` aufgerufen; Ablehnungen durch den Browser werden still abgefangen.
  - `WakeLockManager.requestLock()` wird beim ersten Tap und bei jedem `handlePlayTrack()` angefordert; bei Browsern ohne `navigator.wakeLock` gibt `requestLock()` still `false` zurück.

### 3.2 Mediathek-Import, Kategorisierung & Demo-Soundpack
- **Auslöser:** Button `#btn-load-folder` (`<input type="file" webkitdirectory directory multiple accept="audio/*">`), globales Drag & Drop auf `window` (`#drop-zone`), Demo-Button `#btn-load-demo` oder `#btn-load-sfx-files` im SFX-Dialog.
- **Suffix- & Ordner-Parsing (`js/file-loader.js`):**
  1. Unterordner-Prüfung (priorisiert vor Suffix): Pfad enthält `/(?:^|[\\/])(?:effekte|effects|sfx)[\\/]/i` -> Kategorie `sfx`, Suffix `_SFX`.
  2. Dateiname ohne Endung wird case-insensitiv gegen `SUFFIX_RULES` geprüft:
     - `_ACE` -> `ass_angriff` (und zusätzlich in Map-Key `ace` für Quick-Action *Ass*)
     - `_HIT` / `_ANGRIFF` / `_ASS` -> `ass_angriff`
     - `_BLOCK` -> `block`
     - `_OPP` / `_GEGNER` / `_OPPONENT` -> `gegner`
     - `_SONSTIGES<n>` / `_MISC<n>` -> `sonstiges`
     - `_FUN` / `_SPASS` -> `spass_extras`
     - `_TIMEOUT` -> `timeout`
     - `_WALKON` / `_EINLAUF` -> `walkon`
     - `_PAUSE1`..`_PAUSE4` / `_PAUSE` / `_PAUSENSONG` -> `pause`
     - `_SIXSEVEN` / `_67` -> `sixseven`
     - `_SFX` / `_EFFEKT` / `_EFFECT` -> `sfx`
     - Kein Suffix -> `sonstiges`
  3. `cleanTrackTitle()` entfernt das erkannte Suffix und ersetzt `_` durch Leerzeichen.
  4. `categorizeTracks()` sortiert alle Tracks (**`pinned: true` zuerst**, danach alphabetisch mit `localeCompare(..., 'de', { sensitivity: 'base' })`) und verteilt `sonstiges`-Tracks im Round-Robin-Verfahren auf `sonstiges_1`, `sonstiges_2` und `sonstiges_3`.
- **Demo-Soundpack:** `createDemoSoundpack()` erzeugt 18 synthetisierte 8-Bit-Mono-WAV-Tracks (0,5–1,0 s Sinustöne mit 50 ms Fade-In/Out) über alle Spalten und Quick Actions (keine SFX-Tracks).
- **Validierung & Fehlerverhalten:** Nicht-Audio-Dateien und bereits geladene Dateinamen (`file.name.toLowerCase()`) werden still übersprungen.

### 3.3 Song-Wiedergabe, Fortschritt, Visualizer, STOP & Hard-Cut
- **Direkte Wiedergabe:** Klick auf einen `.song-btn` startet `handlePlayTrack(track)` über Click-Delegation (bewusst nicht `pointerdown`, damit natives Touch-Scrollen in Listen funktioniert).
- **Playback-Pipeline:**
  - Läuft bereits ein Track, wird zuerst `audioEngine.stop(50)` (50 ms Mikro-Fade-Out) ausgeführt.
  - Neuer Track erhält beim Start einen 20 ms exponentiellen Mikro-Fade-In auf `getEffectiveTrackGain(track)`.
  - `track.playCount` wird erhöht, `lastPlayed` aktualisiert, in IndexedDB gespeichert und am Button per `.play-badge` sowie Frische-Status (`data-play-tier="fresh|mid|high"`, ab `playCount >= 2` Klasse `.play-count-high` mit `opacity: 0.68`) angezeigt.
- **Live-Fortschritt & Visualizer:**
  - `startProgressLoop()` aktualisiert alle `250 ms` die CSS-Variable `--play-progress-scale` (`0..1`) auf aktiven Song-Buttons, `#header-now-playing` und `#compact-now-playing` sowie die Zeitanzeige `#compact-now-playing-time`.
  - `startVisualizerLoop()` läuft via `requestAnimationFrame` (auf ~20 FPS / `50 ms` gedrosselt), liest 4 Frequenzbänder + Peak aus `audioEngine.getAudioLevels()` und animiert `.np-bar` (`scaleY`) sowie `#master-vu-fill` (`scaleX` + `.is-hot` bei `peak > 0.72` / `.is-clipping` bei `peak > 0.94`). Deaktiviert sich bei `prefers-reduced-motion: reduce` oder `visibilityState === 'hidden'`.
- **STOP & 2× Hard-Cut (`stopAudio()` / `hardStopAudio()`):**
  - **1. Tap auf STOP (oder Leertaste / MediaSession `pause`/`stop`):** Beendet Warm-Up, Timeout-Timer, Pause-Overlay, Progress/Visualizer-Loops und startet `audioEngine.stop(3000)` (3,0 s exponentieller Fade-Out). STOP-Button erhält `.is-fading-out` mit 3 s ablaufendem gelbem Balken und Text `Fading… (2× = Cut)`.
  - **2. Tap auf STOP während aktivem Fade (`isStopFading || audioEngine.isFadingOut()`):** Löst `hardStopAudio()` -> `audioEngine.hardStop(80)` (80 ms Schnitt aller aktiven/fadenden Ketten) + 260 ms Flash `.is-hard-cut`.
- **Scrubber-Modal (`openScrubberModal()`):** Öffnet bei Klick/Enter/Space auf `#header-now-playing` oder `#compact-now-playing` (nur wenn ein Track aktiv ist). Synchronisiert alle `150 ms` Zeit & Slider (`#scrubber-slider`), bietet `-5s`/`+5s` (`seekRelative`), Drag-Seek mit Vorschauzeit und Pro-Song-Lautstärke (`20–200 %`, Step `5`, persistiert in `track.customGain`).

### 3.4 Spieltags-Quick-Actions, Zufallswahl, FX & Timer
Alle Quick-Action-Buttons nutzen `bindFastTrigger` (`pointerdown` mit 70 ms Debounce und 450 ms Ghost-Click-Sperre):
- **Zufallswahl (`pickLeastPlayedRandomTrack`):** Wählt ausschließlich aus der Teilmenge mit dem niedrigsten `playCount` gleichverteilt zufällig aus.
- **Quick-Actions im Überblick:**
  - `🏐 Ass` (`playAce`): Track mit Suffix `_ACE` + Vollbild-Flammen-FX (`triggerAceAnimation`, 1,8 s) + `+1 SV`.
  - `🛡️ Block` (`playBlock`): Track mit Kategorie `block` / Suffix `_BLOCK` + Vollbild-Schild-FX (`triggerBlockAnimation`, 1,8 s) + `+1 SV`.
  - `⚡ Eigene Punkte` (`playRandomOwn`): Pool `ass_angriff`, `sonstiges`, `sonstiges_1..3` + `+1 SV`.
  - `🛑 Gegnerpunkte` (`playRandomOpponent`): Pool `gegner` + `+1 GAST`.
  - `🚶 Walk-On` (`playWalkOn`): Pool `walkon` / `_WALKON` / `_EINLAUF`.
  - `6 / 7` (`playSixSeven`): Pool `sixseven` / `_SIXSEVEN` / `_67` + Vollbild-Hype-FX + 700 ms `.screen-shake` auf `#app` + `navigator.vibrate([100, 50, 100, 50, 200])`.
  - `⏱ Timeout` (`playTimeout`): Pool `timeout` / `_TIMEOUT` + startet 30 s Countdown (`startTimeoutCountdown(30)`) auf Desktop- & Mobile-Badge (Warnfärbung rot bei `<= 10 s`). Wird automatisch gestoppt, wenn ein Nicht-Timeout-Track gestartet oder STOP gedrückt wird.
  - `☕ Pause 1–4` (`playPauseSlot(1..4)`, mobil nur Slot 1 über `#btn-mobile-pause`): Bevorzugt `_PAUSE<slot>`, sonst Slot-Index aus `pauseTracks`, sonst `pickLeastPlayedRandomTrack(pauseTracks)`. Öffnet `#pause-overlay` über dem Board mit **3:00-Countdown** (`180 s`):
    - Beim Wechsel zwischen Pause 1–4 läuft der Countdown weiter (`forceReset = false`).
    - Warnfärbung ab `<= 15 s`.
    - Controls: `+30s` (`addPauseTime(30)`), `↺ 3:00` (Reset auf 180 s), `Auto-Fade 0:05` (wenn aktiv, löst bei `pauseRemainingSec === 5` automatisch `stopAudio()` aus).
- **Fehlerverhalten bei leeren Kategorien:** Fehlende Pause-Tracks zeigen einen nativen `alert(...)`; alle übrigen Quick-Actions loggen `console.warn(...)` und setzen den Trigger-Button zurück (bei Ass/Block/6-7 laufen FX-Animationen und ggf. Score-Inkrement dennoch).

### 3.5 Warm-Up Auto-Play
- **Auslöser:** `#btn-warmup-toggle`, `#btn-mobile-warmup` oder Taste `U`.
- **Ablauf:** Pool besteht aus `sonstiges*`, `ass_angriff` und `spass_extras` (Fallback: `allTracks`), schließt den gerade beendeten Track aus (`pool.length > 1`) und wählt per `pickLeastPlayedRandomTrack`.
  - Aktiviert bei leerem Player sofort den ersten Song; verknüpft sich über `audioEngine.onTrackEnd` automatisch für Folgesongs.
  - Wird durch `stopAudio()`/`hardStopAudio()` deaktiviert.
  - Setzt `skipAutoScore: true`, zählt also keine Punkte am Spielstand; bei komplett leerer Mediathek erscheint `alert(...)`.

### 3.6 One-Shot SFX-Overlay-Bus (`📢 SFX`)
- **Unabhängiger Overlay-Bus:** Spielt direkt in `compressor || masterGain || destination` — laufende Musik läuft ununterbrochen weiter; mehrfaches schnelles Tippen erlaubt Überlagerung.
- **6 eingebaute Offline-Synth-Effekte (`js/sfx-engine.js`):** `airhorn` (Airhorn), `monster_block` (Block-Boom), `fanfare` (Tröte/Fanfare), `clap` (Stadion-Clap), `drumroll` (Tusch/Wirbel), `charge` (Power-Charge). Alle Oszillatoren/Noise-Buffer werden über `onended` + Sicherheits-Timeout (`totalDuration + 100 ms`) getrennt.
- **Eigene SFX-Dateien:** Werden über Unterordner `effekte/` (`effects/`, `sfx/`), Suffix `_SFX` (`_EFFEKT`, `_EFFECT`), das Kontextmenü oder `#btn-load-sfx-files` importiert. Wiedergabe bevorzugt über im RAM gecachten dekodierten `AudioBuffer` (`_sfxBufferCache`), bei Dekodierungsfehler Fallback auf temporäres `HTMLAudioElement`. Jedes Custom-Pad hat einen `✕`-Button zum direkten Entfernen ohne Rückfrage.
- **Effekt-Lautstärke:** Eigener Slider `#sfx-volume-slider` (`20–100 %`, Default `90 %`, persistiert in IndexedDB).

### 3.7 Auto-Pegel, 5-Preset-Equalizer, Limiter & Bluetooth-Wachhalter
- **Automatische Lautstärke-Angleichung (`autoNormalize`, Default `EIN`):**
  - `computeNormalizationGain(audioBuffer)` (`NORM_VERSION = 2`) berechnet den aktiven RMS über Blöcke à 1.024 Samples (Blöcke unterhalb `-50 dBFS` / `0.00316` werden als Stille ignoriert; bei Puffern > 30 s @ 44,1 kHz Stride 4), zielt auf `TARGET_RMS = 0.25` (~`-12 dBFS`), begrenzt Spitzen anhand `maxPeak` (`(0.99 / maxPeak) * 1.25`) und clampt auf `[0.72, 2.4]`.
  - Berechnung erfolgt asynchron beim erstmaligen Abspielen eines Tracks (`analyzeTrackLoudness`) und wird als `{ normGain, normVersion }` in IndexedDB persistiert. Bei Fehlern (z. B. fehlendes `decodeAudioData` oder korrupter Header) greift `1.0`.
- **5 Equalizer-Presets (`EQ_PRESETS`, 3-Band-BiquadFilter 80 Hz / 1 kHz / 4 kHz):**
  - `neutral` (`0 / 0 / 0 dB`)
  - `stadium` (Stadion / Halle: `+3.5 / -2.0 / +3.0 dB`)
  - `bass` (Bass Boost: `+6.0 / 0.0 / +2.0 dB`)
  - `punch` (Punch & Klarheit: `+3.0 / +2.0 / +4.0 dB`)
  - `warm` (Warm / Lounge: `+2.5 / +0.5 / -2.5 dB`)
- **Bluetooth-Wachhalter (`btKeepAlive`, Default `AUS`):** Startet bei Aktivierung einen unhörbaren 20-Hz-Sinus-Oszillator mit Gain `0.00003` (~`-90,5 dB`) direkt auf `audioCtx.destination`, um Standby/Audio-Sleep-Verzögerungen von Bluetooth-Lautsprechern zu verhindern.

### 3.8 Live-Suche & Song-Kontextmenü
- **Live-Suche:** `#search-input` (Header) und `#drawer-search-input` (Drawer) sind bidirektional synchronisiert. `filterTracks()` matcht case-insensitiv gegen `cleanTitle` und Original-Dateinamen `track.name`, blendet nicht passende Buttons per `.search-hidden` aus, markiert Treffer mit `.search-highlighted` und zählt eindeutige `trackId`s in `#search-results-badge` (`N Treffer`).
- **Song-Kontextmenü (`#track-context-modal`):**
  - **Auslöser:** Touch-Long-Press (`500 ms` auf `.song-btn`/`.track-btn`, Abbruch bei `> 10 px` Touch-Bewegung, 25 ms Haptik-Feedback) oder Rechtsklick (`contextmenu`).
  - **Funktionen:** Anpinnen/Loslösen als Favorit (`⭐` oben in Kategorie), Song-Lautstärke (`20–200 %` + Reset auf `100 %`), Kategorie-Umsortierung über 10 Ziel-Buttons (inkl. `sfx`), Einzel-Entfernung (`confirm()`, stoppt Track falls aktiv, löscht aus Cache & IndexedDB).

### 3.9 Button-gekoppelter Mini-Spielstand
- **Aktivierung:** Optionaler Toggle in `⚙️ Einstellungen` (Default `AUS`), persistiert inkl. aktuellem Punktestand (`scoreboardState`).
- **Kopplungsregeln (nur wenn sichtbar und `!isWarmupMode`):**
  - `+1 SV` (`home`): Kategorien `ass_angriff`, `block`, `sonstiges`, `sonstiges_1..3` sowie Buttons *Ass*, *Block*, *Eigene Punkte*.
  - `+1 GAST` (`guest`): Kategorie `gegner` und Button *Gegnerpunkte*.
  - Keine Zählung bei `timeout`, `walkon`, `pause`, `sixseven`, `sfx`.
- **Fehlerkorrektur & Crunch-Time:**
  - Seitenwechsel innerhalb von `5.000 ms` (`SCORE_CORRECTION_WINDOW_MS`) zieht den vorigen Punkt wieder ab und zählt die neue Seite (`is-corrected`-Flash 900 ms).
  - Erneuter Tap auf dieselbe Seite innerhalb von `5.000 ms` wird dedupliziert (kein Doppelpunkt).
  - `■ STOP` innerhalb von `2.500 ms` (`SCORE_STOP_UNDO_WINDOW_MS`) bzw. Hard-Cut innerhalb von `5.000 ms` nimmt den letzten Punkt zurück.
  - **Crunch-Time (`home >= 24 || guest >= 24`):** Aktiviert `.is-crunch-time` am Scoreboard und hebt angepinnte Favoriten-Songs auf dem Board mit goldenem Rahmen/Glow hervor.

### 3.10 Tastatur-/NumPad-Shortcuts, Backup, Themes & Spieltags-Reset
- **Shortcuts (`handleGlobalKeydown`, abschaltbar in Settings):** Pausieren automatisch, wenn Fokus in `INPUT`/`TEXTAREA`/`SELECT`/`contentEditable`, während `#startup-splash` sichtbar ist, wenn `#scrubber-modal`/`#eq-modal` offen sind oder ein `<dialog open>` aktiv ist (Ausnahme: `S` schließt `#sfx-modal`; `Escape` schließt Scrubber/EQ/native Dialogs).
  - Belegung: `Leertaste` (STOP / 2× Hard-Cut), `A` (Ass), `B` (Block), `E` (Eigene Punkte), `G` (Gegnerpunkte), `T` (Timeout), `W` (Walk-On), `6` / `7` (6/7 Hype), `1`–`4` (Pausensongs 1–4), `S` (SFX-Dialog), `U` (Warm-Up Toggle), `↑` / `↓` (Master-Volume ±5 %), `/` (Fokus auf `#search-input`).
- **Einstellungs-Tools (`⚙️`):** 3 Themes (`classic`, `m3-expressive`, `light-hall`), JSON-Backup Export/Import, einklappbare Shortcut- & Suffix-Spickzettel (`<details>`), Update-Check (`🔄`), `Reset` (setzt alle `playCount` auf 0 + Spielstand auf `0:0`, mit `confirm()`), `🗑 Leeren` (löscht alle Tracks und SFX-Cache, mit `confirm()`).

---

## 4. UI/UX-, Responsive- & Navigations-Inventar (View für View)

### 4.1 Navigations- & Layer-Struktur
Die App ist eine Single-Page-Application ohne URL-Routing. Es existieren **keine Toast-/Snackbar-Komponenten**; Systemmeldungen erfolgen über native Browser-Dialoge (`alert`/`confirm`) sowie direkte Button-States.

| Layer / View | Typ & Element-ID | Sichtbarkeit / Auslöser |
| :--- | :--- | :--- |
| Startup Splash | Vollbild-Overlay `#startup-splash` (`z: 10000`) | App-Start (1,6 s oder Skip) |
| Drag & Drop Zone | Vollbild-Overlay `#drop-zone` (`z: 2000`) | `dragenter` / `dragover` mit Dateien |
| App-Header | Permanenter Top-Bereich `#main-header` (`z: 100`) | Immer sichtbar (`#header-banner` einklappbar) |
| 7-Spalten-Board | Hauptansicht `#columns-grid` | Desktop & Tablet Landscape (`> 768px` & Landscape) |
| Quick-Action-Footer | Permanenter Footer `#quick-actions-bar` (`z: 500`) | Desktop & Tablet Landscape |
| Mobile Quick-Pad | Hauptansicht `#mobile-view` | `@media (max-width: 768px), (orientation: portrait)` |
| Alle-Songs-Drawer | Slide-Up-Fullscreen-Drawer `#all-songs-drawer` (`z: 1000`) | Button `#btn-open-drawer` im Mobile-Pad |
| Satzpausen-Overlay | Container-Overlay `#pause-overlay` (`z: 450`) | Aktiver Pausensong über `#board-container` |
| Vollbild-FX-Overlay | Klicktransparentes Overlay `#fx-overlay` (`z: 9999`) | Ass, Block oder 6/7 (1,8 s Dauer) |
| Scrubber-Modal | Div-Modal `#scrubber-modal` (`z: 5000`) | Klick auf `#header-now-playing` / `#compact-now-playing` |
| Sound-/EQ-Modal | Div-Modal `#eq-modal` (`z: 5000`) | Button `#btn-eq-menu` |
| SFX-Dialog | Natives `<dialog id="sfx-modal">` | Button `#btn-sfx-menu` / `#btn-mobile-sfx` / Taste `S` |
| Einstellungs-Dialog | Natives `<dialog id="settings-modal">` | Button `#btn-settings-menu` (`⚙️`) |
| Song-Kontextmenü | Natives `<dialog id="track-context-modal">` | Long-Press (500 ms) oder Rechtsklick auf Song-Button |

### 4.2 Detail-Inventar pro View & Komponente

1. **Startup Matchday Splash (`#startup-splash`)**
   - *Zweck:* Visueller Matchday-Einstieg für 1.600 ms.
   - *Elemente:* Hex-Grid, 2 schwenkende Spotlights (`.spotlight-left`/`.spotlight-right`), Glow, 2 Shockwave-Ringe, rotierender Ring + Vereinslogo (`assets/logo.jpg`), Titel („SV 1845 ESSLINGEN / VOLLEYBALL DJ / Ready for Matchday“), 9-Balken-CSS-Equalizer, Hinweistext „Tippen zum Überspringen“.
   - *Interaktionen:* Click, Touch (`touchend`) oder `Escape`/`Enter`/`Space` blendet Splash sofort aus (`0,35 s` Fade) und ruft `requestAutoFullscreen()` auf.

2. **Drag & Drop Overlay (`#drop-zone`)**
   - *Zweck:* Visuelles Drop-Target für lokale Audiodateien/Ordner.
   - *Elemente:* Gestrichelter Rahmen, Icon `📥`, Überschrift & Hinweistext.
   - *Interaktionen:* `window` `dragenter`/`dragover`/`dragleave`/`drop` (mit `dragCounter` gegen Flackern bei Kindelementen); `drop` lädt Dateien in `processSelectedFiles()`.

3. **App-Header (`#main-header`)**
   - *Zweck:* Markenheader, Import-Aktionen, Suche, Lautstärke, Audio-/Tool-Steuerung und Statusanzeige.
   - *Sichtbare Elemente:*
     - **Einklappbares `#header-banner`:** Logo + Titel (`SV 1845 ESSLINGEN - VOLLEYBALL DJ`), aktive `#header-now-playing`-Pill (4-Balken-Live-Visualizer, „Aktuell läuft:“, Titel, unterer Fortschrittsbalken), `#track-count-status` („Keine Songs geladen“ / „1 Song geladen“ / „N Songs geladen“), `#btn-load-demo` (`✨ Demo-Sounds`), `#btn-load-folder` (`📁 Songs laden / Ordner auswählen`).
     - **Permanente `#header-controls`-Leiste:**
       - Links: `#btn-toggle-header` (`Kopf ein / aus`), `.zoom-controls` (`−`, `100%`, `+`).
       - Mitte: `.search-wrapper` (`#search-input`, Clear-Button `#btn-search-clear`, `#search-results-badge` `0 Treffer`), `#compact-now-playing` (sichtbar bei eingeklapptem Kopf oder mobil bei aktivem Track; zeigt Visualizer, Titel, Laufzeit & Fortschrittsbalken), `#header-scoreboard` (`SV 0 : 0 GAST`, sichtbar wenn aktiviert).
       - Rechts: `.volume-group` (Slider `#volume-slider` `0–100`, Prozentwert `#volume-display`, Live-VU-Meter `#master-vu-meter`), `#btn-warmup-toggle` (`🔁 Warm-Up`), `#btn-sfx-menu` (`📢 SFX`), `#btn-eq-menu` (`🎛️ Sound / EQ` bzw. `🎛️ EQ: <Preset>`), `#btn-fullscreen` (`Vollbild`), `#btn-settings-menu` (`⚙️`).
   - *Responsive:* Auf Mobile Portrait (`<= 768px` oder Portrait) ist `#header-banner` per `display: none !important` komplett ausgeblendet; in `#header-controls` werden `#btn-toggle-header`, `.zoom-controls`, `#btn-warmup-toggle` und `#btn-sfx-menu` ausgeblendet, Suchfeld rutscht in eigene Zeile (`order: 1`). Zwischen `769px` und `1120px` (Tablet Landscape) schrumpfen Slider (`60px`), VU-Meter (`28px`) und Tool-Paddings.

4. **7-Spalten-Soundboard-Grid (`#columns-grid`)**
   - *Zweck:* Übersichtliches Desktop-/Tablet-Landscape-Pult für alle kategorisierten Songs.
   - *Layout:* CSS Grid `repeat(7, 1fr)` mit flexibel scrollenden Spalten (`.column-tracks` `overflow-y: auto`):
     - Spalte 1: `Ass / Angriff` (`ass_angriff`, Blau)
     - Spalte 2: `Block` (`block`, Magenta)
     - Spalte 3: `Gegner` (`gegner`, Rot)
     - Spalten 4–6: `.sonstiges-group` (`grid-column: span 3`, Smaragdgrün) mit gemeinsamem Header (`Sonstiges` + `#sonstiges-total-count`) und 3 Sub-Spalten (`sonstiges_1..3` ohne eigene Header)
     - Spalte 7: `Spaß & Extras` (`spass_extras`, Violett)
   - *Song-Button (`.song-btn`) & Empty State:* Empty State `.column-empty` („Keine Songs“). Jeder Button zeigt optional `⭐`, max. 2-zeiligen Titel (`-webkit-line-clamp: 2`), `.play-badge` (rechts) und am unteren Rand die Fortschrittslinie (`::after`). Zustände: `.is-playing` (blau pulsierend), `.has-played`, `.play-count-high` (ab `2×` abgedimmt auf `0.68`, amber Badge), `.is-pinned` (amber linker Rand), `.search-highlighted`, `.search-hidden`.
   - *Interaktionen:* Klick -> abspielen; Touch-Long-Press (500 ms) oder Rechtsklick -> `#track-context-modal`; Zoom-Skalierung `70–120 %` via `transform: scale()`.

5. **Desktop/Tablet Quick-Action-Footer (`#quick-actions-bar`)**
   - *Zweck:* Ein-Klick-Zugriff auf Spielereignisse und STOP am unteren Bildschirmrand (`min-height: clamp(130px, 17dvh, 160px)`).
   - *Layout (4 Gruppen horizontal):*
     1. `.stacked-group` (2×1 vertikal): `⏱ Timeout` (Amber, inkl. `#timeout-countdown-desktop` Badge) + `🚶 Walk-On` (Vereinsblau).
     2. `.pause-slots-group` (2×2 Grid): `☕ Pause 1` bis `☕ Pause 4` (Slate; Tooltip zeigt geladenen Songtitel oder `(nicht geladen)`).
     3. Haupt-Aktionsgruppe: `6 / 7` (Orange), `🏐 Ass (Eigenes Team)` (Blau), `🛡️ Block (Eigenes Team)` (Magenta), `Eigene Punkte (Zufall)` (Indigo), `Gegnerpunkte (Zufall)` (Indigo).
     4. STOP-Button (`#btn-stop`, Signalrot, `min-width: clamp(80px, 9vw, 130px)`).
   - *Interaktionen:* Alle Buttons via `bindFastTrigger` (`pointerdown` + Ghost-Click-Schutz). Bei `<= 768px` oder Portrait per `display: none !important` ausgeblendet.

6. **Mobile Portrait Quick-Pad (`#mobile-view`)**
   - *Zweck:* Daumen-optimierte Hochformat-Ansicht für Smartphones.
   - *Layout:*
     - `.mobile-top-actions` (3-spaltig `1fr auto auto`): `📂 Alle Songs & Kategorien` (`#btn-open-drawer`), `📢 SFX` (`#btn-mobile-sfx`), `🔁 Warm-Up` (`#btn-mobile-warmup`).
     - `.mobile-quick-grid` (2×4 Grid, `min-height: 58px` je Button): `🏐 Ass`, `🛡️ Block`, `⚡ Eigene Punkte`, `🛑 Gegnerpunkte`, `⏱ Timeout` (mit `#timeout-countdown-mobile`), `🚶 Walk-On`, `🔥 6 / 7`, `☕ Pausensong` (triggert Pause-Slot 1).
     - Vollbreiter `■ STOP`-Button (`#btn-mobile-stop`, `min-height: 72px`).

7. **Vollbild-Drawer „Alle Songs & Kategorien“ (`#all-songs-drawer`)**
   - *Zweck:* Komplette Songliste auf Smartphones/Portrait-Geräten.
   - *Layout:* Fixed Slide-Up-Panel (`transform: translateY(100%)` -> `0` bei `.open`), Header mit Titel, synchronisiertem Suchfeld `#drawer-search-input` + Clear-Button `#btn-drawer-search-clear` und Schließen-Button `✕` (`#btn-close-drawer`). Body rendert 9 Kategoriegruppen (`ass_angriff`, `block`, `gegner`, `sonstiges`, `spass_extras`, `timeout`, `walkon`, `pause`, `sixseven` — ohne `sfx`), jeweils mit Empty State „Keine Songs“.
   - *Interaktionen:* Klick, Long-Press (500 ms) und Rechtsklick auf Song-Buttons analog zum Grid.

8. **Satzpausen-Overlay (`#pause-overlay`)**
   - *Zweck:* Sperrt versehentliche Board-Taps während der Satzpause und zeigt die Pausenuhr.
   - *Layout:* Halbtransparentes Backdrop (`backdrop-filter: blur(8px)`) über `#board-container`, zentrierte Karte mit animierter Sanduhr (`⏳`), Titel „SATZPAUSE“, Trackname (`#pause-overlay-track-name`), Countdown-Box (`3:00` in `tabular-nums`, Balken `#pause-countdown-fill`, Controls `+30s`, `↺ 3:00`, `Auto-Fade 0:05`), Hinweis „Musik stoppen über ■ STOP“. Footer (`#quick-actions-bar`, `z: 500`) liegt über dem Overlay (`z: 450`), sodass STOP und Pause-Slots 1–4 bedienbar bleiben.

9. **Vollbild-FX-Overlay (`#fx-overlay`)**
   - *Zweck:* Klicktransparente (`pointer-events: none`) Spiel-Visualisierung über der gesamten App (`z: 9999`) für 1,8 s (1,4 s Anzeige + 0,4 s `.fx-fade-out`).
   - *Varianten:* Flammen (`🔥 ASS! 🔥` mit 4 Feuersäulen, 8 Funken, radialer Schockwelle & SVG-Volleyball), Schild (`🛡️ BLOCK! 🛡️` mit Hex-Raster, 6 Funken, 2 Schockwellen & SVG-Schild), 6/7-Hype (`MATCHDAY HYPE / 6 / 7 / HYPE!` mit Strahlenkranz, 2 Ringen, 8 Funken, `#app.screen-shake` & Vibration).

10. **Scrubber-Modal (`#scrubber-modal`, `<div>`)**
    - *Zweck:* Spulen und individuelle Lautstärkeanpassung des aktuell laufenden Tracks.
    - *Elemente:* Badge `SPULEN`, Songtitel, Zeitreihe (`0:00` / `0:00`), Range-Slider `#scrubber-slider` (`0..100`, Step `0.1`), `⏪ -5s` / `+5s ⏩`, Sektion `🔊 Song-Lautstärke` (`#scrubber-gain-slider` `20..200`, Step `5`, `Reset` auf `100%`), Schließen `✕`.
    - *Interaktionen:* Backdrop-Klick, `✕`, `Escape`, automatisches Schließen bei Track-Stopp/-Ende.

11. **Sound- & Equalizer-Modal (`#eq-modal`, `<div>`)**
    - *Zweck:* Klanganpassung und Auto-Pegel-Steuerung.
    - *Elemente:* Badge `SOUND & EQ`, Toggle-Zeile `⚖️ Automatische Lautstärke (Auto-Pegel)` (`#btn-auto-norm`, `EIN`/`AUS`), 5 Radio-Preset-Karten (`Neutral`, `Stadion / Halle`, `Bass Boost`, `Punch & Klarheit`, `Warm / Lounge`) mit Icon, Titel und Beschreibung.
    - *Interaktionen:* Backdrop-Klick, `✕`, `Escape`.

12. **One-Shot-SFX-Dialog (`#sfx-modal`, `<dialog>`)**
    - *Zweck:* Abspielen von Overlay-Effekten ohne Unterbrechung der Musik.
    - *Elemente:* Badge `ONE-SHOT SFX`, Hinweistext, Sektion `🎵 Eigene Effekte` mit Button `📁 Effekte laden` (`#btn-load-sfx-files`) und Grid `#sfx-custom-pads-grid` (Empty State oder Custom-Pads mit Lösch-Button `✕`), 6-Pad-Grid für Synth-Effekte (2 Spalten `< 520px`, 3 Spalten `>= 520px`), Slider `📢 Effekt-Lautstärke` (`20–100 %`).
    - *Interaktionen:* Pads reagieren via `pointerdown`/`click` mit 260 ms `.is-firing`-Feedback; Schließen über `✕`, Light-Dismiss (nativ `closedby="any"` oder Pointer-Fallback), `Escape` oder Taste `S`.

13. **Einstellungen- & Werkzeug-Dialog (`#settings-modal`, `<dialog>`)**
    - *Zweck:* Zentrale Konfiguration, Hilfe und Wartung (`max-height: 74dvh` scrollbarer Body).
    - *Sektionen:*
      1. **Design-Theme:** Kompakter Zyklus-Button (`🎨`) + 3-spaltige Direktauswahl (`🌙 Klassisch`, `✨ M3 Expressive`, `☀️ Helle Halle`).
      2. **Spieltags-Optionen:** `🔊 Bluetooth-Wachhalter` (`EIN`/`AUS`), `🏐 Mini-Spielstand im Header` (`↺ 0:0` + `EIN`/`AUS`), `⌨️ Tastatur- & NumPad-Shortcuts` (`EIN`/`AUS`).
      3. **Backup:** `📤 Backup exportieren` & `📥 Backup importieren` (`.json`).
      4. **Spickzettel (`<details>`):** Einklappbare Tabellen für Tastatur-Shortcuts und Suffix-/Ordnerregeln.
      5. **System & Updates:** Anzeige `SV 1845 Volleyball DJ · v1.16.1` + Button `🔄` (`#btn-check-update`).
      6. **Gefahrenzone:** `Reset` (Play-Counts & Spielstand) und `🗑 Leeren` (alle Songs entfernen).

14. **Song-Kontextmenü-Dialog (`#track-context-modal`, `<dialog>`)**
    - *Zweck:* Nachbearbeitung einzelner Songs ohne Umbenennen auf Dateiebene.
    - *Elemente:* Songtitel, Meta-Zeile (`<Kategorie> · <N>× gespielt`), Button `⭐ Als Favorit oben anpinnen` (`#btn-context-pin`), Song-Lautstärke-Slider (`20–200 %` + `Reset`), 2-spaltiges Grid mit 10 Zielkategorien (inkl. `📢 Effekt (SFX)`), Button `🗑 Diesen Song entfernen`.

### 4.3 Responsive-Breakpoints & Design-System
- **Breakpoints (`css/app.css`):**
  - `@media (max-width: 768px), (orientation: portrait)` -> schaltet Desktop-Grid & -Footer aus und Mobile-Pad ein, vereinfacht Header.
  - `@media (max-width: 1120px) and (min-width: 769px) and (orientation: landscape)` -> kompakte Header-Controls für 10"-Tablets.
  - `@media (min-width: 520px)` -> SFX-Pad-Grid von 2 auf 3 Spalten.
  - `@media (prefers-reduced-motion: reduce)` -> reduziert Teile der CSS-Animationen und stoppt den JS-Visualizer.
  - `@media (forced-colors: active)` -> erzwingt `ButtonText`-Rahmen und `Highlight`-Outlines für Windows High Contrast.
- **Typografie & Ergonomie:** System-Font-Stack (`--font-sans`), `font-size: 15px` Basis, `tabular-nums` auf Zählern/Uhren, `100dvh`, `overscroll-behavior: none`, `touch-action: manipulation`, `env(safe-area-inset-*)`.
- **3 Themes (`js/theme.js` & `css/app.css`):**
  - `classic`: Dunkelblaues Schiefer-UI (`--bg-primary: #0B0F17`, `--bg-secondary: #121824`, `--bg-surface: #1E293B`), Vereinsblau `#1B75BC`, Flammrot `#E53935`, Radien `6/10/14px`.
  - `m3-expressive`: Tonale dunkle Flächen (`#0A0E17`, `--surface-container: #152033`), größere Squircle-/Pill-Radien (`18px`/`26px`/`9999px`/`28px`) und elastische Federkurve `cubic-bezier(0.34, 1.56, 0.64, 1)` (`0.28s`) mit `scale(0.92)`/`scale(0.95)` beim Tippen.
  - `light-hall`: Tageslicht-/Hallen-Kontrast (`--bg-primary: #E2E8F0`, `--bg-surface: #FFFFFF`, `--text-white: #0F172A`, `color-scheme: light`) mit verstärkten Rahmen und abgedunkelten Akzenttexten.

---

## 5. Bekannte Limitierungen, Workarounds & Code-Auffälligkeiten

### 5.1 Kritische UX-/Funktionsbrüche
1. **Kein Song-/Demo-Import im Mobile-Portrait-Modus:** `@media (max-width: 768px), (orientation: portrait)` blendet `#header-banner` via `display: none !important` aus (`css/app.css:1549–1552`). Da `#btn-load-folder`, `#btn-load-demo` und `#track-count-status` ausschließlich dort liegen, lassen sich auf Smartphones oder hochkant gehaltenen Tablets weder Songs noch das Demo-Pack laden (ausgenommen Custom-SFX über `#sfx-modal` oder Desktop-Drag-&-Drop).
2. **Mobile Pause-Slots 2–4 fehlen im Quick-Pad:** `#btn-mobile-pause` ruft hart `playPauseSlot(1, btnMobilePause)` auf (`js/app.js:3222`). Die Slots `_PAUSE2`..`_PAUSE4` sind auf Mobile Portrait nicht direkt ansteuerbar, sondern nur über den Drawer.
3. **`pauseAutoFade` wird nicht persistiert:** `pauseAutoFade` ist Teil des JSON-Backups (`js/app.js:2301, 2358`), aber `setPauseAutoFade()` (`js/app.js:1229–1237`) ruft kein `saveSetting()` auf und `initApp()` lädt keinen gespeicherten Wert. Bei jedem App-Neustart fällt die Option auf `true` zurück.

### 5.2 Accessibility-, Modal- & CSS-Auffälligkeiten
4. **Inkonsistente Modal-Technik & fehlender Focus-Trap:** `#sfx-modal`, `#settings-modal` und `#track-context-modal` nutzen natives `<dialog>` (`showModal()`), während `#scrubber-modal` und `#eq-modal` einfache `<div>`-Overlays ohne Focus-Trap oder `inert`-Steuerung sind. `#all-songs-drawer` besitzt weder Escape-Schließen noch Fokus-Management und listet keine `sfx`-Tracks.
5. **Zoom-Deaktivierung per Viewport-Meta:** `<meta name="viewport" content="..., maximum-scale=1.0, user-scalable=no">` (`index.html:5`) verhindert Browser-Pinch-Zoom (WCAG-Einschränkung).
6. **CSS-Fehler & unvollständiges `prefers-reduced-motion`:**
   - `css/app.css:2613` referenziert `color: var(--flame-gold);` für `.splash-title`, die nirgends definiert ist (Fallback auf Weiß).
   - `css/app.css:846–847` stylt `.column-count-badge, .column-count`, während `index.html` und `js/app.js:158, 210` ausschließlich `.col-count` verwenden (in `m3-expressive` und `light-hall` wird `.col-count` zwar überschrieben, im `classic`-Theme fehlt das Pill-Basisstyling).
   - `.btn-stop` nutzt `height: clamp(108px, 14vh, 140px)` statt `14dvh` (`css/app.css:1412`).
   - `@media (prefers-reduced-motion: reduce)` deaktiviert keine Vollbild-FX (`.fx-flame-*`, `.fx-shield-*`, `.fx-sixseven-*`), keinen `.screen-shake`, kein `pulse-playing-glow`, kein `hourglass-flip` und keine `.splash-spotlight`/`.splash-ring`-Animationen.
7. **CSS-`transform: scale()`-Zoom:** `applyZoom()` skaliert `#columns-grid` nur visuell (`css`-Transform, `js/app.js:835`), ohne Layout-Höhe/-Breite anzupassen — unter `100 %` entsteht Leerraum, über `100 %` entsteht Clipping bzw. Scroll-Versatz.

### 5.3 Audio-, Performance- & Speicher-Engpässe
8. **Main-Thread-Dekodierung während Playback-Start:** `handlePlayTrack()` startet `audioEngine.analyzeTrackLoudness(track)` parallel zu `audioEngine.playTrack(track)` (`js/app.js:744–757`). Bei großen MP3/FLAC-Dateien dekodiert `decodeAudioData()` den gesamten Track auf dem Main-Thread und ändert `trackGain` beim Abschluss abrupt via `setValueAtTime` mitten im laufenden Song.
9. **Unbegrenzter Custom-SFX-Buffer-Cache:** `audioEngine._sfxBufferCache` (`js/audio-engine.js:159, 825`) hält dekodierte unkomprimierte `AudioBuffer` ohne Größen- oder LRU-Limit im RAM (erst beim einzelnen Löschen oder `clearAll` geleert).
10. **Synchronisationslücke bei `stop(3000)` & Songwechsel:** `AudioEngine.stop(3000)` setzt `currentTrack = null` und feuert `onTrackStop()` sofort beim Start des 3-Sekunden-Fades (`js/audio-engine.js:597–604`). Die UI zeigt den Song sofort als gestoppt und schließt den Scrubber, obwohl das Audio noch 3 s ausfadet. Beim schnellen Songwechsel löst `playTrack()` synchron `stop(50)` -> `onTrackStop()` aus, gefolgt von `onTrackStart()`.
11. **Master-Volume-Fallback ohne `AudioContext`:** In `AudioEngine.setMasterVolume()` wird im Fallback-Zweig ohne `AudioContext` `this.currentAudioElement.volume = this.volume` gesetzt und `getEffectiveTrackGain(this.currentTrack)` ignoriert (`js/audio-engine.js:385–386`).
12. **Vollständige DOM-Neuzeichnung & Monolith-Code:** `renderAll()` baut Spalten, Drawer und Custom-SFX-Pads komplett über `innerHTML` neu auf, wodurch Scrollpositionen verloren gehen. `js/app.js` (3.782 LOC) bündelt UI-Rendering, Event-Handling, Timer, Audio-Orchestrierung und Business-Logik in einer Datei ohne Minifizierung/Bundling.

### 5.4 Browser-, Datei- & Logik-Edge-Cases
13. **Ordner-Input (`webkitdirectory`) & Duplikatlogik:** `#file-folder-input` (`index.html:109`) erzwingt `webkitdirectory`, was auf iOS Safari und manchen Mobilgeräten Einzeldatei-Auswahl verhindert (Workaround nur per Drag & Drop oder Demo-Pack). Da Duplikate nur über `file.name.toLowerCase()` geprüft werden (`js/app.js:2699, 2709`), blockieren gleichnamige Dateien in verschiedenen Ordnern einander und geänderte Dateien lassen sich nicht ohne vorheriges Löschen aktualisieren.
14. **Fehlender Fullscreen-Sync & Webkit-Fallback:** `toggleFullscreen()` (`js/app.js:1081`) prüft nur `document.fullscreenElement` / `requestFullscreen` (im Gegensatz zu `requestAutoFullscreen()`, das auch `webkit*` unterstützt) und aktualisiert keinen Button-Zustand über `fullscreenchange`.
15. **Blockierende native `alert()`/`confirm()`-Dialoge:** 10 Stellen in `js/app.js` nutzen synchrone Browser-Popups (unterbricht im Fullscreen-Modus teils das Vollbild und stoppt den Event-Loop). Es existiert kein Online-/Offline-Statusindikator.
16. **Scoreboard- & Backup-Edge-Cases:**
    - `playAce()`, `playBlock()`, `playRandomOwn()` und `playRandomOpponent()` rufen `recordButtonScore()` bedingungslos am Anfang auf (`js/app.js:1557, 1578, 1599, 1620`), zählen also auch bei leerer Zielkategorie einen Punkt.
    - `importSettingsBackup()` validiert `data.app` nicht und speichert `tracksMeta` nicht für erst später importierte Songs vor.
    - `manifest.webmanifest` deklariert nur ein einzelnes `512x512`-JPEG-Icon (`assets/logo.jpg`) ohne `192x192`-PNG, was je nach Browser strenge PWA-Installierbarkeitskriterien beeinträchtigen kann.

---

## 6. Unfertige Ansätze / TODOs im Code

Ein Scan aller Produktivdateien (`index.html`, `sw.js`, `css/app.css`, `js/*.js`) ergab **keine** `TODO`-, `FIXME`-, `HACK`-, `XXX`-Kommentare oder `console.log`-Reste. Folgende ungenutzte Code- und Styling-Artefakte sind im Release-Stand vorhanden:

- **Ungenutzte Export-Funktion für Hintergrund-Normalisierung:** `scheduleBackgroundNormalization()` (`js/app.js:992–1018`) implementiert eine sequentielle Idle-Analyse aller Tracks (`80 ms` Pause zwischen Tracks, Abbruch bei aktiver Wiedergabe), wird jedoch im Produktivcode nirgends aufgerufen; aktiv ist ausschließlich die Lazy-Analyse beim erstmaligen Abspielen in `handlePlayTrack()`.
- **Ungenutztes Crunch-Time-Textlabel:** `getScoreboardCrunchStatus()` (`js/app.js:2424–2435`) berechnet zusätzlich zu `isCrunch` ein Textlabel `'DEUCE'` bzw. `'SATZBALL'`, das von `renderScoreboardUI()` (`js/app.js:2494–2496`) nirgends ins DOM geschrieben wird (genutzt wird nur die CSS-Klasse `.is-crunch-time`).
- **Ungenutzte Helfer, Methoden & Imports:**
  - `linRamp()` in `js/sfx-engine.js:36–43` (nicht verwendet).
  - Import `detectCategory` in `js/app.js:24` (im Controller ungenutzt).
  - `AudioEngine.prototype.pickRandomTrack(tracks)` (`js/audio-engine.js:394–396`), wird in der App nicht genutzt (`app.js` ruft `pickLeastPlayedRandomTrack` direkt auf; nur in `tests/audio-engine.test.js` getestet).
  - Dead-Code-Relikt in `updatePlayingUI()` (`js/app.js:610`): `(typeof tracks !== 'undefined' && tracks.get ? tracks.get(trackId) : null)` verweist auf eine nicht mehr existierende `tracks`-Map.
- **Ungenutzte CSS-Variablen & Selektor-Altlasten (`css/app.css`):**
  - Definierte, unreferenzierte Custom Properties: `--col-sonstiges-1`, `--col-sonstiges-2`, `--col-sonstiges-3`, `--col-emerald-dark`, `--col-purple`, `--col-ass-angriff-glow`, `--col-block-glow`, `--col-gegner-glow`, `--col-emerald-glow`, `--col-spass-glow`, `--quick-stop-glow`, `--shadow-neon-blue`, `--surface-container-lowest`, `--surface-container-highest`.
  - Referenziert ohne Definition: `--flame-gold` (`css/app.css:2613`).
  - Alias-/Alt-Selektoren ohne zugehöriges DOM-Element in `index.html`: `#soundboard-grid`, `#mobile-pad`, `#search-count`, `.zoom-container`, `.grid-column`, `.column`, `.tracks-list`, `.drawer-search-box`, `.search-badge`, `.column-count-badge`, `.column-count`, `.track-count-badge`, `.play-count`, `header.header`, `footer.quick-actions`, `[data-action="67"]`.
- **Historische Repository-Artefakte:** Drei ungelöschte Feature-Branches (`feat/action-bar-layout-v1.6`, `feat/soundboard-adjustments`, `feat/volleyball-dj-soundboard`) sowie Design-/Implementierungspläne früherer Versionen unter `docs/superpowers/`.
