package com.adb.videoplayer.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowDownward
import androidx.compose.material.icons.filled.ArrowUpward
import androidx.compose.material.icons.filled.CreateNewFolder
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.DeleteSweep
import androidx.compose.material.icons.filled.FilterNone
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Save
import androidx.compose.material.icons.filled.Shuffle
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.adb.videoplayer.AppUiState
import com.adb.videoplayer.data.DeviceMediaRepository
import com.adb.videoplayer.model.MediaItem
import com.adb.videoplayer.model.SavedQueue
import com.adb.videoplayer.ui.components.BadgeChip
import com.adb.videoplayer.ui.components.GamingCard
import com.adb.videoplayer.ui.components.VideoThumbBox
import com.adb.videoplayer.ui.theme.LocalAdbTokens
import com.adb.videoplayer.util.Formatters

private enum class QueueSubTab(val label: String) {
  MAIN_QUEUE("Active Queue"),
  SAVED_QUEUES("Saved Queues"),
  RECENT("Recently Added"),
  IMPORTS("Import History")
}

@Composable
fun QueueImportScreen(
  uiState: AppUiState,
  repo: DeviceMediaRepository,
  onPlayMedia: (MediaItem) -> Unit,
  onMoveQueueItem: (Int, Int) -> Unit,
  onShuffleQueue: () -> Unit,
  onDedupeQueue: () -> Unit,
  onClearQueue: () -> Unit,
  onSaveQueueSnapshot: (String) -> Unit,
  onLoadSavedQueue: (SavedQueue) -> Unit,
  onDeleteSavedQueue: (String) -> Unit,
  onImportFiles: () -> Unit,
  onImportFolder: () -> Unit,
  onRescanDevice: () -> Unit,
  onClearImportHistory: () -> Unit,
  onDeleteQueueIndex: (MediaItem, Int) -> Unit,
  onDeleteLibraryMedia: (MediaItem, String) -> Unit
) {
  val tokens = LocalAdbTokens.current
  var subTab by remember { mutableStateOf(QueueSubTab.MAIN_QUEUE) }
  var showSaveDialog by remember { mutableStateOf(false) }

  Column(
    modifier = Modifier
      .fillMaxSize()
      .background(tokens.background)
      .padding(horizontal = 12.dp, vertical = 8.dp)
  ) {
    // Batch Import Drop / Action Card
    GamingCard(modifier = Modifier.fillMaxWidth()) {
      Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(
          modifier = Modifier.fillMaxWidth(),
          horizontalArrangement = Arrangement.SpaceBetween,
          verticalAlignment = Alignment.CenterVertically
        ) {
          Column(modifier = Modifier.weight(1f)) {
            Text("Queue & Batch Importer", color = tokens.textPrimary, fontWeight = FontWeight.Bold, fontSize = 14.sp)
            Text("Queue: ${uiState.queue.size} videos • Saved: ${uiState.savedQueues.size}", color = tokens.textSecondary, fontSize = 11.sp)
          }
          BadgeChip("${uiState.importJobs.size} Jobs", highlighted = true)
        }
        Row(
          modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
          horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
          Button(
            onClick = onImportFiles,
            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
            colors = ButtonDefaults.buttonColors(containerColor = tokens.accent, contentColor = Color.White)
          ) {
            Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(15.dp))
            Spacer(Modifier.width(4.dp))
            Text("Import Videos", fontSize = 11.sp)
          }
          OutlinedButton(
            onClick = onImportFolder,
            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
            border = BorderStroke(1.dp, tokens.borderSubtle)
          ) {
            Icon(Icons.Default.CreateNewFolder, contentDescription = null, modifier = Modifier.size(15.dp))
            Spacer(Modifier.width(4.dp))
            Text("Import Folder", fontSize = 11.sp, color = tokens.textPrimary)
          }
          OutlinedButton(
            onClick = onRescanDevice,
            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
            border = BorderStroke(1.dp, tokens.borderSubtle)
          ) {
            Icon(Icons.Default.Refresh, contentDescription = null, modifier = Modifier.size(15.dp))
            Spacer(Modifier.width(4.dp))
            Text("Scan Device", fontSize = 11.sp, color = tokens.textPrimary)
          }
        }
      }
    }

    // Subtab Filter Strip
    Row(
      modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(vertical = 6.dp),
      horizontalArrangement = Arrangement.spacedBy(6.dp)
    ) {
      QueueSubTab.entries.forEach { t ->
        FilterChip(
          selected = subTab == t,
          onClick = { subTab = t },
          label = { Text(t.label, fontSize = 11.sp) },
          colors = FilterChipDefaults.filterChipColors(selectedContainerColor = tokens.accent, selectedLabelColor = Color.White)
        )
      }
    }

    when (subTab) {
      QueueSubTab.MAIN_QUEUE -> {
        Row(
          modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(bottom = 6.dp),
          horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
          OutlinedButton(onClick = onShuffleQueue, contentPadding = PaddingValues(horizontal = 9.dp, vertical = 4.dp)) {
            Icon(Icons.Default.Shuffle, contentDescription = null, modifier = Modifier.size(14.dp))
            Spacer(Modifier.width(4.dp))
            Text("Shuffle", fontSize = 11.sp)
          }
          OutlinedButton(onClick = onDedupeQueue, contentPadding = PaddingValues(horizontal = 9.dp, vertical = 4.dp)) {
            Icon(Icons.Default.FilterNone, contentDescription = null, modifier = Modifier.size(14.dp))
            Spacer(Modifier.width(4.dp))
            Text("Deduplicate", fontSize = 11.sp)
          }
          OutlinedButton(
            onClick = { showSaveDialog = true },
            enabled = uiState.queue.isNotEmpty(),
            contentPadding = PaddingValues(horizontal = 9.dp, vertical = 4.dp)
          ) {
            Icon(Icons.Default.Save, contentDescription = null, modifier = Modifier.size(14.dp))
            Spacer(Modifier.width(4.dp))
            Text("Save Queue", fontSize = 11.sp)
          }
          OutlinedButton(onClick = onClearQueue, contentPadding = PaddingValues(horizontal = 9.dp, vertical = 4.dp)) {
            Icon(Icons.Default.DeleteSweep, contentDescription = null, modifier = Modifier.size(14.dp), tint = Color(0xFFFF4D67))
            Spacer(Modifier.width(4.dp))
            Text("Clear", fontSize = 11.sp, color = Color(0xFFFF4D67))
          }
        }

        LazyColumn(modifier = Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
          itemsIndexed(uiState.queue, key = { idx, m -> "${m.id}_$idx" }) { idx, media ->
            GamingCard(onClick = { onPlayMedia(media) }) {
              Row(modifier = Modifier.fillMaxWidth().padding(8.dp), verticalAlignment = Alignment.CenterVertically) {
                VideoThumbBox(
                  media = media,
                  repo = repo,
                  showThumbnail = uiState.settings.showThumbnails,
                  showDuration = true,
                  showResolution = true,
                  modifier = Modifier.width(88.dp).height(52.dp)
                )
                Spacer(Modifier.width(10.dp))
                Column(modifier = Modifier.weight(1f)) {
                  Text(media.fileName, color = tokens.textPrimary, fontWeight = FontWeight.Bold, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                  Text(Formatters.formatBytes(media.sizeBytes), color = tokens.textSecondary, fontSize = 10.sp)
                }
                IconButton(onClick = { onMoveQueueItem(idx, -1) }, modifier = Modifier.size(28.dp)) {
                  Icon(Icons.Default.ArrowUpward, contentDescription = "Move Up", tint = tokens.textSecondary, modifier = Modifier.size(15.dp))
                }
                IconButton(onClick = { onMoveQueueItem(idx, 1) }, modifier = Modifier.size(28.dp)) {
                  Icon(Icons.Default.ArrowDownward, contentDescription = "Move Down", tint = tokens.textSecondary, modifier = Modifier.size(15.dp))
                }
                IconButton(onClick = { onDeleteQueueIndex(media, idx) }, modifier = Modifier.size(28.dp)) {
                  Icon(Icons.Default.Delete, contentDescription = "Delete", tint = Color(0xFFFF4D67), modifier = Modifier.size(16.dp))
                }
              }
            }
          }
        }
      }

      QueueSubTab.SAVED_QUEUES -> {
        LazyColumn(modifier = Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
          items(uiState.savedQueues, key = { it.id }) { sq ->
            GamingCard {
              Row(modifier = Modifier.fillMaxWidth().padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(modifier = Modifier.weight(1f)) {
                  Text(sq.name, color = tokens.textPrimary, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                  Text("${sq.mediaIds.size} video(s) • ${Formatters.formatDate(sq.createdAtMs)}", color = tokens.textSecondary, fontSize = 11.sp)
                }
                Button(
                  onClick = { onLoadSavedQueue(sq) },
                  contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                  colors = ButtonDefaults.buttonColors(containerColor = tokens.accent, contentColor = Color.White)
                ) {
                  Icon(Icons.Default.PlayArrow, contentDescription = null, modifier = Modifier.size(15.dp))
                  Text("Load", fontSize = 11.sp)
                }
                IconButton(onClick = { onDeleteSavedQueue(sq.id) }) {
                  Icon(Icons.Default.Delete, contentDescription = "Delete Snapshot", tint = Color(0xFFFF4D67))
                }
              }
            }
          }
        }
      }

      QueueSubTab.RECENT -> {
        val recent = remember(uiState.allMedia) { uiState.allMedia.sortedByDescending { it.dateAddedMs }.take(50) }
        LazyColumn(modifier = Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
          items(recent, key = { it.id }) { media ->
            GamingCard(onClick = { onPlayMedia(media) }) {
              Row(modifier = Modifier.fillMaxWidth().padding(8.dp), verticalAlignment = Alignment.CenterVertically) {
                VideoThumbBox(media, repo, uiState.settings.showThumbnails, true, true, Modifier.width(86.dp).height(50.dp))
                Spacer(Modifier.width(10.dp))
                Column(modifier = Modifier.weight(1f)) {
                  Text(media.fileName, color = tokens.textPrimary, fontWeight = FontWeight.Bold, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                  Text(Formatters.formatDate(media.dateAddedMs), color = tokens.textSecondary, fontSize = 10.sp)
                }
                IconButton(onClick = { onDeleteLibraryMedia(media, "Recently Added") }) {
                  Icon(Icons.Default.Delete, contentDescription = "Delete", tint = Color(0xFFFF4D67))
                }
              }
            }
          }
        }
      }

      QueueSubTab.IMPORTS -> {
        Column(modifier = Modifier.fillMaxSize()) {
          Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
            TextButton(onClick = onClearImportHistory) {
              Text("Clear Import History", color = Color(0xFFFF4D67), fontSize = 12.sp)
            }
          }
          LazyColumn(modifier = Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items(uiState.importJobs, key = { it.id }) { job ->
              GamingCard {
                Column(modifier = Modifier.fillMaxWidth().padding(10.dp)) {
                  Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text(job.sourceLabel, color = tokens.textPrimary, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                    BadgeChip(job.status.uppercase(), highlighted = job.failedCount > 0)
                  }
                  Text(
                    "Imported ${job.importedFiles} / ${job.totalFiles}" + if (job.failedCount > 0) " (${job.failedCount} failed)" else "",
                    color = tokens.textSecondary,
                    fontSize = 11.sp
                  )
                  if (job.errorMessage.isNotBlank()) {
                    Text(job.errorMessage, color = Color(0xFFFF4D67), fontSize = 11.sp)
                  }
                }
              }
            }
          }
        }
      }
    }
  }

  if (showSaveDialog) {
    var name by remember { mutableStateOf("") }
    AlertDialog(
      onDismissRequest = { showSaveDialog = false },
      containerColor = tokens.surface,
      title = { Text("Save Queue Snapshot", color = tokens.textPrimary) },
      text = {
        OutlinedTextField(
          value = name,
          onValueChange = { name = it },
          label = { Text("Queue Name") },
          singleLine = true,
          modifier = Modifier.fillMaxWidth()
        )
      },
      confirmButton = {
        Button(
          onClick = {
            onSaveQueueSnapshot(name.ifBlank { "Saved Queue" })
            showSaveDialog = false
          },
          colors = ButtonDefaults.buttonColors(containerColor = tokens.accent, contentColor = Color.White)
        ) {
          Text("Save")
        }
      },
      dismissButton = { TextButton(onClick = { showSaveDialog = false }) { Text("Cancel") } }
    )
  }
}
