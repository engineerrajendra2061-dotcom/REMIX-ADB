# ADB Video Player – Ultimate Professional Edition

A desktop video player for **Windows 10 / Windows 11** built with **Electron, React, TypeScript, FFmpeg/FFprobe, SQLite (`sql.js`), Web Audio API, and Electron Builder**.

## Key Features
- **Gaming Dark UI**: Pure obsidian black background with crimson red accents, custom frameless title bar, 4 selectable themes, and resizable sidebar/inspector panels.
- **Universal Playback Engine**: Direct hardware-accelerated playback for MP4/WebM/M4V up to 4K & 8K plus automatic lossless FFmpeg remux/live transcoding for MKV, AVI, MOV, WMV, FLV, and network streams (`http`/`https`/HLS/RTSP).
- **Precision Playback Controls**: `0.25x`–`4x` speed, frame-by-frame stepping, native-resolution PNG screenshot capture, A-B repeat with timeline markers, zoom & drag pan (`100%`–`300%`), aspect ratios (`Auto`, `16:9`, `4:3`, `21:9`, `1:1`, `Fill`, `Stretch`), audio track selection, audio output device selection, and a real 10-band Web Audio graphic equalizer.
- **Subtitles**: Embedded subtitle extraction + external `.srt`, `.vtt`, and `.ass`/`.ssa` loading with real-time sync delay (`-` / `+`) and style customization.
- **Unlimited Playlists & Nested Folders**: Unlimited playlists, nested subfolder trees, drag-and-drop import & reordering, move/copy between playlists and folders, search, and non-destructive entry removal (original media files on disk are never deleted).
- **SQLite Media Library**: Watched library folders with background scanning, FFmpeg thumbnails, recently played, favorites, watch history, resume playback position, duplicate finder, and missing file detection.

## Development & Build Instructions

> Note: Ensure Node.js LTS is on your `PATH` (or prepend the portable toolchain path on Windows PowerShell).

1. **Install dependencies**:
   ```powershell
   npm.cmd install
   ```
2. **Build TypeScript + Vite bundle**:
   ```powershell
   npm.cmd run build
   ```
3. **Run automated unit & integration tests (SQLite, Subtitles, FFmpeg streaming)**:
   ```powershell
   npm.cmd test
   ```
4. **Launch the Electron desktop app**:
   ```powershell
   npm.cmd start
   ```
5. **Build Windows Installer (`ADB-Video-Player-Setup.exe`) & Portable EXE (`ADB-Video-Player-Portable.exe`)**:
   ```powershell
   npm.cmd run dist:win
   ```
   Output installers are generated under `release\`.
