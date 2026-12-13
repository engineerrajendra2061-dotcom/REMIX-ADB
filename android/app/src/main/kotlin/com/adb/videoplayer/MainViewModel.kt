package com.adb.videoplayer

import android.app.Application
import android.content.IntentSender
import android.net.Uri
import android.view.TextureView
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.adb.videoplayer.data.AdbDatabase
import com.adb.videoplayer.data.DeviceMediaRepository
import com.adb.videoplayer.data.StorageDeleteResult
import com.adb.videoplayer.model.AppTab
import com.adb.videoplayer.model.CustomEqPreset
import com.adb.videoplayer.model.CustomizationSettings
import com.adb.videoplayer.model.DuplicateGroup
import com.adb.videoplayer.model.ImportJobRecord
import com.adb.videoplayer.model.MediaItem
import com.adb.videoplayer.model.PlaybackHistoryItem
import com.adb.videoplayer.model.Playlist
import com.adb.videoplayer.model.PlaylistEntry
import com.adb.videoplayer.model.PlaylistFolder
import com.adb.videoplayer.model.RepeatMode
import com.adb.videoplayer.model.SavedQueue
import com.adb.videoplayer.model.TrackOption
import com.adb.videoplayer.model.VideoAdjustments
import com.adb.videoplayer.model.VideoBookmark
import com.adb.videoplayer.player.BuiltInEqPresets
import com.adb.videoplayer.player.PlaybackController
import com.adb.videoplayer.player.PlaybackUiState
import com.adb.videoplayer.ui.theme.BuiltInThemePresets
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class DeletePromptState(
  val items: List<MediaItem>,
  val playlistEntryIds: List<String> = emptyList(),
  val queueIndices: List<Int> = emptyList(),
  val sourceContextLabel: String = "Media Library"
)

data class AppUiState(
  val activeTab: AppTab = AppTab.LIBRARY,
  val isFullscreen: Boolean = false,
  val isScanning: Boolean = false,
  val hasStoragePermission: Boolean = false,
  val allMedia: List<MediaItem> = emptyList(),
  val playlists: List<Playlist> = emptyList(),
  val activePlaylistId: String? = null,
  val activeFolderId: String? = null,
  val folders: List<PlaylistFolder> = emptyList(),
  val allEntries: List<PlaylistEntry> = emptyList(),
  val queue: List<MediaItem> = emptyList(),
  val savedQueues: List<SavedQueue> = emptyList(),
  val history: List<PlaybackHistoryItem> = emptyList(),
  val importJobs: List<ImportJobRecord> = emptyList(),
  val duplicateGroups: List<DuplicateGroup> = emptyList(),
  val bookmarks: List<VideoBookmark> = emptyList(),
  val customEqPresets: List<CustomEqPreset> = emptyList(),
  val settings: CustomizationSettings = CustomizationSettings(),
  val videoAdjustments: VideoAdjustments = VideoAdjustments(),
  val zoomScale: Float = 1.0f,
  val deletePrompt: DeletePromptState? = null,
  val snackbarMessage: String? = null,
  val pendingDeviceDeleteIds: List<String> = emptyList()
)

class MainViewModel(app: Application) : AndroidViewModel(app) {
  val db = AdbDatabase(app)
  val repo = DeviceMediaRepository(app)

  private val _uiState = MutableStateFlow(AppUiState())
  val uiState: StateFlow<AppUiState> = _uiState.asStateFlow()

  private val _pendingDeleteIntent = MutableStateFlow<IntentSender?>(null)
  val pendingDeleteIntent: StateFlow<IntentSender?> = _pendingDeleteIntent.asStateFlow()

  val playback = PlaybackController(
    context = app,
    scope = viewModelScope,
    settingsProvider = { _uiState.value.settings },
    onSaveProgress = { mediaId, posMs, durMs, recordHist, plId ->
      db.savePlaybackProgress(mediaId, posMs, durMs, recordHist, plId)
      if (recordHist) {
        refreshHistoryAndLibrary()
      }
    },
    onMediaEnded = { handleMediaEnded() }
  )

  val playbackState: StateFlow<PlaybackUiState> = playback.state

  init {
    val savedSettings = db.loadSettings()
    val playlists = db.listPlaylists()
    val firstPl = playlists.firstOrNull()?.id
    _uiState.update {
      it.copy(
        settings = savedSettings,
        activeTab = savedSettings.defaultStartTab,
        playlists = playlists,
        activePlaylistId = firstPl
      )
    }
    reloadEverythingFromDb()
  }

