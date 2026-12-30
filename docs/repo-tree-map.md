# リポジトリ ディレクトリマップ（自動生成）

> `scripts/repo-tree-map.mjs` が git 追跡ファイルから自動生成。**手で編集しない**（再生成で上書き）。
> 役割の一言説明は同スクリプトの `ROLES` 辞書が正本。**未記入**のディレクトリは下に ⚠️ で出るので `ROLES` に1行足す。
> 下にマインドマップ（GitHub で図として表示）→ ディレクトリ一覧 → 機能逆引き索引 の順。
> **全部の地図への入口: [MAP.md](MAP.md)** ／ 視覚ビュー: [repo-tree-map.html](repo-tree-map.html) ／ 機能依存図: [feature-map/index.md](feature-map/index.md) ／ 配置ルール正本: [AGENTS.md](../AGENTS.md) §4。

ルート直下の設定ファイル: 60 件（package.json / *.config.js / AGENTS.md 等）

## マインドマップ（自動生成・GitHub で図として表示）

> `ROLES` / `FEATURES` 辞書から自動生成。辞書を更新すれば図も自動更新。

### ディレクトリツリー（場所 → 役割）

```mermaid
graph LR
  ROOT["リポジトリ"]
  ROOT --> d0[".codex/ 〔Codex/エージェント〕"]
  d0 --> d0_0["agents/ 〔Codex/エージェント〕"]
  ROOT --> d1[".codex-osint/ 〔OSINT/調査〕"]
  ROOT --> d2[".cross-review/"]
  ROOT --> d3[".pending-changelog/ 〔リリース/変更履歴〕"]
  ROOT --> d4["_docs/ 〔横断/KB〕"]
  ROOT --> d5["api/ 〔API〕"]
  ROOT --> d6["app/ 〔Web版〕"]
  d6 --> d6_0["audio-test/ 〔Web版〕"]
  d6 --> d6_1["demo/ 〔Web版/デモ〕"]
  d6 --> d6_2["dist/ 〔ビルド成果物〕"]
  d6 --> d6_3["images/ 〔Web版/画像〕"]
  ROOT --> d7["council/ 〔会議/設計〕"]
  d7 --> d7_0["auto/ 〔会議/自動生成〕"]
  ROOT --> d8["council-scout/ 〔会議/調査〕"]
  d8 --> d8_0["briefs/ 〔会議/原稿〕"]
  ROOT --> d9["docs/ 〔設計/レポート〕"]
  d9 --> d9_0["archive/"]
  d9 --> d9_1["article-assets/ 〔記事/画像〕"]
  d9 --> d9_2["article-drafts/ 〔記事/下書き〕"]
  d9 --> d9_3["feature-map/ 〔依存図/自動生成〕"]
  d9 --> d9_4["handoff/ 〔引継ぎ/設計〕"]
  d9 --> d9_5["marketing/ 〔マーケ/原稿〕"]
  d9 --> d9_6["patent-unique-voice-reading-filing-final/ 〔特許/履歴〕"]
  d9 --> d9_7["policies/ 〔方針〕"]
  d9 --> d9_8["releases/ 〔リリース〕"]
  d9 --> d9_9["research/ 〔調査/レポート〕"]
  d9 --> d9_10["workflows/ 〔ワークフロー〕"]
  ROOT --> d10["eval/ 〔評価/テスト〕"]
  d10 --> d10_0["comment-emotion/ 〔評価/感情/テスト〕"]
  ROOT --> d11["extension/ 〔配布/manifest〕"]
  d11 --> d11_0["data/ 〔データ/応援〕"]
  d11 --> d11_1["dist/ 〔ビルド成果物〕"]
  d11 --> d11_2["images/ 〔画像〕"]
  d11 --> d11_3["sound/ 〔音声〕"]
  ROOT --> d12["extension-youtube/ 〔YouTube/試作/記録/読み上げ〕"]
  d12 --> d12_0["data/ 〔データ/応援〕"]
  d12 --> d12_1["dist/ 〔ビルド成果物〕"]
  d12 --> d12_2["images/ 〔YouTube/画像〕"]
  d12 --> d12_3["sound/ 〔音声〕"]
  d12 --> d12_4["src/ 〔YouTube/entry/記録〕"]
  ROOT --> d13["memory/ 〔メモリ/知見〕"]
  d13 --> d13_0["archive/ 〔メモリ/履歴〕"]
  d13 --> d13_1["avatar-parts/ 〔アバター/画像〕"]
  ROOT --> d14["mobile/ 〔iOS〕"]
  d14 --> d14_0["assets/ 〔iOS/画像〕"]
  d14 --> d14_1["release-notes/ 〔iOS/ストア〕"]
  d14 --> d14_2["scripts/ 〔iOS/ストア〕"]
  d14 --> d14_3["store-assets/ 〔iOS/ストア〕"]
  ROOT --> d15["native/ 〔音声/ローカル〕"]
  d15 --> d15_0["voice-bridge/ 〔読み上げ/Native Messaging/検証〕"]
  ROOT --> d16["scripts/ 〔ビルド/自動生成〕"]
  d16 --> d16_0["audit/ 〔監査/CSS/会場〕"]
  d16 --> d16_1["lib/ 〔ビルド/共有〕"]
  d16 --> d16_2["perf-ab/ 〔性能/計測〕"]
  d16 --> d16_3["xserver/ 〔デプロイ/webhook〕"]
  ROOT --> d17["sound-src/ 〔音声/素材〕"]
  d17 --> d17_0["soundeffect-lab/ 〔音声/素材〕"]
  ROOT --> d18["src/ 〔ソース〕"]
  d18 --> d18_0["data/ 〔コメント/取得〕"]
  d18 --> d18_1["domain/ 〔応援/集約/識別子〕"]
  d18 --> d18_2["extension/ 〔entry/記録/会場/応援〕"]
  d18 --> d18_3["fixtures/ 〔テスト〕"]
  d18 --> d18_4["images/ 〔画像〕"]
  d18 --> d18_5["lib/ 〔色/速度/コメント/レポート/純粋関数〕"]
  d18 --> d18_6["server/ 〔API/公開/ランキング〕"]
  d18 --> d18_7["shared/ 〔共有/アバター〕"]
  d18 --> d18_8["sound/ 〔音声〕"]
  ROOT --> d19["tests/ 〔テスト〕"]
  d19 --> d19_0["contract/ 〔テスト/契約〕"]
  d19 --> d19_1["e2e/ 〔テスト/E2E/描画〕"]
  d19 --> d19_2["helpers/ 〔テスト/共有〕"]
  d19 --> d19_3["setup/"]
  ROOT --> d20["tools/ 〔ツール〕"]
  d20 --> d20_0["mcp-nicolive/ 〔MCP/診断〕"]
  ROOT --> d21["tsuioku-no-kirameki/ 〔LP/公開〕"]
  d21 --> d21_0["articles/ 〔記事/公開〕"]
  d21 --> d21_1["assets/ 〔LP/共有〕"]
  d21 --> d21_2["images/ 〔画像〕"]
  d21 --> d21_3["live/ 〔LP/公開/ランキング〕"]
  d21 --> d21_4["sound/ 〔音声/公開〕"]
  ROOT --> d22["workers/"]
  d22 --> d22_0["og-image/"]
```

### 機能逆引き（機能 → 担当ファイル）

