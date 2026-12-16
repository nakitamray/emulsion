package com.nakitamray.emulsion.optics

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.net.Uri
import android.os.Build
import androidx.exifinterface.media.ExifInterface
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.segmentation.subject.SubjectSegmentation
import com.google.mlkit.vision.segmentation.subject.SubjectSegmenterOptions
import java.io.File
import java.io.FileOutputStream
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Lifts the main subject out of a photo with ML Kit's on-device subject
 * segmentation and writes it as a tightly-cropped transparent WebP.
 *
 * Also writes a downscaled full frame so the app never has to upload the
 * original multi-megabyte capture.
 */
class SubjectCutter(private val context: Context) {
  private val segmenter by lazy {
    SubjectSegmentation.getClient(
      SubjectSegmenterOptions.Builder()
        .enableForegroundBitmap()
        .build()
    )
  }

  data class Result(
    val cutoutUri: String?,
    val frameUri: String,
    val width: Int,
    val height: Int,
    val coverage: Double,
    /** Where the cutout sat in the frame, as fractions of the frame size: x, y, width, height. */
    val box: DoubleArray? = null,
    /** Set when the cut was skipped and the full frame stands in for it. */
    val note: String? = null,
  )

  fun cut(uri: String, maxEdge: Int, outDir: File, onDone: (Result) -> Unit, onError: (Exception) -> Unit) {
    val frame = try {
      loadOriented(uri, maxEdge)
    } catch (e: Exception) {
      onError(e)
      return
    }
    val stamp = System.currentTimeMillis()
    val frameFile = File(outDir, "frame-$stamp.webp")
    write(frame, frameFile, lossless = false)

    // A failed cut is not a failed photo: fall back to the full frame.
    val fullFrame = { why: String? ->
      onDone(Result(null, uriOf(frameFile), frame.width, frame.height, 0.0, null, why))
    }
    val task = try {
      segmenter.process(InputImage.fromBitmap(frame, 0))
    } catch (e: Exception) {
      fullFrame(e.message ?: e.javaClass.simpleName)
      return
    }
    task
      .addOnSuccessListener { result ->
        try {
          val fg = result.foregroundBitmap
          if (fg == null) {
            fullFrame(null)
            return@addOnSuccessListener
          }
          val (cropped, coverage, box) = trim(fg)
          if (cropped == null || coverage < 0.01) {
            onDone(Result(null, uriOf(frameFile), frame.width, frame.height, coverage))
            return@addOnSuccessListener
          }
          val cutFile = File(outDir, "cutout-$stamp.webp")
          write(cropped, cutFile, lossless = false)
          onDone(Result(uriOf(cutFile), uriOf(frameFile), cropped.width, cropped.height, coverage, box))
        } catch (e: Exception) {
          fullFrame(e.message ?: e.javaClass.simpleName)
        }
      }
      .addOnFailureListener { fullFrame(it.message ?: it.javaClass.simpleName) }
  }

  private fun uriOf(f: File) = "file://${f.absolutePath}"

  private fun loadOriented(uri: String, maxEdge: Int): Bitmap {
    val parsed = Uri.parse(uri)
    fun open() = if (parsed.scheme == "file" || parsed.scheme == null) {
      File(parsed.path ?: uri).inputStream()
    } else {
      context.contentResolver.openInputStream(parsed) ?: error("Cannot open $uri")
    }

    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    open().use { BitmapFactory.decodeStream(it, null, bounds) }
    var sample = 1
    while (max(bounds.outWidth, bounds.outHeight) / (sample * 2) >= maxEdge) sample *= 2

    val decoded = open().use {
      BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = sample })
    } ?: error("Cannot decode $uri")

    val rotation = runCatching { open().use { ExifInterface(it).rotationDegrees } }.getOrDefault(0)
    val scale = min(1f, maxEdge.toFloat() / max(decoded.width, decoded.height))
    if (rotation == 0 && scale == 1f) return decoded

    val m = Matrix().apply {
      postScale(scale, scale)
      postRotate(rotation.toFloat())
    }
    return Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, m, true)
  }

  /** Crop to the visible pixels' bounding box plus a little breathing room. */
  private fun trim(bmp: Bitmap): Triple<Bitmap?, Double, DoubleArray?> {
    val w = bmp.width
    val h = bmp.height
    val px = IntArray(w * h)
    bmp.getPixels(px, 0, w, 0, 0, w, h)
    var minX = w
    var minY = h
    var maxX = -1
    var maxY = -1
    var visible = 0
    for (y in 0 until h) {
      for (x in 0 until w) {
        if ((px[y * w + x] ushr 24) > 24) {
          visible++
          if (x < minX) minX = x
          if (x > maxX) maxX = x
          if (y < minY) minY = y
          if (y > maxY) maxY = y
        }
      }
    }
    if (maxX < 0) return Triple(null, 0.0, null)
    val pad = (max(maxX - minX, maxY - minY) * 0.04).roundToInt()
    val x0 = max(0, minX - pad)
    val y0 = max(0, minY - pad)
    val x1 = min(w - 1, maxX + pad)
    val y1 = min(h - 1, maxY + pad)
    val cw = x1 - x0 + 1
    val ch = y1 - y0 + 1
    val box = doubleArrayOf(x0.toDouble() / w, y0.toDouble() / h, cw.toDouble() / w, ch.toDouble() / h)
    return Triple(Bitmap.createBitmap(bmp, x0, y0, cw, ch), visible.toDouble() / (w * h), box)
  }

  private fun write(bmp: Bitmap, file: File, lossless: Boolean) {
    val format = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      if (lossless) Bitmap.CompressFormat.WEBP_LOSSLESS else Bitmap.CompressFormat.WEBP_LOSSY
    } else {
      @Suppress("DEPRECATION")
      Bitmap.CompressFormat.WEBP
    }
    FileOutputStream(file).use { bmp.compress(format, 86, it) }
  }
}
