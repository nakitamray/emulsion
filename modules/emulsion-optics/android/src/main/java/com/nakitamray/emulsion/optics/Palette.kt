package com.nakitamray.emulsion.optics

import kotlin.math.abs
import kotlin.math.cbrt
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt

/**
 * Native twin of src/color/swatch.ts, tuned for the live viewfinder barometer.
 *
 * It runs on every analysed camera frame (~6 per second) so it works on a tiny
 * grid of samples and warm-starts from the previous frame's centroids. Warm
 * starting is what keeps the four stripes from jumping around while you pan.
 */
class Palette(private val k: Int = 4) {
  private var centroids: Array<DoubleArray>? = null

  fun reset() {
    centroids = null
  }

  /** [rgb] is packed 0xRRGGBB ints. Returns k hex strings, dominant first. */
  fun update(rgb: IntArray, count: Int): List<String> {
    if (count == 0) return emptyList()

    val labs = Array(count) { rgbToLab(rgb[it]) }
    val weights = DoubleArray(count) { weight(labs[it]) }

    var cs = centroids ?: seed(labs, weights)
    val assign = IntArray(count)
    val mass = DoubleArray(k)

    repeat(if (centroids == null) 8 else 3) {
      for (i in 0 until count) {
        var best = 0
        var bestD = Double.MAX_VALUE
        for (c in 0 until k) {
          val d = dist2(labs[i], cs[c])
          if (d < bestD) {
            bestD = d
            best = c
          }
        }
        assign[i] = best
      }
      val sums = Array(k) { DoubleArray(3) }
      mass.fill(0.0)
      for (i in 0 until count) {
        val c = assign[i]
        val w = weights[i]
        sums[c][0] += labs[i][0] * w
        sums[c][1] += labs[i][1] * w
        sums[c][2] += labs[i][2] * w
        mass[c] += w
      }
      cs = Array(k) { c ->
        if (mass[c] > 0) doubleArrayOf(sums[c][0] / mass[c], sums[c][1] / mass[c], sums[c][2] / mass[c]) else cs[c]
      }
    }

    // Light temporal smoothing on top of the warm start.
    val prev = centroids
    if (prev != null) {
      cs = Array(k) { c -> DoubleArray(3) { j -> prev[c][j] * 0.35 + cs[c][j] * 0.65 } }
    }
    centroids = cs

    return (0 until k).sortedByDescending { mass[it] }.map { labToHex(cs[it]) }
  }

  private fun seed(labs: Array<DoubleArray>, weights: DoubleArray): Array<DoubleArray> {
    // Deterministic farthest-point seeding starting from the heaviest sample.
    var first = 0
    for (i in weights.indices) if (weights[i] > weights[first]) first = i
    val chosen = mutableListOf(labs[first])
    val d = DoubleArray(labs.size) { dist2(labs[it], labs[first]) }
    while (chosen.size < k) {
      var far = 0
      for (i in labs.indices) if (d[i] * weights[i] > d[far] * weights[far]) far = i
      chosen += labs[far]
      for (i in labs.indices) d[i] = min(d[i], dist2(labs[i], labs[far]))
    }
    return chosen.map { it.copyOf() }.toTypedArray()
  }

  companion object {
    private const val EPS = 216.0 / 24389.0
    private const val KAPPA = 24389.0 / 27.0

    fun weight(lab: DoubleArray): Double {
      val midtone = max(0.15, 1 - abs(lab[0] - 55) / 70)
      val sat = 0.35 + min(1.0, hypot(lab[1], lab[2]) / 55)
      return midtone * sat
    }

    private fun dist2(p: DoubleArray, q: DoubleArray): Double {
      val a = p[0] - q[0]
      val b = p[1] - q[1]
      val c = p[2] - q[2]
      return a * a + b * b + c * c
    }

    private fun lin(c: Int): Double {
      val v = c / 255.0
      return if (v <= 0.04045) v / 12.92 else ((v + 0.055) / 1.055).pow(2.4)
    }

    private fun f(t: Double) = if (t > EPS) cbrt(t) else (KAPPA * t + 16) / 116

    fun rgbToLab(rgb: Int): DoubleArray {
      val r = lin((rgb shr 16) and 0xFF)
      val g = lin((rgb shr 8) and 0xFF)
      val b = lin(rgb and 0xFF)
      val x = (r * 0.4124564 + g * 0.3575761 + b * 0.1804375) / 0.95047
      val y = r * 0.2126729 + g * 0.7151522 + b * 0.072175
      val z = (r * 0.0193339 + g * 0.119192 + b * 0.9503041) / 1.08883
      val fx = f(x)
      val fy = f(y)
      val fz = f(z)
      return doubleArrayOf(116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz))
    }

    fun labToHex(lab: DoubleArray): String {
      val fy = (lab[0] + 16) / 116
      val fx = fy + lab[1] / 500
      val fz = fy - lab[2] / 200
      fun inv(t: Double): Double {
        val t3 = t * t * t
        return if (t3 > EPS) t3 else (116 * t - 16) / KAPPA
      }
      val x = inv(fx) * 0.95047
      val y = inv(fy)
      val z = inv(fz) * 1.08883
      fun gamma(v: Double): Int {
        val c = if (v <= 0.0031308) v * 12.92 else 1.055 * v.pow(1 / 2.4) - 0.055
        return (min(1.0, max(0.0, c)) * 255).roundToInt()
      }
      val r = gamma(x * 3.2404542 + y * -1.5371385 + z * -0.4985314)
      val g = gamma(x * -0.969266 + y * 1.8760108 + z * 0.041556)
      val b = gamma(x * 0.0556434 + y * -0.2040259 + z * 1.0572252)
      return String.format("#%02X%02X%02X", r, g, b)
    }
  }
}