```mermaid
graph LR
  HUB["機能"]
  HUB --> f0["「シェア」のカード画像"]
  f0 --> f0_0["lib/share/shareCardModel.js"]
  f0 --> f0_1["lib/share/shareCardDraw.js"]
  f0 --> f0_2["extension/popup/wireShareCard.js"]
  f0 --> f0_3["e2e/share-card.spec.js"]
  HUB --> f1["CIで絶対パスの新規混入を防ぐ"]
  f1 --> f1_0["check-absolute-paths.mjs"]
  f1 --> f1_1["lib/absolute-path-policy.mjs"]
  f1 --> f1_2[""]
  f1 --> f1_3["workflows/ci.yml"]
  HUB --> f2["既知のE2Eフレークだけを再実行する"]
  f2 --> f2_0["e2e/known-flakes.json"]
  f2 --> f2_1["lib/e2e-flake-policy.mjs"]
  f2 --> f2_2[""]
  HUB --> f3["任意のローカル音声補助"]
  f3 --> f3_0["lib/voiceNativeProtocol.js"]
  f3 --> f3_1["lib/voiceNativeBroker.js"]
  f3 --> f3_2["lib/voiceNativeClient.js"]
  f3 --> f3_3["extension/native-voice-sw-entry.js"]
  f3 --> f3_4["extension/popup/wireVoiceNativeToggle.js"]
  f3 --> f3_5["voice-bridge/VoiceBridge.cs"]
  HUB --> f4["Twitch の配信を記録(本体に同梱)"]
  f4 --> f4_0["src/tw-content-entry.js"]
  f4 --> f4_1["lib/twitch/twIrcParse.js"]
  f4 --> f4_2["lib/twitch/twStreamKey.js"]
  f4 --> f4_3["lib/twitch/twGql.js"]
  f4 --> f4_4["src/ytNicoShim.js"]
  f4 --> f4_5["e2e/twitch-recording.spec.js"]
  f4 --> f4_6["twitch-support-PLAN.md"]
  HUB --> f5["Kick の配信を記録(本体に同梱)"]
  f5 --> f5_0["src/kick-content-entry.js"]
  f5 --> f5_1["lib/kick/kickChatParse.js"]
  f5 --> f5_2["lib/kick/kickApi.js"]
  f5 --> f5_3["lib/kick/kickRealtime.js"]
  f5 --> f5_4["lib/platform/streamPlatform.js"]
  f5 --> f5_5["e2e/kick-recording.spec.js"]
  f5 --> f5_6["kick-support-PLAN.md"]
  HUB --> f6["ふわっちの配信を記録(本体に同梱・試作)"]
  f6 --> f6_0["src/ww-content-entry.js"]
  f6 --> f6_1["lib/whowatch/wwParse.js"]
  f6 --> f6_2["lib/platform/streamPlatform.js"]
  f6 --> f6_3["e2e/whowatch-recording.spec.js"]
  f6 --> f6_4["whowatch-support-PLAN.md"]
  HUB --> f7["SHOWROOM の配信を記録(本体に同梱)"]
  f7 --> f7_0["src/sr-content-entry.js"]
  f7 --> f7_1["lib/showroom/srParse.js"]
  f7 --> f7_2["lib/platform/streamPlatform.js"]
  f7 --> f7_3["e2e/showroom-recording.spec.js"]
  f7 --> f7_4["showroom-support-PLAN.md"]
  HUB --> f8["ミクチャの配信を記録(本体に同梱)"]
  f8 --> f8_0["src/mx-content-entry.js"]
  f8 --> f8_1["lib/mixch/mxParse.js"]
  f8 --> f8_2["lib/platform/streamPlatform.js"]
  f8 --> f8_3["e2e/mixch-recording.spec.js"]
  f8 --> f8_4["mixch-support-PLAN.md"]
  HUB --> f9["TikTok LIVE の配信を記録(本体に同梱)"]
  f9 --> f9_0["src/tt-main-entry.js"]
  f9 --> f9_1["src/tt-content-entry.js"]
  f9 --> f9_2["lib/tiktok/ttParse.js"]
  f9 --> f9_3["lib/tiktok/ttProto.js"]
  f9 --> f9_4["lib/platform/streamPlatform.js"]
  f9 --> f9_5["e2e/tiktok-recording.spec.js"]
  f9 --> f9_6["tiktok-support-PLAN.md"]
  HUB --> f10["ツイキャスの配信を記録(本体に同梱)"]
  f10 --> f10_0["src/tc-content-entry.js"]
  f10 --> f10_1["lib/twitcasting/tcParse.js"]
  f10 --> f10_2["lib/twitcasting/tcPageInfo.js"]
  f10 --> f10_3["lib/platform/streamPlatform.js"]
  f10 --> f10_4["e2e/twitcasting-recording.spec.js"]
  f10 --> f10_5["twitcasting-support-PLAN.md"]
  HUB --> f11["Instagram の投稿・リールのコメント"]
  f11 --> f11_0["src/ig-main-entry.js"]
  f11 --> f11_1["extension/igPostFeed.js"]
  f11 --> f11_2["lib/instagram/igParse.js"]
  f11 --> f11_3["extension/vod-video-watch-entry.js"]
  f11 --> f11_4["e2e/instagram-post.spec.js"]
  HUB --> f12["ABEMA の配信を記録(本体に同梱)"]
  f12 --> f12_0["src/ab-main-entry.js"]
  f12 --> f12_1["src/ab-content-entry.js"]
  f12 --> f12_2["lib/abema/abParse.js"]
  f12 --> f12_3["lib/abema/abParse.test.js"]
  f12 --> f12_4["lib/abema/abCommentPanel.js"]
  f12 --> f12_5["lib/abema/abCommentPanel.test.js"]
  f12 --> f12_6["lib/platform/streamPlatform.js"]
  HUB --> f13["配信ごとの数字(会場と横の欄)"]
  f13 --> f13_0["lib/platform/platformMetrics.js"]
  f13 --> f13_1["lib/platform/platformMetricChrome.js"]
  f13 --> f13_2["lib/venueStatStrip.js"]
  f13 --> f13_3["src/ytNicoShim.js"]
  HUB --> f14["横の欄の配信選び(YouTube 系)"]
  f14 --> f14_0["extension/sidepanel-iframe-boot-entry.js"]
  f14 --> f14_1["lib/youtube/ytPanelRoute.js"]
  f14 --> f14_2["src/pfLastStreamUrl.js"]
  f14 --> f14_3["src/ytNicoShim.js"]
  f14 --> f14_4["lib/youtube/ytPanelStreamDiag.js"]
  f14 --> f14_5["e2e/sidepanel-stream-follow.spec.js"]
  f14 --> f14_6["panel-stream-selection-SPEC.md"]
  HUB --> f15["コメント送信(確認/プロファイル)"]
  f15 --> f15_0["lib/commentSubmitConfirm.js"]
  f15 --> f15_1["lib/commentSubmitProfiling.js"]
  HUB --> f16["popup スクロール(要素を見せる)"]
  f16 --> f16_0["lib/nlMainScrollReveal.js"]
  HUB --> f17["会場ドラッグスクロール(パン)"]
  f17 --> f17_0["lib/venueDragScroll.js"]
  HUB --> f18["コメント収穫(DOM 観測)"]
  f18 --> f18_0["lib/commentHarvest.js"]
  f18 --> f18_1["lib/nicoliveDom.js"]
  HUB --> f19["過去ログ取得(バックフィル巡回)"]
  f19 --> f19_0["lib/ndgrBackfillCrawl.js"]
  f19 --> f19_1["lib/ndgrViewBasePick.js"]
  HUB --> f20["コメント重複除去(NDGR)"]
  f20 --> f20_0["lib/ndgrMessageDedupe.js"]
  HUB --> f21["応援レーン集約(誰が候補か)"]
  f21 --> f21_0["lib/userLaneCandidatesFromStorage.js"]
  HUB --> f22["人物タイル描画(丸サムネ)"]
  f22 --> f22_0["lib/personTileDom.js"]
  HUB --> f23["応援レーンタイル→発言一覧(comeview 詳細)"]
  f23 --> f23_0["lib/comeviewUserDetailLink.js"]
  f23 --> f23_1["extension/popup/wireLaneUserDetailOpen.js"]
  f23 --> f23_2["extension/comeview-entry.js"]
  HUB --> f24["会場の席割り"]
  f24 --> f24_0["lib/venueSeats.js"]
  HUB --> f25["背景群衆(来場者数の表現)"]
  f25 --> f25_0["lib/crowdRasterizer.js"]
  HUB --> f26["新しい版の案内(右上の赤い数字)"]
  f26 --> f26_0["extension/updateBadge.js"]
  f26 --> f26_1["extension/storeUpdateReady.js"]
  f26 --> f26_2["lib/updateReady.js"]
  HUB --> f27["読み上げのミュートとマイクの音声入力"]
  f27 --> f27_0["extension/soundHush.js"]
  f27 --> f27_1["extension/muteButton.js"]
  f27 --> f27_2["extension/voiceInputButton.js"]
  f27 --> f27_3["extension/voiceInputSession.js"]
  f27 --> f27_4["extension/voiceInputRemote.js"]
  f27 --> f27_5["extension/voice-input-entry.js"]
  HUB --> f28["読み上げ(再生/キュー/年齢ゲート)"]
  f28 --> f28_0["lib/voicePlayer.js"]
  f28 --> f28_1["lib/voiceReadQueue.js"]
  f28 --> f28_2["lib/voiceAgeGate.js"]
  HUB --> f29["会場読み上げ診断(遅延の切り分け)"]
  f29 --> f29_0["lib/voiceDiag.js"]
  f29 --> f29_1["lib/voiceDiagKey.js"]
  f29 --> f29_2["extension/comeview-entry.js"]
  f29 --> f29_3["extension/status-entry.js"]
  HUB --> f30["パネル描画診断(白化/ローディング固着)"]
  f30 --> f30_0["lib/perfDiag.js"]
  f30 --> f30_1["extension/popup-entry.js"]
  f30 --> f30_2["extension/status-entry.js"]
  HUB --> f31["ギフト投擲演出"]
  f31 --> f31_0["lib/giftThrowProjectile.js"]
  HUB --> f32["吹き出し寿命管理"]
  f32 --> f32_0["lib/venueBubbleLifecycle.js"]
  HUB --> f33["HTMLレポート生成"]
  f33 --> f33_0["extension/popup-entry.js"]
  HUB --> f34["レポートのコメント源(全件storage)"]
  f34 --> f34_0["lib/pickCommentsForExport.js"]
  f34 --> f34_1["extension/popup-entry.js"]
  HUB --> f35["レポート内容プレビュー(DL前のリアルタイム可視化)"]
  f35 --> f35_0["lib/reportPreview.js"]
  f35 --> f35_1["lib/reportPreviewKey.js"]
  f35 --> f35_2["lib/reportPreviewPublish.js"]
  f35 --> f35_3["extension/popup-entry.js"]
  f35 --> f35_4["extension/status-entry.js"]
  HUB --> f36["ページ翻訳で拡張の文字が書き換わらないようにする"]
  f36 --> f36_0["lib/noPageTranslate.js"]
  f36 --> f36_1["lib/pageTranslateProbe.js"]
  f36 --> f36_2["lib/noPageTranslate.wiring.test.js"]
  f36 --> f36_3["e2e/pageTranslateGuard.js"]
  f36 --> f36_4["e2e/page-translate.spec.js"]
  HUB --> f37["応援レーンのタイル3行目(🎁pt/📣pt/💬件)"]
  f37 --> f37_0["lib/laneTileStats.js"]
  f37 --> f37_1["lib/laneHeatTracker.js"]
  f37 --> f37_2["lib/lanePulseProbe.js"]
  f37 --> f37_3["e2e/pop-lane-pulse-truth.spec.js"]
  f37 --> f37_4["lane-pulse-mutants.mjs"]
  f37 --> f37_5["lib/commentDeltaTier.js"]
  f37 --> f37_6["lib/laneMirror.js"]
  f37 --> f37_7["lib/venueLaneMirrorSupply.js"]
  f37 --> f37_8["extension/story/renderStoryUserLaneDom.js"]
  HUB --> f38["公式「本家コメ」チップの速さ(+N/分)"]
  f38 --> f38_0["lib/officialCommentRate.js"]
  f38 --> f38_1["extension/popup-entry.js"]
  HUB --> f39["スマホ版の利用者ごとの鍵(発行・削除・上限)"]
  f39 --> f39_0["device.js"]
  f39 --> f39_1["status.js"]
  f39 --> f39_2["lib/deviceAuth.js"]
  f39 --> f39_3["server/deviceStore.js"]
  f39 --> f39_4["lib/devicePublishCredentials.js"]
  f39 --> f39_5["extension/statusDeviceCred.js"]
  f39 --> f39_6["extension/status-entry.js"]
  f39 --> f39_7["extension/statusPublisherHost.js"]
  f39 --> f39_8["extension/statusSmartphoneCard.js"]
  f39 --> f39_9["extension/popup-entry.js"]
  f39 --> f39_10["lib/statusPublisherPlan.js"]
  HUB --> f40["拡張なしでスマホから見る(放送URL・ファンにも公開)"]
  f40 --> f40_0["live-ranking.js"]
  f40 --> f40_1["lib/phoneStartLink.js"]
  f40 --> f40_2["phone.js"]
  f40 --> f40_3["lib/fanLink.js"]
  f40 --> f40_4["server/fanLinkApi.js"]
  f40 --> f40_5["extension/fanLinkClient.js"]
  f40 --> f40_6["extension/statusSmartphoneCard.js"]
  f40 --> f40_7["extension/liveDirectComments.js"]
  f40 --> f40_8["lib/ndgrLiveFollow.js"]
  f40 --> f40_9["phone-live-list.js"]
  f40 --> f40_10["live-app.js"]
  f40 --> f40_11["live-view-venue.js"]
  f40 --> f40_12["lib/phoneVenueModel.js"]
  HUB --> f41["スマホから生放送にコメント(PC中継)"]
  f41 --> f41_0["post.js"]
  f41 --> f41_1["lib/phonePost.js"]
  f41 --> f41_2["extension/phonePostRelay.js"]
  f41 --> f41_3["live-view-post.js"]
  f41 --> f41_4["extension/statusSmartphoneCard.js"]
  f41 --> f41_5["extension/popup-entry.js"]
  HUB --> f42["応援ライブビュー(リアルタイム盛り上がり・新規タブ)"]
  f42 --> f42_0["live-view.html"]
  f42 --> f42_1["extension/live-view-entry.js"]
  f42 --> f42_2["lib/heatLevel.js"]
  f42 --> f42_3["lib/userThumbGrid.js"]
  f42 --> f42_4["lib/userLaneMergeGiftThrowers.js"]
  HUB --> f43["盛り上がり判定(熱量・移植可能な純関数)"]
  f43 --> f43_0["lib/heatLevel.js"]
  HUB --> f44["診断/ちくらん タブ+カードクリックで応援者展開"]
  f44 --> f44_0["extension/status-entry.js"]
  f44 --> f44_1["status.html"]
  f44 --> f44_2["lib/supporterRanking.js"]
  HUB --> f45["ちくらん風 配信カード(サムネ+来場+コメント+ギフト)"]
  f45 --> f45_0["lib/chikuranCard.js"]
  f45 --> f45_1["extension/status-entry.js"]
  f45 --> f45_2["extension/content-entry.js"]
  HUB --> f46["応援者ランキング(ちくらん風・将来の Kimito Link ランキング)"]
  f46 --> f46_0["lib/supporterRanking.js"]
  f46 --> f46_1["lib/reportPreview.js"]
  f46 --> f46_2["extension/status-entry.js"]
  HUB --> f47["状態→放送の導線(配信カードから watch へ)"]
  f47 --> f47_0["lib/watchLink.js"]
  f47 --> f47_1["extension/status-entry.js"]
  HUB --> f48["数字の自己矛盾の自動検知(self-verifying)"]
  f48 --> f48_0["lib/numberConsistency.js"]
  f48 --> f48_1["lib/statusActionAdvisor.js"]
  HUB --> f49["診断の信頼度メーター(数値の意味注釈)"]
  f49 --> f49_0["lib/metricConfidence.js"]
  f49 --> f49_1["lib/reportPreview.js"]
  f49 --> f49_2["extension/status-entry.js"]
  HUB --> f50["時系列トレンド(スナップショットで見えない劣化検知)"]
  f50 --> f50_0["lib/statusTrend.js"]
  f50 --> f50_1["lib/statusTrendKey.js"]
  f50 --> f50_2["extension/status-entry.js"]
  f50 --> f50_3["lib/statusActionAdvisor.js"]
  HUB --> f51["状態速報の整形"]
  f51 --> f51_0["lib/statusFormat.js"]
  HUB --> f52["記録件数の単調化(減らない表示)"]
  f52 --> f52_0["lib/monotonicCommentCount.js"]
  HUB --> f53["storage キー定義"]
  f53 --> f53_0["lib/storageKeys.js"]
  HUB --> f54["AI診断の状態速報集約"]
  f54 --> f54_0["lib/aiSharePopupDiagKey.js"]
  f54 --> f54_1["extension/status-entry.js"]
  HUB --> f55["状態速報の全体マインドマップ"]
  f55 --> f55_0["lib/statusMindmapModel.js"]
  f55 --> f55_1["extension/status-entry.js"]
  HUB --> f56["状態速報の対処カード(症状→原因→次の一手)"]
  f56 --> f56_0["lib/statusActionAdvisor.js"]
  f56 --> f56_1["extension/status-entry.js"]
  HUB --> f57["サイト健全性検証(リンク切れ防止)"]
  f57 --> f57_0["lib/siteLinkHealth.js"]
  f57 --> f57_1["site-health.mjs"]
  HUB --> f58["影響範囲マップ(変えたら何が壊れるか)"]
  f58 --> f58_0["feature-map.mjs"]
  f58 --> f58_1["feature-map/impact-map.md"]
  HUB --> f59["全体マップ(全地図への入口)"]
  f59 --> f59_0["MAP.md"]
  HUB --> f60["影響範囲ゲート(規律を自動化)"]
  f60 --> f60_0["impact-check.mjs"]
  f60 --> f60_1["feature-map/impact-map.json"]
  HUB --> f61["ランキング(/live/)の X シェア"]
  f61 --> f61_0["lib/xIntentUrl.js"]
  f61 --> f61_1["lib/liveRankingView.js"]
  f61 --> f61_2["extension/live-ranking-entry.js"]
  f61 --> f61_3["live/index.html"]
  f61 --> f61_4["gen-og-live-ranking.py"]
  HUB --> f62["ランキング(/live/)のコメント件数集計"]
  f62 --> f62_0["lib/liveCommentTally.js"]
  f62 --> f62_1["lib/liveTallyLoop.js"]
  f62 --> f62_2["live-comment-tally.mjs"]
  f62 --> f62_3["live-ranking.js"]
  f62 --> f62_4["lib/liveRankingView.js"]
  f62 --> f62_5["extension/live-ranking-entry.js"]
  f62 --> f62_6["workflows/live-ranking.yml"]
  HUB --> f63["ランキング(/live/)ギフト増分バッジ"]
  f63 --> f63_0["lib/liveGiftPulse.js"]
  f63 --> f63_1["extension/live-ranking-entry.js"]
  f63 --> f63_2["live/index.html"]
  HUB --> f64["ランキング(/live/)4段アイコン列"]
  f64 --> f64_0["lib/liveLaneBuckets.js"]
  f64 --> f64_1["extension/live-ranking-entry.js"]
  f64 --> f64_2["live/index.html"]
  HUB --> f65["ランキング(/live/)ホバーで直近の発言"]
  f65 --> f65_0["live-recent-comments.js"]
  f65 --> f65_1["server/nicoliveGuest.js"]
  f65 --> f65_2["lib/liveRecentHoverCard.js"]
  f65 --> f65_3["extension/live-ranking-entry.js"]
  f65 --> f65_4["live/index.html"]
  HUB --> f66["紅白歌枠合戦2026のイベントpt応援ランキング"]
  f66 --> f66_0["lib/eventRanking/registry.js"]
  f66 --> f66_1["lib/kouhaku/parse.js"]
  f66 --> f66_2["lib/kouhaku/icon.js"]
  f66 --> f66_3["lib/kouhaku/policy.js"]
  f66 --> f66_4["lib/kouhaku/job.js"]
  f66 --> f66_5["server/kouhakuOfficialPage.js"]
  f66 --> f66_6["server/kouhakuRead.js"]
  f66 --> f66_7["kouhaku-ranking.js"]
  f66 --> f66_8["kouhaku-og.js"]
  f66 --> f66_9["kouhaku-og-image.js"]
  f66 --> f66_10["live/index.html"]
  f66 --> f66_11["live/event/index.html"]
  f66 --> f66_12["assets/js/kouhaku-board.js"]
  f66 --> f66_13["workflows/kouhaku-ranking.yml"]
  f66 --> f66_14[""]
  HUB --> f67["ランキング(/live/)の配信ごと OGP"]
  f67 --> f67_0["live-og.js"]
  f67 --> f67_1["live-og-image.js"]
  f67 --> f67_2["lib/liveOgHtml.js"]
  f67 --> f67_3["lib/liveOgStats.js"]
  f67 --> f67_4["lib/liveRankingView.js"]
  f67 --> f67_5["live-og-bake.mjs"]
  f67 --> f67_6["og-live-compose.py"]
  f67 --> f67_7["workflows/live-ranking.yml"]
  f67 --> f67_8["og-image/worker.js"]
  f67 --> f67_9[""]
  HUB --> f68["dist 鮮度ゲート(buildId無限差分ループ根治)"]
  f68 --> f68_0["lib/distFingerprint.js"]
  f68 --> f68_1["check-dist-fresh.mjs"]
  f68 --> f68_2["build.mjs"]
  f68 --> f68_3["pre-push"]
  f68 --> f68_4["pre-commit"]
  HUB --> f69["横断応援者ランキング(デバイス内・段B)"]
  f69 --> f69_0["lib/crossSupporterRanking.js"]
  f69 --> f69_1["lib/commenterHistoricalAnalytics.js"]
  f69 --> f69_2["lib/supporterRanking.js"]
  f69 --> f69_3["lib/marketingChartsHtml.js"]
  HUB --> f70["/live/ コメント速度演出・応援者チップ・熱いチップ"]
  f70 --> f70_0["lib/liveMotion.js"]
  f70 --> f70_1["lib/liveGiftPulse.js"]
  f70 --> f70_2["extension/live-ranking-entry.js"]
  f70 --> f70_3["live/index.html"]
  HUB --> f71["/live/ ⚡ いま動いた人"]
  f71 --> f71_0["lib/liveMovers.js"]
  f71 --> f71_1["extension/live-ranking-entry.js"]
  f71 --> f71_2["assets/css/live-ranking.css"]
  HUB --> f72["/live/ Kick セクション(ほかの配信サービス)"]
  f72 --> f72_0["live-platforms.js"]
  f72 --> f72_1["server/kickApi.js"]
  f72 --> f72_2["lib/kickLivestreams.js"]
  f72 --> f72_3["lib/livePlatformsHtml.js"]
  f72 --> f72_4["extension/live-ranking-entry.js"]
  f72 --> f72_5["live/index.html"]
  f72 --> f72_6["workflows/live-ranking.yml"]
  HUB --> f73["サポーター課金(マーケ HTML だけ有料)"]
  f73 --> f73_0["policies/MONETIZATION.md"]
  f73 --> f73_1["referral-commission.md"]
  f73 --> f73_2["lib/supporterLicense.js"]
  f73 --> f73_3["lib/supporterAccess.js"]
  f73 --> f73_4["lib/referralAttribution.js"]
  f73 --> f73_5["extension/marketing-export-entry.js"]
  f73 --> f73_6["server/billingApi.js"]
  f73 --> f73_7["server/partnershipCommission.js"]
  f73 --> f73_8["billing.js"]
  f73 --> f73_9["supporter.html"]
  f73 --> f73_10["referral-passthrough.js"]
  f73 --> f73_11["tokushoho.html"]
  HUB --> f74["開発版の安全な配布と更新診断"]
  f74 --> f74_0["copy-ext.mjs"]
  f74 --> f74_1["update-ext.mjs"]
  f74 --> f74_2["auto-pull-ext.mjs"]
  f74 --> f74_3["verify-deploy.mjs"]
  f74 --> f74_4["extension-local-update.md"]
  HUB --> f75["ニコ生タイムシフトの本文と計器"]
  f75 --> f75_0["lib/niconico/nicoTimeshift.js"]
  f75 --> f75_1["extension/nico-timeshift-surface.js"]
  f75 --> f75_2["lib/statCardsMirror.js"]
  f75 --> f75_3["e2e/nico-timeshift-parity.spec.js"]
  f75 --> f75_4["nico-timeshift-parity.md"]
```

