package expo.modules.pandifacefilters

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import io.livekit.reactnative.webrtc.videoEffects.ProcessorProvider
import io.livekit.reactnative.webrtc.videoEffects.VideoFrameProcessor
import io.livekit.reactnative.webrtc.videoEffects.VideoFrameProcessorFactoryInterface

/**
 * Registers the "pandi-face" WebRTC frame processor and receives the filter RenderPlan from JS
 * (apps/mobile/src/features/call/filters/recipe.ts). JS attaches the processor to the camera track
 * with `mediaStreamTrack._setVideoEffects(['pandi-face'])`.
 */
class PandiFaceFiltersModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("PandiFaceFilters")

    OnCreate {
      ProcessorProvider.addProcessor(
        PROCESSOR_NAME,
        object : VideoFrameProcessorFactoryInterface {
          override fun build(): VideoFrameProcessor = FaceFilterProcessor()
        },
      )
    }

    Function("setPlan") { json: String? ->
      FilterState.plan = if (json.isNullOrEmpty()) null else RenderPlan.parse(json)
    }
  }

  companion object {
    const val PROCESSOR_NAME = "pandi-face"
  }
}

/** The plan every processor instance reads (one camera at a time). */
object FilterState {
  @Volatile
  var plan: RenderPlan? = null
}
