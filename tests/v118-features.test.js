import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

describe('v1.18.0 AudioEngine: 5-Stage Anti-Boom Hallen-EQ & Live Fine-Tuning', () => {
  it('wires 5-stage BiquadFilter chain in order (HighPass -> Low -> Mud -> Mid -> High -> Compressor) and applies jbl_halle / stadium cuts', async () => {
    const { AudioEngine, EQ_PRESETS } = await import('../js/audio-engine.js');
    const engine = new AudioEngine();

    const createdFilters = [];
    const connections = [];
    const compressorNode = {
      id: 'compressor',
      threshold: { setValueAtTime() {} },
      knee: { setValueAtTime() {} },
      ratio: { setValueAtTime() {} },
      attack: { setValueAtTime() {} },
      release: { setValueAtTime() {} },
      connect() {}
    };

    const prevAudioCtx = globalThis.AudioContext;
    globalThis.AudioContext = function () {
      this.currentTime = 0;
      this.state = 'running';
      this.destination = { id: 'destination' };
      this.createGain = () => ({
        gain: { value: 1, setValueAtTime(v) { this.value = v; }, exponentialRampToValueAtTime(v) { this.value = v; } },
        connect() {}
      });
      this.createDynamicsCompressor = () => compressorNode;
      this.createBiquadFilter = () => {
        const idx = createdFilters.length;
        const f = {
          idx,
          type: 'peaking',
          frequency: { value: 0, setValueAtTime(v) { this.value = v; } },
          Q: { value: 1, setValueAtTime(v) { this.value = v; } },
          gain: { value: 0, setValueAtTime(v) { this.value = v; } },
          connect(target) {
            connections.push([f, target]);
          }
        };
        createdFilters.push(f);
        return f;
      };
    };

    try {
      engine.initAudioContext();
      assert.equal(createdFilters.length, 5);
      assert.equal(engine.eqHighPass.type, 'highpass');
      assert.equal(engine.eqLow.type, 'lowshelf');
      assert.equal(engine.eqMud.type, 'peaking');
      assert.equal(engine.eqMid.type, 'peaking');
      assert.equal(engine.eqHigh.type, 'highshelf');

      // Verify exact chain order
      assert.deepEqual(
        connections.map(([from, to]) => [from, to]),
        [
          [engine.eqHighPass, engine.eqLow],
          [engine.eqLow, engine.eqMud],
          [engine.eqMud, engine.eqMid],
          [engine.eqMid, engine.eqHigh],
          [engine.eqHigh, compressorNode]
        ]
      );

      // Neutral is flat 0 dB with transparent 15 Hz highpass
      assert.equal(engine.eqHighPass.frequency.value, 15);
      assert.equal(engine.eqLow.gain.value, 0);
      assert.equal(engine.eqMud.gain.value, 0);
      assert.equal(engine.eqMid.gain.value, 0);

      // jbl_halle cuts sub-bass (125 Hz HPF), low-shelf (-8 dB), 230 Hz mud (-5.5 dB), and boosts vocals (+4 dB)
      engine.setEqPreset('jbl_halle');
      assert.equal(engine.eqHighPass.frequency.value, EQ_PRESETS.jbl_halle.highpassFreq);
      assert.equal(engine.eqLow.gain.value, -8.0);
      assert.equal(engine.eqMud.frequency.value, 230);
      assert.equal(engine.eqMud.gain.value, -5.5);
      assert.equal(engine.eqMid.frequency.value, 1800);
      assert.equal(engine.eqMid.gain.value, 4.0);

      // stadium also cuts bass/mud instead of boosting bass
      engine.setEqPreset('stadium');
      assert.ok(engine.eqHighPass.frequency.value >= 90);
      assert.ok(engine.eqLow.gain.value < 0, 'stadium preset must attenuate bass, not boost');
      assert.ok(engine.eqMud.gain.value < 0, 'stadium preset must cut hall mud');
      assert.ok(engine.eqMid.gain.value > 0, 'stadium preset must boost vocal presence');

      // Live fine-tuning clamps and escalates high-pass on negative bass trim
      assert.equal(engine.setEqBassTrim(-99), -12);
      assert.equal(engine.setEqVocalBoost(99), 6);
      const state = engine.getEffectiveEqState();
      assert.equal(state.bassTrim, -12);
      assert.equal(state.vocalBoost, 6);
      assert.ok(engine.eqHighPass.frequency.value > EQ_PRESETS.stadium.highpassFreq);
      assert.equal(engine.eqLow.gain.value, -16.5); // -4.5 + (-12)
      assert.equal(engine.eqMid.gain.value, 8.5); // 2.5 + 6

      // Neutral + strong negative bass trim engages dynamic high-pass
      engine.setEqPreset('neutral');
      engine.setEqBassTrim(-6);
      assert.ok(engine.eqHighPass.frequency.value >= 100);
    } finally {
      globalThis.AudioContext = prevAudioCtx;
    }
  });
});

