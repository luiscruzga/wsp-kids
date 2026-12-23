package expo.modules.pandisfx

import android.media.AudioAttributes
import android.media.SoundPool
import android.os.SystemClock
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Short game sounds with SoundPool: decoded once, kept in memory and mixed off the main thread.
 * `play` returns at once. (expo-audio needs one ExoPlayer per sound and every call waits for the main
 * thread, which froze the JS loop of the games for several frames on each hit.)
 */
class PandiSfxModule : Module() {
  private class Pending(val volume: Float, val rate: Float, val at: Long)

  private val lock = Any()
  private var pool: SoundPool? = null
  private val ids = HashMap<String, Int>()
  private val ready = HashSet<Int>()
  private val pending = HashMap<Int, Pending>()

  private fun ensurePool(): SoundPool = pool ?: SoundPool.Builder()
    .setMaxStreams(MAX_STREAMS)
    .setAudioAttributes(
      AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_GAME)
        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
        .build(),
    )
    .build()
    .also { created ->
      created.setOnLoadCompleteListener { p, id, status ->
        val wanted = synchronized(lock) {
          if (status == 0) ready.add(id)
          pending.remove(id)
        }
        // asked for while it was still decoding: play it only if it is not late
        if (status == 0 && wanted != null && SystemClock.uptimeMillis() - wanted.at < MAX_LATE_MS) {
          p.play(id, wanted.volume, wanted.volume, 1, 0, wanted.rate)
        }
      }
      pool = created
    }

  private fun playNow(name: String, volume: Float, rate: Float) {
    synchronized(lock) {
      val id = ids[name] ?: return
      if (ready.contains(id)) {
        pool?.play(id, volume, volume, 1, 0, rate)
      } else {
        pending[id] = Pending(volume, rate, SystemClock.uptimeMillis())
      }
    }
  }

  override fun definition() = ModuleDefinition {
    Name("PandiSfx")

    /** Decodes a WAV file (absolute path) in the background. */
    Function("load") { name: String, path: String ->
      synchronized(lock) {
        if (!ids.containsKey(name)) ids[name] = ensurePool().load(path, 1)
      }
    }

    Function("play") { name: String, volume: Float, rate: Float ->
      playNow(name, volume.coerceIn(0f, 1f), rate.coerceIn(0.5f, 2f))
    }

    OnDestroy {
      synchronized(lock) {
        pool?.release()
        pool = null
        ids.clear()
        ready.clear()
        pending.clear()
      }
    }
  }

  companion object {
    private const val MAX_STREAMS = 8
    private const val MAX_LATE_MS = 250L
  }
}
