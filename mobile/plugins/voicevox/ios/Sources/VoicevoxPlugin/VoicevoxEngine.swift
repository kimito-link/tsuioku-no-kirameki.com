import Foundation
import voicevox_core

/// VOICEVOX CORE の呼び出し。1本の列(VoicevoxPlugin の queue)からだけ使う。
final class VoicevoxEngine {
    struct Failure: LocalizedError {
        let errorDescription: String?
    }

    private let synthesizer: OpaquePointer

    init(threads: Int) throws {
        guard let root = Bundle.module.url(forResource: "voicevox", withExtension: nil) else {
            throw Failure(errorDescription: "voicevox resources not found")
        }
        var runtime: OpaquePointer?
        try Self.check(voicevox_onnxruntime_init_once(&runtime))

        var jtalk: OpaquePointer?
        try Self.check(voicevox_open_jtalk_rc_new(root.appendingPathComponent("dict").path, &jtalk))
        defer { voicevox_open_jtalk_rc_delete(jtalk) }

        var options = voicevox_make_default_initialize_options()
        options.acceleration_mode = 1 // CPU
        options.cpu_num_threads = UInt16(threads)
        var made: OpaquePointer?
        try Self.check(voicevox_synthesizer_new(runtime, jtalk, options, &made))
        guard let made else { throw Failure(errorDescription: "no synthesizer") }

        do {
            var model: OpaquePointer?
            try Self.check(voicevox_voice_model_file_open(root.appendingPathComponent("0.vvm").path, &model))
            defer { voicevox_voice_model_file_delete(model) }
            try Self.check(voicevox_synthesizer_load_voice_model(made, model, voicevox_make_default_load_voice_model_options()))
        } catch {
            voicevox_synthesizer_delete(made)
            throw error
        }
        synthesizer = made
    }

    deinit { voicevox_synthesizer_delete(synthesizer) }

    /// 文字から WAV を作る。speed・pitch は VOICEVOX の話速と音高。
    func synthesize(text: String, styleId: UInt32, speed: Double, pitch: Double) throws -> Data {
        var json: UnsafeMutablePointer<CChar>?
        try Self.check(voicevox_synthesizer_create_audio_query(synthesizer, text, styleId, &json))
        guard let json else { throw Failure(errorDescription: "no audio query") }
        defer { voicevox_string_free(json) }

        guard var query = try JSONSerialization.jsonObject(with: Data(bytes: json, count: strlen(json))) as? [String: Any] else {
            throw Failure(errorDescription: "bad audio query")
        }
        query["speedScale"] = speed
        query["pitchScale"] = pitch
        let edited = String(decoding: try JSONSerialization.data(withJSONObject: query), as: UTF8.self)

        var length: UInt = 0
        var wav: UnsafeMutablePointer<UInt8>?
        try Self.check(voicevox_synthesizer_synthesis(
            synthesizer, edited, styleId, voicevox_make_default_synthesis_options(), &length, &wav))
        guard let wav else { throw Failure(errorDescription: "no wav") }
        defer { voicevox_bytes_free(wav) }
        return Data(bytes: wav, count: Int(length))
    }

    /// code は VoicevoxResultCode。ヘッダーに同じ名前の enum と typedef があり、Swift からは名指しできない。
    private static func check(_ code: Int32) throws {
        guard code != 0 else { return }
        throw Failure(errorDescription: String(cString: voicevox_error_result_to_message(code)))
    }
}
