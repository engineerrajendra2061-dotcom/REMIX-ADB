import { AppSettings } from '../types/models';

export interface ShortcutKeyEventLike {
  key: string;
  code: string;
  ctrlKey: boolean;
  metaKey?: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

export type VlcShortcutAction =
  | { type: 'exitFullscreen' }
  | { type: 'toggleFullscreen' }
  | { type: 'openSearch' }
  | { type: 'openFiles' }
  | { type: 'openStream' }
  | { type: 'togglePlay' }
  | { type: 'stop' }
  | { type: 'seekDelta'; deltaSec: number }
  | { type: 'seekPercent'; percent: number }
  | { type: 'seekStart' }
  | { type: 'seekEnd' }
  | { type: 'frameStep'; dir: -1 | 1 }
  | { type: 'volumeDelta'; delta: number }
  | { type: 'toggleMute' }
  | { type: 'speedStep'; dir: -1 | 1 }
  | { type: 'speedReset' }
  | { type: 'nextTrack' }
  | { type: 'prevTrack' }
  | { type: 'toggleMiniPlayer' }
  | { type: 'screenshot' }
  | { type: 'setPointA' }
  | { type: 'setPointB' }
  | { type: 'clearAB' }
  | { type: 'cycleAspectRatio' }
  | { type: 'cycleZoom' }
  | { type: 'cycleSubtitle' }
  | { type: 'subtitleDelay'; deltaSec: number }
  | { type: 'cycleAudioTrack' }
  | { type: 'cycleRepeat' }
  | { type: 'toggleShuffle' }
  | { type: 'addBookmark' };

const KEY_TO_CODE_MAP: Record<string, string[]> = {
  space: ['Space'],
  arrowleft: ['ArrowLeft'],
  arrowright: ['ArrowRight'],
  arrowup: ['ArrowUp'],
  arrowdown: ['ArrowDown'],
  enter: ['Enter', 'NumpadEnter'],
  escape: ['Escape'],
  backspace: ['Backspace'],
  home: ['Home'],
  end: ['End'],
  ',': ['Comma'],
  '.': ['Period'],
  '[': ['BracketLeft'],
  ']': ['BracketRight'],
  '\\': ['Backslash'],
  '=': ['Equal', 'NumpadAdd'],
  '+': ['Equal', 'NumpadAdd'],
  '-': ['Minus', 'NumpadSubtract'],
  '/': ['Slash']
};

export function isEditableTarget(el: { tagName?: string; type?: string; isContentEditable?: boolean } | null): boolean {
  if (!el) return false;
  if (el.isContentEditable) return true;
  const tag = (el.tagName || '').toLowerCase();
  if (tag === 'textarea' || tag === 'select') return true;
  if (tag === 'input') {
    const type = (el.type || 'text').toLowerCase();
    // Range sliders, checkboxes, radios, and buttons must NOT swallow VLC playback keys
    return !['range', 'checkbox', 'radio', 'button', 'submit', 'reset'].includes(type);
  }
  return false;
}

function keyMatchesToken(e: ShortcutKeyEventLike, token: string): boolean {
  const normalized = token.trim().toLowerCase();
  if (!normalized) return false;

  const pressedKey = e.key === ' ' ? 'space' : (e.key || '').toLowerCase();
  if (pressedKey === normalized) return true;

  // Match physical key code so shortcuts still work when Nepali / non-Latin IME is active
  if (/^[a-z]$/.test(normalized)) {
    return e.code === `Key${normalized.toUpperCase()}`;
  }
  if (/^[0-9]$/.test(normalized)) {
    return e.code === `Digit${normalized}` || e.code === `Numpad${normalized}`;
  }
  if (/^f([1-9]|1[0-2])$/.test(normalized)) {
    return e.code === normalized.toUpperCase();
  }
  const mappedCodes = KEY_TO_CODE_MAP[normalized];
  if (mappedCodes && mappedCodes.includes(e.code)) {
    return true;
  }
  return false;
}

export function matchesShortcut(e: ShortcutKeyEventLike, binding: string): boolean {
  if (!binding) return false;
  const parts = binding.split('+').map((p) => p.trim().toLowerCase()).filter(Boolean);
  if (!parts.length) return false;
  const keyPart = parts[parts.length - 1];
  const needCtrl = parts.includes('ctrl') || parts.includes('cmd');
  const needShift = parts.includes('shift');
  const needAlt = parts.includes('alt');

  const hasCtrl = Boolean(e.ctrlKey || e.metaKey);
  if (hasCtrl !== needCtrl || Boolean(e.altKey) !== needAlt) return false;

  // Allow Shift for symbols that require Shift on standard keyboards (e.g. '+' on US layout)
  const allowImplicitShift = keyPart === '+' || (keyPart === '=' && e.key === '+');
  if (!allowImplicitShift && Boolean(e.shiftKey) !== needShift) return false;

  return keyMatchesToken(e, keyPart);
}

function hasNoModifiers(e: ShortcutKeyEventLike): boolean {
  return !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey;
}

export function resolveVlcShortcutAction(
  e: ShortcutKeyEventLike,
  shortcuts: AppSettings['shortcuts'],
  playback: Pick<AppSettings['playback'], 'seekStepSec' | 'seekForwardStepSec' | 'longSeekStepSec'>,
  isFullscreen: boolean
): VlcShortcutAction | null {
  const stepBack = playback.seekStepSec || 5;
  const stepForward = playback.seekForwardStepSec || stepBack;
  const longStep = playback.longSeekStepSec || 30;
  const ctrlOrMeta = Boolean(e.ctrlKey || e.metaKey);

  // Global window / modal shortcuts (work regardless of custom bindings)
  if (e.code === 'Escape' || e.key === 'Escape') {
    return isFullscreen ? { type: 'exitFullscreen' } : null;
  }
  if (e.code === 'F11' || e.key === 'F11') {
    return { type: 'toggleFullscreen' };
  }
  if (matchesShortcut(e, shortcuts.openSearch)) {
    return { type: 'openSearch' };
  }
  if (ctrlOrMeta && !e.altKey && !e.shiftKey && keyMatchesToken(e, 'o')) {
    return { type: 'openFiles' };
  }
  if (ctrlOrMeta && !e.altKey && !e.shiftKey && keyMatchesToken(e, 'n')) {
    return { type: 'openStream' };
  }

  // VLC multi-tier Arrow seeking (checked BEFORE plain ArrowLeft/ArrowRight)
  if (keyMatchesToken(e, 'arrowleft')) {
    if (ctrlOrMeta && !e.altKey && !e.shiftKey) return { type: 'seekDelta', deltaSec: -60 };
    if (e.altKey && !ctrlOrMeta && !e.shiftKey) return { type: 'seekDelta', deltaSec: -10 };
    if (e.shiftKey && !ctrlOrMeta && !e.altKey) return { type: 'seekDelta', deltaSec: -3 };
  }
  if (keyMatchesToken(e, 'arrowright')) {
    if (ctrlOrMeta && !e.altKey && !e.shiftKey) return { type: 'seekDelta', deltaSec: 60 };
    if (e.altKey && !ctrlOrMeta && !e.shiftKey) return { type: 'seekDelta', deltaSec: 10 };
    if (e.shiftKey && !ctrlOrMeta && !e.altKey) return { type: 'seekDelta', deltaSec: 3 };
  }

  // VLC Ctrl+ArrowUp / Ctrl+ArrowDown volume boost/step
  if (ctrlOrMeta && !e.altKey && !e.shiftKey && keyMatchesToken(e, 'arrowup')) {
    return { type: 'volumeDelta', delta: 0.05 };
  }
  if (ctrlOrMeta && !e.altKey && !e.shiftKey && keyMatchesToken(e, 'arrowdown')) {
    return { type: 'volumeDelta', delta: -0.05 };
  }

  // VLC Shift+S screenshot (also works alongside customizable screenshot key)
  if (e.shiftKey && !ctrlOrMeta && !e.altKey && keyMatchesToken(e, 's')) {
    return { type: 'screenshot' };
  }
  // VLC Shift+L repeat cycle, Shift+B audio track cycle, Shift+P mini player, Ctrl+P mini player
  if (e.shiftKey && !ctrlOrMeta && !e.altKey && keyMatchesToken(e, 'l')) {
    return { type: 'cycleRepeat' };
  }
  if (e.shiftKey && !ctrlOrMeta && !e.altKey && keyMatchesToken(e, 'b')) {
    return { type: 'cycleAudioTrack' };
  }
  if ((ctrlOrMeta || e.shiftKey) && !e.altKey && keyMatchesToken(e, 'p')) {
    return { type: 'toggleMiniPlayer' };
  }
  // Shift+[ / Shift+] for A-B repeat points
  if (e.shiftKey && !ctrlOrMeta && !e.altKey && e.code === 'BracketLeft') {
    return { type: 'setPointA' };
  }
  if (e.shiftKey && !ctrlOrMeta && !e.altKey && e.code === 'BracketRight') {
    return { type: 'setPointB' };
  }

  // User-configured custom bindings from Settings
  if (matchesShortcut(e, shortcuts.playPause)) return { type: 'togglePlay' };
  if (matchesShortcut(e, shortcuts.seekBack)) return { type: 'seekDelta', deltaSec: -stepBack };
  if (matchesShortcut(e, shortcuts.seekForward)) return { type: 'seekDelta', deltaSec: stepForward };
  if (matchesShortcut(e, shortcuts.seekBackLong)) return { type: 'seekDelta', deltaSec: -longStep };
  if (matchesShortcut(e, shortcuts.seekForwardLong)) return { type: 'seekDelta', deltaSec: longStep };
  if (matchesShortcut(e, shortcuts.framePrev)) return { type: 'frameStep', dir: -1 };
  if (matchesShortcut(e, shortcuts.frameNext)) return { type: 'frameStep', dir: 1 };
  if (matchesShortcut(e, shortcuts.volumeUp)) return { type: 'volumeDelta', delta: 0.05 };
  if (matchesShortcut(e, shortcuts.volumeDown)) return { type: 'volumeDelta', delta: -0.05 };
  if (matchesShortcut(e, shortcuts.mute)) return { type: 'toggleMute' };
  if (matchesShortcut(e, shortcuts.fullscreen)) return { type: 'toggleFullscreen' };
  if (matchesShortcut(e, shortcuts.nextTrack)) return { type: 'nextTrack' };
  if (matchesShortcut(e, shortcuts.prevTrack)) return { type: 'prevTrack' };
  if (matchesShortcut(e, shortcuts.speedUp)) return { type: 'speedStep', dir: 1 };
  if (matchesShortcut(e, shortcuts.speedDown)) return { type: 'speedStep', dir: -1 };
  if (matchesShortcut(e, shortcuts.clearAB)) return { type: 'clearAB' };

  // VLC standard single-key playback shortcuts (no modifiers)
  if (hasNoModifiers(e)) {
    if (keyMatchesToken(e, 'k')) return { type: 'togglePlay' };
    if (keyMatchesToken(e, 's')) return { type: 'stop' };
    if (keyMatchesToken(e, 'e')) return { type: 'frameStep', dir: 1 };
    if (keyMatchesToken(e, 'p')) return { type: 'prevTrack' };
    if (keyMatchesToken(e, ']')) return { type: 'speedStep', dir: 1 };
    if (keyMatchesToken(e, '[')) return { type: 'speedStep', dir: -1 };
    if (keyMatchesToken(e, 'backspace')) return { type: 'speedReset' };
    if (keyMatchesToken(e, 'a')) return { type: 'cycleAspectRatio' };
    if (keyMatchesToken(e, 'c') || keyMatchesToken(e, 'z')) return { type: 'cycleZoom' };
    if (keyMatchesToken(e, 'v')) return { type: 'cycleSubtitle' };
    if (keyMatchesToken(e, 'g')) return { type: 'subtitleDelay', deltaSec: -0.05 };
    if (keyMatchesToken(e, 'h')) return { type: 'subtitleDelay', deltaSec: 0.05 };
    if (keyMatchesToken(e, 'r')) return { type: 'toggleShuffle' };
    if (keyMatchesToken(e, 'home')) return { type: 'seekStart' };
    if (keyMatchesToken(e, 'end')) return { type: 'seekEnd' };

    // 0-9 number keys jump to 0%..90% of video duration (VLC & YouTube style)
    for (let digit = 0; digit <= 9; digit++) {
      if (keyMatchesToken(e, String(digit))) {
        return { type: 'seekPercent', percent: digit * 0.1 };
      }
    }
  }

  // Plus key with Shift (US layout Shift+= produces '+')
  if (e.shiftKey && !ctrlOrMeta && !e.altKey && (e.key === '+' || e.code === 'NumpadAdd')) {
    return { type: 'speedStep', dir: 1 };
  }

  // Fallback for custom bindings that overlap with VLC defaults if user customized them away from S/P/[/]
  if (matchesShortcut(e, shortcuts.miniPlayer)) return { type: 'toggleMiniPlayer' };
  if (matchesShortcut(e, shortcuts.screenshot)) return { type: 'screenshot' };
  if (matchesShortcut(e, shortcuts.setPointA)) return { type: 'setPointA' };
  if (matchesShortcut(e, shortcuts.setPointB)) return { type: 'setPointB' };

  return null;
}
