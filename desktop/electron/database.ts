import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import initSqlJs, { Database, SqlJsStatic } from 'sql.js';
import {
  AppSettings,
  DuplicateGroup,
  ImportJobRecord,
  LibraryFolder,
  MediaItem,
  PlaybackHistoryItem,
  Playlist,
  PlaylistEntry,
  PlaylistFolder,
  SavedQueue
} from '../src/types/models';
import { DEFAULT_SETTINGS } from './defaultSettings';

function resolveSqlWasmPath(): string {
  const candidates = [
    path.join(process.resourcesPath || '', 'app.asar.unpacked', 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm'),
    path.join(__dirname, '..', '..', 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm'),
    path.join(process.cwd(), 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm'),
    path.join(process.cwd(), '..', 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm')
  ];
  try {
    const resolved = require.resolve('sql.js/dist/sql-wasm.wasm');
    candidates.push(resolved);
    if (resolved.includes('app.asar') && !resolved.includes('app.asar.unpacked')) {
      candidates.unshift(resolved.replace('app.asar', 'app.asar.unpacked'));
    }
  } catch {
    // Fallback to static candidate paths
  }
  return candidates.find((p) => p && fs.existsSync(p)) || candidates[1];
}

function nowIso(): string {
  return new Date().toISOString();
}

function newId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

export class AdbDatabase {
  private sql!: SqlJsStatic;
  private db!: Database;
  private dbFilePath: string;
  private saveTimer: NodeJS.Timeout | null = null;
  private dirty = false;

  constructor(userDataDir: string) {
    fs.mkdirSync(userDataDir, { recursive: true });
    this.dbFilePath = path.join(userDataDir, 'adb-video-player.sqlite');
  }

  async init(): Promise<void> {
    const wasmPath = resolveSqlWasmPath();
    this.sql = await initSqlJs({
      locateFile: () => wasmPath
    });

    if (fs.existsSync(this.dbFilePath)) {
      try {
        const buffer = fs.readFileSync(this.dbFilePath);
        this.db = new this.sql.Database(buffer);
        const verRow = this.queryAll<{ user_version: number }>('PRAGMA user_version');
        const currentVer = Number(verRow[0]?.user_version || 0);
        if (currentVer < 2) {
          const backupPath = this.dbFilePath.replace(/\.sqlite$/i, `.v${currentVer}.backup.sqlite`);
          if (!fs.existsSync(backupPath)) {
            fs.copyFileSync(this.dbFilePath, backupPath);
          }
        }
      } catch {
        this.db = new this.sql.Database();
      }
    } else {
      this.db = new this.sql.Database();
    }

    this.createSchema();
    this.ensureDefaultData();
    this.flushSync();
  }

  private createSchema(): void {
    this.db.run(`
      PRAGMA foreign_keys = ON;
      PRAGMA cache_size = -16000;
      PRAGMA temp_store = MEMORY;
      PRAGMA user_version = 2;

      CREATE TABLE IF NOT EXISTS playlists (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        color TEXT NOT NULL DEFAULT '#e50914',
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS playlist_folders (
        id TEXT PRIMARY KEY,
        playlist_id TEXT NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
        parent_folder_id TEXT REFERENCES playlist_folders(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS media_items (
        id TEXT PRIMARY KEY,
        file_path TEXT NOT NULL UNIQUE,
        file_name TEXT NOT NULL,
        file_size INTEGER NOT NULL DEFAULT 0,
        duration_sec REAL NOT NULL DEFAULT 0,
        width INTEGER NOT NULL DEFAULT 0,
        height INTEGER NOT NULL DEFAULT 0,
        fps REAL NOT NULL DEFAULT 0,
        video_codec TEXT NOT NULL DEFAULT '',
        audio_codec TEXT NOT NULL DEFAULT '',
        bitrate INTEGER NOT NULL DEFAULT 0,
        thumbnail_path TEXT,
        audio_tracks_json TEXT NOT NULL DEFAULT '[]',
        subtitle_tracks_json TEXT NOT NULL DEFAULT '[]',
        is_favorite INTEGER NOT NULL DEFAULT 0,
        last_position_sec REAL NOT NULL DEFAULT 0,
        play_count INTEGER NOT NULL DEFAULT 0,
        last_played_at TEXT,
        added_at TEXT NOT NULL,
        is_missing INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS playlist_entries (
        id TEXT PRIMARY KEY,
        playlist_id TEXT NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
        folder_id TEXT REFERENCES playlist_folders(id) ON DELETE CASCADE,
        media_id TEXT NOT NULL REFERENCES media_items(id) ON DELETE CASCADE,
        sort_order INTEGER NOT NULL DEFAULT 0,
        added_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS library_folders (
        id TEXT PRIMARY KEY,
        folder_path TEXT NOT NULL UNIQUE,
        auto_scan INTEGER NOT NULL DEFAULT 1,
        last_scanned_at TEXT,
        added_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS playback_history (
        id TEXT PRIMARY KEY,
        media_id TEXT NOT NULL REFERENCES media_items(id) ON DELETE CASCADE,
        playlist_id TEXT,
        played_at TEXT NOT NULL,
        position_sec REAL NOT NULL DEFAULT 0,
        duration_sec REAL NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS media_bookmarks (
        id TEXT PRIMARY KEY,
        media_id TEXT NOT NULL REFERENCES media_items(id) ON DELETE CASCADE,
        position_sec REAL NOT NULL DEFAULT 0,
        label TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS saved_queues (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        media_ids_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS import_jobs (
        id TEXT PRIMARY KEY,
        source_path TEXT NOT NULL,
        job_type TEXT NOT NULL,
        status TEXT NOT NULL,
        error_message TEXT NOT NULL DEFAULT '',
        total_files INTEGER NOT NULL DEFAULT 0,
        imported_files INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_entries_playlist ON playlist_entries(playlist_id, folder_id, sort_order);
      CREATE INDEX IF NOT EXISTS idx_folders_playlist ON playlist_folders(playlist_id, parent_folder_id, sort_order);
      CREATE INDEX IF NOT EXISTS idx_media_played ON media_items(last_played_at);
      CREATE INDEX IF NOT EXISTS idx_history_played ON playback_history(played_at);
      CREATE INDEX IF NOT EXISTS idx_bookmarks_media ON media_bookmarks(media_id, position_sec);
      CREATE INDEX IF NOT EXISTS idx_import_jobs_created ON import_jobs(created_at);
    `);
  }

  getDatabasePath(): string {
    return this.dbFilePath;
  }

  replaceDatabaseBuffer(buffer: Buffer): boolean {
    const candidate = new this.sql.Database(buffer);
    try {
      const check = candidate.exec("SELECT name FROM sqlite_master WHERE type='table'");
      if (!check.length) {
        candidate.close();
        return false;
      }
      if (fs.existsSync(this.dbFilePath)) {
        fs.copyFileSync(this.dbFilePath, this.dbFilePath.replace(/\.sqlite$/i, '.pre-restore.backup.sqlite'));
      }
      this.db?.close();
      this.db = candidate;
      this.createSchema();
      this.ensureDefaultData();
      this.dirty = true;
      this.flushSync();
      return true;
    } catch {
      try { candidate.close(); } catch {}
      return false;
    }
  }

  withTransaction<T>(fn: () => T): T {
    this.db.run('BEGIN TRANSACTION');
    try {
      const result = fn();
      this.db.run('COMMIT');
      this.markDirty();
      return result;
    } catch (err) {
      try {
        this.db.run('ROLLBACK');
      } catch {}
      throw err;
    }
  }

  private ensureDefaultData(): void {
    const countRows = this.queryAll<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM playlists');
    if ((countRows[0]?.cnt || 0) === 0) {
      const ts = nowIso();
      this.run(
        'INSERT INTO playlists (id, name, description, color, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [newId('pl'), 'Main Queue', 'Default playlist for quick video playback', '#e50914', 0, ts, ts]
      );
    }

    const settingsRow = this.queryAll<{ value_json: string }>('SELECT value_json FROM app_settings WHERE key = ?', ['settings']);
    if (settingsRow.length === 0) {
      this.run('INSERT INTO app_settings (key, value_json) VALUES (?, ?)', ['settings', JSON.stringify(DEFAULT_SETTINGS)]);
    }
  }

  private markDirty(): void {
    this.dirty = true;
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
    }
    this.saveTimer = setTimeout(() => {
      this.flushSync();
    }, 350);
  }

  flushSync(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    if (!this.db) return;
    if (!this.dirty && fs.existsSync(this.dbFilePath)) return;
    const data = this.db.export();
    try {
      this.db.run('PRAGMA foreign_keys = ON;');
    } catch {}
    const tmpPath = `${this.dbFilePath}.tmp`;
    fs.writeFileSync(tmpPath, Buffer.from(data));
    fs.renameSync(tmpPath, this.dbFilePath);
    this.dirty = false;
  }

  close(): void {
    this.flushSync();
    if (this.db) {
      this.db.close();
    }
  }

  private run(sql: string, params: unknown[] = []): void {
    const stmt = this.db.prepare(sql);
    try {
      stmt.bind(params as never);
      stmt.step();
    } finally {
      stmt.free();
    }
    this.markDirty();
  }

  private queryAll<T = Record<string, unknown>>(sql: string, params: unknown[] = []): T[] {
    const stmt = this.db.prepare(sql);
    const results: T[] = [];
    try {
      stmt.bind(params as never);
      while (stmt.step()) {
        results.push(stmt.getAsObject() as T);
      }
    } finally {
      stmt.free();
    }
    return results;
  }

  private mapMediaRow(row: Record<string, unknown>): MediaItem {
    let audioTracks = [];
    let subtitleTracks = [];
    try {
      audioTracks = JSON.parse(String(row.audio_tracks_json || '[]'));
    } catch {
      audioTracks = [];
    }
    try {
      subtitleTracks = JSON.parse(String(row.subtitle_tracks_json || '[]'));
    } catch {
      subtitleTracks = [];
    }
    return {
      id: String(row.id),
      filePath: String(row.file_path),
      fileName: String(row.file_name),
      fileSize: Number(row.file_size || 0),
      durationSec: Number(row.duration_sec || 0),
      width: Number(row.width || 0),
      height: Number(row.height || 0),
      fps: Number(row.fps || 0),
      videoCodec: String(row.video_codec || ''),
      audioCodec: String(row.audio_codec || ''),
      bitrate: Number(row.bitrate || 0),
      thumbnailPath: row.thumbnail_path ? String(row.thumbnail_path) : null,
      audioTracks,
      subtitleTracks,
      isFavorite: Boolean(Number(row.is_favorite || 0)),
      lastPositionSec: Number(row.last_position_sec || 0),
      playCount: Number(row.play_count || 0),
      lastPlayedAt: row.last_played_at ? String(row.last_played_at) : null,
      addedAt: String(row.added_at),
      isMissing: Boolean(Number(row.is_missing || 0))
    };
  }

  /* Playlists */
  listPlaylists(): Playlist[] {
    const rows = this.queryAll<Record<string, unknown>>('SELECT * FROM playlists ORDER BY sort_order ASC, created_at ASC');
    return rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      description: String(r.description || ''),
      color: String(r.color || '#e50914'),
      sortOrder: Number(r.sort_order || 0),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at)
    }));
  }

  createPlaylist(input: { name: string; description?: string; color?: string }): Playlist {
    const id = newId('pl');
    const ts = nowIso();
    const maxOrder = this.queryAll<{ m: number }>('SELECT COALESCE(MAX(sort_order), -1) AS m FROM playlists')[0]?.m ?? -1;
    const pl: Playlist = {
      id,
      name: input.name.trim() || 'Untitled Playlist',
      description: (input.description || '').trim(),
      color: input.color || '#e50914',
      sortOrder: maxOrder + 1,
      createdAt: ts,
      updatedAt: ts
    };
    this.run(
      'INSERT INTO playlists (id, name, description, color, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [pl.id, pl.name, pl.description, pl.color, pl.sortOrder, pl.createdAt, pl.updatedAt]
    );
    return pl;
  }

  renamePlaylist(id: string, name: string, description?: string, color?: string): Playlist {
    const ts = nowIso();
    const existing = this.listPlaylists().find((p) => p.id === id);
    if (!existing) throw new Error('Playlist not found');
    const updated: Playlist = {
      ...existing,
      name: name.trim() || existing.name,
      description: description !== undefined ? description.trim() : existing.description,
      color: color || existing.color,
      updatedAt: ts
    };
    this.run(
      'UPDATE playlists SET name = ?, description = ?, color = ?, updated_at = ? WHERE id = ?',
      [updated.name, updated.description, updated.color, ts, id]
    );
    return updated;
  }

  removePlaylist(id: string): void {
    this.run('DELETE FROM playlists WHERE id = ?', [id]);
    const remaining = this.listPlaylists();
    if (remaining.length === 0) {
      this.createPlaylist({ name: 'Main Queue', description: 'Default playlist', color: '#e50914' });
    }
  }

  /* Nested Playlist Folders */
  getPlaylistFolders(playlistId: string): PlaylistFolder[] {
    const rows = this.queryAll<Record<string, unknown>>(
      'SELECT * FROM playlist_folders WHERE playlist_id = ? ORDER BY sort_order ASC, name ASC',
      [playlistId]
    );
    return rows.map((r) => ({
      id: String(r.id),
      playlistId: String(r.playlist_id),
      parentFolderId: r.parent_folder_id ? String(r.parent_folder_id) : null,
      name: String(r.name),
      sortOrder: Number(r.sort_order || 0),
      createdAt: String(r.created_at)
    }));
  }

  createPlaylistFolder(playlistId: string, parentFolderId: string | null, name: string): PlaylistFolder {
    const id = newId('pf');
    const ts = nowIso();
    const maxRows = this.queryAll<{ m: number }>(
      'SELECT COALESCE(MAX(sort_order), -1) AS m FROM playlist_folders WHERE playlist_id = ? AND parent_folder_id IS ?',
      [playlistId, parentFolderId]
    );
    const sortOrder = (maxRows[0]?.m ?? -1) + 1;
    const folder: PlaylistFolder = {
      id,
      playlistId,
      parentFolderId,
      name: name.trim() || 'New Folder',
      sortOrder,
      createdAt: ts
    };
    this.run(
      'INSERT INTO playlist_folders (id, playlist_id, parent_folder_id, name, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [folder.id, folder.playlistId, folder.parentFolderId, folder.name, folder.sortOrder, folder.createdAt]
    );
    return folder;
  }

  renamePlaylistFolder(folderId: string, name: string): void {
    this.run('UPDATE playlist_folders SET name = ? WHERE id = ?', [name.trim() || 'Folder', folderId]);
  }

  removePlaylistFolder(folderId: string): void {
    // Cascade subfolders & entries inside them (never touching media_items or disk files!)
    const children = this.queryAll<{ id: string }>('SELECT id FROM playlist_folders WHERE parent_folder_id = ?', [folderId]);
    for (const c of children) {
      this.removePlaylistFolder(c.id);
    }
    this.run('DELETE FROM playlist_entries WHERE folder_id = ?', [folderId]);
    this.run('DELETE FROM playlist_folders WHERE id = ?', [folderId]);
  }

  /* Media Items */
  upsertMediaItem(item: Omit<MediaItem, 'id' | 'isFavorite' | 'lastPositionSec' | 'playCount' | 'lastPlayedAt' | 'addedAt'>): MediaItem {
    const existing = this.queryAll<Record<string, unknown>>(
      'SELECT * FROM media_items WHERE LOWER(file_path) = LOWER(?)',
      [item.filePath]
    );
    if (existing.length > 0) {
      const row = existing[0];
      const id = String(row.id);
      this.run(
        `UPDATE media_items SET
          file_name = ?, file_size = ?, duration_sec = ?, width = ?, height = ?, fps = ?,
          video_codec = ?, audio_codec = ?, bitrate = ?,
          thumbnail_path = COALESCE(?, thumbnail_path),
          audio_tracks_json = ?, subtitle_tracks_json = ?, is_missing = ?
         WHERE id = ?`,
        [
          item.fileName,
          item.fileSize,
          item.durationSec,
          item.width,
          item.height,
          item.fps,
          item.videoCodec,
          item.audioCodec,
          item.bitrate,
          item.thumbnailPath,
          JSON.stringify(item.audioTracks || []),
          JSON.stringify(item.subtitleTracks || []),
          item.isMissing ? 1 : 0,
          id
        ]
      );
      return this.getMediaById(id)!;
    }

    const id = newId('med');
    const ts = nowIso();
    this.run(
      `INSERT INTO media_items (
        id, file_path, file_name, file_size, duration_sec, width, height, fps,
        video_codec, audio_codec, bitrate, thumbnail_path, audio_tracks_json, subtitle_tracks_json,
        is_favorite, last_position_sec, play_count, last_played_at, added_at, is_missing
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, NULL, ?, ?)`,
      [
        id,
        item.filePath,
        item.fileName,
        item.fileSize,
        item.durationSec,
        item.width,
        item.height,
        item.fps,
        item.videoCodec,
        item.audioCodec,
        item.bitrate,
        item.thumbnailPath,
        JSON.stringify(item.audioTracks || []),
        JSON.stringify(item.subtitleTracks || []),
        ts,
        item.isMissing ? 1 : 0
      ]
    );
    return this.getMediaById(id)!;
  }

  getMediaById(mediaId: string): MediaItem | null {
    const rows = this.queryAll<Record<string, unknown>>('SELECT * FROM media_items WHERE id = ?', [mediaId]);
    return rows[0] ? this.mapMediaRow(rows[0]) : null;
  }

  getMediaByPath(filePath: string): MediaItem | null {
    const rows = this.queryAll<Record<string, unknown>>('SELECT * FROM media_items WHERE LOWER(file_path) = LOWER(?)', [filePath]);
    return rows[0] ? this.mapMediaRow(rows[0]) : null;
  }

  updateMediaThumbnail(mediaId: string, thumbnailPath: string): void {
    this.run('UPDATE media_items SET thumbnail_path = ? WHERE id = ?', [thumbnailPath, mediaId]);
  }

  setMediaMissing(mediaId: string, isMissing: boolean): void {
    this.run('UPDATE media_items SET is_missing = ? WHERE id = ?', [isMissing ? 1 : 0, mediaId]);
  }

  /* Playlist Entries */
  getPlaylistEntries(playlistId: string): PlaylistEntry[] {
    const rows = this.queryAll<Record<string, unknown>>(
      `SELECT pe.id AS entry_id, pe.playlist_id, pe.folder_id, pe.media_id, pe.sort_order, pe.added_at AS entry_added_at, m.*
       FROM playlist_entries pe
       JOIN media_items m ON m.id = pe.media_id
       WHERE pe.playlist_id = ?
       ORDER BY pe.sort_order ASC, pe.added_at ASC`,
      [playlistId]
    );
    return rows.map((r) => ({
      id: String(r.entry_id),
      playlistId: String(r.playlist_id),
      folderId: r.folder_id ? String(r.folder_id) : null,
      mediaId: String(r.media_id),
      sortOrder: Number(r.sort_order || 0),
      addedAt: String(r.entry_added_at),
      media: this.mapMediaRow(r)
    }));
  }

  addEntryToPlaylist(playlistId: string, folderId: string | null, mediaId: string): PlaylistEntry {
    const id = newId('pe');
    const ts = nowIso();
    const maxRows = this.queryAll<{ m: number }>(
      'SELECT COALESCE(MAX(sort_order), -1) AS m FROM playlist_entries WHERE playlist_id = ? AND folder_id IS ?',
      [playlistId, folderId]
    );
    const sortOrder = (maxRows[0]?.m ?? -1) + 1;
    this.run(
      'INSERT INTO playlist_entries (id, playlist_id, folder_id, media_id, sort_order, added_at) VALUES (?, ?, ?, ?, ?, ?)',
      [id, playlistId, folderId, mediaId, sortOrder, ts]
    );
    this.run('UPDATE playlists SET updated_at = ? WHERE id = ?', [ts, playlistId]);
    const media = this.getMediaById(mediaId)!;
    return { id, playlistId, folderId, mediaId, sortOrder, addedAt: ts, media };
  }

  reorderEntries(playlistId: string, _folderId: string | null, orderedEntryIds: string[]): void {
    orderedEntryIds.forEach((entryId, idx) => {
      this.run(
        'UPDATE playlist_entries SET sort_order = ? WHERE id = ? AND playlist_id = ?',
        [idx, entryId, playlistId]
      );
    });
    this.run('UPDATE playlists SET updated_at = ? WHERE id = ?', [nowIso(), playlistId]);
  }

  moveEntry(entryId: string, targetPlaylistId: string, targetFolderId: string | null): void {
    const maxRows = this.queryAll<{ m: number }>(
      'SELECT COALESCE(MAX(sort_order), -1) AS m FROM playlist_entries WHERE playlist_id = ? AND folder_id IS ?',
      [targetPlaylistId, targetFolderId]
    );
    const sortOrder = (maxRows[0]?.m ?? -1) + 1;
    this.run(
      'UPDATE playlist_entries SET playlist_id = ?, folder_id = ?, sort_order = ? WHERE id = ?',
      [targetPlaylistId, targetFolderId, sortOrder, entryId]
    );
  }

  copyEntry(entryId: string, targetPlaylistId: string, targetFolderId: string | null): PlaylistEntry {
    const rows = this.queryAll<{ media_id: string }>('SELECT media_id FROM playlist_entries WHERE id = ?', [entryId]);
    if (!rows[0]) throw new Error('Playlist entry not found');
    return this.addEntryToPlaylist(targetPlaylistId, targetFolderId, rows[0].media_id);
  }

  removeEntry(entryId: string): void {
    // Only deletes the playlist entry row — NEVER deletes media file on disk
    this.run('DELETE FROM playlist_entries WHERE id = ?', [entryId]);
  }

  deleteMediaItems(mediaIds: string[]): MediaItem[] {
    if (!mediaIds.length) return [];
    const deleted: MediaItem[] = [];
    this.withTransaction(() => {
      for (const id of mediaIds) {
        const item = this.getMediaById(id);
        if (item) {
          deleted.push(item);
          this.run('DELETE FROM media_bookmarks WHERE media_id = ?', [id]);
          this.run('DELETE FROM playback_history WHERE media_id = ?', [id]);
          this.run('DELETE FROM playlist_entries WHERE media_id = ?', [id]);
          this.run('DELETE FROM media_items WHERE id = ?', [id]);
        }
      }
      const deletedSet = new Set(mediaIds);
      for (const sq of this.listSavedQueues()) {
        const filtered = sq.mediaIds.filter((id) => !deletedSet.has(id));
        if (filtered.length !== sq.mediaIds.length) {
          this.run('UPDATE saved_queues SET media_ids_json = ? WHERE id = ?', [JSON.stringify(filtered), sq.id]);
        }
      }
    });
    return deleted;
  }

  /* Library Queries */
  listAllMedia(): MediaItem[] {
    return this.queryAll<Record<string, unknown>>('SELECT * FROM media_items ORDER BY file_name ASC').map((r) => this.mapMediaRow(r));
  }

  listRecentMedia(limit = 50): MediaItem[] {
    return this.queryAll<Record<string, unknown>>(
      'SELECT * FROM media_items WHERE last_played_at IS NOT NULL ORDER BY last_played_at DESC LIMIT ?',
      [limit]
    ).map((r) => this.mapMediaRow(r));
  }

  listFavoriteMedia(): MediaItem[] {
    return this.queryAll<Record<string, unknown>>(
      'SELECT * FROM media_items WHERE is_favorite = 1 ORDER BY file_name ASC'
    ).map((r) => this.mapMediaRow(r));
  }

  toggleFavorite(mediaId: string): boolean {
    const m = this.getMediaById(mediaId);
    if (!m) return false;
    const next = m.isFavorite ? 0 : 1;
    this.run('UPDATE media_items SET is_favorite = ? WHERE id = ?', [next, mediaId]);
    return Boolean(next);
  }

  savePlaybackPosition(mediaId: string, positionSec: number, durationSec: number, recordHistory: boolean, playlistId: string | null): void {
    const ts = nowIso();
    const safePos = Math.max(0, positionSec);
    if (recordHistory) {
      this.run(
        `UPDATE media_items SET last_position_sec = ?, duration_sec = CASE WHEN ? > 0 THEN ? ELSE duration_sec END,
         play_count = play_count + 1, last_played_at = ? WHERE id = ?`,
        [safePos, durationSec, durationSec, ts, mediaId]
      );
      this.run(
        'INSERT INTO playback_history (id, media_id, playlist_id, played_at, position_sec, duration_sec) VALUES (?, ?, ?, ?, ?, ?)',
        [newId('hist'), mediaId, playlistId, ts, safePos, durationSec]
      );
    } else {
      this.run('UPDATE media_items SET last_position_sec = ? WHERE id = ?', [safePos, mediaId]);
    }
  }

  listHistory(limit = 100): PlaybackHistoryItem[] {
    const rows = this.queryAll<Record<string, unknown>>(
      `SELECT h.id AS hist_id, h.media_id, h.playlist_id, h.played_at, h.position_sec, h.duration_sec AS hist_duration_sec, m.*
       FROM playback_history h
       JOIN media_items m ON m.id = h.media_id
       ORDER BY h.played_at DESC
       LIMIT ?`,
      [limit]
    );
    return rows.map((r) => ({
      id: String(r.hist_id),
      mediaId: String(r.media_id),
      playlistId: r.playlist_id ? String(r.playlist_id) : null,
      playedAt: String(r.played_at),
      positionSec: Number(r.position_sec || 0),
      durationSec: Number(r.hist_duration_sec || 0),
      media: this.mapMediaRow(r)
    }));
  }

  removeHistoryItem(id: string): void {
    this.run('DELETE FROM playback_history WHERE id = ?', [id]);
  }

  clearHistory(): void {
    this.run('DELETE FROM playback_history');
  }

  /* Video Bookmarks */
  listBookmarks(mediaId: string): Array<{ id: string; mediaId: string; positionSec: number; label: string; createdAt: string }> {
    return this.queryAll<Record<string, unknown>>(
      'SELECT * FROM media_bookmarks WHERE media_id = ? ORDER BY position_sec ASC',
      [mediaId]
    ).map((r) => ({
      id: String(r.id),
      mediaId: String(r.media_id),
      positionSec: Number(r.position_sec || 0),
      label: String(r.label || 'Bookmark'),
      createdAt: String(r.created_at)
    }));
  }

  addBookmark(
    mediaId: string,
    positionSec: number,
    label: string
  ): { id: string; mediaId: string; positionSec: number; label: string; createdAt: string } {
    const id = newId('bm');
    const ts = nowIso();
    const cleanLabel = label.trim() || 'Bookmark';
    this.run('INSERT INTO media_bookmarks (id, media_id, position_sec, label, created_at) VALUES (?, ?, ?, ?, ?)', [
      id,
      mediaId,
      Math.max(0, positionSec),
      cleanLabel,
      ts
    ]);
    return { id, mediaId, positionSec: Math.max(0, positionSec), label: cleanLabel, createdAt: ts };
  }

  removeBookmark(bookmarkId: string): void {
    this.run('DELETE FROM media_bookmarks WHERE id = ?', [bookmarkId]);
  }

  findDuplicates(): DuplicateGroup[] {
    const all = this.listAllMedia();
    const bySizeAndDuration = new Map<string, MediaItem[]>();

    for (const item of all) {
      if (item.fileSize <= 0) continue;
      const durBucket = Math.round(item.durationSec);
      const key = `${item.fileSize}:${durBucket}`;
      const list = bySizeAndDuration.get(key) || [];
      list.push(item);
      bySizeAndDuration.set(key, list);
    }

    const groups: DuplicateGroup[] = [];
    for (const [key, items] of bySizeAndDuration.entries()) {
      if (items.length > 1) {
        groups.push({
          key,
          reason: `Identical file size (${items[0].fileSize} bytes) & duration`,
          items
        });
      }
    }
    return groups;
  }

  searchAll(query: string): { playlists: Playlist[]; entries: PlaylistEntry[]; media: MediaItem[] } {
    const q = `%${query.trim().toLowerCase()}%`;
    const playlists = this.queryAll<Record<string, unknown>>(
      'SELECT * FROM playlists WHERE LOWER(name) LIKE ? OR LOWER(description) LIKE ? ORDER BY sort_order ASC',
      [q, q]
    ).map((r) => ({
      id: String(r.id),
      name: String(r.name),
      description: String(r.description || ''),
      color: String(r.color || '#e50914'),
      sortOrder: Number(r.sort_order || 0),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at)
    }));

    const media = this.queryAll<Record<string, unknown>>(
      'SELECT * FROM media_items WHERE LOWER(file_name) LIKE ? OR LOWER(file_path) LIKE ? ORDER BY file_name ASC LIMIT 200',
      [q, q]
    ).map((r) => this.mapMediaRow(r));

    const entryRows = this.queryAll<Record<string, unknown>>(
      `SELECT pe.id AS entry_id, pe.playlist_id, pe.folder_id, pe.media_id, pe.sort_order, pe.added_at AS entry_added_at, m.*
       FROM playlist_entries pe
       JOIN media_items m ON m.id = pe.media_id
       WHERE LOWER(m.file_name) LIKE ? OR LOWER(m.file_path) LIKE ?
       ORDER BY pe.sort_order ASC LIMIT 200`,
      [q, q]
    );
    const entries = entryRows.map((r) => ({
      id: String(r.entry_id),
      playlistId: String(r.playlist_id),
      folderId: r.folder_id ? String(r.folder_id) : null,
      mediaId: String(r.media_id),
      sortOrder: Number(r.sort_order || 0),
      addedAt: String(r.entry_added_at),
      media: this.mapMediaRow(r)
    }));

    return { playlists, entries, media };
  }

  /* Library Folders */
  listLibraryFolders(): LibraryFolder[] {
    return this.queryAll<Record<string, unknown>>('SELECT * FROM library_folders ORDER BY added_at ASC').map((r) => ({
      id: String(r.id),
      folderPath: String(r.folder_path),
      autoScan: Boolean(Number(r.auto_scan || 0)),
      lastScannedAt: r.last_scanned_at ? String(r.last_scanned_at) : null,
      addedAt: String(r.added_at)
    }));
  }

  addLibraryFolder(folderPath: string, autoScan: boolean): LibraryFolder {
    const existing = this.queryAll<Record<string, unknown>>(
      'SELECT * FROM library_folders WHERE LOWER(folder_path) = LOWER(?)',
      [folderPath]
    );
    if (existing[0]) {
      const id = String(existing[0].id);
      this.run('UPDATE library_folders SET auto_scan = ? WHERE id = ?', [autoScan ? 1 : 0, id]);
      return this.listLibraryFolders().find((f) => f.id === id)!;
    }
    const id = newId('lf');
    const ts = nowIso();
    this.run('INSERT INTO library_folders (id, folder_path, auto_scan, last_scanned_at, added_at) VALUES (?, ?, ?, NULL, ?)', [
      id,
      folderPath,
      autoScan ? 1 : 0,
      ts
    ]);
    return this.listLibraryFolders().find((f) => f.id === id)!;
  }

  markLibraryFolderScanned(folderPath: string): void {
    this.run('UPDATE library_folders SET last_scanned_at = ? WHERE LOWER(folder_path) = LOWER(?)', [nowIso(), folderPath]);
  }

  removeLibraryFolder(id: string): void {
    this.run('DELETE FROM library_folders WHERE id = ?', [id]);
  }

  clearPlaylistEntries(playlistId: string): void {
    this.run('DELETE FROM playlist_entries WHERE playlist_id = ?', [playlistId]);
    this.run('UPDATE playlists SET updated_at = ? WHERE id = ?', [nowIso(), playlistId]);
  }

  /* Saved Queues */
  listSavedQueues(): SavedQueue[] {
    return this.queryAll<Record<string, unknown>>('SELECT * FROM saved_queues ORDER BY created_at DESC').map((r) => {
      let mediaIds: string[] = [];
      try {
        mediaIds = JSON.parse(String(r.media_ids_json || '[]'));
      } catch {}
      return {
        id: String(r.id),
        name: String(r.name),
        mediaIds,
        createdAt: String(r.created_at)
      };
    });
  }

  saveQueue(name: string, mediaIds: string[]): SavedQueue {
    const id = newId('sq');
    const ts = nowIso();
    const cleanName = name.trim() || 'Saved Queue';
    this.run('INSERT INTO saved_queues (id, name, media_ids_json, created_at) VALUES (?, ?, ?, ?)', [
      id,
      cleanName,
      JSON.stringify(mediaIds),
      ts
    ]);
    return { id, name: cleanName, mediaIds, createdAt: ts };
  }

  deleteSavedQueue(id: string): void {
    this.run('DELETE FROM saved_queues WHERE id = ?', [id]);
  }

  /* Import Jobs History & Failures */
  recordImportJob(job: Omit<ImportJobRecord, 'id' | 'createdAt'>): ImportJobRecord {
    const id = newId('imp');
    const ts = nowIso();
    this.run(
      'INSERT INTO import_jobs (id, source_path, job_type, status, error_message, total_files, imported_files, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [id, job.sourcePath, job.jobType, job.status, job.errorMessage || '', job.totalFiles, job.importedFiles, ts]
    );
    return { ...job, id, createdAt: ts };
  }

  listImportJobs(limit = 100): ImportJobRecord[] {
    return this.queryAll<Record<string, unknown>>('SELECT * FROM import_jobs ORDER BY created_at DESC LIMIT ?', [limit]).map(
      (r) => ({
        id: String(r.id),
        sourcePath: String(r.source_path),
        jobType: (String(r.job_type) as 'files' | 'folder' | 'scan') || 'files',
        status: (String(r.status) as 'completed' | 'failed' | 'canceled') || 'completed',
        errorMessage: String(r.error_message || ''),
        totalFiles: Number(r.total_files || 0),
        importedFiles: Number(r.imported_files || 0),
        createdAt: String(r.created_at)
      })
    );
  }

  clearImportJobs(): void {
    this.run('DELETE FROM import_jobs');
  }

  /* Settings */
  getSettings(): AppSettings {
    const rows = this.queryAll<{ value_json: string }>('SELECT value_json FROM app_settings WHERE key = ?', ['settings']);
    if (!rows[0]) return structuredClone(DEFAULT_SETTINGS);
    try {
      const parsed = JSON.parse(rows[0].value_json);
      const audio = { ...DEFAULT_SETTINGS.audio, ...(parsed.audio || {}) };
      if (!Array.isArray(audio.bands) || audio.bands.length !== 10) {
        audio.bands = [...DEFAULT_SETTINGS.audio.bands];
      }
      if (!Array.isArray(audio.customPresets)) {
        audio.customPresets = [];
      }
      const library = { ...DEFAULT_SETTINGS.library, ...(parsed.library || {}) };
      if (!Array.isArray(library.supportedExtensions)) {
        library.supportedExtensions = [...DEFAULT_SETTINGS.library.supportedExtensions];
      }
      if (!Array.isArray(library.excludedFolderKeywords)) {
        library.excludedFolderKeywords = [...DEFAULT_SETTINGS.library.excludedFolderKeywords];
      }
      return {
        general: { ...DEFAULT_SETTINGS.general, ...(parsed.general || {}) },
        playback: { ...DEFAULT_SETTINGS.playback, ...(parsed.playback || {}) },
        subtitles: { ...DEFAULT_SETTINGS.subtitles, ...(parsed.subtitles || {}) },
        audio,
        interface: { ...DEFAULT_SETTINGS.interface, ...(parsed.interface || {}) },
        hardware: { ...DEFAULT_SETTINGS.hardware, ...(parsed.hardware || {}) },
        library,
        shortcuts: { ...DEFAULT_SETTINGS.shortcuts, ...(parsed.shortcuts || {}) }
      };
    } catch {
      return structuredClone(DEFAULT_SETTINGS);
    }
  }

  saveSettings(settings: AppSettings): AppSettings {
    this.run('INSERT OR REPLACE INTO app_settings (key, value_json) VALUES (?, ?)', ['settings', JSON.stringify(settings)]);
    this.flushSync();
    return settings;
  }

  resetSettings(): AppSettings {
    const fresh = structuredClone(DEFAULT_SETTINGS);
    return this.saveSettings(fresh);
  }
}
