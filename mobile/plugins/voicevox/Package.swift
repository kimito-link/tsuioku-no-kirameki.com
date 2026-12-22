// swift-tools-version: 5.9
import PackageDescription

// 名前は Capacitor が package.json の name から作る(tsuioku-voicevox → TsuiokuVoicevox)。
// VOICEVOX CORE は iOS 16.2 から。アプリの対象 OS は ios-appstore-release.yml が 16.2 にする
// (ここを上げると Capacitor の作る CapApp-SPM(iOS 15)から参照できない)。
let package = Package(
    name: "TsuiokuVoicevox",
    platforms: [.iOS(.v15)],
    products: [.library(name: "TsuiokuVoicevox", targets: ["VoicevoxPlugin"])],
    dependencies: [
        .package(url: "https://github.com/ionic-team/capacitor-swift-pm.git", from: "8.0.0")
    ],
    targets: [
        .target(
            name: "VoicevoxPlugin",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor-swift-pm"),
                .product(name: "Cordova", package: "capacitor-swift-pm"),
                "voicevox_core",
                "voicevox_onnxruntime"
            ],
            path: "ios/Sources/VoicevoxPlugin",
            resources: [.copy("Resources/voicevox")]),
        .testTarget(name: "VoicevoxPluginTests", dependencies: ["VoicevoxPlugin"], path: "ios/Tests/VoicevoxPluginTests"),
        .binaryTarget(name: "voicevox_core", path: "ios/Frameworks/voicevox_core.xcframework"),
        .binaryTarget(name: "voicevox_onnxruntime", path: "ios/Frameworks/voicevox_onnxruntime.xcframework")
    ]
)
