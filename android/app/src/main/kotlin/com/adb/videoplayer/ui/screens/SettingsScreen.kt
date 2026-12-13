package com.adb.videoplayer.ui.screens

import androidx.compose.foundation.BorderStroke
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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.RestartAlt
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Upload
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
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
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.adb.videoplayer.AppUiState
import com.adb.videoplayer.model.AppTab
import com.adb.videoplayer.model.AspectMode
import com.adb.videoplayer.model.CustomizationSettings
import com.adb.videoplayer.model.OrientationLock
import com.adb.videoplayer.model.RepeatMode
import com.adb.videoplayer.ui.components.GamingCard
import com.adb.videoplayer.ui.components.HexColorEditorDialog
import com.adb.videoplayer.ui.theme.BuiltInThemePresets
import com.adb.videoplayer.ui.theme.LocalAdbTokens
import com.adb.videoplayer.util.ColorUtils
import com.adb.videoplayer.util.Formatters

private enum class CustomizerSection(val label: String) {
  ALL("All Fields"),
  THEME("Colors & Theme"),
  LAYOUT("Layout & Identity"),
  PLAYBACK("Playback & Gestures"),
  SUBTITLES("Subtitles"),
  LIBRARY("Library & Delete"),
  BACKUP("Backup & Info")
}

private data class ColorTarget(
  val title: String,
  val currentHex: String,
  val applyHex: (CustomizationSettings, String) -> CustomizationSettings
)

