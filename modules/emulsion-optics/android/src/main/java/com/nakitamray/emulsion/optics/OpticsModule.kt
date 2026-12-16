package com.nakitamray.emulsion.optics

import android.Manifest
import expo.modules.interfaces.permissions.Permissions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

class OpticsModule : Module() {
  private val cutter by lazy {
    SubjectCutter(appContext.reactContext ?: throw Exceptions.ReactContextLost())
  }

  private val outDir: File
    get() = File(appContext.cacheDirectory, "emulsion").apply { mkdirs() }

  override fun definition() = ModuleDefinition {
    Name("EmulsionOptics")

    AsyncFunction("requestCameraPermission") { promise: Promise ->
      Permissions.askForPermissionsWithPermissionsManager(appContext.permissions, promise, Manifest.permission.CAMERA)
    }

    AsyncFunction("getCameraPermission") { promise: Promise ->
      Permissions.getPermissionsWithPermissionsManager(appContext.permissions, promise, Manifest.permission.CAMERA)
    }

    AsyncFunction("cutSubject") { uri: String, maxEdge: Int?, promise: Promise ->
      cutter.cut(
        uri,
        maxEdge ?: 1280,
        outDir,
        onDone = { r ->
          promise.resolve(
            mapOf(
              "cutoutUri" to r.cutoutUri,
              "frameUri" to r.frameUri,
              "width" to r.width,
              "height" to r.height,
              "coverage" to r.coverage,
              "note" to r.note,
              "box" to r.box?.let { b -> mapOf("x" to b[0], "y" to b[1], "width" to b[2], "height" to b[3]) },
            )
          )
        },
        onError = { e -> promise.reject("E_SEGMENT", e.message ?: "Subject segmentation failed", e) },
      )
    }

    View(ViewfinderView::class) {
      Events("onReady", "onPalette", "onError")

      Prop("facing") { view: ViewfinderView, facing: String? ->
        view.facing = facing ?: "back"
      }

      Prop("active") { view: ViewfinderView, active: Boolean? ->
        view.active = active ?: true
      }

      Prop("paletteIntervalMs") { view: ViewfinderView, ms: Int? ->
        view.paletteIntervalMs = (ms ?: 160).toLong()
      }

      AsyncFunction("capture") { view: ViewfinderView, promise: Promise ->
        view.capture(outDir, promise)
      }
    }
  }
}
