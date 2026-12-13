package com.adb.videoplayer.model

import kotlinx.serialization.Serializable

enum class AppTab(val label: String) {
  LIBRARY("Library"),
  PLAYLISTS("Playlists"),
  PLAYER("Player"),
  QUEUE("Queue"),
  VISION("Smart Vision"),
  EQUALIZER("Equalizer"),
  SETTINGS("Customize")
}

enum class AspectMode(val label: String) {
  FIT("Fit"),
  FILL("Fill"),
  ZOOM("Zoom"),
  STRETCH("Stretch"),
  RATIO_16_9("16:9"),
  RATIO_4_3("4:3")
}

enum class OrientationLock(val label: String) {
  AUTO("Auto Rotate"),
  LANDSCAPE("Landscape"),
  PORTRAIT("Portrait")
}

enum class RepeatMode(val label: String) {
  OFF("Off"),
  ONE("Repeat One"),
  ALL("Repeat All")
}

@Serializable
data class MediaItem(
  val id: String,
  val uriString: String,
  val filePath: String = "",
  val fileName: String,
  val folderPath: String = "",
  val sizeBytes: Long = 0L,
  val durationMs: Long = 0L,
  val width: Int = 0,
  val height: Int = 0,
  val bitrate: Int = 0,
  val mimeType: String = "video/mp4",
  val dateAddedMs: Long = System.currentTimeMillis(),
  val isFavorite: Boolean = false,
  val lastPositionMs: Long = 0L,
  val playCount: Int = 0,
  val lastPlayedAtMs: Long? = null,
  val mediaStoreId: Long = -1L
)

@Serializable
data class Playlist(
  val id: String,
  val name: String,
  val description: String = "",
  val colorHex: String = "#E50914",
  val createdAtMs: Long = System.currentTimeMillis(),
  val updatedAtMs: Long = System.currentTimeMillis()
)

@Serializable
data class PlaylistFolder(
  val id: String,
  val playlistId: String,
  val parentFolderId: String? = null,
  val name: String,
  val sortOrder: Int = 0
)

@Serializable
data class PlaylistEntry(
  val id: String,
  val playlistId: String,
  val folderId: String? = null,
  val mediaId: String,
  val sortOrder: Int = 0,
  val addedAtMs: Long = System.currentTimeMillis()
)

@Serializable
data class SavedQueue(
  val id: String,
  val name: String,
  val mediaIds: List<String>,
  val createdAtMs: Long = System.currentTimeMillis()
)

@Serializable
data class PlaybackHistoryItem(
  val id: String,
  val mediaId: String,
  val playlistId: String? = null,
  val playedAtMs: Long,
  val positionMs: Long,
  val durationMs: Long
)

@Serializable
data class VideoBookmark(
  val id: String,
  val mediaId: String,
  val positionMs: Long,
  val label: String,
  val createdAtMs: Long = System.currentTimeMillis()
)

@Serializable
data class ImportJobRecord(
  val id: String,
  val sourceLabel: String,
  val jobType: String,
  val status: String,
  val totalFiles: Int,
  val importedFiles: Int,
  val failedCount: Int,
  val errorMessage: String = "",
  val createdAtMs: Long = System.currentTimeMillis()
)

data class DuplicateGroup(
  val key: String,
  val reason: String,
  val items: List<MediaItem>
)

data class SubtitleCue(
  val startMs: Long,
  val endMs: Long,
  val text: String
)

data class TrackOption(
  val groupIndex: Int,
  val trackIndex: Int,
  val label: String,
  val language: String,
  val isSelected: Boolean
)

@Serializable
data class CustomEqPreset(
  val name: String,
  val bandsDb: List<Float>,
  val bassStrength: Int = 350,
  val surroundStrength: Int = 250
)

@Serializable
data class VideoAdjustments(
  val brightness: Float = 0f,
  val contrast: Float = 1f,
  val saturation: Float = 1f,
  val rotationDeg: Int = 0,
  val flipHorizontal: Boolean = false
)

@Serializable
data class CustomizationSettings(
  // Theme & Identity (Every Field Editable)
  val customAppTitle: String = "ADB Video Player",
  val customEditionTag: String = "ULTIMATE",
  val themePreset: String = "Crimson Obsidian",
  val accentColorHex: String = "#E50914",
  val backgroundColorHex: String = "#050507",
  val surfaceColorHex: String = "#0B0C10",
  val cardColorHex: String = "#12141B",
  val textColorHex: String = "#F5F7FA",
  val secondaryTextHex: String = "#A8B1C2",
  val borderGlowAlpha: Float = 0.55f,
  val cornerRadiusDp: Int = 12,
  val fontScale: Float = 1.0f,
  val gridColumns: Int = 2,
  val listViewDefault: Boolean = false,
  val compactMode: Boolean = false,
  val showThumbnails: Boolean = true,
  val showResolutionBadges: Boolean = true,
  val showDurationBadges: Boolean = true,
  val showFileSizeBadges: Boolean = true,
  val showAnimations: Boolean = true,
  val defaultStartTab: AppTab = AppTab.LIBRARY,

  // Playback & Gestures
  val defaultSpeed: Float = 1.0f,
  val skipBackSec: Int = 5,
  val skipForwardSec: Int = 5,
  val aspectMode: AspectMode = AspectMode.FIT,
  val orientationLock: OrientationLock = OrientationLock.AUTO,
  val resumeLastPosition: Boolean = true,
  val autoPlayNext: Boolean = true,
  val repeatMode: RepeatMode = RepeatMode.OFF,
  val shuffle: Boolean = false,
  val doubleTapSeekEnabled: Boolean = true,
  val swipeVolumeEnabled: Boolean = true,
  val swipeBrightnessEnabled: Boolean = true,
  val gestureSensitivity: Float = 1.0f,
  val controlsAutoHideMs: Int = 3200,
  val pipOnBackground: Boolean = true,
  val showQuickSkipButtons: Boolean = true,
  val showFrameStepButtons: Boolean = true,
  val showAbLoopButton: Boolean = true,

  // Subtitles
  val subtitlesEnabled: Boolean = true,
  val subtitleFontSizeSp: Int = 18,
  val subtitleTextColorHex: String = "#FFFFFF",
  val subtitleBgColorHex: String = "#000000",
  val subtitleBgOpacity: Float = 0.72f,
  val subtitleBottomOffsetDp: Int = 56,
  val subtitleDelayMs: Int = 0,

  // Equalizer & Audio DSP
  val equalizerEnabled: Boolean = true,
  val eqPresetName: String = "Rock",
  val eqBandsDb: List<Float> = listOf(5f, 3.5f, 2f, 0.5f, -0.5f, 1f, 3f, 4.5f, 4f, 2.5f),
  val bassBoostEnabled: Boolean = true,
  val bassBoostStrength: Int = 450,
  val surroundEnabled: Boolean = false,
  val surroundStrength: Int = 350,
  val loudnessEnabled: Boolean = false,
  val loudnessGainMb: Int = 400,
  val masterVolume: Float = 0.9f,

  // Library Scanning & Deletion
  val autoScanOnLaunch: Boolean = true,
  val confirmBeforeDelete: Boolean = true,
  val defaultDeleteMode: String = "ask", // ask | library_only | device
  val minVideoDurationSec: Int = 0,
  val excludedFolderNames: List<String> = listOf("WhatsApp Animated Gifs", ".thumbnails", "cache"),

  // Per-Window Navigation Show/Hide (All 7 Windows)
  val hiddenTabs: List<AppTab> = emptyList(),
  val showTopTabStrip: Boolean = true,
  val showBottomNavBar: Boolean = true
)
