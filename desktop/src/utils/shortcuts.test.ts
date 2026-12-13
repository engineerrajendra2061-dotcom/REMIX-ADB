import test from 'node:test';
import assert from 'node:assert/strict';
import { isEditableTarget, matchesShortcut, resolveVlcShortcutAction, ShortcutKeyEventLike } from './shortcuts';
import { AppSettings } from '../types/models';

const DEFAULT_SHORTCUTS: AppSettings['shortcuts'] = {
  playPause: 'Space',
  seekBack: 'ArrowLeft',
  seekForward: 'ArrowRight',
  seekBackLong: 'J',
  seekForwardLong: 'L',
  framePrev: ',',
  frameNext: '.',
  volumeUp: 'ArrowUp',
  volumeDown: 'ArrowDown',
  mute: 'M',
  fullscreen: 'F',
  miniPlayer: 'P',
  screenshot: 'S',
  setPointA: '[',
  setPointB: ']',
  clearAB: '\\',
  speedUp: '=',
  speedDown: '-',
  nextTrack: 'N',
  prevTrack: 'B',
  openSearch: 'Ctrl+K'
};

const DEFAULT_PLAYBACK = {
  seekStepSec: 5,
  seekForwardStepSec: 5,
  longSeekStepSec: 30
};

function makeKey(overrides: Partial<ShortcutKeyEventLike>): ShortcutKeyEventLike {
  return {
    key: '',
    code: '',
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    altKey: false,
    ...overrides
  };
}

test('ArrowLeft and ArrowRight perform 5s seek and VLC Shift/Alt/Ctrl seek tiers', () => {
  assert.deepEqual(
    resolveVlcShortcutAction(makeKey({ key: 'ArrowRight', code: 'ArrowRight' }), DEFAULT_SHORTCUTS, DEFAULT_PLAYBACK, false),
    { type: 'seekDelta', deltaSec: 5 }
  );
  assert.deepEqual(
    resolveVlcShortcutAction(makeKey({ key: 'ArrowLeft', code: 'ArrowLeft' }), DEFAULT_SHORTCUTS, DEFAULT_PLAYBACK, false),
    { type: 'seekDelta', deltaSec: -5 }
  );
  assert.deepEqual(
    resolveVlcShortcutAction(makeKey({ key: 'ArrowRight', code: 'ArrowRight', shiftKey: true }), DEFAULT_SHORTCUTS, DEFAULT_PLAYBACK, false),
    { type: 'seekDelta', deltaSec: 3 }
  );
  assert.deepEqual(
    resolveVlcShortcutAction(makeKey({ key: 'ArrowLeft', code: 'ArrowLeft', altKey: true }), DEFAULT_SHORTCUTS, DEFAULT_PLAYBACK, false),
    { type: 'seekDelta', deltaSec: -10 }
  );
  assert.deepEqual(
    resolveVlcShortcutAction(makeKey({ key: 'ArrowRight', code: 'ArrowRight', ctrlKey: true }), DEFAULT_SHORTCUTS, DEFAULT_PLAYBACK, false),
    { type: 'seekDelta', deltaSec: 60 }
  );
});

test('Shortcuts work when Nepali or non-Latin keyboard layout produces non-ASCII e.key', () => {
  // User presses physical M key with Nepali layout ('म')
  assert.deepEqual(
    resolveVlcShortcutAction(makeKey({ key: 'म', code: 'KeyM' }), DEFAULT_SHORTCUTS, DEFAULT_PLAYBACK, false),
    { type: 'toggleMute' }
  );
  // User presses physical F key with Nepali layout ('ा')
  assert.deepEqual(
    resolveVlcShortcutAction(makeKey({ key: 'ा', code: 'KeyF' }), DEFAULT_SHORTCUTS, DEFAULT_PLAYBACK, false),
    { type: 'toggleFullscreen' }
  );
  // User presses physical Space / K
  assert.deepEqual(
    resolveVlcShortcutAction(makeKey({ key: 'क', code: 'KeyK' }), DEFAULT_SHORTCUTS, DEFAULT_PLAYBACK, false),
    { type: 'togglePlay' }
  );
});

