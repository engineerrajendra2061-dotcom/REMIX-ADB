package com.adb.videoplayer.ui.components

import android.graphics.Bitmap
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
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
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.DeleteForever
import androidx.compose.material.icons.filled.Forward5
import androidx.compose.material.icons.filled.Movie
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.PlaylistAdd
import androidx.compose.material.icons.filled.Replay5
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.adb.videoplayer.DeletePromptState
import com.adb.videoplayer.data.DeviceMediaRepository
import com.adb.videoplayer.model.MediaItem
import com.adb.videoplayer.model.Playlist
import com.adb.videoplayer.player.PlaybackUiState
import com.adb.videoplayer.ui.theme.LocalAdbTokens
import com.adb.videoplayer.util.ColorUtils
import com.adb.videoplayer.util.Formatters

@Composable
fun VideoThumbBox(
  media: MediaItem?,
  repo: DeviceMediaRepository,
  showThumbnail: Boolean,
  showDuration: Boolean,
  showResolution: Boolean,
  modifier: Modifier = Modifier
) {
  val tokens = LocalAdbTokens.current
  val bmp by produceState<Bitmap?>(initialValue = null, media?.id, showThumbnail) {
    value = if (media != null && showThumbnail) repo.loadThumbnail(media) else null
  }

  Box(
    modifier = modifier
      .clip(RoundedCornerShape((tokens.cornerRadius - 3.dp).coerceAtLeast(4.dp)))
      .background(Color(0xFF06070B))
      .border(1.dp, tokens.borderSubtle, RoundedCornerShape((tokens.cornerRadius - 3.dp).coerceAtLeast(4.dp))),
    contentAlignment = Alignment.Center
  ) {
    if (bmp != null) {
      Image(
        bitmap = bmp!!.asImageBitmap(),
        contentDescription = media?.fileName,
        contentScale = ContentScale.Crop,
        modifier = Modifier.fillMaxSize()
      )
    } else {
      Icon(
        imageVector = Icons.Default.Movie,
        contentDescription = null,
        tint = tokens.accent.copy(alpha = 0.7f),
        modifier = Modifier.size(30.dp)
      )
    }

    if (media != null && showResolution && (media.width > 0 || media.height > 0)) {
      val tag = Formatters.formatResolutionTag(media.width, media.height)
      val isUhd = tag == "4K" || tag == "8K"
      Box(
        modifier = Modifier
          .align(Alignment.TopStart)
          .padding(5.dp)
          .clip(RoundedCornerShape(4.dp))
          .background(if (isUhd) Color(0xCC14532D) else Color(0xBF0A0B10))
          .border(1.dp, if (isUhd) Color(0xFF22C55E) else tokens.borderGlow, RoundedCornerShape(4.dp))
          .padding(horizontal = 5.dp, vertical = 1.dp)
      ) {
        Text(
          text = tag,
          color = Color.White,
          fontSize = 9.sp,
          fontWeight = FontWeight.Bold
        )
      }
    }

    if (media != null && showDuration && media.durationMs > 0L) {
      Box(
        modifier = Modifier
          .align(Alignment.BottomEnd)
          .padding(5.dp)
          .clip(RoundedCornerShape(4.dp))
          .background(Color(0xCC000000))
          .padding(horizontal = 5.dp, vertical = 1.dp)
      ) {
        Text(
          text = Formatters.formatDurationMs(media.durationMs),
          color = Color.White,
          fontSize = 10.sp,
          fontWeight = FontWeight.SemiBold
        )
      }
    }
  }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
fun GamingCard(
  modifier: Modifier = Modifier,
  selected: Boolean = false,
  onClick: (() -> Unit)? = null,
  onLongClick: (() -> Unit)? = null,
  content: @Composable ColumnScope.() -> Unit
) {
  val tokens = LocalAdbTokens.current
  val shape = RoundedCornerShape(tokens.cornerRadius)
  val border = if (selected) {
    BorderStroke(1.5.dp, tokens.accent)
  } else {
    BorderStroke(1.dp, tokens.borderSubtle)
  }
  val clickMod = when {
    onClick != null && onLongClick != null ->
      Modifier.combinedClickable(onClick = onClick, onLongClick = onLongClick)
    onClick != null -> Modifier.clickable(onClick = onClick)
    else -> Modifier
  }

  Surface(
    modifier = modifier.clip(shape).then(clickMod),
    shape = shape,
    color = if (selected) tokens.elevatedCard else tokens.card,
    border = border
  ) {
    Column(content = content)
  }
}

@Composable
fun BadgeChip(text: String, highlighted: Boolean = false) {
  val tokens = LocalAdbTokens.current
  Box(
    modifier = Modifier
      .clip(RoundedCornerShape(6.dp))
      .background(if (highlighted) tokens.accentSoft else tokens.surface)
      .border(1.dp, if (highlighted) tokens.borderGlow else tokens.borderSubtle, RoundedCornerShape(6.dp))
      .padding(horizontal = 7.dp, vertical = 2.dp)
  ) {
    Text(
      text = text,
      fontSize = 10.sp,
      fontWeight = FontWeight.SemiBold,
      color = if (highlighted) tokens.accent else tokens.textSecondary
    )
  }
}

@Composable
fun MiniNowPlayingBar(
  playbackState: PlaybackUiState,
  skipBackSec: Int,
  skipForwardSec: Int,
  onOpenPlayer: () -> Unit,
  onTogglePlay: () -> Unit,
  onSkip: (Int) -> Unit,
  onStop: () -> Unit
) {
  val tokens = LocalAdbTokens.current
  val title = playbackState.activeMedia?.fileName ?: playbackState.networkStreamUrl ?: return

  Surface(
    modifier = Modifier
      .fillMaxWidth()
      .clickable(onClick = onOpenPlayer),
    color = tokens.surface,
    border = BorderStroke(1.dp, tokens.borderGlow)
  ) {
    Column {
      val progress = if (playbackState.durationMs > 0L) {
        (playbackState.positionMs.toFloat() / playbackState.durationMs.toFloat()).coerceIn(0f, 1f)
      } else {
        0f
      }
      LinearProgressIndicator(
        progress = { progress },
        modifier = Modifier.fillMaxWidth().height(2.5.dp),
        color = tokens.accent,
        trackColor = tokens.borderSubtle
      )
      Row(
        modifier = Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically
      ) {
        Icon(Icons.Default.Movie, contentDescription = null, tint = tokens.accent, modifier = Modifier.size(20.dp))
        Spacer(Modifier.width(8.dp))
        Column(modifier = Modifier.weight(1f)) {
          Text(
            text = title,
            color = tokens.textPrimary,
            fontSize = 12.sp,
            fontWeight = FontWeight.Bold,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
          )
          Text(
            text = "${Formatters.formatDurationMs(playbackState.positionMs)} / ${Formatters.formatDurationMs(playbackState.durationMs)}",
            color = tokens.textSecondary,
            fontSize = 10.sp
          )
        }
        IconButton(onClick = { onSkip(-skipBackSec) }, modifier = Modifier.size(34.dp)) {
          Icon(Icons.Default.Replay5, contentDescription = "-${skipBackSec}s", tint = tokens.textPrimary)
        }
        IconButton(
          onClick = onTogglePlay,
          modifier = Modifier
            .size(36.dp)
            .clip(CircleShape)
            .background(tokens.accent)
        ) {
          Icon(
            imageVector = if (playbackState.isPlaying) Icons.Default.Pause else Icons.Default.PlayArrow,
            contentDescription = "Play/Pause",
            tint = Color.White
          )
        }
        IconButton(onClick = { onSkip(skipForwardSec) }, modifier = Modifier.size(34.dp)) {
          Icon(Icons.Default.Forward5, contentDescription = "+${skipForwardSec}s", tint = tokens.textPrimary)
        }
        IconButton(onClick = onStop, modifier = Modifier.size(32.dp)) {
          Icon(Icons.Default.Close, contentDescription = "Stop", tint = tokens.textMuted, modifier = Modifier.size(16.dp))
        }
      }
    }
  }
}

@Composable
fun DeleteConfirmDialog(
  prompt: DeletePromptState,
  onRemoveFromApp: () -> Unit,
  onDeleteFromDevice: () -> Unit,
  onDismiss: () -> Unit
) {
  val tokens = LocalAdbTokens.current
  val count = maxOf(prompt.items.size, prompt.playlistEntryIds.size, prompt.queueIndices.size)
  val firstTitle = prompt.items.firstOrNull()?.fileName ?: "$count item(s)"

  AlertDialog(
    onDismissRequest = onDismiss,
    containerColor = tokens.surface,
    titleContentColor = tokens.textPrimary,
    textContentColor = tokens.textSecondary,
    icon = {
      Icon(Icons.Default.Delete, contentDescription = null, tint = tokens.accent)
    },
    title = {
      Text(
        text = if (count > 1) "Delete $count Videos?" else "Delete Video?",
        fontWeight = FontWeight.Bold
      )
    },
    text = {
      Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(
          text = if (count == 1) "\"$firstTitle\"" else "$count videos selected from ${prompt.sourceContextLabel}.",
          color = tokens.textPrimary,
          fontWeight = FontWeight.Medium,
          fontSize = 13.sp
        )
        Text(
          text = "Choose whether to remove only from ADB Video Player (${prompt.sourceContextLabel}) or permanently erase the file(s) from device storage.",
          fontSize = 12.sp
        )
        Spacer(Modifier.height(4.dp))
        OutlinedButton(
          onClick = onRemoveFromApp,
          modifier = Modifier.fillMaxWidth(),
          border = BorderStroke(1.dp, tokens.borderGlow)
        ) {
          Icon(Icons.Default.Delete, contentDescription = null, modifier = Modifier.size(16.dp))
          Spacer(Modifier.width(6.dp))
          Text("Remove from ${prompt.sourceContextLabel} Only")
        }
        if (prompt.items.isNotEmpty()) {
          Button(
            onClick = onDeleteFromDevice,
            modifier = Modifier.fillMaxWidth(),
            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFB91C1C), contentColor = Color.White)
          ) {
            Icon(Icons.Default.DeleteForever, contentDescription = null, modifier = Modifier.size(16.dp))
            Spacer(Modifier.width(6.dp))
            Text("Delete Permanently from Device")
          }
        }
      }
    },
    confirmButton = {},
    dismissButton = {
      TextButton(onClick = onDismiss) {
        Text("Cancel", color = tokens.textSecondary)
      }
    }
  )
}

