/**
 * Web Audio Engine for SV 1845 Esslingen DJ Pult
 * Handles Bluetooth latency optimization, 50ms track change micro-fade,
 * 3000ms smooth exponential stop fade, hard-cut interrupt, transparent loudness
 * normalization, 5-preset 3-band Equalizer, low-overhead AnalyserNode telemetry,
 * independent One-Shot SFX bus, and strict Web Audio node lifecycle cleanup.
 */

import { synthesizeOneShotSfx } from './sfx-engine.js';

export function pickLeastPlayedRandomTrack(tracks) {
  if (!tracks || tracks.length === 0) return null;

  // Find lowest playCount (defensively treating undefined or non-number as 0)
  let minCount = Infinity;
  for (const t of tracks) {
    const count = typeof t?.playCount === 'number' ? t.playCount : 0;
    if (count < minCount) {
      minCount = count;
    }
  }

  // Candidates with lowest playCount
  const candidates = tracks.filter((t) => {
    const count = typeof t?.playCount === 'number' ? t.playCount : 0;
    return count === minCount;
  });

  const randomIndex = Math.floor(Math.random() * candidates.length);
  return candidates[randomIndex];
}

export const NORM_VERSION = 2;
export const TARGET_RMS = 0.25; // approx -12 dBFS (punchy stadium reference level)
export const MIN_NORM_GAIN = 0.72; // gentle attenuation on ultra-loud masters
export const MAX_NORM_GAIN = 2.4; // strong boost for quiet recordings
const SILENCE_RMS_THRESHOLD = 0.00316; // approx -50 dBFS

export const EQ_PRESETS = {
  jbl_halle: {
    id: 'jbl_halle',
    name: 'JBL PartyBox · Anti-Dröhn',
    shortName: 'Anti-Dröhn',
    icon: '🔊',
    recommended: true,
    desc: 'Speziell für JBL PartyBox 310 in der Halle: Sub-Bass-Cut (125 Hz), entdröhnte Tiefmitten & klare Stimmen',
    highpassFreq: 125,
    lowFreq: 110,
    low: -8.0,
    mudFreq: 230,
    mud: -5.5,
    midFreq: 1800,
    mid: 4.0,
    highFreq: 4500,
    high: 2.5
  },
  stadium: {
    id: 'stadium',
    name: 'Stadion / Halle',
    icon: '🏟️',
    desc: 'Weniger Hallen-Dröhnen (95 Hz Low-Cut), schlanker Bass & deutliche Stimmen',
    highpassFreq: 95,
    lowFreq: 100,
    low: -4.5,
    mudFreq: 220,
    mud: -4.0,
    midFreq: 1600,
    mid: 2.5,
    highFreq: 4500,
    high: 2.5
  },
  neutral: {
    id: 'neutral',
    name: 'Neutral',
    icon: '🎚️',
    desc: 'Unveränderter Originalklang (0 dB)',
    highpassFreq: 0,
    lowFreq: 100,
    low: 0,
    mudFreq: 220,
    mud: 0,
    midFreq: 1600,
    mid: 0,
    highFreq: 4500,
    high: 0
  },
  punch: {
    id: 'punch',
    name: 'Punch & Klarheit',
    icon: '⚡',
    desc: 'Hohe Durchsetzungskraft für Rock, Gesang & Jingles ohne Wummern',
    highpassFreq: 75,
    lowFreq: 100,
    low: -1.5,
    mudFreq: 220,
    mud: -3.0,
    midFreq: 1700,
    mid: 3.5,
    highFreq: 4500,
    high: 3.5
  },
  warm: {
    id: 'warm',
    name: 'Warm / Lounge',
    icon: '🎙️',
    desc: 'Entspannte Höhen & kontrollierter Bass für Satzpausen',
    highpassFreq: 60,
    lowFreq: 100,
    low: -1.0,
    mudFreq: 220,
    mud: -1.5,
    midFreq: 1400,
    mid: 0.5,
    highFreq: 4500,
    high: -2.0
  },
  bass: {
    id: 'bass',
    name: 'Bass Boost (Outdoor)',
    icon: '🔥',
    desc: 'Kräftiger Tiefbass fürs Freie (nicht für dröhnende Hallen)',
    highpassFreq: 40,
    lowFreq: 85,
    low: 4.5,
    mudFreq: 220,
    mud: -1.5,
    midFreq: 1400,
    mid: 0.5,
    highFreq: 4500,
    high: 2.0
  }
};