  fun attachVideoTexture(tv: TextureView?) {
    playback.attachTextureView(tv)
  }

  fun selectTab(tab: AppTab) {
    _uiState.update { it.copy(activeTab = tab) }
  }

  fun setFullscreen(enabled: Boolean) {
    _uiState.update { it.copy(isFullscreen = enabled) }
  }

  fun setHasStoragePermission(granted: Boolean) {
    val prev = _uiState.value.hasStoragePermission
    _uiState.update { it.copy(hasStoragePermission = granted) }
    if (granted && (!prev || _uiState.value.allMedia.isEmpty()) && _uiState.value.settings.autoScanOnLaunch) {
      scanDeviceStorage()
    }
  }

  fun clearSnackbar() {
    _uiState.update { it.copy(snackbarMessage = null) }
  }

  fun showMessage(msg: String) {
    _uiState.update { it.copy(snackbarMessage = msg) }
  }

  private fun reloadEverythingFromDb() {
    val allMedia = db.listAllMedia()
    val playlists = db.listPlaylists()
    val currentPl = _uiState.value.activePlaylistId?.takeIf { id -> playlists.any { it.id == id } } ?: playlists.firstOrNull()?.id
    val folders = if (currentPl != null) db.listFolders(currentPl) else emptyList()
    val entries = db.listAllEntries()
    val savedQueues = db.listSavedQueues()
    val history = db.listHistory(100)
    val jobs = db.listImportJobs(80)
    val customPresets = db.listCustomEqPresets()
    val dups = db.findDuplicates(allMedia)
    val mediaById = allMedia.associateBy { it.id }

    _uiState.update { st ->
      val refreshedQueue = if (st.queue.isEmpty()) {
        entries.filter { it.playlistId == currentPl }.mapNotNull { mediaById[it.mediaId] }.ifEmpty { allMedia.take(25) }
      } else {
        st.queue.mapNotNull { mediaById[it.id] }
      }
      st.copy(
        allMedia = allMedia,
        playlists = playlists,
        activePlaylistId = currentPl,
        folders = folders,
        allEntries = entries,
        queue = refreshedQueue,
        savedQueues = savedQueues,
        history = history,
        importJobs = jobs,
        customEqPresets = customPresets,
        duplicateGroups = dups
      )
    }
  }

  private fun refreshHistoryAndLibrary() {
    val allMedia = db.listAllMedia()
    val history = db.listHistory(100)
    val dups = db.findDuplicates(allMedia)
    val activeBm = playback.state.value.activeMedia?.let { db.listBookmarks(it.id) }.orEmpty()
    _uiState.update { it.copy(allMedia = allMedia, history = history, duplicateGroups = dups, bookmarks = activeBm) }
  }

  fun scanDeviceStorage() {
    if (_uiState.value.isScanning) return
    viewModelScope.launch {
      _uiState.update { it.copy(isScanning = true) }
      val scanned = repo.scanDeviceVideos(_uiState.value.settings)
      if (scanned.isNotEmpty()) {
        db.upsertMediaItems(scanned)
        db.recordImportJob(
          sourceLabel = "Device MediaStore Scan",
          jobType = "scan",
          status = "completed",
          total = scanned.size,
          imported = scanned.size,
          failed = 0,
          errorMsg = ""
        )
      }
      reloadEverythingFromDb()
      _uiState.update {
        it.copy(
          isScanning = false,
          snackbarMessage = if (scanned.isEmpty()) "No matching device videos found" else "Scanned ${scanned.size} videos"
        )
      }
    }
  }