@Composable
fun MediaPropertiesDialog(
  media: MediaItem,
  onDismiss: () -> Unit,
  onPlay: () -> Unit,
  onAddToPlaylist: () -> Unit,
  onDelete: () -> Unit
) {
  val tokens = LocalAdbTokens.current
  AlertDialog(
    onDismissRequest = onDismiss,
    containerColor = tokens.surface,
    titleContentColor = tokens.textPrimary,
    textContentColor = tokens.textSecondary,
    title = {
      Text(media.fileName, fontWeight = FontWeight.Bold, maxLines = 2, overflow = TextOverflow.Ellipsis)
    },
    text = {
      Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        PropRow("Duration", Formatters.formatDurationMs(media.durationMs))
        PropRow("Resolution", if (media.width > 0) "${media.width} × ${media.height} (${Formatters.formatResolutionTag(media.width, media.height)})" else "Unknown")
        PropRow("Size", Formatters.formatBytes(media.sizeBytes))
        PropRow("Bitrate", if (media.bitrate > 0) "${media.bitrate / 1000} kbps" else "—")
        PropRow("MIME Type", media.mimeType)
        PropRow("Folder", media.folderPath.ifBlank { "Device Storage" })
        PropRow("Added", Formatters.formatDate(media.dateAddedMs))
        if (media.filePath.isNotBlank()) {
          PropRow("Path", media.filePath)
        }
      }
    },
    confirmButton = {
      Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        TextButton(onClick = {
          onDismiss()
          onDelete()
        }) {
          Text("Delete", color = Color(0xFFFF4D67))
        }
        TextButton(onClick = {
          onDismiss()
          onAddToPlaylist()
        }) {
          Icon(Icons.Default.PlaylistAdd, contentDescription = null, modifier = Modifier.size(16.dp))
          Spacer(Modifier.width(4.dp))
          Text("Playlist")
        }
        Button(
          onClick = {
            onDismiss()
            onPlay()
          },
          colors = ButtonDefaults.buttonColors(containerColor = tokens.accent, contentColor = Color.White)
        ) {
          Text("Play")
        }
      }
    },
    dismissButton = {
      TextButton(onClick = onDismiss) { Text("Close") }
    }
  )
}

