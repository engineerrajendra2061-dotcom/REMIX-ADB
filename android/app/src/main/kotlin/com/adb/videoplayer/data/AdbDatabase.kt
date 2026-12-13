package com.adb.videoplayer.data

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import com.adb.videoplayer.model.CustomEqPreset
import com.adb.videoplayer.model.CustomizationSettings
import com.adb.videoplayer.model.DuplicateGroup
import com.adb.videoplayer.model.ImportJobRecord
import com.adb.videoplayer.model.MediaItem
import com.adb.videoplayer.model.PlaybackHistoryItem
import com.adb.videoplayer.model.Playlist
import com.adb.videoplayer.model.PlaylistEntry
import com.adb.videoplayer.model.PlaylistFolder
import com.adb.videoplayer.model.SavedQueue
import com.adb.videoplayer.model.VideoBookmark
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.util.UUID

@Serializable
data class FullBackupBundle(
  val version: Int = 2,
  val exportedAtMs: Long = System.currentTimeMillis(),
  val settings: CustomizationSettings,
  val playlists: List<Playlist>,
  val folders: List<PlaylistFolder>,
  val entries: List<PlaylistEntry>,
  val savedQueues: List<SavedQueue>,
  val customEqPresets: List<CustomEqPreset>
)

class AdbDatabase(context: Context) : SQLiteOpenHelper(context, DB_NAME, null, DB_VERSION) {
  companion object {
    private const val DB_NAME = "adb_video_player_v2.db"
    private const val DB_VERSION = 2

    val json = Json {
      ignoreUnknownKeys = true
      encodeDefaults = true
      prettyPrint = true
    }

    private fun newId(prefix: String): String =
      "${prefix}_${UUID.randomUUID().toString().replace("-", "").take(14)}"
  }

  override fun onConfigure(db: SQLiteDatabase) {
    super.onConfigure(db)
    db.setForeignKeyConstraintsEnabled(true)
  }

