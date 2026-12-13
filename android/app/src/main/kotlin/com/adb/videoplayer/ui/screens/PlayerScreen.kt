package com.adb.videoplayer.ui.screens

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.ColorMatrix
import android.graphics.ColorMatrixColorFilter
import android.graphics.Paint
import android.view.TextureView
import android.view.View
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AspectRatio
import androidx.compose.material.icons.filled.Audiotrack
import androidx.compose.material.icons.filled.BookmarkAdd
import androidx.compose.material.icons.filled.CameraAlt
import androidx.compose.material.icons.filled.ChevronLeft
import androidx.compose.material.icons.filled.ChevronRight
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Equalizer
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.FavoriteBorder
import androidx.compose.material.icons.filled.Forward5
import androidx.compose.material.icons.filled.Fullscreen
import androidx.compose.material.icons.filled.FullscreenExit
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PictureInPictureAlt
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Repeat
import androidx.compose.material.icons.filled.RepeatOne
import androidx.compose.material.icons.filled.Replay5
import androidx.compose.material.icons.filled.RotateRight
import androidx.compose.material.icons.filled.Shuffle
import androidx.compose.material.icons.filled.SkipNext
import androidx.compose.material.icons.filled.SkipPrevious
import androidx.compose.material.icons.filled.Speed
import androidx.compose.material.icons.filled.Subtitles
import androidx.compose.material.icons.filled.Tune
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import com.adb.videoplayer.AppUiState
import com.adb.videoplayer.model.AspectMode
import com.adb.videoplayer.model.MediaItem
import com.adb.videoplayer.model.RepeatMode
import com.adb.videoplayer.model.TrackOption
import com.adb.videoplayer.model.VideoAdjustments
import com.adb.videoplayer.player.PlaybackUiState
import com.adb.videoplayer.ui.components.BadgeChip
import com.adb.videoplayer.ui.theme.LocalAdbTokens
import com.adb.videoplayer.util.ColorUtils
import com.adb.videoplayer.util.Formatters
import com.adb.videoplayer.util.SubtitleParser
import kotlinx.coroutines.delay

