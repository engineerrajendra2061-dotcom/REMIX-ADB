package com.adb.videoplayer.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.CheckBox
import androidx.compose.material.icons.filled.CheckBoxOutlineBlank
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.CreateNewFolder
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.FavoriteBorder
import androidx.compose.material.icons.filled.FolderOpen
import androidx.compose.material.icons.filled.GridView
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Language
import androidx.compose.material.icons.filled.PlaylistAdd
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.SelectAll
import androidx.compose.material.icons.filled.ViewList
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.adb.videoplayer.AppUiState
import com.adb.videoplayer.data.DeviceMediaRepository
import com.adb.videoplayer.model.MediaItem
import com.adb.videoplayer.ui.components.GamingCard
import com.adb.videoplayer.ui.components.MediaPropertiesDialog
import com.adb.videoplayer.ui.components.PickPlaylistDialog
import com.adb.videoplayer.ui.components.VideoThumbBox
import com.adb.videoplayer.ui.theme.LocalAdbTokens
import com.adb.videoplayer.util.Formatters

private enum class LibraryFilter(val label: String) {
  ALL("All Videos"),
  RECENT("Recent"),
  MOST_PLAYED("Most Played"),
  FAVORITES("Favorites"),
  HISTORY("History"),
  UHD_4K("4K / HD+")
}

private enum class LibrarySort(val label: String) {
  NEWEST("Newest"),
  NAME("Name"),
  DURATION("Longest"),
  SIZE("Largest")
}

