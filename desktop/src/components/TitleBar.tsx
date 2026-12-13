import React, { useEffect, useRef, useState } from 'react';
import {
  Eye,
  EyeOff,
  Globe,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Minus,
  Moon,
  PanelBottom,
  PanelLeft,
  PanelRight,
  PictureInPicture2,
  RotateCcw,
  Search,
  Square,
  X
} from 'lucide-react';
import { NavigationLayoutState, ScreenId, ScreenPanelVisibility } from '../types/models';
import { ALL_SCREENS, getScreenDefinition, getScreenPanels, getVisibleScreens } from '../utils/windowNavigation';
import { renderScreenIcon } from './WindowNavBar';

interface TitleBarProps {
  activeScreen: ScreenId;
  customAppTitle: string;
  customEditionTag: string;
  navigationLayout: NavigationLayoutState;
  onSelectScreen: (screen: ScreenId) => void;
  onRevealAndSelectScreen: (screen: ScreenId) => void;
  onToggleScreenVisibility: (screen: ScreenId) => void;
  onToggleTopNav: () => void;
  onToggleScreenPanel: (screen: ScreenId, panelKey: keyof ScreenPanelVisibility) => void;
  onShowAllWindows: () => void;
  isMaximized: boolean;
  isMiniPlayer: boolean;
  sleepRemainingSec: number | null;
  onOpenStream: () => void;
  onOpenSearch: () => void;
  onOpenSleepTimer: () => void;
  onToggleMiniPlayer: () => void;
  onToggleFullscreen: () => void;
  isBrowserMode?: boolean;
  onMinimize: () => void;
  onToggleMaximize: () => void;
  onClose: () => void;
}