  fun importPickedUris(uris: List<Uri>, addToPlaylistId: String? = null) {
    if (uris.isEmpty()) return
    viewModelScope.launch {
      _uiState.update { it.copy(isScanning = true) }
      val imported = mutableListOf<MediaItem>()
      var failed = 0
      for (uri in uris) {
        val probed = repo.probePickedUri(uri)
        if (probed != null) imported += probed else failed++
      }
      if (imported.isNotEmpty()) {
        db.upsertMediaItems(imported)
        val plId = addToPlaylistId ?: _uiState.value.activePlaylistId
        if (plId != null) {
          db.addEntriesToPlaylist(plId, _uiState.value.activeFolderId, imported.map { it.id })
        }
        _uiState.update { it.copy(queue = (it.queue + imported).distinctBy { m -> m.id }) }
      }
      db.recordImportJob(
        sourceLabel = "${uris.size} Selected File(s)",
        jobType = "files",
        status = if (imported.isEmpty() && failed > 0) "failed" else "completed",
        total = uris.size,
        imported = imported.size,
        failed = failed,
        errorMsg = if (failed > 0) "$failed file(s) could not be read" else ""
      )
      reloadEverythingFromDb()
      _uiState.update {
        it.copy(
          isScanning = false,
          snackbarMessage = "Imported ${imported.size} video(s)" + if (failed > 0) " ($failed failed)" else ""
        )
      }
    }
  }

  fun importFolderTreeUri(treeUri: Uri) {
    viewModelScope.launch {
      _uiState.update { it.copy(isScanning = true) }
      val uris = repo.collectVideosFromTreeUri(treeUri)
      val imported = mutableListOf<MediaItem>()
      var failed = 0
      for (u in uris) {
        val m = repo.probePickedUri(u)
        if (m != null) imported += m else failed++
      }
      if (imported.isNotEmpty()) {
        db.upsertMediaItems(imported)
        _uiState.value.activePlaylistId?.let { plId ->
          db.addEntriesToPlaylist(plId, _uiState.value.activeFolderId, imported.map { it.id })
        }
      }
      db.recordImportJob(
        sourceLabel = treeUri.lastPathSegment ?: "Folder Import",
        jobType = "folder",
        status = if (imported.isEmpty() && failed > 0) "failed" else "completed",
        total = uris.size,
        imported = imported.size,
        failed = failed,
        errorMsg = if (failed > 0) "$failed unreadable video(s)" else ""
      )
      reloadEverythingFromDb()
      _uiState.update {
        it.copy(
          isScanning = false,
          snackbarMessage = "Folder scan imported ${imported.size} video(s)"
        )
      }
    }
  }

  fun playMedia(media: MediaItem, playlistId: String? = null, openPlayerTab: Boolean = true) {
    if (openPlayerTab) {
      _uiState.update { it.copy(activeTab = AppTab.PLAYER) }
    }
    playback.playMedia(media, playlistId)
    val bm = db.listBookmarks(media.id)
    _uiState.update {
      val q = if (it.queue.any { m -> m.id == media.id }) it.queue else listOf(media) + it.queue
      it.copy(queue = q, bookmarks = bm)
    }
  }

  fun playUriDirect(uri: Uri) {
    viewModelScope.launch {
      val item = repo.probePickedUri(uri)
      if (item != null) {
        db.upsertMediaItems(listOf(item))
        reloadEverythingFromDb()
        playMedia(item, null, openPlayerTab = true)
      } else {
        playback.playNetworkStream(uri.toString())
        _uiState.update { it.copy(activeTab = AppTab.PLAYER) }
      }
    }
  }

  fun playStep(delta: Int) {
    val list = _uiState.value.queue.ifEmpty { _uiState.value.allMedia }
    if (list.isEmpty()) return
    if (_uiState.value.settings.shuffle && list.size > 1) {
      playMedia(list.random(), playback.state.value.activePlaylistId, openPlayerTab = false)
      return
    }
    val curId = playback.state.value.activeMedia?.id
    val curIdx = list.indexOfFirst { it.id == curId }
    val nextIdx = if (curIdx < 0) 0 else (curIdx + delta + list.size) % list.size
    playMedia(list[nextIdx], playback.state.value.activePlaylistId, openPlayerTab = false)
  }

  private fun handleMediaEnded() {
    val cfg = _uiState.value.settings
    if (cfg.repeatMode == RepeatMode.ONE) {
      playback.seekTo(0L)
      playback.togglePlayPause()
      return
    }
    if (cfg.autoPlayNext) {
      playStep(1)
    }
  }