---

## `.codex/` — Codex CLI 用のエージェント定義(司令塔から呼ぶ実装役)  〔Codex / エージェント〕
<sub>ファイル 5 件</sub>

- `agents/`（4 件） — Codex エージェント設定(.toml)  〔Codex / エージェント〕

## `.codex-osint/` — OSINT 調査の作業データ(warc 等)。コミット対象外も混在  〔OSINT / 調査〕
<sub>ファイル 2 件</sub>

## `.cross-review/` — ⚠️ 未記入（ROLES に追記）
<sub>ファイル 489 件</sub>

## `.pending-changelog/` — master への取り込み後に版を付けるための利用者向け変更メモ  〔リリース / 変更履歴〕
<sub>ファイル 1 件</sub>

## `_docs/` — 横断キット(web-ios-android)との手紙・KB・コンセプトメモ  〔横断 / KB〕
<sub>ファイル 5 件</sub>

## `api/` — サーバレス API(status / live-ranking / live-recent-comments / live-og / live-platforms / kouhaku-ranking)  〔API〕
<sub>ファイル 13 件</sub>

## `app/` — Web 版状態ページのアプリ(app.js + dist)  〔Web版〕
<sub>ファイル 142 件</sub>

- `audio-test/`（7 件） — スマホで鳴る音声形式の実機テスト用の短い声(audio-test.html が使う・同じ声を形式ごとに用意)  〔Web版〕
- `demo/`（1 件） — スマホ版デモ(/live-view?v=demo)の作り物の見本(scripts/build-phone-demo-snapshot.mjs が生成)  〔Web版 / デモ〕
- `dist/`（7 件） — Web 版アプリのビルド成果物  〔ビルド成果物〕
- `images/`（93 件） — 純Web版 応援ライブビューの同梱画像(ゆっくり顔)  〔Web版 / 画像〕

## `council/` — 会議(COUNCIL)の問い・回答・統合(SYNTHESIS)。設計判断の根拠  〔会議 / 設計〕
<sub>ファイル 416 件</sub>

- `auto/`（8 件） — 会議の自動実行ログ(code/design の JSON)  〔会議 / 自動生成〕

## `council-scout/` — 外部モデルの日次スカウト(会議の下ごしらえ)  〔会議 / 調査〕
<sub>ファイル 26 件</sub>

- `briefs/`（26 件） — スカウトの日次ブリーフ(md)  〔会議 / 原稿〕

## `docs/` — 設計正本・マインドマップ・フロー図・feature-map(AI/人間向け)  〔設計 / レポート〕
<sub>ファイル 389 件</sub>

- `archive/`（3 件） — ⚠️ 未記入（ROLES に追記）
- `article-assets/`（87 件） — 記事用の画像・動画・音声アセット  〔記事 / 画像〕
- `article-drafts/`（2 件） — 公開前の記事下書き(防御的公開の草稿)  〔記事 / 下書き〕
- `feature-map/`（18 件） — 機能ごと依存図(自動生成)。誰が storage を書き/読むか  〔依存図 / 自動生成〕
- `handoff/`（179 件） — セッション引継ぎ・調査設計の記録(HANDOFF-*/MAP/SPEC/DESIGN)。ルート直下に散らかっていたものを 2026-07-31 に集約  〔引継ぎ / 設計〕
- `marketing/`（9 件） — 発信用の原稿(X 記事・告知文)。★数字は出典なしで書かない  〔マーケ / 原稿〕
- `patent-unique-voice-reading-filing-final/`（1 件） — 読み上げ手法の出願関連(現在は MOVED=移設済みの残置)  〔特許 / 履歴〕
- `policies/`（4 件） — 運用方針メモ(★課金の方針の正本 MONETIZATION.md・統計の失敗モード等)  〔方針〕
- `releases/`（8 件） — リリース関連メモ(CWS 公開 API 設定・版ごとの記事下書き)  〔リリース〕
- `research/`（2 件） — ディープリサーチ成果(ギフトランキング等の調査)  〔調査 / レポート〕
- `workflows/`（1 件） — 開発ワークフロー設計(TDD/UI-UX ロードマップ等)  〔ワークフロー〕

## `eval/` — 判定の精度を測る自作の評価セット(実在の利用者のコメントは使わない・外部の AI に送らない)  〔評価 / テスト〕
<sub>ファイル 4 件</sub>

- `comment-emotion/`（4 件） — コメントの赤・青・灰(感情)判定の評価セット。辞書に語を足すときに付け間違いが増えないか確かめる(commentEmotionEval.test.js が読む)  〔評価 / 感情 / テスト〕

## `extension/` — 拡張本体の配布版ソース(ここを編集)。manifest/background/各 html  〔配布 / manifest〕
<sub>ファイル 199 件</sub>

- `data/`（1 件） — 拡張同梱の静的データ(応援バナー定義 json)  〔データ / 応援〕
- `dist/`（52 件） — ビルド成果物(content/popup/status 等の bundle)。build が生成  〔ビルド成果物〕
- `images/`（87 件） — アイコン・ロゴのマスター画像  〔画像〕
- `sound/`（39 件） — 読み上げ・完了音などの音声素材  〔音声〕

## `extension-youtube/` — YouTube Live 版の試作拡張(単一用途分離)。manifest/content-chat/background/sidepanel/offscreen  〔YouTube / 試作 / 記録 / 読み上げ〕
<sub>ファイル 175 件</sub>

- `data/`（1 件） — YouTube 同梱ビルドの静的データ(応援バナー定義 json)  〔データ / 応援〕
- `dist/`（1 件） — YouTube 同梱ビルドの成果物。build が生成  〔ビルド成果物〕
- `images/`（72 件） — YouTube Live 版試作拡張のアイコン・キャラ画像(ニコ生版と共通の3キャラ)  〔YouTube / 画像〕
- `sound/`（39 件） — YouTube 同梱ビルドの読み上げ・完了音  〔音声〕
- `src/`（45 件） — YouTube Live 版試作拡張のバンドル entry(content-chat/background/sidepanel/offscreen)  〔YouTube / entry / 記録〕

## `memory/` — セッション横断の知見・引き継ぎ(AI のメモリ)。コミット対象外も混在  〔メモリ / 知見〕
<sub>ファイル 132 件</sub>

- `archive/`（12 件） — 過去セッションの引き継ぎ(HANDOFF)アーカイブ  〔メモリ / 履歴〕
- `avatar-parts/`（29 件） — アバター素材(顔シート等)の参考画像  〔アバター / 画像〕

## `mobile/` — iPhone アプリ(Capacitor の server.url 型・/phone を開く)。ios/ は CI が毎回作る  〔iOS〕
<sub>ファイル 67 件</sub>

- `assets/`（1 件） — iPhone アプリの起動画面の原版(splash.png 2732px)  〔iOS / 画像〕
- `release-notes/`（1 件） — App Store の「新機能」文(CURRENT-ja.txt)  〔iOS / ストア〕
- `scripts/`（45 件） — App Store 提出の道具(web-ios-android キットからコピー・提出前 lint・ASC API)  〔iOS / ストア〕
- `store-assets/`（15 件） — App Store の掲載文・アイコン・撮影計画・審査メモの正本  〔iOS / ストア〕

## `native/` — 任意のローカル補助アプリ。拡張とは別配布  〔音声 / ローカル〕
<sub>ファイル 9 件</sub>

- `voice-bridge/`（9 件） — Native音声ホスト・ユーザー単位setup・専用環境検証  〔読み上げ / Native Messaging / 検証〕

## `scripts/` — ビルド・検証・自動生成スクリプト(build/feature-map/repo-tree-map 等)  〔ビルド / 自動生成〕
<sub>ファイル 243 件</sub>

- `audit/`（4 件） — 「面(popup/会場/別窓/・live)の間でCSSとDOMがずれていないか」を機械で洗う監査(静的=一度も効かないCSSの検出+基準値のラチェット / 実ブラウザ=hidden・押せない・はみ出し・クリック透過)  〔監査 / CSS / 会場〕
- `lib/`（28 件） — スクリプト共有の小部品(計器コア等)  〔ビルド / 共有〕
- `perf-ab/`（13 件） — 「重い」を前後比較で測る道具(一時プロファイルの Chromium で拡張プロセスの CPU を採取・プロファイル)  〔性能 / 計測〕
- `xserver/`（2 件） — Xserver 向け webhook(git pull デプロイ)スクリプト  〔デプロイ / webhook〕

## `sound-src/` — 効果音の元素材(HQ wav 等)。ここから build して配布用 mp3 を作る  〔音声 / 素材〕
<sub>ファイル 23 件</sub>

- `soundeffect-lab/`（19 件） — 効果音ラボ由来の素材候補(採否検討用)  〔音声 / 素材〕

## `src/` — LP 側 + 純粋関数ライブラリの源  〔ソース〕
<sub>ファイル 4103 件</sub>

