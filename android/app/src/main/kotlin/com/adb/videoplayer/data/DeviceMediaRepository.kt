package com.adb.videoplayer.data

import android.app.RecoverableSecurityException
import android.content.ContentResolver
import android.content.ContentUris
import android.content.Context
import android.content.Intent
import android.content.IntentSender
import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import android.provider.DocumentsContract
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.util.LruCache
import android.util.Size
import com.adb.videoplayer.model.CustomizationSettings
import com.adb.videoplayer.model.MediaItem
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.util.UUID

sealed class StorageDeleteResult {
  data class Deleted(val deletedMediaIds: List<String>) : StorageDeleteResult()
  data class NeedsConfirmation(val intentSender: IntentSender, val pendingMediaIds: List<String>) : StorageDeleteResult()
  data class Failed(val reason: String) : StorageDeleteResult()
}

class DeviceMediaRepository(private val context: Context) {
  private val thumbCache = object : LruCache<String, Bitmap>(48) {}

  suspend fun scanDeviceVideos(settings: CustomizationSettings): List<MediaItem> = withContext(Dispatchers.IO) {
    val items = mutableListOf<MediaItem>()
    val collection = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL)
    } else {
      MediaStore.Video.Media.EXTERNAL_CONTENT_URI
    }

    val projection = buildList {
      add(MediaStore.Video.Media._ID)
      add(MediaStore.Video.Media.DISPLAY_NAME)
      add(MediaStore.Video.Media.SIZE)
      add(MediaStore.Video.Media.DURATION)
      add(MediaStore.Video.Media.WIDTH)
      add(MediaStore.Video.Media.HEIGHT)
      add(MediaStore.Video.Media.MIME_TYPE)
      add(MediaStore.Video.Media.DATE_ADDED)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        add(MediaStore.Video.Media.RELATIVE_PATH)
        add(MediaStore.Video.Media.BITRATE)
      }
      @Suppress("DEPRECATION")
      add(MediaStore.Video.Media.DATA)
    }.toTypedArray()

    val minDurMs = settings.minVideoDurationSec * 1000L
    val excludedLower = settings.excludedFolderNames.map { it.lowercase() }

    try {
      context.contentResolver.query(
        collection,
        projection,
        null,
        null,
        "${MediaStore.Video.Media.DATE_ADDED} DESC"
      )?.use { c ->
        val idCol = c.getColumnIndexOrThrow(MediaStore.Video.Media._ID)
        val nameCol = c.getColumnIndexOrThrow(MediaStore.Video.Media.DISPLAY_NAME)
        val sizeCol = c.getColumnIndexOrThrow(MediaStore.Video.Media.SIZE)
        val durCol = c.getColumnIndexOrThrow(MediaStore.Video.Media.DURATION)
        val widthCol = c.getColumnIndexOrThrow(MediaStore.Video.Media.WIDTH)
        val heightCol = c.getColumnIndexOrThrow(MediaStore.Video.Media.HEIGHT)
        val mimeCol = c.getColumnIndexOrThrow(MediaStore.Video.Media.MIME_TYPE)
        val addedCol = c.getColumnIndexOrThrow(MediaStore.Video.Media.DATE_ADDED)
        val relCol = c.getColumnIndex("RELATIVE_PATH")
        val bitrateCol = c.getColumnIndex("BITRATE")
        @Suppress("DEPRECATION")
        val dataCol = c.getColumnIndex(MediaStore.Video.Media.DATA)

        while (c.moveToNext()) {
          val storeId = c.getLong(idCol)
          val name = c.getString(nameCol) ?: "video_$storeId.mp4"
          val durationMs = c.getLong(durCol)
          if (minDurMs > 0L && durationMs in 1 until minDurMs) continue

          val dataPath = if (dataCol >= 0) c.getString(dataCol) ?: "" else ""
          val relPath = if (relCol >= 0) c.getString(relCol) ?: "" else ""
          val folder = relPath.ifBlank { File(dataPath).parent ?: "" }
          if (excludedLower.any { ex -> ex.isNotBlank() && folder.lowercase().contains(ex) }) continue

          val uri = ContentUris.withAppendedId(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, storeId)
          items += MediaItem(
            id = "ms_$storeId",
            uriString = uri.toString(),
            filePath = dataPath,
            fileName = name,
            folderPath = folder.trimEnd('/'),
            sizeBytes = c.getLong(sizeCol),
            durationMs = durationMs,
            width = c.getInt(widthCol),
            height = c.getInt(heightCol),
            bitrate = if (bitrateCol >= 0) c.getInt(bitrateCol) else 0,
            mimeType = c.getString(mimeCol) ?: "video/mp4",
            dateAddedMs = c.getLong(addedCol) * 1000L,
            mediaStoreId = storeId
          )
        }
      }
    } catch (_: SecurityException) {
      // Storage permission not granted yet
    }
    items
  }

  suspend fun probePickedUri(uri: Uri): MediaItem? = withContext(Dispatchers.IO) {
    try {
      try {
        context.contentResolver.takePersistableUriPermission(
          uri,
          Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
        )
      } catch (_: Exception) {
        try {
          context.contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
        } catch (_: Exception) {
        }
      }

      var displayName = uri.lastPathSegment?.substringAfterLast('/') ?: "video.mp4"
      var sizeBytes = 0L
      context.contentResolver.query(uri, null, null, null, null)?.use { c ->
        if (c.moveToFirst()) {
          val nIdx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
          val sIdx = c.getColumnIndex(OpenableColumns.SIZE)
          if (nIdx >= 0) displayName = c.getString(nIdx) ?: displayName
          if (sIdx >= 0) sizeBytes = c.getLong(sIdx)
        }
      }

      var durationMs = 0L
      var width = 0
      var height = 0
      var bitrate = 0
      val mmr = MediaMetadataRetriever()
      try {
        mmr.setDataSource(context, uri)
        durationMs = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
        width = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 0
        height = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 0
        bitrate = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_BITRATE)?.toIntOrNull() ?: 0
      } catch (_: Exception) {
      } finally {
        mmr.release()
      }

      val mime = context.contentResolver.getType(uri) ?: "video/mp4"
      MediaItem(
        id = "saf_${UUID.randomUUID().toString().replace("-", "").take(12)}",
        uriString = uri.toString(),
        filePath = uri.path ?: "",
        fileName = displayName,
        folderPath = "Imported Files",
        sizeBytes = sizeBytes,
        durationMs = durationMs,
        width = width,
        height = height,
        bitrate = bitrate,
        mimeType = mime,
        dateAddedMs = System.currentTimeMillis()
      )
    } catch (_: Exception) {
      null
    }
  }

  suspend fun collectVideosFromTreeUri(treeUri: Uri): List<Uri> = withContext(Dispatchers.IO) {
    try {
      context.contentResolver.takePersistableUriPermission(
        treeUri,
        Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
      )
    } catch (_: Exception) {
      try {
        context.contentResolver.takePersistableUriPermission(treeUri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
      } catch (_: Exception) {
      }
    }

    val found = mutableListOf<Uri>()
    val supportedExts = setOf("mp4", "mkv", "avi", "mov", "wmv", "flv", "webm", "m4v", "3gp", "ts")
    val queue = ArrayDeque<String>()
    queue.add(DocumentsContract.getTreeDocumentId(treeUri))

    while (queue.isNotEmpty() && found.size < 600) {
      val docId = queue.removeFirst()
      val childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, docId)
      try {
        context.contentResolver.query(
          childrenUri,
          arrayOf(
            DocumentsContract.Document.COLUMN_DOCUMENT_ID,
            DocumentsContract.Document.COLUMN_MIME_TYPE,
            DocumentsContract.Document.COLUMN_DISPLAY_NAME
          ),
          null,
          null,
          null
        )?.use { c ->
          while (c.moveToNext()) {
            val childId = c.getString(0) ?: continue
            val mime = c.getString(1) ?: ""
            val name = c.getString(2) ?: ""
            if (mime == DocumentsContract.Document.MIME_TYPE_DIR) {
              queue.addLast(childId)
            } else {
              val ext = name.substringAfterLast('.', "").lowercase()
              if (mime.startsWith("video/") || ext in supportedExts) {
                found += DocumentsContract.buildDocumentUriUsingTree(treeUri, childId)
              }
            }
          }
        }
      } catch (_: Exception) {
      }
    }
    found
  }

  /**
   * Permanently deletes videos from Android storage safely across Android 9 (API 28) through Android 16 (API 36).
   */
  suspend fun deleteVideosFromDevice(items: List<MediaItem>): StorageDeleteResult = withContext(Dispatchers.IO) {
    if (items.isEmpty()) return@withContext StorageDeleteResult.Deleted(emptyList())

    val resolver: ContentResolver = context.contentResolver
    val deletedIds = mutableListOf<String>()
    val pendingMediaStoreUris = mutableListOf<Uri>()
    val pendingMediaStoreIds = mutableListOf<String>()

    for (item in items) {
      val uri = Uri.parse(item.uriString)
      val isDocumentUri = DocumentsContract.isDocumentUri(context, uri)
      val isMediaStoreUri = item.mediaStoreId > 0L || uri.authority == MediaStore.AUTHORITY

      if (isDocumentUri && !isMediaStoreUri) {
        val ok = try {
          DocumentsContract.deleteDocument(resolver, uri)
        } catch (_: Exception) {
          false
        }
        if (ok) deletedIds += item.id
      } else if (isMediaStoreUri) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
          // Android 11+ batches system delete confirmation cleanly in one sheet
          pendingMediaStoreUris += uri
          pendingMediaStoreIds += item.id
        } else {
          // Android 9 & 10: try ContentResolver delete + File delete fallback
          try {
            val rows = resolver.delete(uri, null, null)
            val fileDeleted = if (item.filePath.isNotBlank()) File(item.filePath).delete() else false
            if (rows > 0 || fileDeleted) {
              deletedIds += item.id
            }
          } catch (sec: SecurityException) {
            if (Build.VERSION.SDK_INT == Build.VERSION_CODES.Q && sec is RecoverableSecurityException) {
              return@withContext StorageDeleteResult.NeedsConfirmation(
                intentSender = sec.userAction.actionIntent.intentSender,
                pendingMediaIds = listOf(item.id)
              )
            }
            return@withContext StorageDeleteResult.Failed("Storage write permission denied on this device")
          }
        }
      } else if (item.filePath.isNotBlank()) {
        if (File(item.filePath).delete()) {
          deletedIds += item.id
        }
      }
    }

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && pendingMediaStoreUris.isNotEmpty()) {
      return@withContext try {
        val pi = MediaStore.createDeleteRequest(resolver, pendingMediaStoreUris)
        StorageDeleteResult.NeedsConfirmation(
          intentSender = pi.intentSender,
          pendingMediaIds = pendingMediaStoreIds + deletedIds
        )
      } catch (e: Exception) {
        StorageDeleteResult.Failed(e.message ?: "Unable to request storage delete permission")
      }
    }

    if (deletedIds.isEmpty()) {
      StorageDeleteResult.Failed("Could not delete selected file(s) from storage")
    } else {
      StorageDeleteResult.Deleted(deletedIds)
    }
  }

  suspend fun loadThumbnail(item: MediaItem): Bitmap? = withContext(Dispatchers.IO) {
    thumbCache.get(item.id)?.let { return@withContext it }
    val uri = Uri.parse(item.uriString)
    val bmp: Bitmap? = try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        context.contentResolver.loadThumbnail(uri, Size(420, 240), null)
      } else if (item.mediaStoreId > 0L) {
        @Suppress("DEPRECATION")
        MediaStore.Video.Thumbnails.getThumbnail(
          context.contentResolver,
          item.mediaStoreId,
          MediaStore.Video.Thumbnails.MINI_KIND,
          null
        )
      } else {
        null
      }
    } catch (_: Exception) {
      null
    } ?: try {
      val mmr = MediaMetadataRetriever()
      try {
        mmr.setDataSource(context, uri)
        val atUs = if (item.durationMs > 4000L) (item.durationMs * 150L) else 0L
        mmr.getFrameAtTime(atUs, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
      } finally {
        mmr.release()
      }
    } catch (_: Exception) {
      null
    }

    if (bmp != null) {
      thumbCache.put(item.id, bmp)
    }
    bmp
  }
}
