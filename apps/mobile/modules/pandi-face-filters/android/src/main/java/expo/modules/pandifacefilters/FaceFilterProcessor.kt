package expo.modules.pandifacefilters

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.ColorMatrix
import android.graphics.ColorMatrixColorFilter
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.RadialGradient
import android.graphics.Rect
import android.graphics.Shader
import android.os.SystemClock
import android.util.Log
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.face.Face
import com.google.mlkit.vision.face.FaceDetection
import com.google.mlkit.vision.face.FaceDetector
import com.google.mlkit.vision.face.FaceDetectorOptions
import com.google.mlkit.vision.face.FaceLandmark
import io.livekit.reactnative.webrtc.videoEffects.VideoFrameProcessor
import livekit.org.webrtc.JavaI420Buffer
import livekit.org.webrtc.SurfaceTextureHelper
import livekit.org.webrtc.VideoFrame
import java.util.concurrent.Executors
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt

/** Face geometry in pixels of the upright frame (same fields as FacePose in faces.web.ts). */
data class Pose(
  val roll: Float,
  val w: Float,
  val topX: Float, val topY: Float,
  val chinX: Float, val chinY: Float,
  val noseX: Float, val noseY: Float,
  val eyeLX: Float, val eyeLY: Float,
  val eyeRX: Float, val eyeRY: Float,
  val mouthX: Float, val mouthY: Float,
  val cheekLX: Float, val cheekLY: Float,
  val cheekRX: Float, val cheekRY: Float,
) {
  fun anchor(a: String): FloatArray =
    when (a) {
      "cabeza" -> floatArrayOf(topX, topY)
      "frente" -> floatArrayOf((topX + (eyeLX + eyeRX) / 2) / 2, (topY + (eyeLY + eyeRY) / 2) / 2)
      "ojo-izq" -> floatArrayOf(eyeLX, eyeLY)
      "ojo-der" -> floatArrayOf(eyeRX, eyeRY)
      "ojos" -> floatArrayOf((eyeLX + eyeRX) / 2, (eyeLY + eyeRY) / 2)
      "nariz" -> floatArrayOf(noseX, noseY)
      "boca" -> floatArrayOf(mouthX, mouthY)
      "mejilla-izq" -> floatArrayOf(cheekLX, cheekLY)
      "mejilla-der" -> floatArrayOf(cheekRX, cheekRY)
      "barbilla" -> floatArrayOf(chinX, chinY)
      else -> floatArrayOf((topX + chinX) / 2, (topY + chinY) / 2)
    }

  /** Anchor + (dx, dy) face units rotated with the head. */
  fun place(a: String, dx: Float, dy: Float): FloatArray {
    val o = anchor(a)
    val c = cos(roll)
    val s = sin(roll)
    return floatArrayOf(o[0] + (dx * c - dy * s) * w, o[1] + (dx * s + dy * c) * w)
  }

  fun lerp(n: Pose, k: Float): Pose {
    if (abs(w - n.w) > n.w * 0.5f || hypot(noseX - n.noseX, noseY - n.noseY) > n.w) return n
    fun l(a: Float, b: Float) = a + (b - a) * k
    return Pose(
      l(roll, n.roll), l(w, n.w), l(topX, n.topX), l(topY, n.topY), l(chinX, n.chinX), l(chinY, n.chinY), l(noseX, n.noseX), l(noseY, n.noseY),
      l(eyeLX, n.eyeLX), l(eyeLY, n.eyeLY), l(eyeRX, n.eyeRX), l(eyeRY, n.eyeRY), l(mouthX, n.mouthX), l(mouthY, n.mouthY),
      l(cheekLX, n.cheekLX), l(cheekLY, n.cheekLY), l(cheekRX, n.cheekRX), l(cheekRY, n.cheekRY),
    )
  }
}