/**
 * Computes a normalization gain factor from an AudioBuffer based on active RMS and peak level.
 */
export function computeNormalizationGain(audioBuffer) {
  if (!audioBuffer || typeof audioBuffer.getChannelData !== 'function') {
    return 1.0;
  }

  const numChannels = audioBuffer.numberOfChannels || 1;
  const length = audioBuffer.length || 0;
  if (length === 0) return 1.0;

  const blockSize = 1024;
  let activeSumSquares = 0;
  let activeSampleCount = 0;
  let maxPeak = 0;

  for (let ch = 0; ch < numChannels; ch++) {
    const data = audioBuffer.getChannelData(ch);
    if (!data || data.length === 0) continue;

    // Step through blocks (stride by 1 for short buffers, up to 4 for huge buffers to stay fast)
    const blockStride = data.length > 44100 * 30 ? 4 : 1;
    for (let i = 0; i < data.length; i += blockSize * blockStride) {
      const end = Math.min(i + blockSize, data.length);
      let blockSum = 0;
      for (let j = i; j < end; j++) {
        const s = data[j];
        const abs = s < 0 ? -s : s;
        if (abs > maxPeak) maxPeak = abs;
        blockSum += s * s;
      }
      const count = end - i;
      const blockRms = Math.sqrt(blockSum / count);
      if (blockRms >= SILENCE_RMS_THRESHOLD) {
        activeSumSquares += blockSum;
        activeSampleCount += count;
      }
    }
  }

  if (activeSampleCount === 0 || maxPeak === 0) {
    return 1.0;
  }

  const activeRms = Math.sqrt(activeSumSquares / activeSampleCount);
  if (activeRms <= 0) return 1.0;

  let rawGain = TARGET_RMS / activeRms;

  // Allow headroom with transparent brickwall limiter catching peaks up to 1.25x over 0.99
  if (rawGain > 1.0 && maxPeak > 0) {
    const maxSafeBoost = Math.max(1.0, (0.99 / maxPeak) * 1.25);
    rawGain = Math.min(rawGain, maxSafeBoost);
  }

  const clamped = Math.max(MIN_NORM_GAIN, Math.min(MAX_NORM_GAIN, rawGain));
  return Math.round(clamped * 1000) / 1000;
}

export class AudioEngine {
  constructor() {
    this.audioCtx = null;
    this.masterGain = null;
    this.compressor = null;
    this.eqHighPass = null;
    this.eqLow = null;
    this.eqMud = null;
    this.eqMid = null;
    this.eqHigh = null;
    this.eqPreset = 'neutral';
    this.eqBassTrim = 0;
    this.eqVocalBoost = 0;
    this.analyser = null;
    this._analyserData = null;
    this._fadingChains = new Set();
    this._sfxBufferCache = new Map();
    this.btKeepAlive = false;
    this._keepAliveOsc = null;
    this._keepAliveGain = null;
    this.currentSource = null;
    this.currentTrackGain = null;
    this.currentAudioElement = null;
    this.currentTrack = null;
    this.currentObjectUrl = null;
    this.volume = 1.0;
    this.sfxVolume = 0.9;
    this.autoNormalize = true;

    this.onTrackStart = null;
    this.onTrackStop = null;
    this.onTrackEnd = null;
  }