- `data/`（7 件） — 保存コメントからレーン候補を読む acquirer / source 層  〔コメント / 取得〕
- `domain/`（20 件） — ドメイン正本(応援レーンの集約・列ポリシー等。識別子判定など)  〔応援 / 集約 / 識別子〕
- `extension/`（374 件） — バンドル entry(content/popup/venue/status/offscreen/backfill-sw 等=機能境界)  〔entry / 記録 / 会場 / 応援〕
- `fixtures/`（3 件） — テスト用フィクスチャ  〔テスト〕
- `images/`（134 件） — LP / CWS 提出物のマスター画像  〔画像〕
- `lib/`（3518 件） — 純粋関数ライブラリ(unit test 対象)。色・速度・コメント・レポート等の計算ロジックの大半  〔色 / 速度 / コメント / レポート / 純粋関数〕
- `server/`（37 件） — Node 側 I/O 部品(fetch/WebSocket を実際に叩く。api と scripts が共用。lib には置けない)  〔API / 公開 / ランキング〕
- `shared/`（7 件） — 複数機能で共有する小部品(アバター URL ガード等)  〔共有 / アバター〕
- `sound/`（1 件） — 音声素材(src 側)  〔音声〕

## `tests/` — E2E / contract テスト(layer 依存・描画 spec 等)  〔テスト〕
<sub>ファイル 291 件</sub>

- `contract/`（12 件） — レイヤ依存などアーキテクチャ契約のテスト  〔テスト / 契約〕
- `e2e/`（269 件） — Playwright の E2E(描画 spec・クリップ崩れ検出等)  〔テスト / E2E / 描画〕
- `helpers/`（7 件） — テスト共有ヘルパ(配線テストのソース走査等)  〔テスト / 共有〕
- `setup/`（3 件） — ⚠️ 未記入（ROLES に追記）

## `tools/` — 補助ツール(LP overflow 監査・MCP サーバ・OG カード画像合成 等)  〔ツール〕
<sub>ファイル 9 件</sub>

- `mcp-nicolive/`（3 件） — ニコ生状態を読む MCP サーバ(司令塔の状態取得用)  〔MCP / 診断〕

## `tsuioku-no-kirameki/` — 本番 LP の配信ディレクトリ(Cloudflare Pages へ deploy)  〔LP / 公開〕
<sub>ファイル 110 件</sub>

- `articles/`（14 件） — 技術記事(防御的公開)。手法を再利用可能な形で解説  〔記事 / 公開〕
- `assets/`（14 件） — 公開ページ群が共有する静的資産の置き場(2026-09-14)  〔LP / 共有〕
- `images/`（57 件） — LP 用の favicon・OG 画像等  〔画像〕
- `live/`（7 件） — /live/ 追憶のきらめき ランキング(描画は app/dist/live-ranking.js・収集は api/live-ranking.js)。/live/event/<id>/ は公式イベントpt。古い /live/kouhaku/ は紅白へ転送  〔LP / 公開 / ランキング〕
- `sound/`（1 件） — LP 公開用の音声素材(エール音等)  〔音声 / 公開〕

## `workers/` — ⚠️ 未記入（ROLES に追記）
<sub>ファイル 2 件</sub>

- `og-image/`（2 件） — ⚠️ 未記入（ROLES に追記）

---

# 機能 → 担当ファイル 逆引き索引（「○○を司るのはここ」）

> 「あの挙動どこ?」の逆引き。`scripts/repo-tree-map.mjs` の `FEATURES` 辞書が正本（実コードで裏取りした担当のみ）。
> 新しい機能を足すときは、実際に grep して司っているファイルを確かめてから `FEATURES` に1行足す。

### 「シェア」のカード画像  〔表示 / 共有 / 他プラットフォーム〕
横の欄の「シェア」。画面に出ている題・配信者・数字・応援者を1枚の画像にし、見てから X・コピー・保存へ。全サービスのライブと動画・録画で同じ部品。中身の選び方と文は shareCardModel、見た目は shareCardDraw、窓と画像の読み込みは wireShareCard

- [`src/lib/share/shareCardModel.js`](../src/lib/share/shareCardModel.js)
- [`src/lib/share/shareCardDraw.js`](../src/lib/share/shareCardDraw.js)
- [`src/extension/popup/wireShareCard.js`](../src/extension/popup/wireShareCard.js)
- [`tests/e2e/share-card.spec.js`](../tests/e2e/share-card.spec.js)

### CIで絶対パスの新規混入を防ぐ  〔CI / 検査〕
追跡対象のテキストを走査し、承認済みの既存ファイル・パス値・出現数だけを許可する。読めない時や名簿破損は失敗

- [`scripts/check-absolute-paths.mjs`](../scripts/check-absolute-paths.mjs)
- [`scripts/lib/absolute-path-policy.mjs`](../scripts/lib/absolute-path-policy.mjs)
- [`absolute-path-baseline.json`](../absolute-path-baseline.json)
- [`.github/workflows/ci.yml`](../.github/workflows/ci.yml)

### 既知のE2Eフレークだけを再実行する  〔CI / E2E / 検査〕
ファイル名とテスト名の完全一致だけ最大3回再試行。名簿外と同じファイルの新規テストは再試行しない

- [`tests/e2e/known-flakes.json`](../tests/e2e/known-flakes.json)
- [`scripts/lib/e2e-flake-policy.mjs`](../scripts/lib/e2e-flake-policy.mjs)
- [`playwright.config.js`](../playwright.config.js)

### 任意のローカル音声補助  〔読み上げ / ローカル / 検証〕
明示同意・任意権限の下で指定声を同一PC内で合成。完了不明時の二重投入を防ぐ

- [`src/lib/voiceNativeProtocol.js`](../src/lib/voiceNativeProtocol.js)
- [`src/lib/voiceNativeBroker.js`](../src/lib/voiceNativeBroker.js)
- [`src/lib/voiceNativeClient.js`](../src/lib/voiceNativeClient.js)
- [`src/extension/native-voice-sw-entry.js`](../src/extension/native-voice-sw-entry.js)
- [`src/extension/popup/wireVoiceNativeToggle.js`](../src/extension/popup/wireVoiceNativeToggle.js)
- [`native/voice-bridge/VoiceBridge.cs`](../native/voice-bridge/VoiceBridge.cs)

### Twitch の配信を記録(本体に同梱)  〔Twitch / 記録 / 他プラットフォーム〕
Twitch の視聴ページで公式の読み取り専用 IRC を読み、YouTube 版と同じ記録(yt_kirameki_db・配信キー tw.<login>.<配信番号>)へ渡す。画面は YouTube 版(=ニコ生版の完全コピー)をそのまま使い、リンク・言葉・送信先だけ Twitch にする。計器 yt_diag_tw_chat

- [`extension-youtube/src/tw-content-entry.js`](../extension-youtube/src/tw-content-entry.js)
- [`src/lib/twitch/twIrcParse.js`](../src/lib/twitch/twIrcParse.js)
- [`src/lib/twitch/twStreamKey.js`](../src/lib/twitch/twStreamKey.js)
- [`src/lib/twitch/twGql.js`](../src/lib/twitch/twGql.js)
- [`extension-youtube/src/ytNicoShim.js`](../extension-youtube/src/ytNicoShim.js)
- [`tests/e2e/twitch-recording.spec.js`](../tests/e2e/twitch-recording.spec.js)
- [`council/twitch-support-PLAN.md`](../council/twitch-support-PLAN.md)

### Kick の配信を記録(本体に同梱)  〔Kick / 記録 / 他プラットフォーム〕
Kick の視聴ページで、ページ自身が使うリアルタイムの接続(つなぎ先は毎回 Kick の API に聞く・第一候補 Centrifugo・予備は API が返す Pusher の鍵・ログイン不要)を読み、Twitch と同じ口で YouTube 版の記録(配信キー kk.<slug>.<配信番号>)へ渡す。Twitch・Kick の違い(リンク・言葉・送信先・顔の置き場)は streamPlatform.js の表で引く。計器 yt_diag_kk_chat

- [`extension-youtube/src/kick-content-entry.js`](../extension-youtube/src/kick-content-entry.js)
- [`src/lib/kick/kickChatParse.js`](../src/lib/kick/kickChatParse.js)
- [`src/lib/kick/kickApi.js`](../src/lib/kick/kickApi.js)
- [`src/lib/kick/kickRealtime.js`](../src/lib/kick/kickRealtime.js)
- [`src/lib/platform/streamPlatform.js`](../src/lib/platform/streamPlatform.js)
- [`tests/e2e/kick-recording.spec.js`](../tests/e2e/kick-recording.spec.js)
- [`council/kick-support-PLAN.md`](../council/kick-support-PLAN.md)

### ふわっちの配信を記録(本体に同梱・試作)  〔ふわっち / 記録 / 他プラットフォーム〕
ふわっちの視聴ページ(whowatch.tv/viewer/<番号>)で、ページ自身が使う API(api.whowatch.tv/lives/<番号>?last_updated_at=…)を3秒おきに読み、Kick と同じ口で YouTube 版の記録(配信キー ww.<番号>.<配信者 id>)へ渡す。アイテムは superchat(pt・名前と絵つき)。ページから読めなければバックグラウンドが代わりに読む(YT_WW_API_GET)。形は非公式資料による推定で、届いた項目の名前を計器 yt_diag_ww_chat に残して PC で確かめる

- [`extension-youtube/src/ww-content-entry.js`](../extension-youtube/src/ww-content-entry.js)
- [`src/lib/whowatch/wwParse.js`](../src/lib/whowatch/wwParse.js)
- [`src/lib/platform/streamPlatform.js`](../src/lib/platform/streamPlatform.js)
- [`tests/e2e/whowatch-recording.spec.js`](../tests/e2e/whowatch-recording.spec.js)
- [`council/whowatch-support-PLAN.md`](../council/whowatch-support-PLAN.md)

### SHOWROOM の配信を記録(本体に同梱)  〔SHOWROOM / 記録 / 他プラットフォーム〕
SHOWROOM の部屋のページ(/r/<room_url_key>)で、ページと同じ口(room/status・live_info・ソケット online.showroom-live.com に SUB)を読み、開いた時点の分は comment_log・gift_log から。有料ギフトは gift_list の point × 個数で superchat(SRPT)・無料ギフトは記録しない。公式の順位(summary_ranking)を YT_LEADERBOARD へ。配信キー sr.<room_url_key>.<live_id>・計器 yt_diag_sr_chat

- [`extension-youtube/src/sr-content-entry.js`](../extension-youtube/src/sr-content-entry.js)
- [`src/lib/showroom/srParse.js`](../src/lib/showroom/srParse.js)
- [`src/lib/platform/streamPlatform.js`](../src/lib/platform/streamPlatform.js)
- [`tests/e2e/showroom-recording.spec.js`](../tests/e2e/showroom-recording.spec.js)
- [`council/showroom-support-PLAN.md`](../council/showroom-support-PLAN.md)

### ミクチャの配信を記録(本体に同梱)  〔ミクチャ / 記録 / 他プラットフォーム〕
ミクチャの配信のページ(/u/<番号>/live)で、ページと同じ口(users/<番号>/live・ソケット chat.mixch.tv/torte/room・lives/<番号>/messages・items/available)からコメントとギフトを読み、YouTube 版と同じ記録へ渡す。配信キー mx.<番号>.<live_session_id>・ギフトは price × 個数(MXCOIN)・計器 yt_diag_mx_chat

- [`extension-youtube/src/mx-content-entry.js`](../extension-youtube/src/mx-content-entry.js)
- [`src/lib/mixch/mxParse.js`](../src/lib/mixch/mxParse.js)
- [`src/lib/platform/streamPlatform.js`](../src/lib/platform/streamPlatform.js)
- [`tests/e2e/mixch-recording.spec.js`](../tests/e2e/mixch-recording.spec.js)
- [`council/mixch-support-PLAN.md`](../council/mixch-support-PLAN.md)

### TikTok LIVE の配信を記録(本体に同梱)  〔TikTok / 記録 / 他プラットフォーム〕
TikTok の配信のページ(/@<名前>/live)で、ページ自身の世界の写し役(tt-main)がページのソケット(webcast-ws・X-Bogus 署名つき)の受信と gift/list を写し、入口(tt-content)が gzip を解いて protobuf を読み、YouTube 版と同じ記録へ渡す。ログインしていないとソケットが開かない=計器 stopReason login-required とページの知らせ。配信キー tt.<名前>.<roomId>・ギフトは diamondCount × 個数(TTCOIN)・連打は終わりの印で1回・計器 yt_diag_tt_chat

- [`extension-youtube/src/tt-main-entry.js`](../extension-youtube/src/tt-main-entry.js)
- [`extension-youtube/src/tt-content-entry.js`](../extension-youtube/src/tt-content-entry.js)
- [`src/lib/tiktok/ttParse.js`](../src/lib/tiktok/ttParse.js)
- [`src/lib/tiktok/ttProto.js`](../src/lib/tiktok/ttProto.js)
- [`src/lib/platform/streamPlatform.js`](../src/lib/platform/streamPlatform.js)
- [`tests/e2e/tiktok-recording.spec.js`](../tests/e2e/tiktok-recording.spec.js)
- [`council/tiktok-support-PLAN.md`](../council/tiktok-support-PLAN.md)

### ツイキャスの配信を記録(本体に同梱)  〔ツイキャス / 記録 / 他プラットフォーム〕
ツイキャスの配信ページ(/<user>)で、ページと同じ口(streamserver.php で配信中か・eventpubsuburl.php で署名つきソケットの URL を取り gift=1 でつなぐ)からコメントとギフトを読み、YouTube 版と同じ記録へ渡す。ギフトの数はページに出る🍡(TCSCORE)・有料ギフト(✨)は0。視聴者/累計/コメント数はページの #viewer-counter・#comment-count のまま。公式のサポーターランキング(/<user>/supporter の HTML・現在のレベルのアイテムスコア)をギフト貢献度の欄へ(period LEVEL)。配信キー tc.<user>.<movie id>・計器 yt_diag_tc_chat