/**
 * Draws a RenderPlan on each camera frame: deformation (bitmap mesh), color, emoji stickers and
 * particles. Frames are scaled to ≤ 640 px, turned upright and sent on as I420 with rotation 0.
 * Face detection runs asynchronously (~11 fps) and the last poses are reused in between.
 */
class FaceFilterProcessor : VideoFrameProcessor {
  private val detector: FaceDetector =
    FaceDetection.getClient(
      FaceDetectorOptions.Builder()
        .setPerformanceMode(FaceDetectorOptions.PERFORMANCE_MODE_FAST)
        .setLandmarkMode(FaceDetectorOptions.LANDMARK_MODE_ALL)
        .setMinFaceSize(0.12f)
        .build(),
    )
  private val executor = Executors.newSingleThreadExecutor()

  @Volatile private var poses: List<Pose> = emptyList()
  @Volatile private var inFlight = false
  private var lastDetect = 0L
  private var lastSeen = 0L

  private var src: Bitmap? = null
  private var up: Bitmap? = null
  private var out: Bitmap? = null
  private var tmp: Bitmap? = null
  private var det: Bitmap? = null
  private var argb = IntArray(0)
  private val paint = Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG)
  private val plain = Paint(Paint.FILTER_BITMAP_FLAG)
  private val emojiCache = HashMap<String, Bitmap>()
  private val start = SystemClock.elapsedRealtime()

  override fun process(frame: VideoFrame, textureHelper: SurfaceTextureHelper?): VideoFrame {
    val plan = FilterState.plan
    if (plan == null) {
      frame.retain()
      return frame
    }
    return try {
      render(frame, plan)
    } catch (t: Throwable) {
      Log.w(TAG, "frame skipped: ${t.message}")
      frame.retain()
      frame
    }
  }

  private fun render(frame: VideoFrame, plan: RenderPlan): VideoFrame {
    val buffer = frame.buffer
    val scale = min(1f, MAX_SIDE / max(buffer.width, buffer.height).toFloat())
    val sw = even(buffer.width * scale)
    val sh = even(buffer.height * scale)
    val scaled = buffer.cropAndScale(0, 0, buffer.width, buffer.height, sw, sh)
    val i420 = scaled.toI420()
    scaled.release()
    if (i420 == null) {
      frame.retain()
      return frame
    }
    try {
      val src = bitmap(this.src, sw, sh).also { this.src = it }
      i420ToBitmap(i420, src)
      // upright
      val rot = ((frame.rotation % 360) + 360) % 360
      val uw = if (rot == 90 || rot == 270) sh else sw
      val uh = if (rot == 90 || rot == 270) sw else sh
      val up = bitmap(this.up, uw, uh).also { this.up = it }
      Canvas(up).apply {
        val m = Matrix()
        m.postTranslate(-sw / 2f, -sh / 2f)
        m.postRotate(rot.toFloat())
        m.postTranslate(uw / 2f, uh / 2f)
        drawBitmap(src, m, plain)
      }

      val now = SystemClock.elapsedRealtime()
      if (plan.needsFace) detect(up, now)
      if (now - lastSeen > 1500) poses = emptyList()
      val t = (now - start) / 1000f
      val faces = poses

      val out = bitmap(this.out, uw, uh).also { this.out = it }
      val canvas = Canvas(out)
      paint.colorFilter = colorFilter(plan.color, t)
      if (plan.warp.isNotEmpty() && faces.isNotEmpty()) {
        canvas.drawBitmap(up, 0f, 0f, paint) // fills the borders the mesh may leave
        val (cols, rows, verts) = mesh(uw, uh, plan.warp, faces, t)
        canvas.drawBitmapMesh(up, cols, rows, verts, 0, null, 0, paint)
      } else {
        canvas.drawBitmap(up, 0f, 0f, paint)
      }
      paint.colorFilter = null
      postEffects(canvas, out, plan.color, uw, uh)

      for (f in faces) drawStickers(canvas, f, plan.stickers, t)
      plan.particles?.let { drawParticles(canvas, it, uw, uh, t, faces.firstOrNull()) }

      val outBuf = bitmapToI420(out)
      return VideoFrame(outBuf, 0, frame.timestampNs)
    } finally {
      i420.release()
    }
  }

  // ───────────────────────── detection ─────────────────────────

  private fun detect(up: Bitmap, now: Long) {
    if (inFlight || now - lastDetect < DETECT_EVERY_MS) return
    inFlight = true
    lastDetect = now
    val k = min(1f, DETECT_SIDE / max(up.width, up.height).toFloat())
    val dw = max(2, (up.width * k).roundToInt())
    val dh = max(2, (up.height * k).roundToInt())
    val det = bitmap(this.det, dw, dh).also { this.det = it }
    Canvas(det).drawBitmap(up, Rect(0, 0, up.width, up.height), Rect(0, 0, dw, dh), plain)
    val back = 1f / k
    detector
      .process(InputImage.fromBitmap(det, 0))
      .addOnSuccessListener(executor) { list ->
        val prev = poses
        val next = list.take(3).mapNotNull { poseOf(it, back) }.mapIndexed { i, p -> prev.getOrNull(i)?.lerp(p, 0.6f) ?: p }
        if (next.isNotEmpty()) lastSeen = SystemClock.elapsedRealtime()
        poses = next
        inFlight = false
      }
      .addOnFailureListener(executor) { inFlight = false }
  }

  private fun poseOf(f: Face, k: Float): Pose? {
    val b = f.boundingBox
    fun lm(type: Int) = f.getLandmark(type)?.position
    val le = lm(FaceLandmark.LEFT_EYE)
    val re = lm(FaceLandmark.RIGHT_EYE)
    val bw = b.width() * k
    val bh = b.height() * k
    val cx = b.exactCenterX() * k
    val cy = b.exactCenterY() * k
    // image-left / image-right eye
    var ex1 = (le?.x ?: (b.left + b.width() * 0.32f)) * k
    var ey1 = (le?.y ?: (b.top + b.height() * 0.4f)) * k
    var ex2 = (re?.x ?: (b.left + b.width() * 0.68f)) * k
    var ey2 = (re?.y ?: (b.top + b.height() * 0.4f)) * k
    if (ex1 > ex2) {
      ex1 = ex2.also { ex2 = ex1 }
      ey1 = ey2.also { ey2 = ey1 }
    }
    val roll = atan2(ey2 - ey1, ex2 - ex1)
    val ux = sin(roll)
    val uy = -cos(roll) // "up" in the face frame
    val nose = lm(FaceLandmark.NOSE_BASE)
    val ml = lm(FaceLandmark.MOUTH_LEFT)
    val mr = lm(FaceLandmark.MOUTH_RIGHT)
    val mb = lm(FaceLandmark.MOUTH_BOTTOM)
    val mouthX = if (ml != null && mr != null) (ml.x + mr.x) / 2 * k else cx - ux * bh * 0.22f
    val mouthY = if (ml != null && mr != null) ((ml.y + mr.y) / 2 * 0.7f + (mb?.y ?: ((ml.y + mr.y) / 2)) * 0.3f) * k else cy - uy * bh * 0.22f
    var c1 = lm(FaceLandmark.LEFT_CHEEK)
    var c2 = lm(FaceLandmark.RIGHT_CHEEK)
    if (c1 != null && c2 != null && c1.x > c2.x) c1 = c2.also { c2 = c1 }
    val w = max(8f, bw * 0.92f)
    return Pose(
      roll = roll,
      w = w,
      topX = cx + ux * bh * 0.55f, topY = cy + uy * bh * 0.55f,
      chinX = cx - ux * bh * 0.5f, chinY = cy - uy * bh * 0.5f,
      noseX = (nose?.x ?: b.exactCenterX()) * k, noseY = (nose?.y ?: (b.top + b.height() * 0.58f)) * k,
      eyeLX = ex1, eyeLY = ey1, eyeRX = ex2, eyeRY = ey2,
      mouthX = mouthX, mouthY = mouthY,
      cheekLX = (c1?.x ?: (b.left + b.width() * 0.25f)) * k, cheekLY = (c1?.y ?: (b.top + b.height() * 0.62f)) * k,
      cheekRX = (c2?.x ?: (b.left + b.width() * 0.75f)) * k, cheekRY = (c2?.y ?: (b.top + b.height() * 0.62f)) * k,
    )
  }

  // ───────────────────────── deformation ─────────────────────────

  private class Resolved(val kind: Int, val cx: Float, val cy: Float, val r: Float, val s: Float, val ax: Float, val ay: Float, val hz: Float, val cr: Float, val sr: Float)

  /** Bitmap mesh whose vertices approximate the forward map of the (inverse) warp field. */
  private fun mesh(w: Int, h: Int, prims: List<WarpPrim>, faces: List<Pose>, t: Float): Triple<Int, Int, FloatArray> {
    val res = ArrayList<Resolved>()
    for (f in faces) for (p in prims) {
      if (res.size >= 8) break
      val c = f.place(p.at, p.dx, p.dy)
      val amp = if (p.kind == 2) p.s * f.w else p.s
      res += Resolved(p.kind, c[0], c[1], max(4f, p.r * f.w), amp, p.ax, p.ay, p.hz, cos(f.roll), sin(f.roll))
    }
    val cols = 24
    val rows = max(8, (cols * h / w.toFloat()).roundToInt())
    val verts = FloatArray((cols + 1) * (rows + 1) * 2)
    var i = 0
    val q = FloatArray(2)
    for (y in 0..rows) {
      val gy = h * y / rows.toFloat()
      for (x in 0..cols) {
        val gx = w * x / cols.toFloat()
        inverse(gx, gy, res, t, q)
        verts[i++] = 2 * gx - q[0]
        verts[i++] = 2 * gy - q[1]
      }
    }
    return Triple(cols, rows, verts)
  }

  /** Same math as the WebGL shader in recipe-render.web.ts. */
  private fun inverse(px: Float, py: Float, prims: List<Resolved>, t: Float, out: FloatArray) {
    var x = px
    var y = py
    for (p in prims) {
      val dx = x - p.cx
      val dy = y - p.cy
      var fx = p.cr * dx + p.sr * dy
      var fy = -p.sr * dx + p.cr * dy
      val rho = sqrt(fx * fx + fy * fy) / p.r
      if (rho >= 1f) continue
      var wgt = 1f - rho * rho
      wgt *= wgt
      when (p.kind) {
        0 -> {
          fx *= 1f - p.s * p.ax * wgt
          fy *= 1f - p.s * p.ay * wgt
        }
        1 -> {
          val an = p.s * wgt
          val nx = cos(an) * fx - sin(an) * fy
          val ny = sin(an) * fx + cos(an) * fy
          fx = nx
          fy = ny
        }
        else -> fx += sin(t * p.hz + fy / p.r * 6f) * p.s * wgt
      }
      x = p.cx + p.cr * fx - p.sr * fy
      y = p.cy + p.sr * fx + p.cr * fy
    }
    out[0] = x
    out[1] = y
  }

  // ───────────────────────── color ─────────────────────────

  private fun colorFilter(id: String, t: Float): ColorMatrixColorFilter? {
    val m = ColorMatrix()
    when (id) {
      "bw" -> {
        m.setSaturation(0f)
        m.postConcat(contrast(1.15f))
      }
      "sepia" -> m.set(floatArrayOf(0.393f, 0.769f, 0.189f, 0f, 0f, 0.349f, 0.686f, 0.168f, 0f, 0f, 0.272f, 0.534f, 0.131f, 0f, 0f, 0f, 0f, 0f, 1f, 0f))
      "vintage" -> m.set(floatArrayOf(0.9f, 0.3f, 0.1f, 0f, 12f, 0.2f, 0.8f, 0.1f, 0f, 6f, 0.1f, 0.2f, 0.6f, 0f, 0f, 0f, 0f, 0f, 1f, 0f))
      "frio" -> m.set(floatArrayOf(0.85f, 0f, 0f, 0f, 0f, 0f, 0.97f, 0f, 0f, 4f, 0f, 0f, 1.15f, 0f, 18f, 0f, 0f, 0f, 1f, 0f))
      "calido" -> m.set(floatArrayOf(1.12f, 0f, 0f, 0f, 14f, 0f, 1.02f, 0f, 0f, 4f, 0f, 0f, 0.85f, 0f, 0f, 0f, 0f, 0f, 1f, 0f))
      "neon" -> {
        m.setSaturation(1.7f)
        m.postConcat(hue(t * 70f))
      }
      "locos" -> {
        m.setSaturation(2.2f)
        m.postConcat(hue(t * 90f))
        m.postConcat(contrast(1.2f))
      }
      "comic" -> {
        m.setSaturation(1.8f)
        m.postConcat(contrast(1.5f))
      }
      else -> return null
    }
    return ColorMatrixColorFilter(m)
  }

  private fun contrast(c: Float) = ColorMatrix(floatArrayOf(c, 0f, 0f, 0f, 128f * (1 - c), 0f, c, 0f, 0f, 128f * (1 - c), 0f, 0f, c, 0f, 128f * (1 - c), 0f, 0f, 0f, 1f, 0f))

  private fun hue(deg: Float): ColorMatrix {
    val a = Math.toRadians((deg % 360).toDouble())
    val c = cos(a).toFloat()
    val s = sin(a).toFloat()
    val lr = 0.213f
    val lg = 0.715f
    val lb = 0.072f
    return ColorMatrix(
      floatArrayOf(
        lr + c * (1 - lr) + s * (-lr), lg + c * (-lg) + s * (-lg), lb + c * (-lb) + s * (1 - lb), 0f, 0f,
        lr + c * (-lr) + s * 0.143f, lg + c * (1 - lg) + s * 0.140f, lb + c * (-lb) + s * (-0.283f), 0f, 0f,
        lr + c * (-lr) + s * (-(1 - lr)), lg + c * (-lg) + s * lg, lb + c * (1 - lb) + s * lb, 0f, 0f,
        0f, 0f, 0f, 1f, 0f,
      ),
    )
  }

  private fun postEffects(canvas: Canvas, out: Bitmap, id: String, w: Int, h: Int) {
    when (id) {
      "pixel" -> {
        val pw = max(16, w / 14)
        val ph = max(12, h / 14)
        val small = Bitmap.createScaledBitmap(out, pw, ph, true)
        val p = Paint() // no filtering: chunky pixels
        canvas.drawBitmap(small, Rect(0, 0, pw, ph), Rect(0, 0, w, h), p)
        small.recycle()
      }
      "espejo" -> {
        val copy = bitmap(tmp, w, h).also { tmp = it }
        Canvas(copy).drawBitmap(out, 0f, 0f, null)
        canvas.save()
        canvas.clipRect(w / 2, 0, w, h)
        canvas.scale(-1f, 1f, w / 2f, 0f)
        canvas.drawBitmap(copy, 0f, 0f, plain)
        canvas.restore()
      }
      "vintage" -> {
        val v = Paint()
        v.shader = RadialGradient(w / 2f, h / 2f, max(w, h) * 0.75f, intArrayOf(0x00000000, 0x996B4A33.toInt()), floatArrayOf(0.4f, 1f), Shader.TileMode.CLAMP)
        v.xfermode = PorterDuffXfermode(PorterDuff.Mode.SRC_OVER)
        canvas.drawRect(0f, 0f, w.toFloat(), h.toFloat(), v)
      }
    }
  }

  // ───────────────────────── stickers & particles ─────────────────────────

  private fun emoji(e: String): Bitmap =
    emojiCache.getOrPut(e) {
      val size = 128
      val b = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
      val p = Paint(Paint.ANTI_ALIAS_FLAG)
      p.textSize = 104f
      p.textAlign = Paint.Align.CENTER
      val fm = p.fontMetrics
      Canvas(b).drawText(e, size / 2f, size / 2f - (fm.ascent + fm.descent) / 2f, p)
      if (emojiCache.size > 64) emojiCache.clear()
      b
    }

  private fun glyph(canvas: Canvas, e: String, x: Float, y: Float, size: Float, rot: Float, alpha: Float = 1f) {
    if (size < 2f || e.isEmpty()) return
    val b = emoji(e)
    val m = Matrix()
    m.postTranslate(-b.width / 2f, -b.height / 2f)
    m.postScale(size / b.width, size / b.height)
    m.postRotate(Math.toDegrees(rot.toDouble()).toFloat())
    m.postTranslate(x, y)
    paint.alpha = (alpha.coerceIn(0f, 1f) * 255).roundToInt()
    canvas.drawBitmap(b, m, paint)
    paint.alpha = 255
  }

  private fun drawStickers(canvas: Canvas, f: Pose, stickers: List<StickerSpec>, t: Float) {
    stickers.forEachIndexed { i, s ->
      val ph = i * 0.9f
      var dy = 0f
      var rot = 0f
      var sc = 1f
      when (s.anim) {
        "salta" -> dy = -abs(sin(t * 4 + ph)) * 0.08f
        "gira" -> rot = t * 2.2f + ph
        "late" -> sc = 1 + 0.16f * sin(t * 6 + ph)
        "baila" -> rot = sin(t * 5 + ph) * 0.32f
      }
      val p = f.place(s.at, s.dx, s.dy + dy)
      glyph(canvas, s.e, p[0], p[1], s.s * f.w * sc, f.roll + Math.toRadians(s.r.toDouble()).toFloat() + rot)
    }
  }

  private fun frac(x: Float) = x - floor(x)

  /** Same formulas as particleAt() in recipe-render.web.ts. */
  private fun drawParticles(canvas: Canvas, pa: Particles, w: Int, h: Int, t: Float, f: Pose?) {
    val size = min(w, h) * 0.075f
    for (i in 0 until 14) {
      val e = pa.e[i % pa.e.size]
      when (pa.kind) {
        "lluvia" -> glyph(canvas, e, frac(i * 0.618f + 0.1f) * w, (frac(t * 0.22f + i * 0.37f) * 1.25f - 0.12f) * h, size, sin(t + i) * 0.5f)
        "burbujas" -> glyph(canvas, e, frac(i * 0.618f + 0.3f) * w + sin(t * 2 + i) * w * 0.025f, (1.12f - frac(t * 0.16f + i * 0.29f) * 1.25f) * h, size * (0.7f + 0.5f * frac(i * 0.37f)), 0f, 0.95f)
        "orbita" -> {
          if (i >= 6) return
          val c = f?.place("cabeza", 0f, -0.05f) ?: floatArrayOf(w / 2f, h * 0.25f)
          val rx = (f?.w ?: (w * 0.3f)) * 0.75f
          val a = t * 1.6f + (i * Math.PI.toFloat() * 2) / 6
          val depth = (sin(a) + 1) / 2
          glyph(canvas, e, c[0] + cos(a) * rx, c[1] + sin(a) * rx * 0.28f, size * (0.6f + 0.5f * depth), 0f, 0.55f + 0.45f * depth)
        }
        else -> {
          val ph = frac(t * 0.45f + i / 14f)
          val cx = f?.noseX ?: (w / 2f)
          val cy = f?.noseY ?: (h / 2f)
          val a = i * 2.4f
          val r = ph * max(w, h) * 0.6f
          glyph(canvas, e, cx + cos(a) * r, cy + sin(a) * r, size * (0.6f + ph * 0.6f), ph * 6, 1 - ph)
        }
      }
    }
  }

  // ───────────────────────── pixels ─────────────────────────

  private fun bitmap(cur: Bitmap?, w: Int, h: Int): Bitmap =
    if (cur != null && cur.width == w && cur.height == h && !cur.isRecycled) cur else {
      cur?.recycle()
      Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    }

  private fun i420ToBitmap(b: VideoFrame.I420Buffer, dst: Bitmap) {
    val w = b.width
    val h = b.height
    if (argb.size < w * h) argb = IntArray(w * h)
    val yP = b.dataY
    val uP = b.dataU
    val vP = b.dataV
    val ys = b.strideY
    val us = b.strideU
    val vs = b.strideV
    var o = 0
    for (y in 0 until h) {
      val yRow = y * ys
      val uRow = (y shr 1) * us
      val vRow = (y shr 1) * vs
      for (x in 0 until w) {
        val yy = (yP.get(yRow + x).toInt() and 0xff) - 16
        val u = (uP.get(uRow + (x shr 1)).toInt() and 0xff) - 128
        val v = (vP.get(vRow + (x shr 1)).toInt() and 0xff) - 128
        val c = 298 * max(0, yy)
        val r = clamp8((c + 409 * v + 128) shr 8)
        val g = clamp8((c - 100 * u - 208 * v + 128) shr 8)
        val bl = clamp8((c + 516 * u + 128) shr 8)
        argb[o++] = (0xff shl 24) or (r shl 16) or (g shl 8) or bl
      }
    }
    dst.setPixels(argb, 0, w, 0, 0, w, h)
  }

  private fun bitmapToI420(src: Bitmap): JavaI420Buffer {
    val w = src.width
    val h = src.height
    if (argb.size < w * h) argb = IntArray(w * h)
    src.getPixels(argb, 0, w, 0, 0, w, h)
    val buf = JavaI420Buffer.allocate(w, h)
    val yP = buf.dataY
    val uP = buf.dataU
    val vP = buf.dataV
    val ys = buf.strideY
    val us = buf.strideU
    val vs = buf.strideV
    for (y in 0 until h) {
      val row = y * w
      for (x in 0 until w) {
        val p = argb[row + x]
        val r = (p shr 16) and 0xff
        val g = (p shr 8) and 0xff
        val b = p and 0xff
        yP.put(y * ys + x, (((66 * r + 129 * g + 25 * b + 128) shr 8) + 16).toByte())
        if ((y and 1) == 0 && (x and 1) == 0) {
          // average the 2×2 block for chroma
          val p2 = argb[row + min(x + 1, w - 1)]
          val p3 = argb[min(y + 1, h - 1) * w + x]
          val p4 = argb[min(y + 1, h - 1) * w + min(x + 1, w - 1)]
          val ar = (r + ((p2 shr 16) and 0xff) + ((p3 shr 16) and 0xff) + ((p4 shr 16) and 0xff)) shr 2
          val ag = (g + ((p2 shr 8) and 0xff) + ((p3 shr 8) and 0xff) + ((p4 shr 8) and 0xff)) shr 2
          val ab = (b + (p2 and 0xff) + (p3 and 0xff) + (p4 and 0xff)) shr 2
          uP.put((y shr 1) * us + (x shr 1), (((-38 * ar - 74 * ag + 112 * ab + 128) shr 8) + 128).toByte())
          vP.put((y shr 1) * vs + (x shr 1), (((112 * ar - 94 * ag - 18 * ab + 128) shr 8) + 128).toByte())
        }
      }
    }
    return buf
  }

  private fun clamp8(v: Int) = if (v < 0) 0 else if (v > 255) 255 else v

  private fun even(v: Float) = max(2, (v.roundToInt() / 2) * 2)

  companion object {
    private const val TAG = "PandiFaceFilters"
    private const val MAX_SIDE = 640f
    private const val DETECT_SIDE = 480f
    private const val DETECT_EVERY_MS = 90L
  }
}
