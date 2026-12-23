import AVFoundation
import Capacitor
import Foundation

/// アプリの中の VOICEVOX。声を作る(prepare)と鳴らす(play)を分け、鳴らしている間に次の声を作れるようにする。
/// 使う側は app/live-view-voicevox.js。
@objc(VoicevoxPlugin)
public class VoicevoxPlugin: CAPPlugin, CAPBridgedPlugin, AVAudioPlayerDelegate {
    public let identifier = "VoicevoxPlugin"
    public let jsName = "Voicevox"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "load", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "prepare", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "play", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "unload", returnType: CAPPluginReturnPromise)
    ]

    private static let clipsMax = 8
    /// 声を作る列。engine はここからだけ触る。
    private let queue = DispatchQueue(label: "voicevox", qos: .userInitiated)
    private var engine: VoicevoxEngine?

    // ここから下は main からだけ触る。
    private var clips: [(id: Int, player: AVAudioPlayer)] = []
    private var nextId = 1
    private var playing: (player: AVAudioPlayer, call: CAPPluginCall)?

    /// 電話や Siri に音を取られると、鳴り終わりの知らせが来ない。そこで終わりにして、読み上げを止めない。
    override public func load() {
        NotificationCenter.default.addObserver(
            self, selector: #selector(interrupted), name: AVAudioSession.interruptionNotification, object: nil)
    }

    @objc private func interrupted(_ note: Notification) {
        guard note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt == AVAudioSession.InterruptionType.began.rawValue else { return }
        DispatchQueue.main.async { self.finish() }
    }

    @objc func load(_ call: CAPPluginCall) {
        let threads = call.getInt("threads") ?? 2
        queue.async {
            let from = Date()
            do {
                if self.engine == nil { self.engine = try VoicevoxEngine(threads: threads) }
                call.resolve(["loadMs": Self.ms(since: from)])
            } catch {
                call.reject(error.localizedDescription)
            }
        }
    }

    @objc func prepare(_ call: CAPPluginCall) {
        let text = call.getString("text") ?? ""
        let styleId = UInt32(call.getInt("styleId") ?? 3)
        let speed = call.getDouble("speed") ?? 1
        let pitch = call.getDouble("pitch") ?? 0
        queue.async {
            guard let engine = self.engine else { return call.reject("not loaded") }
            let from = Date()
            do {
                let wav = try engine.synthesize(text: text, styleId: styleId, speed: speed, pitch: pitch)
                let synthMs = Self.ms(since: from)
                let player = try AVAudioPlayer(data: wav)
                DispatchQueue.main.async {
                    let id = self.nextId
                    self.nextId += 1
                    self.clips.append((id, player))
                    if self.clips.count > Self.clipsMax { self.clips.removeFirst() }
                    call.resolve(["id": id, "durationMs": Int(player.duration * 1000), "synthMs": synthMs])
                }
            } catch {
                call.reject(error.localizedDescription)
            }
        }
    }

    /// 鳴り終わったら resolve する。
    @objc func play(_ call: CAPPluginCall) {
        let id = call.getInt("id") ?? 0
        let volume = call.getFloat("volume") ?? 1
        DispatchQueue.main.async {
            guard let at = self.clips.firstIndex(where: { $0.id == id }) else { return call.reject("no clip") }
            let player = self.clips.remove(at: at).player
            self.finish()
            // mixWithOthers = 画面分割で見ている放送の音を止めない。
            try? AVAudioSession.sharedInstance().setCategory(.playback, options: [.mixWithOthers])
            try? AVAudioSession.sharedInstance().setActive(true)
            player.volume = volume
            player.delegate = self
            guard player.play() else { return call.reject("cannot play") }
            self.playing = (player, call)
        }
    }

    @objc func stop(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.finish()
            self.clips.removeAll()
            call.resolve()
        }
    }

    public func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
        DispatchQueue.main.async {
            if self.playing?.player === player { self.finish() }
        }
    }

    public func audioPlayerDecodeErrorDidOccur(_ player: AVAudioPlayer, error: Error?) {
        audioPlayerDidFinishPlaying(player, successfully: false)
    }

    /// 声を作るのをやめて、メモリを返す。
    @objc func unload(_ call: CAPPluginCall) {
        queue.async {
            self.engine = nil
            call.resolve()
        }
    }

    private func finish() {
        playing?.player.stop()
        playing?.call.resolve()
        playing = nil
    }

    private static func ms(since from: Date) -> Int { Int(Date().timeIntervalSince(from) * 1000) }
}