@Composable
fun SettingsScreen(
  uiState: AppUiState,
  onUpdateSettings: ((CustomizationSettings) -> CustomizationSettings) -> Unit,
  onApplyThemePreset: (String) -> Unit,
  onClearHistory: () -> Unit,
  onExportJson: () -> Unit,
  onImportJson: () -> Unit,
  onResetAll: () -> Unit
) {
  val tokens = LocalAdbTokens.current
  val cfg = uiState.settings
  var section by remember { mutableStateOf(CustomizerSection.ALL) }
  var filterQuery by remember { mutableStateOf("") }
  var editingColor by remember { mutableStateOf<ColorTarget?>(null) }

  fun matches(sec: CustomizerSection, keywords: String): Boolean {
    val secOk = section == CustomizerSection.ALL || section == sec
    val q = filterQuery.trim().lowercase()
    return secOk && (q.isEmpty() || keywords.lowercase().contains(q))
  }

  Column(
    modifier = Modifier
      .fillMaxSize()
      .background(tokens.background)
      .padding(horizontal = 12.dp, vertical = 8.dp)
  ) {
    OutlinedTextField(
      value = filterQuery,
      onValueChange = { filterQuery = it },
      placeholder = { Text("Search any customizable field...", fontSize = 12.sp) },
      leadingIcon = { Icon(Icons.Default.Search, contentDescription = null, modifier = Modifier.size(18.dp)) },
      singleLine = true,
      modifier = Modifier.fillMaxWidth()
    )

    Row(
      modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(vertical = 6.dp),
      horizontalArrangement = Arrangement.spacedBy(6.dp)
    ) {
      CustomizerSection.entries.forEach { s ->
        FilterChip(
          selected = section == s,
          onClick = { section = s },
          label = { Text(s.label, fontSize = 11.sp) },
          colors = FilterChipDefaults.filterChipColors(selectedContainerColor = tokens.accent, selectedLabelColor = Color.White)
        )
      }
    }

    Column(
      modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()),
      verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
      // 1. Colors & Theme Freedom
      if (matches(CustomizerSection.THEME, "theme preset accent background surface card text glow color hex rgb")) {
        GamingCard {
          Column(modifier = Modifier.fillMaxWidth().padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            SectionHeader("Theme Presets & Custom Colors", "Every color field editable via RGB & Hex")
            Row(modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
              BuiltInThemePresets.PRESETS.forEach { p ->
                val accent = ColorUtils.parseHexColor(p.accent)
                FilterChip(
                  selected = cfg.themePreset == p.name,
                  onClick = { onApplyThemePreset(p.name) },
                  leadingIcon = { Box(Modifier.size(10.dp).clip(CircleShape).background(accent)) },
                  label = { Text(p.name, fontSize = 11.sp) },
                  colors = FilterChipDefaults.filterChipColors(selectedContainerColor = tokens.accent, selectedLabelColor = Color.White)
                )
              }
            }

            ColorFieldRow("Accent Highlight", cfg.accentColorHex) {
              editingColor = ColorTarget("Accent Highlight Color", cfg.accentColorHex) { s, hex ->
                s.copy(themePreset = "Custom", accentColorHex = hex)
              }
            }
            ColorFieldRow("App Background", cfg.backgroundColorHex) {
              editingColor = ColorTarget("App Background Color", cfg.backgroundColorHex) { s, hex ->
                s.copy(themePreset = "Custom", backgroundColorHex = hex)
              }
            }
            ColorFieldRow("Top & Bottom Bar Surface", cfg.surfaceColorHex) {
              editingColor = ColorTarget("Surface Bar Color", cfg.surfaceColorHex) { s, hex ->
                s.copy(themePreset = "Custom", surfaceColorHex = hex)
              }
            }
            ColorFieldRow("Video Card / Panel Surface", cfg.cardColorHex) {
              editingColor = ColorTarget("Card Background Color", cfg.cardColorHex) { s, hex ->
                s.copy(themePreset = "Custom", cardColorHex = hex)
              }
            }
            ColorFieldRow("Primary Text", cfg.textColorHex) {
              editingColor = ColorTarget("Primary Text Color", cfg.textColorHex) { s, hex ->
                s.copy(themePreset = "Custom", textColorHex = hex)
              }
            }
            ColorFieldRow("Secondary Text", cfg.secondaryTextHex) {
              editingColor = ColorTarget("Secondary Text Color", cfg.secondaryTextHex) { s, hex ->
                s.copy(themePreset = "Custom", secondaryTextHex = hex)
              }
            }
            CustomSliderRow("Border Glow Intensity (${(cfg.borderGlowAlpha * 100).toInt()}%)", cfg.borderGlowAlpha, 0.05f..1.0f) { v ->
              onUpdateSettings { it.copy(borderGlowAlpha = v) }
            }
          }
        }
      }

      // 2. Layout, Identity & UI Geometry
      if (matches(CustomizerSection.LAYOUT, "title tagline edition corner radius font scale grid columns compact list thumbnails badges animations start tab")) {
        GamingCard {
          Column(modifier = Modifier.fillMaxWidth().padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            SectionHeader("Layout, Density & App Identity", "Customize headers, radius, font scale, and cards")
            OutlinedTextField(
              value = cfg.customAppTitle,
              onValueChange = { v -> onUpdateSettings { it.copy(customAppTitle = v) } },
              label = { Text("Custom Header Title") },
              singleLine = true,
              modifier = Modifier.fillMaxWidth()
            )
            OutlinedTextField(
              value = cfg.customEditionTag,
              onValueChange = { v -> onUpdateSettings { it.copy(customEditionTag = v) } },
              label = { Text("Custom Edition Badge Text") },
              singleLine = true,
              modifier = Modifier.fillMaxWidth()
            )
            CustomSliderRow("Corner Radius (${cfg.cornerRadiusDp} dp)", cfg.cornerRadiusDp.toFloat(), 0f..28f) { v ->
              onUpdateSettings { it.copy(cornerRadiusDp = v.toInt()) }
            }
            CustomSliderRow("UI Font Scale (${String.format("%.2f", cfg.fontScale)}x)", cfg.fontScale, 0.8f..1.45f) { v ->
              onUpdateSettings { it.copy(fontScale = (v * 20).toInt() / 20f) }
            }
            CustomSliderRow("Library Grid Columns (${cfg.gridColumns})", cfg.gridColumns.toFloat(), 1f..4f) { v ->
              onUpdateSettings { it.copy(gridColumns = v.toInt().coerceIn(1, 4)) }
            }
            CustomToggleRow("Default List View Instead of Grid", cfg.listViewDefault) { b -> onUpdateSettings { it.copy(listViewDefault = b) } }
            CustomToggleRow("Compact Card Padding", cfg.compactMode) { b -> onUpdateSettings { it.copy(compactMode = b) } }
            CustomToggleRow("Show Video Thumbnails", cfg.showThumbnails) { b -> onUpdateSettings { it.copy(showThumbnails = b) } }
            CustomToggleRow("Show Resolution Badges (4K / HD)", cfg.showResolutionBadges) { b -> onUpdateSettings { it.copy(showResolutionBadges = b) } }
            CustomToggleRow("Show Duration Badges", cfg.showDurationBadges) { b -> onUpdateSettings { it.copy(showDurationBadges = b) } }
            CustomToggleRow("Show File Size Info", cfg.showFileSizeBadges) { b -> onUpdateSettings { it.copy(showFileSizeBadges = b) } }
            CustomToggleRow("Smooth UI Animations", cfg.showAnimations) { b -> onUpdateSettings { it.copy(showAnimations = b) } }

            Text("Default Launch Screen", color = tokens.textSecondary, fontSize = 11.sp)
            Row(modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
              AppTab.entries.forEach { tab ->
                FilterChip(
                  selected = cfg.defaultStartTab == tab,
                  onClick = { onUpdateSettings { it.copy(defaultStartTab = tab) } },
                  label = { Text(tab.label, fontSize = 11.sp) },
                  colors = FilterChipDefaults.filterChipColors(selectedContainerColor = tokens.accent, selectedLabelColor = Color.White)
                )
              }
            }
          }
        }
      }

      // 3. Playback & Touch Gestures
      if (matches(CustomizerSection.PLAYBACK, "skip seconds speed aspect ratio orientation resume auto play repeat shuffle double tap swipe volume brightness pip controls")) {
        GamingCard {
          Column(modifier = Modifier.fillMaxWidth().padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            SectionHeader("Playback, Skip Steps & Gestures", "Set exact skip intervals, speed, aspect, and touch sensitivity")
            CustomSliderRow("Skip Back Interval (-${cfg.skipBackSec}s)", cfg.skipBackSec.toFloat(), 1f..120f) { v ->
              onUpdateSettings { it.copy(skipBackSec = v.toInt().coerceAtLeast(1)) }
            }
            CustomSliderRow("Skip Forward Interval (+${cfg.skipForwardSec}s)", cfg.skipForwardSec.toFloat(), 1f..120f) { v ->
              onUpdateSettings { it.copy(skipForwardSec = v.toInt().coerceAtLeast(1)) }
            }
            CustomSliderRow("Default Speed (${String.format("%.2f", cfg.defaultSpeed)}x)", cfg.defaultSpeed, 0.25f..4.0f) { v ->
              onUpdateSettings { it.copy(defaultSpeed = ((v * 20).toInt() / 20f).coerceIn(0.25f, 4f)) }
            }

            Text("Default Aspect Ratio", color = tokens.textSecondary, fontSize = 11.sp)
            Row(modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
              AspectMode.entries.forEach { am ->
                FilterChip(
                  selected = cfg.aspectMode == am,
                  onClick = { onUpdateSettings { it.copy(aspectMode = am) } },
                  label = { Text(am.label, fontSize = 11.sp) },
                  colors = FilterChipDefaults.filterChipColors(selectedContainerColor = tokens.accent, selectedLabelColor = Color.White)
                )
              }
            }

            Text("Screen Orientation Lock", color = tokens.textSecondary, fontSize = 11.sp)
            Row(modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
              OrientationLock.entries.forEach { ol ->
                FilterChip(
                  selected = cfg.orientationLock == ol,
                  onClick = { onUpdateSettings { it.copy(orientationLock = ol) } },
                  label = { Text(ol.label, fontSize = 11.sp) },
                  colors = FilterChipDefaults.filterChipColors(selectedContainerColor = tokens.accent, selectedLabelColor = Color.White)
                )
              }
            }

            Text("Repeat Mode", color = tokens.textSecondary, fontSize = 11.sp)
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
              RepeatMode.entries.forEach { rm ->
                FilterChip(
                  selected = cfg.repeatMode == rm,
                  onClick = { onUpdateSettings { it.copy(repeatMode = rm) } },
                  label = { Text(rm.label, fontSize = 11.sp) },
                  colors = FilterChipDefaults.filterChipColors(selectedContainerColor = tokens.accent, selectedLabelColor = Color.White)
                )
              }
            }

            CustomToggleRow("Resume Playback from Last Position", cfg.resumeLastPosition) { b -> onUpdateSettings { it.copy(resumeLastPosition = b) } }
            CustomToggleRow("Auto-Play Next Video", cfg.autoPlayNext) { b -> onUpdateSettings { it.copy(autoPlayNext = b) } }
            CustomToggleRow("Double-Tap Left/Right to Skip", cfg.doubleTapSeekEnabled) { b -> onUpdateSettings { it.copy(doubleTapSeekEnabled = b) } }
            CustomToggleRow("Vertical Swipe Left for Brightness", cfg.swipeBrightnessEnabled) { b -> onUpdateSettings { it.copy(swipeBrightnessEnabled = b) } }
            CustomToggleRow("Vertical Swipe Right for Volume", cfg.swipeVolumeEnabled) { b -> onUpdateSettings { it.copy(swipeVolumeEnabled = b) } }
            CustomSliderRow("Swipe Gesture Sensitivity (${String.format("%.1f", cfg.gestureSensitivity)}x)", cfg.gestureSensitivity, 0.5f..2.5f) { v ->
              onUpdateSettings { it.copy(gestureSensitivity = v) }
            }
            CustomSliderRow("Controls Auto-Hide (${cfg.controlsAutoHideMs / 1000.0}s)", cfg.controlsAutoHideMs.toFloat(), 1500f..10000f) { v ->
              onUpdateSettings { it.copy(controlsAutoHideMs = v.toInt()) }
            }
            CustomToggleRow("Picture-in-Picture on Home Press", cfg.pipOnBackground) { b -> onUpdateSettings { it.copy(pipOnBackground = b) } }
            CustomToggleRow("Show Quick Skip (-Xs / +Xs) Buttons", cfg.showQuickSkipButtons) { b -> onUpdateSettings { it.copy(showQuickSkipButtons = b) } }
            CustomToggleRow("Show Frame-Step Buttons", cfg.showFrameStepButtons) { b -> onUpdateSettings { it.copy(showFrameStepButtons = b) } }
            CustomToggleRow("Show A-B Loop Button", cfg.showAbLoopButton) { b -> onUpdateSettings { it.copy(showAbLoopButton = b) } }
          }
        }
      }

      // 4. Subtitle Styling Freedom
      if (matches(CustomizerSection.SUBTITLES, "subtitle subtitles font size color background opacity offset delay")) {
        GamingCard {
          Column(modifier = Modifier.fillMaxWidth().padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            SectionHeader("Subtitle Appearance & Sync", "Full control over size, colors, box opacity, position, and delay")
            CustomToggleRow("Enable Subtitles", cfg.subtitlesEnabled) { b -> onUpdateSettings { it.copy(subtitlesEnabled = b) } }
            CustomSliderRow("Subtitle Font Size (${cfg.subtitleFontSizeSp} sp)", cfg.subtitleFontSizeSp.toFloat(), 12f..42f) { v ->
              onUpdateSettings { it.copy(subtitleFontSizeSp = v.toInt()) }
            }
            ColorFieldRow("Subtitle Text Color", cfg.subtitleTextColorHex) {
              editingColor = ColorTarget("Subtitle Text Color", cfg.subtitleTextColorHex) { s, hex -> s.copy(subtitleTextColorHex = hex) }
            }
            ColorFieldRow("Subtitle Box Background", cfg.subtitleBgColorHex) {
              editingColor = ColorTarget("Subtitle Background Color", cfg.subtitleBgColorHex) { s, hex -> s.copy(subtitleBgColorHex = hex) }
            }
            CustomSliderRow("Subtitle Background Opacity (${(cfg.subtitleBgOpacity * 100).toInt()}%)", cfg.subtitleBgOpacity, 0f..1f) { v ->
              onUpdateSettings { it.copy(subtitleBgOpacity = v) }
            }
            CustomSliderRow("Bottom Offset Margin (${cfg.subtitleBottomOffsetDp} dp)", cfg.subtitleBottomOffsetDp.toFloat(), 8f..140f) { v ->
              onUpdateSettings { it.copy(subtitleBottomOffsetDp = v.toInt()) }
            }
            CustomSliderRow("Subtitle Sync (${Formatters.formatDelayMs(cfg.subtitleDelayMs)})", cfg.subtitleDelayMs.toFloat(), -5000f..5000f) { v ->
              onUpdateSettings { it.copy(subtitleDelayMs = v.toInt()) }
            }
          }
        }
      }

      // 5. Library & Delete Rules
      if (matches(CustomizerSection.LIBRARY, "library scan delete confirm storage duration excluded folders history")) {
        GamingCard {
          Column(modifier = Modifier.fillMaxWidth().padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            SectionHeader("Media Library & Delete Preferences", "Control scanning, filters, and deletion behavior")
            CustomToggleRow("Auto-Scan Device Videos on Launch", cfg.autoScanOnLaunch) { b -> onUpdateSettings { it.copy(autoScanOnLaunch = b) } }
            CustomToggleRow("Show Delete Confirmation Prompt", cfg.confirmBeforeDelete) { b -> onUpdateSettings { it.copy(confirmBeforeDelete = b) } }

            Text("Default One-Tap Delete Action (when confirmation disabled)", color = tokens.textSecondary, fontSize = 11.sp)
            Row(modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
              listOf("ask" to "Ask Every Time", "library_only" to "App Library Only", "device" to "Device Storage").forEach { (k, label) ->
                FilterChip(
                  selected = cfg.defaultDeleteMode == k,
                  onClick = { onUpdateSettings { it.copy(defaultDeleteMode = k) } },
                  label = { Text(label, fontSize = 11.sp) },
                  colors = FilterChipDefaults.filterChipColors(selectedContainerColor = tokens.accent, selectedLabelColor = Color.White)
                )
              }
            }

            CustomSliderRow("Ignore Videos Shorter Than (${cfg.minVideoDurationSec}s)", cfg.minVideoDurationSec.toFloat(), 0f..300f) { v ->
              onUpdateSettings { it.copy(minVideoDurationSec = v.toInt()) }
            }

            var excludedText by remember(cfg.excludedFolderNames) { mutableStateOf(cfg.excludedFolderNames.joinToString(", ")) }
            OutlinedTextField(
              value = excludedText,
              onValueChange = { txt ->
                excludedText = txt
                onUpdateSettings {
                  it.copy(excludedFolderNames = txt.split(',').map { f -> f.trim() }.filter { f -> f.isNotEmpty() })
                }
              },
              label = { Text("Excluded Folder Keywords (comma-separated)") },
              singleLine = true,
              modifier = Modifier.fillMaxWidth()
            )

            OutlinedButton(onClick = onClearHistory, border = BorderStroke(1.dp, Color(0x88EF4444))) {
              Text("Clear Watch History", color = Color(0xFFFF4D67))
            }
          }
        }
      }

      // 6. Backup, Export/Import & Info
      if (matches(CustomizerSection.BACKUP, "backup export import reset default version android")) {
        GamingCard {
          Column(modifier = Modifier.fillMaxWidth().padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            SectionHeader("Backup, Export Profile & Reset", "ADB Video Player Ultimate v2.0 (Android 9 - 16)")
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
              Button(
                onClick = onExportJson,
                modifier = Modifier.weight(1f),
                colors = ButtonDefaults.buttonColors(containerColor = tokens.accent, contentColor = Color.White)
              ) {
                Icon(Icons.Default.Upload, contentDescription = null, modifier = Modifier.size(16.dp))
                Spacer(Modifier.width(4.dp))
                Text("Export JSON", fontSize = 12.sp)
              }
              OutlinedButton(onClick = onImportJson, modifier = Modifier.weight(1f), border = BorderStroke(1.dp, tokens.borderGlow)) {
                Icon(Icons.Default.Download, contentDescription = null, modifier = Modifier.size(16.dp))
                Spacer(Modifier.width(4.dp))
                Text("Import JSON", fontSize = 12.sp)
              }
            }
            OutlinedButton(
              onClick = onResetAll,
              modifier = Modifier.fillMaxWidth(),
              border = BorderStroke(1.dp, Color(0x88EF4444))
            ) {
              Icon(Icons.Default.RestartAlt, contentDescription = null, tint = Color(0xFFFF4D67))
              Spacer(Modifier.width(6.dp))
              Text("Reset All Customization to Defaults", color = Color(0xFFFF4D67))
            }
          }
        }
      }

      Spacer(Modifier.height(24.dp))
    }
  }

  editingColor?.let { target ->
    HexColorEditorDialog(
      title = target.title,
      initialHex = target.currentHex,
      onSave = { hex ->
        onUpdateSettings { target.applyHex(it, hex) }
        editingColor = null
      },
      onDismiss = { editingColor = null }
    )
  }
}

