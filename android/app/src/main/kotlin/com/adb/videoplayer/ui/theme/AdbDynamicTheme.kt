package com.adb.videoplayer.ui.theme

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.adb.videoplayer.model.CustomizationSettings
import com.adb.videoplayer.util.ColorUtils

@Immutable
data class AdbThemeTokens(
  val background: Color,
  val surface: Color,
  val card: Color,
  val elevatedCard: Color,
  val accent: Color,
  val accentSoft: Color,
  val borderGlow: Color,
  val borderSubtle: Color,
  val textPrimary: Color,
  val textSecondary: Color,
  val textMuted: Color,
  val cornerRadius: Dp,
  val compact: Boolean,
  val showAnimations: Boolean
)

val LocalAdbTokens = staticCompositionLocalOf {
  AdbThemeTokens(
    background = Color(0xFF050507),
    surface = Color(0xFF0B0C10),
    card = Color(0xFF12141B),
    elevatedCard = Color(0xFF1A1C26),
    accent = Color(0xFFE50914),
    accentSoft = Color(0x2EE50914),
    borderGlow = Color(0x8CE50914),
    borderSubtle = Color(0x18FFFFFF),
    textPrimary = Color(0xFFF5F7FA),
    textSecondary = Color(0xFFA8B1C2),
    textMuted = Color(0xFF7B8599),
    cornerRadius = 12.dp,
    compact = false,
    showAnimations = true
  )
}

object BuiltInThemePresets {
  data class ThemePresetValues(
    val name: String,
    val bg: String,
    val surface: String,
    val card: String,
    val accent: String,
    val text: String,
    val secondary: String
  )

  val PRESETS = listOf(
    ThemePresetValues("Crimson Obsidian", "#050507", "#0B0C10", "#12141B", "#E50914", "#F5F7FA", "#A8B1C2"),
    ThemePresetValues("Pitch Black Neon", "#000000", "#050508", "#0E0E14", "#FF1E2D", "#FFFFFF", "#9CA3AF"),
    ThemePresetValues("Crimson Ember", "#0D0608", "#140A0D", "#1E1015", "#FF3B30", "#FBF6F7", "#CBB2B8"),
    ThemePresetValues("Cyber Electric", "#060912", "#0D1322", "#141D31", "#38BDF8", "#F1F5F9", "#94A3B8"),
    ThemePresetValues("Emerald Stealth", "#040A08", "#091410", "#10211A", "#22C55E", "#ECFDF5", "#86EFAC"),
    ThemePresetValues("Royal Violet", "#07050E", "#100B1C", "#18112B", "#A855F7", "#FAF5FF", "#D8B4FE"),
    ThemePresetValues("Solar Gold", "#090704", "#120F08", "#1C170D", "#F59E0B", "#FFFBEB", "#FCD34D")
  )
}

@Composable
fun AdbDynamicTheme(
  settings: CustomizationSettings,
  content: @Composable () -> Unit
) {
  val bg = ColorUtils.parseHexColor(settings.backgroundColorHex, Color(0xFF050507))
  val surface = ColorUtils.parseHexColor(settings.surfaceColorHex, Color(0xFF0B0C10))
  val card = ColorUtils.parseHexColor(settings.cardColorHex, Color(0xFF12141B))
  val accent = ColorUtils.parseHexColor(settings.accentColorHex, Color(0xFFE50914))
  val textPri = ColorUtils.parseHexColor(settings.textColorHex, Color(0xFFF5F7FA))
  val textSec = ColorUtils.parseHexColor(settings.secondaryTextHex, Color(0xFFA8B1C2))

  val radiusDp = settings.cornerRadiusDp.coerceIn(0, 28).dp
  val tokens = AdbThemeTokens(
    background = bg,
    surface = surface,
    card = card,
    elevatedCard = card.copy(
      red = (card.red + 0.05f).coerceAtMost(1f),
      green = (card.green + 0.05f).coerceAtMost(1f),
      blue = (card.blue + 0.05f).coerceAtMost(1f)
    ),
    accent = accent,
    accentSoft = accent.copy(alpha = 0.18f),
    borderGlow = accent.copy(alpha = settings.borderGlowAlpha.coerceIn(0.05f, 1f)),
    borderSubtle = Color.White.copy(alpha = 0.09f),
    textPrimary = textPri,
    textSecondary = textSec,
    textMuted = textSec.copy(alpha = 0.68f),
    cornerRadius = radiusDp,
    compact = settings.compactMode,
    showAnimations = settings.showAnimations
  )

  val colorScheme = darkColorScheme(
    primary = accent,
    onPrimary = Color.White,
    secondary = accent.copy(alpha = 0.85f),
    background = bg,
    onBackground = textPri,
    surface = surface,
    onSurface = textPri,
    surfaceVariant = card,
    onSurfaceVariant = textSec,
    outline = tokens.borderGlow,
    error = Color(0xFFFF4D67)
  )

  val shapes = Shapes(
    extraSmall = RoundedCornerShape((settings.cornerRadiusDp / 2).coerceAtLeast(2).dp),
    small = RoundedCornerShape((settings.cornerRadiusDp * 0.7f).toInt().coerceAtLeast(3).dp),
    medium = RoundedCornerShape(radiusDp),
    large = RoundedCornerShape((settings.cornerRadiusDp + 4).coerceAtMost(32).dp)
  )

  val currentDensity = LocalDensity.current
  val scaledDensity = Density(
    density = currentDensity.density,
    fontScale = currentDensity.fontScale * settings.fontScale.coerceIn(0.8f, 1.45f)
  )

  CompositionLocalProvider(
    LocalAdbTokens provides tokens,
    LocalDensity provides scaledDensity
  ) {
    MaterialTheme(
      colorScheme = colorScheme,
      shapes = shapes,
      typography = Typography,
      content = content
    )
  }
}