- [`extension-youtube/src/tc-content-entry.js`](../extension-youtube/src/tc-content-entry.js)
- [`src/lib/twitcasting/tcParse.js`](../src/lib/twitcasting/tcParse.js)
- [`src/lib/twitcasting/tcPageInfo.js`](../src/lib/twitcasting/tcPageInfo.js)
- [`src/lib/platform/streamPlatform.js`](../src/lib/platform/streamPlatform.js)
- [`tests/e2e/twitcasting-recording.spec.js`](../tests/e2e/twitcasting-recording.spec.js)
- [`council/twitcasting-support-PLAN.md`](../council/twitcasting-support-PLAN.md)

### Instagram の投稿・リールのコメント  〔Instagram / コメント / 動画〕
投稿・リールのページで、ページ自身の世界の写し役(ig-main)がページの受け取ったコメントと投稿の JSON を写し、録画・動画の入口が横の欄・会場・記録へ渡す。Instagram へ自分では取りに行かない。続きは人が押したときだけページのボタンを押す

- [`extension-youtube/src/ig-main-entry.js`](../extension-youtube/src/ig-main-entry.js)
- [`src/extension/igPostFeed.js`](../src/extension/igPostFeed.js)
- [`src/lib/instagram/igParse.js`](../src/lib/instagram/igParse.js)
- [`src/extension/vod-video-watch-entry.js`](../src/extension/vod-video-watch-entry.js)
- [`tests/e2e/instagram-post.spec.js`](../tests/e2e/instagram-post.spec.js)

### ABEMA の配信を記録(本体に同梱)  〔ABEMA / 記録 / 他プラットフォーム〕
ABEMA の放送ページ(now-on-air / live-event / video/episode / channels/slots)で、ページ自身の世界の写し役(ab-main)がページの受け取ったコメント JSON を縮めて渡し、入口(ab-content)が画面に出ている分を全部 YouTube 版と同じ記録へ渡す。読み上げは新しい端の約20秒だけ。番組詳細が開いていてもコメントのタブや吹き出しを、コメントが届くまで押す。チャンネルを切り替えたらやり直す。PICK UP はニコ生と同じ venuePickupPlacement と venuePickupDisplayWidth だけ（配信ごとの幅の分岐は無い）。窓が細くなっても広がっても幅を計算し直す。コメント欄を見つけたか諦めたあとはボタンを見ず、ページの移動かチャンネルの切り替えのときだけ探す。見えているタブだけがいまの配信を書く。名前は本文の上、本文は1行。経過は番組表の放送中の枠の開始時刻。コメント本文へ空白は足さない。サイドパネルの配信者カードは、他の配信と同じ保存欄 broadcasterIconUrl に公開のチャンネルロゴ（image.p-c2-x.abema-tv.com の logo.png）を入れ、同じ円（画像全体を収める）で出す。番組表の放送中の枠の視聴数は、同じカードに「視聴数」として出す。コメントした人の絵は応答に無いので生成の顔のまま。配信キー ab.<login>.<チャット>・計器 yt_diag_ab_chat。別のコメント用ホストは宣言しない

- [`extension-youtube/src/ab-main-entry.js`](../extension-youtube/src/ab-main-entry.js)
- [`extension-youtube/src/ab-content-entry.js`](../extension-youtube/src/ab-content-entry.js)
- [`src/lib/abema/abParse.js`](../src/lib/abema/abParse.js)
- [`src/lib/abema/abParse.test.js`](../src/lib/abema/abParse.test.js)
- [`src/lib/abema/abCommentPanel.js`](../src/lib/abema/abCommentPanel.js)
- [`src/lib/abema/abCommentPanel.test.js`](../src/lib/abema/abCommentPanel.test.js)
- [`src/lib/platform/streamPlatform.js`](../src/lib/platform/streamPlatform.js)

### 配信ごとの数字(会場と横の欄)  〔表示 / 他プラットフォーム / 会場〕
ニコ生の来場者数・本家コメ・広告pt・ギフトpt と広告・番組の欄はニコ生だけ。YouTube は同時視聴者数と、このPCの記録のスーパーチャット・メンバー加入。Twitch は視聴者数・Bits・サブスク・ギフトサブ・レイド。Kick は視聴者数・Kicks・サブスク・ギフトサブ。ABEMA は公式の視聴数とコメント数の枠だけ。無い数字は作らない

- [`src/lib/platform/platformMetrics.js`](../src/lib/platform/platformMetrics.js)
- [`src/lib/platform/platformMetricChrome.js`](../src/lib/platform/platformMetricChrome.js)
- [`src/lib/venueStatStrip.js`](../src/lib/venueStatStrip.js)
- [`extension-youtube/src/ytNicoShim.js`](../extension-youtube/src/ytNicoShim.js)

### 横の欄の配信選び(YouTube 系)  〔横の欄 / コメビュ / 他プラットフォーム〕
横の欄・コメビュが YouTube・Twitch・Kick・ふわっち・SHOWROOM・ミクチャ・TikTok・ABEMA のどの配信を出すかをニコ生版と同じ3層で決める。外枠は前面タブの配信キーを iframe の src(&stream=)に焼いて配信が変わったら読み込み直す・配信ページが「最後に見た配信」(yt_last_stream_url)を自分で書く・shim がそれを疑似 lv に翻訳して渡す・探り読み(2配信以上の comments)には答えない。記録の無い部屋は仮の配信キー。計器 yt_diag_panel_stream_<画面>

- [`src/extension/sidepanel-iframe-boot-entry.js`](../src/extension/sidepanel-iframe-boot-entry.js)
- [`src/lib/youtube/ytPanelRoute.js`](../src/lib/youtube/ytPanelRoute.js)
- [`extension-youtube/src/pfLastStreamUrl.js`](../extension-youtube/src/pfLastStreamUrl.js)
- [`extension-youtube/src/ytNicoShim.js`](../extension-youtube/src/ytNicoShim.js)
- [`src/lib/youtube/ytPanelStreamDiag.js`](../src/lib/youtube/ytPanelStreamDiag.js)
- [`tests/e2e/sidepanel-stream-follow.spec.js`](../tests/e2e/sidepanel-stream-follow.spec.js)
- [`council/panel-stream-selection-SPEC.md`](../council/panel-stream-selection-SPEC.md)

### コメント送信(確認/プロファイル)  〔送信 / コメント〕
拡張から watch のコメント欄へ送信し、入力欄の変化で成功を推定。送信経路の手元プロファイルも

- [`src/lib/commentSubmitConfirm.js`](../src/lib/commentSubmitConfirm.js)
- [`src/lib/commentSubmitProfiling.js`](../src/lib/commentSubmitProfiling.js)

### popup スクロール(要素を見せる)  〔popup / スクロール〕
.nl-main などスクロール親で、子要素を見せるための scrollTop 加算 delta を計算

- [`src/lib/nlMainScrollReveal.js`](../src/lib/nlMainScrollReveal.js)

### 会場ドラッグスクロール(パン)  〔会場 / スクロール〕
会場を左ドラッグで縦スクロール(パン)する純ロジック。venueBar が pointer を配線して呼ぶ

- [`src/lib/venueDragScroll.js`](../src/lib/venueDragScroll.js)

### コメント収穫(DOM 観測)  〔コメント / 取得 / DOM〕
watch の仮想スクロールを送りながら DOM 上のコメント行を拾い集める。受理判定は nicoliveDom

- [`src/lib/commentHarvest.js`](../src/lib/commentHarvest.js)
- [`src/lib/nicoliveDom.js`](../src/lib/nicoliveDom.js)

### 過去ログ取得(バックフィル巡回)  〔過去ログ / 取得〕
NDGR の backward URI を辿り配信開始まで遡って過去コメントを取り込む巡回エンジン(純ロジック)

- [`src/lib/ndgrBackfillCrawl.js`](../src/lib/ndgrBackfillCrawl.js)
- [`src/lib/ndgrViewBasePick.js`](../src/lib/ndgrViewBasePick.js)

### コメント重複除去(NDGR)  〔コメント / 重複除去〕
再送/再接続/relay overlap の重複を liveId+messageId の canonical key で排除

- [`src/lib/ndgrMessageDedupe.js`](../src/lib/ndgrMessageDedupe.js)

### 応援レーン集約(誰が候補か)  〔応援 / 集約〕
保存コメント行を userId 単位に畳み込みレーン候補を作る唯一の集約正本(popup/venue 共通)

- [`src/lib/userLaneCandidatesFromStorage.js`](../src/lib/userLaneCandidatesFromStorage.js)

### 人物タイル描画(丸サムネ)  〔応援 / 描画〕
popup 応援アイコン列の「1人ぶんのタイル(丸サムネ+ID+名前)」生成の正本 DOM ビルダー

- [`src/lib/personTileDom.js`](../src/lib/personTileDom.js)

### 応援レーンタイル→発言一覧(comeview 詳細)  〔応援 / コメント / 表示〕
popup の応援レーンのタイルを素クリックすると、その人のこの配信での全発言(記録済み)を comeview のユーザー詳細で時系列表示(既存経路に乗せるだけ・新パネル無し)。Ctrl/中クリックは従来のユーザーページ。純関数=comeviewUserDetailLink・委譲配線=wireLaneUserDetailOpen・受け口=comeview-entry(v0.1.1515)

- [`src/lib/comeviewUserDetailLink.js`](../src/lib/comeviewUserDetailLink.js)
- [`src/extension/popup/wireLaneUserDetailOpen.js`](../src/extension/popup/wireLaneUserDetailOpen.js)
- [`src/extension/comeview-entry.js`](../src/extension/comeview-entry.js)

### 会場の席割り  〔会場 / 席〕
150席上限+入れ替えで席を割り当てる。席資格(venueParticipantKey)もここ

- [`src/lib/venueSeats.js`](../src/lib/venueSeats.js)

### 背景群衆(来場者数の表現)  〔会場 / 色 / 描画〕
席に出せない来場者数(PV)を背景群衆 Canvas の密度で描く

- [`src/lib/crowdRasterizer.js`](../src/lib/crowdRasterizer.js)

### 新しい版の案内(右上の赤い数字)  〔更新 / 案内〕
ストア版に新しい版が届いたとき、横の欄・会場・コメント一覧の右上に赤い数字つきのアイコンを出す。覚えるのは裏方の storeUpdateReady.js、判定は updateReady.js

- [`src/extension/updateBadge.js`](../src/extension/updateBadge.js)
- [`src/extension/storeUpdateReady.js`](../src/extension/storeUpdateReady.js)
- [`src/lib/updateReady.js`](../src/lib/updateReady.js)

### 読み上げのミュートとマイクの音声入力  〔読み上げ / 音声 / コメント〕
ミュートは会場・横の欄・コメント一覧の同じボタンで、全画面の読み上げと効果音をすぐ止める。発言欄のマイク(りんくの顔)は話した言葉を欄に入れるだけで送信しない。横の欄からは押したときだけ配信タブに dist/voice-input.js を入れる

- [`src/extension/soundHush.js`](../src/extension/soundHush.js)
- [`src/extension/muteButton.js`](../src/extension/muteButton.js)
- [`src/extension/voiceInputButton.js`](../src/extension/voiceInputButton.js)
- [`src/extension/voiceInputSession.js`](../src/extension/voiceInputSession.js)
- [`src/extension/voiceInputRemote.js`](../src/extension/voiceInputRemote.js)
- [`src/extension/voice-input-entry.js`](../src/extension/voice-input-entry.js)

### 読み上げ(再生/キュー/年齢ゲート)  〔読み上げ / 音声〕
コメント読み上げの再生・キュー上限・年齢ゲート・ロード状態

- [`src/lib/voicePlayer.js`](../src/lib/voicePlayer.js)
- [`src/lib/voiceReadQueue.js`](../src/lib/voiceReadQueue.js)
- [`src/lib/voiceAgeGate.js`](../src/lib/voiceAgeGate.js)

### 会場読み上げ診断(遅延の切り分け)  〔読み上げ / 診断 / 集約〕
会場モード(comeview)の読み上げ待機件数/間引き/最終発話/合成msを観測し KEY_VOICE_DIAG 経由で status 速報へ集約。「たまに遅れる」の真因(キュー詰まり/合成遅延)を F12 不要で割る純観測

- [`src/lib/voiceDiag.js`](../src/lib/voiceDiag.js)
- [`src/lib/voiceDiagKey.js`](../src/lib/voiceDiagKey.js)
- [`src/extension/comeview-entry.js`](../src/extension/comeview-entry.js)
- [`src/extension/status-entry.js`](../src/extension/status-entry.js)

### パネル描画診断(白化/ローディング固着)  〔表示 / 診断 / 白フラッシュ〕
popup/埋め込みパネルの paint 所要ms・描画見送り・【パネルが白(未描画)か】【ローディング幕が継続中か】を nls_perf_diag_<lv> に観測し status 速報へ。「スクロールで白・放置で固着」を DOM/F12 不要で切り分ける純観測

- [`src/lib/perfDiag.js`](../src/lib/perfDiag.js)
- [`src/extension/popup-entry.js`](../src/extension/popup-entry.js)
- [`src/extension/status-entry.js`](../src/extension/status-entry.js)

### ギフト投擲演出  〔ギフト / 演出〕
会場でギフト/広告を投げ主サムネから中央映像へ投げる演出の純関数群

- [`src/lib/giftThrowProjectile.js`](../src/lib/giftThrowProjectile.js)