@SuppressLint("SetJavaScriptEnabled")
@Composable
fun PlayerScreen(
  uiState: AppUiState,
  playbackState: PlaybackUiState,
  onAttachTexture: (TextureView?) -> Unit,
  onTogglePlay: () -> Unit,
  onSeekTo: (Long) -> Unit,
  onSkipSec: (Int) -> Unit,
  onStepFrame: (Int) -> Unit,
  onStepQueue: (Int) -> Unit,
  onChangeSpeed: (Float) -> Unit,
  onToggleAbLoop: () -> Unit,
  onToggleRepeat: () -> Unit,
  onToggleShuffle: () -> Unit,
  onToggleFavorite: (String) -> Unit,
  onDeleteActiveMedia: (MediaItem) -> Unit,
  onToggleFullscreen: () -> Unit,
  onEnterPip: () -> Unit,
  onCaptureScreenshot: () -> Unit,
  onBookmarkCurrent: () -> Unit,
  onJumpBookmark: (Long) -> Unit,
  onDeleteBookmark: (String) -> Unit,
  onSelectAudioTrack: (TrackOption) -> Unit,
  onSelectSubtitleTrack: (TrackOption?) -> Unit,
  onPickExternalSubtitle: () -> Unit,
  onClearExternalSubtitle: () -> Unit,
  onChangeSubtitleDelay: (Int) -> Unit,
  onCycleAspect: () -> Unit,
  onChangeZoom: (Float) -> Unit,
  onUpdateVideoAdjustments: ((VideoAdjustments) -> VideoAdjustments) -> Unit,
  onAdjustBrightnessDelta: (Float) -> Unit,
  onAdjustVolumeDelta: (Float) -> Unit,
  onOpenFiles: () -> Unit,
  onOpenStreamUrl: () -> Unit,
  onOpenEqualizer: () -> Unit,
  onStopStream: () -> Unit = {}
) {
  val tokens = LocalAdbTokens.current
  val cfg = uiState.settings
  val adj = uiState.videoAdjustments
  val activeMedia = playbackState.activeMedia
  val isEmbedStream = !playbackState.streamEmbedUrl.isNullOrBlank()
  val hasVideo = activeMedia != null || playbackState.networkStreamUrl != null || isEmbedStream

  var controlsVisible by remember { mutableStateOf(true) }
  var interactionNonce by remember { mutableStateOf(0) }
  var stageSize by remember { mutableStateOf(IntSize.Zero) }
  var showTrackSheet by remember { mutableStateOf(false) }
  var showEffectsSheet by remember { mutableStateOf(false) }
  var showSpeedDialog by remember { mutableStateOf(false) }
  var showBookmarksSheet by remember { mutableStateOf(false) }

  LaunchedEffect(controlsVisible, playbackState.isPlaying, interactionNonce, uiState.isFullscreen, cfg.controlsAutoHideMs) {
    if (controlsVisible && playbackState.isPlaying && (uiState.isFullscreen || cfg.controlsAutoHideMs > 0)) {
      delay(cfg.controlsAutoHideMs.toLong().coerceIn(1500L, 12000L))
      controlsVisible = false
    }
  }

  val videoRatio = remember(playbackState.videoWidth, playbackState.videoHeight, cfg.aspectMode) {
    when (cfg.aspectMode) {
      AspectMode.RATIO_16_9 -> 16f / 9f
      AspectMode.RATIO_4_3 -> 4f / 3f
      else -> {
        val w = playbackState.videoWidth
        val h = playbackState.videoHeight
        if (w > 0 && h > 0) w.toFloat() / h.toFloat() else 16f / 9f
      }
    }
  }

  val externalLines = remember(playbackState.externalSubCues, playbackState.positionMs, cfg.subtitleDelayMs, cfg.subtitlesEnabled) {
    if (!cfg.subtitlesEnabled || playbackState.externalSubCues.isEmpty()) {
      emptyList()
    } else {
      SubtitleParser.findActiveCues(playbackState.externalSubCues, playbackState.positionMs, cfg.subtitleDelayMs).map { it.text }
    }
  }
  val activeSubLines = if (externalLines.isNotEmpty()) externalLines else if (cfg.subtitlesEnabled) playbackState.embeddedSubLines else emptyList()

  val embedUrl = playbackState.streamEmbedUrl
  if (!embedUrl.isNullOrBlank()) {
    val platformLabel = playbackState.streamPlatform ?: "Web Stream"
    val appEmbedHeaders = remember { mapOf("Referer" to "https://com.adb.videoplayer/") }
    Column(
      modifier = Modifier
        .fillMaxSize()
        .background(Color.Black)
    ) {
      Row(
        modifier = Modifier
          .fillMaxWidth()
          .background(Color(0xEE0D0F16))
          .padding(horizontal = 10.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp)
      ) {
        BadgeChip(text = platformLabel, highlighted = true)
        Text(
          text = playbackState.networkStreamUrl ?: embedUrl,
          color = Color.LightGray,
          fontSize = 11.sp,
          maxLines = 1,
          overflow = TextOverflow.Ellipsis,
          modifier = Modifier.weight(1f)
        )
        TextButton(
          onClick = onOpenStreamUrl,
          contentPadding = PaddingValues(horizontal = 8.dp, vertical = 2.dp)
        ) {
          Text("Stream", color = tokens.accent, fontSize = 11.sp, fontWeight = FontWeight.Bold)
        }
        IconButton(onClick = onToggleFullscreen, modifier = Modifier.size(30.dp)) {
          Icon(
            imageVector = if (uiState.isFullscreen) Icons.Default.FullscreenExit else Icons.Default.Fullscreen,
            contentDescription = "Fullscreen",
            tint = Color.White,
            modifier = Modifier.size(18.dp)
          )
        }
        TextButton(
          onClick = onStopStream,
          contentPadding = PaddingValues(horizontal = 8.dp, vertical = 2.dp)
        ) {
          Text("Stop", color = Color(0xFFFCA5A5), fontSize = 11.sp, fontWeight = FontWeight.Bold)
        }
      }

      AndroidView(
        modifier = Modifier
          .weight(1f)
          .fillMaxWidth()
          .background(Color.Black),
        factory = { ctx: Context ->
          WebView(ctx).apply {
            setBackgroundColor(android.graphics.Color.BLACK)
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false
            settings.loadWithOverviewMode = true
            settings.useWideViewPort = true
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            settings.userAgentString = settings.userAgentString.replace("; wv", "")
            webChromeClient = WebChromeClient()
            webViewClient = object : WebViewClient() {
              override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val scheme = request?.url?.scheme?.lowercase() ?: return true
                return scheme != "http" && scheme != "https"
              }
            }
            tag = embedUrl
            loadUrl(embedUrl, appEmbedHeaders)
          }
        },
        update = { wv ->
          if (wv.tag != embedUrl) {
            wv.tag = embedUrl
            wv.loadUrl(embedUrl, appEmbedHeaders)
          }
        }
      )
    }
    return
  }

  Box(
    modifier = Modifier
      .fillMaxSize()
      .background(Color.Black)
      .onSizeChanged { stageSize = it }
      .pointerInput(hasVideo, cfg.doubleTapSeekEnabled, cfg.skipBackSec, cfg.skipForwardSec) {
        detectTapGestures(
          onTap = {
            controlsVisible = !controlsVisible
            interactionNonce++
          },
          onDoubleTap = { offset ->
            if (!hasVideo || !cfg.doubleTapSeekEnabled) return@detectTapGestures
            val width = stageSize.width.coerceAtLeast(1)
            if (offset.x < width * 0.42f) {
              onSkipSec(-cfg.skipBackSec)
            } else if (offset.x > width * 0.58f) {
              onSkipSec(cfg.skipForwardSec)
            } else {
              onTogglePlay()
            }
          }
        )
      }
      .pointerInput(hasVideo, cfg.swipeBrightnessEnabled, cfg.swipeVolumeEnabled, cfg.gestureSensitivity) {
        detectVerticalDragGestures { change, dragAmount ->
          if (!hasVideo) return@detectVerticalDragGestures
          val width = stageSize.width.coerceAtLeast(1)
          val height = stageSize.height.coerceAtLeast(1).toFloat()
          val deltaNorm = (-dragAmount / height) * cfg.gestureSensitivity * 1.4f
          if (change.position.x < width * 0.5f && cfg.swipeBrightnessEnabled) {
            onAdjustBrightnessDelta(deltaNorm)
          } else if (change.position.x >= width * 0.5f && cfg.swipeVolumeEnabled) {
            onAdjustVolumeDelta(deltaNorm)
          }
        }
      }
  ) {
    // Hardware-accelerated ExoPlayer TextureView supporting zoom, rotation, flip, & ColorMatrix
    val stageMod = when (cfg.aspectMode) {
      AspectMode.FILL, AspectMode.STRETCH -> Modifier.fillMaxSize()
      else -> Modifier.align(Alignment.Center).fillMaxWidth().aspectRatio(videoRatio)
    }

    AndroidView(
      modifier = stageMod.graphicsLayer {
        val zoom = if (cfg.aspectMode == AspectMode.ZOOM) maxOf(uiState.zoomScale, 1.32f) else uiState.zoomScale
        scaleX = zoom * if (adj.flipHorizontal) -1f else 1f
        scaleY = zoom
        rotationZ = adj.rotationDeg.toFloat()
      },
      factory = { ctx: Context ->
        TextureView(ctx).also { tv ->
          applyColorFilter(tv, adj)
          onAttachTexture(tv)
        }
      },
      update = { tv ->
        applyColorFilter(tv, adj)
        onAttachTexture(tv)
      }
    )

    if (!hasVideo) {
      Column(
        modifier = Modifier.align(Alignment.Center).padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(12.dp)
      ) {
        Box(
          modifier = Modifier.size(68.dp).clip(CircleShape).background(tokens.accent),
          contentAlignment = Alignment.Center
        ) {
          Icon(Icons.Default.PlayArrow, contentDescription = null, tint = Color.White, modifier = Modifier.size(38.dp))
        }
        Text("ADB Video Player Stage", color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 18.sp)
        Text(
          "Pick a local MP4, MKV, AVI, MOV, WebM video or stream a network URL. Double-tap left/right to skip ±${cfg.skipBackSec}s / ±${cfg.skipForwardSec}s.",
          color = Color.LightGray,
          fontSize = 12.sp,
          textAlign = TextAlign.Center
        )
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
          Button(onClick = onOpenFiles, colors = ButtonDefaults.buttonColors(containerColor = tokens.accent, contentColor = Color.White)) {
            Text("Open Video")
          }
          OutlinedButton(onClick = onOpenStreamUrl, border = BorderStroke(1.dp, tokens.accent)) {
            Text("Network URL", color = Color.White)
          }
        }
      }
    }

    // Customizable Subtitle Overlay
    if (activeSubLines.isNotEmpty()) {
      val subTextColor = ColorUtils.parseHexColor(cfg.subtitleTextColorHex, Color.White)
      val subBgColor = ColorUtils.parseHexColor(cfg.subtitleBgColorHex, Color.Black).copy(alpha = cfg.subtitleBgOpacity.coerceIn(0f, 1f))
      Box(
        modifier = Modifier
          .align(Alignment.BottomCenter)
          .padding(bottom = cfg.subtitleBottomOffsetDp.dp + if (controlsVisible) 88.dp else 12.dp, start = 16.dp, end = 16.dp)
          .clip(RoundedCornerShape(6.dp))
          .background(subBgColor)
          .padding(horizontal = 10.dp, vertical = 5.dp)
      ) {
        Text(
          text = activeSubLines.joinToString("\n"),
          color = subTextColor,
          fontSize = cfg.subtitleFontSizeSp.sp,
          fontWeight = FontWeight.SemiBold,
          textAlign = TextAlign.Center
        )
      }
    }

    // OSD Notification Pill
    playbackState.osdMessage?.let { osd ->
      Surface(
        modifier = Modifier.align(Alignment.Center),
        shape = RoundedCornerShape(10.dp),
        color = Color(0xCC090A0E),
        border = BorderStroke(1.dp, tokens.accent)
      ) {
        Text(osd, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 14.sp, modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp))
      }
    }

    playbackState.errorMessage?.let { err ->
      Surface(
        modifier = Modifier.align(Alignment.TopCenter).padding(top = 64.dp, start = 16.dp, end = 16.dp),
        color = Color(0xDD991B1B),
        shape = RoundedCornerShape(8.dp)
      ) {
        Text(err, color = Color.White, fontSize = 12.sp, modifier = Modifier.padding(10.dp))
      }
    }

    // Top HUD Overlay
    AnimatedVisibility(
      visible = controlsVisible || !hasVideo,
      enter = fadeIn(),
      exit = fadeOut(),
      modifier = Modifier.align(Alignment.TopCenter)
    ) {
      Row(
        modifier = Modifier
          .fillMaxWidth()
          .background(Color(0xB8050608))
          .padding(horizontal = 10.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically
      ) {
        Column(modifier = Modifier.weight(1f)) {
          Text(
            text = activeMedia?.fileName ?: playbackState.networkStreamUrl ?: "Ready",
            color = Color.White,
            fontWeight = FontWeight.Bold,
            fontSize = 13.sp,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
          )
          if (activeMedia != null && activeMedia.width > 0) {
            Text(
              text = "${activeMedia.width}×${activeMedia.height} • ${Formatters.formatResolutionTag(activeMedia.width, activeMedia.height)} • ${playbackState.playbackSpeed}x",
              color = Color.LightGray,
              fontSize = 10.sp
            )
          }
        }
        if (activeMedia != null) {
          IconButton(onClick = { onToggleFavorite(activeMedia.id) }, modifier = Modifier.size(34.dp)) {
            Icon(
              if (activeMedia.isFavorite) Icons.Default.Favorite else Icons.Default.FavoriteBorder,
              contentDescription = "Favorite",
              tint = if (activeMedia.isFavorite) tokens.accent else Color.White
            )
          }
          IconButton(onClick = { onDeleteActiveMedia(activeMedia) }, modifier = Modifier.size(34.dp)) {
            Icon(Icons.Default.Delete, contentDescription = "Delete Video", tint = Color(0xFFFF4D67))
          }
        }
        IconButton(onClick = { showTrackSheet = true }, modifier = Modifier.size(34.dp)) {
          Icon(Icons.Default.Subtitles, contentDescription = "Tracks & Subtitles", tint = Color.White)
        }
        IconButton(onClick = { showEffectsSheet = true }, modifier = Modifier.size(34.dp)) {
          Icon(Icons.Default.Tune, contentDescription = "Video Effects", tint = Color.White)
        }
        IconButton(onClick = onOpenEqualizer, modifier = Modifier.size(34.dp)) {
          Icon(Icons.Default.Equalizer, contentDescription = "Equalizer", tint = tokens.accent)
        }
        IconButton(onClick = onEnterPip, modifier = Modifier.size(34.dp)) {
          Icon(Icons.Default.PictureInPictureAlt, contentDescription = "PiP", tint = Color.White)
        }
      }
    }

    // Bottom Docked Controls
    AnimatedVisibility(
      visible = controlsVisible || !hasVideo,
      enter = fadeIn(),
      exit = fadeOut(),
      modifier = Modifier.align(Alignment.BottomCenter)
    ) {
      Column(
        modifier = Modifier
          .fillMaxWidth()
          .background(Color(0xD6050608))
          .padding(horizontal = 10.dp, vertical = 8.dp)
      ) {
        val dur = playbackState.durationMs.coerceAtLeast(1L)
        Row(verticalAlignment = Alignment.CenterVertically) {
          Text(Formatters.formatDurationMs(playbackState.positionMs), color = Color.White, fontSize = 11.sp, modifier = Modifier.width(48.dp))
          Slider(
            value = (playbackState.positionMs.toFloat() / dur.toFloat()).coerceIn(0f, 1f),
            onValueChange = { pct ->
              interactionNonce++
              onSeekTo((pct * dur).toLong())
            },
            enabled = hasVideo,
            modifier = Modifier.weight(1f),
            colors = SliderDefaults.colors(thumbColor = tokens.accent, activeTrackColor = tokens.accent)
          )
          Text(Formatters.formatDurationMs(playbackState.durationMs), color = Color.White, fontSize = 11.sp, textAlign = TextAlign.End, modifier = Modifier.width(48.dp))
        }

        Row(
          modifier = Modifier.fillMaxWidth(),
          horizontalArrangement = Arrangement.SpaceEvenly,
          verticalAlignment = Alignment.CenterVertically
        ) {
          IconButton(onClick = { onStepQueue(-1); interactionNonce++ }) {
            Icon(Icons.Default.SkipPrevious, contentDescription = "Previous", tint = Color.White)
          }
          if (cfg.showQuickSkipButtons) {
            IconButton(onClick = { onSkipSec(-cfg.skipBackSec); interactionNonce++ }) {
              Icon(Icons.Default.Replay5, contentDescription = "-${cfg.skipBackSec}s", tint = Color.White)
            }
          }
          if (cfg.showFrameStepButtons) {
            IconButton(onClick = { onStepFrame(-1); interactionNonce++ }, modifier = Modifier.size(32.dp)) {
              Icon(Icons.Default.ChevronLeft, contentDescription = "Prev Frame", tint = Color.LightGray)
            }
          }
          IconButton(
            onClick = { onTogglePlay(); interactionNonce++ },
            modifier = Modifier.size(46.dp).clip(CircleShape).background(tokens.accent)
          ) {
            Icon(
              if (playbackState.isPlaying) Icons.Default.Pause else Icons.Default.PlayArrow,
              contentDescription = "Play/Pause",
              tint = Color.White,
              modifier = Modifier.size(28.dp)
            )
          }
          if (cfg.showFrameStepButtons) {
            IconButton(onClick = { onStepFrame(1); interactionNonce++ }, modifier = Modifier.size(32.dp)) {
              Icon(Icons.Default.ChevronRight, contentDescription = "Next Frame", tint = Color.LightGray)
            }
          }
          if (cfg.showQuickSkipButtons) {
            IconButton(onClick = { onSkipSec(cfg.skipForwardSec); interactionNonce++ }) {
              Icon(Icons.Default.Forward5, contentDescription = "+${cfg.skipForwardSec}s", tint = Color.White)
            }
          }
          IconButton(onClick = { onStepQueue(1); interactionNonce++ }) {
            Icon(Icons.Default.SkipNext, contentDescription = "Next", tint = Color.White)
          }
        }

        // Quick Action Pill Row
        Row(
          modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
          horizontalArrangement = Arrangement.spacedBy(6.dp),
          verticalAlignment = Alignment.CenterVertically
        ) {
          OutlinedButton(
            onClick = { showSpeedDialog = true },
            contentPadding = PaddingValues(horizontal = 8.dp, vertical = 2.dp),
            border = BorderStroke(1.dp, tokens.borderSubtle)
          ) {
            Icon(Icons.Default.Speed, contentDescription = null, modifier = Modifier.size(14.dp), tint = Color.White)
            Spacer(Modifier.width(4.dp))
            Text("${playbackState.playbackSpeed}x", fontSize = 11.sp, color = Color.White)
          }
          if (cfg.showAbLoopButton) {
            val abActive = playbackState.pointAMs != null
            OutlinedButton(
              onClick = onToggleAbLoop,
              contentPadding = PaddingValues(horizontal = 8.dp, vertical = 2.dp),
              border = BorderStroke(1.dp, if (abActive) tokens.accent else tokens.borderSubtle)
            ) {
              Text(
                text = when {
                  playbackState.pointBMs != null -> "A-B Loop"
                  playbackState.pointAMs != null -> "Set B"
                  else -> "A-B"
                },
                fontSize = 11.sp,
                color = if (abActive) tokens.accent else Color.White
              )
            }
          }
          IconButton(onClick = onCycleAspect, modifier = Modifier.size(32.dp)) {
            Icon(Icons.Default.AspectRatio, contentDescription = "Aspect: ${cfg.aspectMode.label}", tint = Color.White)
          }
          IconButton(onClick = onToggleRepeat, modifier = Modifier.size(32.dp)) {
            Icon(
              if (cfg.repeatMode == RepeatMode.ONE) Icons.Default.RepeatOne else Icons.Default.Repeat,
              contentDescription = "Repeat",
              tint = if (cfg.repeatMode != RepeatMode.OFF) tokens.accent else Color.White
            )
          }
          IconButton(onClick = onToggleShuffle, modifier = Modifier.size(32.dp)) {
            Icon(Icons.Default.Shuffle, contentDescription = "Shuffle", tint = if (cfg.shuffle) tokens.accent else Color.White)
          }
          IconButton(onClick = { showBookmarksSheet = true }, modifier = Modifier.size(32.dp)) {
            Icon(Icons.Default.BookmarkAdd, contentDescription = "Bookmarks", tint = Color.White)
          }
          IconButton(onClick = onCaptureScreenshot, modifier = Modifier.size(32.dp)) {
            Icon(Icons.Default.CameraAlt, contentDescription = "Screenshot", tint = Color.White)
          }
          IconButton(onClick = onToggleFullscreen, modifier = Modifier.size(32.dp)) {
            Icon(
              if (uiState.isFullscreen) Icons.Default.FullscreenExit else Icons.Default.Fullscreen,
              contentDescription = "Fullscreen",
              tint = tokens.accent
            )
          }
        }
      }
    }
  }

  // Speed Sheet
  if (showSpeedDialog) {
    val speeds = listOf(0.25f, 0.5f, 0.75f, 1.0f, 1.25f, 1.5f, 2.0f, 3.0f, 4.0f)
    AlertDialog(
      onDismissRequest = { showSpeedDialog = false },
      containerColor = tokens.surface,
      title = { Text("Playback Speed", color = tokens.textPrimary) },
      text = {
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
          speeds.chunked(3).forEach { row ->
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
              row.forEach { spd ->
                val isSel = kotlin.math.abs(playbackState.playbackSpeed - spd) < 0.01f
                Button(
                  onClick = {
                    onChangeSpeed(spd)
                    showSpeedDialog = false
                  },
                  modifier = Modifier.weight(1f),
                  colors = ButtonDefaults.buttonColors(
                    containerColor = if (isSel) tokens.accent else tokens.card,
                    contentColor = Color.White
                  )
                ) {
                  Text("${spd}x", fontSize = 12.sp)
                }
              }
            }
          }
        }
      },
      confirmButton = {},
      dismissButton = { TextButton(onClick = { showSpeedDialog = false }) { Text("Close") } }
    )
  }

  // Audio & Subtitle Track Sheet
  if (showTrackSheet) {
    AlertDialog(
      onDismissRequest = { showTrackSheet = false },
      containerColor = tokens.surface,
      title = { Text("Audio & Subtitles", color = tokens.textPrimary, fontWeight = FontWeight.Bold) },
      text = {
        Column(modifier = Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
          Text("Audio Tracks", color = tokens.accent, fontWeight = FontWeight.Bold, fontSize = 12.sp)
          if (playbackState.audioTracks.isEmpty()) {
            Text("Default Audio Stream", color = tokens.textSecondary, fontSize = 12.sp)
          } else {
            playbackState.audioTracks.forEach { opt ->
              Row(
                modifier = Modifier
                  .fillMaxWidth()
                  .clip(RoundedCornerShape(8.dp))
                  .background(if (opt.isSelected) tokens.accentSoft else tokens.card)
                  .clickable { onSelectAudioTrack(opt) }
                  .padding(10.dp),
                verticalAlignment = Alignment.CenterVertically
              ) {
                Icon(Icons.Default.Audiotrack, contentDescription = null, tint = if (opt.isSelected) tokens.accent else tokens.textSecondary, modifier = Modifier.size(16.dp))
                Spacer(Modifier.width(8.dp))
                Text("${opt.label} (${opt.language})", color = tokens.textPrimary, fontSize = 12.sp)
              }
            }
          }

          Spacer(Modifier.height(6.dp))
          Text("Subtitles & Sync", color = tokens.accent, fontWeight = FontWeight.Bold, fontSize = 12.sp)
          Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Button(
              onClick = onPickExternalSubtitle,
              colors = ButtonDefaults.buttonColors(containerColor = tokens.accent, contentColor = Color.White)
            ) {
              Text("Load .SRT/.ASS", fontSize = 11.sp)
            }
            OutlinedButton(onClick = {
              onSelectSubtitleTrack(null)
              onClearExternalSubtitle()
            }) {
              Text("Disable Subs", fontSize = 11.sp)
            }
          }
          playbackState.activeExternalSubName?.let { subName ->
            BadgeChip("Loaded: $subName", highlighted = true)
          }
          playbackState.subtitleTracks.forEach { opt ->
            Row(
              modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(8.dp))
                .background(if (opt.isSelected) tokens.accentSoft else tokens.card)
                .clickable { onSelectSubtitleTrack(opt) }
                .padding(10.dp)
            ) {
              Text("${opt.label} (${opt.language})", color = tokens.textPrimary, fontSize = 12.sp)
            }
          }
          Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween, modifier = Modifier.fillMaxWidth()) {
            Text("Sync Delay: ${Formatters.formatDelayMs(cfg.subtitleDelayMs)}", color = tokens.textSecondary, fontSize = 12.sp)
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
              OutlinedButton(onClick = { onChangeSubtitleDelay(cfg.subtitleDelayMs - 250) }, contentPadding = PaddingValues(horizontal = 8.dp)) {
                Text("-0.25s", fontSize = 11.sp)
              }
              OutlinedButton(onClick = { onChangeSubtitleDelay(cfg.subtitleDelayMs + 250) }, contentPadding = PaddingValues(horizontal = 8.dp)) {
                Text("+0.25s", fontSize = 11.sp)
              }
            }
          }
        }
      },
      confirmButton = { TextButton(onClick = { showTrackSheet = false }) { Text("Done") } }
    )
  }

  // Video Effects, Zoom & Color Grading Sheet
  if (showEffectsSheet) {
    AlertDialog(
      onDismissRequest = { showEffectsSheet = false },
      containerColor = tokens.surface,
      title = { Text("Video Adjustments & Zoom", color = tokens.textPrimary, fontWeight = FontWeight.Bold) },
      text = {
        Column(modifier = Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
          EffectSlider("Brightness", adj.brightness, -0.5f..0.5f) { v -> onUpdateVideoAdjustments { it.copy(brightness = v) } }
          EffectSlider("Contrast", adj.contrast, 0.5f..2.0f) { v -> onUpdateVideoAdjustments { it.copy(contrast = v) } }
          EffectSlider("Saturation", adj.saturation, 0.0f..2.0f) { v -> onUpdateVideoAdjustments { it.copy(saturation = v) } }
          EffectSlider("Zoom (${String.format("%.1f", uiState.zoomScale)}x)", uiState.zoomScale, 0.5f..2.5f, onChangeZoom)

          Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
            OutlinedButton(
              onClick = { onUpdateVideoAdjustments { it.copy(rotationDeg = (it.rotationDeg + 90) % 360) } },
              modifier = Modifier.weight(1f)
            ) {
              Icon(Icons.Default.RotateRight, contentDescription = null, modifier = Modifier.size(15.dp))
              Spacer(Modifier.width(4.dp))
              Text("Rotate ${adj.rotationDeg}°", fontSize = 11.sp)
            }
            OutlinedButton(
              onClick = { onUpdateVideoAdjustments { it.copy(flipHorizontal = !it.flipHorizontal) } },
              modifier = Modifier.weight(1f)
            ) {
              Text(if (adj.flipHorizontal) "Mirrored ON" else "Mirror Flip", fontSize = 11.sp)
            }
          }
        }
      },
      confirmButton = {
        Row {
          TextButton(onClick = {
            onUpdateVideoAdjustments { VideoAdjustments() }
            onChangeZoom(1f)
          }) {
            Text("Reset")
          }
          Button(
            onClick = { showEffectsSheet = false },
            colors = ButtonDefaults.buttonColors(containerColor = tokens.accent, contentColor = Color.White)
          ) {
            Text("Done")
          }
        }
      }
    )
  }

  // Bookmarks Dialog
  if (showBookmarksSheet) {
    AlertDialog(
      onDismissRequest = { showBookmarksSheet = false },
      containerColor = tokens.surface,
      title = { Text("Timestamp Bookmarks", color = tokens.textPrimary, fontWeight = FontWeight.Bold) },
      text = {
        Column(modifier = Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(6.dp)) {
          Button(
            onClick = onBookmarkCurrent,
            enabled = activeMedia != null,
            modifier = Modifier.fillMaxWidth(),
            colors = ButtonDefaults.buttonColors(containerColor = tokens.accent, contentColor = Color.White)
          ) {
            Text("+ Bookmark Current (${Formatters.formatDurationMs(playbackState.positionMs)})")
          }
          uiState.bookmarks.forEach { bm ->
            Row(
              modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(8.dp))
                .background(tokens.card)
                .clickable {
                  onJumpBookmark(bm.positionMs)
                  showBookmarksSheet = false
                }
                .padding(horizontal = 10.dp, vertical = 8.dp),
              verticalAlignment = Alignment.CenterVertically
            ) {
              Column(modifier = Modifier.weight(1f)) {
                Text(bm.label, color = tokens.textPrimary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                Text(Formatters.formatDurationMs(bm.positionMs), color = tokens.accent, fontSize = 11.sp)
              }
              IconButton(onClick = { onDeleteBookmark(bm.id) }, modifier = Modifier.size(28.dp)) {
                Icon(Icons.Default.Delete, contentDescription = "Delete Bookmark", tint = Color(0xFFFF4D67), modifier = Modifier.size(16.dp))
              }
            }
          }
        }
      },
      confirmButton = { TextButton(onClick = { showBookmarksSheet = false }) { Text("Close") } }
    )
  }
}