@Composable
private fun PropRow(label: String, value: String) {
  val tokens = LocalAdbTokens.current
  Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
    Text(label, color = tokens.textMuted, fontSize = 12.sp, modifier = Modifier.width(86.dp))
    Text(value, color = tokens.textPrimary, fontSize = 12.sp, fontWeight = FontWeight.Medium, modifier = Modifier.weight(1f))
  }
}

@Composable
fun PickPlaylistDialog(
  playlists: List<Playlist>,
  onPick: (String) -> Unit,
  onCreateNew: (String) -> Unit,
  onDismiss: () -> Unit
) {
  val tokens = LocalAdbTokens.current
  var newName by remember { mutableStateOf("") }

  AlertDialog(
    onDismissRequest = onDismiss,
    containerColor = tokens.surface,
    title = { Text("Add to Playlist", color = tokens.textPrimary, fontWeight = FontWeight.Bold) },
    text = {
      Column(
        modifier = Modifier.verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(6.dp)
      ) {
        playlists.forEach { pl ->
          val dot = ColorUtils.parseHexColor(pl.colorHex, tokens.accent)
          Row(
            modifier = Modifier
              .fillMaxWidth()
              .clip(RoundedCornerShape(8.dp))
              .background(tokens.card)
              .clickable { onPick(pl.id) }
              .padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically
          ) {
            Box(Modifier.size(10.dp).clip(CircleShape).background(dot))
            Spacer(Modifier.width(10.dp))
            Text(pl.name, color = tokens.textPrimary, fontWeight = FontWeight.SemiBold)
          }
        }
        Spacer(Modifier.height(6.dp))
        OutlinedTextField(
          value = newName,
          onValueChange = { newName = it },
          label = { Text("Or create new playlist") },
          singleLine = true,
          modifier = Modifier.fillMaxWidth()
        )
      }
    },
    confirmButton = {
      if (newName.isNotBlank()) {
        Button(
          onClick = { onCreateNew(newName.trim()) },
          colors = ButtonDefaults.buttonColors(containerColor = tokens.accent, contentColor = Color.White)
        ) {
          Text("Create & Add")
        }
      }
    },
    dismissButton = {
      TextButton(onClick = onDismiss) { Text("Cancel") }
    }
  )
}

