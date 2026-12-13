package com.adb.videoplayer

import android.Manifest
import android.app.Activity
import android.app.PictureInPictureParams
import android.content.Context
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.OpenableColumns
import android.util.Rational
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ChevronLeft
import androidx.compose.material.icons.filled.ChevronRight
import androidx.compose.material.icons.filled.Equalizer
import androidx.compose.material.icons.filled.Language
import androidx.compose.material.icons.filled.LibraryMusic
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.PlayCircle
import androidx.compose.material.icons.filled.Psychology
import androidx.compose.material.icons.filled.QueueMusic
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.VideoLibrary
import androidx.compose.material.icons.filled.ViewModule
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import com.adb.videoplayer.util.StreamResolveOutcome
import com.adb.videoplayer.util.StreamUrlResolver
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import com.adb.videoplayer.model.AppTab
import com.adb.videoplayer.model.AspectMode
import com.adb.videoplayer.model.OrientationLock
import com.adb.videoplayer.model.RepeatMode
import com.adb.videoplayer.ui.components.DeleteConfirmDialog
import com.adb.videoplayer.ui.components.MiniNowPlayingBar
import com.adb.videoplayer.ui.screens.EqualizerScreen
import com.adb.videoplayer.ui.screens.LibraryScreen
import com.adb.videoplayer.ui.screens.PlayerScreen
import com.adb.videoplayer.ui.screens.PlaylistsScreen
import com.adb.videoplayer.ui.screens.QueueImportScreen
import com.adb.videoplayer.ui.screens.SettingsScreen
import com.adb.videoplayer.ui.screens.SmartVisionScreen
import com.adb.videoplayer.ui.theme.AdbDynamicTheme
import com.adb.videoplayer.ui.theme.LocalAdbTokens

class MainActivity : ComponentActivity() {
  private val viewModel: MainViewModel by viewModels()

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    enableEdgeToEdge()
    handleIncomingIntent(intent)

    setContent {
      val uiState by viewModel.uiState.collectAsState()
      val playbackState by viewModel.playbackState.collectAsState()

      AdbDynamicTheme(settings = uiState.settings) {
        AdbMainShell(
          activity = this,
          viewModel = viewModel,
          uiState = uiState,
          playbackState = playbackState
        )
      }
    }
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    handleIncomingIntent(intent)
  }

  override fun onUserLeaveHint() {
    super.onUserLeaveHint()
    val st = viewModel.uiState.value
    val pb = viewModel.playbackState.value
    if (st.settings.pipOnBackground && st.activeTab == AppTab.PLAYER && pb.isPlaying) {
      enterPipSafely()
    }
  }

  fun enterPipSafely() {
    val pb = viewModel.playbackState.value
    val w = pb.videoWidth.coerceAtLeast(16)
    val h = pb.videoHeight.coerceAtLeast(9)
    try {
      val params = PictureInPictureParams.Builder()
        .setAspectRatio(Rational(w.coerceIn(1, 239), h.coerceIn(1, 239)))
        .build()
      enterPictureInPictureMode(params)
    } catch (_: Exception) {
    }
  }

  private fun handleIncomingIntent(intent: Intent?) {
    val dataUri = intent?.data ?: return
    if (intent.action == Intent.ACTION_VIEW) {
      viewModel.playUriDirect(dataUri)
    }
  }
}

private fun requiredPermissionsForApi(): Array<String> = when {
  Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE -> arrayOf(
    Manifest.permission.READ_MEDIA_VIDEO,
    Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED
  )
  Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU -> arrayOf(
    Manifest.permission.READ_MEDIA_VIDEO
  )
  Build.VERSION.SDK_INT <= Build.VERSION_CODES.Q -> arrayOf(
    Manifest.permission.READ_EXTERNAL_STORAGE,
    Manifest.permission.WRITE_EXTERNAL_STORAGE
  )
  else -> arrayOf(Manifest.permission.READ_EXTERNAL_STORAGE)
}

private fun hasVideoPermission(context: Context): Boolean {
  return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
    val full = ContextCompat.checkSelfPermission(context, Manifest.permission.READ_MEDIA_VIDEO) == PackageManager.PERMISSION_GRANTED
    val partial = Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE &&
      ContextCompat.checkSelfPermission(context, Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED) == PackageManager.PERMISSION_GRANTED
    full || partial
  } else {
    ContextCompat.checkSelfPermission(context, Manifest.permission.READ_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED
  }
}