### 吹き出し寿命管理  〔会場 / 吹き出し〕
会場の吹き出しの表示上限・追い出し(eviction)ライフサイクル

- [`src/lib/venueBubbleLifecycle.js`](../src/lib/venueBubbleLifecycle.js)

### HTMLレポート生成  〔レポート〕
マーケ/イベント順位/タイムライン等を1枚の HTML レポートに組み立てる(popup-entry 内)

- [`src/extension/popup-entry.js`](../src/extension/popup-entry.js)

### レポートのコメント源(全件storage)  〔レポート / コメント / 記録〕
HTML/メディアキットレポートは storage の全件(IDB→チャンク→テール)を読む。popup を当該配信で開いていても表示用キャップ済みエントリで上書きしない(v0.1.853 断線根治)。空のときだけ表示エントリにフォールバック

- [`src/lib/pickCommentsForExport.js`](../src/lib/pickCommentsForExport.js)
- [`src/extension/popup-entry.js`](../src/extension/popup-entry.js)

### レポート内容プレビュー(DL前のリアルタイム可視化)  〔レポート / 診断 / 集約〕
HTML/マーケ/メディアキットの主要KPI(本文数/コメントした人=gap正本/分速/ヘビー・一度きり%/来場/沈黙視聴者推定)をレポートが使う純関数(aggregateMarketingReport/analyzeAudienceEngagementGap)で集計し、保存せず status 速報へ。popup が KEY_REPORT_PREVIEW へ15秒間引き publish→status が読む(voiceDiag と同じ storage ブリッジ)。過小集計を保存前に発見できる純観測(v0.1.858)。「コメントした人」はレポート本体と同じ gap.uniqueCommenters を正本に統一(v0.1.859・marketing の uniqueUsers は匿名で過大なので表示しない)

- [`src/lib/reportPreview.js`](../src/lib/reportPreview.js)
- [`src/lib/reportPreviewKey.js`](../src/lib/reportPreviewKey.js)
- [`src/lib/reportPreviewPublish.js`](../src/lib/reportPreviewPublish.js)
- [`src/extension/popup-entry.js`](../src/extension/popup-entry.js)
- [`src/extension/status-entry.js`](../src/extension/status-entry.js)

### ページ翻訳で拡張の文字が書き換わらないようにする  〔表示 / 診断〕
配信ページに足す部品の根元は noPageTranslate.js の appendPageUi を通す。書き換わった数は pageTranslateProbe.js(状態ページのカード page-translate)。印の付け忘れは静的な試験と、どの e2e の終わりにも走る pageTranslateGuard.js が赤にする

- [`src/lib/noPageTranslate.js`](../src/lib/noPageTranslate.js)
- [`src/lib/pageTranslateProbe.js`](../src/lib/pageTranslateProbe.js)
- [`src/lib/noPageTranslate.wiring.test.js`](../src/lib/noPageTranslate.wiring.test.js)
- [`tests/e2e/pageTranslateGuard.js`](../tests/e2e/pageTranslateGuard.js)
- [`tests/e2e/page-translate.spec.js`](../tests/e2e/page-translate.spec.js)

### 応援レーンのタイル3行目(🎁pt/📣pt/💬件)  〔表示 / 応援レーン〕
popup が laneTileStats.js で1回だけ合成し(💬=拡張記録/🎁📣=公式koken・nicoadの公開pt)、鏡(laneMirror.js の stats)で②会場・③別窓へ運ぶ。renderStoryUserLaneDom.js が meta の data-stats 属性だけで描く(DOM+0・鍵に入れない=ちらつき不変)。描かない3経路は syncStoryUserLaneStatsInPlace で追従。ギフト増分(+N pt・koken標本間差分)と熱い人(+N件・直近60秒のコメント増分=laneHeatTracker)も同じ器(data-pulse)。札が意味どおりかは lanePulseProbe(状態ページのカード lane-pulse-stale)と e2e の正解照合が見張る

- [`src/lib/laneTileStats.js`](../src/lib/laneTileStats.js)
- [`src/lib/laneHeatTracker.js`](../src/lib/laneHeatTracker.js)
- [`src/lib/lanePulseProbe.js`](../src/lib/lanePulseProbe.js)
- [`tests/e2e/pop-lane-pulse-truth.spec.js`](../tests/e2e/pop-lane-pulse-truth.spec.js)
- [`scripts/lane-pulse-mutants.mjs`](../scripts/lane-pulse-mutants.mjs)
- [`src/lib/commentDeltaTier.js`](../src/lib/commentDeltaTier.js)
- [`src/lib/laneMirror.js`](../src/lib/laneMirror.js)
- [`src/lib/venueLaneMirrorSupply.js`](../src/lib/venueLaneMirrorSupply.js)
- [`src/extension/story/renderStoryUserLaneDom.js`](../src/extension/story/renderStoryUserLaneDom.js)

### 公式「本家コメ」チップの速さ(+N/分)  〔表示 / リアルタイム〕
paintOfficialNicoStatsStrip(popup-entry.js)が公式コメント累計の実測(値が変わったときだけ標本)を officialCommentRate.js に積み、20秒以上離れた2標本の差を「+66/分」としてチップ隣の span に出す。補間はしない・出せない間は空(span ごと非表示)・配信切替で標本を捨てる。officialNicoStatsStripDigest.js は無変更

- [`src/lib/officialCommentRate.js`](../src/lib/officialCommentRate.js)
- [`src/extension/popup-entry.js`](../src/extension/popup-entry.js)

### スマホ版の利用者ごとの鍵(発行・削除・上限)  〔スマホ / WEB公開 / サーバー〕
POST /api/device で利用者ごとに deviceId・writeKey(サーバーはハッシュだけ保持)・閲覧トークンを発行、?action=rotate で閲覧URLを作り直し、DELETE で本体・ETag・鍵を消す。/api/status は x-device-id+x-write-key のとき書き込み先をサーバーが鍵から決め(他人の閲覧トークンへ書けない)、利用者ごと1日4,000回・全体上限で429、診断の全文(statusReport/fastDiag)を落として保存。保存は24時間。判定は deviceAuth.js、乱数・ハッシュ・Redis は deviceStore.js(v0.1.1730)。拡張側は同意 ON・共有キーなしのとき statusDeviceCred.js が鍵をもらい(Web Locks で1つ)、送信は devicePublishCredentials.js が決めた鍵で送る(共有キー優先)。同意 OFF で DELETE→鍵を消す・401 で鍵を捨ててもらい直す(v0.1.1731)。状態画面の「📱 スマホで見る」スイッチ(同意・閲覧URL・URLの作り直し)は statusSmartphoneCard.js(v0.1.1732)。送信担当はサイドパネルに加え watch ページ埋め込みのパネル(popup-entry.js・受動ビュー以外)にも置き、送信担当は document.hidden で止めない=サイドパネルを閉じても送り続ける(v0.1.1733)

- [`api/device.js`](../api/device.js)
- [`api/status.js`](../api/status.js)
- [`src/lib/deviceAuth.js`](../src/lib/deviceAuth.js)
- [`src/server/deviceStore.js`](../src/server/deviceStore.js)
- [`src/lib/devicePublishCredentials.js`](../src/lib/devicePublishCredentials.js)
- [`src/extension/statusDeviceCred.js`](../src/extension/statusDeviceCred.js)
- [`src/extension/status-entry.js`](../src/extension/status-entry.js)
- [`src/extension/statusPublisherHost.js`](../src/extension/statusPublisherHost.js)
- [`src/extension/statusSmartphoneCard.js`](../src/extension/statusSmartphoneCard.js)
- [`src/extension/popup-entry.js`](../src/extension/popup-entry.js)
- [`src/lib/statusPublisherPlan.js`](../src/lib/statusPublisherPlan.js)

### 拡張なしでスマホから見る(放送URL・ファンにも公開)  〔スマホ / サーバー〕
①開始画面(/phone)に放送URLを貼る→/live?lv= で1配信だけその場で取る(api/live-ranking.js の ?lv=・60秒置き場・SET NX で1本)・一覧に無ければ mergePinnedLive で足す(v0.1.1822)。②配信者の「👥 ファンにも公開」で読むだけの fan_… リンク(api/status.js ?action=fan・GET ?v=fan_ は配信者の最新を読むだけ・目印を置かない・CDN 5秒・リアルタイムは1時間の人数と月の総数で止める)(v0.1.1823)。③iPhone アプリだけの「💬 コメントを流す」=端末がニコニコから直接受け取る(watch/view/segment は CapacitorHttp・握手は WebView の WebSocket・読み方は公開の型どおりの ndgrLiveFollow・サーバーへ送らない)(v0.1.1824)。④アプリでは URL を貼るとすぐ会場(席・応援者トップ・新着・場の空気)が開く

- [`api/live-ranking.js`](../api/live-ranking.js)
- [`src/lib/phoneStartLink.js`](../src/lib/phoneStartLink.js)
- [`app/phone.js`](../app/phone.js)
- [`src/lib/fanLink.js`](../src/lib/fanLink.js)
- [`src/server/fanLinkApi.js`](../src/server/fanLinkApi.js)
- [`src/extension/fanLinkClient.js`](../src/extension/fanLinkClient.js)
- [`src/extension/statusSmartphoneCard.js`](../src/extension/statusSmartphoneCard.js)
- [`src/extension/liveDirectComments.js`](../src/extension/liveDirectComments.js)
- [`src/lib/ndgrLiveFollow.js`](../src/lib/ndgrLiveFollow.js)
- [`app/phone-live-list.js`](../app/phone-live-list.js)
- [`app/live-app.js`](../app/live-app.js)
- [`app/live-view-venue.js`](../app/live-view-venue.js)
- [`src/lib/phoneVenueModel.js`](../src/lib/phoneVenueModel.js)

