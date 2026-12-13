# StudyStage — Study Session Playlist & Favorite Place Video Player

A distraction-free study playlist studio where you can manually craft study session playlists and attach your favorite place video player (YouTube, Vimeo, Twitch, custom embed links, direct MP4/WebM URLs, local video files, or built-in ambient study scenes) as the playing feature.

## Features
- **Manual Study Playlists**: Create, rename, color-tag, duplicate, export/import (JSON), and organize playlists of study sessions.
- **Manual Session Ordering**: Add sessions with duration goals, subject tags, notes, and micro-task checklists; reorder via drag-and-drop or accessible Up/Down controls.
- **My Favorite Places Library**: Bookmark your favorite video players/study spots (e.g., study-with-me streams, lecture channels, local videos, or built-in animated ambient spots) and add them to any playlist or pin them as a default/companion player.
- **Universal Video Player Stage**:
  - YouTube videos, live streams, shorts, and playlists (with IFrame Player API + fallback handling)
  - Vimeo, Twitch, Google Drive previews, and pasted `<iframe>` embed snippets
  - Direct MP4/WebM/OGG URLs and local video files (persisted in IndexedDB when feasible) with custom speed (`0.75x`–`2x`), A-B loop repeat, Picture-in-Picture, and fullscreen
  - Built-in offline-ready Ambient Study Scenes with optional Web Audio rain/brown noise
- **Companion Place Mode**: Play a pinned Favorite Place video in a compact companion window alongside your primary session player.
- **Synced Study Timer & Notes**: Countdown timer with optional video sync, `+5m` extend, Web Audio chime, auto-advance, and per-session notes/checklists.

## Running Locally
Double-click `start.bat` or run from PowerShell:
```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\serve.ps1 -Port 4173
```
Then open `http://localhost:4173` in Chrome or Edge.
