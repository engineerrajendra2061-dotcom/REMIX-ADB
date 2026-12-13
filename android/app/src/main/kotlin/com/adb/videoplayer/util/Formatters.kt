package com.adb.videoplayer.util

import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.abs

object Formatters {
  fun formatDurationMs(durationMs: Long): String {
    val totalSec = (durationMs.coerceAtLeast(0L) / 1000L)
    val hrs = totalSec / 3600L
    val mins = (totalSec % 3600L) / 60L
    val secs = totalSec % 60L
    return if (hrs > 0L) {
      String.format(Locale.US, "%d:%02d:%02d", hrs, mins, secs)
    } else {
      String.format(Locale.US, "%02d:%02d", mins, secs)
    }
  }

  fun formatBytes(bytes: Long): String {
    if (bytes <= 0L) return "0 B"
    val kb = 1024.0
    val mb = kb * 1024.0
    val gb = mb * 1024.0
    return when {
      bytes >= gb -> String.format(Locale.US, "%.2f GB", bytes / gb)
      bytes >= mb -> String.format(Locale.US, "%.1f MB", bytes / mb)
      bytes >= kb -> String.format(Locale.US, "%.0f KB", bytes / kb)
      else -> "$bytes B"
    }
  }

  fun formatResolutionTag(width: Int, height: Int): String {
    val maxDim = maxOf(width, height)
    val minDim = minOf(width, height)
    return when {
      maxDim >= 7600 || minDim >= 4300 -> "8K"
      maxDim >= 3800 || minDim >= 2100 -> "4K"
      minDim >= 1400 -> "2K"
      minDim >= 1000 -> "1080p"
      minDim >= 700 -> "720p"
      maxDim > 0 -> "SD"
      else -> "HD"
    }
  }

  fun formatDate(ms: Long): String {
    val fmt = SimpleDateFormat("MMM dd, yyyy", Locale.US)
    return fmt.format(Date(ms))
  }

  fun formatDelayMs(delayMs: Int): String {
    val sign = if (delayMs > 0) "+" else if (delayMs < 0) "-" else ""
    val absSec = abs(delayMs) / 1000.0
    return String.format(Locale.US, "%s%.1fs", sign, absSec)
  }
}