### スマホから生放送にコメント(PC中継)  〔スマホ / コメント送信 / サーバー〕
スマホのWEB版の本物の入力欄(popup-entry.js の submitComment)が、受動ビューで globalThis.__nlsWebCommentRelay があるときだけ /api/post に預ける(拡張の中では常に null=PCの送信経路は不変)。サーバー(api/post.js)は投稿用の鍵(#pk=・ハッシュだけ保存)で照合し待ち行列に最長60秒・20秒8件まで。PCの送信担当(status.html?publisher=1)の phonePostRelay.js がふだん10秒/入力中2秒で取りに行き、NLS_POST_COMMENT で放送タブのコメント欄から投稿して結果を返す。スマホは接続の帯と ⏱→✓→✓✓(放送のコメントに流れたのを鏡で確認)の印を app/live-view-post.js で出す。PC の「✍️ スマホからコメントする」スイッチ・自分専用URL・QR は statusSmartphoneCard.js。判定は phonePost.js(v0.1.1734)

- [`api/post.js`](../api/post.js)
- [`src/lib/phonePost.js`](../src/lib/phonePost.js)
- [`src/extension/phonePostRelay.js`](../src/extension/phonePostRelay.js)
- [`app/live-view-post.js`](../app/live-view-post.js)
- [`src/extension/statusSmartphoneCard.js`](../src/extension/statusSmartphoneCard.js)
- [`src/extension/popup-entry.js`](../src/extension/popup-entry.js)

### 応援ライブビュー(リアルタイム盛り上がり・新規タブ)  〔表示 / リアルタイム / レポート〕
ちくらんカードの「🔥応援ライブビューを開く」で live-view.html?lv=... を新規タブで開く(chrome.runtime.getURL)。chrome.storage を2秒購読し盛り上がり🔥(分速→computeHeatLevel)/応援者ランキング🏆(配信者タイル先頭)/🔗りんく列(数値ID+個人サムネ・categorizeUsersForThumbGrid)/🎁ギフト列(nls_gift_users_<lv>・buildGiftThrowerLaneEntries)/コメント数/来場をリアルタイム再描画。配色は popup(dark)の正確な変数に完全一致。データ取得を createLiveViewDataSource に隔離=将来サーバー公開版(拡張不要で URL 閲覧)へ移植可能(描画は不変)。Web/iOS/Android への土台(v0.1.871-875)

- [`extension/live-view.html`](../extension/live-view.html)
- [`src/extension/live-view-entry.js`](../src/extension/live-view-entry.js)
- [`src/lib/heatLevel.js`](../src/lib/heatLevel.js)
- [`src/lib/userThumbGrid.js`](../src/lib/userThumbGrid.js)
- [`src/lib/userLaneMergeGiftThrowers.js`](../src/lib/userLaneMergeGiftThrowers.js)

### 盛り上がり判定(熱量・移植可能な純関数)  〔リアルタイム / 集計 / 表示〕
分速コメントから盛り上がり段階(idle/warm/hot/blazing)+スコア(バー幅%)を出す純関数 computeHeatLevel。拡張API非依存=Web/モバイルでそのまま再利用。閾値 8/30/100 per 分・score=min(100,cpm/2)。負/NaN は idle(v0.1.871)

- [`src/lib/heatLevel.js`](../src/lib/heatLevel.js)

### 診断/ちくらん タブ+カードクリックで応援者展開  〔診断 / 表示 / ナビ〕
状態ページ【上部ナビ(.map-nav・地図リンクと同列)】に「📊診断/🏆ちくらん」切替を統合(v0.1.870)。body.tab-chikuran で診断系レーンを CSS 非表示・配信カードに集中。各配信カードに details「🏆応援者ランキングを見る」=クリックで topSupporters を🥇🥈🥉展開。応援者データは popup で開いている配信ぶんだけ(reportPreview.liveId 一致)=その配信は展開・他は popup で開く案内(死にリンクにしない)。signature に reportPreview を含めて応援者到着時にカード再構築。将来の Kimito Link ランキングの入口(v0.1.869)

- [`src/extension/status-entry.js`](../src/extension/status-entry.js)
- [`extension/status.html`](../extension/status.html)
- [`src/lib/supporterRanking.js`](../src/lib/supporterRanking.js)

### ちくらん風 配信カード(サムネ+来場+コメント+ギフト)  〔診断 / 表示 / レポート〕
ニコ生公式「注目番組ランキング(ちくらん)」風に、状態ページの配信カード上部へ サムネ画像+配信者名+タイトル+経過/来場/コメント/ギフト を1段表示。表示モデルは純関数 buildChikuranCardModel が正本(取れない値は null=空欄を0と偽らない・サムネ無しは枠+🎥・img onerror で壊れ画像を消す)。サムネ URL は snapshot.thumbnailUrl(og:image/channel thumb・summarizeOneLive が中継)。CSP は img-src 無指定で nicovideo CDN 画像を許可(既存 avatar と同じ)。健康チェック/詳細/放送ボタンは下に残す(v0.1.866)

- [`src/lib/chikuranCard.js`](../src/lib/chikuranCard.js)
- [`src/extension/status-entry.js`](../src/extension/status-entry.js)
- [`src/extension/content-entry.js`](../src/extension/content-entry.js)

### 応援者ランキング(ちくらん風・将来の Kimito Link ランキング)  〔レポート / 診断 / 表示〕
視聴中1配信の「コメントした人」を件数順に🥇🥈🥉付きで表示(段階A)。aggregateMarketingReport.topUsers(件数順・既存)を整形=新規取得ゼロ。匿名(a:hash/anon:/空)は「(匿名)」と明記し過大を予告(信頼度メーターと同方針)。0件除外。reportPreview の record に topSupporters として同梱し popup→storage→status の既存ブリッジに乗る(新規キー無し)。将来は複数配信横断の累計(段階B)へ拡張する土台(v0.1.865)

- [`src/lib/supporterRanking.js`](../src/lib/supporterRanking.js)
- [`src/lib/reportPreview.js`](../src/lib/reportPreview.js)
- [`src/extension/status-entry.js`](../src/extension/status-entry.js)

### 状態→放送の導線(配信カードから watch へ)  〔診断 / 表示 / ナビ〕
状態ページの配信ごとカードに「放送へ行く」状態別ボタン。今そのタブを開いていれば tabs.update で切替(別ウィンドウは windows.update で前面化)・無ければ tabs.create で新規タブ・終了済みは「終了済み」と予告して開く。切替失敗(タブ閉鎖)は新規タブにフォールバック=押しても何も起きないを構造的に潰す。lv 不正はボタンを出さない(死にリンク回避)。判定は純関数 pickOpenAction が正本・新規storage/ページ/権限ゼロ(tabs 既存)。星野ロミ式会議で A案採用(v0.1.864)

- [`src/lib/watchLink.js`](../src/lib/watchLink.js)
- [`src/extension/status-entry.js`](../src/extension/status-entry.js)

### 数字の自己矛盾の自動検知(self-verifying)  〔診断 / レポート / 記録〕
状態速報が自分の出した数字どうしを照合し、論理的に不可能/桁違いの食い違いを⚠に出す。コメントした人>来場・のべ別キー>本文数・レポート本文が記録総数の半分未満(過小集計の疑い)・記録が公式を大きく上回る(別配信混入/二重計上の疑い)・公式値の DOM↔NDGR 乖離(ギフトpt/広告pt が2経路で食い違う・v0.1.863)。人が目で照合しなくても診断が自動で気づく(v0.1.859・statusActionAdvisor の対処カードに統合)

- [`src/lib/numberConsistency.js`](../src/lib/numberConsistency.js)
- [`src/lib/statusActionAdvisor.js`](../src/lib/statusActionAdvisor.js)

### 診断の信頼度メーター(数値の意味注釈)  〔診断 / レポート / 表示〕
各数値に「どういう意味か・どれだけ信頼できるか」の短い注釈を付け、確定値と推定値・正本と過大値の取り違えを防ぐ。コメントした人=匿名主体なら推定寄り(NDGR未受信は更に不確か)・のべ別キー=匿名で過大・沈黙視聴者=推定・取得率=backfill中は暫定。NDGR接続/uid率/backfill状態から機械的に決まるものだけ(推測の信頼度を盛らない)。reportPreview の速報行に統合(v0.1.861)

- [`src/lib/metricConfidence.js`](../src/lib/metricConfidence.js)
- [`src/lib/reportPreview.js`](../src/lib/reportPreview.js)
- [`src/extension/status-entry.js`](../src/extension/status-entry.js)

### 時系列トレンド(スナップショットで見えない劣化検知)  〔診断 / 記録 / 集約〕
status が主要KPI(記録/公式/取得率/来場)を30秒間引きで storage リング(KEY_STATUS_TREND・上限120点≈1時間)に積み、analyzeTrend が「記録が止まっている(公式だけ増える=取りこぼし)」「取得率が単調に下がり続け>=10pt低下」を時間変化で検知。瞬間のスナップショットでは正常に見える劣化を捕まえる診断3層目(信頼度メーター=値の意味/自己矛盾=瞬間の食い違い/トレンド=時間変化)。statusActionAdvisor の対処カードに統合(v0.1.862)

- [`src/lib/statusTrend.js`](../src/lib/statusTrend.js)
- [`src/lib/statusTrendKey.js`](../src/lib/statusTrendKey.js)
- [`src/extension/status-entry.js`](../src/extension/status-entry.js)
- [`src/lib/statusActionAdvisor.js`](../src/lib/statusActionAdvisor.js)

### 状態速報の整形  〔レポート / 診断〕
記録件数・取得率・バックフィル進捗・レーン状態などの状態テキストを整形

- [`src/lib/statusFormat.js`](../src/lib/statusFormat.js)

### 記録件数の単調化(減らない表示)  〔記録 / コメント〕
per-live ゲートで記録件数の表示が後退しないようにする

- [`src/lib/monotonicCommentCount.js`](../src/lib/monotonicCommentCount.js)

### storage キー定義  〔storage〕
chrome.storage のキー名の正本(nls_comments_<lv> 等)

- [`src/lib/storageKeys.js`](../src/lib/storageKeys.js)

### AI診断の状態速報集約  〔診断 / レポート / 集約〕
popup の AI診断コピー固有情報を別キーへ書き、status.html(状態速報)の AI共有まとめに集約。status を見れば全部わかる

- [`src/lib/aiSharePopupDiagKey.js`](../src/lib/aiSharePopupDiagKey.js)
- [`src/extension/status-entry.js`](../src/extension/status-entry.js)

### 状態速報の全体マインドマップ  〔診断 / レポート / マインドマップ〕
status.html を開けば今の状態を枝(概要/コメント取得/北極星/過去ログ/健全性/popup診断)で俯瞰。🟢🟡🔴⚪ の badge 付き折りたたみツリー(外部依存ゼロ)

- [`src/lib/statusMindmapModel.js`](../src/lib/statusMindmapModel.js)
- [`src/extension/status-entry.js`](../src/extension/status-entry.js)

### 状態速報の対処カード(症状→原因→次の一手)  〔診断 / 対処 / 自己解決〕
既知パターン辞書で fastDiag/popupDiag を照合し「症状→原因(推定)→次の一手」を重大度順カードで提示。直せない原因は status の外と正直に出す(COUNCIL status-allinone)

- [`src/lib/statusActionAdvisor.js`](../src/lib/statusActionAdvisor.js)
- [`src/extension/status-entry.js`](../src/extension/status-entry.js)

### サイト健全性検証(リンク切れ防止)  〔Web / 健全性 / リンク〕
公開ページ(LP/記事/docs)の相対内部リンク先がディスクに実在するか静的照合。外部リンクは叩かない(依存/プライバシー/速度ゼロ)。docs/site-health.md に出力・腐り検知

- [`src/lib/siteLinkHealth.js`](../src/lib/siteLinkHealth.js)
- [`scripts/site-health.mjs`](../scripts/site-health.mjs)

### 影響範囲マップ(変えたら何が壊れるか)  〔影響範囲 / 依存図 / 実装前ゲート〕
esbuild の import 到達グラフを逆引きし「このファイルを変えたら、どの機能(entry)が壊れうるか」を波及機能数の降順で一覧。docs/feature-map/impact-map.md。新規ビルド/依存ゼロ(reach 再利用)

- [`scripts/feature-map.mjs`](../scripts/feature-map.mjs)
- [`docs/feature-map/impact-map.md`](../docs/feature-map/impact-map.md)

### 全体マップ(全地図への入口)  〔ハブ / 入口 / 地図〕
地図・診断・検証への唯一の入口ハブ。「どこを直す/何が壊れる/今の状態/壊れてないか/公開記事」を1枚から辿れる。迷ったらここ起点(AGENTS.md §10)

- [`docs/MAP.md`](../docs/MAP.md)

### 影響範囲ゲート(規律を自動化)  〔影響範囲 / 自動ゲート / 再発防止〕
星野ロミ式「規律を自動ゲートに」。diff から影響大(複数機能波及)の変更ファイルを検出し波及先機能を列挙。警告のみ(摩擦ゼロ)・--strict で exit1。AGENTS.md §10 のルールを diff 発火に

- [`scripts/impact-check.mjs`](../scripts/impact-check.mjs)
- [`docs/feature-map/impact-map.json`](../docs/feature-map/impact-map.json)

### ランキング(/live/)の X シェア  〔LP / 公開 / ランキング〕
各配信の stats 行に <a class="share-x">(X Web Intent・JS ゼロ)。?lv= で該当配信を先頭固定(pinLiveFirst)。本文は liveShareText(中立・数値なし・60字以内)、URL は buildXIntentUrl(safeHttpUrl 検疫)。OG 画像は tools/gen-og-live-ranking.py。計器なし(privacy §14-2)(v0.1.1510)

- [`src/lib/xIntentUrl.js`](../src/lib/xIntentUrl.js)
- [`src/lib/liveRankingView.js`](../src/lib/liveRankingView.js)
- [`src/extension/live-ranking-entry.js`](../src/extension/live-ranking-entry.js)
- [`tsuioku-no-kirameki/live/index.html`](../tsuioku-no-kirameki/live/index.html)
- [`tools/gen-og-live-ranking.py`](../tools/gen-og-live-ranking.py)

### ランキング(/live/)のコメント件数集計  〔LP / 公開 / ランキング / コメント / 集計〕
3枠目「コメントで応援した人」。GitHub Actions(live-ranking.yml の tally ジョブ)が watch HTML→視聴セッション握手→NDGR を crawlNdgrBackward で遡り、ndgrChatsToMergeRows→createCommentTally で【件数だけ】数えて POST(?ingest=comments)。本文・時刻は保存しない。匿名(184)も件数順にそのまま(匿名NNN＋identicon)。GET 側は attachComments が lives[i].comment に合流(v0.1.1511)。v0.1.2173 から --loop-seconds 390 で 1 run の中で約60秒ごとに新しい側だけ数えて保存(新しく一覧に入った配信を先に・前の結果は持ち越す・viewUri はメモリだけ・state は最後の回だけ POST・純ロジックは liveTallyLoop.js)。v0.1.2174: 前回の高水位より新しい行だけを別に数えた recent(前回の集計から増えたコメント)を entry に載せる・未集計の配信は短い上限で先に数えて表示用だけ先に POST

- [`src/lib/liveCommentTally.js`](../src/lib/liveCommentTally.js)
- [`src/lib/liveTallyLoop.js`](../src/lib/liveTallyLoop.js)
- [`scripts/live-comment-tally.mjs`](../scripts/live-comment-tally.mjs)
- [`api/live-ranking.js`](../api/live-ranking.js)
- [`src/lib/liveRankingView.js`](../src/lib/liveRankingView.js)
- [`src/extension/live-ranking-entry.js`](../src/extension/live-ranking-entry.js)
- [`.github/workflows/live-ranking.yml`](../.github/workflows/live-ranking.yml)

### ランキング(/live/)ギフト増分バッジ  〔LP / 公開 / ランキング / ギフト / 表示〕
公開ギフト順位表を前回の取得と引き算し、増えた数値 uid の行だけに「+Npt」と帯色を表示。ギフト列見出しにも合計増分を添える。15分超の間隔・匿名行・新規ランクインは差分を発明せず静かに除外する

- [`src/lib/liveGiftPulse.js`](../src/lib/liveGiftPulse.js)
- [`src/extension/live-ranking-entry.js`](../src/extension/live-ranking-entry.js)
- [`tsuioku-no-kirameki/live/index.html`](../tsuioku-no-kirameki/live/index.html)

### ランキング(/live/)4段アイコン列  〔LP / 公開 / ランキング / 応援 / 表示〕
既存のサムネ付き段・名前段にギフト段と匿名コメント段を加え、公開順位表とコメント集計を4段のアイコン列として表示する。段ごとの人数・名無し人数・匿名の超過人数を正直に示し、同じ uid は段ごとの追跡器で入場/増分を控えめに知らせる

- [`src/lib/liveLaneBuckets.js`](../src/lib/liveLaneBuckets.js)
- [`src/extension/live-ranking-entry.js`](../src/extension/live-ranking-entry.js)
- [`tsuioku-no-kirameki/live/index.html`](../tsuioku-no-kirameki/live/index.html)

### ランキング(/live/)ホバーで直近の発言  〔LP / 公開 / ランキング / コメント〕
「コメントで応援した人」の名前にマウスを乗せると、その人の直近発言(最大5件)をその場で NDGR から浅く取って小さなカードで出す。POST /api/live-recent-comments が watch HTML→握手(nicoliveGuest)→crawlNdgrBackward を浅く回して byUid を返す。本文は Redis に保存せずサーバのメモリに最長60秒だけ。カード HTML は純関数 buildRecentCardHtml。行全体を1つの <a class="rank-link"> にまとめる変更も同段(v0.1.1514)

- [`api/live-recent-comments.js`](../api/live-recent-comments.js)
- [`src/server/nicoliveGuest.js`](../src/server/nicoliveGuest.js)
- [`src/lib/liveRecentHoverCard.js`](../src/lib/liveRecentHoverCard.js)
- [`src/extension/live-ranking-entry.js`](../src/extension/live-ranking-entry.js)
- [`tsuioku-no-kirameki/live/index.html`](../tsuioku-no-kirameki/live/index.html)

### 紅白歌枠合戦2026のイベントpt応援ランキング  〔LP / 公開 / ランキング / 紅白〕
/live/ の中と /live/event/<id>/、/live/event/<id>/u/<ユーザーID>/。いまのイベントは日付で選ぶ。古い /live/kouhaku/ は紅白へ転送。出典はレジストリの公式ページだけ。サーバが JST 16:30、失敗時のみ 19:30 にイベントごと最大2回取得し、ブラウザは /api/kouhaku-ranking だけを読む。新しいイベントは src/lib/eventRanking/registry.js に1件足す。アイコンは公式HTMLの公開 usericon、無ければユーザーIDから組み立て、失敗時は blank.jpg。共有は X と LINE(https、openExternalBrowser=1)。定期実行は .github/workflows/kouhaku-ranking.yml。紅白の保存は Upstash の kouhaku:v1:*。無ければ同梱シード

- [`src/lib/eventRanking/registry.js`](../src/lib/eventRanking/registry.js)
- [`src/lib/kouhaku/parse.js`](../src/lib/kouhaku/parse.js)
- [`src/lib/kouhaku/icon.js`](../src/lib/kouhaku/icon.js)
- [`src/lib/kouhaku/policy.js`](../src/lib/kouhaku/policy.js)
- [`src/lib/kouhaku/job.js`](../src/lib/kouhaku/job.js)
- [`src/server/kouhakuOfficialPage.js`](../src/server/kouhakuOfficialPage.js)
- [`src/server/kouhakuRead.js`](../src/server/kouhakuRead.js)
- [`api/kouhaku-ranking.js`](../api/kouhaku-ranking.js)
- [`api/kouhaku-og.js`](../api/kouhaku-og.js)
- [`api/kouhaku-og-image.js`](../api/kouhaku-og-image.js)
- [`tsuioku-no-kirameki/live/index.html`](../tsuioku-no-kirameki/live/index.html)
- [`tsuioku-no-kirameki/live/event/index.html`](../tsuioku-no-kirameki/live/event/index.html)
- [`tsuioku-no-kirameki/assets/js/kouhaku-board.js`](../tsuioku-no-kirameki/assets/js/kouhaku-board.js)
- [`.github/workflows/kouhaku-ranking.yml`](../.github/workflows/kouhaku-ranking.yml)
- [`vercel.json`](../vercel.json)

### ランキング(/live/)の配信ごと OGP  〔LP / 公開 / ランキング〕
vercel.json が「?lv= あり∧カード用クローラー UA」だけ /api/live-og へ rewrite。api は live:ranking:latest から該当配信を引き、数字(来場・コメント・ギフト・広告)を description と焼いた JPEG に出す(0/欠落は省く)。焼き画像がある lv(R2 の置き場へ HEAD)は og:image=/api/live-og-image?lv=(1200x630・配信サムネ＋数字帯・R2 へ 302)、無ければサムネ直。画像は GitHub Actions(og ジョブ)が live-og-bake.mjs→og-live-compose.py(Pillow)で焼き、OIDC 認証で R2(og.tsuioku-no-kirameki.com・workers/og-image・30 日で消える)へ PUT。api はニコ生へ fetch しない・no-store。人間は静的 /live/。支援者名・コメント本文・個別ポイントは出さない(v0.1.1519)

- [`api/live-og.js`](../api/live-og.js)
- [`api/live-og-image.js`](../api/live-og-image.js)
- [`src/lib/liveOgHtml.js`](../src/lib/liveOgHtml.js)
- [`src/lib/liveOgStats.js`](../src/lib/liveOgStats.js)
- [`src/lib/liveRankingView.js`](../src/lib/liveRankingView.js)
- [`scripts/live-og-bake.mjs`](../scripts/live-og-bake.mjs)
- [`tools/og-live-compose.py`](../tools/og-live-compose.py)
- [`.github/workflows/live-ranking.yml`](../.github/workflows/live-ranking.yml)
- [`workers/og-image/worker.js`](../workers/og-image/worker.js)
- [`vercel.json`](../vercel.json)

### dist 鮮度ゲート(buildId無限差分ループ根治)  〔出荷 / ゲート / dist / ビルド〕
pre-pushのbuild再実行でbuildIdタイムスタンプが毎回変わりdist差分が無限に再発していた問題を根治。esbuildのmetafileから実際のバンドル入力のgit blob shaを集めた指紋(.dist-fingerprint.json・buildIdを含まない)をbuild.mjsが書き、pre-commit(--index)/pre-push(--pushed)/CI(--ref HEAD)がこの指紋だけを照合してbuildを再実行しない。NL_BUILD_ID(buildAgeCell.jsが依存する時刻計器)は無変更。council-fable設計(docs/dist-fingerprint-gate-DESIGN.md・v0.1.1538)

- [`src/lib/distFingerprint.js`](../src/lib/distFingerprint.js)
- [`scripts/check-dist-fresh.mjs`](../scripts/check-dist-fresh.mjs)
- [`scripts/build.mjs`](../scripts/build.mjs)
- [`.husky/pre-push`](../.husky/pre-push)
- [`.husky/pre-commit`](../.husky/pre-commit)

### 横断応援者ランキング(デバイス内・段B)  〔応援 / ランキング / マーケ〕
過去N配信+今回を横断して「少数固定・複数配信を横断して応援してくれている人」をコメント数順に可視化。indexPastUsers(横断集計)→buildSupporterRanking(既存の単一配信専用ランキング関数・無改変)を呼び、broadcastCount(横断配信数)を外側で合成。marketing-export.html側(heavyMktガード配下・明示トリガー時のみ)に新規セクションとして描画し、応援レーン描画経路(renderStoryUserLane等)や自律tick(popup-entry.js:15762)は一切通さない。公開・集約はせずこのPC内で完結(上位計画 elegant-crunching-quokka.md 段B・2026-09-22)

- [`src/lib/crossSupporterRanking.js`](../src/lib/crossSupporterRanking.js)
- [`src/lib/commenterHistoricalAnalytics.js`](../src/lib/commenterHistoricalAnalytics.js)
- [`src/lib/supporterRanking.js`](../src/lib/supporterRanking.js)
- [`src/lib/marketingChartsHtml.js`](../src/lib/marketingChartsHtml.js)

### /live/ コメント速度演出・応援者チップ・熱いチップ  〔LP / 公開 / ランキング / コメント / 表示〕
配信カードの番組合計コメント数だけを60秒ごとの実測値の間で線形補間し、実測2点から求めた「+N/分」と脈拍レーンを表示する。レーンには既存の応援者一覧(commentRows/supporterRows)から名前・丸サムネ・種別(💬/🎁/📣)だけを巡回キューで流す(本文は一切含めない・AGENTS.md §3.3・council-fable 2026-09-30で本文表示は却下)。直近実測2点間でコメント件数が増えた人は「熱いチップ」(+N件バッジ・拡大表示)として優先的に流れる(既存のギフト増分差分器createGiftPulseRegistryをtierFor引数で再利用)。個人別順位・コメント本文・細かい時刻データは補間・保存しない

- [`src/lib/liveMotion.js`](../src/lib/liveMotion.js)
- [`src/lib/liveGiftPulse.js`](../src/lib/liveGiftPulse.js)
- [`src/extension/live-ranking-entry.js`](../src/extension/live-ranking-entry.js)
- [`tsuioku-no-kirameki/live/index.html`](../tsuioku-no-kirameki/live/index.html)

### /live/ ⚡ いま動いた人  〔LP / 公開 / ランキング / 表示〕
配信カードの名前のすぐ下に、前回の取得からギフトptが増えた人と前回の集計からコメントが増えた人だけを最大6人(ギフト優先)、取得/集計の時刻と間隔つきで出す。差は既存の createGiftPulseRegistry の結果だけ(コメントは commentsCapturedAt どうしで比べる)。増えた人がいなければ「いない」、初回は「次の取得と比べる」と正直に出す。演出なし・描き直しは取得時のみ(v0.1.2173)

- [`src/lib/liveMovers.js`](../src/lib/liveMovers.js)
- [`src/extension/live-ranking-entry.js`](../src/extension/live-ranking-entry.js)
- [`tsuioku-no-kirameki/assets/css/live-ranking.css`](../tsuioku-no-kirameki/assets/css/live-ranking.css)

### /live/ Kick セクション(ほかの配信サービス)  〔LP / 公開 / ランキング / Kick〕
ニコ生とは別セクション・別データ(/api/live-platforms・Redis live:kick:latest)で、Kick 公式 API(App Access Token)の日本語配信を同時視聴数の多い順に最大20件。値は Kick が返したものをそのまま表示し推定・増分・順位推移は作らない(YouTube を同じ枠に乗せるため・規約)。収集は Actions の kick ジョブ(リポジトリ変数 KICK_COLLECT=1 で有効)だけで、閲覧者の操作では Kick へ問い合わせない。成人向けは既定で非表示(件数は表示)。live:platforms:off で再デプロイなしに停止

- [`api/live-platforms.js`](../api/live-platforms.js)
- [`src/server/kickApi.js`](../src/server/kickApi.js)
- [`src/lib/kickLivestreams.js`](../src/lib/kickLivestreams.js)
- [`src/lib/livePlatformsHtml.js`](../src/lib/livePlatformsHtml.js)
- [`src/extension/live-ranking-entry.js`](../src/extension/live-ranking-entry.js)
- [`tsuioku-no-kirameki/live/index.html`](../tsuioku-no-kirameki/live/index.html)
- [`.github/workflows/live-ranking.yml`](../.github/workflows/live-ranking.yml)

### サポーター課金(マーケ HTML だけ有料)  〔課金 / マーケ / レポート〕
有料はマーケ分析レポート(マーケ HTML)だけ=レポート全体に関所1つ(全サービス共通)。それ以外は無料。方針の正本は docs/policies/MONETIZATION.md(価格・お試し14日・1コード1台・猶予7日・やらないこと)。関所は marketing-export-entry.js の passSupporterGate→supporterAccess.checkMarketingAccess→supporterLicense.decideFeatureAccess。証明書は Ed25519・サーバーは api/billing.js(Stripe・Upstash)。紹介コードはウェブのサポーターページと LP だけで90日覚え、新しい契約の Stripe metadata(source=tsuioku と ref)に載せる。0円より大きい invoice.paid と charge.refunded を partnership の commission-events へ最小項目だけ送る(拡張は送らない)。詳細は docs/referral-commission.md

- [`docs/policies/MONETIZATION.md`](../docs/policies/MONETIZATION.md)
- [`docs/referral-commission.md`](../docs/referral-commission.md)
- [`src/lib/supporterLicense.js`](../src/lib/supporterLicense.js)
- [`src/lib/supporterAccess.js`](../src/lib/supporterAccess.js)
- [`src/lib/referralAttribution.js`](../src/lib/referralAttribution.js)
- [`src/extension/marketing-export-entry.js`](../src/extension/marketing-export-entry.js)
- [`src/server/billingApi.js`](../src/server/billingApi.js)
- [`src/server/partnershipCommission.js`](../src/server/partnershipCommission.js)
- [`api/billing.js`](../api/billing.js)
- [`app/supporter.html`](../app/supporter.html)
- [`app/referral-passthrough.js`](../app/referral-passthrough.js)
- [`tsuioku-no-kirameki/tokushoho.html`](../tsuioku-no-kirameki/tokushoho.html)

### 開発版の安全な配布と更新診断  〔更新 / 配布 / 診断〕
既存origin/masterを隔離ビルドし、ブラウザ終了中だけ全ファイル照合・失敗時復元つきで配布する。自己更新キットは無改変

- [`scripts/copy-ext.mjs`](../scripts/copy-ext.mjs)
- [`scripts/update-ext.mjs`](../scripts/update-ext.mjs)
- [`scripts/auto-pull-ext.mjs`](../scripts/auto-pull-ext.mjs)
- [`scripts/verify-deploy.mjs`](../scripts/verify-deploy.mjs)
- [`docs/extension-local-update.md`](../docs/extension-local-update.md)

### ニコ生タイムシフトの本文と計器  〔ニコ生 / タイムシフト / 表示 / 診断〕
公式終了証拠と番組ID一致時だけ、保存済み本文・番号参照・感情色・ギフト/広告と公式値をパネルと会場へ。ライブ/不明は既存経路

- [`src/lib/niconico/nicoTimeshift.js`](../src/lib/niconico/nicoTimeshift.js)
- [`src/extension/nico-timeshift-surface.js`](../src/extension/nico-timeshift-surface.js)
- [`src/lib/statCardsMirror.js`](../src/lib/statCardsMirror.js)
- [`tests/e2e/nico-timeshift-parity.spec.js`](../tests/e2e/nico-timeshift-parity.spec.js)
- [`docs/nico-timeshift-parity.md`](../docs/nico-timeshift-parity.md)

---

## ⚠️ 役割が未記入のディレクトリ（5）

以下は `ROLES` 辞書に説明が無い。`scripts/repo-tree-map.mjs` の `ROLES` に1行足してから再生成すること。

- `.cross-review/`
- `docs/archive/`
- `tests/setup/`
- `workers/`
- `workers/og-image/`