describe('v1.18.0 App Controllers: EQ Fine-Tuning Persistence & Manual Scoreboard Tap', () => {
  it('applyEqBassTrim, applyEqVocalBoost, resetEqTrim sync UI, backup payload & import', async () => {
    const { MemoryStorageEngine, setDefaultStorage } = await import('../js/db.js');
    const memoryDb = new MemoryStorageEngine();
    await memoryDb.init();
    setDefaultStorage(memoryDb);

    const bassSlider = { value: '0' };
    const bassValue = { textContent: '0 dB' };
    const vocalSlider = { value: '0' };
    const vocalValue = { textContent: '0 dB' };
    const eqMenuLabel = { textContent: 'Sound / EQ' };
    const btnEqMenu = {
      classes: new Set(),
      classList: {
        toggle(c, f) {
          if (f) btnEqMenu.classes.add(c);
          else btnEqMenu.classes.delete(c);
        }
      }
    };

    const prevDoc = globalThis.document;
    globalThis.document = {
      getElementById(id) {
        if (id === 'eq-bass-trim-slider') return bassSlider;
        if (id === 'eq-bass-trim-value') return bassValue;
        if (id === 'eq-vocal-boost-slider') return vocalSlider;
        if (id === 'eq-vocal-boost-value') return vocalValue;
        if (id === 'eq-menu-label') return eqMenuLabel;
        if (id === 'btn-eq-menu') return btnEqMenu;
        return null;
      },
      querySelectorAll: () => []
    };

    try {
      const app = await import(`../js/app.js?t=${Date.now()}`);

      app.applyEqPreset('jbl_halle');
      assert.equal(eqMenuLabel.textContent, 'EQ: Anti-Dröhn');
      assert.equal(btnEqMenu.classes.has('is-active'), true);

      app.applyEqBassTrim(-5);
      assert.equal(app.audioEngine.getEqBassTrim(), -5);
      assert.equal(bassSlider.value, '-5');
      assert.equal(bassValue.textContent, '-5 dB');

      app.applyEqVocalBoost(3);
      assert.equal(app.audioEngine.getEqVocalBoost(), 3);
      assert.equal(vocalSlider.value, '3');
      assert.equal(vocalValue.textContent, '+3 dB');

      // Backup preserves eqBassTrim & eqVocalBoost
      const backupJson = app.exportSettingsBackup();
      const parsed = JSON.parse(backupJson);
      assert.equal(parsed.settings.eqPreset, 'jbl_halle');
      assert.equal(parsed.settings.eqBassTrim, -5);
      assert.equal(parsed.settings.eqVocalBoost, 3);

      // Reset clears trim and updates Neutral label cleanly
      app.applyEqPreset('neutral');
      assert.equal(eqMenuLabel.textContent, 'EQ: Angepasst');
      app.resetEqTrim();
      assert.equal(app.audioEngine.getEqBassTrim(), 0);
      assert.equal(app.audioEngine.getEqVocalBoost(), 0);
      assert.equal(bassValue.textContent, '0 dB');
      assert.equal(vocalValue.textContent, '0 dB');
      assert.equal(eqMenuLabel.textContent, 'Sound / EQ');
      assert.equal(btnEqMenu.classes.has('is-active'), false);

      // Restore via backup import
      await app.importSettingsBackup(backupJson);
      assert.equal(app.audioEngine.getEqPreset(), 'jbl_halle');
      assert.equal(app.audioEngine.getEqBassTrim(), -5);
      assert.equal(app.audioEngine.getEqVocalBoost(), 3);

      // Clean up
      app.applyEqPreset('neutral');
      app.resetEqTrim();
    } finally {
      globalThis.document = prevDoc;
    }
  });

  it('incrementScoreManual increments SV or GAST cleanly on rapid/alternating taps, in Warm-Up mode, and immune to STOP undo', async () => {
    const { MemoryStorageEngine, setDefaultStorage } = await import('../js/db.js');
    const memoryDb = new MemoryStorageEngine();
    await memoryDb.init();
    setDefaultStorage(memoryDb);

    const app = await import(`../js/app.js?t=${Date.now()}`);
    try {
      app.setScoreboardVisible(true);
      app.resetScoreboard();

      // Rapid multi-tap on SV (home) must increment every tap without 5s dedupe
      assert.deepEqual(app.incrementScoreManual('home'), { action: 'manual', side: 'home', home: 1, guest: 0 });
      assert.deepEqual(app.incrementScoreManual('home'), { action: 'manual', side: 'home', home: 2, guest: 0 });

      // Tapping GAST right after SV must NOT subtract SV (unlike auto button mistap correction)
      assert.deepEqual(app.incrementScoreManual('guest'), { action: 'manual', side: 'guest', home: 2, guest: 1 });
      assert.deepEqual(app.incrementScoreManual('guest'), { action: 'manual', side: 'guest', home: 2, guest: 2 });

      // Immediate STOP must NOT undo a manual score tap
      assert.equal(app.revertRecentScoreOnStop(Date.now(), { isHardCut: true }), false);
      assert.deepEqual(app.scoreboardState, { home: 2, guest: 2 });

      // Works even during Warm-Up mode
      app.setWarmupMode(true);
      assert.deepEqual(app.incrementScoreManual('home'), { action: 'manual', side: 'home', home: 3, guest: 2 });
      app.setWarmupMode(false);

      // Invalid side ignored
      assert.equal(app.incrementScoreManual('invalid').action, 'ignored');

      // Persists to storage
      const saved = await memoryDb.getSetting('scoreboardState', null);
      assert.deepEqual(saved, { home: 3, guest: 2 });
    } finally {
      app.setWarmupMode(false);
      app.setScoreboardVisible(false);
      app.resetScoreboard();
    }
  });

  it('setupEventListeners wires #header-scoreboard click & Enter/Space keyboard tap to incrementScoreManual without firing STOP', async () => {
    const { MemoryStorageEngine, setDefaultStorage } = await import('../js/db.js');
    const memoryDb = new MemoryStorageEngine();
    await memoryDb.init();
    setDefaultStorage(memoryDb);

    const listeners = new Map();
    const docListeners = new Map();
    let homeBlurred = false;

    const homeTeamEl = {
      getAttribute: (k) => (k === 'data-score-side' ? 'home' : null),
      blur: () => { homeBlurred = true; }
    };
    const guestTeamEl = {
      getAttribute: (k) => (k === 'data-score-side' ? 'guest' : null),
      blur: () => {}
    };
    const headerScoreboardEl = {
      style: { display: 'inline-flex' },
      classList: { toggle() {}, remove() {}, add() {} },
      addEventListener(type, fn) {
        listeners.set(type, fn);
      }
    };
    const homeValEl = { textContent: '0', classList: { remove() {}, add() {} } };
    const guestValEl = { textContent: '0', classList: { remove() {}, add() {} } };

    const prevDoc = globalThis.document;
    const prevWin = globalThis.window;
    globalThis.document = {
      addEventListener(type, fn) { docListeners.set(type, fn); },
      getElementById(id) {
        if (id === 'header-scoreboard') return headerScoreboardEl;
        if (id === 'score-home-val') return homeValEl;
        if (id === 'score-guest-val') return guestValEl;
        return null;
      },
      querySelectorAll: () => [],
      querySelector: () => null
    };
    globalThis.window = {
      addEventListener() {},
      removeEventListener() {}
    };

    try {
      const app = await import(`../js/app.js?t=${Date.now()}`);
      app.setScoreboardVisible(true);
      app.resetScoreboard();
      app.setupEventListeners();

      const clickHandler = listeners.get('click');
      const keydownHandler = listeners.get('keydown');
      assert.equal(typeof clickHandler, 'function');
      assert.equal(typeof keydownHandler, 'function');

      // Tap SV -> +1 SV, blurs focus
      clickHandler({ target: { closest: () => homeTeamEl } });
      assert.deepEqual(app.scoreboardState, { home: 1, guest: 0 });
      assert.equal(homeValEl.textContent, '1');
      assert.equal(homeBlurred, true);

      // Tap GAST -> +1 GAST
      clickHandler({ target: { closest: () => guestTeamEl } });
      assert.deepEqual(app.scoreboardState, { home: 1, guest: 1 });
      assert.equal(guestValEl.textContent, '1');

      // Keyboard Space/Enter on team element increments and calls preventDefault + stopPropagation
      let prevented = false;
      let stopped = false;
      keydownHandler({
        key: ' ',
        target: { closest: () => homeTeamEl },
        preventDefault() { prevented = true; },
        stopPropagation() { stopped = true; }
      });
      assert.equal(prevented, true);
      assert.equal(stopped, true);
      assert.deepEqual(app.scoreboardState, { home: 2, guest: 1 });
    } finally {
      globalThis.document = prevDoc;
      globalThis.window = prevWin;
    }
  });
});