@Composable
fun LibraryScreen(
  uiState: AppUiState,
  repo: DeviceMediaRepository,
  onRequestPermission: () -> Unit,
  onRescanStorage: () -> Unit,
  onPickFiles: () -> Unit,
  onPickFolder: () -> Unit,
  onOpenStreamDialog: () -> Unit,
  onPlayMedia: (MediaItem) -> Unit,
  onToggleFavorite: (String) -> Unit,
  onDeleteMediaList: (List<MediaItem>, String) -> Unit,
  onAddToPlaylist: (String, List<String>) -> Unit,
  onCreatePlaylistAndAdd: (String, List<String>) -> Unit,
  onToggleViewMode: (Boolean) -> Unit
) {
  val tokens = LocalAdbTokens.current
  val settings = uiState.settings

  var search by remember { mutableStateOf("") }
  var activeFilter by remember { mutableStateOf(LibraryFilter.ALL) }
  var activeSort by remember { mutableStateOf(LibrarySort.NEWEST) }
  var selectedFolderFilter by remember { mutableStateOf<String?>(null) }
  var selectionMode by remember { mutableStateOf(false) }
  var selectedIds by remember { mutableStateOf<Set<String>>(emptySet()) }
  var inspectMedia by remember { mutableStateOf<MediaItem?>(null) }
  var pickPlaylistItems by remember { mutableStateOf<List<MediaItem>?>(null) }

  val folderNames = remember(uiState.allMedia) {
    uiState.allMedia.map { it.folderPath.ifBlank { "Device" } }.distinct().sorted()
  }

  val historyIds = remember(uiState.history) {
    uiState.history.map { it.mediaId }.distinct()
  }

  val filtered = remember(uiState.allMedia, search, activeFilter, activeSort, selectedFolderFilter, historyIds) {
    var list = uiState.allMedia
    if (selectedFolderFilter != null) {
      list = list.filter { it.folderPath.ifBlank { "Device" } == selectedFolderFilter }
    }
    list = when (activeFilter) {
      LibraryFilter.ALL -> list
      LibraryFilter.RECENT -> list.sortedByDescending { it.dateAddedMs }.take(40)
      LibraryFilter.MOST_PLAYED -> list.filter { it.playCount > 0 }.sortedByDescending { it.playCount }
      LibraryFilter.FAVORITES -> list.filter { it.isFavorite }
      LibraryFilter.HISTORY -> {
        val rank = historyIds.withIndex().associate { it.value to it.index }
        list.filter { it.id in rank }.sortedBy { rank[it.id] ?: Int.MAX_VALUE }
      }
      LibraryFilter.UHD_4K -> list.filter { maxOf(it.width, it.height) >= 1900 }
    }
    val q = search.trim().lowercase()
    if (q.isNotEmpty()) {
      list = list.filter { it.fileName.lowercase().contains(q) || it.folderPath.lowercase().contains(q) }
    }
    if (activeFilter != LibraryFilter.HISTORY) {
      list = when (activeSort) {
        LibrarySort.NEWEST -> list.sortedByDescending { it.dateAddedMs }
        LibrarySort.NAME -> list.sortedBy { it.fileName.lowercase() }
        LibrarySort.DURATION -> list.sortedByDescending { it.durationMs }
        LibrarySort.SIZE -> list.sortedByDescending { it.sizeBytes }
      }
    }
    list
  }

  Column(
    modifier = Modifier
      .fillMaxSize()
      .background(tokens.background)
      .padding(horizontal = 12.dp, vertical = 8.dp)
  ) {
    if (!uiState.hasStoragePermission) {
      GamingCard(selected = true, modifier = Modifier.fillMaxWidth().padding(bottom = 8.dp)) {
        Row(
          modifier = Modifier.fillMaxWidth().padding(12.dp),
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.SpaceBetween
        ) {
          Column(modifier = Modifier.weight(1f)) {
            Text("Storage Access Needed", color = tokens.textPrimary, fontWeight = FontWeight.Bold, fontSize = 13.sp)
            Text("Grant video permission to scan and delete device videos, or tap + File to import directly.", color = tokens.textSecondary, fontSize = 11.sp)
          }
          Spacer(Modifier.width(8.dp))
          Button(
            onClick = onRequestPermission,
            colors = ButtonDefaults.buttonColors(containerColor = tokens.accent, contentColor = Color.White)
          ) {
            Text("Grant")
          }
        }
      }
    }

    // Search + Action Toolbar
    Row(
      modifier = Modifier.fillMaxWidth(),
      verticalAlignment = Alignment.CenterVertically,
      horizontalArrangement = Arrangement.spacedBy(6.dp)
    ) {
      OutlinedTextField(
        value = search,
        onValueChange = { search = it },
        placeholder = { Text("Search ${uiState.allMedia.size} videos...", fontSize = 12.sp) },
        leadingIcon = { Icon(Icons.Default.Search, contentDescription = null, modifier = Modifier.size(18.dp)) },
        trailingIcon = {
          if (search.isNotEmpty()) {
            IconButton(onClick = { search = "" }) {
              Icon(Icons.Default.Close, contentDescription = "Clear", modifier = Modifier.size(16.dp))
            }
          }
        },
        singleLine = true,
        shape = RoundedCornerShape(tokens.cornerRadius),
        modifier = Modifier.weight(1f)
      )

      IconButton(onClick = { onToggleViewMode(!settings.listViewDefault) }) {
        Icon(
          imageVector = if (settings.listViewDefault) Icons.Default.GridView else Icons.Default.ViewList,
          contentDescription = "Switch View",
          tint = tokens.accent
        )
      }
      IconButton(onClick = onRescanStorage) {
        Icon(Icons.Default.Refresh, contentDescription = "Rescan Device", tint = tokens.textPrimary)
      }
    }

    Spacer(Modifier.height(6.dp))

    // Quick Import & Selection Actions
    Row(
      modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
      horizontalArrangement = Arrangement.spacedBy(6.dp),
      verticalAlignment = Alignment.CenterVertically
    ) {
      Button(
        onClick = onPickFiles,
        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
        colors = ButtonDefaults.buttonColors(containerColor = tokens.accent, contentColor = Color.White)
      ) {
        Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(15.dp))
        Spacer(Modifier.width(4.dp))
        Text("Import Video", fontSize = 11.sp)
      }
      OutlinedButton(
        onClick = onPickFolder,
        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
        border = BorderStroke(1.dp, tokens.borderSubtle)
      ) {
        Icon(Icons.Default.CreateNewFolder, contentDescription = null, modifier = Modifier.size(15.dp))
        Spacer(Modifier.width(4.dp))
        Text("Folder", fontSize = 11.sp, color = tokens.textPrimary)
      }
      OutlinedButton(
        onClick = onOpenStreamDialog,
        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
        border = BorderStroke(1.dp, tokens.borderSubtle)
      ) {
        Icon(Icons.Default.Language, contentDescription = null, modifier = Modifier.size(15.dp))
        Spacer(Modifier.width(4.dp))
        Text("Stream URL", fontSize = 11.sp, color = tokens.textPrimary)
      }
      OutlinedButton(
        onClick = {
          selectionMode = !selectionMode
          if (!selectionMode) selectedIds = emptySet()
        },
        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
        border = BorderStroke(1.dp, if (selectionMode) tokens.accent else tokens.borderSubtle)
      ) {
        Icon(
          if (selectionMode) Icons.Default.CheckBox else Icons.Default.CheckBoxOutlineBlank,
          contentDescription = null,
          modifier = Modifier.size(15.dp),
          tint = if (selectionMode) tokens.accent else tokens.textSecondary
        )
        Spacer(Modifier.width(4.dp))
        Text(if (selectionMode) "Done (${selectedIds.size})" else "Select / Delete", fontSize = 11.sp, color = tokens.textPrimary)
      }
    }

    if (uiState.isScanning) {
      Spacer(Modifier.height(6.dp))
      LinearProgressIndicator(modifier = Modifier.fillMaxWidth(), color = tokens.accent)
    }

    // Multi-Select Delete & Playlist Action Bar
    if (selectionMode && selectedIds.isNotEmpty()) {
      Spacer(Modifier.height(6.dp))
      Surface(
        shape = RoundedCornerShape(tokens.cornerRadius),
        color = tokens.accentSoft,
        border = BorderStroke(1.dp, tokens.accent)
      ) {
        Row(
          modifier = Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 6.dp),
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.SpaceBetween
        ) {
          Text("${selectedIds.size} selected", color = tokens.textPrimary, fontWeight = FontWeight.Bold, fontSize = 12.sp)
          Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            IconButton(onClick = { selectedIds = filtered.map { it.id }.toSet() }, modifier = Modifier.size(32.dp)) {
              Icon(Icons.Default.SelectAll, contentDescription = "Select All", tint = tokens.textPrimary)
            }
            IconButton(
              onClick = { pickPlaylistItems = filtered.filter { it.id in selectedIds } },
              modifier = Modifier.size(32.dp)
            ) {
              Icon(Icons.Default.PlaylistAdd, contentDescription = "Add to Playlist", tint = tokens.textPrimary)
            }
            Button(
              onClick = {
                val chosen = filtered.filter { it.id in selectedIds }
                onDeleteMediaList(chosen, "Video Library")
                selectionMode = false
                selectedIds = emptySet()
              },
              contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
              colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFB91C1C), contentColor = Color.White)
            ) {
              Icon(Icons.Default.Delete, contentDescription = null, modifier = Modifier.size(15.dp))
              Spacer(Modifier.width(4.dp))
              Text("Delete", fontSize = 11.sp)
            }
          }
        }
      }
    }

    // Filter Chips + Folder + Sort Chips
    Row(
      modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(vertical = 4.dp),
      horizontalArrangement = Arrangement.spacedBy(6.dp)
    ) {
      LibraryFilter.entries.forEach { f ->
        FilterChip(
          selected = activeFilter == f,
          onClick = { activeFilter = f },
          label = { Text(f.label, fontSize = 11.sp) },
          colors = FilterChipDefaults.filterChipColors(
            selectedContainerColor = tokens.accent,
            selectedLabelColor = Color.White
          )
        )
      }
      LibrarySort.entries.forEach { s ->
        FilterChip(
          selected = activeSort == s,
          onClick = { activeSort = s },
          label = { Text("Sort: ${s.label}", fontSize = 11.sp) },
          colors = FilterChipDefaults.filterChipColors(
            selectedContainerColor = tokens.elevatedCard,
            selectedLabelColor = tokens.accent
          )
        )
      }
    }

    if (folderNames.size > 1) {
      Row(
        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(bottom = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(6.dp)
      ) {
        FilterChip(
          selected = selectedFolderFilter == null,
          onClick = { selectedFolderFilter = null },
          label = { Text("All Folders", fontSize = 10.sp) }
        )
        folderNames.take(15).forEach { folder ->
          FilterChip(
            selected = selectedFolderFilter == folder,
            onClick = { selectedFolderFilter = if (selectedFolderFilter == folder) null else folder },
            leadingIcon = { Icon(Icons.Default.FolderOpen, contentDescription = null, modifier = Modifier.size(13.dp)) },
            label = { Text(folder.substringAfterLast('/'), fontSize = 10.sp) }
          )
        }
      }
    }

    // Main Media Grid / List
    if (filtered.isEmpty()) {
      Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
          Text("No videos found in this view", color = tokens.textPrimary, fontWeight = FontWeight.Bold)
          Text("Tap 'Import Video' or 'Grant' to load videos.", color = tokens.textMuted, fontSize = 12.sp)
        }
      }
    } else if (settings.listViewDefault) {
      LazyColumn(
        modifier = Modifier.fillMaxSize(),
        verticalArrangement = Arrangement.spacedBy(if (settings.compactMode) 6.dp else 9.dp)
      ) {
        items(filtered, key = { it.id }) { media ->
          val checked = media.id in selectedIds
          GamingCard(
            selected = checked,
            onClick = {
              if (selectionMode) {
                selectedIds = if (checked) selectedIds - media.id else selectedIds + media.id
              } else {
                onPlayMedia(media)
              }
            },
            onLongClick = {
              selectionMode = true
              selectedIds = selectedIds + media.id
            }
          ) {
            Row(
              modifier = Modifier.fillMaxWidth().padding(if (settings.compactMode) 6.dp else 9.dp),
              verticalAlignment = Alignment.CenterVertically
            ) {
              if (selectionMode) {
                Checkbox(
                  checked = checked,
                  onCheckedChange = { selectedIds = if (it) selectedIds + media.id else selectedIds - media.id }
                )
              }
              VideoThumbBox(
                media = media,
                repo = repo,
                showThumbnail = settings.showThumbnails,
                showDuration = settings.showDurationBadges,
                showResolution = settings.showResolutionBadges,
                modifier = Modifier.width(108.dp).height(62.dp)
              )
              Spacer(Modifier.width(10.dp))
              Column(modifier = Modifier.weight(1f)) {
                Text(
                  text = media.fileName,
                  color = tokens.textPrimary,
                  fontWeight = FontWeight.Bold,
                  fontSize = 13.sp,
                  maxLines = 1,
                  overflow = TextOverflow.Ellipsis
                )
                Spacer(Modifier.height(2.dp))
                val sizeStr = if (settings.showFileSizeBadges) " • ${Formatters.formatBytes(media.sizeBytes)}" else ""
                Text(
                  text = "${media.folderPath.ifBlank { "Video" }}$sizeStr",
                  color = tokens.textSecondary,
                  fontSize = 11.sp,
                  maxLines = 1,
                  overflow = TextOverflow.Ellipsis
                )
              }
              IconButton(onClick = { onToggleFavorite(media.id) }, modifier = Modifier.size(32.dp)) {
                Icon(
                  if (media.isFavorite) Icons.Default.Favorite else Icons.Default.FavoriteBorder,
                  contentDescription = "Favorite",
                  tint = if (media.isFavorite) tokens.accent else tokens.textMuted,
                  modifier = Modifier.size(18.dp)
                )
              }
              IconButton(onClick = { inspectMedia = media }, modifier = Modifier.size(32.dp)) {
                Icon(Icons.Default.Info, contentDescription = "Properties", tint = tokens.textSecondary, modifier = Modifier.size(18.dp))
              }
              IconButton(onClick = { onDeleteMediaList(listOf(media), "Video Library") }, modifier = Modifier.size(32.dp)) {
                Icon(Icons.Default.Delete, contentDescription = "Delete Video", tint = Color(0xFFFF4D67), modifier = Modifier.size(18.dp))
              }
            }
          }
        }
      }
    } else {
      val cols = settings.gridColumns.coerceIn(1, 4)
      LazyVerticalGrid(
        columns = GridCells.Fixed(cols),
        modifier = Modifier.fillMaxSize(),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)
      ) {
        items(filtered, key = { it.id }) { media ->
          val checked = media.id in selectedIds
          GamingCard(
            selected = checked,
            onClick = {
              if (selectionMode) {
                selectedIds = if (checked) selectedIds - media.id else selectedIds + media.id
              } else {
                onPlayMedia(media)
              }
            },
            onLongClick = {
              selectionMode = true
              selectedIds = selectedIds + media.id
            }
          ) {
            Column(modifier = Modifier.padding(if (settings.compactMode) 5.dp else 7.dp)) {
              Box(modifier = Modifier.fillMaxWidth()) {
                VideoThumbBox(
                  media = media,
                  repo = repo,
                  showThumbnail = settings.showThumbnails,
                  showDuration = settings.showDurationBadges,
                  showResolution = settings.showResolutionBadges,
                  modifier = Modifier.fillMaxWidth().aspectRatio(16f / 9.4f)
                )
                if (selectionMode) {
                  Checkbox(
                    checked = checked,
                    onCheckedChange = { selectedIds = if (it) selectedIds + media.id else selectedIds - media.id },
                    modifier = Modifier.align(Alignment.TopEnd)
                  )
                }
              }
              Spacer(Modifier.height(6.dp))
              Text(
                text = media.fileName,
                color = tokens.textPrimary,
                fontWeight = FontWeight.Bold,
                fontSize = 12.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
              )
              Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
              ) {
                Text(
                  text = if (settings.showFileSizeBadges) Formatters.formatBytes(media.sizeBytes) else Formatters.formatDurationMs(media.durationMs),
                  color = tokens.textMuted,
                  fontSize = 10.sp
                )
                Row {
                  IconButton(onClick = { onToggleFavorite(media.id) }, modifier = Modifier.size(28.dp)) {
                    Icon(
                      if (media.isFavorite) Icons.Default.Favorite else Icons.Default.FavoriteBorder,
                      contentDescription = "Favorite",
                      tint = if (media.isFavorite) tokens.accent else tokens.textMuted,
                      modifier = Modifier.size(15.dp)
                    )
                  }
                  IconButton(onClick = { pickPlaylistItems = listOf(media) }, modifier = Modifier.size(28.dp)) {
                    Icon(Icons.Default.PlaylistAdd, contentDescription = "Add to Playlist", tint = tokens.textSecondary, modifier = Modifier.size(15.dp))
                  }
                  IconButton(onClick = { inspectMedia = media }, modifier = Modifier.size(28.dp)) {
                    Icon(Icons.Default.Info, contentDescription = "Info", tint = tokens.textSecondary, modifier = Modifier.size(15.dp))
                  }
                  IconButton(onClick = { onDeleteMediaList(listOf(media), "Video Library") }, modifier = Modifier.size(28.dp)) {
                    Icon(Icons.Default.Delete, contentDescription = "Delete Video", tint = Color(0xFFFF4D67), modifier = Modifier.size(15.dp))
                  }
                }
              }
            }
          }
        }
      }
    }
  }

  inspectMedia?.let { m ->
    MediaPropertiesDialog(
      media = m,
      onDismiss = { inspectMedia = null },
      onPlay = { onPlayMedia(m) },
      onAddToPlaylist = { pickPlaylistItems = listOf(m) },
      onDelete = { onDeleteMediaList(listOf(m), "Video Library") }
    )
  }

  pickPlaylistItems?.let { list ->
    PickPlaylistDialog(
      playlists = uiState.playlists,
      onPick = { plId ->
        onAddToPlaylist(plId, list.map { it.id })
        pickPlaylistItems = null
      },
      onCreateNew = { name ->
        onCreatePlaylistAndAdd(name, list.map { it.id })
        pickPlaylistItems = null
      },
      onDismiss = { pickPlaylistItems = null }
    )
  }
}