  initAudioContext() {
    if (!this.audioCtx) {
      const AudioCtxClass =
        (typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext)) ||
        (typeof AudioContext !== 'undefined' ? AudioContext : null);

      if (AudioCtxClass) {
        this.audioCtx = new AudioCtxClass();
        const now = this.audioCtx.currentTime || 0;

        // Auto-recover AudioContext on state change (e.g. Bluetooth reconnect, route switch, screen lock/unlock)
        const handleStateRecovery = () => {
          if (this.audioCtx && (this.audioCtx.state === 'suspended' || this.audioCtx.state === 'interrupted')) {
            const res = typeof this.audioCtx.resume === 'function' ? this.audioCtx.resume() : null;
            if (res && typeof res.catch === 'function') res.catch(() => {});
          }
        };

        if (typeof this.audioCtx.addEventListener === 'function') {
          this.audioCtx.addEventListener('statechange', handleStateRecovery);
        } else if ('onstatechange' in this.audioCtx) {
          this.audioCtx.onstatechange = handleStateRecovery;
        }

        this.masterGain = this.audioCtx.createGain();
        this.masterGain.gain.setValueAtTime(this.volume, now);
        this.masterGain.connect(this.audioCtx.destination);

        // Low-overhead side-tap AnalyserNode (fftSize=64 -> 32 bins) for live visualizer & VU meter
        if (typeof this.audioCtx.createAnalyser === 'function') {
          this.analyser = this.audioCtx.createAnalyser();
          this.analyser.fftSize = 64;
          this.analyser.smoothingTimeConstant = 0.72;
          this.masterGain.connect(this.analyser);
          const binCount = this.analyser.frequencyBinCount || 32;
          this._analyserData = new Uint8Array(binCount);
        }

        // Transparent brickwall ceiling limiter (-2.0 dB threshold) to prevent clipping without dulling transients
        if (typeof this.audioCtx.createDynamicsCompressor === 'function') {
          this.compressor = this.audioCtx.createDynamicsCompressor();
          this.compressor.threshold?.setValueAtTime?.(-2.0, now);
          this.compressor.knee?.setValueAtTime?.(3.0, now);
          this.compressor.ratio?.setValueAtTime?.(12.0, now);
          this.compressor.attack?.setValueAtTime?.(0.015, now);
          this.compressor.release?.setValueAtTime?.(0.15, now);
          this.compressor.connect(this.masterGain);
        }

        // 5-Stage Anti-Boom Equalizer (HighPass -> Low-Shelf -> Hall Mud-Cut -> Vocal Presence -> High-Shelf)
        if (typeof this.audioCtx.createBiquadFilter === 'function') {
          this.eqHighPass = this.audioCtx.createBiquadFilter();
          this.eqHighPass.type = 'highpass';
          this._setAudioParam(this.eqHighPass.frequency, 15, now);
          this._setAudioParam(this.eqHighPass.Q, 0.7071, now);

          this.eqLow = this.audioCtx.createBiquadFilter();
          this.eqLow.type = 'lowshelf';
          this._setAudioParam(this.eqLow.frequency, 100, now);

          this.eqMud = this.audioCtx.createBiquadFilter();
          this.eqMud.type = 'peaking';
          this._setAudioParam(this.eqMud.frequency, 220, now);
          this._setAudioParam(this.eqMud.Q, 1.0, now);

          this.eqMid = this.audioCtx.createBiquadFilter();
          this.eqMid.type = 'peaking';
          this._setAudioParam(this.eqMid.frequency, 1600, now);
          this._setAudioParam(this.eqMid.Q, 0.85, now);

          this.eqHigh = this.audioCtx.createBiquadFilter();
          this.eqHigh.type = 'highshelf';
          this._setAudioParam(this.eqHigh.frequency, 4500, now);

          this.eqHighPass.connect(this.eqLow);
          this.eqLow.connect(this.eqMud);
          this.eqMud.connect(this.eqMid);
          this.eqMid.connect(this.eqHigh);
          this.eqHigh.connect(this.compressor || this.masterGain);
          this._applyEqFilterGains();
        }
      }
    }

    if (this.audioCtx && (this.audioCtx.state === 'suspended' || this.audioCtx.state === 'interrupted')) {
      const res = typeof this.audioCtx.resume === 'function' ? this.audioCtx.resume() : null;
      if (res && typeof res.catch === 'function') {
        res.catch(() => {});
      }
    }

