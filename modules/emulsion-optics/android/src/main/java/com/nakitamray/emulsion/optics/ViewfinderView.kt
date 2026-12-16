package com.nakitamray.emulsion.optics

import android.annotation.SuppressLint
import android.content.Context
import android.hardware.camera2.CameraCharacteristics
import android.os.SystemClock
import android.util.Size
import androidx.appcompat.app.AppCompatActivity
import androidx.camera.camera2.interop.Camera2CameraInfo
import androidx.camera.camera2.interop.ExperimentalCamera2Interop
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.CameraState
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.exifinterface.media.ExifInterface
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.Promise
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import java.io.File
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import kotlin.math.hypot
import kotlin.math.roundToInt

/**
 * The viewfinder: a CameraX preview with two extra jobs.
 *
 * 1. An ImageAnalysis use case samples a coarse grid of each frame and feeds
 *    it to [Palette], emitting `onPalette` with four hex stripes for the live
 *    colour barometer under the frame.
 * 2. `capture()` writes a full-resolution JPEG and returns it with the optics
 *    summary (35mm-equivalent focal length, aperture, ISO) for the ticket.
 */
@SuppressLint("ViewConstructor")
class ViewfinderView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private val onReady by EventDispatcher<Map<String, Any>>()
  private val onPalette by EventDispatcher<Map<String, Any>>()
  private val onError by EventDispatcher<Map<String, Any>>()

  private val previewView = PreviewView(context).apply {
    scaleType = PreviewView.ScaleType.FILL_CENTER
    implementationMode = PreviewView.ImplementationMode.COMPATIBLE
  }

  private val analysisExecutor: ExecutorService = Executors.newSingleThreadExecutor()
  private val palette = Palette()
  private var lastPaletteAt = 0L

  private var provider: ProcessCameraProvider? = null
  private var camera: Camera? = null
  private var imageCapture: ImageCapture? = null

  var facing: String = "back"
    set(value) {
      if (field != value) {
        field = value
        palette.reset()
        bind()
      }
    }

  var active: Boolean = true
    set(value) {
      if (field != value) {
        field = value
        if (value) bind() else provider?.unbindAll()
      }
    }

  var paletteIntervalMs: Long = 160

  init {
    addView(previewView, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
  }

  // React Native sizes this view but never lays out its native children, so
  // without these the PreviewView stays 0x0 and the viewfinder renders black.
  override val shouldUseAndroidLayout = true

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
    val w = right - left
    val h = bottom - top
    previewView.measure(
      MeasureSpec.makeMeasureSpec(w, MeasureSpec.EXACTLY),
      MeasureSpec.makeMeasureSpec(h, MeasureSpec.EXACTLY),
    )
    previewView.layout(0, 0, w, h)
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    bind()
  }

  override fun onDetachedFromWindow() {
    super.onDetachedFromWindow()
    provider?.unbindAll()
  }

  private fun bind() {
    if (!active || !isAttachedToWindow) return
    val activity = appContext.currentActivity as? AppCompatActivity
    if (activity == null) {
      onError(mapOf("message" to "No activity to attach the camera to"))
      return
    }
    val future = ProcessCameraProvider.getInstance(context)
    future.addListener({
      try {
        val p = future.get()
        provider = p

        val preview = Preview.Builder().build().also { it.surfaceProvider = previewView.surfaceProvider }

        val capture = ImageCapture.Builder()
          .setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY)
          .build()
        imageCapture = capture

        val analysis = ImageAnalysis.Builder()
          .setResolutionSelector(
            ResolutionSelector.Builder()
              .setResolutionStrategy(
                ResolutionStrategy(Size(320, 240), ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER)
              )
              .build()
          )
          .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
          .setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_RGBA_8888)
          .build()
        analysis.setAnalyzer(analysisExecutor, ::analyze)

        val selector = if (facing == "front") CameraSelector.DEFAULT_FRONT_CAMERA else CameraSelector.DEFAULT_BACK_CAMERA

        p.unbindAll()
        val bound = p.bindToLifecycle(activity, selector, preview, capture, analysis)
        camera = bound
        bound.cameraInfo.cameraState.observe(activity) { state ->
          val err = state.error
          if (err != null) {
            onError(mapOf("message" to cameraErrorText(err.code)))
          } else if (state.type == CameraState.Type.OPEN) {
            onReady(mapOf("optics" to opticsSummary()))
          }
        }
      } catch (e: Exception) {
        onError(mapOf("message" to (e.message ?: "Camera failed to start")))
      }
    }, ContextCompat.getMainExecutor(context))
  }

  private fun analyze(image: ImageProxy) {
    image.use {
      val now = SystemClock.elapsedRealtime()
      if (now - lastPaletteAt < paletteIntervalMs) return
      lastPaletteAt = now

      val plane = it.planes[0]
      val buffer = plane.buffer
      val rowStride = plane.rowStride
      val pixelStride = plane.pixelStride
      val grid = 28
      val samples = IntArray(grid * grid)
      var n = 0
      // Skip a 10% border: edges are usually vignetted and not what you're framing.
      val x0 = (it.width * 0.1).toInt()
      val y0 = (it.height * 0.1).toInt()
      val w = it.width - 2 * x0
      val h = it.height - 2 * y0
      for (gy in 0 until grid) {
        val y = y0 + gy * h / grid
        for (gx in 0 until grid) {
          val x = x0 + gx * w / grid
          val o = y * rowStride + x * pixelStride
          if (o + 2 >= buffer.limit()) continue
          val r = buffer.get(o).toInt() and 0xFF
          val g = buffer.get(o + 1).toInt() and 0xFF
          val b = buffer.get(o + 2).toInt() and 0xFF
          samples[n++] = (r shl 16) or (g shl 8) or b
        }
      }
      val colors = palette.update(samples, n)
      if (colors.isNotEmpty()) {
        post { onPalette(mapOf("colors" to colors)) }
      }
    }
  }

  fun capture(cacheDir: File, promise: Promise) {
    val ic = imageCapture
    if (ic == null) {
      promise.reject("E_NOT_READY", "Viewfinder isn't ready yet", null)
      return
    }
    val file = File(cacheDir, "emulsion-${System.currentTimeMillis()}.jpg")
    val options = ImageCapture.OutputFileOptions.Builder(file).build()
    ic.takePicture(options, ContextCompat.getMainExecutor(context), object : ImageCapture.OnImageSavedCallback {
      override fun onImageSaved(output: ImageCapture.OutputFileResults) {
        val exif = runCatching { ExifInterface(file.absolutePath) }.getOrNull()
        val optics = opticsSummary().toMutableMap()
        exif?.getAttribute(ExifInterface.TAG_PHOTOGRAPHIC_SENSITIVITY)?.toIntOrNull()?.let { optics["iso"] = it }
        exif?.getAttributeDouble(ExifInterface.TAG_F_NUMBER, 0.0)?.takeIf { it > 0 }?.let { optics["aperture"] = it }
        val (w, h) = orientedSize(exif)
        promise.resolve(
          mapOf(
            "uri" to "file://${file.absolutePath}",
            "width" to w,
            "height" to h,
            "takenAt" to System.currentTimeMillis().toDouble(),
            "optics" to optics,
          )
        )
      }

      override fun onError(exception: ImageCaptureException) {
        promise.reject("E_CAPTURE", exception.message ?: "Capture failed", exception)
      }
    })
  }

  private fun cameraErrorText(code: Int) = when (code) {
    CameraState.ERROR_CAMERA_IN_USE, CameraState.ERROR_MAX_CAMERAS_IN_USE -> "Another app is using the camera"
    CameraState.ERROR_CAMERA_DISABLED -> "The camera is disabled on this device"
    CameraState.ERROR_DO_NOT_DISTURB_MODE_ENABLED -> "Turn off Do Not Disturb to use the camera"
    else -> "Camera error $code"
  }

  private fun orientedSize(exif: ExifInterface?): Pair<Int, Int> {
    val w = exif?.getAttributeInt(ExifInterface.TAG_IMAGE_WIDTH, 0) ?: 0
    val h = exif?.getAttributeInt(ExifInterface.TAG_IMAGE_LENGTH, 0) ?: 0
    val rotated = exif?.rotationDegrees == 90 || exif?.rotationDegrees == 270
    return if (rotated) h to w else w to h
  }

  /** Focal length as a 35mm equivalent (e.g. 26), plus the widest aperture. */
  @androidx.annotation.OptIn(ExperimentalCamera2Interop::class)
  private fun opticsSummary(): Map<String, Any> {
    val info = camera?.cameraInfo ?: return emptyMap()
    return try {
      val c2 = Camera2CameraInfo.from(info)
      val focal = c2.getCameraCharacteristic(CameraCharacteristics.LENS_INFO_AVAILABLE_FOCAL_LENGTHS)?.firstOrNull()
      val sensor = c2.getCameraCharacteristic(CameraCharacteristics.SENSOR_INFO_PHYSICAL_SIZE)
      val aperture = c2.getCameraCharacteristic(CameraCharacteristics.LENS_INFO_AVAILABLE_APERTURES)?.firstOrNull()
      val out = mutableMapOf<String, Any>()
      if (focal != null && sensor != null) {
        val diag = hypot(sensor.width.toDouble(), sensor.height.toDouble())
        out["focalLength35mm"] = (focal * 43.27 / diag).roundToInt()
      }
      if (aperture != null) out["aperture"] = aperture.toDouble()
      out
    } catch (e: Exception) {
      emptyMap()
    }
  }
}
