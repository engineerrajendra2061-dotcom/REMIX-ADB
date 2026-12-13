package com.adb.videoplayer.util

import com.adb.videoplayer.model.SubtitleCue

object SubtitleParser {
  private val TIMECODE_LINE = Regex(
    """(\d{1,2}:)?\d{2}:\d{2}[,.]\d{1,3}\s*-->\s*(\d{1,2}:)?\d{2}:\d{2}[,.]\d{1,3}"""
  )
  private val ASS_DIALOGUE = Regex("""^Dialogue:\s*\d+,([^,]+),([^,]+),[^,]*,[^,]*,\d+,\d+,\d+,[^,]*,(.*)$""")

  fun parse(content: String, extension: String): List<SubtitleCue> {
    val normalized = content.replace("\uFEFF", "").replace("\r\n", "\n")
    return when (extension.lowercase().trimStart('.')) {
      "ass", "ssa" -> parseAss(normalized)
      else -> parseSrtOrVtt(normalized)
    }
  }

  private fun parseTimeToMs(token: String): Long {
    val clean = token.trim().replace(',', '.')
    val parts = clean.split(':')
    return try {
      when (parts.size) {
        3 -> {
          val h = parts[0].toLong()
          val m = parts[1].toLong()
          val secParts = parts[2].split('.')
          val s = secParts[0].toLong()
          val ms = (secParts.getOrNull(1) ?: "0").padEnd(3, '0').take(3).toLong()
          ((h * 3600L) + (m * 60L) + s) * 1000L + ms
        }
        2 -> {
          val m = parts[0].toLong()
          val secParts = parts[1].split('.')
          val s = secParts[0].toLong()
          val ms = (secParts.getOrNull(1) ?: "0").padEnd(3, '0').take(3).toLong()
          ((m * 60L) + s) * 1000L + ms
        }
        else -> 0L
      }
    } catch (_: NumberFormatException) {
      0L
    }
  }

  private fun parseSrtOrVtt(content: String): List<SubtitleCue> {
    val blocks = content.split(Regex("\n{2,}"))
    val cues = mutableListOf<SubtitleCue>()
    for (block in blocks) {
      val lines = block.lines().map { it.trimEnd() }.filter { it.isNotBlank() }
      if (lines.isEmpty()) continue
      val timingIdx = lines.indexOfFirst { TIMECODE_LINE.containsMatchIn(it) }
      if (timingIdx < 0) continue

      val arrowSplit = lines[timingIdx].split("-->")
      if (arrowSplit.size < 2) continue
      val startMs = parseTimeToMs(arrowSplit[0])
      val endToken = arrowSplit[1].trim().split(Regex("""\s+""")).firstOrNull() ?: continue
      val endMs = parseTimeToMs(endToken)
      val rawText = lines.drop(timingIdx + 1)
        .joinToString("\n")
        .replace("\\N", "\n")
        .replace(Regex("<[^>]+>"), "")
        .trim()
      if (rawText.isNotEmpty() && endMs >= startMs) {
        cues += SubtitleCue(startMs = startMs, endMs = endMs, text = rawText)
      }
    }
    return cues.sortedBy { it.startMs }
  }

  private fun parseAss(content: String): List<SubtitleCue> {
    val cues = mutableListOf<SubtitleCue>()
    for (line in content.lines()) {
      val m = ASS_DIALOGUE.matchEntire(line.trim()) ?: continue
      val startMs = parseTimeToMs(m.groupValues[1])
      val endMs = parseTimeToMs(m.groupValues[2])
      val text = m.groupValues[3]
        .replace(Regex("""\{[^}]*\}"""), "")
        .replace("\\N", "\n")
        .replace("\\n", "\n")
        .trim()
      if (text.isNotEmpty() && endMs >= startMs) {
        cues += SubtitleCue(startMs = startMs, endMs = endMs, text = text)
      }
    }
    return cues.sortedBy { it.startMs }
  }

  fun findActiveCues(cues: List<SubtitleCue>, currentPositionMs: Long, delayMs: Int): List<SubtitleCue> {
    val adjusted = currentPositionMs - delayMs
    return cues.filter { adjusted in it.startMs..it.endMs }
  }
}