test('Full VLC shortcuts cover speed, aspect ratio, zoom, subtitles, stop, screenshot, and 0-9% jumps', () => {
  assert.deepEqual(
    resolveVlcShortcutAction(makeKey({ key: ']', code: 'BracketRight' }), DEFAULT_SHORTCUTS, DEFAULT_PLAYBACK, false),
    { type: 'speedStep', dir: 1 }
  );
  assert.deepEqual(
    resolveVlcShortcutAction(makeKey({ key: '[', code: 'BracketLeft' }), DEFAULT_SHORTCUTS, DEFAULT_PLAYBACK, false),
    { type: 'speedStep', dir: -1 }
  );
  assert.deepEqual(
    resolveVlcShortcutAction(makeKey({ key: '+', code: 'Equal', shiftKey: true }), DEFAULT_SHORTCUTS, DEFAULT_PLAYBACK, false),
    { type: 'speedStep', dir: 1 }
  );
  assert.deepEqual(
    resolveVlcShortcutAction(makeKey({ key: 'Backspace', code: 'Backspace' }), DEFAULT_SHORTCUTS, DEFAULT_PLAYBACK, false),
    { type: 'speedReset' }
  );
  assert.deepEqual(
    resolveVlcShortcutAction(makeKey({ key: 's', code: 'KeyS' }), DEFAULT_SHORTCUTS, DEFAULT_PLAYBACK, false),
    { type: 'stop' }
  );
  assert.deepEqual(
    resolveVlcShortcutAction(makeKey({ key: 'S', code: 'KeyS', shiftKey: true }), DEFAULT_SHORTCUTS, DEFAULT_PLAYBACK, false),
    { type: 'screenshot' }
  );
  assert.deepEqual(
    resolveVlcShortcutAction(makeKey({ key: 'a', code: 'KeyA' }), DEFAULT_SHORTCUTS, DEFAULT_PLAYBACK, false),
    { type: 'cycleAspectRatio' }
  );
  assert.deepEqual(
    resolveVlcShortcutAction(makeKey({ key: 'v', code: 'KeyV' }), DEFAULT_SHORTCUTS, DEFAULT_PLAYBACK, false),
    { type: 'cycleSubtitle' }
  );
  assert.deepEqual(
    resolveVlcShortcutAction(makeKey({ key: '5', code: 'Digit5' }), DEFAULT_SHORTCUTS, DEFAULT_PLAYBACK, false),
    { type: 'seekPercent', percent: 0.5 }
  );
});

test('isEditableTarget blocks text inputs but allows range sliders and buttons', () => {
  assert.equal(isEditableTarget({ tagName: 'INPUT', type: 'text' }), true);
  assert.equal(isEditableTarget({ tagName: 'INPUT', type: 'search' }), true);
  assert.equal(isEditableTarget({ tagName: 'TEXTAREA' }), true);
  assert.equal(isEditableTarget({ tagName: 'SELECT' }), true);
  assert.equal(isEditableTarget({ tagName: 'DIV', isContentEditable: true }), true);

  assert.equal(isEditableTarget({ tagName: 'BUTTON' }), false);
  assert.equal(isEditableTarget({ tagName: 'INPUT', type: 'range' }), false);
  assert.equal(isEditableTarget({ tagName: 'INPUT', type: 'checkbox' }), false);
  assert.equal(isEditableTarget({ tagName: 'VIDEO' }), false);
});

test('matchesShortcut handles Ctrl+K and Space cleanly', () => {
  assert.equal(matchesShortcut(makeKey({ key: 'k', code: 'KeyK', ctrlKey: true }), 'Ctrl+K'), true);
  assert.equal(matchesShortcut(makeKey({ key: ' ', code: 'Space' }), 'Space'), true);
  assert.equal(matchesShortcut(makeKey({ key: ' ', code: 'Space', ctrlKey: true }), 'Space'), false);
});
