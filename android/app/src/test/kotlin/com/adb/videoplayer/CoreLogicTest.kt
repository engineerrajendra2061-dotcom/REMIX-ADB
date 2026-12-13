package com.adb.videoplayer

import androidx.compose.ui.graphics.Color
import com.adb.videoplayer.data.AdbDatabase
import com.adb.videoplayer.model.AppTab
import com.adb.videoplayer.model.CustomizationSettings
import com.adb.videoplayer.player.BuiltInEqPresets
import com.adb.videoplayer.util.ColorUtils
import com.adb.videoplayer.util.Formatters
import com.adb.videoplayer.util.StreamResolveOutcome
import com.adb.videoplayer.util.StreamUrlResolver
import com.adb.videoplayer.util.SubtitleParser
import kotlinx.serialization.encodeToString
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class CoreLogicTest {
  @Test
  fun subtitleParserSupportsSrtAndAssWithSyncOffset() {
    val srt = """
      1
      00:00:01,000 --> 00:00:03,500
      Hello <b>ADB</b>!

      2
      00:00:04,000 --> 00:00:06,000
      Line 1\NLine 2
    """.trimIndent()
    val cues = SubtitleParser.parse(srt, "srt")
    assertEquals(2, cues.size)
    assertEquals("Hello ADB!", cues[0].text)
    assertEquals(1, SubtitleParser.findActiveCues(cues, 2000L, 0).size)
    assertEquals(0, SubtitleParser.findActiveCues(cues, 2000L, 1500).size)

    val ass = "[Events]\nDialogue: 0,0:00:02.00,0:00:05.00,Default,,0,0,0,,{\\i1}Gaming Mode{\\i0}"
    val assCues = SubtitleParser.parse(ass, "ass")
    assertEquals(1, assCues.size)
    assertEquals("Gaming Mode", assCues[0].text)
  }

  @Test
  fun customizationSettingsRoundtripAndColorUtilsWork() {
    val custom = CustomizationSettings(
      customAppTitle = "My Gaming Player",
      accentColorHex = "#38BDF8",
      cornerRadiusDp = 18,
      skipBackSec = 10,
      skipForwardSec = 15,
      defaultStartTab = AppTab.PLAYLISTS,
      gridColumns = 3
    )
    val encoded = AdbDatabase.json.encodeToString(custom)
    val decoded = AdbDatabase.json.decodeFromString<CustomizationSettings>(encoded)
    assertEquals("My Gaming Player", decoded.customAppTitle)
    assertEquals("#38BDF8", decoded.accentColorHex)
    assertEquals(18, decoded.cornerRadiusDp)
    assertEquals(10, decoded.skipBackSec)
    assertEquals(15, decoded.skipForwardSec)
    assertEquals(AppTab.PLAYLISTS, decoded.defaultStartTab)
    assertEquals(3, decoded.gridColumns)

    val parsed = ColorUtils.parseHexColor("#E50914")
    val (r, g, b) = ColorUtils.extractRgb(parsed)
    assertEquals(229, r)
    assertEquals(9, g)
    assertEquals(20, b)
    assertEquals("#FF2A3C", ColorUtils.toHexString(Color(0xFFFF2A3C)))
  }

  @Test
  fun formattersAndEqInterpolationStayInBounds() {
    assertEquals("02:05", Formatters.formatDurationMs(125_000L))
    assertEquals("1:01:05", Formatters.formatDurationMs(3_665_000L))
    assertEquals("4K", Formatters.formatResolutionTag(3840, 2160))
    assertEquals("1080p", Formatters.formatResolutionTag(1920, 1080))
    assertEquals("+1.5s", Formatters.formatDelayMs(1500))

    val rock = BuiltInEqPresets.PRESETS["Rock"]!!
    val sampled = BuiltInEqPresets.sampleBandDb(910, rock)
    assertTrue(sampled in -12f..12f)
  }

  @Test
  fun streamUrlResolverHandlesPlatformsAndBlocksUnsafeSchemes() {
    val yt = StreamUrlResolver.resolve("https://youtu.be/dQw4w9WgXcQ?t=45")
    assertTrue(yt is StreamResolveOutcome.Success)
    val ytStream = (yt as StreamResolveOutcome.Success).stream
    assertTrue(ytStream.isEmbed)
    assertEquals("YouTube", ytStream.platform)
    assertTrue(ytStream.embedUrl!!.contains("youtube.com/embed/dQw4w9WgXcQ"))

    val ytRadio = StreamUrlResolver.resolve("https://www.youtube.com/watch?v=YK5ft2xmyaM&list=RDYK5ft2xmyaM&start_radio=1")
    assertTrue(ytRadio is StreamResolveOutcome.Success)
    val ytRadioStream = (ytRadio as StreamResolveOutcome.Success).stream
    assertTrue(ytRadioStream.embedUrl!!.contains("youtube.com/embed/YK5ft2xmyaM"))
    assertTrue(!ytRadioStream.embedUrl.contains("list=RD"))

    val ytPlaylist = StreamUrlResolver.resolve("https://www.youtube.com/watch?v=YK5ft2xmyaM&list=PL123456")
    assertTrue(ytPlaylist is StreamResolveOutcome.Success)
    assertTrue((ytPlaylist as StreamResolveOutcome.Success).stream.embedUrl!!.contains("list=PL123456"))

    val ytHome = StreamUrlResolver.resolve("https://www.youtube.com/")
    assertTrue(ytHome is StreamResolveOutcome.Error)

    val fb = StreamUrlResolver.resolve("https://www.facebook.com/watch/?v=123456789")
    assertTrue(fb is StreamResolveOutcome.Success)
    val fbStream = (fb as StreamResolveOutcome.Success).stream
    assertTrue(fbStream.isEmbed)
    assertTrue(fbStream.embedUrl!!.contains("facebook.com/plugins/video.php"))

    val mp4 = StreamUrlResolver.resolve("https://example.com/movie.mp4")
    assertTrue(mp4 is StreamResolveOutcome.Success)
    assertTrue(!(mp4 as StreamResolveOutcome.Success).stream.isEmbed)

    val unsafe = StreamUrlResolver.resolve("javascript:alert(1)")
    assertTrue(unsafe is StreamResolveOutcome.Error)
  }
}
