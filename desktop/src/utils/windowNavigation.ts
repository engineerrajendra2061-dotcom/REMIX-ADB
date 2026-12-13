import { NavigationLayoutState, ScreenId, ScreenPanelVisibility } from '../types/models';

export interface ScreenDefinition {
  id: ScreenId;
  label: string;
  shortLabel: string;
  hasLeftPanel: boolean;
  hasRightPanel: boolean;
  hasBottomBar: boolean;
}

export const ALL_SCREENS: ScreenDefinition[] = [
  { id: 'library', label: 'Media Library', shortLabel: 'Library', hasLeftPanel: true, hasRightPanel: true, hasBottomBar: true },
  { id: 'playlist', label: 'Playlist', shortLabel: 'Playlist', hasLeftPanel: true, hasRightPanel: true, hasBottomBar: true },
  { id: 'player', label: 'Player', shortLabel: 'Player', hasLeftPanel: false, hasRightPanel: true, hasBottomBar: false },
  { id: 'queue', label: 'Queue', shortLabel: 'Queue', hasLeftPanel: true, hasRightPanel: true, hasBottomBar: true },
  { id: 'vision', label: 'Smart Vision', shortLabel: 'Vision', hasLeftPanel: true, hasRightPanel: true, hasBottomBar: true },
  { id: 'equalizer', label: 'Equalizer', shortLabel: 'Equalizer', hasLeftPanel: true, hasRightPanel: true, hasBottomBar: true },
  { id: 'settings', label: 'Settings', shortLabel: 'Settings', hasLeftPanel: true, hasRightPanel: true, hasBottomBar: true }
];

export const ALL_SCREEN_IDS: ScreenId[] = ALL_SCREENS.map((s) => s.id);

export function createDefaultPanelVisibility(): ScreenPanelVisibility {
  return {
    showLeftPanel: true,
    showRightPanel: true,
    showBottomBar: true,
    showWindowNavBar: true
  };
}

export function createDefaultNavigationLayout(): NavigationLayoutState {
  const panelsByScreen = {} as Record<ScreenId, ScreenPanelVisibility>;
  for (const id of ALL_SCREEN_IDS) {
    panelsByScreen[id] = createDefaultPanelVisibility();
  }
  return {
    hiddenScreens: [],
    showTopNav: true,
    panelsByScreen
  };
}

export function normalizeNavigationLayout(raw?: Partial<NavigationLayoutState> | null): NavigationLayoutState {
  const base = createDefaultNavigationLayout();
  if (!raw) return base;

  const validSet = new Set<ScreenId>(ALL_SCREEN_IDS);
  const dedupHidden = Array.from(
    new Set((Array.isArray(raw.hiddenScreens) ? raw.hiddenScreens : []).filter((id): id is ScreenId => validSet.has(id)))
  );
  // Guarantee at least one screen remains visible
  const safeHidden = dedupHidden.length >= ALL_SCREEN_IDS.length ? dedupHidden.slice(0, ALL_SCREEN_IDS.length - 1) : dedupHidden;

  const panelsByScreen = { ...base.panelsByScreen };
  for (const id of ALL_SCREEN_IDS) {
    const incoming = raw.panelsByScreen?.[id];
    if (incoming) {
      panelsByScreen[id] = {
        showLeftPanel: typeof incoming.showLeftPanel === 'boolean' ? incoming.showLeftPanel : true,
        showRightPanel: typeof incoming.showRightPanel === 'boolean' ? incoming.showRightPanel : true,
        showBottomBar: typeof incoming.showBottomBar === 'boolean' ? incoming.showBottomBar : true,
        showWindowNavBar: typeof incoming.showWindowNavBar === 'boolean' ? incoming.showWindowNavBar : true
      };
    }
  }

  return {
    hiddenScreens: safeHidden,
    showTopNav: typeof raw.showTopNav === 'boolean' ? raw.showTopNav : true,
    panelsByScreen
  };
}