@Composable
private fun SectionHeader(title: String, subtitle: String) {
  val tokens = LocalAdbTokens.current
  Column {
    Text(title, color = tokens.accent, fontWeight = FontWeight.ExtraBold, fontSize = 14.sp)
    Text(subtitle, color = tokens.textMuted, fontSize = 11.sp)
  }
}

@Composable
private fun ColorFieldRow(label: String, hex: String, onClick: () -> Unit) {
  val tokens = LocalAdbTokens.current
  Row(
    modifier = Modifier
      .fillMaxWidth()
      .clip(RoundedCornerShape(8.dp))
      .background(tokens.surface)
      .border(1.dp, tokens.borderSubtle, RoundedCornerShape(8.dp))
      .clickable(onClick = onClick)
      .padding(horizontal = 10.dp, vertical = 8.dp),
    horizontalArrangement = Arrangement.SpaceBetween,
    verticalAlignment = Alignment.CenterVertically
  ) {
    Column {
      Text(label, color = tokens.textPrimary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
      Text(hex.uppercase(), color = tokens.textMuted, fontSize = 10.sp)
    }
    Box(
      Modifier
        .size(26.dp)
        .clip(CircleShape)
        .background(ColorUtils.parseHexColor(hex))
        .border(1.5.dp, Color.White.copy(alpha = 0.4f), CircleShape)
    )
  }
}

@Composable
private fun CustomSliderRow(label: String, value: Float, range: ClosedFloatingPointRange<Float>, onChange: (Float) -> Unit) {
  val tokens = LocalAdbTokens.current
  Column {
    Text(label, color = tokens.textPrimary, fontSize = 12.sp)
    Slider(
      value = value.coerceIn(range.start, range.endInclusive),
      onValueChange = onChange,
      valueRange = range,
      colors = SliderDefaults.colors(thumbColor = tokens.accent, activeTrackColor = tokens.accent)
    )
  }
}

@Composable
private fun CustomToggleRow(label: String, checked: Boolean, onChange: (Boolean) -> Unit) {
  val tokens = LocalAdbTokens.current
  Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
    Text(label, color = tokens.textPrimary, fontSize = 12.sp, modifier = Modifier.weight(1f))
    Switch(
      checked = checked,
      onCheckedChange = onChange,
      colors = SwitchDefaults.colors(checkedThumbColor = Color.White, checkedTrackColor = tokens.accent)
    )
  }
}