private fun iconForTab(tab: AppTab): ImageVector = when (tab) {
  AppTab.LIBRARY -> Icons.Default.VideoLibrary
  AppTab.PLAYLISTS -> Icons.Default.LibraryMusic
  AppTab.PLAYER -> Icons.Default.PlayCircle
  AppTab.QUEUE -> Icons.Default.QueueMusic
  AppTab.VISION -> Icons.Default.Psychology
  AppTab.EQUALIZER -> Icons.Default.Equalizer
  AppTab.SETTINGS -> Icons.Default.Settings
}

@Composable
private fun AdbMainShell(
  activity: MainActivity,
  viewModel: MainViewModel,
  uiState: AppUiState,
  playbackState: com.adb.videoplayer.player.PlaybackUiState
) {
  val tokens = LocalAdbTokens.current
  val context = LocalContext.current
  val snackbarHostState = remember { SnackbarHostState() }
  val pendingDeleteSender by viewModel.pendingDeleteIntent.collectAsState()
  var showNetworkStreamDialog by remember { mutableStateOf(false) }
  var showWindowsNavDialog by remember { mutableStateOf(false) }
  var pendingImportPlaylistId by remember { mutableStateOf<String?>(null) }

  // Permissions Launcher (Android 9 through Android 16)
  val permissionLauncher = rememberLauncherForActivityResult(
    ActivityResultContracts.RequestMultiplePermissions()
  ) {
    viewModel.setHasStoragePermission(hasVideoPermission(context))
  }

  LaunchedEffect(Unit) {
    val granted = hasVideoPermission(context)
    viewModel.setHasStoragePermission(granted)
    if (!granted) {
      permissionLauncher.launch(requiredPermissionsForApi())
    }
  }

  // MediaStore Delete Request Launcher (Android 10-16 system confirmation sheet)
  val deleteIntentLauncher = rememberLauncherForActivityResult(
    ActivityResultContracts.StartIntentSenderForResult()
  ) { res ->
    viewModel.onDeviceDeleteIntentCompleted(res.resultCode == Activity.RESULT_OK)
  }

  LaunchedEffect(pendingDeleteSender) {
    pendingDeleteSender?.let { sender ->
      deleteIntentLauncher.launch(IntentSenderRequest.Builder(sender).build())
    }
  }

  // File & Folder Pickers
  val pickFilesLauncher = rememberLauncherForActivityResult(
    ActivityResultContracts.OpenMultipleDocuments()
  ) { uris ->
    val targetPl = pendingImportPlaylistId
    pendingImportPlaylistId = null
    if (uris.isNotEmpty()) {
      viewModel.importPickedUris(uris, targetPl)
    }
  }

  val pickFolderLauncher = rememberLauncherForActivityResult(
    ActivityResultContracts.OpenDocumentTree()
  ) { treeUri ->
    if (treeUri != null) {
      viewModel.importFolderTreeUri(treeUri)
    }
  }

  val pickSubtitleLauncher = rememberLauncherForActivityResult(
    ActivityResultContracts.OpenDocument()
  ) { uri ->
    if (uri != null) {
      var name = uri.lastPathSegment ?: "subtitles.srt"
      context.contentResolver.query(uri, null, null, null, null)?.use { c ->
        if (c.moveToFirst()) {
          val idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
          if (idx >= 0) name = c.getString(idx) ?: name
        }
      }
      viewModel.playback.loadExternalSubtitle(uri, name)
    }
  }

  val exportBackupLauncher = rememberLauncherForActivityResult(
    ActivityResultContracts.CreateDocument("application/json")
  ) { uri ->
    if (uri != null) {
      val json = viewModel.exportBackupJson()
      context.contentResolver.openOutputStream(uri)?.bufferedWriter()?.use { it.write(json) }
      viewModel.showMessage("Exported customization & playlists")
    }
  }

  val importBackupLauncher = rememberLauncherForActivityResult(
    ActivityResultContracts.OpenDocument()
  ) { uri ->
    if (uri != null) {
      val raw = context.contentResolver.openInputStream(uri)?.bufferedReader()?.use { it.readText() }
      if (raw != null) {
        if (!viewModel.importBackupJson(raw)) {
          viewModel.showMessage("Invalid backup JSON file")
        }
      }
    }
  }

  // Immersive Fullscreen & Orientation Lock Controller
  LaunchedEffect(uiState.isFullscreen, uiState.activeTab, uiState.settings.orientationLock) {
    val window = activity.window
    val controller = WindowCompat.getInsetsController(window, window.decorView)
    if (uiState.isFullscreen && uiState.activeTab == AppTab.PLAYER) {
      controller.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
      controller.hide(WindowInsetsCompat.Type.systemBars())
    } else {
      controller.show(WindowInsetsCompat.Type.systemBars())
    }

    activity.requestedOrientation = when {
      uiState.activeTab == AppTab.PLAYER && uiState.settings.orientationLock == OrientationLock.LANDSCAPE ->
        ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
      uiState.activeTab == AppTab.PLAYER && uiState.settings.orientationLock == OrientationLock.PORTRAIT ->
        ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
      uiState.isFullscreen && uiState.activeTab == AppTab.PLAYER ->
        ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
      else -> ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
    }
  }

  DisposableEffect(Unit) {
    onDispose {
      WindowCompat.getInsetsController(activity.window, activity.window.decorView).show(WindowInsetsCompat.Type.systemBars())
    }
  }

  LaunchedEffect(uiState.snackbarMessage) {
    uiState.snackbarMessage?.let { msg ->
      snackbarHostState.showSnackbar(msg)
      viewModel.clearSnackbar()
    }
  }

  val showChrome = !(uiState.isFullscreen && uiState.activeTab == AppTab.PLAYER)
  val visibleTabs = remember(uiState.settings.hiddenTabs) {
    val hidden = uiState.settings.hiddenTabs.toSet()
    AppTab.entries.filter { it !in hidden }.ifEmpty { listOf(AppTab.LIBRARY) }
  }

  LaunchedEffect(visibleTabs, uiState.activeTab) {
    if (uiState.activeTab !in visibleTabs) {
      viewModel.selectTab(visibleTabs.first())
    }
  }

  fun toggleTabVisibility(tab: AppTab) {
    val hidden = uiState.settings.hiddenTabs.toMutableList()
    if (tab in hidden) {
      hidden.remove(tab)
    } else {
      val remaining = AppTab.entries.filter { it !in hidden && it != tab }
      if (remaining.isEmpty()) {
        viewModel.showMessage("Keep at least 1 window visible")
        return
      }
      hidden.add(tab)
      if (uiState.activeTab == tab) {
        viewModel.selectTab(remaining.first())
      }
    }
    viewModel.updateSettings { it.copy(hiddenTabs = hidden) }
  }

  fun stepVisibleTab(delta: Int) {
    if (visibleTabs.size <= 1) return
    val idx = visibleTabs.indexOf(uiState.activeTab).let { if (it < 0) 0 else it }
    val next = visibleTabs[(idx + delta + visibleTabs.size) % visibleTabs.size]
    viewModel.selectTab(next)
  }

  Scaffold(
    modifier = Modifier
      .fillMaxSize()
      .background(tokens.background)
      .let { if (showChrome) it.safeDrawingPadding() else it },
    containerColor = tokens.background,
    snackbarHost = { SnackbarHost(snackbarHostState) },
    topBar = {
      if (showChrome) {
        Column(
          modifier = Modifier
            .fillMaxWidth()
            .background(tokens.surface)
        ) {
          Row(
            modifier = Modifier
              .fillMaxWidth()
              .padding(horizontal = 10.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically
          ) {
            Box(
              modifier = Modifier
                .size(28.dp)
                .clip(RoundedCornerShape(8.dp))
                .background(tokens.accent),
              contentAlignment = Alignment.Center
            ) {
              Icon(Icons.Default.PlayArrow, contentDescription = null, tint = Color.White, modifier = Modifier.size(18.dp))
            }
            Spacer(Modifier.width(8.dp))
            Text(
              text = uiState.settings.customAppTitle.ifBlank { "ADB Video Player" },
              color = tokens.textPrimary,
              fontWeight = FontWeight.ExtraBold,
              fontSize = 14.sp,
              maxLines = 1,
              overflow = TextOverflow.Ellipsis,
              modifier = Modifier.weight(1f)
            )
            if (uiState.settings.customEditionTag.isNotBlank()) {
              Box(
                modifier = Modifier
                  .clip(RoundedCornerShape(5.dp))
                  .background(tokens.accentSoft)
                  .border(1.dp, tokens.borderGlow, RoundedCornerShape(5.dp))
                  .padding(horizontal = 6.dp, vertical = 2.dp)
              ) {
                Text(uiState.settings.customEditionTag, color = tokens.accent, fontSize = 9.sp, fontWeight = FontWeight.ExtraBold)
              }
              Spacer(Modifier.width(4.dp))
            }

            IconButton(
              onClick = { showNetworkStreamDialog = true },
              modifier = Modifier.size(32.dp)
            ) {
              Icon(Icons.Default.Language, contentDescription = "Open Stream", tint = tokens.accent, modifier = Modifier.size(18.dp))
            }
            IconButton(
              onClick = { stepVisibleTab(-1) },
              enabled = visibleTabs.size > 1,
              modifier = Modifier.size(32.dp)
            ) {
              Icon(Icons.Default.ChevronLeft, contentDescription = "Previous Window", tint = tokens.textSecondary, modifier = Modifier.size(18.dp))
            }
            IconButton(
              onClick = { stepVisibleTab(1) },
              enabled = visibleTabs.size > 1,
              modifier = Modifier.size(32.dp)
            ) {
              Icon(Icons.Default.ChevronRight, contentDescription = "Next Window", tint = tokens.textSecondary, modifier = Modifier.size(18.dp))
            }
            IconButton(
              onClick = { viewModel.updateSettings { it.copy(showTopTabStrip = !it.showTopTabStrip) } },
              modifier = Modifier.size(32.dp)
            ) {
              Icon(
                imageVector = if (uiState.settings.showTopTabStrip) Icons.Default.Visibility else Icons.Default.VisibilityOff,
                contentDescription = if (uiState.settings.showTopTabStrip) "Hide Top Nav" else "Show Top Nav",
                tint = if (uiState.settings.showTopTabStrip) tokens.accent else tokens.textSecondary,
                modifier = Modifier.size(18.dp)
              )
            }
            TextButton(
              onClick = { showWindowsNavDialog = true },
              contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 8.dp, vertical = 2.dp)
            ) {
              Icon(Icons.Default.ViewModule, contentDescription = "7 Windows Navigation", tint = tokens.accent, modifier = Modifier.size(16.dp))
              Spacer(Modifier.width(3.dp))
              Text("${visibleTabs.size}/${AppTab.entries.size}", color = tokens.textPrimary, fontSize = 11.sp, fontWeight = FontWeight.Bold)
            }
          }

          // Top Quick Tab Strip (shows only user-visible windows; can be hidden/shown per user preference)
          if (uiState.settings.showTopTabStrip) {
            Row(
              modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = 8.dp, vertical = 4.dp),
              horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
              visibleTabs.forEach { tab ->
                val active = uiState.activeTab == tab
                TextButton(
                  onClick = { viewModel.selectTab(tab) },
                  modifier = Modifier
                    .clip(RoundedCornerShape(8.dp))
                    .background(if (active) tokens.accent else Color.Transparent),
                  contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 10.dp, vertical = 4.dp)
                ) {
                  Icon(
                    imageVector = iconForTab(tab),
                    contentDescription = null,
                    tint = if (active) Color.White else tokens.textSecondary,
                    modifier = Modifier.size(15.dp)
                  )
                  Spacer(Modifier.width(4.dp))
                  Text(
                    text = tab.label,
                    color = if (active) Color.White else tokens.textSecondary,
                    fontSize = 11.sp,
                    fontWeight = if (active) FontWeight.Bold else FontWeight.Medium
                  )
                }
              }
            }
          }
        }
      }
    },
    bottomBar = {
      if (showChrome) {
        Column(modifier = Modifier.fillMaxWidth().background(tokens.surface)) {
          if (uiState.activeTab != AppTab.PLAYER && (playbackState.activeMedia != null || playbackState.networkStreamUrl != null)) {
            MiniNowPlayingBar(
              playbackState = playbackState,
              skipBackSec = uiState.settings.skipBackSec,
              skipForwardSec = uiState.settings.skipForwardSec,
              onOpenPlayer = { viewModel.selectTab(AppTab.PLAYER) },
              onTogglePlay = { viewModel.playback.togglePlayPause() },
              onSkip = { d -> viewModel.playback.skipSeconds(d) },
              onStop = { viewModel.playback.stopPlayback() }
            )
          }

          if (uiState.settings.showBottomNavBar) {
            val primaryTabs = visibleTabs.take(5)
            NavigationBar(containerColor = tokens.surface) {
              primaryTabs.forEach { tab ->
                val selected = uiState.activeTab == tab
                NavigationBarItem(
                  selected = selected,
                  onClick = { viewModel.selectTab(tab) },
                  icon = { Icon(iconForTab(tab), contentDescription = tab.label) },
                  label = { Text(tab.label, fontSize = 10.sp, maxLines = 1) },
                  colors = NavigationBarItemDefaults.colors(
                    selectedIconColor = Color.White,
                    selectedTextColor = tokens.accent,
                    indicatorColor = tokens.accent,
                    unselectedIconColor = tokens.textSecondary,
                    unselectedTextColor = tokens.textSecondary
                  )
                )
              }
            }
          }
        }
      }
    }
  ) { innerPadding ->
    Box(modifier = Modifier.fillMaxSize().padding(innerPadding)) {
      when (uiState.activeTab) {
        AppTab.LIBRARY -> LibraryScreen(
          uiState = uiState,
          repo = viewModel.repo,
          onRequestPermission = { permissionLauncher.launch(requiredPermissionsForApi()) },
          onRescanStorage = { viewModel.scanDeviceStorage() },
          onPickFiles = {
            pendingImportPlaylistId = null
            pickFilesLauncher.launch(arrayOf("video/*"))
          },
          onPickFolder = { pickFolderLauncher.launch(null) },
          onOpenStreamDialog = { showNetworkStreamDialog = true },
          onPlayMedia = { m -> viewModel.playMedia(m, null, openPlayerTab = true) },
          onToggleFavorite = { id -> viewModel.toggleFavorite(id) },
          onDeleteMediaList = { list, label ->
            viewModel.requestDelete(items = list, sourceContextLabel = label)
          },
          onAddToPlaylist = { plId, ids -> viewModel.addMediaToPlaylist(plId, null, ids) },
          onCreatePlaylistAndAdd = { name, ids ->
            viewModel.createPlaylist(name, "", uiState.settings.accentColorHex)
            viewModel.uiState.value.activePlaylistId?.let { createdId ->
              viewModel.addMediaToPlaylist(createdId, null, ids)
            }
          },
          onToggleViewMode = { listView -> viewModel.updateSettings { it.copy(listViewDefault = listView) } }
        )

        AppTab.PLAYLISTS -> PlaylistsScreen(
          uiState = uiState,
          repo = viewModel.repo,
          onSelectPlaylist = { viewModel.selectPlaylist(it) },
          onSelectFolder = { viewModel.selectFolder(it) },
          onCreatePlaylist = { n, d, c -> viewModel.createPlaylist(n, d, c) },
          onUpdatePlaylist = { id, n, d, c -> viewModel.updatePlaylist(id, n, d, c) },
          onDeletePlaylist = { viewModel.deletePlaylist(it) },
          onCreateFolder = { plId, pId, n -> viewModel.createFolder(plId, pId, n) },
          onRenameFolder = { id, n -> viewModel.renameFolder(id, n) },
          onDeleteFolder = { viewModel.deleteFolder(it) },
          onAddFilesToPlaylist = { plId ->
            pendingImportPlaylistId = plId
            pickFilesLauncher.launch(arrayOf("video/*"))
          },
          onPlayMedia = { m, plId -> viewModel.playMedia(m, plId, openPlayerTab = true) },
          onMoveEntryOrder = { list, i, d -> viewModel.moveEntryOrder(list, i, d) },
          onMoveOrCopyEntry = { eid, plId, fId, copy -> viewModel.moveOrCopyEntry(eid, plId, fId, copy) },
          onClearPlaylist = { viewModel.clearPlaylist(it) },
          onDeleteEntryOrMedia = { media, entryId ->
            viewModel.requestDelete(items = listOf(media), playlistEntryIds = listOf(entryId), sourceContextLabel = "Playlist")
          }
        )

        AppTab.PLAYER -> PlayerScreen(
          uiState = uiState,
          playbackState = playbackState,
          onAttachTexture = { tv -> viewModel.attachVideoTexture(tv) },
          onTogglePlay = { viewModel.playback.togglePlayPause() },
          onSeekTo = { ms -> viewModel.playback.seekTo(ms) },
          onSkipSec = { d -> viewModel.playback.skipSeconds(d) },
          onStepFrame = { d -> viewModel.playback.stepFrame(d) },
          onStepQueue = { d -> viewModel.playStep(d) },
          onChangeSpeed = { spd -> viewModel.playback.setSpeed(spd) },
          onToggleAbLoop = { viewModel.playback.toggleAbPoint() },
          onToggleRepeat = {
            val next = when (uiState.settings.repeatMode) {
              RepeatMode.OFF -> RepeatMode.ALL
              RepeatMode.ALL -> RepeatMode.ONE
              RepeatMode.ONE -> RepeatMode.OFF
            }
            viewModel.updateSettings { it.copy(repeatMode = next) }
          },
          onToggleShuffle = {
            viewModel.updateSettings { it.copy(shuffle = !it.shuffle) }
          },
          onToggleFavorite = { id -> viewModel.toggleFavorite(id) },
          onDeleteActiveMedia = { media ->
            viewModel.requestDelete(items = listOf(media), sourceContextLabel = "Player")
          },
          onToggleFullscreen = { viewModel.setFullscreen(!uiState.isFullscreen) },
          onEnterPip = { activity.enterPipSafely() },
          onCaptureScreenshot = {
            if (!viewModel.playback.captureScreenshot()) {
              viewModel.showMessage("Could not capture screenshot")
            }
          },
          onBookmarkCurrent = { viewModel.addBookmark("") },
          onJumpBookmark = { ms -> viewModel.playback.seekTo(ms, "Bookmark") },
          onDeleteBookmark = { id -> viewModel.deleteBookmark(id) },
          onSelectAudioTrack = { opt -> viewModel.selectAudioTrack(opt) },
          onSelectSubtitleTrack = { opt -> viewModel.selectSubtitleTrack(opt) },
          onPickExternalSubtitle = { pickSubtitleLauncher.launch(arrayOf("*/*")) },
          onClearExternalSubtitle = { viewModel.playback.clearExternalSubtitle() },
          onChangeSubtitleDelay = { ms -> viewModel.updateSettings { it.copy(subtitleDelayMs = ms.coerceIn(-5000, 5000)) } },
          onCycleAspect = {
            val all = AspectMode.entries
            val next = all[(all.indexOf(uiState.settings.aspectMode) + 1) % all.size]
            viewModel.updateSettings { it.copy(aspectMode = next) }
            viewModel.playback.showOsd("Aspect: ${next.label}")
          },
          onChangeZoom = { z -> viewModel.setZoomScale(z) },
          onUpdateVideoAdjustments = { fn -> viewModel.updateVideoAdjustments(fn) },
          onAdjustBrightnessDelta = { delta ->
            val lp = activity.window.attributes
            val cur = if (lp.screenBrightness < 0f) 0.5f else lp.screenBrightness
            val next = (cur + delta).coerceIn(0.05f, 1.0f)
            lp.screenBrightness = next
            activity.window.attributes = lp
            viewModel.playback.showOsd("Brightness ${(next * 100).toInt()}%")
          },
          onAdjustVolumeDelta = { delta ->
            val next = (uiState.settings.masterVolume + delta).coerceIn(0f, 1f)
            viewModel.updateSettings { it.copy(masterVolume = next) }
            viewModel.playback.showOsd("Gain ${(next * 100).toInt()}%")
          },
          onOpenFiles = {
            pendingImportPlaylistId = null
            pickFilesLauncher.launch(arrayOf("video/*"))
          },
          onOpenStreamUrl = { showNetworkStreamDialog = true },
          onOpenEqualizer = {
            viewModel.setFullscreen(false)
            viewModel.selectTab(AppTab.EQUALIZER)
          },
          onStopStream = { viewModel.playback.stopPlayback() }
        )

        AppTab.QUEUE -> QueueImportScreen(
          uiState = uiState,
          repo = viewModel.repo,
          onPlayMedia = { m -> viewModel.playMedia(m, null, openPlayerTab = true) },
          onMoveQueueItem = { i, d -> viewModel.moveQueueItem(i, d) },
          onShuffleQueue = { viewModel.shuffleQueue() },
          onDedupeQueue = { viewModel.deduplicateQueue() },
          onClearQueue = { viewModel.clearQueue() },
          onSaveQueueSnapshot = { n -> viewModel.saveQueueSnapshot(n) },
          onLoadSavedQueue = { sq -> viewModel.loadSavedQueue(sq) },
          onDeleteSavedQueue = { id -> viewModel.deleteSavedQueue(id) },
          onImportFiles = {
            pendingImportPlaylistId = null
            pickFilesLauncher.launch(arrayOf("video/*"))
          },
          onImportFolder = { pickFolderLauncher.launch(null) },
          onRescanDevice = { viewModel.scanDeviceStorage() },
          onClearImportHistory = { viewModel.clearImportHistory() },
          onDeleteQueueIndex = { media, idx ->
            viewModel.requestDelete(items = listOf(media), queueIndices = listOf(idx), sourceContextLabel = "Queue")
          },
          onDeleteLibraryMedia = { media, label ->
            viewModel.requestDelete(items = listOf(media), sourceContextLabel = label)
          }
        )

        AppTab.VISION -> SmartVisionScreen(
          uiState = uiState,
          repo = viewModel.repo,
          onRescan = { viewModel.scanDeviceStorage() },
          onPlayMedia = { m -> viewModel.playMedia(m, null, openPlayerTab = true) },
          onDeleteMedia = { list, label ->
            viewModel.requestDelete(items = list, sourceContextLabel = label)
          }
        )

        AppTab.EQUALIZER -> EqualizerScreen(
          uiState = uiState,
          onUpdateSettings = { fn -> viewModel.updateSettings(fn) },
          onApplyPreset = { name -> viewModel.applyEqPreset(name) },
          onSaveCustomPreset = { name -> viewModel.saveCustomEqPreset(name) },
          onDeleteCustomPreset = { name -> viewModel.deleteCustomEqPreset(name) }
        )

        AppTab.SETTINGS -> SettingsScreen(
          uiState = uiState,
          onUpdateSettings = { fn -> viewModel.updateSettings(fn) },
          onApplyThemePreset = { name -> viewModel.applyThemePreset(name) },
          onClearHistory = { viewModel.clearHistory() },
          onExportJson = { exportBackupLauncher.launch("adb-video-player-customization.json") },
          onImportJson = { importBackupLauncher.launch(arrayOf("application/json", "*/*")) },
          onResetAll = { viewModel.resetAllCustomization() }
        )
      }
    }
  }

  uiState.deletePrompt?.let { prompt ->
    DeleteConfirmDialog(
      prompt = prompt,
      onRemoveFromApp = { viewModel.confirmRemoveFromAppOnly() },
      onDeleteFromDevice = { viewModel.confirmDeletePermanentlyFromDevice() },
      onDismiss = { viewModel.dismissDeletePrompt() }
    )
  }

  if (showNetworkStreamDialog) {
    var urlText by remember { mutableStateOf(playbackState.networkStreamUrl ?: "") }
    var urlError by remember { mutableStateOf<String?>(null) }
    val preview = remember(urlText) {
      if (urlText.isBlank()) null else StreamUrlResolver.resolve(urlText)
    }
    AlertDialog(
      onDismissRequest = { showNetworkStreamDialog = false },
      containerColor = tokens.surface,
      title = { Text("Open Web / Network Stream", color = tokens.textPrimary, fontWeight = FontWeight.Bold) },
      text = {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
          Text(
            text = "Paste YouTube, Facebook, Vimeo, Dailymotion, TikTok, Instagram, Drive, MP4/HLS, or any video link:",
            color = tokens.textSecondary,
            fontSize = 11.sp
          )
          OutlinedTextField(
            value = urlText,
            onValueChange = {
              urlText = it
              urlError = null
            },
            label = { Text("YouTube / Facebook / Web / MP4 / HLS URL") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth()
          )
          if (preview is StreamResolveOutcome.Success) {
            Text(
              text = "Detected: ${preview.stream.platform}",
              color = Color(0xFF86EFAC),
              fontSize = 11.sp,
              fontWeight = FontWeight.SemiBold
            )
          }
          val errMsg = urlError ?: (preview as? StreamResolveOutcome.Error)?.message
          if (errMsg != null) {
            Text(
              text = errMsg,
              color = Color(0xFFFCA5A5),
              fontSize = 11.sp
            )
          }
        }
      },
      confirmButton = {
        Button(
          onClick = {
            val err = viewModel.playback.playNetworkStream(urlText.trim())
            if (err != null) {
              urlError = err
            } else {
              viewModel.selectTab(AppTab.PLAYER)
              showNetworkStreamDialog = false
            }
          },
          colors = ButtonDefaults.buttonColors(containerColor = tokens.accent, contentColor = Color.White)
        ) {
          Text("Play Stream")
        }
      },
      dismissButton = {
        TextButton(onClick = { showNetworkStreamDialog = false }) { Text("Cancel") }
      }
    )
  }

  if (showWindowsNavDialog) {
    AlertDialog(
      onDismissRequest = { showWindowsNavDialog = false },
      containerColor = tokens.surface,
      title = {
        Text(
          text = "7 Windows & Navigation",
          color = tokens.textPrimary,
          fontWeight = FontWeight.Bold
        )
      },
      text = {
        Column(
          modifier = Modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState()),
          verticalArrangement = Arrangement.spacedBy(6.dp)
        ) {
          Text(
            text = "Tap any window to open it, or toggle Show / Hide:",
            color = tokens.textSecondary,
            fontSize = 11.sp
          )
          AppTab.entries.forEach { tab ->
            val isHidden = tab in uiState.settings.hiddenTabs
            val isActive = uiState.activeTab == tab
            Row(
              modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(8.dp))
                .background(if (isActive) tokens.accentSoft else tokens.card)
                .clickable {
                  if (isHidden) {
                    viewModel.updateSettings { it.copy(hiddenTabs = it.hiddenTabs.filterNot { h -> h == tab }) }
                  }
                  viewModel.selectTab(tab)
                  showWindowsNavDialog = false
                }
                .padding(horizontal = 10.dp, vertical = 6.dp),
              verticalAlignment = Alignment.CenterVertically
            ) {
              Icon(
                imageVector = iconForTab(tab),
                contentDescription = null,
                tint = if (isActive) tokens.accent else tokens.textPrimary,
                modifier = Modifier.size(18.dp)
              )
              Spacer(Modifier.width(8.dp))
              Text(
                text = tab.label,
                color = tokens.textPrimary,
                fontSize = 13.sp,
                fontWeight = if (isActive) FontWeight.Bold else FontWeight.Medium,
                modifier = Modifier.weight(1f)
              )
              Switch(
                checked = !isHidden,
                onCheckedChange = { toggleTabVisibility(tab) }
              )
            }
          }

          Spacer(Modifier.height(6.dp))
          Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically
          ) {
            Text("Show Top Navigation Bar", color = tokens.textPrimary, fontSize = 12.sp, modifier = Modifier.weight(1f))
            Switch(
              checked = uiState.settings.showTopTabStrip,
              onCheckedChange = { checked -> viewModel.updateSettings { it.copy(showTopTabStrip = checked) } }
            )
          }
          Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically
          ) {
            Text("Show Bottom Navigation Bar", color = tokens.textPrimary, fontSize = 12.sp, modifier = Modifier.weight(1f))
            Switch(
              checked = uiState.settings.showBottomNavBar,
              onCheckedChange = { checked -> viewModel.updateSettings { it.copy(showBottomNavBar = checked) } }
            )
          }
        }
      },
      confirmButton = {
        Button(
          onClick = { showWindowsNavDialog = false },
          colors = ButtonDefaults.buttonColors(containerColor = tokens.accent, contentColor = Color.White)
        ) {
          Text("Done")
        }
      },
      dismissButton = {
        TextButton(
          onClick = {
            viewModel.updateSettings {
              it.copy(hiddenTabs = emptyList(), showTopTabStrip = true, showBottomNavBar = true)
            }
          }
        ) {
          Text("Show All 7")
        }
      }
    )
  }
}
