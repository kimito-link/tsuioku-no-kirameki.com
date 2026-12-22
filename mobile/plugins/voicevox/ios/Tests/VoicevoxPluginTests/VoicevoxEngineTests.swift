import AVFoundation
import XCTest
@testable import VoicevoxPlugin

final class VoicevoxEngineTests: XCTestCase {
    /// 使う3人の声が、無音でない WAV になる。
    func testThreeCharactersSpeak() throws {
        let engine = try VoicevoxEngine(threads: 2)
        for styleId: UInt32 in [2, 3, 8] {
            let from = Date()
            let wav = try engine.synthesize(text: "今日の配信も楽しみにしてました", styleId: styleId, speed: 1.1, pitch: 0.06)
            let seconds = Date().timeIntervalSince(from)
            let duration = try AVAudioPlayer(data: wav).duration
            print("style \(styleId): \(duration)s of voice in \(seconds)s")
            XCTAssertGreaterThan(duration, 1)
            let peak = wav.dropFirst(44).withUnsafeBytes { raw in
                stride(from: 0, to: raw.count - 1, by: 2).map { abs(Int(raw.loadUnaligned(fromByteOffset: $0, as: Int16.self))) }.max() ?? 0
            }
            XCTAssertGreaterThan(peak, 1000)
        }
    }
}
