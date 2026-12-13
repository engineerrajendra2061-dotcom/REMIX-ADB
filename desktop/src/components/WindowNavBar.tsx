import React from 'react';
import {
  BrainCircuit,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Eye,
  EyeOff,
  FolderKanban,
  Library,
  ListMusic,
  PanelBottom,
  PanelLeft,
  PanelRight,
  PlayCircle,
  RotateCcw,
  Settings,
  Sliders
} from 'lucide-react';
import { NavigationLayoutState, ScreenId, ScreenPanelVisibility } from '../types/models';
import { ALL_SCREENS, getScreenDefinition, getScreenPanels, getVisibleScreens } from '../utils/windowNavigation';

interface WindowNavBarProps {
  activeScreen: ScreenId;
  navigationLayout: NavigationLayoutState;
  onSelectScreen: (screen: ScreenId) => void;
  onStepScreen: (delta: -1 | 1) => void;
  onTogglePanel: (screenId: ScreenId, key: keyof ScreenPanelVisibility) => void;
  onToggleTopNav: () => void;
  onHideCurrentScreen: () => void;
  onShowAll: () => void;
}

export function renderScreenIcon(screenId: ScreenId, size = 14): React.ReactNode {
  switch (screenId) {
    case 'library':
      return <Library size={size} />;
    case 'playlist':
      return <ListMusic size={size} />;
    case 'player':
      return <PlayCircle size={size} />;
    case 'queue':
      return <FolderKanban size={size} />;
    case 'vision':
      return <BrainCircuit size={size} />;
    case 'equalizer':
      return <Sliders size={size} />;
    case 'settings':
      return <Settings size={size} />;
  }
}

export const WindowNavBar: React.FC<WindowNavBarProps> = ({
  activeScreen,
  navigationLayout,
  onSelectScreen,
  onStepScreen,
  onTogglePanel,
  onToggleTopNav,
  onHideCurrentScreen,
  onShowAll
}) => {
  const def = getScreenDefinition(activeScreen);
  const panels = getScreenPanels(navigationLayout, activeScreen);
  const visibleScreens = getVisibleScreens(navigationLayout);
  const hasAnyHidden =
    navigationLayout.hiddenScreens.length > 0 ||
    !navigationLayout.showTopNav ||
    !panels.showLeftPanel ||
    !panels.showRightPanel ||
    !panels.showBottomBar;

  if (!panels.showWindowNavBar) {
    return (
      <div className="window-nav-collapsed-anchor">
        <button
          type="button"
          className="window-nav-reveal-btn"
          onClick={() => onTogglePanel(activeScreen, 'showWindowNavBar')}
          title={`Show ${def.label} navigation bar`}
          aria-label={`Show ${def.label} navigation bar`}
        >
          {renderScreenIcon(activeScreen, 13)}
          <span>{def.shortLabel} Nav</span>
          <ChevronDown size={13} />
        </button>
      </div>
    );
  }

  return (
    <div className="window-nav-bar" role="region" aria-label={`${def.label} window navigation`}>
      <div className="window-nav-left">
        <div className="window-nav-pager">
          <button
            type="button"
            className="window-nav-chip"
            onClick={() => onStepScreen(-1)}
            disabled={visibleScreens.length <= 1}
            title="Previous visible window"
            aria-label="Previous visible window"
          >
            <ChevronLeft size={13} />
          </button>
          <button
            type="button"
            className="window-nav-chip"
            onClick={() => onStepScreen(1)}
            disabled={visibleScreens.length <= 1}
            title="Next visible window"
            aria-label="Next visible window"
          >
            <ChevronRight size={13} />
          </button>
        </div>

        <div className="window-nav-title">
          {renderScreenIcon(activeScreen, 14)}
          <span>{def.label}</span>
          <span className="window-nav-count">
            {visibleScreens.length}/{ALL_SCREENS.length}
          </span>
        </div>

        {!navigationLayout.showTopNav && (
          <div className="window-nav-inline-tabs" aria-label="Quick window switcher">
            {visibleScreens.map((scr) => (
              <button
                key={scr.id}
                type="button"
                className={`window-nav-chip ${scr.id === activeScreen ? 'active' : ''}`}
                onClick={() => onSelectScreen(scr.id)}
              >
                {renderScreenIcon(scr.id, 12)}
                <span>{scr.shortLabel}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="window-nav-controls">
        {def.hasLeftPanel && (
          <button
            type="button"
            className={`window-nav-chip ${panels.showLeftPanel ? 'active' : ''}`}
            onClick={() => onTogglePanel(activeScreen, 'showLeftPanel')}
            title={panels.showLeftPanel ? `Hide ${def.label} left sidebar` : `Show ${def.label} left sidebar`}
            aria-pressed={panels.showLeftPanel}
          >
            <PanelLeft size={13} />
            <span>{panels.showLeftPanel ? 'Hide Left' : 'Show Left'}</span>
          </button>
        )}

        {def.hasRightPanel && (
          <button
            type="button"
            className={`window-nav-chip ${panels.showRightPanel ? 'active' : ''}`}
            onClick={() => onTogglePanel(activeScreen, 'showRightPanel')}
            title={panels.showRightPanel ? `Hide ${def.label} right panel` : `Show ${def.label} right panel`}
            aria-pressed={panels.showRightPanel}
          >
            <PanelRight size={13} />
            <span>{panels.showRightPanel ? 'Hide Right' : 'Show Right'}</span>
          </button>
        )}

        {def.hasBottomBar && (
          <button
            type="button"
            className={`window-nav-chip ${panels.showBottomBar ? 'active' : ''}`}
            onClick={() => onTogglePanel(activeScreen, 'showBottomBar')}
            title={panels.showBottomBar ? 'Hide bottom player bar' : 'Show bottom player bar'}
            aria-pressed={panels.showBottomBar}
          >
            <PanelBottom size={13} />
            <span>{panels.showBottomBar ? 'Hide Bar' : 'Show Bar'}</span>
          </button>
        )}

        <button
          type="button"
          className={`window-nav-chip ${navigationLayout.showTopNav ? 'active' : ''}`}
          onClick={onToggleTopNav}
          title={navigationLayout.showTopNav ? 'Hide top navigation tabs' : 'Show top navigation tabs'}
          aria-pressed={navigationLayout.showTopNav}
        >
          {navigationLayout.showTopNav ? <Eye size={13} /> : <EyeOff size={13} />}
          <span>{navigationLayout.showTopNav ? 'Top Nav' : 'Show Top'}</span>
        </button>

        <button
          type="button"
          className="window-nav-chip"
          onClick={onHideCurrentScreen}
          disabled={visibleScreens.length <= 1}
          title={`Hide ${def.label} window`}
          aria-label={`Hide ${def.label} window`}
        >
          <EyeOff size={13} />
          <span>Hide Window</span>
        </button>

        {hasAnyHidden && (
          <button
            type="button"
            className="window-nav-chip accent"
            onClick={onShowAll}
            title="Show all 7 windows and panels"
          >
            <RotateCcw size={12} />
            <span>Show All</span>
          </button>
        )}

        <button
          type="button"
          className="window-nav-chip"
          onClick={() => onTogglePanel(activeScreen, 'showWindowNavBar')}
          title={`Hide ${def.label} navigation bar`}
          aria-label={`Hide ${def.label} navigation bar`}
        >
          <ChevronUp size={13} />
        </button>
      </div>
    </div>
  );
};