  /* Universal Delete Flow (Library, Playlists, Queue, Smart Vision, History) */
  fun requestDelete(
    items: List<MediaItem>,
    playlistEntryIds: List<String> = emptyList(),
    queueIndices: List<Int> = emptyList(),
    sourceContextLabel: String = "Media Library"
  ) {
    if (items.isEmpty() && playlistEntryIds.isEmpty() && queueIndices.isEmpty()) return
    val cfg = _uiState.value.settings
    if (!cfg.confirmBeforeDelete) {
      if (cfg.defaultDeleteMode == "device") {
        executePermanentDeviceDelete(items)
      } else {
        executeRemoveFromAppOnly(DeletePromptState(items, playlistEntryIds, queueIndices, sourceContextLabel))
      }
      return
    }
    _uiState.update {
      it.copy(deletePrompt = DeletePromptState(items, playlistEntryIds, queueIndices, sourceContextLabel))
    }
  }

  fun dismissDeletePrompt() {
    _uiState.update { it.copy(deletePrompt = null) }
  }

  fun confirmRemoveFromAppOnly() {
    val prompt = _uiState.value.deletePrompt ?: return
    _uiState.update { it.copy(deletePrompt = null) }
    executeRemoveFromAppOnly(prompt)
  }

  private fun executeRemoveFromAppOnly(prompt: DeletePromptState) {
    if (prompt.playlistEntryIds.isNotEmpty()) {
      db.removeEntries(prompt.playlistEntryIds)
      reloadEverythingFromDb()
      showMessage("Removed ${prompt.playlistEntryIds.size} item(s) from playlist")
      return
    }
    if (prompt.queueIndices.isNotEmpty()) {
      val rmSet = prompt.queueIndices.toSet()
      _uiState.update {
        it.copy(queue = it.queue.filterIndexed { idx, _ -> idx !in rmSet }, snackbarMessage = "Removed from queue")
      }
      return
    }
    val ids = prompt.items.map { it.id }
    stopIfDeletingActive(ids)
    db.deleteMediaByIds(ids)
    _uiState.update { st -> st.copy(queue = st.queue.filterNot { it.id in ids }) }
    reloadEverythingFromDb()
    showMessage("Removed ${ids.size} video(s) from app library")
  }

  fun confirmDeletePermanentlyFromDevice() {
    val prompt = _uiState.value.deletePrompt ?: return
    _uiState.update { it.copy(deletePrompt = null) }
    executePermanentDeviceDelete(prompt.items)
  }

  private fun executePermanentDeviceDelete(items: List<MediaItem>) {
    if (items.isEmpty()) return
    viewModelScope.launch {
      when (val res = repo.deleteVideosFromDevice(items)) {
        is StorageDeleteResult.Deleted -> {
          stopIfDeletingActive(res.deletedMediaIds)
          db.deleteMediaByIds(res.deletedMediaIds)
          _uiState.update { st -> st.copy(queue = st.queue.filterNot { it.id in res.deletedMediaIds }) }
          reloadEverythingFromDb()
          showMessage("Permanently deleted ${res.deletedMediaIds.size} video(s) from device")
        }
        is StorageDeleteResult.NeedsConfirmation -> {
          _uiState.update { it.copy(pendingDeviceDeleteIds = res.pendingMediaIds) }
          _pendingDeleteIntent.value = res.intentSender
        }
        is StorageDeleteResult.Failed -> {
          showMessage(res.reason)
        }
      }
    }
  }

  fun onDeviceDeleteIntentCompleted(confirmed: Boolean) {
    _pendingDeleteIntent.value = null
    val pending = _uiState.value.pendingDeviceDeleteIds
    _uiState.update { it.copy(pendingDeviceDeleteIds = emptyList()) }
    if (confirmed && pending.isNotEmpty()) {
      stopIfDeletingActive(pending)
      db.deleteMediaByIds(pending)
      _uiState.update { st -> st.copy(queue = st.queue.filterNot { it.id in pending }) }
      reloadEverythingFromDb()
      showMessage("Permanently deleted ${pending.size} video(s) from device")
    } else if (!confirmed) {
      showMessage("Device storage deletion canceled")
    }
  }

  private fun stopIfDeletingActive(deletedIds: List<String>) {
    val activeId = playback.state.value.activeMedia?.id ?: return
    if (activeId in deletedIds) {
      playback.stopPlayback()
    }
  }

  /* Library & Favorites & Bookmarks */
  fun toggleFavorite(mediaId: String) {
    val isFav = db.toggleFavorite(mediaId)
    reloadEverythingFromDb()
    showMessage(if (isFav) "Added to Favorites" else "Removed from Favorites")
  }

