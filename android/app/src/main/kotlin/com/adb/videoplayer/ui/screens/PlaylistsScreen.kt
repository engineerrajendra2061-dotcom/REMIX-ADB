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
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowDownward
import androidx.compose.material.icons.filled.ArrowUpward
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.CreateNewFolder
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.DeleteSweep
import androidx.compose.material.icons.filled.DriveFileMove
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Folder
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.PlaylistAdd
import androidx.compose.material.icons.filled.Shuffle
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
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
import com.adb.videoplayer.model.Playlist
import com.adb.videoplayer.model.PlaylistEntry
import com.adb.videoplayer.model.PlaylistFolder
import com.adb.videoplayer.ui.components.GamingCard
import com.adb.videoplayer.ui.components.HexColorEditorDialog
import com.adb.videoplayer.ui.components.VideoThumbBox
import com.adb.videoplayer.ui.theme.LocalAdbTokens
import com.adb.videoplayer.util.ColorUtils
import com.adb.videoplayer.util.Formatters

@Composable
fun PlaylistsScreen(
  uiState: AppUiState,
  repo: DeviceMediaRepository,
  onSelectPlaylist: (String) -> Unit,
  onSelectFolder: (String?) -> Unit,
  onCreatePlaylist: (String, String, String) -> Unit,
  onUpdatePlaylist: (String, String, String, String) -> Unit,
  onDeletePlaylist: (String) -> Unit,
  onCreateFolder: (String, String?, String) -> Unit,
  onRenameFolder: (String, String) -> Unit,
  onDeleteFolder: (String) -> Unit,
  onAddFilesToPlaylist: (String) -> Unit,
  onPlayMedia: (MediaItem, String?) -> Unit,
  onMoveEntryOrder: (List<PlaylistEntry>, Int, Int) -> Unit,
  onMoveOrCopyEntry: (String, String, String?, Boolean) -> Unit,
  onClearPlaylist: (String) -> Unit,
  onDeleteEntryOrMedia: (MediaItem, String) -> Unit
) {
  val tokens = LocalAdbTokens.current
  val mediaById = remember(uiState.allMedia) { uiState.allMedia.associateBy { it.id } }
  val activePlaylist = uiState.playlists.find { it.id == uiState.activePlaylistId } ?: uiState.playlists.firstOrNull()

  var showPlaylistEditor by remember { mutableStateOf<Playlist?>(null) }
  var creatingNewPlaylist by remember { mutableStateOf(false) }
  var folderPrompt by remember { mutableStateOf<Pair<String?, PlaylistFolder?>?>(null) }
  var moveCopyTarget by remember { mutableStateOf<Pair<PlaylistEntry, Boolean>?>(null) }

  val currentEntries = remember(uiState.allEntries, activePlaylist?.id, uiState.activeFolderId) {
    val plId = activePlaylist?.id
    uiState.allEntries.filter { it.playlistId == plId && it.folderId == uiState.activeFolderId }
  }
  val subFolders = remember(uiState.folders, activePlaylist?.id, uiState.activeFolderId) {
    uiState.folders.filter { it.playlistId == activePlaylist?.id && it.parentFolderId == uiState.activeFolderId }
  }
  val breadcrumbs = remember(uiState.folders, uiState.activeFolderId) {
    val map = uiState.folders.associateBy { it.id }
    val trail = mutableListOf<PlaylistFolder>()
    var cur = uiState.activeFolderId?.let { map[it] }
    while (cur != null) {
      trail.add(0, cur)
      cur = cur.parentFolderId?.let { map[it] }
    }
    trail
  }

  Column(
    modifier = Modifier
      .fillMaxSize()
      .background(tokens.background)
      .padding(horizontal = 12.dp, vertical = 8.dp)
  ) {
    // Playlist Selector Row + Create Playlist
    Row(
      modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
      horizontalArrangement = Arrangement.spacedBy(8.dp),
      verticalAlignment = Alignment.CenterVertically
    ) {
      uiState.playlists.forEach { pl ->
        val isSel = pl.id == activePlaylist?.id
        val dot = ColorUtils.parseHexColor(pl.colorHex, tokens.accent)
        val count = uiState.allEntries.count { it.playlistId == pl.id }
        GamingCard(
          selected = isSel,
          onClick = { onSelectPlaylist(pl.id) }
        ) {
          Row(
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp)
          ) {
            Box(Modifier.size(9.dp).clip(CircleShape).background(dot))
            Text(pl.name, color = tokens.textPrimary, fontWeight = FontWeight.Bold, fontSize = 12.sp)
            Text("($count)", color = tokens.textMuted, fontSize = 11.sp)
          }
        }
      }
      OutlinedButton(
        onClick = { creatingNewPlaylist = true },
        border = BorderStroke(1.dp, tokens.accent)
      ) {
        Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(15.dp), tint = tokens.accent)
        Spacer(Modifier.width(4.dp))
        Text("New Playlist", fontSize = 11.sp, color = tokens.textPrimary)
      }
    }

    Spacer(Modifier.height(8.dp))

    if (activePlaylist != null) {
      // Active Playlist Toolbar
      Row(
        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalAlignment = Alignment.CenterVertically
      ) {
        Button(
          onClick = { onAddFilesToPlaylist(activePlaylist.id) },
          contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
          colors = ButtonDefaults.buttonColors(containerColor = tokens.accent, contentColor = Color.White)
        ) {
          Icon(Icons.Default.PlaylistAdd, contentDescription = null, modifier = Modifier.size(15.dp))
          Spacer(Modifier.width(4.dp))
          Text("Add Videos", fontSize = 11.sp)
        }
        OutlinedButton(
          onClick = { folderPrompt = Pair(uiState.activeFolderId, null) },
          contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
          border = BorderStroke(1.dp, tokens.borderSubtle)
        ) {
          Icon(Icons.Default.CreateNewFolder, contentDescription = null, modifier = Modifier.size(15.dp))
          Spacer(Modifier.width(4.dp))
          Text("Subfolder", fontSize = 11.sp, color = tokens.textPrimary)
        }
        OutlinedButton(
          onClick = { showPlaylistEditor = activePlaylist },
          contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
          border = BorderStroke(1.dp, tokens.borderSubtle)
        ) {
          Icon(Icons.Default.Edit, contentDescription = null, modifier = Modifier.size(14.dp))
          Spacer(Modifier.width(4.dp))
          Text("Customize", fontSize = 11.sp, color = tokens.textPrimary)
        }
        OutlinedButton(
          onClick = {
            val firstMedia = currentEntries.mapNotNull { mediaById[it.mediaId] }.firstOrNull()
            if (firstMedia != null) onPlayMedia(firstMedia, activePlaylist.id)
          },
          contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
          border = BorderStroke(1.dp, tokens.borderSubtle)
        ) {
          Icon(Icons.Default.PlayArrow, contentDescription = null, modifier = Modifier.size(15.dp), tint = tokens.accent)
          Text("Play All", fontSize = 11.sp, color = tokens.textPrimary)
        }
        OutlinedButton(
          onClick = {
            val rnd = currentEntries.mapNotNull { mediaById[it.mediaId] }.randomOrNull()
            if (rnd != null) onPlayMedia(rnd, activePlaylist.id)
          },
          contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
          border = BorderStroke(1.dp, tokens.borderSubtle)
        ) {
          Icon(Icons.Default.Shuffle, contentDescription = null, modifier = Modifier.size(14.dp))
          Spacer(Modifier.width(4.dp))
          Text("Shuffle", fontSize = 11.sp, color = tokens.textPrimary)
        }
        OutlinedButton(
          onClick = { onClearPlaylist(activePlaylist.id) },
          contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
          border = BorderStroke(1.dp, tokens.borderSubtle)
        ) {
          Icon(Icons.Default.DeleteSweep, contentDescription = null, modifier = Modifier.size(15.dp), tint = Color(0xFFFF4D67))
          Spacer(Modifier.width(4.dp))
          Text("Clear", fontSize = 11.sp, color = Color(0xFFFF4D67))
        }
        if (uiState.playlists.size > 1) {
          OutlinedButton(
            onClick = { onDeletePlaylist(activePlaylist.id) },
            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
            border = BorderStroke(1.dp, Color(0x88EF4444))
          ) {
            Icon(Icons.Default.Delete, contentDescription = null, modifier = Modifier.size(14.dp), tint = Color(0xFFFF4D67))
            Spacer(Modifier.width(4.dp))
            Text("Delete List", fontSize = 11.sp, color = Color(0xFFFF4D67))
          }
        }
      }

      // Folder Breadcrumb Strip
      Row(
        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp)
      ) {
        GamingCard(selected = uiState.activeFolderId == null, onClick = { onSelectFolder(null) }) {
          Row(modifier = Modifier.padding(horizontal = 8.dp, vertical = 5.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Default.Home, contentDescription = null, modifier = Modifier.size(14.dp), tint = tokens.accent)
            Spacer(Modifier.width(4.dp))
            Text(activePlaylist.name, fontSize = 11.sp, color = tokens.textPrimary)
          }
        }
        breadcrumbs.forEach { fld ->
          Text("/", color = tokens.textMuted)
          GamingCard(selected = uiState.activeFolderId == fld.id, onClick = { onSelectFolder(fld.id) }) {
            Text(fld.name, fontSize = 11.sp, color = tokens.textPrimary, modifier = Modifier.padding(horizontal = 8.dp, vertical = 5.dp))
          }
        }
      }

      // Subfolders + Entries List
      LazyColumn(
        modifier = Modifier.fillMaxSize(),
        verticalArrangement = Arrangement.spacedBy(8.dp)
      ) {
        itemsIndexed(subFolders, key = { _, f -> "fld_${f.id}" }) { _, folder ->
          GamingCard(onClick = { onSelectFolder(folder.id) }) {
            Row(
              modifier = Modifier.fillMaxWidth().padding(10.dp),
              verticalAlignment = Alignment.CenterVertically
            ) {
              Icon(Icons.Default.Folder, contentDescription = null, tint = Color(0xFFF59E0B), modifier = Modifier.size(22.dp))
              Spacer(Modifier.width(10.dp))
              Text(folder.name, color = tokens.textPrimary, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
              IconButton(onClick = { folderPrompt = Pair(folder.parentFolderId, folder) }, modifier = Modifier.size(30.dp)) {
                Icon(Icons.Default.Edit, contentDescription = "Rename Folder", tint = tokens.textSecondary, modifier = Modifier.size(16.dp))
              }
              IconButton(onClick = { onDeleteFolder(folder.id) }, modifier = Modifier.size(30.dp)) {
                Icon(Icons.Default.Delete, contentDescription = "Delete Folder", tint = Color(0xFFFF4D67), modifier = Modifier.size(16.dp))
              }
            }
          }
        }

        if (currentEntries.isEmpty() && subFolders.isEmpty()) {
          item {
            Box(modifier = Modifier.fillMaxWidth().padding(32.dp), contentAlignment = Alignment.Center) {
              Text("No videos in this playlist folder yet. Tap 'Add Videos' or add from Video Library.", color = tokens.textMuted, fontSize = 12.sp)
            }
          }
        }

        itemsIndexed(currentEntries, key = { _, e -> e.id }) { idx, entry ->
          val media = mediaById[entry.mediaId] ?: return@itemsIndexed
          GamingCard(onClick = { onPlayMedia(media, activePlaylist.id) }) {
            Row(
              modifier = Modifier.fillMaxWidth().padding(8.dp),
              verticalAlignment = Alignment.CenterVertically
            ) {
              Text("${idx + 1}", color = tokens.textMuted, fontSize = 11.sp, modifier = Modifier.width(22.dp))
              VideoThumbBox(
                media = media,
                repo = repo,
                showThumbnail = uiState.settings.showThumbnails,
                showDuration = uiState.settings.showDurationBadges,
                showResolution = uiState.settings.showResolutionBadges,
                modifier = Modifier.width(92.dp).height(54.dp)
              )
              Spacer(Modifier.width(10.dp))
              Column(modifier = Modifier.weight(1f)) {
                Text(media.fileName, color = tokens.textPrimary, fontWeight = FontWeight.Bold, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(Formatters.formatBytes(media.sizeBytes), color = tokens.textSecondary, fontSize = 10.sp)
              }
              IconButton(onClick = { onMoveEntryOrder(currentEntries, idx, -1) }, modifier = Modifier.size(28.dp)) {
                Icon(Icons.Default.ArrowUpward, contentDescription = "Up", tint = tokens.textSecondary, modifier = Modifier.size(15.dp))
              }
              IconButton(onClick = { onMoveEntryOrder(currentEntries, idx, 1) }, modifier = Modifier.size(28.dp)) {
                Icon(Icons.Default.ArrowDownward, contentDescription = "Down", tint = tokens.textSecondary, modifier = Modifier.size(15.dp))
              }
              IconButton(onClick = { moveCopyTarget = Pair(entry, false) }, modifier = Modifier.size(28.dp)) {
                Icon(Icons.Default.DriveFileMove, contentDescription = "Move", tint = tokens.textSecondary, modifier = Modifier.size(15.dp))
              }
              IconButton(onClick = { moveCopyTarget = Pair(entry, true) }, modifier = Modifier.size(28.dp)) {
                Icon(Icons.Default.ContentCopy, contentDescription = "Copy", tint = tokens.textSecondary, modifier = Modifier.size(15.dp))
              }
              IconButton(onClick = { onDeleteEntryOrMedia(media, entry.id) }, modifier = Modifier.size(28.dp)) {
                Icon(Icons.Default.Delete, contentDescription = "Delete", tint = Color(0xFFFF4D67), modifier = Modifier.size(16.dp))
              }
            }
          }
        }
      }
    }
  }

  // Create or Customize Playlist Dialog
  if (creatingNewPlaylist || showPlaylistEditor != null) {
    PlaylistEditorDialog(
      existing = showPlaylistEditor,
      onSave = { name, desc, hex ->
        val ed = showPlaylistEditor
        if (ed == null) onCreatePlaylist(name, desc, hex)
        else onUpdatePlaylist(ed.id, name, desc, hex)
        creatingNewPlaylist = false
        showPlaylistEditor = null
      },
      onDismiss = {
        creatingNewPlaylist = false
        showPlaylistEditor = null
      }
    )
  }

  // Create or Rename Folder Dialog
  folderPrompt?.let { (parentId, existingFolder) ->
    var name by remember { mutableStateOf(existingFolder?.name ?: "") }
    AlertDialog(
      onDismissRequest = { folderPrompt = null },
      containerColor = tokens.surface,
      title = { Text(if (existingFolder == null) "New Playlist Subfolder" else "Rename Folder", color = tokens.textPrimary) },
      text = {
        OutlinedTextField(
          value = name,
          onValueChange = { name = it },
          label = { Text("Folder Name") },
          singleLine = true,
          modifier = Modifier.fillMaxWidth()
        )
      },
      confirmButton = {
        Button(
          onClick = {
            if (existingFolder == null && activePlaylist != null) onCreateFolder(activePlaylist.id, parentId, name)
            else if (existingFolder != null) onRenameFolder(existingFolder.id, name)
            folderPrompt = null
          },
          colors = ButtonDefaults.buttonColors(containerColor = tokens.accent, contentColor = Color.White)
        ) {
          Text("Save")
        }
      },
      dismissButton = { TextButton(onClick = { folderPrompt = null }) { Text("Cancel") } }
    )
  }

  // Move / Copy Entry Dialog
  moveCopyTarget?.let { (entry, isCopy) ->
    AlertDialog(
      onDismissRequest = { moveCopyTarget = null },
      containerColor = tokens.surface,
      title = { Text(if (isCopy) "Copy to Playlist" else "Move to Playlist", color = tokens.textPrimary) },
      text = {
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
          uiState.playlists.forEach { pl ->
            Row(
              modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(8.dp))
                .background(tokens.card)
                .clickable {
                  onMoveOrCopyEntry(entry.id, pl.id, null, isCopy)
                  moveCopyTarget = null
                }
                .padding(12.dp),
              verticalAlignment = Alignment.CenterVertically
            ) {
              Box(Modifier.size(10.dp).clip(CircleShape).background(ColorUtils.parseHexColor(pl.colorHex)))
              Spacer(Modifier.width(10.dp))
              Text(pl.name, color = tokens.textPrimary, fontWeight = FontWeight.SemiBold)
            }
          }
        }
      },
      confirmButton = {},
      dismissButton = { TextButton(onClick = { moveCopyTarget = null }) { Text("Cancel") } }
    )
  }
}