  override fun onCreate(db: SQLiteDatabase) {
    db.execSQL(
      """
      CREATE TABLE IF NOT EXISTS playlists (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        color_hex TEXT NOT NULL DEFAULT '#E50914',
        created_at_ms INTEGER NOT NULL,
        updated_at_ms INTEGER NOT NULL
      )
      """.trimIndent()
    )
    db.execSQL(
      """
      CREATE TABLE IF NOT EXISTS playlist_folders (
        id TEXT PRIMARY KEY,
        playlist_id TEXT NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
        parent_folder_id TEXT REFERENCES playlist_folders(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0
      )
      """.trimIndent()
    )
    db.execSQL(
      """
      CREATE TABLE IF NOT EXISTS media_items (
        id TEXT PRIMARY KEY,
        uri_string TEXT NOT NULL UNIQUE,
        file_path TEXT NOT NULL DEFAULT '',
        file_name TEXT NOT NULL,
        folder_path TEXT NOT NULL DEFAULT '',
        size_bytes INTEGER NOT NULL DEFAULT 0,
        duration_ms INTEGER NOT NULL DEFAULT 0,
        width INTEGER NOT NULL DEFAULT 0,
        height INTEGER NOT NULL DEFAULT 0,
        bitrate INTEGER NOT NULL DEFAULT 0,
        mime_type TEXT NOT NULL DEFAULT 'video/mp4',
        date_added_ms INTEGER NOT NULL,
        is_favorite INTEGER NOT NULL DEFAULT 0,
        last_position_ms INTEGER NOT NULL DEFAULT 0,
        play_count INTEGER NOT NULL DEFAULT 0,
        last_played_at_ms INTEGER,
        media_store_id INTEGER NOT NULL DEFAULT -1
      )
      """.trimIndent()
    )
    db.execSQL(
      """
      CREATE TABLE IF NOT EXISTS playlist_entries (
        id TEXT PRIMARY KEY,
        playlist_id TEXT NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
        folder_id TEXT REFERENCES playlist_folders(id) ON DELETE CASCADE,
        media_id TEXT NOT NULL REFERENCES media_items(id) ON DELETE CASCADE,
        sort_order INTEGER NOT NULL DEFAULT 0,
        added_at_ms INTEGER NOT NULL
      )
      """.trimIndent()
    )
    db.execSQL(
      """
      CREATE TABLE IF NOT EXISTS playback_history (
        id TEXT PRIMARY KEY,
        media_id TEXT NOT NULL REFERENCES media_items(id) ON DELETE CASCADE,
        playlist_id TEXT,
        played_at_ms INTEGER NOT NULL,
        position_ms INTEGER NOT NULL DEFAULT 0,
        duration_ms INTEGER NOT NULL DEFAULT 0
      )
      """.trimIndent()
    )
    db.execSQL(
      """
      CREATE TABLE IF NOT EXISTS saved_queues (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        media_ids_json TEXT NOT NULL DEFAULT '[]',
        created_at_ms INTEGER NOT NULL
      )
      """.trimIndent()
    )
    db.execSQL(
      """
      CREATE TABLE IF NOT EXISTS import_jobs (
        id TEXT PRIMARY KEY,
        source_label TEXT NOT NULL,
        job_type TEXT NOT NULL,
        status TEXT NOT NULL,
        total_files INTEGER NOT NULL,
        imported_files INTEGER NOT NULL,
        failed_count INTEGER NOT NULL,
        error_message TEXT NOT NULL DEFAULT '',
        created_at_ms INTEGER NOT NULL
      )
      """.trimIndent()
    )
    db.execSQL(
      """
      CREATE TABLE IF NOT EXISTS bookmarks (
        id TEXT PRIMARY KEY,
        media_id TEXT NOT NULL REFERENCES media_items(id) ON DELETE CASCADE,
        position_ms INTEGER NOT NULL,
        label TEXT NOT NULL,
        created_at_ms INTEGER NOT NULL
      )
      """.trimIndent()
    )
    db.execSQL(
      """
      CREATE TABLE IF NOT EXISTS custom_eq_presets (
        name TEXT PRIMARY KEY,
        preset_json TEXT NOT NULL
      )
      """.trimIndent()
    )
    db.execSQL(
      """
      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL
      )
      """.trimIndent()
    )

    ensureDefaultPlaylist(db)
  }

