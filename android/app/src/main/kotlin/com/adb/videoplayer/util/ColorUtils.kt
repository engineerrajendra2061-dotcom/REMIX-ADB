package com.adb.videoplayer.util

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb

object ColorUtils {
  fun parseHexColor(hex: String, fallback: Color = Color(0xFFE50914)): Color {
    val clean = hex.trim().removePrefix("#")
    val normalized = when (clean.length) {
      6 -> "FF$clean"
      8 -> clean
      else -> return fallback
    }
    return try {
      Color(normalized.toLong(16))
    } catch (_: NumberFormatException) {
      fallback
    }
  }

  fun toHexString(color: Color, includeAlpha: Boolean = false): String {
    val argb = color.toArgb()
    return if (includeAlpha) {
      String.format("#%08X", argb)
    } else {
      String.format("#%06X", argb and 0x00FFFFFF)
    }
  }

  fun extractRgb(color: Color): Triple<Int, Int, Int> {
    val argb = color.toArgb()
    return Triple((argb shr 16) and 0xFF, (argb shr 8) and 0xFF, argb and 0xFF)
  }

  fun fromRgb(r: Int, g: Int, b: Int): Color {
    return Color(red = r.coerceIn(0, 255), green = g.coerceIn(0, 255), blue = b.coerceIn(0, 255), alpha = 255)
  }
}
