import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const CSS_PATH = 'css/app.css';

test('css/app.css exists and is non-empty', () => {
  assert.ok(fs.existsSync(CSS_PATH), 'css/app.css must exist');
  const content = fs.readFileSync(CSS_PATH, 'utf8');
  assert.ok(content.length > 500, 'css/app.css should contain substantial styling');
});

test('css/app.css defines required brand and category colors', () => {
  const content = fs.readFileSync(CSS_PATH, 'utf8');
  const upper = content.toUpperCase();

  // OLED Dark background & Pixel Light background
  assert.ok(upper.includes('#000000'), 'must contain OLED dark background #000000');
  assert.ok(upper.includes('#F7F9FC'), 'must contain Pixel light background #F7F9FC');
  // SV 1845 Esslingen Club Blue
  assert.ok(upper.includes('#1B75BC'), 'must contain club blue #1B75BC');
  // Flame Red
  assert.ok(upper.includes('#E53935'), 'must contain flame red #E53935');
  // Emerald Green for Sonstiges 1, 2, 3
  assert.ok(upper.includes('#10B981') || upper.includes('#059669'), 'must contain emerald green #10B981 or #059669');
  // Purple for Spaß & Extras
  assert.ok(upper.includes('#8E24AA') || upper.includes('#9333EA'), 'must contain purple #8E24AA or #9333EA');
  // Amber for Timeout
  assert.ok(upper.includes('#F59E0B'), 'must contain amber #F59E0B for timeout');
  // Orange for 6/7
  assert.ok(upper.includes('#EA580C'), 'must contain orange #EA580C for 6/7');
  // Indigo for random points
  assert.ok(upper.includes('#4338CA') || upper.includes('#4F46E5'), 'must contain indigo #4338CA or #4F46E5');
  // Signal Red for Stop
  assert.ok(upper.includes('#DC2626'), 'must contain signal red #DC2626 for stop');
});

test('css/app.css defines responsive layouts and mobile query', () => {
  const content = fs.readFileSync(CSS_PATH, 'utf8');
  assert.ok(content.includes('@media (max-width: 768px)') || content.includes('@media(max-width:768px)') || content.includes('@media (max-width:768px)'), 'must include max-width: 768px media query');
  // 7 column grid in tablet landscape
  assert.ok(content.includes('grid-template-columns') || content.includes('columns'), 'must specify grid layout');
});

test('css/app.css defines touch ergonomics, active playing glow, and zoom container', () => {
  const content = fs.readFileSync(CSS_PATH, 'utf8');
  assert.ok(content.includes('touch-action: manipulation') || content.includes('touch-action:manipulation'), 'must specify touch-action: manipulation');
  assert.ok(content.includes('user-select: none') || content.includes('user-select:none'), 'must specify user-select: none');
  assert.ok(content.includes('@keyframes'), 'must define keyframes animation for playing pulse/glow');
  assert.ok(content.includes('transform-origin'), 'must configure zoom container transform-origin');
  assert.ok(content.includes('overflow-x: auto') || content.includes('overflow-x:auto'), 'must allow horizontal scroll/pan for zoomed board-container');
});

test('css/app.css styles quick action bar responsively with dynamic font scaling, two-line text and block button', () => {
  const content = fs.readFileSync(CSS_PATH, 'utf8');

  // Must constrain quick actions bar within viewport width
  assert.ok(content.includes('max-width: 100vw') || content.includes('max-width:100vw'), 'quick-actions-bar must have max-width: 100vw');
  // Must style .btn-subtext and .btn-main-text
  assert.ok(content.includes('.btn-subtext'), 'must define .btn-subtext styling');
  assert.ok(content.includes('.btn-main-text'), 'must define .btn-main-text styling');
  // Must style .btn-block in quick action bar
  assert.ok(content.includes('.btn-block'), 'must define .btn-block styling');
});

test('css/app.css implements tablet zero-scroll, 100dvh, and safe-area insets', () => {
  const content = fs.readFileSync(CSS_PATH, 'utf8');

  // Dynamic viewport units and overscroll lock
  assert.ok(content.includes('100dvh'), 'must use 100dvh for viewport containers');
  assert.ok(content.includes('overscroll-behavior: none'), 'must lock overscroll bouncing on root');

  // Safe area insets for notches, status bar, and home indicators
  assert.ok(content.includes('safe-area-inset-top'), 'must protect top edge with safe-area-inset-top');
  assert.ok(content.includes('safe-area-inset-bottom'), 'must protect bottom edge with safe-area-inset-bottom');
  assert.ok(content.includes('safe-area-inset-left'), 'must protect left edge with safe-area-inset-left');
  assert.ok(content.includes('safe-area-inset-right'), 'must protect right edge with safe-area-inset-right');
});

test('css/app.css ensures .song-btn and .track-btn have touch-action: manipulation', () => {
  const content = fs.readFileSync(CSS_PATH, 'utf8');
  assert.match(content, /\.song-btn,\s*\.track-btn\s*\{[^}]*touch-action:\s*manipulation;/, 'song/track buttons must declare touch-action: manipulation');
});