  override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
    onCreate(db)
  }

  private fun ensureDefaultPlaylist(db: SQLiteDatabase) {
    db.rawQuery("SELECT COUNT(*) FROM playlists", null).use { c ->
      if (c.moveToFirst() && c.getInt(0) == 0) {
        val now = System.currentTimeMillis()
        val cv = ContentValues().apply {
          put("id", newId("pl"))
          put("name", "Main Queue")
          put("description", "Default playlist for quick playback")
          put("color_hex", "#E50914")
          put("created_at_ms", now)
          put("updated_at_ms", now)
        }
        db.insert("playlists", null, cv)
      }
    }
  }

  /* Media Library */
  fun upsertMediaItems(items: List<MediaItem>) {
    if (items.isEmpty()) return
    val db = writableDatabase
    db.beginTransaction()
    try {
      for (item in items) {
        val existingId = db.rawQuery(
          "SELECT id, is_favorite, last_position_ms, play_count, last_played_at_ms FROM media_items WHERE uri_string = ?",
          arrayOf(item.uriString)
        ).use { c ->
          if (c.moveToFirst()) c.getString(0) else null
        }

        if (existingId != null) {
          val cv = ContentValues().apply {
            put("file_path", item.filePath)
            put("file_name", item.fileName)
            put("folder_path", item.folderPath)
            put("size_bytes", item.sizeBytes)
            if (item.durationMs > 0L) put("duration_ms", item.durationMs)
            if (item.width > 0) put("width", item.width)
            if (item.height > 0) put("height", item.height)
            if (item.bitrate > 0) put("bitrate", item.bitrate)
            put("mime_type", item.mimeType)
            put("media_store_id", item.mediaStoreId)
          }
          db.update("media_items", cv, "id = ?", arrayOf(existingId))
        } else {
          val cv = ContentValues().apply {
            put("id", item.id.ifBlank { newId("med") })
            put("uri_string", item.uriString)
            put("file_path", item.filePath)
            put("file_name", item.fileName)
            put("folder_path", item.folderPath)
            put("size_bytes", item.sizeBytes)
            put("duration_ms", item.durationMs)
            put("width", item.width)
            put("height", item.height)
            put("bitrate", item.bitrate)
            put("mime_type", item.mimeType)
            put("date_added_ms", item.dateAddedMs)
            put("is_favorite", if (item.isFavorite) 1 else 0)
            put("last_position_ms", item.lastPositionMs)
            put("play_count", item.playCount)
            if (item.lastPlayedAtMs != null) put("last_played_at_ms", item.lastPlayedAtMs) else putNull("last_played_at_ms")
            put("media_store_id", item.mediaStoreId)
          }
          db.insert("media_items", null, cv)
        }
      }
      db.setTransactionSuccessful()
    } finally {
      db.endTransaction()
    }
  }

  fun listAllMedia(): List<MediaItem> {
    val result = mutableListOf<MediaItem>()
    readableDatabase.rawQuery("SELECT * FROM media_items ORDER BY date_added_ms DESC", null).use { c ->
      while (c.moveToNext()) {
        val lpIdx = c.getColumnIndexOrThrow("last_played_at_ms")
        result += MediaItem(
          id = c.getString(c.getColumnIndexOrThrow("id")),
          uriString = c.getString(c.getColumnIndexOrThrow("uri_string")),
          filePath = c.getString(c.getColumnIndexOrThrow("file_path")),
          fileName = c.getString(c.getColumnIndexOrThrow("file_name")),
          folderPath = c.getString(c.getColumnIndexOrThrow("folder_path")),
          sizeBytes = c.getLong(c.getColumnIndexOrThrow("size_bytes")),
          durationMs = c.getLong(c.getColumnIndexOrThrow("duration_ms")),
          width = c.getInt(c.getColumnIndexOrThrow("width")),
          height = c.getInt(c.getColumnIndexOrThrow("height")),
          bitrate = c.getInt(c.getColumnIndexOrThrow("bitrate")),
          mimeType = c.getString(c.getColumnIndexOrThrow("mime_type")),
          dateAddedMs = c.getLong(c.getColumnIndexOrThrow("date_added_ms")),
          isFavorite = c.getInt(c.getColumnIndexOrThrow("is_favorite")) == 1,
          lastPositionMs = c.getLong(c.getColumnIndexOrThrow("last_position_ms")),
          playCount = c.getInt(c.getColumnIndexOrThrow("play_count")),
          lastPlayedAtMs = if (c.isNull(lpIdx)) null else c.getLong(lpIdx),
          mediaStoreId = c.getLong(c.getColumnIndexOrThrow("media_store_id"))
        )
      }
    }
    return result
  }

  fun deleteMediaByIds(mediaIds: List<String>) {
    if (mediaIds.isEmpty()) return
    val db = writableDatabase
    db.beginTransaction()
    try {
      for (id in mediaIds) {
        db.delete("media_items", "id = ?", arrayOf(id))
      }
      // Remove deleted media IDs from saved queues too
      val idSet = mediaIds.toSet()
      val queues = listSavedQueues()
      for (sq in queues) {
        val filtered = sq.mediaIds.filterNot { it in idSet }
        if (filtered.size != sq.mediaIds.size) {
          val cv = ContentValues().apply { put("media_ids_json", json.encodeToString(filtered)) }
          db.update("saved_queues", cv, "id = ?", arrayOf(sq.id))
        }
      }
      db.setTransactionSuccessful()
    } finally {
      db.endTransaction()
    }
  }

  fun toggleFavorite(mediaId: String): Boolean {
    val db = writableDatabase
    val current = db.rawQuery("SELECT is_favorite FROM media_items WHERE id = ?", arrayOf(mediaId)).use { c ->
      if (c.moveToFirst()) c.getInt(0) == 1 else false
    }
    val next = !current
    val cv = ContentValues().apply { put("is_favorite", if (next) 1 else 0) }
    db.update("media_items", cv, "id = ?", arrayOf(mediaId))
    return next
  }

  fun savePlaybackProgress(mediaId: String, positionMs: Long, durationMs: Long, recordHistory: Boolean, playlistId: String?) {
    val db = writableDatabase
    val now = System.currentTimeMillis()
    db.beginTransaction()
    try {
      val cv = ContentValues().apply {
        put("last_position_ms", positionMs.coerceAtLeast(0L))
        if (durationMs > 0L) put("duration_ms", durationMs)
        if (recordHistory) put("last_played_at_ms", now)
      }
      db.update("media_items", cv, "id = ?", arrayOf(mediaId))
      if (recordHistory) {
        db.execSQL("UPDATE media_items SET play_count = play_count + 1 WHERE id = ?", arrayOf(mediaId))
        val hcv = ContentValues().apply {
          put("id", newId("hist"))
          put("media_id", mediaId)
          if (playlistId != null) put("playlist_id", playlistId) else putNull("playlist_id")
          put("played_at_ms", now)
          put("position_ms", positionMs)
          put("duration_ms", durationMs)
        }
        db.insert("playback_history", null, hcv)
      }
      db.setTransactionSuccessful()
    } finally {
      db.endTransaction()
    }
  }

  fun listHistory(limit: Int = 100): List<PlaybackHistoryItem> {
    val list = mutableListOf<PlaybackHistoryItem>()
    readableDatabase.rawQuery(
      "SELECT * FROM playback_history ORDER BY played_at_ms DESC LIMIT ?",
      arrayOf(limit.toString())
    ).use { c ->
      while (c.moveToNext()) {
        val plIdx = c.getColumnIndexOrThrow("playlist_id")
        list += PlaybackHistoryItem(
          id = c.getString(c.getColumnIndexOrThrow("id")),
          mediaId = c.getString(c.getColumnIndexOrThrow("media_id")),
          playlistId = if (c.isNull(plIdx)) null else c.getString(plIdx),
          playedAtMs = c.getLong(c.getColumnIndexOrThrow("played_at_ms")),
          positionMs = c.getLong(c.getColumnIndexOrThrow("position_ms")),
          durationMs = c.getLong(c.getColumnIndexOrThrow("duration_ms"))
        )
      }
    }
    return list
  }

  fun removeHistoryItem(historyId: String) {
    writableDatabase.delete("playback_history", "id = ?", arrayOf(historyId))
  }

  fun clearHistory() {
    writableDatabase.delete("playback_history", null, null)
  }

  /* Playlists & Folders */
  fun listPlaylists(): List<Playlist> {
    ensureDefaultPlaylist(writableDatabase)
    val list = mutableListOf<Playlist>()
    readableDatabase.rawQuery("SELECT * FROM playlists ORDER BY created_at_ms ASC", null).use { c ->
      while (c.moveToNext()) {
        list += Playlist(
          id = c.getString(c.getColumnIndexOrThrow("id")),
          name = c.getString(c.getColumnIndexOrThrow("name")),
          description = c.getString(c.getColumnIndexOrThrow("description")),
          colorHex = c.getString(c.getColumnIndexOrThrow("color_hex")),
          createdAtMs = c.getLong(c.getColumnIndexOrThrow("created_at_ms")),
          updatedAtMs = c.getLong(c.getColumnIndexOrThrow("updated_at_ms"))
        )
      }
    }
    return list
  }

  fun createPlaylist(name: String, description: String, colorHex: String): Playlist {
    val now = System.currentTimeMillis()
    val pl = Playlist(newId("pl"), name.trim().ifBlank { "Untitled Playlist" }, description.trim(), colorHex, now, now)
    val cv = ContentValues().apply {
      put("id", pl.id)
      put("name", pl.name)
      put("description", pl.description)
      put("color_hex", pl.colorHex)
      put("created_at_ms", pl.createdAtMs)
      put("updated_at_ms", pl.updatedAtMs)
    }
    writableDatabase.insert("playlists", null, cv)
    return pl
  }

  fun updatePlaylist(id: String, name: String, description: String, colorHex: String) {
    val cv = ContentValues().apply {
      put("name", name.trim().ifBlank { "Playlist" })
      put("description", description.trim())
      put("color_hex", colorHex)
      put("updated_at_ms", System.currentTimeMillis())
    }
    writableDatabase.update("playlists", cv, "id = ?", arrayOf(id))
  }

  fun deletePlaylist(id: String) {
    writableDatabase.delete("playlists", "id = ?", arrayOf(id))
    ensureDefaultPlaylist(writableDatabase)
  }

  fun listFolders(playlistId: String): List<PlaylistFolder> {
    val list = mutableListOf<PlaylistFolder>()
    readableDatabase.rawQuery(
      "SELECT * FROM playlist_folders WHERE playlist_id = ? ORDER BY sort_order ASC",
      arrayOf(playlistId)
    ).use { c ->
      while (c.moveToNext()) {
        val pIdx = c.getColumnIndexOrThrow("parent_folder_id")
        list += PlaylistFolder(
          id = c.getString(c.getColumnIndexOrThrow("id")),
          playlistId = c.getString(c.getColumnIndexOrThrow("playlist_id")),
          parentFolderId = if (c.isNull(pIdx)) null else c.getString(pIdx),
          name = c.getString(c.getColumnIndexOrThrow("name")),
          sortOrder = c.getInt(c.getColumnIndexOrThrow("sort_order"))
        )
      }
    }
    return list
  }

  fun createFolder(playlistId: String, parentFolderId: String?, name: String): PlaylistFolder {
    val f = PlaylistFolder(newId("fld"), playlistId, parentFolderId, name.trim().ifBlank { "New Folder" }, 0)
    val cv = ContentValues().apply {
      put("id", f.id)
      put("playlist_id", f.playlistId)
      if (parentFolderId != null) put("parent_folder_id", parentFolderId) else putNull("parent_folder_id")
      put("name", f.name)
      put("sort_order", f.sortOrder)
    }
    writableDatabase.insert("playlist_folders", null, cv)
    return f
  }

  fun renameFolder(folderId: String, name: String) {
    val cv = ContentValues().apply { put("name", name.trim().ifBlank { "Folder" }) }
    writableDatabase.update("playlist_folders", cv, "id = ?", arrayOf(folderId))
  }

  fun deleteFolder(folderId: String) {
    writableDatabase.delete("playlist_folders", "id = ?", arrayOf(folderId))
  }

  fun listAllEntries(): List<PlaylistEntry> {
    val list = mutableListOf<PlaylistEntry>()
    readableDatabase.rawQuery("SELECT * FROM playlist_entries ORDER BY sort_order ASC, added_at_ms ASC", null).use { c ->
      while (c.moveToNext()) {
        val fIdx = c.getColumnIndexOrThrow("folder_id")
        list += PlaylistEntry(
          id = c.getString(c.getColumnIndexOrThrow("id")),
          playlistId = c.getString(c.getColumnIndexOrThrow("playlist_id")),
          folderId = if (c.isNull(fIdx)) null else c.getString(fIdx),
          mediaId = c.getString(c.getColumnIndexOrThrow("media_id")),
          sortOrder = c.getInt(c.getColumnIndexOrThrow("sort_order")),
          addedAtMs = c.getLong(c.getColumnIndexOrThrow("added_at_ms"))
        )
      }
    }
    return list
  }

  fun addEntriesToPlaylist(playlistId: String, folderId: String?, mediaIds: List<String>) {
    if (mediaIds.isEmpty()) return
    val db = writableDatabase
    val now = System.currentTimeMillis()
    var nextOrder = db.rawQuery(
      "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM playlist_entries WHERE playlist_id = ?",
      arrayOf(playlistId)
    ).use { c -> if (c.moveToFirst()) c.getInt(0) else 0 }

    db.beginTransaction()
    try {
      for (mid in mediaIds) {
        val cv = ContentValues().apply {
          put("id", newId("ent"))
          put("playlist_id", playlistId)
          if (folderId != null) put("folder_id", folderId) else putNull("folder_id")
          put("media_id", mid)
          put("sort_order", nextOrder++)
          put("added_at_ms", now)
        }
        db.insert("playlist_entries", null, cv)
      }
      db.setTransactionSuccessful()
    } finally {
      db.endTransaction()
    }
  }

  fun removeEntries(entryIds: List<String>) {
    if (entryIds.isEmpty()) return
    val db = writableDatabase
    db.beginTransaction()
    try {
      for (eid in entryIds) {
        db.delete("playlist_entries", "id = ?", arrayOf(eid))
      }
      db.setTransactionSuccessful()
    } finally {
      db.endTransaction()
    }
  }

  fun clearPlaylistEntries(playlistId: String) {
    writableDatabase.delete("playlist_entries", "playlist_id = ?", arrayOf(playlistId))
  }

  fun moveOrCopyEntry(entryId: String, targetPlaylistId: String, targetFolderId: String?, isCopy: Boolean) {
    val db = writableDatabase
    val existing = db.rawQuery("SELECT media_id FROM playlist_entries WHERE id = ?", arrayOf(entryId)).use { c ->
      if (c.moveToFirst()) c.getString(0) else null
    } ?: return
    if (isCopy) {
      addEntriesToPlaylist(targetPlaylistId, targetFolderId, listOf(existing))
    } else {
      val cv = ContentValues().apply {
        put("playlist_id", targetPlaylistId)
        if (targetFolderId != null) put("folder_id", targetFolderId) else putNull("folder_id")
      }
      db.update("playlist_entries", cv, "id = ?", arrayOf(entryId))
    }
  }

  fun swapEntryOrder(entryA: PlaylistEntry, entryB: PlaylistEntry) {
    val db = writableDatabase
    db.beginTransaction()
    try {
      val cvA = ContentValues().apply { put("sort_order", entryB.sortOrder) }
      val cvB = ContentValues().apply { put("sort_order", entryA.sortOrder) }
      db.update("playlist_entries", cvA, "id = ?", arrayOf(entryA.id))
      db.update("playlist_entries", cvB, "id = ?", arrayOf(entryB.id))
      db.setTransactionSuccessful()
    } finally {
      db.endTransaction()
    }
  }

  /* Saved Queues & Import Jobs & Bookmarks */
  fun listSavedQueues(): List<SavedQueue> {
    val list = mutableListOf<SavedQueue>()
    readableDatabase.rawQuery("SELECT * FROM saved_queues ORDER BY created_at_ms DESC", null).use { c ->
      while (c.moveToNext()) {
        val rawIds = c.getString(c.getColumnIndexOrThrow("media_ids_json"))
        val ids = try {
          json.decodeFromString<List<String>>(rawIds)
        } catch (_: Exception) {
          emptyList()
        }
        list += SavedQueue(
          id = c.getString(c.getColumnIndexOrThrow("id")),
          name = c.getString(c.getColumnIndexOrThrow("name")),
          mediaIds = ids,
          createdAtMs = c.getLong(c.getColumnIndexOrThrow("created_at_ms"))
        )
      }
    }
    return list
  }

  fun saveQueueSnapshot(name: String, mediaIds: List<String>): SavedQueue {
    val sq = SavedQueue(newId("sq"), name.trim().ifBlank { "Saved Queue" }, mediaIds, System.currentTimeMillis())
    val cv = ContentValues().apply {
      put("id", sq.id)
      put("name", sq.name)
      put("media_ids_json", json.encodeToString(sq.mediaIds))
      put("created_at_ms", sq.createdAtMs)
    }
    writableDatabase.insert("saved_queues", null, cv)
    return sq
  }

  fun deleteSavedQueue(id: String) {
    writableDatabase.delete("saved_queues", "id = ?", arrayOf(id))
  }

  fun recordImportJob(sourceLabel: String, jobType: String, status: String, total: Int, imported: Int, failed: Int, errorMsg: String) {
    val cv = ContentValues().apply {
      put("id", newId("imp"))
      put("source_label", sourceLabel)
      put("job_type", jobType)
      put("status", status)
      put("total_files", total)
      put("imported_files", imported)
      put("failed_count", failed)
      put("error_message", errorMsg)
      put("created_at_ms", System.currentTimeMillis())
    }
    writableDatabase.insert("import_jobs", null, cv)
  }

  fun listImportJobs(limit: Int = 80): List<ImportJobRecord> {
    val list = mutableListOf<ImportJobRecord>()
    readableDatabase.rawQuery("SELECT * FROM import_jobs ORDER BY created_at_ms DESC LIMIT ?", arrayOf(limit.toString())).use { c ->
      while (c.moveToNext()) {
        list += ImportJobRecord(
          id = c.getString(c.getColumnIndexOrThrow("id")),
          sourceLabel = c.getString(c.getColumnIndexOrThrow("source_label")),
          jobType = c.getString(c.getColumnIndexOrThrow("job_type")),
          status = c.getString(c.getColumnIndexOrThrow("status")),
          totalFiles = c.getInt(c.getColumnIndexOrThrow("total_files")),
          importedFiles = c.getInt(c.getColumnIndexOrThrow("imported_files")),
          failedCount = c.getInt(c.getColumnIndexOrThrow("failed_count")),
          errorMessage = c.getString(c.getColumnIndexOrThrow("error_message")),
          createdAtMs = c.getLong(c.getColumnIndexOrThrow("created_at_ms"))
        )
      }
    }
    return list
  }

  fun clearImportJobs() {
    writableDatabase.delete("import_jobs", null, null)
  }

  fun listBookmarks(mediaId: String): List<VideoBookmark> {
    val list = mutableListOf<VideoBookmark>()
    readableDatabase.rawQuery("SELECT * FROM bookmarks WHERE media_id = ? ORDER BY position_ms ASC", arrayOf(mediaId)).use { c ->
      while (c.moveToNext()) {
        list += VideoBookmark(
          id = c.getString(c.getColumnIndexOrThrow("id")),
          mediaId = c.getString(c.getColumnIndexOrThrow("media_id")),
          positionMs = c.getLong(c.getColumnIndexOrThrow("position_ms")),
          label = c.getString(c.getColumnIndexOrThrow("label")),
          createdAtMs = c.getLong(c.getColumnIndexOrThrow("created_at_ms"))
        )
      }
    }
    return list
  }

  fun addBookmark(mediaId: String, positionMs: Long, label: String): VideoBookmark {
    val bm = VideoBookmark(newId("bm"), mediaId, positionMs, label, System.currentTimeMillis())
    val cv = ContentValues().apply {
      put("id", bm.id)
      put("media_id", bm.mediaId)
      put("position_ms", bm.positionMs)
      put("label", bm.label)
      put("created_at_ms", bm.createdAtMs)
    }
    writableDatabase.insert("bookmarks", null, cv)
    return bm
  }

  fun deleteBookmark(id: String) {
    writableDatabase.delete("bookmarks", "id = ?", arrayOf(id))
  }

  /* Custom Equalizer Presets */
  fun listCustomEqPresets(): List<CustomEqPreset> {
    val list = mutableListOf<CustomEqPreset>()
    readableDatabase.rawQuery("SELECT preset_json FROM custom_eq_presets ORDER BY name ASC", null).use { c ->
      while (c.moveToNext()) {
        try {
          list += json.decodeFromString<CustomEqPreset>(c.getString(0))
        } catch (_: Exception) {
        }
      }
    }
    return list
  }

  fun saveCustomEqPreset(preset: CustomEqPreset) {
    val cv = ContentValues().apply {
      put("name", preset.name)
      put("preset_json", json.encodeToString(preset))
    }
    writableDatabase.insertWithOnConflict("custom_eq_presets", null, cv, SQLiteDatabase.CONFLICT_REPLACE)
  }

  fun deleteCustomEqPreset(name: String) {
    writableDatabase.delete("custom_eq_presets", "name = ?", arrayOf(name))
  }

  /* Settings */
  fun loadSettings(): CustomizationSettings {
    readableDatabase.rawQuery("SELECT value_json FROM app_settings WHERE key = 'main'", null).use { c ->
      if (c.moveToFirst()) {
        return try {
          json.decodeFromString<CustomizationSettings>(c.getString(0))
        } catch (_: Exception) {
          CustomizationSettings()
        }
      }
    }
    return CustomizationSettings()
  }

  fun saveSettings(settings: CustomizationSettings) {
    val cv = ContentValues().apply {
      put("key", "main")
      put("value_json", json.encodeToString(settings))
    }
    writableDatabase.insertWithOnConflict("app_settings", null, cv, SQLiteDatabase.CONFLICT_REPLACE)
  }

  fun findDuplicates(allMedia: List<MediaItem>): List<DuplicateGroup> {
    val groups = mutableListOf<DuplicateGroup>()
    val bySizeDur = allMedia
      .filter { it.sizeBytes > 0L }
      .groupBy { "${it.sizeBytes}_${it.durationMs / 1000L}" }
    for ((k, items) in bySizeDur) {
      if (items.size > 1) {
        groups += DuplicateGroup("sd_$k", "Identical file size & duration (${items.size} copies)", items)
      }
    }
    val seenIds = groups.flatMap { it.items }.map { it.id }.toSet()
    val byName = allMedia
      .filter { it.id !in seenIds }
      .groupBy { it.fileName.lowercase().trim() }
    for ((k, items) in byName) {
      if (items.size > 1) {
        groups += DuplicateGroup("fn_$k", "Same filename \"${items.first().fileName}\" (${items.size} copies)", items)
      }
    }
    return groups
  }

  fun exportFullBackupJson(): String {
    val folders = mutableListOf<PlaylistFolder>()
    for (pl in listPlaylists()) {
      folders += listFolders(pl.id)
    }
    return json.encodeToString(
      FullBackupBundle(
        settings = loadSettings(),
        playlists = listPlaylists(),
        folders = folders,
        entries = listAllEntries(),
        savedQueues = listSavedQueues(),
        customEqPresets = listCustomEqPresets()
      )
    )
  }

  fun importFullBackupJson(rawJson: String): CustomizationSettings? {
    return try {
      val bundle = json.decodeFromString<FullBackupBundle>(rawJson)
      saveSettings(bundle.settings)
      val db = writableDatabase
      db.beginTransaction()
      try {
        for (p in bundle.playlists) {
          val cv = ContentValues().apply {
            put("id", p.id)
            put("name", p.name)
            put("description", p.description)
            put("color_hex", p.colorHex)
            put("created_at_ms", p.createdAtMs)
            put("updated_at_ms", p.updatedAtMs)
          }
          db.insertWithOnConflict("playlists", null, cv, SQLiteDatabase.CONFLICT_REPLACE)
        }
        for (f in bundle.folders) {
          val cv = ContentValues().apply {
            put("id", f.id)
            put("playlist_id", f.playlistId)
            if (f.parentFolderId != null) put("parent_folder_id", f.parentFolderId) else putNull("parent_folder_id")
            put("name", f.name)
            put("sort_order", f.sortOrder)
          }
          db.insertWithOnConflict("playlist_folders", null, cv, SQLiteDatabase.CONFLICT_REPLACE)
        }
        for (preset in bundle.customEqPresets) {
          saveCustomEqPreset(preset)
        }
        for (sq in bundle.savedQueues) {
          val cv = ContentValues().apply {
            put("id", sq.id)
            put("name", sq.name)
            put("media_ids_json", json.encodeToString(sq.mediaIds))
            put("created_at_ms", sq.createdAtMs)
          }
          db.insertWithOnConflict("saved_queues", null, cv, SQLiteDatabase.CONFLICT_REPLACE)
        }
        db.setTransactionSuccessful()
      } finally {
        db.endTransaction()
      }
      bundle.settings
    } catch (_: Exception) {
      null
    }
  }
}
