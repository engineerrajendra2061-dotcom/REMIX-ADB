package com.adb.videoplayer.util

import java.net.URI
import java.net.URLEncoder

data class ResolvedStreamUrl(
  val originalUrl: String,
  val playbackUrl: String,
  val embedUrl: String?,
  val platform: String,
  val isEmbed: Boolean
)

sealed class StreamResolveOutcome {
  data class Success(val stream: ResolvedStreamUrl) : StreamResolveOutcome()
  data class Error(val message: String) : StreamResolveOutcome()
}

object StreamUrlResolver {
  private val blockedSchemes = Regex("^\\s*(javascript|data|vbscript|file|content|blob|about):", RegexOption.IGNORE_CASE)
  private val hasScheme = Regex("^[a-zA-Z][a-zA-Z0-9+.-]*://")
  private val domainLike = Regex("^([a-zA-Z0-9-]+\\.)+[a-zA-Z]{2,}(:\\d+)?(/|\\?|#|$)")
  private val iframeSrcRegex = Regex("""\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))""", RegexOption.IGNORE_CASE)
  private val directMediaExt = Regex("\\.(mp4|webm|ogv|ogg|m4v|mov|mkv|avi|flv|wmv|m3u8|mpd|mp3|wav|aac|m4a|flac|opus)(\\?.*|#.*)?$", RegexOption.IGNORE_CASE)
  private val ytIdRegex = Regex("^[a-zA-Z0-9_-]{6,20}$")
  private val nonEmbeddableYtList = Regex("^(RD|LM|LL|WL|FL)", RegexOption.IGNORE_CASE)

  fun isEmbeddableYouTubePlaylist(listId: String?): Boolean {
    val trimmed = listId?.trim().orEmpty()
    return trimmed.isNotEmpty() && !nonEmbeddableYtList.containsMatchIn(trimmed)
  }

  fun extractUrl(rawInput: String): String {
    val trimmed = rawInput.trim()
    if (trimmed.isEmpty()) return ""
    if (trimmed.contains("<iframe", ignoreCase = true)) {
      val m = iframeSrcRegex.find(trimmed)
      if (m != null) {
        return (m.groupValues[1].ifEmpty { m.groupValues[2].ifEmpty { m.groupValues[3] } }).trim()
      }
    }
    return trimmed
  }

  private fun encode(v: String): String = URLEncoder.encode(v, "UTF-8")

  private fun parseQueryParams(rawQuery: String?): Map<String, String> {
    if (rawQuery.isNullOrBlank()) return emptyMap()
    val out = LinkedHashMap<String, String>()
    rawQuery.split('&').forEach { pair ->
      val idx = pair.indexOf('=')
      if (idx > 0) {
        val k = pair.substring(0, idx)
        val v = pair.substring(idx + 1)
        out[k] = v
      }
    }
    return out
  }

  private fun parseTimeOffsetSec(raw: String?): Int {
    if (raw.isNullOrBlank()) return 0
    val s = raw.trim().lowercase()
    s.toIntOrNull()?.let { return it }
    if (s.endsWith("s")) s.dropLast(1).toIntOrNull()?.let { return it }
    val m = Regex("^(?:(\\d+)h)?(?:(\\d+)m)?(?:(\\d+)s?)?$").find(s) ?: return 0
    val h = m.groupValues[1].toIntOrNull() ?: 0
    val min = m.groupValues[2].toIntOrNull() ?: 0
    val sec = m.groupValues[3].toIntOrNull() ?: 0
    return h * 3600 + min * 60 + sec
  }

