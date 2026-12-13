package com.adb.videoplayer.player

import android.content.ContentValues
import android.content.Context
import android.graphics.Bitmap
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.view.TextureView
import androidx.media3.common.C
import androidx.media3.common.MediaItem as Media3Item
import androidx.media3.common.PlaybackException
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.Tracks
import androidx.media3.exoplayer.ExoPlayer
import com.adb.videoplayer.model.CustomizationSettings
import com.adb.videoplayer.model.MediaItem
import com.adb.videoplayer.model.RepeatMode
import com.adb.videoplayer.model.SubtitleCue
import com.adb.videoplayer.model.TrackOption
import com.adb.videoplayer.util.Formatters
import com.adb.videoplayer.util.StreamResolveOutcome
import com.adb.videoplayer.util.StreamUrlResolver
import com.adb.videoplayer.util.SubtitleParser
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

data class PlaybackUiState(
  val activeMedia: MediaItem? = null,
  val activePlaylistId: String? = null,
  val networkStreamUrl: String? = null,
  val streamEmbedUrl: String? = null,
  val streamPlatform: String? = null,
  val isPlaying: Boolean = false,
  val isBuffering: Boolean = false,
  val positionMs: Long = 0L,
  val durationMs: Long = 0L,
  val videoWidth: Int = 0,
  val videoHeight: Int = 0,
  val playbackSpeed: Float = 1.0f,
  val pointAMs: Long? = null,
  val pointBMs: Long? = null,
  val audioTracks: List<TrackOption> = emptyList(),
  val subtitleTracks: List<TrackOption> = emptyList(),
  val externalSubCues: List<SubtitleCue> = emptyList(),
  val activeExternalSubName: String? = null,
  val embeddedSubLines: List<String> = emptyList(),
  val osdMessage: String? = null,
  val errorMessage: String? = null
)

