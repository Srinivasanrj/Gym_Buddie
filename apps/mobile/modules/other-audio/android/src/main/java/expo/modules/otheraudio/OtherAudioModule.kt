package expo.modules.otheraudio

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.os.Build
import android.view.KeyEvent
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// Whether something is playing on this phone, and making it quieter while the buddy talks. It needs no permission and records nothing.
// The buddy's own voice counts as playing too, so that is only asked while the buddy is silent.
class OtherAudioModule : Module() {
  private var request: AudioFocusRequest? = null
  private val audio get() = appContext.reactContext?.getSystemService(Context.AUDIO_SERVICE) as? AudioManager

  private fun quieter(on: Boolean) {
    // Older phones keep their music as it is.
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    if (on && request == null) {
      val voice = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build()
      val wish = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK).setAudioAttributes(voice).setOnAudioFocusChangeListener { }.build()
      if (audio?.requestAudioFocus(wish) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED) request = wish
    } else if (!on) {
      request?.let { audio?.abandonAudioFocusRequest(it) }
      request = null
    }
  }

  override fun definition() = ModuleDefinition {
    Name("OtherAudio")

    Function("isPlaying") {
      return@Function audio?.isMusicActive ?: false
    }

    // The media button of a headset. The music app that is playing answers to it.
    Function("press") { key: String ->
      val code = when (key) {
        "next" -> KeyEvent.KEYCODE_MEDIA_NEXT
        "previous" -> KeyEvent.KEYCODE_MEDIA_PREVIOUS
        "play" -> KeyEvent.KEYCODE_MEDIA_PLAY
        "pause" -> KeyEvent.KEYCODE_MEDIA_PAUSE
        else -> return@Function false
      }
      val manager = audio ?: return@Function false
      manager.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, code))
      manager.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_UP, code))
      return@Function true
    }

    Function("quieter") { on: Boolean ->
      quieter(on)
    }

    OnDestroy {
      quieter(false)
    }
  }
}