  fun resolve(rawInput: String): StreamResolveOutcome {
    val extracted = extractUrl(rawInput)
    if (extracted.isEmpty()) {
      return StreamResolveOutcome.Error("Please paste a video or stream URL.")
    }
    if (blockedSchemes.containsMatchIn(extracted)) {
      return StreamResolveOutcome.Error("Only HTTP/HTTPS stream URLs are allowed.")
    }

    val candidate = if (hasScheme.containsMatchIn(extracted)) {
      extracted
    } else if (Regex("^[a-zA-Z][a-zA-Z0-9+.-]*:").containsMatchIn(extracted)) {
      return StreamResolveOutcome.Error("Unsupported URL scheme. Use HTTP, HTTPS, HLS, or RTSP.")
    } else if (domainLike.containsMatchIn(extracted)) {
      "https://$extracted"
    } else {
      return StreamResolveOutcome.Error("Enter a valid video link (e.g. YouTube, Facebook, Vimeo, or MP4).")
    }

    val uri = try {
      URI(candidate)
    } catch (_: Exception) {
      return StreamResolveOutcome.Error("Invalid URL format. Please check the link.")
    }

    val scheme = (uri.scheme ?: "").lowercase()
    if (scheme !in setOf("http", "https", "rtsp", "rtmp")) {
      return StreamResolveOutcome.Error("Only HTTP, HTTPS, RTSP, and RTMP streams are supported.")
    }

    val host = (uri.host ?: "").lowercase().removePrefix("www.")
    if (host.isEmpty()) {
      return StreamResolveOutcome.Error("Stream URL is missing a valid domain.")
    }

    val fullUrl = uri.toString()
    if (scheme == "rtsp" || scheme == "rtmp") {
      return StreamResolveOutcome.Success(
        ResolvedStreamUrl(fullUrl, fullUrl, null, scheme.uppercase(), isEmbed = false)
      )
    }

    val path = uri.path ?: ""
    val segments = path.split('/').filter { it.isNotEmpty() }
    val params = parseQueryParams(uri.rawQuery)

    // 1. YouTube
    if (host in setOf("youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be", "youtube-nocookie.com")) {
      val listId = params["list"]
      val startSec = parseTimeOffsetSec(params["t"] ?: params["start"])
      val videoId = when {
        host == "youtu.be" -> segments.firstOrNull().orEmpty()
        segments.firstOrNull() == "watch" -> params["v"].orEmpty()
        segments.firstOrNull() in setOf("shorts", "live", "embed", "v", "e") -> segments.getOrNull(1).orEmpty()
        else -> ""
      }
      if (segments.firstOrNull() == "playlist" && isEmbeddableYouTubePlaylist(listId)) {
        val embed = "https://www.youtube.com/embed/videoseries?list=${encode(listId!!)}&autoplay=1&rel=0&modestbranding=1&playsinline=1&iv_load_policy=3"
        return StreamResolveOutcome.Success(ResolvedStreamUrl(fullUrl, embed, embed, "YouTube Playlist", true))
      }
      if (ytIdRegex.matches(videoId)) {
        val extra = buildString {
          if (startSec > 0) append("&start=$startSec")
          if (isEmbeddableYouTubePlaylist(listId)) append("&list=${encode(listId!!)}")
        }
        val embed = "https://www.youtube.com/embed/${encode(videoId)}?autoplay=1&rel=0&modestbranding=1&playsinline=1&iv_load_policy=3$extra"
        val label = when (segments.firstOrNull()) {
          "shorts" -> "YouTube Shorts"
          "live" -> "YouTube Live"
          else -> "YouTube"
        }
        return StreamResolveOutcome.Success(ResolvedStreamUrl(fullUrl, embed, embed, label, true))
      }
      return StreamResolveOutcome.Error("Please paste a specific YouTube video or playlist link (not a YouTube homepage or channel page).")
    }

    // 2. Facebook
    if (host in setOf("facebook.com", "m.facebook.com", "web.facebook.com", "fb.watch", "fb.com")) {
      if (path.lowercase().startsWith("/plugins/video.php")) {
        return StreamResolveOutcome.Success(ResolvedStreamUrl(fullUrl, fullUrl, fullUrl, "Facebook Video", true))
      }
      val normalizedFb = fullUrl
        .replace("://m.facebook.com", "://www.facebook.com", ignoreCase = true)
        .replace("://web.facebook.com", "://www.facebook.com", ignoreCase = true)
        .replace("://fb.com", "://www.facebook.com", ignoreCase = true)
      val isReel = path.contains("/reel/", ignoreCase = true) || path.contains("/share/r/", ignoreCase = true)
      val embed = "https://www.facebook.com/plugins/video.php?href=${encode(normalizedFb)}&show_text=false&autoplay=true&allowfullscreen=true"
      return StreamResolveOutcome.Success(
        ResolvedStreamUrl(fullUrl, embed, embed, if (isReel) "Facebook Reel" else "Facebook Video", true)
      )
    }

    // 3. Vimeo
    if (host == "vimeo.com" || host == "player.vimeo.com") {
      val m = Regex("(?:(?:/video|/channels/[^/]+|/groups/[^/]+/videos|/album/\\d+/video))?/(\\d+)(?:/([a-f0-9]+))?", RegexOption.IGNORE_CASE).find(path)
      if (m != null) {
        val id = m.groupValues[1]
        val hash = m.groupValues[2].ifEmpty { params["h"].orEmpty() }
        val hashParam = if (hash.isNotEmpty()) "&h=${encode(hash)}" else ""
        val embed = "https://player.vimeo.com/video/${encode(id)}?autoplay=1$hashParam"
        return StreamResolveOutcome.Success(ResolvedStreamUrl(fullUrl, embed, embed, "Vimeo", true))
      }
    }

    // 4. Dailymotion
    if (host == "dailymotion.com" || host == "dai.ly" || host == "geo.dailymotion.com") {
      val id = if (host == "dai.ly") {
        segments.firstOrNull().orEmpty()
      } else {
        Regex("/(?:embed/)?video/([a-zA-Z0-9]+)", RegexOption.IGNORE_CASE).find(path)?.groupValues?.get(1)
          ?: params["video"].orEmpty()
      }
      if (id.isNotEmpty()) {
        val embed = "https://www.dailymotion.com/embed/video/${encode(id)}?autoplay=1"
        return StreamResolveOutcome.Success(ResolvedStreamUrl(fullUrl, embed, embed, "Dailymotion", true))
      }
    }

    // 5. TikTok
    if (host == "tiktok.com" || host == "m.tiktok.com") {
      val id = Regex("/(?:video|embed/v2|embed)/(\\d+)", RegexOption.IGNORE_CASE).find(path)?.groupValues?.get(1)
      if (!id.isNullOrEmpty()) {
        val embed = "https://www.tiktok.com/embed/v2/${encode(id)}"
        return StreamResolveOutcome.Success(ResolvedStreamUrl(fullUrl, embed, embed, "TikTok", true))
      }
    }

    // 6. Instagram
    if (host == "instagram.com") {
      val code = Regex("/(?:reel|reels|p|tv)/([a-zA-Z0-9_-]+)", RegexOption.IGNORE_CASE).find(path)?.groupValues?.get(1)
      if (!code.isNullOrEmpty()) {
        val embed = "https://www.instagram.com/p/${encode(code)}/embed"
        return StreamResolveOutcome.Success(ResolvedStreamUrl(fullUrl, embed, embed, "Instagram", true))
      }
    }

    // 7. Google Drive
    if (host == "drive.google.com") {
      val id = Regex("/file/d/([a-zA-Z0-9_-]+)", RegexOption.IGNORE_CASE).find(path)?.groupValues?.get(1) ?: params["id"].orEmpty()
      if (id.isNotEmpty()) {
        val embed = "https://drive.google.com/file/d/${encode(id)}/preview"
        return StreamResolveOutcome.Success(ResolvedStreamUrl(fullUrl, embed, embed, "Google Drive", true))
      }
    }

    // 8. Loom / Streamable / Twitch
    if (host == "loom.com") {
      val id = Regex("/(?:share|embed)/([a-f0-9]+)", RegexOption.IGNORE_CASE).find(path)?.groupValues?.get(1)
      if (!id.isNullOrEmpty()) {
        val embed = "https://www.loom.com/embed/${encode(id)}?autoplay=1"
        return StreamResolveOutcome.Success(ResolvedStreamUrl(fullUrl, embed, embed, "Loom", true))
      }
    }

    if (host == "streamable.com" && segments.isNotEmpty()) {
      val id = if (segments.first() == "e") segments.getOrNull(1).orEmpty() else segments.first()
      if (id.isNotEmpty()) {
        val embed = "https://streamable.com/e/${encode(id)}?autoplay=1"
        return StreamResolveOutcome.Success(ResolvedStreamUrl(fullUrl, embed, embed, "Streamable", true))
      }
    }

    // 9. Direct media / HLS (.m3u8) / DASH (.mpd) -> native ExoPlayer
    if (directMediaExt.containsMatchIn(path) || directMediaExt.containsMatchIn(fullUrl)) {
      val label = when {
        fullUrl.contains(".m3u8", ignoreCase = true) -> "HLS Stream"
        fullUrl.contains(".mpd", ignoreCase = true) -> "DASH Stream"
        else -> "Direct Stream"
      }
      return StreamResolveOutcome.Success(ResolvedStreamUrl(fullUrl, fullUrl, null, label, isEmbed = false))
    }

    // 10. Generic web video link -> WebView stream player
    return StreamResolveOutcome.Success(ResolvedStreamUrl(fullUrl, fullUrl, fullUrl, "Web Stream", isEmbed = true))
  }
}