class PlaybackController(
  private val context: Context,
  private val scope: CoroutineScope,
  private var settingsProvider: () -> CustomizationSettings,
  private val onSaveProgress: (mediaId: String, posMs: Long, durMs: Long, recordHistory: Boolean, playlistId: String?) -> Unit,
  private val onMediaEnded: () -> Unit
) {
  val player: ExoPlayer = ExoPlayer.Builder(context).build()
  val audioFx = AudioFxController()

  private val _state = MutableStateFlow(PlaybackUiState())
  val state: StateFlow<PlaybackUiState> = _state.asStateFlow()

  private var textureView: TextureView? = null
  private var positionTickerJob: Job? = null
  private var osdJob: Job? = null
  private var lastSavedAtMs = 0L

  init {
    player.addListener(object : Player.Listener {
      override fun onAudioSessionIdChanged(audioSessionId: Int) {
        audioFx.attachSession(audioSessionId, settingsProvider())
      }

      override fun onIsPlayingChanged(isPlaying: Boolean) {
        _state.update { it.copy(isPlaying = isPlaying) }
        if (!isPlaying) {
          persistCurrentPosition(recordHistory = false)
        }
      }

      override fun onPlaybackStateChanged(playbackState: Int) {
        _state.update {
          it.copy(
            isBuffering = playbackState == Player.STATE_BUFFERING,
            durationMs = player.duration.coerceAtLeast(0L)
          )
        }
        if (playbackState == Player.STATE_ENDED) {
          persistCurrentPosition(recordHistory = false)
          onMediaEnded()
        }
      }

      override fun onVideoSizeChanged(videoSize: androidx.media3.common.VideoSize) {
        if (videoSize.width > 0 && videoSize.height > 0) {
          _state.update { it.copy(videoWidth = videoSize.width, videoHeight = videoSize.height) }
        }
      }

      override fun onTracksChanged(tracks: Tracks) {
        extractTrackOptions(tracks)
      }

      override fun onCues(cueGroup: androidx.media3.common.text.CueGroup) {
        val lines = cueGroup.cues.mapNotNull { it.text?.toString()?.trim() }.filter { it.isNotEmpty() }
        _state.update { it.copy(embeddedSubLines = lines) }
      }

      override fun onPlayerError(error: PlaybackException) {
        _state.update { it.copy(errorMessage = "Playback error: ${error.localizedMessage ?: error.errorCodeName}") }
      }
    })

    startTicker()
  }

  fun attachTextureView(tv: TextureView?) {
    if (textureView !== tv) {
      textureView = tv
      player.setVideoTextureView(tv)
    }
  }

  fun applyCustomization(settings: CustomizationSettings) {
    player.volume = settings.masterVolume.coerceIn(0f, 1f)
    player.repeatMode = when (settings.repeatMode) {
      RepeatMode.OFF -> Player.REPEAT_MODE_OFF
      RepeatMode.ONE -> Player.REPEAT_MODE_ONE
      RepeatMode.ALL -> Player.REPEAT_MODE_ALL
    }
    audioFx.applySettings(settings)
  }

  fun playMedia(media: MediaItem, playlistId: String? = null, startFromMs: Long? = null) {
    val cfg = settingsProvider()
    val resumeMs = startFromMs ?: if (cfg.resumeLastPosition && media.lastPositionMs > 3000L &&
      (media.durationMs == 0L || media.lastPositionMs < media.durationMs - 4000L)
    ) {
      media.lastPositionMs
    } else {
      0L
    }

    _state.update {
      it.copy(
        activeMedia = media,
        activePlaylistId = playlistId,
        networkStreamUrl = null,
        streamEmbedUrl = null,
        streamPlatform = null,
        pointAMs = null,
        pointBMs = null,
        playbackSpeed = cfg.defaultSpeed,
        errorMessage = null,
        externalSubCues = emptyList(),
        activeExternalSubName = null,
        embeddedSubLines = emptyList()
      )
    }

    val mediaItem = Media3Item.fromUri(Uri.parse(media.uriString))
    player.setMediaItem(mediaItem)
    player.playbackParameters = PlaybackParameters(cfg.defaultSpeed)
    applyCustomization(cfg)
    player.prepare()
    if (resumeMs > 0L) {
      player.seekTo(resumeMs)
      showOsd("Resumed ${Formatters.formatDurationMs(resumeMs)}")
    }
    player.playWhenReady = true
    onSaveProgress(media.id, resumeMs, media.durationMs, true, playlistId)
  }

  fun playNetworkStream(rawUrl: String): String? {
    val cfg = settingsProvider()
    val outcome = StreamUrlResolver.resolve(rawUrl)
    if (outcome is StreamResolveOutcome.Error) {
      _state.update { it.copy(errorMessage = outcome.message) }
      return outcome.message
    }
    val resolved = (outcome as StreamResolveOutcome.Success).stream

    if (resolved.isEmbed && resolved.embedUrl != null) {
      player.stop()
      player.clearMediaItems()
      _state.update {
        it.copy(
          activeMedia = null,
          activePlaylistId = null,
          networkStreamUrl = resolved.originalUrl,
          streamEmbedUrl = resolved.embedUrl,
          streamPlatform = resolved.platform,
          isPlaying = true,
          isBuffering = false,
          positionMs = 0L,
          durationMs = 0L,
          pointAMs = null,
          pointBMs = null,
          playbackSpeed = cfg.defaultSpeed,
          errorMessage = null,
          externalSubCues = emptyList(),
          activeExternalSubName = null,
          embeddedSubLines = emptyList()
        )
      }
      showOsd("Streaming ${resolved.platform}")
      return null
    }

    _state.update {
      it.copy(
        activeMedia = null,
        activePlaylistId = null,
        networkStreamUrl = resolved.originalUrl,
        streamEmbedUrl = null,
        streamPlatform = resolved.platform,
        pointAMs = null,
        pointBMs = null,
        playbackSpeed = cfg.defaultSpeed,
        errorMessage = null,
        externalSubCues = emptyList(),
        activeExternalSubName = null,
        embeddedSubLines = emptyList()
      )
    }
    player.setMediaItem(Media3Item.fromUri(resolved.playbackUrl))
    player.playbackParameters = PlaybackParameters(cfg.defaultSpeed)
    applyCustomization(cfg)
    player.prepare()
    player.playWhenReady = true
    showOsd("Streaming ${resolved.platform}")
    return null
  }

  fun togglePlayPause() {
    if (player.mediaItemCount == 0) return
    if (player.isPlaying) {
      player.pause()
      showOsd("Paused")
    } else {
      player.play()
      showOsd("Playing")
    }
  }

  fun stopPlayback() {
    persistCurrentPosition(recordHistory = false)
    player.stop()
    player.clearMediaItems()
    _state.update {
      PlaybackUiState(playbackSpeed = settingsProvider().defaultSpeed)
    }
  }

  fun seekTo(targetMs: Long, customOsd: String? = null) {
    if (player.mediaItemCount == 0) return
    val dur = player.duration.coerceAtLeast(0L)
    val clamped = if (dur > 0L) targetMs.coerceIn(0L, dur) else targetMs.coerceAtLeast(0L)
    player.seekTo(clamped)
    _state.update { it.copy(positionMs = clamped) }
    customOsd?.let { showOsd(it) }
  }

  fun skipSeconds(deltaSec: Int) {
    if (player.mediaItemCount == 0) return
    val target = player.currentPosition + (deltaSec * 1000L)
    seekTo(target, null)
  }

  fun stepFrame(direction: Int) {
    if (player.mediaItemCount == 0) return
    player.pause()
    val deltaMs = direction * 40L
    seekTo(player.currentPosition + deltaMs, if (direction > 0) "Frame +1" else "Frame -1")
  }

  fun setSpeed(speed: Float) {
    val clamped = speed.coerceIn(0.25f, 4.0f)
    player.playbackParameters = PlaybackParameters(clamped)
    _state.update { it.copy(playbackSpeed = clamped) }
    showOsd("Speed ${clamped}x")
  }

  fun toggleAbPoint() {
    val st = _state.value
    val pos = player.currentPosition
    when {
      st.pointAMs == null -> {
        _state.update { it.copy(pointAMs = pos) }
        showOsd("Point A: ${Formatters.formatDurationMs(pos)}")
      }
      st.pointBMs == null && pos > st.pointAMs + 300L -> {
        _state.update { it.copy(pointBMs = pos) }
        seekTo(st.pointAMs)
        showOsd("A-B Loop Active")
      }
      else -> {
        _state.update { it.copy(pointAMs = null, pointBMs = null) }
        showOsd("A-B Loop Cleared")
      }
    }
  }

  fun selectTrack(type: Int, option: TrackOption?) {
    val paramsBuilder = player.trackSelectionParameters.buildUpon()
    if (option == null) {
      paramsBuilder.setTrackTypeDisabled(type, true)
    } else {
      val groups = player.currentTracks.groups
      if (option.groupIndex in groups.indices) {
        paramsBuilder.setTrackTypeDisabled(type, false)
        paramsBuilder.setOverrideForType(
          TrackSelectionOverride(groups[option.groupIndex].mediaTrackGroup, option.trackIndex)
        )
      }
    }
    player.trackSelectionParameters = paramsBuilder.build()
  }

  fun loadExternalSubtitle(uri: Uri, displayName: String) {
    try {
      val text = context.contentResolver.openInputStream(uri)?.bufferedReader()?.use { it.readText() } ?: return
      val ext = displayName.substringAfterLast('.', "srt")
      val cues = SubtitleParser.parse(text, ext)
      _state.update { it.copy(externalSubCues = cues, activeExternalSubName = displayName) }
      showOsd("Loaded Subtitle (${cues.size} cues)")
    } catch (_: Exception) {
      showOsd("Could not parse subtitle")
    }
  }

  fun clearExternalSubtitle() {
    _state.update { it.copy(externalSubCues = emptyList(), activeExternalSubName = null) }
  }

  fun captureScreenshot(): Boolean {
    val bmp = textureView?.bitmap ?: return false
    val name = "ADB_${System.currentTimeMillis()}.png"
    return try {
      val cv = ContentValues().apply {
        put(MediaStore.Images.Media.DISPLAY_NAME, name)
        put(MediaStore.Images.Media.MIME_TYPE, "image/png")
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          put(MediaStore.Images.Media.RELATIVE_PATH, "${Environment.DIRECTORY_PICTURES}/ADB Video Player")
        }
      }
      val uri = context.contentResolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, cv) ?: return false
      context.contentResolver.openOutputStream(uri)?.use { out ->
        bmp.compress(Bitmap.CompressFormat.PNG, 95, out)
      }
      showOsd("Screenshot Saved")
      true
    } catch (_: Exception) {
      false
    }
  }

  fun showOsd(message: String) {
    _state.update { it.copy(osdMessage = message) }
    osdJob?.cancel()
    osdJob = scope.launch {
      delay(1400L)
      _state.update { it.copy(osdMessage = null) }
    }
  }

  private fun extractTrackOptions(tracks: Tracks) {
    val audio = mutableListOf<TrackOption>()
    val subs = mutableListOf<TrackOption>()
    tracks.groups.forEachIndexed { gIdx, group ->
      val type = group.type
      for (tIdx in 0 until group.length) {
        val fmt = group.getTrackFormat(tIdx)
        val lang = fmt.language ?: "und"
        val label = fmt.label ?: "${lang.uppercase()} Track ${tIdx + 1}"
        val opt = TrackOption(gIdx, tIdx, label, lang, group.isTrackSelected(tIdx))
        if (type == C.TRACK_TYPE_AUDIO) audio += opt
        else if (type == C.TRACK_TYPE_TEXT) subs += opt
      }
    }
    _state.update { it.copy(audioTracks = audio, subtitleTracks = subs) }
  }

  private fun persistCurrentPosition(recordHistory: Boolean) {
    val media = _state.value.activeMedia ?: return
    val pos = player.currentPosition.coerceAtLeast(0L)
    val dur = player.duration.coerceAtLeast(media.durationMs)
    onSaveProgress(media.id, pos, dur, recordHistory, _state.value.activePlaylistId)
  }

  private fun startTicker() {
    positionTickerJob?.cancel()
    positionTickerJob = scope.launch {
      while (isActive) {
        val pos = player.currentPosition.coerceAtLeast(0L)
        val dur = player.duration.coerceAtLeast(0L)
        val st = _state.value

        if (st.pointAMs != null && st.pointBMs != null && pos >= st.pointBMs && player.isPlaying) {
          player.seekTo(st.pointAMs)
        }

        _state.update {
          it.copy(
            positionMs = pos,
            durationMs = if (dur > 0L) dur else it.durationMs
          )
        }

        val now = System.currentTimeMillis()
        if (player.isPlaying && st.activeMedia != null && now - lastSavedAtMs > 5000L) {
          lastSavedAtMs = now
          onSaveProgress(st.activeMedia.id, pos, dur, false, st.activePlaylistId)
        }
        delay(180L)
      }
    }
  }

  fun release() {
    persistCurrentPosition(recordHistory = false)
    positionTickerJob?.cancel()
    audioFx.release()
    player.release()
  }
}