    if (this.btKeepAlive) {
      this._startKeepAlive();
    }
  }

  _setAudioParam(param, value, now = 0) {
    if (!param) return;
    if (typeof param.setValueAtTime === 'function') {
      param.setValueAtTime(value, now);
    } else {
      param.value = value;
    }
  }

  getEffectiveEqState() {
    const preset = EQ_PRESETS[this.eqPreset] || EQ_PRESETS.neutral;
    const bassTrim = Math.max(-12, Math.min(6, Number(this.eqBassTrim) || 0));
    const vocalBoost = Math.max(-6, Math.min(6, Number(this.eqVocalBoost) || 0));

    let effectiveHpFreq = preset.highpassFreq || 0;
    if (effectiveHpFreq > 0 && bassTrim < 0) {
      effectiveHpFreq = Math.min(160, effectiveHpFreq + Math.abs(bassTrim) * 3);
    } else if (effectiveHpFreq === 0 && bassTrim <= -3) {
      effectiveHpFreq = Math.min(140, 60 + Math.abs(bassTrim) * 7);
    }

    const effectiveLow = Math.max(-18, Math.min(12, (preset.low || 0) + bassTrim));
    const effectiveMud = Math.max(-12, Math.min(6, (preset.mud || 0) + (bassTrim < 0 ? bassTrim * 0.45 : 0)));
    const effectiveMid = Math.max(-10, Math.min(10, (preset.mid || 0) + vocalBoost));
    const effectiveHigh = preset.high || 0;

    return {
      preset: preset.id,
      highpassFreq: effectiveHpFreq,
      low: effectiveLow,
      mud: effectiveMud,
      mid: effectiveMid,
      high: effectiveHigh,
      bassTrim,
      vocalBoost
    };
  }

  _applyEqFilterGains() {
    if (!this.audioCtx) return;
    const preset = EQ_PRESETS[this.eqPreset] || EQ_PRESETS.neutral;
    const state = this.getEffectiveEqState();
    const now = this.audioCtx.currentTime || 0;
    const targetHpFreq = state.highpassFreq > 0 ? state.highpassFreq : 15;

    this._setAudioParam(this.eqHighPass?.frequency, targetHpFreq, now);
    this._setAudioParam(this.eqHighPass?.Q, 0.7071, now);

    this._setAudioParam(this.eqLow?.frequency, preset.lowFreq || 100, now);
    this._setAudioParam(this.eqLow?.gain, state.low, now);

    this._setAudioParam(this.eqMud?.frequency, preset.mudFreq || 220, now);
    this._setAudioParam(this.eqMud?.Q, 1.0, now);
    this._setAudioParam(this.eqMud?.gain, state.mud, now);

    this._setAudioParam(this.eqMid?.frequency, preset.midFreq || 1600, now);
    this._setAudioParam(this.eqMid?.Q, 0.85, now);
    this._setAudioParam(this.eqMid?.gain, state.mid, now);

    this._setAudioParam(this.eqHigh?.frequency, preset.highFreq || 4500, now);
    this._setAudioParam(this.eqHigh?.gain, state.high, now);
  }

  setEqPreset(presetId) {
    const validId = EQ_PRESETS[presetId] ? presetId : 'neutral';
    this.eqPreset = validId;
    this._applyEqFilterGains();
    return this.eqPreset;
  }

  getEqPreset() {
    return this.eqPreset;
  }

  setEqBassTrim(db) {
    const num = Number(db);
    const clamped = Math.max(-12, Math.min(6, Number.isFinite(num) ? num : 0));
    this.eqBassTrim = Math.round(clamped * 10) / 10;
    this._applyEqFilterGains();
    return this.eqBassTrim;
  }

  getEqBassTrim() {
    return this.eqBassTrim;
  }

  setEqVocalBoost(db) {
    const num = Number(db);
    const clamped = Math.max(-6, Math.min(6, Number.isFinite(num) ? num : 0));
    this.eqVocalBoost = Math.round(clamped * 10) / 10;
    this._applyEqFilterGains();
    return this.eqVocalBoost;
  }

  getEqVocalBoost() {
    return this.eqVocalBoost;
  }

  setAutoNormalize(enabled) {
    this.autoNormalize = Boolean(enabled);
    this.updateCurrentTrackGain();
  }

  getAutoNormalize() {
    return this.autoNormalize;
  }

  getEffectiveTrackGain(track) {
    if (!track) return 1.0;
    const norm =
      this.autoNormalize && typeof track.normGain === 'number' && !isNaN(track.normGain)
        ? track.normGain
        : 1.0;
    const custom =
      typeof track.customGain === 'number' && !isNaN(track.customGain)
        ? track.customGain
        : 1.0;
    return Math.max(0.05, Math.min(4.0, norm * custom));
  }

  updateCurrentTrackGain() {
    if (!this.currentTrack) return;
    const targetGain = this.getEffectiveTrackGain(this.currentTrack);
    if (this.currentTrackGain && this.audioCtx) {
      const now = this.audioCtx.currentTime || 0;
      this.currentTrackGain.gain.setValueAtTime(targetGain, now);
    } else if (this.currentAudioElement) {
      this.currentAudioElement.volume = Math.max(0, Math.min(1, this.volume * targetGain));
    }
  }

  async _extractTrackArrayBuffer(track) {
    if (!track || !track.blob) return null;
    if (typeof ArrayBuffer !== 'undefined' && track.blob instanceof ArrayBuffer) {
      return track.blob.slice(0);
    }
    if (typeof Uint8Array !== 'undefined' && track.blob instanceof Uint8Array) {
      return track.blob.buffer.slice(
        track.blob.byteOffset,
        track.blob.byteOffset + track.blob.byteLength
      );
    }
    if (typeof track.blob.arrayBuffer === 'function') {
      return track.blob.arrayBuffer();
    }
    return null;
  }

  async analyzeTrackLoudness(track) {
    if (!track) return 1.0;
    if (
      typeof track.normGain === 'number' &&
      !isNaN(track.normGain) &&
      track.normVersion === NORM_VERSION
    ) {
      return track.normGain;
    }

    this.initAudioContext();
    if (!this.audioCtx || typeof this.audioCtx.decodeAudioData !== 'function') {
      return 1.0;
    }

    const arrayBuffer = await this._extractTrackArrayBuffer(track);
    if (!arrayBuffer) return 1.0;

    try {
      const audioBuffer = await this.audioCtx.decodeAudioData(arrayBuffer);
      const normGain = computeNormalizationGain(audioBuffer);
      track.normGain = normGain;
      track.normVersion = NORM_VERSION;
      if (this.currentTrack && this.currentTrack.id === track.id) {
        this.updateCurrentTrackGain();
      }
      return normGain;
    } catch (_) {
      return 1.0;
    }
  }

  setMasterVolume(val) {
    this.volume = Math.max(0, Math.min(1, val));
    if (this.masterGain && this.audioCtx) {
      this.masterGain.gain.setValueAtTime(this.volume, this.audioCtx.currentTime);
    } else if (this.currentAudioElement) {
      this.currentAudioElement.volume = this.volume;
    }
  }

  getMasterVolume() {
    return this.volume;
  }

  pickRandomTrack(tracks) {
    return pickLeastPlayedRandomTrack(tracks);
  }

  _cleanupAudioChain({ audio, source, trackGain, objectUrl } = {}) {
    if (source && typeof source.disconnect === 'function') {
      try {
        source.disconnect();
      } catch (_) {}
    }
    if (trackGain && typeof trackGain.disconnect === 'function') {
      try {
        trackGain.disconnect();
      } catch (_) {}
    }
    if (audio) {
      try {
        audio.onended = null;
        if (typeof audio.pause === 'function') {
          audio.pause();
        }
        if (typeof audio.removeAttribute === 'function') {
          audio.removeAttribute('src');
        }
        if (typeof audio.load === 'function') {
          audio.load();
        }
      } catch (_) {}
    }
    if (objectUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch (_) {}
    }
  }

  async playTrack(track) {
    this.initAudioContext();

    // 1. If currently playing, perform 50ms fast micro-fadeout to prevent clicks
    if (this.currentAudioElement || this.currentSource) {
      this.stop(50);
    }

    this.currentTrack = track;
    let audio = null;
    let source = null;
    let trackGain = null;

    try {
      let objectUrl;
      if (typeof Blob !== 'undefined' && track.blob instanceof Blob) {
        objectUrl = URL.createObjectURL(track.blob);
        this.currentObjectUrl = objectUrl;
      } else if (
        (typeof ArrayBuffer !== 'undefined' && track.blob instanceof ArrayBuffer) ||
        (typeof Uint8Array !== 'undefined' && track.blob instanceof Uint8Array)
      ) {
        const blob = new Blob([track.blob], { type: track.type || 'audio/mpeg' });
        objectUrl = URL.createObjectURL(blob);
        this.currentObjectUrl = objectUrl;
      } else if (track.url) {
        objectUrl = track.url;
      } else {
        throw new Error('Track has no playable audio blob or URL');
      }

      const AudioConstructor =
        (typeof window !== 'undefined' && window.Audio) ||
        (typeof Audio !== 'undefined' ? Audio : null);

      if (!AudioConstructor) {
        throw new Error('Audio element is not supported in this environment');
      }

      audio = new AudioConstructor(objectUrl);
      this.currentAudioElement = audio;

      const targetGain = this.getEffectiveTrackGain(track);

      if (this.audioCtx && this.masterGain) {
        source = this.audioCtx.createMediaElementSource(audio);
        trackGain = this.audioCtx.createGain();

        // 20ms micro fade-in to effective track gain
        const now = this.audioCtx.currentTime;
        trackGain.gain.setValueAtTime(0.001, now);
        trackGain.gain.exponentialRampToValueAtTime(targetGain, now + 0.02);

        source.connect(trackGain);
        const inputTarget = this.eqHighPass || this.eqLow || this.compressor || this.masterGain;
        trackGain.connect(inputTarget);

        this.currentSource = source;
        this.currentTrackGain = trackGain;
      } else {
        audio.volume = Math.max(0, Math.min(1, this.volume * targetGain));
      }

      const boundObjectUrl = this.currentObjectUrl;
      audio.onended = () => {
        if (this.currentObjectUrl === boundObjectUrl) {
          this.currentObjectUrl = null;
        }
        const finishedTrack = this.currentTrack;
        if (this.currentAudioElement === audio) {
          this.currentTrack = null;
          this.currentAudioElement = null;
          this.currentSource = null;
          this.currentTrackGain = null;
        }
        this._cleanupAudioChain({
          audio,
          source,
          trackGain,
          objectUrl: boundObjectUrl
        });
        if (this.onTrackEnd) this.onTrackEnd(finishedTrack);
      };

      await audio.play();

      if (this.onTrackStart) {
        this.onTrackStart(track);
      }
    } catch (err) {
      console.error('Failed to play track:', err);
      const failedUrl = this.currentObjectUrl;
      this.currentObjectUrl = null;
      this._cleanupAudioChain({
        audio,
        source,
        trackGain,
        objectUrl: failedUrl
      });
      this.currentTrack = null;
      this.currentAudioElement = null;
      this.currentSource = null;
      this.currentTrackGain = null;
      throw err;
    }
  }

  stop(fadeDurationMs = 3000) {
    const objectUrlToRevoke = this.currentObjectUrl;
    this.currentObjectUrl = null;

    if (!this.currentAudioElement) {
      if (objectUrlToRevoke) {
        if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
          URL.revokeObjectURL(objectUrlToRevoke);
        }
      }
      this.currentTrack = null;
      if (this.onTrackStop) this.onTrackStop();
      return;
    }

    const audio = this.currentAudioElement;
    audio.onended = null;
    const source = this.currentSource;
    const trackGain = this.currentTrackGain;
    const audioCtx = this.audioCtx;

    if (trackGain && audioCtx && fadeDurationMs > 0) {
      const now = audioCtx.currentTime;
      const durationSec = fadeDurationMs / 1000;
      const currentGainVal =
        trackGain.gain && typeof trackGain.gain.value === 'number'
          ? Math.max(trackGain.gain.value, 0.001)
          : 1.0;
      trackGain.gain.setValueAtTime(currentGainVal, now);
      trackGain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

      const chainEntry = {
        audio,
        source,
        trackGain,
        objectUrl: objectUrlToRevoke,
        timerId: null
      };
      this._fadingChains.add(chainEntry);

      chainEntry.timerId = setTimeout(() => {
        this._fadingChains.delete(chainEntry);
        if (typeof audio.pause === 'function') {
          audio.pause();
        }
        try {
          audio.currentTime = 0;
        } catch (_) {}
        this._cleanupAudioChain({ audio, source, trackGain, objectUrl: objectUrlToRevoke });
      }, fadeDurationMs);
    } else {
      if (typeof audio.pause === 'function') {
        audio.pause();
      }
      try {
        audio.currentTime = 0;
      } catch (_) {}
      this._cleanupAudioChain({ audio, source, trackGain, objectUrl: objectUrlToRevoke });
    }

    this.currentTrack = null;
    this.currentAudioElement = null;
    this.currentSource = null;
    this.currentTrackGain = null;

    if (this.onTrackStop) {
      this.onTrackStop();
    }
  }

  /**
   * Returns true while one or more audio chains are in the middle of a fade-out
   */
  isFadingOut() {
    return this._fadingChains.size > 0;
  }

  /**
   * Immediately interrupts active playback or any ongoing 3s fade-out with a fast micro-cut (default 80ms)
   * @param {number} [cutMs=80]
   * @returns {boolean} true if active or fading audio was cut
   */
  hardStop(cutMs = 80) {
    let hadAudio = false;

    if (this.currentAudioElement) {
      hadAudio = true;
      this.stop(cutMs);
    }

    const activeFades = Array.from(this._fadingChains);
    for (const entry of activeFades) {
      hadAudio = true;
      if (entry.timerId) {
        clearTimeout(entry.timerId);
        entry.timerId = null;
      }
      this._fadingChains.delete(entry);

      const { audio, source, trackGain, objectUrl } = entry;
      if (cutMs > 0 && trackGain && this.audioCtx) {
        const now = this.audioCtx.currentTime || 0;
        const currentVal =
          trackGain.gain && typeof trackGain.gain.value === 'number'
            ? Math.max(trackGain.gain.value, 0.001)
            : 0.5;
        trackGain.gain.cancelScheduledValues?.(now);
        trackGain.gain.setValueAtTime?.(currentVal, now);
        trackGain.gain.exponentialRampToValueAtTime?.(0.0001, now + cutMs / 1000);

        setTimeout(() => {
          this._cleanupAudioChain({ audio, source, trackGain, objectUrl });
        }, cutMs);
      } else {
        this._cleanupAudioChain({ audio, source, trackGain, objectUrl });
      }
    }

    return hadAudio;
  }

  /**
   * Reads lightweight 4-band frequency energy and peak level from AnalyserNode
   * @returns {{ bars: number[], peak: number, clipping: boolean } | null}
   */
  getAudioLevels() {
    if (
      !this.analyser ||
      !this._analyserData ||
      typeof this.analyser.getByteFrequencyData !== 'function'
    ) {
      return null;
    }

    this.analyser.getByteFrequencyData(this._analyserData);
    const data = this._analyserData;
    const len = data.length;
    if (len === 0) return null;

    const avgRange = (start, end) => {
      const s = Math.min(start, len - 1);
      const e = Math.min(end, len - 1);
      let sum = 0;
      let count = 0;
      for (let i = s; i <= e; i++) {
        sum += data[i];
        count++;
      }
      return count > 0 ? sum / (count * 255) : 0;
    };

    const b0 = avgRange(0, 2);   // Sub / Kick
    const b1 = avgRange(3, 6);   // Low-Mid
    const b2 = avgRange(7, 14);  // High-Mid
    const b3 = avgRange(15, 26); // Presence / Highs

    let maxByte = 0;
    for (let i = 0; i < len; i++) {
      if (data[i] > maxByte) maxByte = data[i];
    }
    const peak = maxByte / 255;

    return {
      bars: [b0, b1, b2, b3],
      peak,
      clipping: peak > 0.94
    };
  }

  setSfxVolume(val) {
    const num = Number(val);
    this.sfxVolume = Math.max(0, Math.min(1, Number.isFinite(num) ? num : 0.9));
  }

  getSfxVolume() {
    return this.sfxVolume;
  }

  /**
   * Triggers a one-shot synthesized SFX on an independent bus without interrupting current music
   * @param {string} sfxId
   * @returns {boolean}
   */
  playOneShotSfx(sfxId) {
    this.initAudioContext();
    if (!this.audioCtx) return false;
    const targetNode = this.compressor || this.masterGain || this.audioCtx.destination;
    if (!targetNode) return false;
    return synthesizeOneShotSfx(this.audioCtx, targetNode, sfxId, this.sfxVolume);
  }

  /**
   * Bluetooth Anti-Sleep Keep-Alive (inaudible ~-90dB 20Hz carrier directly to destination)
   */
  getBluetoothKeepAlive() {
    return this.btKeepAlive;
  }

  setBluetoothKeepAlive(enabled) {
    this.btKeepAlive = Boolean(enabled);
    if (this.btKeepAlive) {
      this._startKeepAlive();
    } else {
      this._stopKeepAlive();
    }
    return this.btKeepAlive;
  }

  _startKeepAlive() {
    if (
      this._keepAliveOsc ||
      !this.audioCtx ||
      !this.audioCtx.destination ||
      typeof this.audioCtx.createOscillator !== 'function' ||
      typeof this.audioCtx.createGain !== 'function'
    ) {
      return;
    }
    try {
      const now = this.audioCtx.currentTime || 0;
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency?.setValueAtTime?.(20, now);
      if (typeof gain.gain?.setValueAtTime === 'function') {
        gain.gain.setValueAtTime(0.00003, now);
      } else if (gain.gain) {
        gain.gain.value = 0.00003;
      }
      osc.connect(gain);
      gain.connect(this.audioCtx.destination);
      osc.start?.(now);
      this._keepAliveOsc = osc;
      this._keepAliveGain = gain;
    } catch (_) {
      this._stopKeepAlive();
    }
  }

  _stopKeepAlive() {
    if (this._keepAliveOsc) {
      try { this._keepAliveOsc.stop?.(); } catch (_) {}
      try { this._keepAliveOsc.disconnect?.(); } catch (_) {}
      this._keepAliveOsc = null;
    }
    if (this._keepAliveGain) {
      try { this._keepAliveGain.disconnect?.(); } catch (_) {}
      this._keepAliveGain = null;
    }
  }

  clearSfxCache(trackId = null) {
    if (trackId) {
      this._sfxBufferCache.delete(trackId);
    } else {
      this._sfxBufferCache.clear();
    }
  }

  /**
   * Plays an imported custom audio file on the independent One-Shot SFX overlay bus
   * without interrupting active music playback.
   * @param {Object} track
   * @returns {Promise<boolean>}
   */
  async playOneShotTrack(track) {
    if (!track) return false;
    this.initAudioContext();

    const trackGainFactor =
      typeof track.customGain === 'number' && !isNaN(track.customGain) ? track.customGain : 1.0;
    const effectiveVol = Math.max(0.05, Math.min(2.0, this.sfxVolume * trackGainFactor));
    const targetNode = this.compressor || this.masterGain || this.audioCtx?.destination;

    // Preferred path: cached decoded AudioBuffer for zero-latency overlapping playback
    if (
      this.audioCtx &&
      targetNode &&
      typeof this.audioCtx.createBufferSource === 'function' &&
      typeof this.audioCtx.createGain === 'function'
    ) {
      let decoded = this._sfxBufferCache.get(track.id) || null;
      if (!decoded && typeof this.audioCtx.decodeAudioData === 'function') {
        const rawBuf = await this._extractTrackArrayBuffer(track);
        if (rawBuf) {
          try {
            decoded = await this.audioCtx.decodeAudioData(rawBuf);
            if (decoded && track.id) {
              this._sfxBufferCache.set(track.id, decoded);
            }
          } catch (_) {
            decoded = null;
          }
        }
      }

      if (decoded) {
        const now = this.audioCtx.currentTime || 0;
        const src = this.audioCtx.createBufferSource();
        src.buffer = decoded;
        const gain = this.audioCtx.createGain();
        if (typeof gain.gain?.setValueAtTime === 'function') {
          gain.gain.setValueAtTime(effectiveVol, now);
        } else if (gain.gain) {
          gain.gain.value = effectiveVol;
        }
        src.connect(gain);
        gain.connect(targetNode);
        src.onended = () => {
          try { src.disconnect(); } catch (_) {}
          try { gain.disconnect(); } catch (_) {}
        };
        src.start(now);
        return true;
      }
    }

    // Fallback path: standalone temporary HTMLAudioElement (still independent of currentTrack)
    const AudioConstructor =
      (typeof window !== 'undefined' && window.Audio) ||
      (typeof Audio !== 'undefined' ? Audio : null);
    if (!AudioConstructor) return false;

    let tempUrl = null;
    let srcUrl = track.url || null;
    if (!srcUrl && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      if (typeof Blob !== 'undefined' && track.blob instanceof Blob) {
        tempUrl = URL.createObjectURL(track.blob);
        srcUrl = tempUrl;
      } else if (
        (typeof ArrayBuffer !== 'undefined' && track.blob instanceof ArrayBuffer) ||
        (typeof Uint8Array !== 'undefined' && track.blob instanceof Uint8Array)
      ) {
        const blob = new Blob([track.blob], { type: track.type || 'audio/mpeg' });
        tempUrl = URL.createObjectURL(blob);
        srcUrl = tempUrl;
      }
    }
    if (!srcUrl) return false;

    const audio = new AudioConstructor(srcUrl);
    audio.volume = Math.max(0, Math.min(1, effectiveVol * this.volume));
    const cleanup = () => {
      if (tempUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        try { URL.revokeObjectURL(tempUrl); } catch (_) {}
      }
    };
    audio.onended = cleanup;
    audio.onerror = cleanup;
    try {
      await audio.play();
      return true;
    } catch (_) {
      cleanup();
      return false;
    }
  }

  getCurrentTrack() {
    return this.currentTrack;
  }

  getCurrentTime() {
    return this.currentAudioElement ? this.currentAudioElement.currentTime || 0 : 0;
  }

  getDuration() {
    return this.currentAudioElement && !isNaN(this.currentAudioElement.duration)
      ? this.currentAudioElement.duration
      : 0;
  }

  seek(seconds) {
    if (!this.currentAudioElement) return;
    const num = Number(seconds);
    if (isNaN(num)) return;
    const duration = this.getDuration();
    const target = duration > 0 ? Math.max(0, Math.min(num, duration)) : Math.max(0, num);
    try {
      this.currentAudioElement.currentTime = target;
    } catch (err) {
      console.warn('Seeking audio failed:', err);
    }
  }

  seekRelative(deltaSeconds) {
    this.seek(this.getCurrentTime() + deltaSeconds);
  }
}