@Composable
fun HexColorEditorDialog(
  title: String,
  initialHex: String,
  onSave: (String) -> Unit,
  onDismiss: () -> Unit
) {
  val tokens = LocalAdbTokens.current
  val initialColor = ColorUtils.parseHexColor(initialHex, tokens.accent)
  val (initR, initG, initB) = ColorUtils.extractRgb(initialColor)

  var r by remember { mutableStateOf(initR.toFloat()) }
  var g by remember { mutableStateOf(initG.toFloat()) }
  var b by remember { mutableStateOf(initB.toFloat()) }
  var hexText by remember { mutableStateOf(ColorUtils.toHexString(initialColor)) }

  val currentColor = ColorUtils.fromRgb(r.toInt(), g.toInt(), b.toInt())
  val quickSwatches = listOf("#E50914", "#FF2A3C", "#050507", "#0B0C10", "#12141B", "#38BDF8", "#A855F7", "#22C55E", "#F59E0B", "#FFFFFF")

  AlertDialog(
    onDismissRequest = onDismiss,
    containerColor = tokens.surface,
    title = { Text(title, color = tokens.textPrimary, fontWeight = FontWeight.Bold) },
    text = {
      Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Box(
          modifier = Modifier
            .fillMaxWidth()
            .height(42.dp)
            .clip(RoundedCornerShape(8.dp))
            .background(currentColor)
            .border(1.dp, Color.White.copy(alpha = 0.25f), RoundedCornerShape(8.dp)),
          contentAlignment = Alignment.Center
        ) {
          Text(ColorUtils.toHexString(currentColor), color = if ((r + g + b) > 420) Color.Black else Color.White, fontWeight = FontWeight.Bold)
        }

        OutlinedTextField(
          value = hexText,
          onValueChange = { typed ->
            hexText = typed
            val parsed = ColorUtils.parseHexColor(typed, Color.Transparent)
            if (parsed != Color.Transparent) {
              val (nr, ng, nb) = ColorUtils.extractRgb(parsed)
              r = nr.toFloat()
              g = ng.toFloat()
              b = nb.toFloat()
            }
          },
          label = { Text("Hex (#RRGGBB)") },
          singleLine = true,
          modifier = Modifier.fillMaxWidth()
        )

        RgbChannelSlider("Red", r, Color(0xFFEF4444)) { nr ->
          r = nr
          hexText = ColorUtils.toHexString(ColorUtils.fromRgb(r.toInt(), g.toInt(), b.toInt()))
        }
        RgbChannelSlider("Green", g, Color(0xFF22C55E)) { ng ->
          g = ng
          hexText = ColorUtils.toHexString(ColorUtils.fromRgb(r.toInt(), g.toInt(), b.toInt()))
        }
        RgbChannelSlider("Blue", b, Color(0xFF38BDF8)) { nb ->
          b = nb
          hexText = ColorUtils.toHexString(ColorUtils.fromRgb(r.toInt(), g.toInt(), b.toInt()))
        }

        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
          quickSwatches.take(7).forEach { sw ->
            val swColor = ColorUtils.parseHexColor(sw)
            Box(
              modifier = Modifier
                .size(28.dp)
                .clip(CircleShape)
                .background(swColor)
                .border(1.5.dp, Color.White.copy(alpha = 0.35f), CircleShape)
                .clickable {
                  val (nr, ng, nb) = ColorUtils.extractRgb(swColor)
                  r = nr.toFloat()
                  g = ng.toFloat()
                  b = nb.toFloat()
                  hexText = sw
                }
            )
          }
        }
      }
    },
    confirmButton = {
      Button(
        onClick = { onSave(ColorUtils.toHexString(currentColor)) },
        colors = ButtonDefaults.buttonColors(containerColor = tokens.accent, contentColor = Color.White)
      ) {
        Text("Apply Color")
      }
    },
    dismissButton = {
      TextButton(onClick = onDismiss) { Text("Cancel") }
    }
  )
}

@Composable
private fun RgbChannelSlider(label: String, value: Float, color: Color, onChange: (Float) -> Unit) {
  Row(verticalAlignment = Alignment.CenterVertically) {
    Text("$label ${value.toInt()}", fontSize = 11.sp, color = LocalAdbTokens.current.textSecondary, modifier = Modifier.width(68.dp))
    Slider(
      value = value,
      onValueChange = onChange,
      valueRange = 0f..255f,
      modifier = Modifier.weight(1f),
      colors = SliderDefaults.colors(thumbColor = color, activeTrackColor = color)
    )
  }
}
