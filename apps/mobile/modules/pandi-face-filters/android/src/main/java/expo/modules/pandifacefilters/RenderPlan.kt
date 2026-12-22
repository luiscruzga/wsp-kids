package expo.modules.pandifacefilters

import org.json.JSONObject

/** Mirror of `RenderPlan` in recipe.ts (face units: 1 = face width). */
data class WarpPrim(val kind: Int, val at: String, val dx: Float, val dy: Float, val r: Float, val s: Float, val ax: Float, val ay: Float, val hz: Float)

data class StickerSpec(val e: String, val at: String, val dx: Float, val dy: Float, val s: Float, val r: Float, val anim: String)

data class Particles(val e: List<String>, val kind: String)

data class RenderPlan(val warp: List<WarpPrim>, val stickers: List<StickerSpec>, val color: String, val particles: Particles?) {
  val needsFace: Boolean get() = warp.isNotEmpty() || stickers.isNotEmpty() || particles?.kind == "orbita" || particles?.kind == "confeti"
  val isEmpty: Boolean get() = warp.isEmpty() && stickers.isEmpty() && particles == null && color == "none"

  companion object {
    fun parse(json: String): RenderPlan? =
      try {
        val o = JSONObject(json)
        val warp = mutableListOf<WarpPrim>()
        o.optJSONArray("warp")?.let { a ->
          for (i in 0 until minOf(a.length(), 8)) {
            val p = a.getJSONObject(i)
            val kind = when (p.optString("k")) { "swirl" -> 1; "wave" -> 2; else -> 0 }
            warp += WarpPrim(kind, p.optString("at", "cara"), f(p, "dx"), f(p, "dy"), f(p, "r", 0.5f), f(p, "s"), f(p, "ax", 1f), f(p, "ay", 1f), f(p, "hz"))
          }
        }
        val stickers = mutableListOf<StickerSpec>()
        o.optJSONArray("stickers")?.let { a ->
          for (i in 0 until minOf(a.length(), 10)) {
            val s = a.getJSONObject(i)
            stickers += StickerSpec(s.optString("e"), s.optString("at", "cara"), f(s, "dx"), f(s, "dy"), f(s, "s", 0.3f), f(s, "r"), s.optString("anim", "quieto"))
          }
        }
        val particles = o.optJSONObject("particles")?.let { p ->
          val list = mutableListOf<String>()
          p.optJSONArray("e")?.let { a -> for (i in 0 until minOf(a.length(), 3)) list += a.getString(i) }
          if (list.isEmpty()) null else Particles(list, p.optString("kind", "lluvia"))
        }
        RenderPlan(warp, stickers, o.optString("color", "none"), particles).takeIf { !it.isEmpty }
      } catch (_: Throwable) {
        null
      }

    private fun f(o: JSONObject, k: String, def: Float = 0f) = o.optDouble(k, def.toDouble()).toFloat()
  }
}
