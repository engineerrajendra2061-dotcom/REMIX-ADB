package com.adb.videoplayer.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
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
import com.adb.videoplayer.ui.components.BadgeChip
import com.adb.videoplayer.ui.components.GamingCard
import com.adb.videoplayer.ui.components.VideoThumbBox
import com.adb.videoplayer.ui.theme.LocalAdbTokens
import com.adb.videoplayer.util.Formatters

private enum class VisionMode(val label: String) {
  ANALYSIS("Analysis & Stats"),
  SEARCH("Smart Search"),
  DUPLICATES("Duplicate Finder"),
  UHD_PICKS("4K & Favorites")
}

private fun classifyVideo(item: MediaItem): String {
  val lower = "${item.fileName} ${item.folderPath}".lowercase()
  return when {
    item.durationMs >= 2_400_000L || "movie" in lower -> "Movies"
    "song" in lower || "music" in lower || "dance" in lower -> "Music Videos"
    item.durationMs <= 120_000L -> "Short Clips"
    else -> "General Videos"
  }
}

@Composable
fun SmartVisionScreen(
  uiState: AppUiState,
  repo: DeviceMediaRepository,
  onRescan: () -> Unit,
  onPlayMedia: (MediaItem) -> Unit,
  onDeleteMedia: (List<MediaItem>, String) -> Unit
) {
  val tokens = LocalAdbTokens.current
  var mode by remember { mutableStateOf(VisionMode.ANALYSIS) }
  var smartQuery by remember { mutableStateOf("") }

  val totalSize = remember(uiState.allMedia) { uiState.allMedia.sumOf { it.sizeBytes } }
  val totalDurMs = remember(uiState.allMedia) { uiState.allMedia.sumOf { it.durationMs } }
  val favCount = remember(uiState.allMedia) { uiState.allMedia.count { it.isFavorite } }
  val catCounts = remember(uiState.allMedia) {
    uiState.allMedia.groupingBy { classifyVideo(it) }.eachCount()
  }

  Column(
    modifier = Modifier
      .fillMaxSize()
      .background(tokens.background)
      .padding(horizontal = 12.dp, vertical = 8.dp)
  ) {
    Row(
      modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
      horizontalArrangement = Arrangement.spacedBy(6.dp)
    ) {
      VisionMode.entries.forEach { m ->
        val label = if (m == VisionMode.DUPLICATES) "${m.label} (${uiState.duplicateGroups.size})" else m.label
        FilterChip(
          selected = mode == m,
          onClick = { mode = m },
          label = { Text(label, fontSize = 11.sp) },
          colors = FilterChipDefaults.filterChipColors(selectedContainerColor = tokens.accent, selectedLabelColor = Color.White)
        )
      }
    }

    Spacer(Modifier.height(6.dp))

    when (mode) {
      VisionMode.ANALYSIS -> {
        LazyColumn(modifier = Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
          item {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
              StatTile("Videos", "${uiState.allMedia.size}", Modifier.weight(1f))
              StatTile("Storage", Formatters.formatBytes(totalSize), Modifier.weight(1f))
            }
            Spacer(Modifier.height(8.dp))
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
              StatTile("Duration", String.format("%.1f hrs", totalDurMs / 3_600_000.0), Modifier.weight(1f))
              StatTile("Duplicates", "${uiState.duplicateGroups.size} grp", Modifier.weight(1f))
            }
          }

          item {
            GamingCard {
              Column(modifier = Modifier.fillMaxWidth().padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                  Text("Smart Categories", color = tokens.textPrimary, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                  Button(
                    onClick = onRescan,
                    colors = ButtonDefaults.buttonColors(containerColor = tokens.accent, contentColor = Color.White)
                  ) {
                    Text("Rescan", fontSize = 11.sp)
                  }
                }
                Row(modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                  catCounts.forEach { (cat, cnt) ->
                    BadgeChip("$cat: $cnt", highlighted = cat == "Movies" || cat == "Music Videos")
                  }
                  BadgeChip("Favorites: $favCount")
                }
              }
            }
          }

          items(uiState.allMedia.take(20), key = { it.id }) { item ->
            GamingCard(onClick = { onPlayMedia(item) }) {
              Row(modifier = Modifier.fillMaxWidth().padding(8.dp), verticalAlignment = Alignment.CenterVertically) {
                VideoThumbBox(item, repo, uiState.settings.showThumbnails, true, true, Modifier.width(88.dp).height(52.dp))
                Spacer(Modifier.width(10.dp))
                Column(modifier = Modifier.weight(1f)) {
                  Text(item.fileName, color = tokens.textPrimary, fontWeight = FontWeight.Bold, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                  Text("${classifyVideo(item)} • ${Formatters.formatBytes(item.sizeBytes)}", color = tokens.textSecondary, fontSize = 10.sp)
                }
                IconButton(onClick = { onDeleteMedia(listOf(item), "Smart Vision") }) {
                  Icon(Icons.Default.Delete, contentDescription = "Delete", tint = Color(0xFFFF4D67))
                }
              }
            }
          }
        }
      }

      VisionMode.SEARCH -> {
        OutlinedTextField(
          value = smartQuery,
          onValueChange = { smartQuery = it },
          label = { Text("Search by 4K, codec, folder, filename...") },
          leadingIcon = { Icon(Icons.Default.Search, contentDescription = null) },
          singleLine = true,
          modifier = Modifier.fillMaxWidth()
        )
        Spacer(Modifier.height(8.dp))
        val results = remember(uiState.allMedia, smartQuery) {
          val q = smartQuery.trim().lowercase()
          if (q.isBlank()) uiState.allMedia
          else uiState.allMedia.filter {
            val tag = Formatters.formatResolutionTag(it.width, it.height).lowercase()
            "${it.fileName} ${it.folderPath} ${it.mimeType} $tag ${classifyVideo(it)}".lowercase().contains(q)
          }
        }
        LazyColumn(modifier = Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
          items(results, key = { it.id }) { item ->
            GamingCard(onClick = { onPlayMedia(item) }) {
              Row(modifier = Modifier.fillMaxWidth().padding(8.dp), verticalAlignment = Alignment.CenterVertically) {
                VideoThumbBox(item, repo, uiState.settings.showThumbnails, true, true, Modifier.width(88.dp).height(52.dp))
                Spacer(Modifier.width(10.dp))
                Column(modifier = Modifier.weight(1f)) {
                  Text(item.fileName, color = tokens.textPrimary, fontWeight = FontWeight.Bold, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                  Text(item.folderPath.ifBlank { item.mimeType }, color = tokens.textSecondary, fontSize = 10.sp)
                }
                IconButton(onClick = { onDeleteMedia(listOf(item), "Smart Search") }) {
                  Icon(Icons.Default.Delete, contentDescription = "Delete", tint = Color(0xFFFF4D67))
                }
              }
            }
          }
        }
      }

      VisionMode.DUPLICATES -> {
        LazyColumn(modifier = Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
          if (uiState.duplicateGroups.isEmpty()) {
            item {
              Text("No duplicate videos detected across your library.", color = tokens.textMuted, modifier = Modifier.padding(24.dp))
            }
          } else {
            items(uiState.duplicateGroups, key = { it.key }) { grp ->
              GamingCard(selected = true) {
                Column(modifier = Modifier.fillMaxWidth().padding(10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                  Text(grp.reason, color = Color(0xFFF59E0B), fontWeight = FontWeight.Bold, fontSize = 12.sp)
                  grp.items.forEach { dup ->
                    Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                      Column(modifier = Modifier.weight(1f)) {
                        Text(dup.fileName, color = tokens.textPrimary, fontWeight = FontWeight.SemiBold, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text("${dup.folderPath} • ${Formatters.formatBytes(dup.sizeBytes)}", color = tokens.textSecondary, fontSize = 10.sp)
                      }
                      IconButton(onClick = { onDeleteMedia(listOf(dup), "Duplicate Cleanup") }) {
                        Icon(Icons.Default.Delete, contentDescription = "Delete Duplicate", tint = Color(0xFFFF4D67))
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }

      VisionMode.UHD_PICKS -> {
        val picks = remember(uiState.allMedia) {
          uiState.allMedia.filter { it.isFavorite || maxOf(it.width, it.height) >= 1900 }.ifEmpty { uiState.allMedia.take(25) }
        }
        LazyColumn(modifier = Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
          items(picks, key = { it.id }) { item ->
            GamingCard(onClick = { onPlayMedia(item) }) {
              Row(modifier = Modifier.fillMaxWidth().padding(8.dp), verticalAlignment = Alignment.CenterVertically) {
                VideoThumbBox(item, repo, uiState.settings.showThumbnails, true, true, Modifier.width(92.dp).height(54.dp))
                Spacer(Modifier.width(10.dp))
                Column(modifier = Modifier.weight(1f)) {
                  Text(item.fileName, color = tokens.textPrimary, fontWeight = FontWeight.Bold, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                  Text("${Formatters.formatResolutionTag(item.width, item.height)} • ${Formatters.formatBytes(item.sizeBytes)}", color = tokens.textSecondary, fontSize = 10.sp)
                }
                IconButton(onClick = { onDeleteMedia(listOf(item), "Smart Picks") }) {
                  Icon(Icons.Default.Delete, contentDescription = "Delete", tint = Color(0xFFFF4D67))
                }
              }
            }
          }
        }
      }
    }
  }
}

@Composable
private fun StatTile(label: String, value: String, modifier: Modifier = Modifier) {
  val tokens = LocalAdbTokens.current
  GamingCard(modifier = modifier) {
    Column(modifier = Modifier.fillMaxWidth().padding(12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
      Text(value, color = tokens.accent, fontWeight = FontWeight.ExtraBold, fontSize = 18.sp)
      Text(label, color = tokens.textSecondary, fontSize = 11.sp)
    }
  }
}