  fun addBookmark(label: String) {
    val active = playback.state.value.activeMedia ?: return
    val pos = playback.state.value.positionMs
    db.addBookmark(active.id, pos, label.ifBlank { "Scene @ ${pos / 1000}s" })
    refreshHistoryAndLibrary()
    showMessage("Bookmarked timestamp")
  }

  fun deleteBookmark(id: String) {
    db.deleteBookmark(id)
    refreshHistoryAndLibrary()
  }

  fun removeHistoryItem(historyId: String) {
    db.removeHistoryItem(historyId)
    refreshHistoryAndLibrary()
  }

  fun clearHistory() {
    db.clearHistory()
    refreshHistoryAndLibrary()
    showMessage("Watch history cleared")
  }

  /* Unlimited Playlists & Folders */
  fun selectPlaylist(playlistId: String) {
    _uiState.update {
      it.copy(activePlaylistId = playlistId, activeFolderId = null, folders = db.listFolders(playlistId))
    }
  }

  fun selectFolder(folderId: String?) {
    _uiState.update { it.copy(activeFolderId = folderId) }
  }

  fun createPlaylist(name: String, desc: String, colorHex: String) {
    val pl = db.createPlaylist(name, desc, colorHex)
    reloadEverythingFromDb()
    selectPlaylist(pl.id)
  }

  fun updatePlaylist(id: String, name: String, desc: String, colorHex: String) {
    db.updatePlaylist(id, name, desc, colorHex)
    reloadEverythingFromDb()
  }

  fun deletePlaylist(id: String) {
    db.deletePlaylist(id)
    reloadEverythingFromDb()
    showMessage("Playlist deleted (videos kept safely)")
  }

  fun createFolder(playlistId: String, parentFolderId: String?, name: String) {
    val fld = db.createFolder(playlistId, parentFolderId, name)
    reloadEverythingFromDb()
    selectFolder(fld.id)
  }

  fun renameFolder(folderId: String, name: String) {
    db.renameFolder(folderId, name)
    reloadEverythingFromDb()
  }

  fun deleteFolder(folderId: String) {
    db.deleteFolder(folderId)
    _uiState.update { it.copy(activeFolderId = if (it.activeFolderId == folderId) null else it.activeFolderId) }
    reloadEverythingFromDb()
  }

  fun addMediaToPlaylist(playlistId: String, folderId: String?, mediaIds: List<String>) {
    db.addEntriesToPlaylist(playlistId, folderId, mediaIds)
    reloadEverythingFromDb()
    showMessage("Added ${mediaIds.size} video(s) to playlist")
  }

  fun moveOrCopyEntry(entryId: String, targetPlaylistId: String, targetFolderId: String?, isCopy: Boolean) {
    db.moveOrCopyEntry(entryId, targetPlaylistId, targetFolderId, isCopy)
    reloadEverythingFromDb()
    showMessage(if (isCopy) "Copied to playlist" else "Moved to playlist")
  }

  fun moveEntryOrder(entries: List<PlaylistEntry>, index: Int, delta: Int) {
    val targetIdx = index + delta
    if (index !in entries.indices || targetIdx !in entries.indices) return
    db.swapEntryOrder(entries[index], entries[targetIdx])
    reloadEverythingFromDb()
  }

  fun clearPlaylist(playlistId: String) {
    db.clearPlaylistEntries(playlistId)
    reloadEverythingFromDb()
    showMessage("Cleared playlist entries")
  }

  /* Queue & Import Jobs */
  fun enqueueMedia(media: MediaItem) {
    _uiState.update { st ->
      val next = if (st.queue.any { it.id == media.id }) st.queue else st.queue + media
      st.copy(queue = next, snackbarMessage = "Queued \"${media.fileName}\"")
    }
  }

  fun moveQueueItem(index: Int, delta: Int) {
    val q = _uiState.value.queue.toMutableList()
    val target = index + delta
    if (index !in q.indices || target !in q.indices) return
    val item = q.removeAt(index)
    q.add(target, item)
    _uiState.update { it.copy(queue = q) }
  }

  fun shuffleQueue() {
    _uiState.update { it.copy(queue = it.queue.shuffled(), snackbarMessage = "Queue shuffled") }
  }

  fun deduplicateQueue() {
    _uiState.update { it.copy(queue = it.queue.distinctBy { m -> m.id }, snackbarMessage = "Duplicates removed from queue") }
  }

  fun clearQueue() {
    _uiState.update { it.copy(queue = emptyList(), snackbarMessage = "Queue cleared") }
  }

