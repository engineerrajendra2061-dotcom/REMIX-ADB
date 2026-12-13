package com.adb.videoplayer.player

import android.media.audiofx.BassBoost
import android.media.audiofx.Equalizer
import android.media.audiofx.LoudnessEnhancer
import android.media.audiofx.Virtualizer
import com.adb.videoplayer.model.CustomizationSettings
import kotlin.math.abs
import kotlin.math.ln
import kotlin.math.roundToInt

object BuiltInEqPresets {
  val BAND_LABELS = listOf("60Hz", "170Hz", "310Hz", "600Hz", "1kHz", "3kHz", "6kHz", "12kHz", "14kHz", "16kHz")
  val BAND_FREQS_HZ = listOf(60, 170, 310, 600, 1000, 3000, 6000, 12000, 14000, 16000)

  val PRESETS: Map<String, List<Float>> = linkedMapOf(
    "Rock" to listOf(5f, 3.5f, 2f, 0.5f, -0.5f, 1f, 3f, 4.5f, 4f, 2.5f),
    "Pop" to listOf(-1f, 1.5f, 3.5f, 4.5f, 3f, 0f, -1f, -0.5f, 1f, 2f),
    "Classical" to listOf(4.5f, 3f, 2f, 1f, -1f, -1f, 0.5f, 2.5f, 3.5f, 4f),
    "Jazz" to listOf(3.5f, 2.5f, 1f, 2f, -1.5f, -1.5f, 0.5f, 2f, 3f, 3.5f),
    "Movie" to listOf(6f, 5f, 2.5f, 0f, -1f, 0.5f, 2f, 4f, 4.5f, 3f),
    "Dance" to listOf(6.5f, 4.5f, 2f, 0f, 1f, 3f, 4.5f, 4f, 3f, 2.5f),
    "Vocal" to listOf(-3f, -2f, -0.5f, 2f, 5f, 6f, 4f, 1.5f, 0f, -1f),
    "Bass Boost" to listOf(9f, 7f, 4.5f, 2f, 0f, 0f, 0f, 0f, 0f, 0f),
    "Treble Boost" to listOf(0f, 0f, 0f, 0f, 0.5f, 2.5f, 5f, 7.5f, 8.5f, 9f),
    "Flat" to List(10) { 0f }
  )

  fun sampleBandDb(targetHz: Int, studioBandsDb: List<Float>): Float {
    if (studioBandsDb.isEmpty()) return 0f
    val logTarget = ln(targetHz.coerceAtLeast(20).toDouble())
    var bestWeightSum = 0.0
    var weightedDb = 0.0
    for (i in BAND_FREQS_HZ.indices) {
      val db = studioBandsDb.getOrElse(i) { 0f }.toDouble()
      val diff = abs(logTarget - ln(BAND_FREQS_HZ[i].toDouble()))
      if (diff < 0.05) return db.toFloat()
      val w = 1.0 / (diff * diff + 0.02)
      bestWeightSum += w
      weightedDb += db * w
    }
    return (weightedDb / bestWeightSum).toFloat().coerceIn(-12f, 12f)
  }
}

class AudioFxController {
  private var sessionId: Int = 0
  private var equalizer: Equalizer? = null
  private var bassBoost: BassBoost? = null
  private var virtualizer: Virtualizer? = null
  private var loudness: LoudnessEnhancer? = null

  fun attachSession(audioSessionId: Int, settings: CustomizationSettings) {
    if (audioSessionId <= 0) return
    if (sessionId != audioSessionId) {
      release()
      sessionId = audioSessionId
      try {
        equalizer = Equalizer(0, audioSessionId)
      } catch (_: Exception) {
      }
      try {
        bassBoost = BassBoost(0, audioSessionId)
      } catch (_: Exception) {
      }
      try {
        virtualizer = Virtualizer(0, audioSessionId)
      } catch (_: Exception) {
      }
      try {
        loudness = LoudnessEnhancer(audioSessionId)
      } catch (_: Exception) {
      }
    }
    applySettings(settings)
  }

  fun applySettings(settings: CustomizationSettings) {
    equalizer?.let { eq ->
      try {
        eq.enabled = settings.equalizerEnabled
        if (settings.equalizerEnabled) {
          val range = eq.bandLevelRange
          val minMb = range[0].toInt()
          val maxMb = range[1].toInt()
          val bands = eq.numberOfBands.toInt()
          for (band in 0 until bands) {
            val centerHz = (eq.getCenterFreq(band.toShort()) / 1000).coerceAtLeast(20)
            val gainDb = BuiltInEqPresets.sampleBandDb(centerHz, settings.eqBandsDb)
            val levelMb = (gainDb * 100f).roundToInt().coerceIn(minMb, maxMb)
            eq.setBandLevel(band.toShort(), levelMb.toShort())
          }
        }
      } catch (_: Exception) {
      }
    }

    bassBoost?.let { bb ->
      try {
        bb.enabled = settings.bassBoostEnabled
        if (bb.strengthSupported && settings.bassBoostEnabled) {
          bb.setStrength(settings.bassBoostStrength.coerceIn(0, 1000).toShort())
        }
      } catch (_: Exception) {
      }
    }

    virtualizer?.let { virt ->
      try {
        virt.enabled = settings.surroundEnabled
        if (virt.strengthSupported && settings.surroundEnabled) {
          virt.setStrength(settings.surroundStrength.coerceIn(0, 1000).toShort())
        }
      } catch (_: Exception) {
      }
    }

    loudness?.let { le ->
      try {
        le.enabled = settings.loudnessEnabled
        if (settings.loudnessEnabled) {
          le.setTargetGain(settings.loudnessGainMb.coerceIn(0, 1500))
        }
      } catch (_: Exception) {
      }
    }
  }

  fun release() {
    try { equalizer?.release() } catch (_: Exception) {}
    try { bassBoost?.release() } catch (_: Exception) {}
    try { virtualizer?.release() } catch (_: Exception) {}
    try { loudness?.release() } catch (_: Exception) {}
    equalizer = null
    bassBoost = null
    virtualizer = null
    loudness = null
    sessionId = 0
  }
}
