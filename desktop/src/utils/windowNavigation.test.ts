import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_SCREEN_IDS,
  createDefaultNavigationLayout,
  getScreenPanels,
  getVisibleScreens,
  normalizeNavigationLayout,
  revealAndSelectScreen,
  showAllScreensAndPanels,
  stepVisibleScreen,
  toggleScreenPanel,
  toggleScreenVisibility
} from './windowNavigation';

test('default navigation layout exposes all 7 windows and all per-window panels', () => {
  const layout = createDefaultNavigationLayout();
  assert.equal(ALL_SCREEN_IDS.length, 7);
  assert.equal(getVisibleScreens(layout).length, 7);
  assert.equal(layout.showTopNav, true);
  for (const id of ALL_SCREEN_IDS) {
    const panels = getScreenPanels(layout, id);
    assert.deepEqual(panels, {
      showLeftPanel: true,
      showRightPanel: true,
      showBottomBar: true,
      showWindowNavBar: true
    });
  }
});

test('toggling screen visibility hides and restores windows while preventing hiding the last window', () => {
  let layout = createDefaultNavigationLayout();
  let active: typeof ALL_SCREEN_IDS[number] = 'library';

  // Hide active window -> automatically switches to next visible window ('playlist')
  const r1 = toggleScreenVisibility(layout, 'library', active);
  assert.equal(r1.changed, true);
  assert.equal(r1.nextActiveScreen, 'playlist');
  assert.equal(getVisibleScreens(r1.layout).length, 6);
  layout = r1.layout;
  active = r1.nextActiveScreen;

  // Hide 5 more windows until only 1 remains
  for (const id of ['playlist', 'player', 'queue', 'vision', 'equalizer'] as const) {
    const res = toggleScreenVisibility(layout, id, active);
    assert.equal(res.changed, true);
    layout = res.layout;
    active = res.nextActiveScreen;
  }
  assert.equal(active, 'settings');
  assert.equal(getVisibleScreens(layout).length, 1);

  // Attempting to hide the last remaining window must be refused
  const blocked = toggleScreenVisibility(layout, 'settings', active);
  assert.equal(blocked.changed, false);
  assert.equal(getVisibleScreens(blocked.layout).length, 1);

  // Revealing a hidden window makes it visible and active
  const revealed = revealAndSelectScreen(layout, 'library');
  assert.equal(revealed.nextActiveScreen, 'library');
  assert.equal(revealed.layout.hiddenScreens.includes('library'), false);
});

test('per-window panel toggles are strictly independent across all 7 windows', () => {
  let layout = createDefaultNavigationLayout();
  layout = toggleScreenPanel(layout, 'library', 'showLeftPanel');
  layout = toggleScreenPanel(layout, 'player', 'showRightPanel');
  layout = toggleScreenPanel(layout, 'playlist', 'showBottomBar');

  assert.equal(getScreenPanels(layout, 'library').showLeftPanel, false);
  assert.equal(getScreenPanels(layout, 'library').showRightPanel, true);
  assert.equal(getScreenPanels(layout, 'playlist').showLeftPanel, true);
  assert.equal(getScreenPanels(layout, 'playlist').showBottomBar, false);
  assert.equal(getScreenPanels(layout, 'player').showRightPanel, false);
  assert.equal(getScreenPanels(layout, 'equalizer').showRightPanel, true);

  const restored = showAllScreensAndPanels();
  assert.equal(getScreenPanels(restored, 'library').showLeftPanel, true);
  assert.equal(getScreenPanels(restored, 'player').showRightPanel, true);
  assert.equal(getVisibleScreens(restored).length, 7);
});

test('stepVisibleScreen wraps cleanly across visible windows and normalizeNavigationLayout guards corrupt data', () => {
  let layout = createDefaultNavigationLayout();
  layout = toggleScreenVisibility(layout, 'playlist', 'library').layout;
  assert.equal(stepVisibleScreen(layout, 'library', 1), 'player');
  assert.equal(stepVisibleScreen(layout, 'library', -1), 'settings');

  // If corrupted storage hid all 7 screens, normalize keeps at least 1 visible
  const normalized = normalizeNavigationLayout({
    hiddenScreens: [...ALL_SCREEN_IDS],
    showTopNav: false
  });
  assert.equal(getVisibleScreens(normalized).length, 1);
  assert.equal(normalized.showTopNav, false);
});
