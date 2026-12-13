(function (global) {
  'use strict';

  const Storage = global.StudyStorage;
  const Parser = global.VideoParser;

  let state = Storage.loadState();
  let companionEnabled = false;
  let draggedSessionId = null;
  let lastFocusedTrigger = null;
  let confirmCallback = null;
  let pendingSessionLocalFile = null;
  let pendingPlaceLocalFile = null;
  let currentSessionSourceTab = 'favorite';
  let currentPlaceSourceTab = 'url';

  const dom = {};

  function cacheDom() {
    const ids = [
      'fileProtocolBanner', 'dismissProtocolBannerBtn', 'toggleSidebarBtn', 'appShell', 'sidebar',
      'headerPlaylistTitle', 'headerProgressText', 'todayStatsLabel',
      'companionToggleBtn', 'theaterToggleBtn', 'themeToggleBtn', 'helpModalBtn',
      'newPlaylistBtn', 'playlistList', 'newPlaceBtn', 'favoritePlacesList',
      'stageSubjectBadge', 'stageSourceBadge', 'stageSessionTitle',
      'saveSessionToPlacesBtn', 'editActiveSessionBtn', 'openSourceExternalBtn',
      'emptyAddSessionBtn', 'emptyPickPlaceBtn',
      'companionSwapBtn', 'companionCloseBtn',
      'prevSessionBtn', 'playPauseStageBtn', 'nextSessionBtn', 'autoAdvanceBtn', 'loopPlaylistBtn',
      'timerStateBadge', 'timerDisplay', 'timerStartPauseBtn', 'timerResetBtn', 'timerExtendBtn',
      'timerSyncCheckbox', 'soundChimeCheckbox',
      'activeSessionNotesSummary', 'notesSavedBadge', 'microTaskForm', 'microTaskInput', 'microTaskList', 'sessionNotesInput',
      'playlistColorDot', 'activePlaylistHeading', 'activePlaylistDesc', 'playlistMetaStats',
      'addSessionBtn', 'editPlaylistBtn', 'duplicatePlaylistBtn', 'deletePlaylistBtn',
      'pinnedPlaceName', 'pinPlaceBtn', 'playPinnedMainBtn', 'clearPinnedPlaceBtn',
      'queueSearchInput', 'clearCompletedBtn', 'sessionQueueList',
      'playlistModal', 'playlistModalTitle', 'playlistForm', 'playlistFormId',
      'playlistNameInput', 'playlistDescInput', 'playlistColorSelect', 'playlistDefaultPlaceSelect',
      'sessionModal', 'sessionModalTitle', 'sessionForm', 'sessionFormId',
      'sessionTitleInput', 'sessionSubjectInput', 'sessionDurationInput',
      'sessionTabFavorite', 'sessionTabUrl', 'sessionTabLocal', 'sessionTabDefault',
      'sessionFavoriteSelect', 'sessionUrlInput', 'urlDetectPreview',
      'saveUrlAsPlaceCheckbox', 'newPlaceNameFromSessionWrap', 'newPlaceNameFromSession',
      'localVideoInput', 'localVideoFileStatus', 'sessionModalNotesInput',
      'placeModal', 'placeModalTitle', 'placeForm', 'placeFormId',
      'placeNameInput', 'placeCategorySelect',
      'placeTabUrl', 'placeTabLocal', 'placeTabAmbient',
      'placeUrlInput', 'placeUrlPreview', 'placeLocalInput', 'placeLocalFileStatus', 'placeAmbientSelect',
      'pinPlaceModal', 'pinPlacePickerList',
      'toolsModal', 'exportDataBtn', 'importDataInput', 'resetSamplesBtn', 'clearAllDataBtn',
      'confirmModal', 'confirmModalTitle', 'confirmModalMessage', 'confirmProceedBtn',
      'toastContainer'
    ];
    ids.forEach((id) => {
      dom[id] = document.getElementById(id);
    });
  }

  function placesMap() {
    return new Map(state.places.map((p) => [p.id, p]));
  }

  function getActivePlaylist() {
    return state.playlists.find((p) => p.id === state.activePlaylistId) || state.playlists[0] || null;
  }

  function getActiveSession() {
    const pl = getActivePlaylist();
    if (!pl || !pl.sessions.length) return null;
    return pl.sessions.find((s) => s.id === state.activeSessionId) || pl.sessions[0];
  }

  function persist() {
    Storage.saveState(state);
  }

  function showToast(message) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    dom.toastContainer.appendChild(el);
    global.setTimeout(() => {
      el.remove();
    }, 3200);
  }

  /* Timer & Player wiring */
  const timer = new global.StudyTimer({
    onTick: (remaining, running) => {
      dom.timerDisplay.textContent = global.StudyTimer.formatSeconds(remaining);
      dom.timerStartPauseBtn.textContent = running ? 'Pause Timer' : 'Start Timer';
      dom.timerStateBadge.textContent = running ? 'Focusing' : (remaining === 0 ? 'Done' : 'Ready');
    },
    onComplete: () => {
      if (state.soundChime) {
        player.playChime();
      }
      completeActiveSessionFromTimer();
    }
  });

  const player = new global.PlayerController({
    onEnded: () => {
      if (state.autoAdvance) {
        advanceSession(1, true);
      }
    },
    onPlayStateChange: (playing) => {
      dom.playPauseStageBtn.textContent = playing ? 'Pause Session' : 'Play Session';
      if (state.syncTimerWithPlay) {
        if (playing) timer.start();
        else timer.pause();
      }
    },
    onFallbackAmbient: () => {
      const pl = getActivePlaylist();
      const pinned = pl && pl.pinnedPlaceId ? placesMap().get(pl.pinnedPlaceId) : null;
      const fallbackDesc = pinned ? Parser.resolvePlaceDescriptor(pinned) : {
        kind: 'ambient',
        label: 'Study Studio',
        displayName: 'Rainy Midnight Cafe',
        ambientScene: 'rainy-cafe'
      };
      player.loadDescriptor(fallbackDesc, true);
      dom.stageSourceBadge.textContent = fallbackDesc.displayName;
      showToast('Switched stage to ' + fallbackDesc.displayName);
    },
    onNextSession: () => advanceSession(1, true),
    onNotice: (msg) => showToast(msg)
  });

  function completeActiveSessionFromTimer() {
    const session = getActiveSession();
    if (!session) return;
    if (!session.completed) {
      session.completed = true;
      recordCompletedStats(session.durationMin);
      persist();
      renderAll();
    }
    showToast('Study session complete: ' + session.title);
    if (state.autoAdvance) {
      advanceSession(1, true);
    }
  }

  function recordCompletedStats(minutes) {
    const today = Storage.todayKey();
    if (state.stats.date !== today) {
      state.stats = { date: today, completedSessions: 0, focusedMinutes: 0 };
    }
    state.stats.completedSessions += 1;
    state.stats.focusedMinutes += Math.max(1, Number(minutes) || 0);
  }

  /* Rendering */
  function applyTheme() {
    document.documentElement.setAttribute('data-theme', state.theme);
  }

  function renderHeader() {
    const pl = getActivePlaylist();
    const total = pl ? pl.sessions.length : 0;
    const done = pl ? pl.sessions.filter((s) => s.completed).length : 0;
    dom.headerPlaylistTitle.textContent = pl ? pl.name : 'No Playlist';
    dom.headerProgressText.textContent = done + ' / ' + total + ' sessions';
    dom.todayStatsLabel.textContent = state.stats.completedSessions + ' sessions • ' + state.stats.focusedMinutes + 'm focused';

    dom.autoAdvanceBtn.setAttribute('aria-pressed', String(state.autoAdvance));
    dom.autoAdvanceBtn.textContent = 'Auto-Advance: ' + (state.autoAdvance ? 'On' : 'Off');

    dom.loopPlaylistBtn.setAttribute('aria-pressed', String(state.loopPlaylist));
    dom.loopPlaylistBtn.textContent = 'Loop List: ' + (state.loopPlaylist ? 'On' : 'Off');

    dom.timerSyncCheckbox.checked = state.syncTimerWithPlay;
    dom.soundChimeCheckbox.checked = state.soundChime;
  }

  function renderPlaylistsSidebar() {
    dom.playlistList.innerHTML = '';
    const activePl = getActivePlaylist();

    state.playlists.forEach((pl) => {
      const totalMins = pl.sessions.reduce((acc, s) => acc + (Number(s.durationMin) || 0), 0);
      const doneCount = pl.sessions.filter((s) => s.completed).length;
      const pct = pl.sessions.length ? Math.round((doneCount / pl.sessions.length) * 100) : 0;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'playlist-item' + (activePl && activePl.id === pl.id ? ' active' : '');
      btn.setAttribute('role', 'listitem');
      btn.addEventListener('click', () => selectPlaylist(pl.id));

      const top = document.createElement('div');
      top.className = 'playlist-item-top';

      const titleWrap = document.createElement('div');
      titleWrap.className = 'playlist-item-title-wrap';
      const dot = document.createElement('span');
      dot.className = 'playlist-color-dot';
      dot.style.background = pl.color || '#f5a623';
      const nameSpan = document.createElement('span');
      nameSpan.className = 'playlist-item-name';
      nameSpan.textContent = pl.name;
      titleWrap.append(dot, nameSpan);

      const countSpan = document.createElement('span');
      countSpan.className = 'playlist-item-meta';
      countSpan.textContent = pl.sessions.length + ' items';
      top.append(titleWrap, countSpan);

      const meta = document.createElement('div');
      meta.className = 'playlist-item-meta';
      meta.innerHTML = '<span>' + totalMins + ' min</span><span>' + doneCount + '/' + pl.sessions.length + ' done</span>';

      const track = document.createElement('div');
      track.className = 'mini-progress-track';
      const fill = document.createElement('div');
      fill.className = 'mini-progress-fill';
      fill.style.width = pct + '%';
      track.appendChild(fill);

      btn.append(top, meta, track);
      dom.playlistList.appendChild(btn);
    });
  }

  function renderFavoritePlacesSidebar() {
    dom.favoritePlacesList.innerHTML = '';
    if (!state.places.length) {
      const empty = document.createElement('p');
      empty.className = 'muted-sub';
      empty.textContent = 'No favorite places saved yet. Click + Place to add your favorite video player.';
      dom.favoritePlacesList.appendChild(empty);
      return;
    }

    const activePl = getActivePlaylist();

    state.places.forEach((place) => {
      const desc = Parser.resolvePlaceDescriptor(place);
      const card = document.createElement('div');
      card.className = 'place-card';
      card.setAttribute('role', 'listitem');

      const top = document.createElement('div');
      top.className = 'place-card-top';

      const info = document.createElement('div');
      const nameEl = document.createElement('div');
      nameEl.className = 'place-card-name';
      nameEl.textContent = place.name;
      const subEl = document.createElement('div');
      subEl.className = 'place-card-sub';
      subEl.textContent = place.category + ' • ' + desc.label;
      info.append(nameEl, subEl);
      top.appendChild(info);

      const actions = document.createElement('div');
      actions.className = 'place-card-actions';

      const playNowBtn = createActionBtn('Play', 'btn btn-primary btn-xs', () => playFavoritePlacePreview(place));
      const addToPlBtn = createActionBtn('+ To Playlist', 'btn btn-secondary btn-xs', () => addPlaceAsSession(place));
      const isPinned = activePl && activePl.pinnedPlaceId === place.id;
      const pinBtn = createActionBtn(isPinned ? 'Pinned' : 'Pin', 'btn btn-ghost btn-xs', () => togglePinPlace(place.id));
      if (isPinned) pinBtn.setAttribute('aria-pressed', 'true');
      const editBtn = createActionBtn('Edit', 'btn btn-ghost btn-xs', (e) => openPlaceModal(place.id, e.currentTarget));
      const delBtn = createActionBtn('Del', 'btn btn-ghost btn-xs danger-text', (e) => confirmDeletePlace(place.id, e.currentTarget));

      actions.append(playNowBtn, addToPlBtn, pinBtn, editBtn, delBtn);
      card.append(top, actions);
      dom.favoritePlacesList.appendChild(card);
    });
  }

  function createActionBtn(label, className, onClick) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = className;
    btn.textContent = label;
    btn.addEventListener('click', onClick);
    return btn;
  }

  function renderQueue() {
    const pl = getActivePlaylist();
    if (!pl) return;

    const pMap = placesMap();
    const totalMins = pl.sessions.reduce((acc, s) => acc + (Number(s.durationMin) || 0), 0);
    const doneCount = pl.sessions.filter((s) => s.completed).length;

    dom.playlistColorDot.style.background = pl.color || '#f5a623';
    dom.activePlaylistHeading.textContent = pl.name;
    dom.activePlaylistDesc.textContent = pl.description || 'Build your study session order manually below.';
    dom.playlistMetaStats.textContent = pl.sessions.length + ' sessions • ' + totalMins + ' min total • ' + doneCount + ' completed';

    const pinned = pl.pinnedPlaceId ? pMap.get(pl.pinnedPlaceId) : null;
    dom.pinnedPlaceName.textContent = pinned ? pinned.name : 'None pinned';
    dom.playPinnedMainBtn.classList.toggle('hidden', !pinned);
    dom.clearPinnedPlaceBtn.classList.toggle('hidden', !pinned);

    const query = (dom.queueSearchInput.value || '').trim().toLowerCase();
    dom.sessionQueueList.innerHTML = '';

    const visibleSessions = pl.sessions.filter((s) => {
      if (!query) return true;
      return s.title.toLowerCase().includes(query) || (s.subject || '').toLowerCase().includes(query);
    });

    if (!visibleSessions.length) {
      const empty = document.createElement('div');
      empty.className = 'queue-empty-msg';
      empty.textContent = pl.sessions.length
        ? 'No study sessions match your filter.'
        : 'This playlist is empty. Click "+ Add Session" or "+ To Playlist" on any Favorite Place to start building it!';
      dom.sessionQueueList.appendChild(empty);
      return;
    }

    const active = getActiveSession();

    visibleSessions.forEach((session) => {
      const realIndex = pl.sessions.findIndex((item) => item.id === session.id);
      const descriptor = Parser.resolveSessionDescriptor(session, pl, pMap);
      const isActive = active && active.id === session.id;

      const card = document.createElement('div');
      card.className = 'session-card' + (isActive ? ' active' : '') + (session.completed ? ' completed' : '');
      card.setAttribute('role', 'listitem');
      card.setAttribute('draggable', query ? 'false' : 'true');
      card.dataset.sessionId = session.id;

      if (!query) {
        card.addEventListener('dragstart', (e) => {
          draggedSessionId = session.id;
          card.classList.add('dragging');
          if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
        });
        card.addEventListener('dragend', () => {
          draggedSessionId = null;
          card.classList.remove('dragging');
          dom.sessionQueueList.querySelectorAll('.drag-over').forEach((n) => n.classList.remove('drag-over'));
        });
        card.addEventListener('dragover', (e) => {
          e.preventDefault();
          if (draggedSessionId && draggedSessionId !== session.id) {
            card.classList.add('drag-over');
          }
        });
        card.addEventListener('dragleave', () => card.classList.remove('drag-over'));
        card.addEventListener('drop', (e) => {
          e.preventDefault();
          card.classList.remove('drag-over');
          if (draggedSessionId && draggedSessionId !== session.id) {
            reorderSessionByIds(draggedSessionId, session.id);
          }
        });
      }

      const mainRow = document.createElement('div');
      mainRow.className = 'session-card-main';

      const idxLabel = document.createElement('span');
      idxLabel.className = 'session-index';
      idxLabel.title = query ? 'Clear filter to reorder' : 'Drag to reorder';
      idxLabel.textContent = String(realIndex + 1).padStart(2, '0');

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.className = 'session-check';
      checkbox.checked = session.completed;
      checkbox.setAttribute('aria-label', 'Mark ' + session.title + ' completed');
      checkbox.addEventListener('change', () => toggleSessionCompleted(session.id));

      const info = document.createElement('div');
      info.className = 'session-info';

      const titleBtn = document.createElement('button');
      titleBtn.type = 'button';
      titleBtn.className = 'session-title-btn';
      titleBtn.textContent = session.title;
      titleBtn.addEventListener('click', () => activateSession(session.id, true));

      const tagsRow = document.createElement('div');
      tagsRow.className = 'session-tags-row';

      const durSpan = document.createElement('span');
      durSpan.textContent = session.durationMin + ' min';
      const subjSpan = document.createElement('span');
      subjSpan.textContent = session.subject || 'Study';
      const srcPill = document.createElement('span');
      srcPill.className = 'session-source-pill';
      srcPill.textContent = descriptor ? (descriptor.displayName || descriptor.label) : 'Studio';

      tagsRow.append(durSpan, subjSpan, srcPill);
      info.append(titleBtn, tagsRow);
      mainRow.append(idxLabel, checkbox, info);

      const actionsRow = document.createElement('div');
      actionsRow.className = 'session-card-actions';

      const reorderGroup = document.createElement('div');
      reorderGroup.className = 'session-reorder-group';

      const upBtn = createActionBtn('Up', 'btn btn-ghost btn-xs', () => moveSession(session.id, -1));
      upBtn.setAttribute('aria-label', 'Move ' + session.title + ' up');
      upBtn.disabled = realIndex === 0 || Boolean(query);

      const downBtn = createActionBtn('Down', 'btn btn-ghost btn-xs', () => moveSession(session.id, 1));
      downBtn.setAttribute('aria-label', 'Move ' + session.title + ' down');
      downBtn.disabled = realIndex === pl.sessions.length - 1 || Boolean(query);

      reorderGroup.append(upBtn, downBtn);

      const editGroup = document.createElement('div');
      editGroup.className = 'session-edit-group';
      const playBtn = createActionBtn(isActive ? 'Loaded' : 'Play', 'btn btn-secondary btn-xs', () => activateSession(session.id, true));
      const editBtn = createActionBtn('Edit', 'btn btn-ghost btn-xs', (e) => openSessionModal(session.id, e.currentTarget));
      const dupBtn = createActionBtn('Dup', 'btn btn-ghost btn-xs', () => duplicateSession(session.id));
      const delBtn = createActionBtn('Del', 'btn btn-ghost btn-xs danger-text', (e) => confirmDeleteSession(session.id, e.currentTarget));
      editGroup.append(playBtn, editBtn, dupBtn, delBtn);

      actionsRow.append(reorderGroup, editGroup);
      card.append(mainRow, actionsRow);
      dom.sessionQueueList.appendChild(card);
    });
  }

  function renderStageAndNotes(reloadMedia, autoPlay) {
    const pl = getActivePlaylist();
    const session = getActiveSession();
    const pMap = placesMap();

    if (!session) {
      dom.stageSubjectBadge.textContent = pl ? pl.name : 'Playlist';
      dom.stageSourceBadge.textContent = 'Empty queue';
      dom.stageSessionTitle.textContent = 'Add a study session or play a Favorite Place';
      dom.saveSessionToPlacesBtn.classList.add('hidden');
      dom.editActiveSessionBtn.classList.add('hidden');
      dom.openSourceExternalBtn.classList.add('hidden');
      dom.activeSessionNotesSummary.textContent = 'Select or create a study session to store notes and checklist tasks.';
      dom.sessionNotesInput.value = '';
      dom.sessionNotesInput.disabled = true;
      dom.microTaskInput.disabled = true;
      dom.microTaskList.innerHTML = '';
      if (reloadMedia) {
        player.loadDescriptor(null, false);
      }
      return;
    }

    const descriptor = Parser.resolveSessionDescriptor(session, pl, pMap);
    dom.stageSubjectBadge.textContent = session.subject || 'Study Session';
    dom.stageSourceBadge.textContent = descriptor ? (descriptor.displayName + ' (' + descriptor.label + ')') : 'Studio';
    dom.stageSessionTitle.textContent = session.title;
    dom.editActiveSessionBtn.classList.remove('hidden');

    const canSaveToPlaces = session.sourceMode === 'url' || session.sourceMode === 'local';
    dom.saveSessionToPlacesBtn.classList.toggle('hidden', !canSaveToPlaces);

    if (descriptor && descriptor.externalUrl) {
      dom.openSourceExternalBtn.href = descriptor.externalUrl;
      dom.openSourceExternalBtn.classList.remove('hidden');
    } else {
      dom.openSourceExternalBtn.classList.add('hidden');
    }

    // Notes & Micro-tasks
    dom.activeSessionNotesSummary.textContent = 'Active session: ' + session.title + ' (' + session.durationMin + ' min)';
    dom.sessionNotesInput.disabled = false;
    dom.microTaskInput.disabled = false;
    dom.sessionNotesInput.value = session.notes || '';
    renderMicroTasks(session);

    if (reloadMedia) {
      timer.setDurationMinutes(session.durationMin);
      player.loadDescriptor(descriptor, Boolean(autoPlay));
    }
  }

  function renderMicroTasks(session) {
    dom.microTaskList.innerHTML = '';
    if (!session || !session.tasks.length) {
      const li = document.createElement('li');
      li.className = 'muted-sub';
      li.textContent = 'No study tasks added yet.';
      dom.microTaskList.appendChild(li);
      return;
    }

    session.tasks.forEach((task) => {
      const li = document.createElement('li');
      li.className = 'micro-task-item' + (task.done ? ' done' : '');

      const lbl = document.createElement('label');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = task.done;
      cb.addEventListener('change', () => {
        task.done = cb.checked;
        persist();
        renderMicroTasks(session);
      });
      const txt = document.createElement('span');
      txt.textContent = task.text;
      lbl.append(cb, txt);

      const rmBtn = createActionBtn('×', 'btn btn-ghost btn-xs', () => {
        session.tasks = session.tasks.filter((t) => t.id !== task.id);
        persist();
        renderMicroTasks(session);
      });
      rmBtn.setAttribute('aria-label', 'Remove task ' + task.text);

      li.append(lbl, rmBtn);
      dom.microTaskList.appendChild(li);
    });
  }

  function refreshCompanionIfVisible() {
    const pl = getActivePlaylist();
    const pinned = pl && pl.pinnedPlaceId ? placesMap().get(pl.pinnedPlaceId) : null;
    if (companionEnabled && pinned) {
      dom.companionToggleBtn.setAttribute('aria-pressed', 'true');
      player.showCompanion(pinned);
    } else {
      dom.companionToggleBtn.setAttribute('aria-pressed', 'false');
      player.hideCompanion();
    }
  }

  function renderAll(reloadMedia, autoPlay) {
    applyTheme();
    renderHeader();
    renderPlaylistsSidebar();
    renderFavoritePlacesSidebar();
    renderQueue();
    renderStageAndNotes(Boolean(reloadMedia), Boolean(autoPlay));
    if (reloadMedia) refreshCompanionIfVisible();
  }

  /* Actions */
  function selectPlaylist(playlistId) {
    const pl = state.playlists.find((p) => p.id === playlistId);
    if (!pl) return;
    state.activePlaylistId = pl.id;
    state.activeSessionId = pl.sessions[0] ? pl.sessions[0].id : null;
    persist();
    renderAll(true, false);
  }

  function activateSession(sessionId, autoPlay) {
    const pl = getActivePlaylist();
    if (!pl) return;
    const found = pl.sessions.find((s) => s.id === sessionId);
    if (!found) return;
    state.activeSessionId = found.id;
    persist();
    renderAll(true, Boolean(autoPlay));
  }

  function advanceSession(delta, autoPlay) {
    const pl = getActivePlaylist();
    if (!pl || !pl.sessions.length) return;
    const idx = pl.sessions.findIndex((s) => s.id === state.activeSessionId);
    let nextIdx = (idx === -1 ? 0 : idx) + delta;
    if (nextIdx >= pl.sessions.length) {
      if (state.loopPlaylist) nextIdx = 0;
      else {
        showToast('Reached end of study playlist!');
        return;
      }
    } else if (nextIdx < 0) {
      nextIdx = state.loopPlaylist ? pl.sessions.length - 1 : 0;
    }
    activateSession(pl.sessions[nextIdx].id, autoPlay);
  }

  function moveSession(sessionId, dir) {
    const pl = getActivePlaylist();
    if (!pl) return;
    const idx = pl.sessions.findIndex((s) => s.id === sessionId);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= pl.sessions.length) return;
    const [moved] = pl.sessions.splice(idx, 1);
    pl.sessions.splice(target, 0, moved);
    persist();
    renderQueue();
  }

  function reorderSessionByIds(sourceId, targetId) {
    const pl = getActivePlaylist();
    if (!pl) return;
    const fromIdx = pl.sessions.findIndex((s) => s.id === sourceId);
    const toIdx = pl.sessions.findIndex((s) => s.id === targetId);
    if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return;
    const [moved] = pl.sessions.splice(fromIdx, 1);
    pl.sessions.splice(toIdx, 0, moved);
    persist();
    renderQueue();
    showToast('Updated playlist order');
  }

  function toggleSessionCompleted(sessionId) {
    const pl = getActivePlaylist();
    if (!pl) return;
    const session = pl.sessions.find((s) => s.id === sessionId);
    if (!session) return;
    session.completed = !session.completed;
    if (session.completed) {
      recordCompletedStats(session.durationMin);
    }
    persist();
    renderHeader();
    renderPlaylistsSidebar();
    renderQueue();
  }

  function duplicateSession(sessionId) {
    const pl = getActivePlaylist();
    if (!pl) return;
    const idx = pl.sessions.findIndex((s) => s.id === sessionId);
    if (idx < 0) return;
    const src = pl.sessions[idx];
    const copy = JSON.parse(JSON.stringify(src));
    copy.id = Storage.uid('sess');
    copy.title = src.title + ' (Copy)';
    copy.completed = false;
    copy.tasks = copy.tasks.map((t) => ({ id: Storage.uid('task'), text: t.text, done: false }));
    pl.sessions.splice(idx + 1, 0, copy);
    persist();
    renderAll(false, false);
    showToast('Session duplicated');
  }

  function playFavoritePlacePreview(place) {
    const desc = Parser.resolvePlaceDescriptor(place);
    dom.stageSubjectBadge.textContent = 'Favorite Place';
    dom.stageSourceBadge.textContent = desc.label;
    dom.stageSessionTitle.textContent = place.name;
    dom.saveSessionToPlacesBtn.classList.add('hidden');
    if (desc.externalUrl) {
      dom.openSourceExternalBtn.href = desc.externalUrl;
      dom.openSourceExternalBtn.classList.remove('hidden');
    } else {
      dom.openSourceExternalBtn.classList.add('hidden');
    }
    player.loadDescriptor(desc, true);
    showToast('Playing Favorite Place: ' + place.name);
  }

  function addPlaceAsSession(place) {
    const pl = getActivePlaylist();
    if (!pl) return;
    const newSession = {
      id: Storage.uid('sess'),
      title: place.name + ' Study Block',
      subject: place.category || 'Study',
      durationMin: 25,
      completed: false,
      sourceMode: 'favorite',
      placeId: place.id,
      rawUrl: '',
      localFileId: '',
      localFileName: '',
      notes: '',
      tasks: []
    };
    pl.sessions.push(newSession);
    state.activeSessionId = newSession.id;
    persist();
    renderAll(true, false);
    showToast('Added "' + place.name + '" to ' + pl.name);
  }

  function togglePinPlace(placeId) {
    const pl = getActivePlaylist();
    if (!pl) return;
    pl.pinnedPlaceId = pl.pinnedPlaceId === placeId ? '' : placeId;
    persist();
    renderFavoritePlacesSidebar();
    renderQueue();
    renderStageAndNotes(true, false);
    refreshCompanionIfVisible();
    const pinned = placesMap().get(pl.pinnedPlaceId);
    showToast(pinned ? 'Pinned "' + pinned.name + '" to ' + pl.name : 'Unpinned Favorite Place');
  }

  /* Modal Helpers with Focus Trap & Escape */
  function openModal(modalId, triggerEl) {
    lastFocusedTrigger = triggerEl || document.activeElement;
    const modal = dom[modalId];
    if (!modal) return;
    modal.classList.remove('hidden');
    const firstInput = modal.querySelector('input:not([type="hidden"]), select, textarea, button');
    if (firstInput) firstInput.focus();
  }

  function closeModal(modalId) {
    const modal = dom[modalId];
    if (!modal) return;
    modal.classList.add('hidden');
    if (lastFocusedTrigger && typeof lastFocusedTrigger.focus === 'function') {
      lastFocusedTrigger.focus();
    }
    lastFocusedTrigger = null;
  }

  function closeAllModals() {
    ['playlistModal', 'sessionModal', 'placeModal', 'pinPlaceModal', 'toolsModal', 'confirmModal'].forEach((id) => {
      if (!dom[id].classList.contains('hidden')) {
        closeModal(id);
      }
    });
  }

  function openConfirm(title, msg, onConfirm, triggerEl) {
    dom.confirmModalTitle.textContent = title;
    dom.confirmModalMessage.textContent = msg;
    confirmCallback = onConfirm;
    openModal('confirmModal', triggerEl);
  }

  /* Modal Openers & Forms */
  function populatePlaceSelect(selectEl, selectedId, includeNone) {
    selectEl.innerHTML = '';
    if (includeNone) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'None (Use Built-in Study Studio)';
      selectEl.appendChild(opt);
    }
    state.places.forEach((p) => {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.name + ' (' + p.category + ')';
      selectEl.appendChild(opt);
    });
    if (selectedId) selectEl.value = selectedId;
  }

  function openPlaylistModal(playlistId, triggerEl) {
    const existing = playlistId ? state.playlists.find((p) => p.id === playlistId) : null;
    dom.playlistModalTitle.textContent = existing ? 'Edit Study Playlist' : 'Create Study Playlist';
    dom.playlistFormId.value = existing ? existing.id : '';
    dom.playlistNameInput.value = existing ? existing.name : '';
    dom.playlistDescInput.value = existing ? existing.description : '';
    dom.playlistColorSelect.value = existing ? existing.color : '#f5a623';
    populatePlaceSelect(dom.playlistDefaultPlaceSelect, existing ? existing.pinnedPlaceId : (state.places[0] ? state.places[0].id : ''), true);
    openModal('playlistModal', triggerEl);
  }

  function setSessionSourceTab(tabName) {
    currentSessionSourceTab = tabName;
    document.querySelectorAll('[data-session-tab]').forEach((btn) => {
      const active = btn.dataset.sessionTab === tabName;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    dom.sessionTabFavorite.classList.toggle('hidden', tabName !== 'favorite');
    dom.sessionTabUrl.classList.toggle('hidden', tabName !== 'url');
    dom.sessionTabLocal.classList.toggle('hidden', tabName !== 'local');
    dom.sessionTabDefault.classList.toggle('hidden', tabName !== 'default');
  }

  function openSessionModal(sessionId, triggerEl) {
    const pl = getActivePlaylist();
    if (!pl) return;
    const existing = sessionId ? pl.sessions.find((s) => s.id === sessionId) : null;
    pendingSessionLocalFile = null;

    dom.sessionModalTitle.textContent = existing ? 'Edit Study Session' : 'Add Study Session';
    dom.sessionFormId.value = existing ? existing.id : '';
    dom.sessionTitleInput.value = existing ? existing.title : '';
    dom.sessionSubjectInput.value = existing ? existing.subject : '';
    dom.sessionDurationInput.value = existing ? existing.durationMin : 25;
    dom.sessionModalNotesInput.value = existing ? existing.notes : '';
    dom.sessionUrlInput.value = existing ? existing.rawUrl : '';
    dom.saveUrlAsPlaceCheckbox.checked = false;
    dom.newPlaceNameFromSessionWrap.classList.add('hidden');
    dom.newPlaceNameFromSession.value = '';
    dom.localVideoInput.value = '';
    dom.localVideoFileStatus.textContent = existing && existing.localFileName
      ? 'Current file: ' + existing.localFileName
      : 'No file selected yet.';

    populatePlaceSelect(dom.sessionFavoriteSelect, existing ? existing.placeId : (pl.pinnedPlaceId || (state.places[0] ? state.places[0].id : '')), false);
    setSessionSourceTab(existing ? existing.sourceMode : (state.places.length ? 'favorite' : 'url'));
    updateUrlDetectPreview(dom.sessionUrlInput.value, dom.urlDetectPreview);
    openModal('sessionModal', triggerEl);
  }

  function setPlaceSourceTab(tabName) {
    currentPlaceSourceTab = tabName;
    document.querySelectorAll('[data-place-tab]').forEach((btn) => {
      const active = btn.dataset.placeTab === tabName;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    dom.placeTabUrl.classList.toggle('hidden', tabName !== 'url');
    dom.placeTabLocal.classList.toggle('hidden', tabName !== 'local');
    dom.placeTabAmbient.classList.toggle('hidden', tabName !== 'ambient');
  }

  function openPlaceModal(placeId, triggerEl) {
    const existing = placeId ? state.places.find((p) => p.id === placeId) : null;
    pendingPlaceLocalFile = null;

    dom.placeModalTitle.textContent = existing ? 'Edit Favorite Place' : 'Add Favorite Place Video Player';
    dom.placeFormId.value = existing ? existing.id : '';
    dom.placeNameInput.value = existing ? existing.name : '';
    dom.placeCategorySelect.value = existing ? existing.category : 'Study Spot';
    dom.placeUrlInput.value = existing ? existing.rawInput : '';
    dom.placeAmbientSelect.value = existing ? (existing.ambientScene || 'rainy-cafe') : 'rainy-cafe';
    dom.placeLocalInput.value = '';
    dom.placeLocalFileStatus.textContent = existing && existing.localFileName
      ? 'Current file: ' + existing.localFileName
      : 'No file chosen.';

    setPlaceSourceTab(existing ? existing.sourceType : 'url');
    updateUrlDetectPreview(dom.placeUrlInput.value, dom.placeUrlPreview);
    openModal('placeModal', triggerEl);
  }

  function openPinPlaceModal(triggerEl) {
    const pl = getActivePlaylist();
    if (!pl) return;
    dom.pinPlacePickerList.innerHTML = '';

    state.places.forEach((place) => {
      const row = document.createElement('div');
      row.className = 'pin-picker-item';
      const info = document.createElement('div');
      const desc = Parser.resolvePlaceDescriptor(place);
      info.innerHTML = '<strong></strong><div class="place-card-sub"></div>';
      info.querySelector('strong').textContent = place.name;
      info.querySelector('.place-card-sub').textContent = place.category + ' • ' + desc.label;

      const isPinned = pl.pinnedPlaceId === place.id;
      const btn = createActionBtn(isPinned ? 'Pinned' : 'Pin Place', isPinned ? 'btn btn-primary btn-xs' : 'btn btn-secondary btn-xs', () => {
        pl.pinnedPlaceId = place.id;
        persist();
        closeModal('pinPlaceModal');
        renderAll(true, false);
        showToast('Pinned "' + place.name + '" to ' + pl.name);
      });
      row.append(info, btn);
      dom.pinPlacePickerList.appendChild(row);
    });

    openModal('pinPlaceModal', triggerEl);
  }

  function updateUrlDetectPreview(raw, previewEl) {
    previewEl.classList.remove('valid', 'warn');
    if (!raw || !raw.trim()) {
      previewEl.textContent = 'Supports YouTube videos/playlists, Vimeo, Twitch, Google Drive, direct .mp4/.webm URLs, or <iframe> embeds.';
      return;
    }
    const parsed = Parser.parseVideoInput(raw);
    if (parsed.ok) {
      previewEl.classList.add('valid');
      previewEl.textContent = 'Detected: ' + parsed.label + ' — ready to play in stage.';
    } else {
      previewEl.classList.add('warn');
      previewEl.textContent = parsed.error;
    }
  }

  /* Confirm Deletes */
  function confirmDeletePlaylist(triggerEl) {
    const pl = getActivePlaylist();
    if (!pl) return;
    if (state.playlists.length <= 1) {
      showToast('Keep at least one study playlist.');
      return;
    }
    openConfirm(
      'Delete Playlist?',
      'Remove "' + pl.name + '" and its ' + pl.sessions.length + ' study sessions?',
      () => {
        state.playlists = state.playlists.filter((p) => p.id !== pl.id);
        state.activePlaylistId = state.playlists[0].id;
        state.activeSessionId = state.playlists[0].sessions[0] ? state.playlists[0].sessions[0].id : null;
        persist();
        renderAll(true, false);
        showToast('Playlist deleted');
      },
      triggerEl
    );
  }

  function confirmDeleteSession(sessionId, triggerEl) {
    const pl = getActivePlaylist();
    if (!pl) return;
    const sess = pl.sessions.find((s) => s.id === sessionId);
    if (!sess) return;
    openConfirm(
      'Delete Study Session?',
      'Remove "' + sess.title + '" from ' + pl.name + '?',
      () => {
        const wasActive = state.activeSessionId === sessionId;
        pl.sessions = pl.sessions.filter((s) => s.id !== sessionId);
        if (wasActive) {
          state.activeSessionId = pl.sessions[0] ? pl.sessions[0].id : null;
        }
        persist();
        renderAll(wasActive, false);
        showToast('Session removed');
      },
      triggerEl
    );
  }

  function confirmDeletePlace(placeId, triggerEl) {
    const place = state.places.find((p) => p.id === placeId);
    if (!place) return;
    openConfirm(
      'Remove Favorite Place?',
      'Remove "' + place.name + '" from My Favorite Places?',
      () => {
        state.places = state.places.filter((p) => p.id !== placeId);
        state.playlists.forEach((pl) => {
          if (pl.pinnedPlaceId === placeId) pl.pinnedPlaceId = '';
          pl.sessions.forEach((s) => {
            if (s.sourceMode === 'favorite' && s.placeId === placeId) {
              s.sourceMode = 'default';
              s.placeId = '';
            }
          });
        });
        persist();
        renderAll(true, false);
        showToast('Favorite place removed');
      },
      triggerEl
    );
  }

  /* Event Bindings */
  function bindEvents() {
    if (global.location.protocol === 'file:') {
      dom.fileProtocolBanner.classList.remove('hidden');
    }
    dom.dismissProtocolBannerBtn.addEventListener('click', () => {
      dom.fileProtocolBanner.classList.add('hidden');
    });

    dom.toggleSidebarBtn.addEventListener('click', () => {
      const collapsed = dom.appShell.classList.toggle('sidebar-collapsed');
      dom.toggleSidebarBtn.setAttribute('aria-expanded', String(!collapsed));
    });

    dom.theaterToggleBtn.addEventListener('click', () => {
      const active = dom.appShell.classList.toggle('theater-mode');
      dom.theaterToggleBtn.setAttribute('aria-pressed', String(active));
    });

    dom.themeToggleBtn.addEventListener('click', () => {
      state.theme = state.theme === 'dark' ? 'light' : 'dark';
      persist();
      applyTheme();
      showToast('Switched to ' + (state.theme === 'dark' ? 'Dark Studio' : 'Warm Paper') + ' theme');
    });

    dom.companionToggleBtn.addEventListener('click', () => {
      const pl = getActivePlaylist();
      const pinned = pl && pl.pinnedPlaceId ? placesMap().get(pl.pinnedPlaceId) : null;
      if (!pinned) {
        showToast('Pin a Favorite Place to this playlist first.');
        openPinPlaceModal(dom.companionToggleBtn);
        return;
      }
      companionEnabled = !companionEnabled;
      refreshCompanionIfVisible();
    });

    dom.companionCloseBtn.addEventListener('click', () => {
      companionEnabled = false;
      refreshCompanionIfVisible();
    });

    dom.companionSwapBtn.addEventListener('click', () => {
      const pl = getActivePlaylist();
      const pinned = pl && pl.pinnedPlaceId ? placesMap().get(pl.pinnedPlaceId) : null;
      if (pinned) {
        playFavoritePlacePreview(pinned);
      }
    });

    // Playlist & Place modal triggers
    dom.newPlaylistBtn.addEventListener('click', (e) => openPlaylistModal(null, e.currentTarget));
    dom.editPlaylistBtn.addEventListener('click', (e) => {
      const pl = getActivePlaylist();
      if (pl) openPlaylistModal(pl.id, e.currentTarget);
    });
    dom.duplicatePlaylistBtn.addEventListener('click', () => {
      const pl = getActivePlaylist();
      if (!pl) return;
      const copy = JSON.parse(JSON.stringify(pl));
      copy.id = Storage.uid('pl');
      copy.name = pl.name + ' (Copy)';
      copy.sessions = copy.sessions.map((s) => Object.assign({}, s, { id: Storage.uid('sess'), completed: false }));
      state.playlists.push(copy);
      state.activePlaylistId = copy.id;
      state.activeSessionId = copy.sessions[0] ? copy.sessions[0].id : null;
      persist();
      renderAll(true, false);
      showToast('Playlist duplicated');
    });
    dom.deletePlaylistBtn.addEventListener('click', (e) => confirmDeletePlaylist(e.currentTarget));

    dom.newPlaceBtn.addEventListener('click', (e) => openPlaceModal(null, e.currentTarget));
    dom.emptyPickPlaceBtn.addEventListener('click', (e) => openPlaceModal(null, e.currentTarget));

    dom.addSessionBtn.addEventListener('click', (e) => openSessionModal(null, e.currentTarget));
    dom.emptyAddSessionBtn.addEventListener('click', (e) => openSessionModal(null, e.currentTarget));
    dom.editActiveSessionBtn.addEventListener('click', (e) => {
      const s = getActiveSession();
      if (s) openSessionModal(s.id, e.currentTarget);
    });

    dom.saveSessionToPlacesBtn.addEventListener('click', () => {
      const s = getActiveSession();
      if (!s) return;
      const newPlace = {
        id: Storage.uid('place'),
        name: s.title,
        category: s.subject || 'Custom Player',
        sourceType: s.sourceMode === 'local' ? 'local' : 'url',
        ambientScene: 'rainy-cafe',
        rawInput: s.rawUrl || '',
        localFileId: s.localFileId || '',
        localFileName: s.localFileName || ''
      };
      state.places.push(newPlace);
      s.sourceMode = 'favorite';
      s.placeId = newPlace.id;
      persist();
      renderAll(false, false);
      showToast('Saved "' + newPlace.name + '" to My Favorite Places');
    });

    dom.pinPlaceBtn.addEventListener('click', (e) => openPinPlaceModal(e.currentTarget));
    dom.playPinnedMainBtn.addEventListener('click', () => {
      const pl = getActivePlaylist();
      const pinned = pl && pl.pinnedPlaceId ? placesMap().get(pl.pinnedPlaceId) : null;
      if (pinned) playFavoritePlacePreview(pinned);
    });
    dom.clearPinnedPlaceBtn.addEventListener('click', () => {
      const pl = getActivePlaylist();
      if (!pl) return;
      pl.pinnedPlaceId = '';
      persist();
      renderAll(true, false);
      showToast('Unpinned Favorite Place');
    });

    // Transport & Timer
    dom.prevSessionBtn.addEventListener('click', () => advanceSession(-1, true));
    dom.playPauseStageBtn.addEventListener('click', () => player.togglePlay());
    dom.nextSessionBtn.addEventListener('click', () => advanceSession(1, true));
    dom.autoAdvanceBtn.addEventListener('click', () => {
      state.autoAdvance = !state.autoAdvance;
      persist();
      renderHeader();
    });
    dom.loopPlaylistBtn.addEventListener('click', () => {
      state.loopPlaylist = !state.loopPlaylist;
      persist();
      renderHeader();
    });

    dom.timerStartPauseBtn.addEventListener('click', () => {
      if (timer.running) timer.pause();
      else timer.start();
    });
    dom.timerResetBtn.addEventListener('click', () => timer.reset());
    dom.timerExtendBtn.addEventListener('click', () => {
      timer.extendMinutes(5);
      showToast('Added 5 minutes to timer');
    });
    dom.timerSyncCheckbox.addEventListener('change', (e) => {
      state.syncTimerWithPlay = e.target.checked;
      persist();
    });
    dom.soundChimeCheckbox.addEventListener('change', (e) => {
      state.soundChime = e.target.checked;
      persist();
    });

    // Queue filter & reset
    dom.queueSearchInput.addEventListener('input', () => renderQueue());
    dom.clearCompletedBtn.addEventListener('click', () => {
      const pl = getActivePlaylist();
      if (!pl) return;
      pl.sessions.forEach((s) => { s.completed = false; });
      persist();
      renderAll(false, false);
      showToast('Reset session checkmarks');
    });

    // Notes & Micro-tasks
    dom.sessionNotesInput.addEventListener('input', () => {
      const s = getActiveSession();
      if (!s) return;
      s.notes = dom.sessionNotesInput.value;
      persist();
      dom.notesSavedBadge.textContent = 'Saved';
    });

    dom.microTaskForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const s = getActiveSession();
      if (!s) return;
      const text = dom.microTaskInput.value.trim();
      if (!text) return;
      s.tasks.push({ id: Storage.uid('task'), text: text, done: false });
      dom.microTaskInput.value = '';
      persist();
      renderMicroTasks(s);
    });

    // Playlist Form
    dom.playlistForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const id = dom.playlistFormId.value;
      const name = dom.playlistNameInput.value.trim();
      if (!name) return;
      const desc = dom.playlistDescInput.value.trim();
      const color = dom.playlistColorSelect.value;
      const pinnedPlaceId = dom.playlistDefaultPlaceSelect.value;

      if (id) {
        const pl = state.playlists.find((p) => p.id === id);
        if (pl) {
          pl.name = name;
          pl.description = desc;
          pl.color = color;
          pl.pinnedPlaceId = pinnedPlaceId;
        }
        showToast('Playlist updated');
      } else {
        const newPl = {
          id: Storage.uid('pl'),
          name: name,
          description: desc,
          color: color,
          pinnedPlaceId: pinnedPlaceId,
          sessions: []
        };
        state.playlists.push(newPl);
        state.activePlaylistId = newPl.id;
        state.activeSessionId = null;
        showToast('Created playlist "' + name + '"');
      }
      persist();
      closeModal('playlistModal');
      renderAll(true, false);
    });

    // Session Form Tabs & Presets
    document.querySelectorAll('[data-session-tab]').forEach((btn) => {
      btn.addEventListener('click', () => setSessionSourceTab(btn.dataset.sessionTab));
    });
    document.querySelectorAll('.chip-btn[data-duration]').forEach((btn) => {
      btn.addEventListener('click', () => {
        dom.sessionDurationInput.value = btn.dataset.duration;
      });
    });
    dom.sessionUrlInput.addEventListener('input', () => {
      updateUrlDetectPreview(dom.sessionUrlInput.value, dom.urlDetectPreview);
    });
    dom.saveUrlAsPlaceCheckbox.addEventListener('change', (e) => {
      dom.newPlaceNameFromSessionWrap.classList.toggle('hidden', !e.target.checked);
    });
    dom.localVideoInput.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      pendingSessionLocalFile = file || null;
      dom.localVideoFileStatus.textContent = file
        ? 'Selected: ' + file.name + ' (' + Math.round(file.size / 1024 / 1024 * 10) / 10 + ' MB)'
        : 'No file selected yet.';
    });

    dom.sessionForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const pl = getActivePlaylist();
      if (!pl) return;
      const title = dom.sessionTitleInput.value.trim();
      if (!title) return;

      const existingId = dom.sessionFormId.value;
      const existing = existingId ? pl.sessions.find((s) => s.id === existingId) : null;

      let sourceMode = currentSessionSourceTab;
      let placeId = '';
      let rawUrl = '';
      let localFileId = existing ? existing.localFileId : '';
      let localFileName = existing ? existing.localFileName : '';

      if (sourceMode === 'favorite') {
        placeId = dom.sessionFavoriteSelect.value;
        if (!placeId) {
          showToast('Choose a Favorite Place or switch source tab.');
          return;
        }
      } else if (sourceMode === 'url') {
        rawUrl = dom.sessionUrlInput.value.trim();
        const parsed = Parser.parseVideoInput(rawUrl);
        if (!parsed.ok) {
          showToast(parsed.error);
          return;
        }
        if (dom.saveUrlAsPlaceCheckbox.checked) {
          const placeName = dom.newPlaceNameFromSession.value.trim() || title;
          const newPlace = {
            id: Storage.uid('place'),
            name: placeName,
            category: dom.sessionSubjectInput.value.trim() || 'Study Spot',
            sourceType: 'url',
            ambientScene: 'rainy-cafe',
            rawInput: rawUrl,
            localFileId: '',
            localFileName: ''
          };
          state.places.push(newPlace);
          sourceMode = 'favorite';
          placeId = newPlace.id;
        }
      } else if (sourceMode === 'local') {
        if (pendingSessionLocalFile) {
          const saved = await Storage.saveLocalMedia(pendingSessionLocalFile);
          localFileId = saved.fileId;
          localFileName = saved.fileName;
          if (!saved.persisted) {
            showToast('Large video loaded for this browser session.');
          }
        } else if (!localFileId) {
          showToast('Pick a local video file first.');
          return;
        }
      }

      const payload = {
        id: existing ? existing.id : Storage.uid('sess'),
        title: title,
        subject: dom.sessionSubjectInput.value.trim() || 'Study',
        durationMin: Math.max(1, Math.min(360, Number(dom.sessionDurationInput.value) || 25)),
        completed: existing ? existing.completed : false,
        sourceMode: sourceMode,
        placeId: placeId,
        rawUrl: rawUrl,
        localFileId: localFileId,
        localFileName: localFileName,
        notes: dom.sessionModalNotesInput.value.trim(),
        tasks: existing ? existing.tasks : []
      };

      if (existing) {
        const idx = pl.sessions.findIndex((s) => s.id === existing.id);
        pl.sessions[idx] = payload;
        showToast('Session updated');
      } else {
        pl.sessions.push(payload);
        state.activeSessionId = payload.id;
        showToast('Added "' + payload.title + '" to playlist');
      }

      persist();
      closeModal('sessionModal');
      renderAll(state.activeSessionId === payload.id, false);
    });

    // Favorite Place Form
    document.querySelectorAll('[data-place-tab]').forEach((btn) => {
      btn.addEventListener('click', () => setPlaceSourceTab(btn.dataset.placeTab));
    });
    dom.placeUrlInput.addEventListener('input', () => {
      updateUrlDetectPreview(dom.placeUrlInput.value, dom.placeUrlPreview);
    });
    dom.placeLocalInput.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      pendingPlaceLocalFile = file || null;
      dom.placeLocalFileStatus.textContent = file
        ? 'Selected: ' + file.name + ' (' + Math.round(file.size / 1024 / 1024 * 10) / 10 + ' MB)'
        : 'No file chosen.';
    });

    dom.placeForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = dom.placeNameInput.value.trim();
      if (!name) return;
      const existingId = dom.placeFormId.value;
      const existing = existingId ? state.places.find((p) => p.id === existingId) : null;

      let rawInput = '';
      let localFileId = existing ? existing.localFileId : '';
      let localFileName = existing ? existing.localFileName : '';
      const ambientScene = dom.placeAmbientSelect.value;

      if (currentPlaceSourceTab === 'url') {
        rawInput = dom.placeUrlInput.value.trim();
        const parsed = Parser.parseVideoInput(rawInput);
        if (!parsed.ok) {
          showToast(parsed.error);
          return;
        }
      } else if (currentPlaceSourceTab === 'local') {
        if (pendingPlaceLocalFile) {
          const saved = await Storage.saveLocalMedia(pendingPlaceLocalFile);
          localFileId = saved.fileId;
          localFileName = saved.fileName;
        } else if (!localFileId) {
          showToast('Select a local video file first.');
          return;
        }
      }

      const placeObj = {
        id: existing ? existing.id : Storage.uid('place'),
        name: name,
        category: dom.placeCategorySelect.value,
        sourceType: currentPlaceSourceTab,
        ambientScene: ambientScene,
        rawInput: rawInput,
        localFileId: localFileId,
        localFileName: localFileName
      };

      if (existing) {
        const idx = state.places.findIndex((p) => p.id === existing.id);
        state.places[idx] = placeObj;
        showToast('Favorite place updated');
      } else {
        state.places.push(placeObj);
        showToast('Saved "' + placeObj.name + '" to My Favorite Places');
      }

      persist();
      closeModal('placeModal');
      renderAll(true, false);
    });

    // Tools / Backup & Confirm Modal
    dom.helpModalBtn.addEventListener('click', (e) => openModal('toolsModal', e.currentTarget));
    dom.exportDataBtn.addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'studystage-backup-' + Storage.todayKey() + '.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('Exported JSON backup');
    });

    dom.importDataInput.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || '{}'));
          state = Storage.normalizeState(parsed);
          persist();
          closeModal('toolsModal');
          renderAll(true, false);
          showToast('Imported study playlists successfully');
        } catch (_err) {
          showToast('Invalid JSON backup file');
        }
      };
      reader.readAsText(file);
      dom.importDataInput.value = '';
    });

    dom.resetSamplesBtn.addEventListener('click', () => {
      state = Storage.createSampleState();
      persist();
      closeModal('toolsModal');
      renderAll(true, false);
      showToast('Restored sample study playlists');
    });

    dom.clearAllDataBtn.addEventListener('click', () => {
      state = Storage.createEmptyState();
      persist();
      closeModal('toolsModal');
      renderAll(true, false);
      showToast('Started fresh empty workspace');
    });

    dom.confirmProceedBtn.addEventListener('click', () => {
      const cb = confirmCallback;
      confirmCallback = null;
      closeModal('confirmModal');
      if (typeof cb === 'function') cb();
    });

    // Modal close buttons & backdrop clicks
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
    });
    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) closeModal(backdrop.id);
      });
    });

    // Global keyboard shortcuts & modal focus trap
    document.addEventListener('keydown', (e) => {
      const openModalEl = Array.from(document.querySelectorAll('.modal-backdrop')).find((m) => !m.classList.contains('hidden'));
      if (e.key === 'Escape') {
        closeAllModals();
        return;
      }
      if (openModalEl) {
        if (e.key === 'Tab') {
          const focusables = Array.from(openModalEl.querySelectorAll('button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'))
            .filter((el) => el.offsetParent !== null);
          if (focusables.length) {
            const first = focusables[0];
            const last = focusables[focusables.length - 1];
            if (e.shiftKey && document.activeElement === first) {
              e.preventDefault();
              last.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
              e.preventDefault();
              first.focus();
            }
          }
        }
        return;
      }

      const tag = (document.activeElement && document.activeElement.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

      if (e.key === ' ' || e.key.toLowerCase() === 'k') {
        e.preventDefault();
        player.togglePlay();
      } else if (e.key.toLowerCase() === 'j') {
        e.preventDefault();
        advanceSession(-1, true);
      } else if (e.key.toLowerCase() === 'l') {
        e.preventDefault();
        advanceSession(1, true);
      } else if (e.key.toLowerCase() === 't') {
        e.preventDefault();
        dom.theaterToggleBtn.click();
      } else if (e.key === '?') {
        e.preventDefault();
        openModal('toolsModal', dom.helpModalBtn);
      }
    });
  }

  function init() {
    cacheDom();
    bindEvents();
    renderAll(true, false);
  }

  document.addEventListener('DOMContentLoaded', init);
})(window);
