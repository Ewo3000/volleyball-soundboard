import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

describe('v1.19.0 Hall-Tested EQ, Set-End Auto-Reset & Gegnerpunkte Sonstiges Pool', () => {
  it('EQ_PRESETS.jbl_halle matches hall-tested settings (80 Hz HPF, Bass -3 dB, +1 dB clarity)', async () => {
    const { EQ_PRESETS } = await import('../js/audio-engine.js');
    assert.deepEqual(
      {
        highpassFreq: EQ_PRESETS.jbl_halle.highpassFreq,
        low: EQ_PRESETS.jbl_halle.low,
        mud: EQ_PRESETS.jbl_halle.mud,
        mid: EQ_PRESETS.jbl_halle.mid,
        high: EQ_PRESETS.jbl_halle.high
      },
      {
        highpassFreq: 80,
        low: -3.0,
        mud: -1.5,
        mid: 1.0,
        high: 1.0
      }
    );
  });

  it('isSetFinished enforces volleyball 25+ points with >= 2-point lead', async () => {
    const { isSetFinished } = await import('../js/app.js');

    assert.equal(isSetFinished({ home: 24, guest: 23 }), false);
    assert.equal(isSetFinished({ home: 24, guest: 24 }), false);
    assert.equal(isSetFinished({ home: 25, guest: 24 }), false);
    assert.equal(isSetFinished({ home: 24, guest: 25 }), false);
    assert.equal(isSetFinished({ home: 25, guest: 25 }), false);
    assert.equal(isSetFinished({ home: 26, guest: 25 }), false);

    assert.equal(isSetFinished({ home: 25, guest: 23 }), true);
    assert.equal(isSetFinished({ home: 23, guest: 25 }), true);
    assert.equal(isSetFinished({ home: 26, guest: 24 }), true);
    assert.equal(isSetFinished({ home: 25, guest: 27 }), true);
  });

  it('incrementScoreManual and recordButtonScore automatically reset scoreboard to 0:0 after set completion', async () => {
    const { MemoryStorageEngine, setDefaultStorage } = await import('../js/db.js');
    const memoryDb = new MemoryStorageEngine();
    await memoryDb.init();
    setDefaultStorage(memoryDb);

    const app = await import(`../js/app.js?t=${Date.now()}`);
    try {
      app.setScoreboardVisible(true);
      app.setWarmupMode(false);
      app.resetScoreboard();

      // Build up to 24:24 via manual taps
      for (let i = 0; i < 24; i++) {
        app.incrementScoreManual('home');
        app.incrementScoreManual('guest');
      }
      assert.deepEqual(app.scoreboardState, { home: 24, guest: 24 });

      // 25:24 continues
      assert.equal(app.incrementScoreManual('home').action, 'manual');
      assert.deepEqual(app.scoreboardState, { home: 25, guest: 24 });

      // 25:25 continues
      assert.equal(app.incrementScoreManual('guest').action, 'manual');
      assert.deepEqual(app.scoreboardState, { home: 25, guest: 25 });

      // 25:26 continues
      assert.equal(app.incrementScoreManual('guest').action, 'manual');
      assert.deepEqual(app.scoreboardState, { home: 25, guest: 26 });

      // 25:27 finishes set -> auto-resets to 0:0
      const endManual = app.incrementScoreManual('guest');
      assert.equal(endManual.action, 'set_finished');
      assert.equal(endManual.winner, 'guest');
      assert.deepEqual(endManual.finalScore, { home: 25, guest: 27 });
      assert.deepEqual(app.scoreboardState, { home: 0, guest: 0 });

      // Also verify recordButtonScore auto-resets at 25:23
      for (let i = 0; i < 24; i++) {
        app.incrementScoreManual('home');
      }
      for (let i = 0; i < 23; i++) {
        app.incrementScoreManual('guest');
      }
      const endButton = app.recordButtonScore('home', 10000);
      assert.equal(endButton.action, 'set_finished');
      assert.equal(endButton.winner, 'home');
      assert.deepEqual(endButton.finalScore, { home: 25, guest: 23 });
      assert.deepEqual(app.scoreboardState, { home: 0, guest: 0 });

      // Verify mistap correction reaching 25:23 also triggers set_finished -> 0:0
      for (let i = 0; i < 24; i++) {
        app.incrementScoreManual('home');
      }
      for (let i = 0; i < 23; i++) {
        app.incrementScoreManual('guest');
      }
      app.recordButtonScore('guest', 20000); // 24:24
      const correctedEnd = app.recordButtonScore('home', 21000); // 25:23 -> set finished
      assert.equal(correctedEnd.action, 'set_finished');
      assert.equal(correctedEnd.winner, 'home');
      assert.deepEqual(app.scoreboardState, { home: 0, guest: 0 });
    } finally {
      app.setScoreboardVisible(false);
      app.resetScoreboard();
    }
  });

  it('playRandomOpponent plays tracks from sonstiges as well as gegner and still scores +1 guest', async () => {
    const { MemoryStorageEngine, setDefaultStorage } = await import('../js/db.js');
    const memoryDb = new MemoryStorageEngine();
    await memoryDb.init();
    setDefaultStorage(memoryDb);

    const app = await import(`../js/app.js?t=${Date.now()}`);
    const origTracks = app.allTracks.splice(0, app.allTracks.length);
    const origPlayTrack = app.audioEngine.playTrack;
    const playedIds = [];
    app.audioEngine.playTrack = async (track) => {
      playedIds.push(track.id);
    };

    try {
      app.setScoreboardVisible(true);
      app.resetScoreboard();

      const sonstTrack = { id: 'sonst_1', name: 'Neutral_Hit.mp3', cleanTitle: 'Neutral Hit', category: 'sonstiges_2', suffix: '', playCount: 0 };
      const aceTrack = { id: 'ace_only', name: 'Ace.mp3', cleanTitle: 'Ace', category: 'ass_angriff', suffix: '_ACE', playCount: 0 };
      await memoryDb.saveTracks([sonstTrack, aceTrack]);
      app.allTracks.push(sonstTrack, aceTrack);

      app.playRandomOpponent();
      assert.deepEqual(playedIds, ['sonst_1'], 'playRandomOpponent must pick from sonstiges when available');
      assert.deepEqual(app.scoreboardState, { home: 0, guest: 1 }, 'playRandomOpponent must still score +1 guest');
    } finally {
      app.setScoreboardVisible(false);
      app.resetScoreboard();
      app.audioEngine.playTrack = origPlayTrack;
      app.allTracks.splice(0, app.allTracks.length, ...origTracks);
    }
  });
});