export function getVisibleScreens(layout: NavigationLayoutState): ScreenDefinition[] {
  const hiddenSet = new Set(layout.hiddenScreens);
  const visible = ALL_SCREENS.filter((s) => !hiddenSet.has(s.id));
  return visible.length > 0 ? visible : [ALL_SCREENS[0]];
}

export function getScreenDefinition(screenId: ScreenId): ScreenDefinition {
  return ALL_SCREENS.find((s) => s.id === screenId) || ALL_SCREENS[0];
}

export function getScreenPanels(layout: NavigationLayoutState, screenId: ScreenId): ScreenPanelVisibility {
  return layout.panelsByScreen[screenId] || createDefaultPanelVisibility();
}

export function toggleScreenVisibility(
  layout: NavigationLayoutState,
  screenId: ScreenId,
  activeScreen: ScreenId
): { layout: NavigationLayoutState; nextActiveScreen: ScreenId; changed: boolean } {
  const isCurrentlyHidden = layout.hiddenScreens.includes(screenId);

  if (isCurrentlyHidden) {
    const nextHidden = layout.hiddenScreens.filter((id) => id !== screenId);
    return {
      layout: { ...layout, hiddenScreens: nextHidden },
      nextActiveScreen: activeScreen,
      changed: true
    };
  }

  // Prevent hiding all 7 windows at once
  const visibleCount = ALL_SCREEN_IDS.length - layout.hiddenScreens.length;
  if (visibleCount <= 1) {
    return { layout, nextActiveScreen: activeScreen, changed: false };
  }

  const nextHidden = [...layout.hiddenScreens, screenId];
  const nextLayout: NavigationLayoutState = { ...layout, hiddenScreens: nextHidden };
  let nextActiveScreen = activeScreen;
  if (activeScreen === screenId) {
    const remaining = getVisibleScreens(nextLayout);
    nextActiveScreen = remaining[0].id;
  }

  return { layout: nextLayout, nextActiveScreen, changed: true };
}

export function revealAndSelectScreen(
  layout: NavigationLayoutState,
  screenId: ScreenId
): { layout: NavigationLayoutState; nextActiveScreen: ScreenId } {
  if (!layout.hiddenScreens.includes(screenId)) {
    return { layout, nextActiveScreen: screenId };
  }
  return {
    layout: { ...layout, hiddenScreens: layout.hiddenScreens.filter((id) => id !== screenId) },
    nextActiveScreen: screenId
  };
}

export function toggleScreenPanel(
  layout: NavigationLayoutState,
  screenId: ScreenId,
  panelKey: keyof ScreenPanelVisibility
): NavigationLayoutState {
  const cur = getScreenPanels(layout, screenId);
  return {
    ...layout,
    panelsByScreen: {
      ...layout.panelsByScreen,
      [screenId]: {
        ...cur,
        [panelKey]: !cur[panelKey]
      }
    }
  };
}

export function setScreenAllPanelsVisible(
  layout: NavigationLayoutState,
  screenId: ScreenId,
  visible: boolean
): NavigationLayoutState {
  return {
    ...layout,
    panelsByScreen: {
      ...layout.panelsByScreen,
      [screenId]: {
        showLeftPanel: visible,
        showRightPanel: visible,
        showBottomBar: visible,
        showWindowNavBar: true
      }
    }
  };
}

export function stepVisibleScreen(layout: NavigationLayoutState, activeScreen: ScreenId, delta: -1 | 1): ScreenId {
  const visible = getVisibleScreens(layout);
  if (visible.length <= 1) return activeScreen;
  const curIdx = visible.findIndex((s) => s.id === activeScreen);
  const baseIdx = curIdx === -1 ? 0 : curIdx;
  const nextIdx = (baseIdx + delta + visible.length) % visible.length;
  return visible[nextIdx].id;
}

export function showAllScreensAndPanels(): NavigationLayoutState {
  return createDefaultNavigationLayout();
}