describe('v1.18.0 Markup & CSS Integrity', () => {
  it('index.html & css/app.css include JBL Anti-Dröhn preset, fine-tuning sliders, tappable scoreboard with zero <button>, and offline CSS', () => {
    const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
    const css = fs.readFileSync(path.join(rootDir, 'css/app.css'), 'utf8');

    const sbMatch = html.match(/<div class="header-scoreboard" id="header-scoreboard"[\s\S]*?<\/div>/);
    assert.ok(sbMatch, 'index.html must contain #header-scoreboard');
    const sbHtml = sbMatch[0];
    assert.ok(!sbHtml.includes('<button'), '#header-scoreboard must contain zero <button> elements');
    assert.ok(sbHtml.includes('data-score-side="home"'));
    assert.ok(sbHtml.includes('data-score-side="guest"'));
    assert.ok(sbHtml.includes('role="button"'));

    assert.match(html, /data-eq-preset="jbl_halle"/);
    assert.match(html, /id="eq-bass-trim-slider"/);
    assert.match(html, /id="eq-vocal-boost-slider"/);
    assert.match(html, /id="btn-eq-trim-reset"/);
    assert.match(html, /JBL PartyBox 310/);

    assert.ok(css.includes('.eq-finetune-section'));
    assert.ok(css.includes('.eq-speaker-tip'));
    assert.ok(css.includes('.score-team:active'));
    assert.ok(!css.includes('http://') && !css.includes('https://'), 'CSS must stay 100% offline');
  });
});