export const TitleBar: React.FC<TitleBarProps> = ({
  activeScreen,
  customAppTitle,
  customEditionTag,
  navigationLayout,
  onSelectScreen,
  onRevealAndSelectScreen,
  onToggleScreenVisibility,
  onToggleTopNav,
  onToggleScreenPanel,
  onShowAllWindows,
  isMaximized,
  isMiniPlayer,
  sleepRemainingSec,
  onOpenStream,
  onOpenSearch,
  onOpenSleepTimer,
  onToggleMiniPlayer,
  onToggleFullscreen,
  isBrowserMode = false,
  onMinimize,
  onToggleMaximize,
  onClose
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (ev: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(ev.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleEsc = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [menuOpen]);

  const sleepLabel =
    sleepRemainingSec !== null && sleepRemainingSec > 0
      ? `${Math.ceil(sleepRemainingSec / 60)}m`
      : null;

  const visibleScreens = getVisibleScreens(navigationLayout);
  const activeDef = getScreenDefinition(activeScreen);
  const activePanels = getScreenPanels(navigationLayout, activeScreen);
  const hiddenCount = navigationLayout.hiddenScreens.length;
  const hasCustomHidden =
    hiddenCount > 0 ||
    !navigationLayout.showTopNav ||
    !activePanels.showWindowNavBar ||
    !activePanels.showLeftPanel ||
    !activePanels.showRightPanel ||
    !activePanels.showBottomBar;

  return (
    <header className="titlebar">
      <div className="brand-group">
        <div className="brand-badge" aria-hidden="true">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
            <polygon points="5 3 21 12 5 21 5 3" />
          </svg>
        </div>
        <span className="brand-title">{customAppTitle || 'ADB Video Player'}</span>
        {customEditionTag && <span className="brand-edition">{customEditionTag}</span>}
      </div>

      {!isMiniPlayer && navigationLayout.showTopNav && (
        <nav className="top-nav-tabs titlebar-no-drag" aria-label="Primary modules">
          {visibleScreens.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`top-nav-tab ${activeScreen === tab.id ? 'active' : ''}`}
              onClick={() => onSelectScreen(tab.id)}
            >
              {renderScreenIcon(tab.id, 14)}
              <span>{tab.label}</span>
            </button>
          ))}
        </nav>
      )}

      <div className="titlebar-actions titlebar-no-drag">
        {!isMiniPlayer && (
          <>
            <button
              type="button"
              className="btn btn-secondary btn-xs titlebar-stream-btn"
              onClick={onOpenStream}
              title="Open Stream (YouTube, Facebook, Vimeo, MP4, Web) — Ctrl+N"
              aria-label="Open Stream"
            >
              <Globe size={13} />
              <span>Stream</span>
            </button>

            <div className="windows-menu-anchor" ref={popoverRef}>
              <button
                type="button"
                className={`btn btn-ghost btn-xs windows-menu-trigger ${menuOpen || hasCustomHidden ? 'active' : ''}`}
                onClick={() => setMenuOpen((o) => !o)}
                title="Show / Hide 7 Windows & Navigation"
                aria-label="Windows & Navigation"
                aria-expanded={menuOpen}
              >
                <LayoutGrid size={14} />
                <span>Windows</span>
                <span className="windows-count-badge">
                  {visibleScreens.length}/{ALL_SCREENS.length}
                </span>
              </button>

              {menuOpen && (
                <div className="windows-popover" role="dialog" aria-label="Windows & Navigation Manager">
                  <div className="windows-popover-header">
                    <div>
                      <div className="windows-popover-title">7 Windows &amp; Navigation</div>
                      <div className="windows-popover-sub">Show or hide any window &amp; its side panels</div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary btn-xs"
                      onClick={() => onShowAllWindows()}
                      title="Restore all 7 windows and panels"
                    >
                      <RotateCcw size={12} />
                      <span>Show All 7</span>
                    </button>
                  </div>

                  <div className="windows-popover-list">
                    {ALL_SCREENS.map((scr) => {
                      const isHidden = navigationLayout.hiddenScreens.includes(scr.id);
                      const isActive = activeScreen === scr.id;
                      const isLastVisible = !isHidden && visibleScreens.length <= 1;
                      return (
                        <div key={scr.id} className={`windows-popover-row ${isActive ? 'active' : ''} ${isHidden ? 'hidden-row' : ''}`}>
                          <button
                            type="button"
                            className="windows-popover-jump"
                            onClick={() => {
                              onRevealAndSelectScreen(scr.id);
                              setMenuOpen(false);
                            }}
                          >
                            {renderScreenIcon(scr.id, 14)}
                            <span>{scr.label}</span>
                            {isActive && <span className="windows-active-dot">Active</span>}
                          </button>

                          <button
                            type="button"
                            className={`windows-vis-toggle ${isHidden ? 'is-hidden' : 'is-shown'}`}
                            disabled={isLastVisible}
                            onClick={() => onToggleScreenVisibility(scr.id)}
                            title={isHidden ? `Show ${scr.label}` : `Hide ${scr.label}`}
                            aria-label={isHidden ? `Show ${scr.label}` : `Hide ${scr.label}`}
                          >
                            {isHidden ? <EyeOff size={13} /> : <Eye size={13} />}
                            <span>{isHidden ? 'Hidden' : 'Shown'}</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  <div className="windows-popover-section">
                    <div className="windows-popover-section-title">{activeDef.label} Panels &amp; Bars</div>
                    <div className="windows-panel-grid">
                      <button
                        type="button"
                        className={`window-nav-chip ${navigationLayout.showTopNav ? 'active' : ''}`}
                        onClick={onToggleTopNav}
                      >
                        {navigationLayout.showTopNav ? <Eye size={12} /> : <EyeOff size={12} />}
                        <span>{navigationLayout.showTopNav ? 'Hide Top Nav' : 'Show Top Nav'}</span>
                      </button>

                      <button
                        type="button"
                        className={`window-nav-chip ${activePanels.showWindowNavBar ? 'active' : ''}`}
                        onClick={() => onToggleScreenPanel(activeScreen, 'showWindowNavBar')}
                      >
                        {activePanels.showWindowNavBar ? <Eye size={12} /> : <EyeOff size={12} />}
                        <span>{activePanels.showWindowNavBar ? 'Hide Win Bar' : 'Show Win Bar'}</span>
                      </button>

                      {activeDef.hasLeftPanel && (
                        <button
                          type="button"
                          className={`window-nav-chip ${activePanels.showLeftPanel ? 'active' : ''}`}
                          onClick={() => onToggleScreenPanel(activeScreen, 'showLeftPanel')}
                        >
                          <PanelLeft size={12} />
                          <span>{activePanels.showLeftPanel ? 'Hide Left' : 'Show Left'}</span>
                        </button>
                      )}

                      {activeDef.hasRightPanel && (
                        <button
                          type="button"
                          className={`window-nav-chip ${activePanels.showRightPanel ? 'active' : ''}`}
                          onClick={() => onToggleScreenPanel(activeScreen, 'showRightPanel')}
                        >
                          <PanelRight size={12} />
                          <span>{activePanels.showRightPanel ? 'Hide Right' : 'Show Right'}</span>
                        </button>
                      )}

                      {activeDef.hasBottomBar && (
                        <button
                          type="button"
                          className={`window-nav-chip ${activePanels.showBottomBar ? 'active' : ''}`}
                          onClick={() => onToggleScreenPanel(activeScreen, 'showBottomBar')}
                        >
                          <PanelBottom size={12} />
                          <span>{activePanels.showBottomBar ? 'Hide Bottom' : 'Show Bottom'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              className="icon-btn"
              onClick={onOpenSearch}
              title="Global Search (Ctrl+K)"
              aria-label="Global Search"
            >
              <Search size={15} />
            </button>
            <button
              type="button"
              className={`btn btn-ghost btn-xs ${sleepLabel ? 'active' : ''}`}
              onClick={onOpenSleepTimer}
              title="Sleep Timer"
              aria-label="Sleep Timer"
            >
              <Moon size={14} />
              {sleepLabel && <span>{sleepLabel}</span>}
            </button>
          </>
        )}

        <button
          type="button"
          className={`icon-btn ${isMiniPlayer ? 'active' : ''}`}
          onClick={onToggleMiniPlayer}
          title="Toggle Mini Player (P)"
          aria-label="Toggle Mini Player"
        >
          <PictureInPicture2 size={15} />
        </button>

        <button
          type="button"
          className="icon-btn"
          onClick={onToggleFullscreen}
          title="True Fullscreen (F / F11)"
          aria-label="Enter Fullscreen"
        >
          <Maximize2 size={15} />
        </button>

        {!isBrowserMode && (
          <div className="window-controls">
            <button type="button" className="win-btn" onClick={onMinimize} aria-label="Minimize window">
              <Minus size={14} />
            </button>
            <button
              type="button"
              className="win-btn"
              onClick={onToggleMaximize}
              aria-label={isMaximized ? 'Restore window' : 'Maximize window'}
            >
              {isMaximized ? <Minimize2 size={13} /> : <Square size={12} />}
            </button>
            <button type="button" className="win-btn win-btn-close" onClick={onClose} aria-label="Close application">
              <X size={15} />
            </button>
          </div>
        )}
      </div>
    </header>
  );
};
