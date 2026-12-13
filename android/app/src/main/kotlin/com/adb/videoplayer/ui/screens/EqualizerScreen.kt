package com.adb.videoplayer.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.GraphicEq
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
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
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.adb.videoplayer.AppUiState
import com.adb.videoplayer.model.CustomizationSettings
import com.adb.videoplayer.player.BuiltInEqPresets
import com.adb.videoplayer.ui.components.GamingCard
import com.adb.videoplayer.ui.theme.LocalAdbTokens

@Composable
fun EqualizerScreen(
  uiState: AppUiState,
  onUpdateSettings: ((CustomizationSettings) -> CustomizationSettings) -> Unit,
  onApplyPreset: (String) -> Unit,
  onSaveCustomPreset: (String) -> Unit,
  onDeleteCustomPreset: (String) -> Unit
) {
  val tokens = LocalAdbTokens.current
  val cfg = uiState.settings
  var showSavePresetDialog by remember { mutableStateOf(false) }

  Column(
    modifier = Modifier
      .fillMaxSize()
      .background(tokens.background)
      .verticalScroll(rememberScrollState())
      .padding(horizontal = 12.dp, vertical = 8.dp),
    verticalArrangement = Arrangement.spacedBy(10.dp)
  ) {
    // Master EQ Switch & Spectrum Visual
    GamingCard(selected = cfg.equalizerEnabled) {
      Column(modifier = Modifier.fillMaxWidth().padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
          Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Icon(Icons.Default.GraphicEq, contentDescription = null, tint = tokens.accent)
            Column {
              Text("10-Band Android Audio DSP", color = tokens.textPrimary, fontWeight = FontWeight.Bold, fontSize = 14.sp)
              Text("Active Preset: ${cfg.eqPresetName}", color = tokens.textSecondary, fontSize = 11.sp)
            }
          }
          Switch(
            checked = cfg.equalizerEnabled,
            onCheckedChange = { en -> onUpdateSettings { it.copy(equalizerEnabled = en) } },
            colors = SwitchDefaults.colors(checkedThumbColor = Color.White, checkedTrackColor = tokens.accent)
          )
        }

        // Dynamic EQ curve visualizer reflecting live 10-band levels
        Row(
          modifier = Modifier.fillMaxWidth().height(42.dp),
          horizontalArrangement = Arrangement.spacedBy(4.dp),
          verticalAlignment = Alignment.Bottom
        ) {
          cfg.eqBandsDb.forEach { db ->
            val pct = ((db + 12f) / 24f).coerceIn(0.12f, 1f)
            Box(
              modifier = Modifier
                .weight(1f)
                .height((40f * pct).dp)
                .clip(RoundedCornerShape(topStart = 4.dp, topEnd = 4.dp))
                .background(if (cfg.equalizerEnabled) tokens.accent else tokens.textMuted)
            )
          }
        }
      }
    }

    // Presets (Built-in + Custom User Presets)
    Row(
      modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
      horizontalArrangement = Arrangement.spacedBy(6.dp),
      verticalAlignment = Alignment.CenterVertically
    ) {
      OutlinedButton(
        onClick = { showSavePresetDialog = true },
        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
        border = BorderStroke(1.dp, tokens.accent)
      ) {
        Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(14.dp), tint = tokens.accent)
        Spacer(Modifier.width(4.dp))
        Text("Save Custom", fontSize = 11.sp, color = tokens.textPrimary)
      }
      uiState.customEqPresets.forEach { custom ->
        FilterChip(
          selected = cfg.eqPresetName == custom.name,
          onClick = { onApplyPreset(custom.name) },
          label = { Text("${custom.name} ★", fontSize = 11.sp) },
          trailingIcon = {
            IconButton(onClick = { onDeleteCustomPreset(custom.name) }, modifier = Modifier.size(18.dp)) {
              Icon(Icons.Default.Delete, contentDescription = "Delete Preset", modifier = Modifier.size(13.dp))
            }
          },
          colors = FilterChipDefaults.filterChipColors(selectedContainerColor = tokens.accent, selectedLabelColor = Color.White)
        )
      }
      BuiltInEqPresets.PRESETS.keys.forEach { preset ->
        FilterChip(
          selected = cfg.eqPresetName == preset,
          onClick = { onApplyPreset(preset) },
          label = { Text(preset, fontSize = 11.sp) },
          colors = FilterChipDefaults.filterChipColors(selectedContainerColor = tokens.accent, selectedLabelColor = Color.White)
        )
      }
    }

    // 10-Band Frequency Faders
    GamingCard {
      Column(modifier = Modifier.fillMaxWidth().padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        BuiltInEqPresets.BAND_LABELS.forEachIndexed { idx, freq ->
          val db = cfg.eqBandsDb.getOrElse(idx) { 0f }
          Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
            Text(freq, color = tokens.textSecondary, fontSize = 11.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.width(50.dp))
            Slider(
              value = db,
              onValueChange = { nextDb ->
                val updated = cfg.eqBandsDb.toMutableList()
                while (updated.size < 10) updated.add(0f)
                updated[idx] = nextDb
                onUpdateSettings { it.copy(equalizerEnabled = true, eqPresetName = "Custom", eqBandsDb = updated) }
              },
              valueRange = -12f..12f,
              modifier = Modifier.weight(1f),
              colors = SliderDefaults.colors(thumbColor = tokens.accent, activeTrackColor = tokens.accent)
            )
            Text(
              text = String.format("%+.1f", db),
              color = tokens.accent,
              fontWeight = FontWeight.Bold,
              fontSize = 11.sp,
              textAlign = TextAlign.End,
              modifier = Modifier.width(44.dp)
            )
          }
        }
      }
    }

    // Hardware Audio Effects (Bass Boost, Surround Virtualizer, Loudness Enhancer, Volume)
    GamingCard {
      Column(modifier = Modifier.fillMaxWidth().padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        DspEffectRow(
          title = "Bass Boost",
          enabled = cfg.bassBoostEnabled,
          value = cfg.bassBoostStrength.toFloat(),
          max = 1000f,
          valueLabel = "${cfg.bassBoostStrength / 10}%",
          onToggle = { en -> onUpdateSettings { it.copy(bassBoostEnabled = en) } },
          onChange = { v -> onUpdateSettings { it.copy(bassBoostEnabled = true, bassBoostStrength = v.toInt()) } }
        )
        DspEffectRow(
          title = "Surround Sound Virtualizer",
          enabled = cfg.surroundEnabled,
          value = cfg.surroundStrength.toFloat(),
          max = 1000f,
          valueLabel = "${cfg.surroundStrength / 10}%",
          onToggle = { en -> onUpdateSettings { it.copy(surroundEnabled = en) } },
          onChange = { v -> onUpdateSettings { it.copy(surroundEnabled = true, surroundStrength = v.toInt()) } }
        )
        DspEffectRow(
          title = "Loudness Enhancer (Preamp)",
          enabled = cfg.loudnessEnabled,
          value = cfg.loudnessGainMb.toFloat(),
          max = 1500f,
          valueLabel = "+${cfg.loudnessGainMb / 100} dB",
          onToggle = { en -> onUpdateSettings { it.copy(loudnessEnabled = en) } },
          onChange = { v -> onUpdateSettings { it.copy(loudnessEnabled = true, loudnessGainMb = v.toInt()) } }
        )
        Row(verticalAlignment = Alignment.CenterVertically) {
          Text("Player Gain ${(cfg.masterVolume * 100).toInt()}%", color = tokens.textPrimary, fontWeight = FontWeight.SemiBold, fontSize = 12.sp, modifier = Modifier.width(126.dp))
          Slider(
            value = cfg.masterVolume,
            onValueChange = { v -> onUpdateSettings { it.copy(masterVolume = v) } },
            valueRange = 0f..1f,
            modifier = Modifier.weight(1f),
            colors = SliderDefaults.colors(thumbColor = tokens.accent, activeTrackColor = tokens.accent)
          )
        }
      }
    }
  }

  if (showSavePresetDialog) {
    var name by remember { mutableStateOf("") }
    AlertDialog(
      onDismissRequest = { showSavePresetDialog = false },
      containerColor = tokens.surface,
      title = { Text("Save Custom EQ Preset", color = tokens.textPrimary) },
      text = {
        OutlinedTextField(
          value = name,
          onValueChange = { name = it },
          label = { Text("Preset Name") },
          singleLine = true,
          modifier = Modifier.fillMaxWidth()
        )
      },
      confirmButton = {
        Button(
          onClick = {
            onSaveCustomPreset(name.ifBlank { "My EQ" })
            showSavePresetDialog = false
          },
          colors = ButtonDefaults.buttonColors(containerColor = tokens.accent, contentColor = Color.White)
        ) {
          Text("Save")
        }
      },
      dismissButton = { TextButton(onClick = { showSavePresetDialog = false }) { Text("Cancel") } }
    )
  }
}

@Composable
private fun DspEffectRow(
  title: String,
  enabled: Boolean,
  value: Float,
  max: Float,
  valueLabel: String,
  onToggle: (Boolean) -> Unit,
  onChange: (Float) -> Unit
) {
  val tokens = LocalAdbTokens.current
  Column {
    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
      Text("$title ($valueLabel)", color = tokens.textPrimary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
      Switch(
        checked = enabled,
        onCheckedChange = onToggle,
        colors = SwitchDefaults.colors(checkedThumbColor = Color.White, checkedTrackColor = tokens.accent)
      )
    }
    Slider(
      value = value.coerceIn(0f, max),
      onValueChange = onChange,
      valueRange = 0f..max,
      colors = SliderDefaults.colors(thumbColor = tokens.accent, activeTrackColor = tokens.accent)
    )
  }
}