  fun saveQueueSnapshot(name: String) {
    val ids = _uiState.value.queue.map { it.id }
    if (ids.isEmpty()) return
    db.saveQueueSnapshot(name, ids)
    reloadEverythingFromDb()
    showMessage("Saved queue \"$name\"")
  }

  fun loadSavedQueue(sq: SavedQueue) {
    val map = _uiState.value.allMedia.associateBy { it.id }
    val loaded = sq.mediaIds.mapNotNull { map[it] }
    _uiState.update { it.copy(queue = loaded, snackbarMessage = "Loaded queue \"${sq.name}\"") }
  }

  fun deleteSavedQueue(id: String) {
    db.deleteSavedQueue(id)
    reloadEverythingFromDb()
  }

  fun clearImportHistory() {
    db.clearImportJobs()
    reloadEverythingFromDb()
  }

  /* Track / Adjustments / Customization Settings */
  fun selectAudioTrack(opt: TrackOption) {
    playback.selectTrack(androidx.media3.common.C.TRACK_TYPE_AUDIO, opt)
  }

  fun selectSubtitleTrack(opt: TrackOption?) {
    playback.selectTrack(androidx.media3.common.C.TRACK_TYPE_TEXT, opt)
  }

  fun updateVideoAdjustments(transform: (VideoAdjustments) -> VideoAdjustments) {
    _uiState.update { it.copy(videoAdjustments = transform(it.videoAdjustments)) }
  }

  fun setZoomScale(zoom: Float) {
    _uiState.update { it.copy(zoomScale = zoom.coerceIn(0.5f, 3.0f)) }
  }

  fun updateSettings(transform: (CustomizationSettings) -> CustomizationSettings) {
    val updated = transform(_uiState.value.settings)
    db.saveSettings(updated)
    playback.applyCustomization(updated)
    _uiState.update { it.copy(settings = updated) }
  }

  fun applyThemePreset(presetName: String) {
    val p = BuiltInThemePresets.PRESETS.find { it.name == presetName } ?: return
    updateSettings {
      it.copy(
        themePreset = p.name,
        backgroundColorHex = p.bg,
        surfaceColorHex = p.surface,
        cardColorHex = p.card,
        accentColorHex = p.accent,
        textColorHex = p.text,
        secondaryTextHex = p.secondary
      )
    }
  }

  fun applyEqPreset(name: String) {
    val custom = _uiState.value.customEqPresets.find { it.name == name }
    if (custom != null) {
      updateSettings {
        it.copy(
          equalizerEnabled = true,
          eqPresetName = custom.name,
          eqBandsDb = custom.bandsDb,
          bassBoostStrength = custom.bassStrength,
          surroundStrength = custom.surroundStrength
        )
      }
      return
    }
    val builtIn = BuiltInEqPresets.PRESETS[name] ?: return
    updateSettings { it.copy(equalizerEnabled = true, eqPresetName = name, eqBandsDb = builtIn) }
  }

  fun saveCustomEqPreset(name: String) {
    val s = _uiState.value.settings
    val clean = name.trim().ifBlank { "Custom EQ" }
    db.saveCustomEqPreset(CustomEqPreset(clean, s.eqBandsDb, s.bassBoostStrength, s.surroundStrength))
    reloadEverythingFromDb()
    updateSettings { it.copy(eqPresetName = clean) }
    showMessage("Saved preset \"$clean\"")
  }

  fun deleteCustomEqPreset(name: String) {
    db.deleteCustomEqPreset(name)
    reloadEverythingFromDb()
  }

  fun resetAllCustomization() {
    val fresh = CustomizationSettings()
    db.saveSettings(fresh)
    playback.applyCustomization(fresh)
    _uiState.update { it.copy(settings = fresh, videoAdjustments = VideoAdjustments(), zoomScale = 1f) }
    showMessage("Reset all settings to defaults")
  }

  fun exportBackupJson(): String = db.exportFullBackupJson()

  fun importBackupJson(rawJson: String): Boolean {
    val restored = db.importFullBackupJson(rawJson) ?: return false
    playback.applyCustomization(restored)
    reloadEverythingFromDb()
    _uiState.update { it.copy(settings = restored, snackbarMessage = "Customization & playlists imported") }
    return true
  }

  override fun onCleared() {
    playback.release()
    db.close()
    super.onCleared()
  }
}