@Composable
private fun PlaylistEditorDialog(
  existing: Playlist?,
  onSave: (String, String, String) -> Unit,
  onDismiss: () -> Unit
) {
  val tokens = LocalAdbTokens.current
  var name by remember { mutableStateOf(existing?.name ?: "") }
  var desc by remember { mutableStateOf(existing?.description ?: "") }
  var colorHex by remember { mutableStateOf(existing?.colorHex ?: "#E50914") }
  var showColorPicker by remember { mutableStateOf(false) }

  AlertDialog(
    onDismissRequest = onDismiss,
    containerColor = tokens.surface,
    title = { Text(if (existing == null) "Create Playlist" else "Customize Playlist", color = tokens.textPrimary, fontWeight = FontWeight.Bold) },
    text = {
      Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        OutlinedTextField(
          value = name,
          onValueChange = { name = it },
          label = { Text("Playlist Name") },
          singleLine = true,
          modifier = Modifier.fillMaxWidth()
        )
        OutlinedTextField(
          value = desc,
          onValueChange = { desc = it },
          label = { Text("Description (optional)") },
          singleLine = true,
          modifier = Modifier.fillMaxWidth()
        )
        Row(
          modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(8.dp))
            .background(tokens.card)
            .clickable { showColorPicker = true }
            .padding(10.dp),
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.SpaceBetween
        ) {
          Text("Tag Color ($colorHex)", color = tokens.textPrimary, fontSize = 12.sp)
          Box(Modifier.size(22.dp).clip(CircleShape).background(ColorUtils.parseHexColor(colorHex)))
        }
      }
    },
    confirmButton = {
      Button(
        onClick = { onSave(name.ifBlank { "My Playlist" }, desc, colorHex) },
        colors = ButtonDefaults.buttonColors(containerColor = tokens.accent, contentColor = Color.White)
      ) {
        Text("Save")
      }
    },
    dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } }
  )

  if (showColorPicker) {
    HexColorEditorDialog(
      title = "Playlist Accent Color",
      initialHex = colorHex,
      onSave = {
        colorHex = it
        showColorPicker = false
      },
      onDismiss = { showColorPicker = false }
    )
  }
}