@Composable
private fun EffectSlider(label: String, value: Float, range: ClosedFloatingPointRange<Float>, onChange: (Float) -> Unit) {
  val tokens = LocalAdbTokens.current
  Column {
    Text(label, color = tokens.textSecondary, fontSize = 11.sp)
    Slider(
      value = value.coerceIn(range.start, range.endInclusive),
      onValueChange = onChange,
      valueRange = range,
      colors = SliderDefaults.colors(thumbColor = tokens.accent, activeTrackColor = tokens.accent)
    )
  }
}

private fun applyColorFilter(tv: TextureView, adj: VideoAdjustments) {
  val isDefault = adj.brightness == 0f && adj.contrast == 1f && adj.saturation == 1f
  if (isDefault) {
    tv.setLayerType(View.LAYER_TYPE_NONE, null)
    return
  }
  val satMatrix = ColorMatrix().apply { setSaturation(adj.saturation) }
  val c = adj.contrast
  val t = ((-0.5f * c + 0.5f) + adj.brightness) * 255f
  val bcMatrix = ColorMatrix(
    floatArrayOf(
      c, 0f, 0f, 0f, t,
      0f, c, 0f, 0f, t,
      0f, 0f, c, 0f, t,
      0f, 0f, 0f, 1f, 0f
    )
  )
  satMatrix.postConcat(bcMatrix)
  val paint = Paint().apply { colorFilter = ColorMatrixColorFilter(satMatrix) }
  tv.setLayerType(View.LAYER_TYPE_HARDWARE, paint)
}
