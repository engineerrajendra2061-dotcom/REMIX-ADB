(function (global) {
  'use strict';

  const STORAGE_KEY = 'studystage_state_v1';
  const DB_NAME = 'studystage_media_v1';
  const STORE_NAME = 'localVideos';

  function uid(prefix) {
    return prefix + '_' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
  }

  function createSampleState() {
    const places = [
      {
        id: 'place_cafe',
        name: 'Rainy Midnight Cafe',
        category: 'Study Spot',
        sourceType: 'ambient',
        ambientScene: 'rainy-cafe',
        rawInput: ''
      },
      {
        id: 'place_fireplace',
        name: 'Warm Fireplace Study',
        category: 'Ambient / Lofi',
        sourceType: 'ambient',
        ambientScene: 'fireplace',
        rawInput: ''
      },
      {
        id: 'place_kyoto',
        name: 'Kyoto Twilight Window',
        category: 'Study Spot',
        sourceType: 'ambient',
        ambientScene: 'kyoto-twilight',
        rawInput: ''
      },
      {
        id: 'place_lofi',
        name: 'Lofi Girl — Study Radio',
        category: 'Ambient / Lofi',
        sourceType: 'url',
        ambientScene: 'rainy-cafe',
        rawInput: 'https://www.youtube.com/watch?v=jfKfPfyJRdk'
      },
      {
        id: 'place_3b1b',
        name: '3Blue1Brown — Linear Algebra',
        category: 'Lecture / Course',
        sourceType: 'url',
        ambientScene: 'focus-aura',
        rawInput: 'https://www.youtube.com/playlist?list=PLZHQObOWTQDPD3MizzM2xVFitgF8hE_ab'
      }
    ];

    const playlists = [
      {
        id: 'pl_deep_focus',
        name: 'Deep Focus — Core Study',
        description: 'Manual study blocks paired with your favorite study spot video players.',
        color: '#f5a623',
        pinnedPlaceId: 'place_cafe',
        sessions: [
          {
            id: 'sess_1',
            title: 'Concept Warmup & Active Reading',
            subject: 'Reading',
            durationMin: 25,
            completed: false,
            sourceMode: 'favorite',
            placeId: 'place_cafe',
            rawUrl: '',
            localFileId: '',
            localFileName: '',
            notes: 'Skim headings first, then summarize each section in 2 sentences.',
            tasks: [
              { id: 't_1', text: 'Preview key definitions', done: false },
              { id: 't_2', text: 'Write 3 summary takeaways', done: false }
            ]
          },
          {
            id: 'sess_2',
            title: 'Practice Problem Set & Proofs',
            subject: 'Problem Solving',
            durationMin: 45,
            completed: false,
            sourceMode: 'favorite',
            placeId: 'place_fireplace',
            rawUrl: '',
            localFileName: '',
            localFileId: '',
            notes: 'Work without checking solutions for the first 20 minutes.',
            tasks: [
              { id: 't_3', text: 'Complete exercises 1–4', done: false }
            ]
          },
          {
            id: 'sess_3',
            title: 'Calm Review & Flashcards',
            subject: 'Revision',
            durationMin: 20,
            completed: false,
            sourceMode: 'favorite',
            placeId: 'place_lofi',
            rawUrl: '',
            localFileId: '',
            localFileName: '',
            notes: 'Review errors and tag topics to revisit tomorrow.',
            tasks: []
          }
        ]
      },
      {
        id: 'pl_linear_algebra',
        name: 'Evening Lecture — Linear Algebra',
        description: 'Video lecture playlist followed by handwritten recall.',
        color: '#38bdf8',
        pinnedPlaceId: 'place_kyoto',
        sessions: [
          {
            id: 'sess_4',
            title: 'Vectors & Linear Combinations',
            subject: 'Mathematics',
            durationMin: 30,
            completed: false,
            sourceMode: 'favorite',
            placeId: 'place_3b1b',
            rawUrl: '',
            localFileId: '',
            localFileName: '',
            notes: 'Pause at visual intuitions and sketch basis vectors.',
            tasks: []
          },
          {
            id: 'sess_5',
            title: 'Feynman Method Recall',
            subject: 'Recall',
            durationMin: 25,
            completed: false,
            sourceMode: 'default',
            placeId: '',
            rawUrl: '',
            localFileId: '',
            localFileName: '',
            notes: 'Uses the playlist pinned Kyoto Twilight Window player.',
            tasks: []
          }
        ]
      }
    ];

    return {
      version: 1,
      theme: 'dark',
      activePlaylistId: playlists[0].id,
      activeSessionId: playlists[0].sessions[0].id,
      autoAdvance: true,
      loopPlaylist: false,
      syncTimerWithPlay: true,
      soundChime: true,
      stats: {
        date: todayKey(),
        completedSessions: 0,
        focusedMinutes: 0
      },
      places: places,
      playlists: playlists
    };
  }

  function createEmptyState() {
    const defaultPlaylistId = uid('pl');
    return {
      version: 1,
      theme: 'dark',
      activePlaylistId: defaultPlaylistId,
      activeSessionId: null,
      autoAdvance: true,
      loopPlaylist: false,
      syncTimerWithPlay: true,
      soundChime: true,
      stats: {
        date: todayKey(),
        completedSessions: 0,
        focusedMinutes: 0
      },
      places: [
        {
          id: 'place_cafe',
          name: 'Rainy Midnight Cafe',
          category: 'Study Spot',
          sourceType: 'ambient',
          ambientScene: 'rainy-cafe',
          rawInput: ''
        }
      ],
      playlists: [
        {
          id: defaultPlaylistId,
          name: 'My First Study Playlist',
          description: 'Add study sessions manually and attach your favorite place video player.',
          color: '#f5a623',
          pinnedPlaceId: 'place_cafe',
          sessions: []
        }
      ]
    };
  }

  function todayKey() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function normalizeState(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.playlists)) {
      return createSampleState();
    }

    const base = createSampleState();
    const state = {
      version: 1,
      theme: raw.theme === 'light' ? 'light' : 'dark',
      activePlaylistId: typeof raw.activePlaylistId === 'string' ? raw.activePlaylistId : null,
      activeSessionId: typeof raw.activeSessionId === 'string' ? raw.activeSessionId : null,
      autoAdvance: raw.autoAdvance !== false,
      loopPlaylist: Boolean(raw.loopPlaylist),
      syncTimerWithPlay: raw.syncTimerWithPlay !== false,
      soundChime: raw.soundChime !== false,
      stats: raw.stats && raw.stats.date === todayKey()
        ? {
            date: todayKey(),
            completedSessions: Number(raw.stats.completedSessions) || 0,
            focusedMinutes: Number(raw.stats.focusedMinutes) || 0
          }
        : { date: todayKey(), completedSessions: 0, focusedMinutes: 0 },
      places: Array.isArray(raw.places) ? raw.places.map(normalizePlace) : base.places,
      playlists: raw.playlists.length > 0 ? raw.playlists.map(normalizePlaylist) : base.playlists
    };

    if (!state.playlists.some((p) => p.id === state.activePlaylistId)) {
      state.activePlaylistId = state.playlists[0].id;
    }

    const activePlaylist = state.playlists.find((p) => p.id === state.activePlaylistId);
    if (activePlaylist && !activePlaylist.sessions.some((s) => s.id === state.activeSessionId)) {
      state.activeSessionId = activePlaylist.sessions[0] ? activePlaylist.sessions[0].id : null;
    }

    return state;
  }

  function normalizePlace(p) {
    return {
      id: typeof p.id === 'string' && p.id ? p.id : uid('place'),
      name: String(p.name || 'Favorite Place').slice(0, 80),
      category: String(p.category || 'Study Spot'),
      sourceType: ['url', 'local', 'ambient'].includes(p.sourceType) ? p.sourceType : 'url',
      ambientScene: String(p.ambientScene || 'rainy-cafe'),
      rawInput: String(p.rawInput || ''),
      localFileId: String(p.localFileId || ''),
      localFileName: String(p.localFileName || '')
    };
  }

  function normalizePlaylist(pl) {
    return {
      id: typeof pl.id === 'string' && pl.id ? pl.id : uid('pl'),
      name: String(pl.name || 'Untitled Playlist').slice(0, 80),
      description: String(pl.description || '').slice(0, 240),
      color: String(pl.color || '#f5a623'),
      pinnedPlaceId: typeof pl.pinnedPlaceId === 'string' ? pl.pinnedPlaceId : '',
      sessions: Array.isArray(pl.sessions) ? pl.sessions.map(normalizeSession) : []
    };
  }

  function normalizeSession(s) {
    return {
      id: typeof s.id === 'string' && s.id ? s.id : uid('sess'),
      title: String(s.title || 'Untitled Session').slice(0, 120),
      subject: String(s.subject || 'Study').slice(0, 40),
      durationMin: Math.max(1, Math.min(360, Number(s.durationMin) || 25)),
      completed: Boolean(s.completed),
      sourceMode: ['favorite', 'url', 'local', 'default'].includes(s.sourceMode) ? s.sourceMode : 'default',
      placeId: String(s.placeId || ''),
      rawUrl: String(s.rawUrl || ''),
      localFileId: String(s.localFileId || ''),
      localFileName: String(s.localFileName || ''),
      notes: String(s.notes || ''),
      tasks: Array.isArray(s.tasks)
        ? s.tasks.map((t) => ({
            id: String(t.id || uid('task')),
            text: String(t.text || '').slice(0, 140),
            done: Boolean(t.done)
          }))
        : []
    };
  }

  function loadState() {
    try {
      const raw = global.localStorage.getItem(STORAGE_KEY);
      if (!raw) return createSampleState();
      return normalizeState(JSON.parse(raw));
    } catch (_err) {
      return createSampleState();
    }
  }

  function saveState(state) {
    try {
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (_err) {
      return false;
    }
  }

  /* IndexedDB storage for local uploaded videos (fallback to memory map if unavailable) */
  const memoryMedia = new Map();

  function openMediaDb() {
    return new Promise((resolve, reject) => {
      if (!global.indexedDB) {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      const req = global.indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = function () {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = function () {
        resolve(req.result);
      };
      req.onerror = function () {
        reject(req.error || new Error('Failed to open IndexedDB'));
      };
    });
  }

  async function saveLocalMedia(file) {
    const fileId = uid('media');
    memoryMedia.set(fileId, file);
    // Avoid blocking IndexedDB quota on enormous files (>150MB); keep in session memory.
    if (file.size > 150 * 1024 * 1024) {
      return { fileId: fileId, persisted: false, fileName: file.name };
    }
    try {
      const db = await openMediaDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(file, fileId);
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
      return { fileId: fileId, persisted: true, fileName: file.name };
    } catch (_err) {
      return { fileId: fileId, persisted: false, fileName: file.name };
    }
  }

  async function getLocalMedia(fileId) {
    if (!fileId) return null;
    if (memoryMedia.has(fileId)) {
      return memoryMedia.get(fileId);
    }
    try {
      const db = await openMediaDb();
      const file = await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(fileId);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
      if (file) memoryMedia.set(fileId, file);
      return file;
    } catch (_err) {
      return null;
    }
  }

  global.StudyStorage = {
    uid: uid,
    todayKey: todayKey,
    loadState: loadState,
    saveState: saveState,
    normalizeState: normalizeState,
    createSampleState: createSampleState,
    createEmptyState: createEmptyState,
    saveLocalMedia: saveLocalMedia,
    getLocalMedia: getLocalMedia
  };
})(window);
