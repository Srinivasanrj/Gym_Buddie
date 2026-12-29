import AVFoundation
import ExpoModulesCore

// Whether another app is playing sound. It needs no permission and records nothing.
public class OtherAudioModule: Module {
  public func definition() -> ModuleDefinition {
    Name("OtherAudio")

    Function("isPlaying") { () -> Bool in
      return AVAudioSession.sharedInstance().isOtherAudioPlaying
    }
  }
}
