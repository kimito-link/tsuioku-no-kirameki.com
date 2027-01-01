# 影響範囲マップ（自動生成・このファイルを変えたら何が壊れるか）

> `npm run feature-map` で再生成。手で編集しない。
> 各 src/app ファイルが、どの機能(esbuild entry=バンドル)に取り込まれているかの逆引き。
> **波及機能数(blast radius)が多いファイルほど、変更時の影響が大きい**(共有部品)。
> 実装前にここで「触るファイルが何に波及するか」を確認すると誤前提を潰せる。

## ⚠️ 影響大（3機能以上に波及・410 ファイル）

ここを変えると複数の実行コンテキストに影響する。変更時は各 feature の動作確認を。

- `src/domain/user/identity.js` → **10 機能**: バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / コメント IDB 書き手 / ページ傍受 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/anonNumberLedger.js` → **10 機能**: バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / コメント IDB 書き手 / ページ傍受 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/anonNumberRegistry.js` → **10 機能**: バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / コメント IDB 書き手 / ページ傍受 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/anonymousIdenticon.js` → **10 機能**: バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / コメント IDB 書き手 / ページ傍受 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/avatarFallbackFromUrl.js` → **10 機能**: バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / コメント IDB 書き手 / ページ傍受 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/comeviewRows.js` → **10 機能**: バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / コメント IDB 書き手 / ページ傍受 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/deriveAvatarUrlFromUid.js` → **10 機能**: バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / コメント IDB 書き手 / ページ傍受 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/htmlText.js` → **10 機能**: バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / コメント IDB 書き手 / ページ傍受 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/influentialViewer.js` → **10 機能**: バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / コメント IDB 書き手 / ページ傍受 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/intlReuse.js` → **10 機能**: バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / コメント IDB 書き手 / ページ傍受 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/letterFace.js` → **10 機能**: バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / コメント IDB 書き手 / ページ傍受 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/nicoAnonymousDisplay.js` → **10 機能**: バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / コメント IDB 書き手 / ページ傍受 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/nicoUserPage.js` → **10 機能**: バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / コメント IDB 書き手 / ページ傍受 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/personFaceKey.js` → **10 機能**: バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / コメント IDB 書き手 / ページ傍受 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/supportGrowthTileSrc.js` → **10 機能**: バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / コメント IDB 書き手 / ページ傍受 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/extDocBusyCensus.js` → **9 機能**: バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / コメント IDB 書き手 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) / ローカル音声補助の導入案内
- `src/lib/storageRefreshTriggerKey.js` → **9 機能**: バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / コメント IDB 書き手 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) / ローカル音声補助の導入案内
- `src/lib/broadcastUrl.js` → **8 機能**: バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ページ傍受 / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/commentRecord.js` → **8 機能**: バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / コメント IDB 書き手 / ページ傍受 / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/extProcessCensusKey.js` → **8 機能**: バックフィル SW / コメビュ(別窓) / コメント IDB 書き手 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) / ローカル音声補助の導入案内
- `src/lib/kouhaku/time.js` → **8 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ページ傍受 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/parseArrivalComment.js` → **8 機能**: バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ページ傍受 / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/storageKeys.js` → **8 機能**: バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / コメント IDB 書き手 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/timeAuthority.js` → **8 機能**: バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ページ傍受 / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/userIdPreference.js` → **8 機能**: バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / コメント IDB 書き手 / ページ傍受 / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/shared/avatar/clampAvatarUrl.js` → **8 機能**: バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / コメント IDB 書き手 / ページ傍受 / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/embeddedDataExtract.js` → **7 機能**: バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/extDocBusyCensusBoot.js` → **7 機能**: コメビュ(別窓) / コメント IDB 書き手 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) / ローカル音声補助の導入案内
- `src/lib/jaCompoundCount.js` → **7 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ページ傍受 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/platform/nativeCurrencyUnits.js` → **7 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/videoWatch/videoFacts.js` → **7 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ページ傍受 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/videoWatch/videoOfficialMetrics.js` → **7 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ページ傍受 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/videoWatch/videoOfficialMetricsExtras.js` → **7 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ページ傍受 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/extension/influenceFaceAuditHook.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/extension/influenceMarks.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/abema/abParse.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/anomalyVerdict.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) / Web版 状態(スマホ)
- `src/lib/chatBots.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/commentBeforeOpen.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/commentEmotionHeatmap.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/effectSoundPlayer.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/emotionColorOverride.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/emotionLexicon.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/estimatedViewerSpend.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/giftDisplayNickname.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/influenceBadge.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/influenceFaceAudit.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/influenceRanking.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/instagram/igParse.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/kick/kickChatParse.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/mixch/mxParse.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/moodPrefs.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/parseGiftComment.js` → **6 機能**: バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / ページ傍受 / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/personDisplayResolver.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/personTileDom.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/platform/followerCountSample.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/platform/followerSampleStore.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/platform/platformMetrics.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/platform/streamEmotes.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/platform/streamPlatform.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/purchaseAmount.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/showroom/srParse.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/supportGridDisplayTier.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/tiktok/ttParse.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/tiktok/ttProto.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/twitcasting/tcItemTally.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/twitcasting/tcParse.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/twitch/twIrcParse.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/twitch/twStreamKey.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/videoWatch/videoVenueKind.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/videoWatch/vodHandle.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/voiceAssignment.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/voiceForeignAmount.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/voiceKeys.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / 任意のローカル音声補助 SW / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/voiceReadingNormalize.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/vposBase.js` → **6 機能**: バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/whowatch/wwParse.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/youtube/ytMembershipEvent.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/youtube/ytPageMeta.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/youtube/ytPseudoLv.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/shared/html/escape.js` → **6 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/extension/moodPrefsStorage.js` → **5 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/arrivalNoticeRows.js` → **5 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/avatarComposeDiagLine.js` → **5 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/avatarFaceStore.js` → **5 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/avatarFaceWorkerClient.js` → **5 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/avatarPartAnchors.js` → **5 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/avatarPartsComposer.js` → **5 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/commentRecordBreakdown.js` → **5 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/commentSummary.js` → **5 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/domWriteIfChanged.js` → **5 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/faceOnError.js` → **5 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/giftEventStore.js` → **5 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/giftItemlessCollapse.js` → **5 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/loadingMark.js` → **5 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/negativeVisibility.js` → **5 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/panelLiveSummary.js` → **5 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/perfDiag.js` → **5 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) / Web版 状態(スマホ)
- `src/lib/repaintReasonCensus.js` → **5 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) / Web版 状態(スマホ)
- `src/lib/storageOpTimeout.js` → **5 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/supportGrowthAvatarLoad.js` → **5 機能**: 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/timingConstants.js` → **5 機能**: 記録エンジン(watchページ常駐) / ページ傍受 / ポップアップ(応援レーン) / 状態速報ページ / Web版 状態(スマホ)
- `src/lib/videoWatch/videoPersonName.js` → **5 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/videoWatch/videoPersonPage.js` → **5 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/videoWatch/videoReplyAuthor.js` → **5 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/videoWatch/videoReplyTally.js` → **5 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/voiceDiagKey.js` → **5 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/voiceNarrowing.js` → **5 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/voiceQuality.js` → **5 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/voiceVolume.js` → **5 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/youtube/ytChannelUrl.js` → **5 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/domain/user/nickname.js` → **4 機能**: 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/extension/anonNumberClient.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/extension/anonNumberClientBoot.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/extension/chProgramReadIdStore.js` → **4 機能**: コメビュ(別窓) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/extension/installStyleOnce.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/extension/muteButton.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/extension/soundHush.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/extension/updateBadge.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/extension/voiceQualitySetting.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / 状態速報ページ / 会場モード(standalone)
- `src/lib/adObservationLog.js` → **4 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/appendOnlyRowsFold.js` → **4 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/atmosphereBalance.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/avatarBroadcasterGuard.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/backfillRemoveRecommendedLivePollution.js` → **4 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/broadcastNarrativeBuilder.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/chProgramReadId.js` → **4 機能**: コメビュ(別窓) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/comeviewActions.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / 状態速報ページ / 会場モード(standalone)
- `src/lib/commentChunkStore.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/commentDeltaTier.js` → **4 機能**: 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/commenterCulturalAnalytics.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/commentKindnessNudge.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/commentMetaLine.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/commentPostRetriable.js` → **4 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/commentTailBuffer.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/commentTopicLabel.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/commentTopics.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/commentTopicTag.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/compareSemver.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/concurrentEstimate.js` → **4 機能**: 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/customSoundStore.js` → **4 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/derivedCachePrune.js` → **4 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/devMarketingUnlock.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/faceImg.js` → **4 機能**: 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/foreignFunctionWords.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/giftDeltaFallback.js` → **4 機能**: 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/giftEffectDiag.js` → **4 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/giftEffectDiagKey.js` → **4 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/giftMomentAnalytics.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/highlightLedger.js` → **4 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/highlightLedgerKey.js` → **4 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/htmlEscape.js` → **4 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/kokenContributionRankingApi.js` → **4 機能**: 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/kokenGiftHistoryApi.js` → **4 機能**: 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/laneAggregatesMemo.js` → **4 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/laneMirrorKey.js` → **4 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/lengthDelimitedStream.js` → **4 機能**: バックフィル SW / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ページ傍受
- `src/lib/likeText.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/liveEndedFlag.js` → **4 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/liveGiftPulse.js` → **4 機能**: 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/marketingTimeSpan.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/mergeCommentDbRowsWithLocal.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/mergeTailRowsIntoDisplay.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/ndgrDecode.js` → **4 機能**: バックフィル SW / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ページ傍受
- `src/lib/ndgrSameNoUpgrade.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/nicoadContributionRankingApi.js` → **4 機能**: 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/niconico/nicoVideoWatchMeta.js` → **4 機能**: 記録エンジン(watchページ常駐) / ページ傍受 / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/noPageTranslate.js` → **4 機能**: 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/pageTranslateProbe.js` → **4 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/profileCacheRaw.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/protobufVarint.js` → **4 機能**: バックフィル SW / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ページ傍受
- `src/lib/prunableStorageKeys.js` → **4 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/reportSilentError.js` → **4 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/resolveOfficialCommentCount.js` → **4 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/resolveOfficialPoints.js` → **4 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/resolveVisitorCount.js` → **4 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/safeStorageLocal.js` → **4 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/statCardsMirrorKey.js` → **4 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/storageWriteLedger.js` → **4 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/storedCommentDedupeKey.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/storedCommentDedupeMerge.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/storedCommentEntriesNormalize.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/storyAvatarDiagLine.js` → **4 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/storyAvatarTvFallbackClass.js` → **4 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/storyTileTvStyle.js` → **4 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/storyUserLaneMeta.js` → **4 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/supporterAccess.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/supporterLicense.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/updateReady.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/updateReadyKeys.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/userCommentProfileCache.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/userRooms.js` → **4 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/venueLiveOpenFlag.js` → **4 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/venueMenu.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/venueSeatsDiagKey.js` → **4 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/venueSpeech.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / 状態速報ページ / 会場モード(standalone)
- `src/lib/venueWindowGeometry.js` → **4 機能**: 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/videoWatch/videoCommentDetail.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/viewerBehavior.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/viewerCommentPace.js` → **4 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone)
- `src/lib/voiceAgeGate.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/voiceBusyPriority.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/voiceChorus.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/voiceDiag.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / 状態速報ページ / 会場モード(standalone)
- `src/lib/voiceFailureTaxonomy.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / 状態速報ページ / 会場モード(standalone)
- `src/lib/voiceLagBudget.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / 状態速報ページ / 会場モード(standalone)
- `src/lib/voiceLagNotice.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/voiceLongCommentShorten.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / 状態速報ページ / 会場モード(standalone)
- `src/lib/voiceNgMute.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / 状態速報ページ / 会場モード(standalone)
- `src/lib/voicePersonMode.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / 状態速報ページ / 会場モード(standalone)
- `src/lib/voicePlaybackQuality.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / 状態速報ページ / 会場モード(standalone)
- `src/lib/voiceStageTiming.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / 状態速報ページ / 会場モード(standalone)
- `src/lib/voiceStream.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / 状態速報ページ / 会場モード(standalone)
- `src/lib/voiceStyleLevelTable.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / 状態速報ページ / 会場モード(standalone)
- `src/lib/voiceSynthFailure.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / 状態速報ページ / 会場モード(standalone)
- `src/lib/voiceSynthFailureReason.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / 状態速報ページ / 会場モード(standalone)
- `src/lib/voicevoxClient.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / 状態速報ページ / 会場モード(standalone)
- `src/lib/youtube/ytGiftOnlyRow.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/youtube/ytJewelGift.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/shared/avatar/avatarUrlGuard.js` → **4 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/domain/lane/columns/kontaPolicy.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/domain/lane/columns/linkPolicy.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/domain/lane/columns/tanuPolicy.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/domain/lane/tier.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/extension/emotionColorOverrideBind.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/extension/nico-timeshift-surface.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/extension/openFailNote.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/extension/recordingConsentGate.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/extension/recordingConsentUi.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/extension/statCardsLive.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/extension/story/laneContentLod.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/extension/story/renderStoryUserLaneDom.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/extension/story/virtualFaceLaneDom.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/extension/venueInfluenceMark.js` → **3 機能**: 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / 会場モード(standalone)
- `src/extension/venueMoveDrag.js` → **3 機能**: 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / 会場モード(standalone)
- `src/extension/venuePickupVoice.js` → **3 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone)
- `src/extension/venueVoicePerson.js` → **3 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone)
- `src/extension/venueWindowRemember.js` → **3 機能**: 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / 会場モード(standalone)
- `src/extension/voiceInputButton.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/extension/voicePersonSave.js` → **3 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone)
- `src/extension/voicePersonSelect.js` → **3 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone)
- `src/extension/voiceStreamAudio.js` → **3 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone)
- `src/extension/voiceTestHook.js` → **3 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone)
- `src/extension/voicevoxGuideMount.js` → **3 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone)
- `src/extension/watchOverUi.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/accountStatusKind.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/adLanePicksFromRooms.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/atmosphereBalanceRender.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/audienceEngagementGap.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/auditionEventRankingApi.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/avatarUrlCompare.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/backfillRinkuNarration.js` → **3 機能**: ポップアップ(応援レーン) / 状態速報ページ / Web版 状態(スマホ)
- `src/lib/broadcastContext.js` → **3 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone)
- `src/lib/bubblePlacement.js` → **3 機能**: 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / 会場モード(standalone)
- `src/lib/buildWatchMetaCardAudienceViewModel.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/celebrationCharaAssets.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/channelSwitchDiag.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ
- `src/lib/channelSwitchDiagKey.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ
- `src/lib/chat/slateEditableInsert.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/comeviewCanonicalRead.js` → **3 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone)
- `src/lib/commentCharacterLimit.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/commentComposeLayout.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/commentDb.js` → **3 機能**: コメビュ(別窓) / コメント IDB 書き手 / ポップアップ(応援レーン)
- `src/lib/commenterFollowCache.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/commenterHistoricalAnalytics.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/commentPerson.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/commentPostUi.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/commentSentiment.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/commentTickerNameLink.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/commentTimelineMirror.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ
- `src/lib/commentTimelineMirrorKey.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ
- `src/lib/commentWarmInvite.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/compactLaneAvatarUrl.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/deletedComments.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/displayRecordedCount.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/dragCarry.js` → **3 機能**: 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / 会場モード(standalone)
- `src/lib/effectDirector.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/eventLiveBoardModel.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/eventScoreRankingRelay.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/excludeBroadcasterFromCommentEntries.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/formatOfficialStreamAgeMinutes.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/giftEventsArchive.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/giftLaneOfficialFill.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/giftSubAppFrameSource.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/giftThrowerSources.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/giftThrowProjectile.js` → **3 機能**: 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / 会場モード(standalone)
- `src/lib/giftUsersArchive.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/inFlightJoinByKey.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/influenceCacheOwner.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/instantPushDiag.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ
- `src/lib/instantPushDiagKey.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ
- `src/lib/laneCountOrder.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/laneHeatTracker.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/laneMirror.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/laneMirrorWriteGate.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/laneProgressiveFill.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/laneSceneEnvelope.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/laneTileStats.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/laneWindowVerdict.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/liveCommenterStats.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/liveStatValuePlaceholder.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/marketingAggregate.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/marketingOperatorReport.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/moderationActions.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/moderationTarget.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/moodPeople.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/ndgrChatRows.js` → **3 機能**: バックフィル SW / 記録エンジン(watchページ常駐) / ページ傍受
- `src/lib/newVsRepeatBasis.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/niconico/nicoTimeshift.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/niconicoInterceptLearn.js` → **3 機能**: 記録エンジン(watchページ常駐) / ページ傍受 / ポップアップ(応援レーン)
- `src/lib/nlsInterceptAuth.js` → **3 機能**: 記録エンジン(watchページ常駐) / ページ傍受 / ポップアップ(応援レーン)
- `src/lib/officialContributionRankingResolver.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/officialDomRankingRowsToStripRooms.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/officialNicoStatsStripDigest.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/orphanErrorQuiet.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/ownerMessage.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/pageCaptureGauge.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/panelPresence.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/pickCountToShow.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/pickLatestComment.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/pickTickerHighlight.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/platform/marketingPlatformPlan.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/platform/speechTranscript.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/platform/supportArrival.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/platform/venuePagePlatform.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/popHelpers.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/popScrollKeyForward.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/popupAvatarResolver.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/popupConcurrentEstimateGate.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/popupWatchMetaConcurrentGate.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/profileCacheOwner.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/recentTextRing.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/recordingConsent.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/renderCadence.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/reportInfluence.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/reportMoneyText.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/reportUserThumb.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/selfPostedMatcher.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/selfPostedRecentsOwner.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/smallFace.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/speechEvidence.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/srcKeyFingerprint.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/statCardsMirror.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/storageMirror.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/storyDiagMirrorKey.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/storyDiagTotalSource.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/storyLaneAvatarSrc.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/storyUserLaneBuckets.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/storyUserLaneClickAffordanceParity.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/storyUserLaneDisplaySrc.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/storyUserLaneGuideHtml.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/storyUserLaneRowModel.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/storyUserLaneSort.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/supportCelebration.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/supportVisualStoryCopy.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/swBackfillStaging.js` → **3 機能**: バックフィル SW / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン)
- `src/lib/tabUrlMatch.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/trailingPublisher.js` → **3 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone)
- `src/lib/userLaneCandidatesFromStorage.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/userLaneMergeGiftThrowers.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/userProfileLinkHtml.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/userThumbGrid.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/venueBubbleText.js` → **3 機能**: 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / 会場モード(standalone)
- `src/lib/venueBubbleVoiceHold.js` → **3 機能**: 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / 会場モード(standalone)
- `src/lib/venueCrowdFramePolicy.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/venueDomCensus.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/venueGeometryVerdict.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/venueLaneParity.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/venueMirrorIntakeDiag.js` → **3 機能**: 記録エンジン(watchページ常駐) / 状態速報ページ / 会場モード(standalone)
- `src/lib/venueMoveDrag.js` → **3 機能**: 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / 会場モード(standalone)
- `src/lib/venuePickupBanner.js` → **3 機能**: 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / 会場モード(standalone)
- `src/lib/venuePickupPlayback.js` → **3 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone)
- `src/lib/venueRevealOfficialComposer.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/venueScale.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/venueSeats.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/venueStatStrip.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/venueTuckState.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/venueYukkuriNamedCensus.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/videoVenueGrid.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/videoWatch/reactionHeat.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/videoWatch/videoCommentFeedBar.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/videoWatch/videoSurfaceRoster.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/videoWatch/videoTopStats.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/videoWatch/videoTopSupporters.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/videoWatch/vodWatchUrl.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/virtualFaceGrid.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/voiceAssignmentPrefetch.js` → **3 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone)
- `src/lib/voiceButtonLabel.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/voiceClipCache.js` → **3 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone)
- `src/lib/voiceEngineActivity.js` → **3 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone)
- `src/lib/voiceEngineOverload.js` → **3 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone)
- `src/lib/voiceLightFallback.js` → **3 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone)
- `src/lib/voiceLightSpeaker.js` → **3 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone)
- `src/lib/voiceLoadingState.js` → **3 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone)
- `src/lib/voicePlayer.js` → **3 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone)
- `src/lib/voiceReaderLease.js` → **3 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone)
- `src/lib/voiceReadQueue.js` → **3 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone)
- `src/lib/voiceSilenceRecovery.js` → **3 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone)
- `src/lib/voiceSynthPipeline.js` → **3 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone)
- `src/lib/voiceTestRun.js` → **3 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone)
- `src/lib/voicevoxGuide.js` → **3 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone)
- `src/lib/voiceWarmup.js` → **3 機能**: コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone)
- `src/lib/watchAudienceCopy.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/watchConcurrentEstimateUiCopy.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/watchMetaCardStateGate.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/youtube/ytMembershipGift.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/youtube/ytMergedIsolation.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/youtube/ytRecordingSetting.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/lib/yukkuriBroadcastSummary.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)
- `src/shared/niconico/liveId.js` → **3 機能**: 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone)

## 全ファイルの波及先（機能数の多い順）

| ファイル | 波及機能数 | 波及先(機能) |
|---|---|---|
| `src/domain/user/identity.js` | 10 | バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / コメント IDB 書き手 / ページ傍受 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/anonNumberLedger.js` | 10 | バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / コメント IDB 書き手 / ページ傍受 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/anonNumberRegistry.js` | 10 | バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / コメント IDB 書き手 / ページ傍受 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/anonymousIdenticon.js` | 10 | バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / コメント IDB 書き手 / ページ傍受 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/avatarFallbackFromUrl.js` | 10 | バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / コメント IDB 書き手 / ページ傍受 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/comeviewRows.js` | 10 | バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / コメント IDB 書き手 / ページ傍受 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/deriveAvatarUrlFromUid.js` | 10 | バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / コメント IDB 書き手 / ページ傍受 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/htmlText.js` | 10 | バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / コメント IDB 書き手 / ページ傍受 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/influentialViewer.js` | 10 | バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / コメント IDB 書き手 / ページ傍受 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/intlReuse.js` | 10 | バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / コメント IDB 書き手 / ページ傍受 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/letterFace.js` | 10 | バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / コメント IDB 書き手 / ページ傍受 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/nicoAnonymousDisplay.js` | 10 | バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / コメント IDB 書き手 / ページ傍受 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/nicoUserPage.js` | 10 | バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / コメント IDB 書き手 / ページ傍受 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/personFaceKey.js` | 10 | バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / コメント IDB 書き手 / ページ傍受 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/supportGrowthTileSrc.js` | 10 | バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / コメント IDB 書き手 / ページ傍受 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/extDocBusyCensus.js` | 9 | バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / コメント IDB 書き手 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) / ローカル音声補助の導入案内 |
| `src/lib/storageRefreshTriggerKey.js` | 9 | バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / コメント IDB 書き手 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) / ローカル音声補助の導入案内 |
| `src/lib/broadcastUrl.js` | 8 | バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ページ傍受 / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/commentRecord.js` | 8 | バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / コメント IDB 書き手 / ページ傍受 / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/extProcessCensusKey.js` | 8 | バックフィル SW / コメビュ(別窓) / コメント IDB 書き手 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) / ローカル音声補助の導入案内 |
| `src/lib/kouhaku/time.js` | 8 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ページ傍受 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/parseArrivalComment.js` | 8 | バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ページ傍受 / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/storageKeys.js` | 8 | バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / コメント IDB 書き手 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/timeAuthority.js` | 8 | バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ページ傍受 / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/userIdPreference.js` | 8 | バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / コメント IDB 書き手 / ページ傍受 / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/shared/avatar/clampAvatarUrl.js` | 8 | バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / コメント IDB 書き手 / ページ傍受 / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/embeddedDataExtract.js` | 7 | バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/extDocBusyCensusBoot.js` | 7 | コメビュ(別窓) / コメント IDB 書き手 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) / ローカル音声補助の導入案内 |
| `src/lib/jaCompoundCount.js` | 7 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ページ傍受 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/platform/nativeCurrencyUnits.js` | 7 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/videoWatch/videoFacts.js` | 7 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ページ傍受 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/videoWatch/videoOfficialMetrics.js` | 7 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ページ傍受 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/videoWatch/videoOfficialMetricsExtras.js` | 7 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ページ傍受 / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/extension/influenceFaceAuditHook.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/extension/influenceMarks.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/abema/abParse.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/anomalyVerdict.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) / Web版 状態(スマホ) |
| `src/lib/chatBots.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/commentBeforeOpen.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/commentEmotionHeatmap.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/effectSoundPlayer.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/emotionColorOverride.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/emotionLexicon.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/estimatedViewerSpend.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/giftDisplayNickname.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/influenceBadge.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/influenceFaceAudit.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/influenceRanking.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/instagram/igParse.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/kick/kickChatParse.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/mixch/mxParse.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/moodPrefs.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/parseGiftComment.js` | 6 | バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / ページ傍受 / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/personDisplayResolver.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/personTileDom.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/platform/followerCountSample.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/platform/followerSampleStore.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/platform/platformMetrics.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/platform/streamEmotes.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/platform/streamPlatform.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/purchaseAmount.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/showroom/srParse.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/supportGridDisplayTier.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/tiktok/ttParse.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/tiktok/ttProto.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/twitcasting/tcItemTally.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/twitcasting/tcParse.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/twitch/twIrcParse.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/twitch/twStreamKey.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/videoWatch/videoVenueKind.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/videoWatch/vodHandle.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/voiceAssignment.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/voiceForeignAmount.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/voiceKeys.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / 任意のローカル音声補助 SW / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/voiceReadingNormalize.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/vposBase.js` | 6 | バックフィル SW / コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/whowatch/wwParse.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/youtube/ytMembershipEvent.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/youtube/ytPageMeta.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/youtube/ytPseudoLv.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/shared/html/escape.js` | 6 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/extension/moodPrefsStorage.js` | 5 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/arrivalNoticeRows.js` | 5 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/avatarComposeDiagLine.js` | 5 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/avatarFaceStore.js` | 5 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/avatarFaceWorkerClient.js` | 5 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/avatarPartAnchors.js` | 5 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/avatarPartsComposer.js` | 5 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/commentRecordBreakdown.js` | 5 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/commentSummary.js` | 5 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/domWriteIfChanged.js` | 5 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/faceOnError.js` | 5 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/giftEventStore.js` | 5 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/giftItemlessCollapse.js` | 5 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/loadingMark.js` | 5 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/negativeVisibility.js` | 5 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/panelLiveSummary.js` | 5 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/perfDiag.js` | 5 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) / Web版 状態(スマホ) |
| `src/lib/repaintReasonCensus.js` | 5 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) / Web版 状態(スマホ) |
| `src/lib/storageOpTimeout.js` | 5 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/supportGrowthAvatarLoad.js` | 5 | 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/timingConstants.js` | 5 | 記録エンジン(watchページ常駐) / ページ傍受 / ポップアップ(応援レーン) / 状態速報ページ / Web版 状態(スマホ) |
| `src/lib/videoWatch/videoPersonName.js` | 5 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/videoWatch/videoPersonPage.js` | 5 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/videoWatch/videoReplyAuthor.js` | 5 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/videoWatch/videoReplyTally.js` | 5 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/voiceDiagKey.js` | 5 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/voiceNarrowing.js` | 5 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/voiceQuality.js` | 5 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/voiceVolume.js` | 5 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/youtube/ytChannelUrl.js` | 5 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/domain/user/nickname.js` | 4 | 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/extension/anonNumberClient.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/extension/anonNumberClientBoot.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/extension/chProgramReadIdStore.js` | 4 | コメビュ(別窓) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/extension/installStyleOnce.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/extension/muteButton.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/extension/soundHush.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/extension/updateBadge.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/extension/voiceQualitySetting.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/adObservationLog.js` | 4 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/appendOnlyRowsFold.js` | 4 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/atmosphereBalance.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/avatarBroadcasterGuard.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/backfillRemoveRecommendedLivePollution.js` | 4 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/broadcastNarrativeBuilder.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/chProgramReadId.js` | 4 | コメビュ(別窓) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/comeviewActions.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/commentChunkStore.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/commentDeltaTier.js` | 4 | 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/commenterCulturalAnalytics.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/commentKindnessNudge.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/commentMetaLine.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/commentPostRetriable.js` | 4 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/commentTailBuffer.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/commentTopicLabel.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/commentTopics.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/commentTopicTag.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/compareSemver.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/concurrentEstimate.js` | 4 | 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/customSoundStore.js` | 4 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/derivedCachePrune.js` | 4 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/devMarketingUnlock.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/faceImg.js` | 4 | 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/foreignFunctionWords.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/giftDeltaFallback.js` | 4 | 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/giftEffectDiag.js` | 4 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/giftEffectDiagKey.js` | 4 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/giftMomentAnalytics.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/highlightLedger.js` | 4 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/highlightLedgerKey.js` | 4 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/htmlEscape.js` | 4 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/kokenContributionRankingApi.js` | 4 | 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/kokenGiftHistoryApi.js` | 4 | 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/laneAggregatesMemo.js` | 4 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/laneMirrorKey.js` | 4 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/lengthDelimitedStream.js` | 4 | バックフィル SW / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ページ傍受 |
| `src/lib/likeText.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/liveEndedFlag.js` | 4 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/liveGiftPulse.js` | 4 | 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/marketingTimeSpan.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/mergeCommentDbRowsWithLocal.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/mergeTailRowsIntoDisplay.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/ndgrDecode.js` | 4 | バックフィル SW / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ページ傍受 |
| `src/lib/ndgrSameNoUpgrade.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/nicoadContributionRankingApi.js` | 4 | 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/niconico/nicoVideoWatchMeta.js` | 4 | 記録エンジン(watchページ常駐) / ページ傍受 / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/noPageTranslate.js` | 4 | 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/pageTranslateProbe.js` | 4 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/profileCacheRaw.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/protobufVarint.js` | 4 | バックフィル SW / 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / ページ傍受 |
| `src/lib/prunableStorageKeys.js` | 4 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/reportSilentError.js` | 4 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/resolveOfficialCommentCount.js` | 4 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/resolveOfficialPoints.js` | 4 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/resolveVisitorCount.js` | 4 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/safeStorageLocal.js` | 4 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/statCardsMirrorKey.js` | 4 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/storageWriteLedger.js` | 4 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/storedCommentDedupeKey.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/storedCommentDedupeMerge.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/storedCommentEntriesNormalize.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/storyAvatarDiagLine.js` | 4 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/storyAvatarTvFallbackClass.js` | 4 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/storyTileTvStyle.js` | 4 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/storyUserLaneMeta.js` | 4 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/supporterAccess.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/supporterLicense.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/updateReady.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/updateReadyKeys.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/userCommentProfileCache.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/userRooms.js` | 4 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/venueLiveOpenFlag.js` | 4 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/venueMenu.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/venueSeatsDiagKey.js` | 4 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/venueSpeech.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/venueWindowGeometry.js` | 4 | 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/videoWatch/videoCommentDetail.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/viewerBehavior.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/viewerCommentPace.js` | 4 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/voiceAgeGate.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/voiceBusyPriority.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/voiceChorus.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/voiceDiag.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/voiceFailureTaxonomy.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/voiceLagBudget.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/voiceLagNotice.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/voiceLongCommentShorten.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/voiceNgMute.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/voicePersonMode.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/voicePlaybackQuality.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/voiceStageTiming.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/voiceStream.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/voiceStyleLevelTable.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/voiceSynthFailure.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/voiceSynthFailureReason.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/voicevoxClient.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/youtube/ytGiftOnlyRow.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/youtube/ytJewelGift.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/shared/avatar/avatarUrlGuard.js` | 4 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/domain/lane/columns/kontaPolicy.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/domain/lane/columns/linkPolicy.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/domain/lane/columns/tanuPolicy.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/domain/lane/tier.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/extension/emotionColorOverrideBind.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/extension/nico-timeshift-surface.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/extension/openFailNote.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/extension/recordingConsentGate.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/extension/recordingConsentUi.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/extension/statCardsLive.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/extension/story/laneContentLod.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/extension/story/renderStoryUserLaneDom.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/extension/story/virtualFaceLaneDom.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/extension/venueInfluenceMark.js` | 3 | 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / 会場モード(standalone) |
| `src/extension/venueMoveDrag.js` | 3 | 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / 会場モード(standalone) |
| `src/extension/venuePickupVoice.js` | 3 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/extension/venueVoicePerson.js` | 3 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/extension/venueWindowRemember.js` | 3 | 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / 会場モード(standalone) |
| `src/extension/voiceInputButton.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/extension/voicePersonSave.js` | 3 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/extension/voicePersonSelect.js` | 3 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/extension/voiceStreamAudio.js` | 3 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/extension/voiceTestHook.js` | 3 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/extension/voicevoxGuideMount.js` | 3 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/extension/watchOverUi.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/accountStatusKind.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/adLanePicksFromRooms.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/atmosphereBalanceRender.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/audienceEngagementGap.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/auditionEventRankingApi.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/avatarUrlCompare.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/backfillRinkuNarration.js` | 3 | ポップアップ(応援レーン) / 状態速報ページ / Web版 状態(スマホ) |
| `src/lib/broadcastContext.js` | 3 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/bubblePlacement.js` | 3 | 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / 会場モード(standalone) |
| `src/lib/buildWatchMetaCardAudienceViewModel.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/celebrationCharaAssets.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/channelSwitchDiag.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ |
| `src/lib/channelSwitchDiagKey.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ |
| `src/lib/chat/slateEditableInsert.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/comeviewCanonicalRead.js` | 3 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/commentCharacterLimit.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/commentComposeLayout.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/commentDb.js` | 3 | コメビュ(別窓) / コメント IDB 書き手 / ポップアップ(応援レーン) |
| `src/lib/commenterFollowCache.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/commenterHistoricalAnalytics.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/commentPerson.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/commentPostUi.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/commentSentiment.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/commentTickerNameLink.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/commentTimelineMirror.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ |
| `src/lib/commentTimelineMirrorKey.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ |
| `src/lib/commentWarmInvite.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/compactLaneAvatarUrl.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/deletedComments.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/displayRecordedCount.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/dragCarry.js` | 3 | 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / 会場モード(standalone) |
| `src/lib/effectDirector.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/eventLiveBoardModel.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/eventScoreRankingRelay.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/excludeBroadcasterFromCommentEntries.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/formatOfficialStreamAgeMinutes.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/giftEventsArchive.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/giftLaneOfficialFill.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/giftSubAppFrameSource.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/giftThrowerSources.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/giftThrowProjectile.js` | 3 | 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / 会場モード(standalone) |
| `src/lib/giftUsersArchive.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/inFlightJoinByKey.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/influenceCacheOwner.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/instantPushDiag.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ |
| `src/lib/instantPushDiagKey.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 状態速報ページ |
| `src/lib/laneCountOrder.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/laneHeatTracker.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/laneMirror.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/laneMirrorWriteGate.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/laneProgressiveFill.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/laneSceneEnvelope.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/laneTileStats.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/laneWindowVerdict.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/liveCommenterStats.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/liveStatValuePlaceholder.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/marketingAggregate.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/marketingOperatorReport.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/moderationActions.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/moderationTarget.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/moodPeople.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/ndgrChatRows.js` | 3 | バックフィル SW / 記録エンジン(watchページ常駐) / ページ傍受 |
| `src/lib/newVsRepeatBasis.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/niconico/nicoTimeshift.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/niconicoInterceptLearn.js` | 3 | 記録エンジン(watchページ常駐) / ページ傍受 / ポップアップ(応援レーン) |
| `src/lib/nlsInterceptAuth.js` | 3 | 記録エンジン(watchページ常駐) / ページ傍受 / ポップアップ(応援レーン) |
| `src/lib/officialContributionRankingResolver.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/officialDomRankingRowsToStripRooms.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/officialNicoStatsStripDigest.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/orphanErrorQuiet.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/ownerMessage.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/pageCaptureGauge.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/panelPresence.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/pickCountToShow.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/pickLatestComment.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/pickTickerHighlight.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/platform/marketingPlatformPlan.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/platform/speechTranscript.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/platform/supportArrival.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/platform/venuePagePlatform.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/popHelpers.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/popScrollKeyForward.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/popupAvatarResolver.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/popupConcurrentEstimateGate.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/popupWatchMetaConcurrentGate.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/profileCacheOwner.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/recentTextRing.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/recordingConsent.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/renderCadence.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/reportInfluence.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/reportMoneyText.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/reportUserThumb.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/selfPostedMatcher.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/selfPostedRecentsOwner.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/smallFace.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/speechEvidence.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/srcKeyFingerprint.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/statCardsMirror.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/storageMirror.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/storyDiagMirrorKey.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/storyDiagTotalSource.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/storyLaneAvatarSrc.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/storyUserLaneBuckets.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/storyUserLaneClickAffordanceParity.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/storyUserLaneDisplaySrc.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/storyUserLaneGuideHtml.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/storyUserLaneRowModel.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/storyUserLaneSort.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/supportCelebration.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/supportVisualStoryCopy.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/swBackfillStaging.js` | 3 | バックフィル SW / 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/lib/tabUrlMatch.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/trailingPublisher.js` | 3 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/userLaneCandidatesFromStorage.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/userLaneMergeGiftThrowers.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/userProfileLinkHtml.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/userThumbGrid.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/venueBubbleText.js` | 3 | 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / 会場モード(standalone) |
| `src/lib/venueBubbleVoiceHold.js` | 3 | 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) / 会場モード(standalone) |
| `src/lib/venueCrowdFramePolicy.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/venueDomCensus.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/venueGeometryVerdict.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/venueLaneParity.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/venueMirrorIntakeDiag.js` | 3 | 記録エンジン(watchページ常駐) / 状態速報ページ / 会場モード(standalone) |
| `src/lib/venueMoveDrag.js` | 3 | 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / 会場モード(standalone) |
| `src/lib/venuePickupBanner.js` | 3 | 記録エンジン(watchページ常駐) / PICK UP だけの別ウィンドウ / 会場モード(standalone) |
| `src/lib/venuePickupPlayback.js` | 3 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueRevealOfficialComposer.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/venueScale.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/venueSeats.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/venueStatStrip.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/venueTuckState.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/venueYukkuriNamedCensus.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/videoVenueGrid.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/videoWatch/reactionHeat.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/videoWatch/videoCommentFeedBar.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/videoWatch/videoSurfaceRoster.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/videoWatch/videoTopStats.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/videoWatch/videoTopSupporters.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/videoWatch/vodWatchUrl.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/virtualFaceGrid.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/voiceAssignmentPrefetch.js` | 3 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/voiceButtonLabel.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/voiceClipCache.js` | 3 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/voiceEngineActivity.js` | 3 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/voiceEngineOverload.js` | 3 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/voiceLightFallback.js` | 3 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/voiceLightSpeaker.js` | 3 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/voiceLoadingState.js` | 3 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/voicePlayer.js` | 3 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/voiceReaderLease.js` | 3 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/voiceReadQueue.js` | 3 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/voiceSilenceRecovery.js` | 3 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/voiceSynthPipeline.js` | 3 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/voiceTestRun.js` | 3 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/voicevoxGuide.js` | 3 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/voiceWarmup.js` | 3 | コメビュ(別窓) / 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/watchAudienceCopy.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/watchConcurrentEstimateUiCopy.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/watchMetaCardStateGate.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/youtube/ytMembershipGift.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/youtube/ytMergedIsolation.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/youtube/ytRecordingSetting.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/yukkuriBroadcastSummary.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/shared/niconico/liveId.js` | 3 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/extension/charaDockCarry.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/extension/consentGiftRankingWrite.js` | 2 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/extension/influenceCacheClient.js` | 2 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/extension/panelPresence.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/extension/phonePostRelay.js` | 2 | 状態速報ページ / 会場モード(standalone) |
| `src/extension/popScrollKeyForwarders.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/extension/popup/influenceLane.js` | 2 | ポップアップ(応援レーン) / 状態速報ページ |
| `src/extension/popup/savedControl.js` | 2 | ポップアップ(応援レーン) / 状態速報ページ |
| `src/extension/popup/wireInfluenceAnnounce.js` | 2 | ポップアップ(応援レーン) / 状態速報ページ |
| `src/extension/venueBar.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/extension/venueBubblePlacer.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/extension/venueBubbleSeatWait.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/extension/venueClientWidthCache.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/extension/venueDockLayout.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/extension/venueEmptyMessage.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/extension/venueEventBoard.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/extension/venueFirstHint.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/extension/venueKeyScroll.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/extension/venueLoadingSign.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/extension/venueMaximize.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/extension/venueOfficialBoard.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/extension/venuePickupDrag.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/extension/venuePickupLayer.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/extension/venuePickupWindow.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/extension/venuePopToggleMessage.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/extension/venueSeatDrag.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/extension/venueSeatFaceBox.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/extension/venueSeatingBackdropDom.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/extension/venueSpeechGiftsCss.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/extension/venueTopBarMode.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/extension/venueUserScale.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/extension/venueVideoGrid.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/extension/venueWindowVideo.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/extension/voiceInputSession.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/adMessageLines.js` | 2 | ポップアップ(応援レーン) / 状態速報ページ |
| `src/lib/aiSharePopupDiagKey.js` | 2 | ポップアップ(応援レーン) / 状態速報ページ |
| `src/lib/appliedEntriesMemo.js` | 2 | コメビュ(別窓) / ポップアップ(応援レーン) |
| `src/lib/arrivalEffect.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/backfillCapturedAt.js` | 2 | バックフィル SW / 記録エンジン(watchページ常駐) |
| `src/lib/backfillOptIn.js` | 2 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/lib/backfillRetryBackoff.js` | 2 | バックフィル SW / 記録エンジン(watchページ常駐) |
| `src/lib/backfillSlotPool.js` | 2 | バックフィル SW / 記録エンジン(watchページ常駐) |
| `src/lib/backfillTransientRetry.js` | 2 | バックフィル SW / 記録エンジン(watchページ常駐) |
| `src/lib/bigRecordYield.js` | 2 | コメビュ(別窓) / ポップアップ(応援レーン) |
| `src/lib/broadcasterProfileCard.js` | 2 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/lib/celebrationFlyText.js` | 2 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/lib/celebrationPika.js` | 2 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/lib/charaLiveCensus.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/charaLiveCheerTrigger.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/charaLiveController.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/charaLiveFloat.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/charaLiveStage.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/charaLiveState.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/comeviewLivePush.js` | 2 | コメビュ(別窓) / 記録エンジン(watchページ常駐) |
| `src/lib/comeviewUserDetailLink.js` | 2 | コメビュ(別窓) / ポップアップ(応援レーン) |
| `src/lib/comeviewUserNotes.js` | 2 | コメビュ(別窓) / ポップアップ(応援レーン) |
| `src/lib/commentIngestLog.js` | 2 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/lib/commentPostDiag.js` | 2 | ポップアップ(応援レーン) / 状態速報ページ |
| `src/lib/commentPostDiagKey.js` | 2 | ポップアップ(応援レーン) / 状態速報ページ |
| `src/lib/commentSubmitProfiling.js` | 2 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/lib/comparableCaptureRate.js` | 2 | 状態速報ページ / Web版 状態(スマホ) |
| `src/lib/concurrentCalibrationLog.js` | 2 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/lib/consoleErrorBuffer.js` | 2 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/lib/contribRankingMirror.js` | 2 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/lib/copyTextWithFallback.js` | 2 | コメビュ(別窓) / 状態速報ページ |
| `src/lib/crowdRasterizer.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/deviceAuth.js` | 2 | ポップアップ(応援レーン) / 状態速報ページ |
| `src/lib/devicePublishCredentials.js` | 2 | ポップアップ(応援レーン) / 状態速報ページ |
| `src/lib/diagFlushThrottle.js` | 2 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/lib/diagSchemaCopy.js` | 2 | ポップアップ(応援レーン) / 状態速報ページ |
| `src/lib/eventBoardOnAirJoin.js` | 2 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/lib/eventParticipationProgramsApi.js` | 2 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/lib/giftBreakdown.js` | 2 | Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) |
| `src/lib/giftHistoryMirrorKey.js` | 2 | ポップアップ(応援レーン) / 状態速報ページ |
| `src/lib/giftRankingLaneOptIn.js` | 2 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/lib/giftSidebarRankTabPick.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/giftSubAppRelayDiag.js` | 2 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/lib/globalBackfillQueue.js` | 2 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/lib/inFlightGuard.js` | 2 | ポップアップ(応援レーン) / 状態速報ページ |
| `src/lib/inlinePanelLayout.js` | 2 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/lib/inlinePanelToolbarDock.js` | 2 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/lib/instagram/igReelComments.js` | 2 | ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/instantCommentPush.js` | 2 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/lib/kick/kickApi.js` | 2 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/lib/kick/kkVodPause.js` | 2 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/lib/kokenGiftHistoryFetchClient.js` | 2 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/lib/laneDiagKey.js` | 2 | ポップアップ(応援レーン) / 状態速報ページ |
| `src/lib/laneMirrorContract.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/laneMirrorReaders.js` | 2 | ポップアップ(応援レーン) / 状態速報ページ |
| `src/lib/laneRosterDelta.js` | 2 | ポップアップ(応援レーン) / 状態速報ページ |
| `src/lib/liveAudienceDom.js` | 2 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/lib/liveChannelSwitch.js` | 2 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/lib/liveEvents.js` | 2 | 記録エンジン(watchページ常駐) / 状態速報ページ |
| `src/lib/liveLaneBuckets.js` | 2 | Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) |
| `src/lib/liveRankingView.js` | 2 | Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) |
| `src/lib/liveviewCurrentLive.js` | 2 | ポップアップ(応援レーン) / 状態速報ページ |
| `src/lib/lpChangelogLink.js` | 2 | ポップアップ(応援レーン) / 状態速報ページ |
| `src/lib/memoryPressureProbe.js` | 2 | 記録エンジン(watchページ常駐) / 状態速報ページ |
| `src/lib/metricConfidence.js` | 2 | ポップアップ(応援レーン) / 状態速報ページ |
| `src/lib/milestoneEffectDiag.js` | 2 | ポップアップ(応援レーン) / 状態速報ページ |
| `src/lib/milestoneEffectDiagKey.js` | 2 | ポップアップ(応援レーン) / 状態速報ページ |
| `src/lib/monotonicCommentCount.js` | 2 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/lib/ndgrBackfillCrawl.js` | 2 | バックフィル SW / 記録エンジン(watchページ常駐) |
| `src/lib/ndgrLiveFollow.js` | 2 | 記録エンジン(watchページ常駐) / Web版 追憶のきらめき ランキング(/live/) |
| `src/lib/ndgrViewBasePick.js` | 2 | 記録エンジン(watchページ常駐) / ページ傍受 |
| `src/lib/niconico/nicoVideoComments.js` | 2 | ページ傍受 / ポップアップ(応援レーン) |
| `src/lib/nicoUserProfileApi.js` | 2 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/lib/nicoUserProfilePage.js` | 2 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/lib/northStarLaneReason.js` | 2 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/lib/northStarLaneResult.js` | 2 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/lib/northStarMirror.js` | 2 | ポップアップ(応援レーン) / 状態速報ページ |
| `src/lib/northStarMirrorKey.js` | 2 | ポップアップ(応援レーン) / 状態速報ページ |
| `src/lib/officialEventBannerDom.js` | 2 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/lib/officialStatsSource.js` | 2 | 記録エンジン(watchページ常駐) / ページ傍受 |
| `src/lib/opSoundEffectDiag.js` | 2 | ポップアップ(応援レーン) / 状態速報ページ |
| `src/lib/opSoundEffectDiagKey.js` | 2 | ポップアップ(応援レーン) / 状態速報ページ |
| `src/lib/panelActivity.js` | 2 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/lib/panelMetricsExport.js` | 2 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/lib/panelWakeCurtainDiagKey.js` | 2 | ポップアップ(応援レーン) / 状態速報ページ |
| `src/lib/parityVerdict.js` | 2 | ポップアップ(応援レーン) / 状態速報ページ |
| `src/lib/persistRowLiveIdRoute.js` | 2 | バックフィル SW / 記録エンジン(watchページ常駐) |
| `src/lib/phonePost.js` | 2 | 状態速報ページ / 会場モード(standalone) |
| `src/lib/phoneVoice.js` | 2 | Web版 追憶のきらめき ランキング(/live/) / 状態速報ページ |
| `src/lib/platform/fetchTimeout.js` | 2 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/lib/platform/venueGiftUnit.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/previewRenderAckKey.js` | 2 | ポップアップ(応援レーン) / 状態速報ページ |
| `src/lib/receiveDropCount.js` | 2 | 記録エンジン(watchページ常駐) / ページ傍受 |
| `src/lib/reportPreview.js` | 2 | ポップアップ(応援レーン) / 状態速報ページ |
| `src/lib/reportPreviewKey.js` | 2 | ポップアップ(応援レーン) / 状態速報ページ |
| `src/lib/roomHeatMirrorKey.js` | 2 | ポップアップ(応援レーン) / 状態速報ページ |
| `src/lib/scoreAnnounceDiag.js` | 2 | ポップアップ(応援レーン) / 状態速報ページ |
| `src/lib/scoreAnnounceDiagKey.js` | 2 | ポップアップ(応援レーン) / 状態速報ページ |
| `src/lib/scrapeGiftHistoryList.js` | 2 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/lib/selfActionCelebration.js` | 2 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/lib/sessionSummaryMirrorKey.js` | 2 | ポップアップ(応援レーン) / 状態速報ページ |
| `src/lib/slicedImageSrc.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/statusFastDiagLite.js` | 2 | 記録エンジン(watchページ常駐) / 状態速報ページ |
| `src/lib/statusFormat.js` | 2 | 状態速報ページ / Web版 状態(スマホ) |
| `src/lib/statusPublisherPlan.js` | 2 | ポップアップ(応援レーン) / 状態速報ページ |
| `src/lib/storageErrorState.js` | 2 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/lib/storyUserLaneRenderProbe.js` | 2 | ポップアップ(応援レーン) / 状態速報ページ |
| `src/lib/supportActivityTimeline.js` | 2 | コメビュ(別窓) / ポップアップ(応援レーン) |
| `src/lib/supporterRanking.js` | 2 | ポップアップ(応援レーン) / 状態速報ページ |
| `src/lib/supportTimelineHtml.js` | 2 | コメビュ(別窓) / ポップアップ(応援レーン) |
| `src/lib/swBackfillStagingFold.js` | 2 | バックフィル SW / 記録エンジン(watchページ常駐) |
| `src/lib/thumbSettings.js` | 2 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/lib/topSupporterFaces.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/trimMap.js` | 2 | 記録エンジン(watchページ常駐) / ページ傍受 |
| `src/lib/twitcasting/tcPageInfo.js` | 2 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/lib/userCommentProfileMerge.js` | 2 | コメビュ(別窓) / ポップアップ(応援レーン) |
| `src/lib/venueAvatar.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueAvatarDiagLine.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueBubbleBurst.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueBubbleChurn.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueBubbleLifecycle.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueBubbleVoiceSync.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueBusyCalm.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueCharacterFrame.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueComposeBox.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueCrowdCanvasHost.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueCrowdMotion.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueDisplayRows.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueDragScroll.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueEntryQueue.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueEventBoardView.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueFallbackSupportPicks.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueFit.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueGiftThrowsForUser.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueGiftVoiceItem.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueHeadlessVoiceItem.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueHeat.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueHoverCard.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueHoverCardProbe.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueHoverFacts.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueIncrementalAggregate.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueLaneBuckets.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueLaneMirrorSupply.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueLiveCommentRoute.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueLiveRoster.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueMaximize.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueMirrorAvatarEnrich.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueOfficialBoardView.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueOpenLatency.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venuePaintSchedule.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venuePersonPage.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venuePickupRing.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venuePickupSpeaker.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venuePresenceNote.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueRecentRows.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueResidents.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueRoster.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueSeatDomState.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueSeatingBackdrop.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueSeatLinkParity.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueSeatsDiag.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueSeatsDiagPace.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueSpeechCensus.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueSpeechPollGate.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueSpeechStats.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueSpeechStreak.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueSpokenHold.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueStatCardsSelf.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueStoryDiagMirrorPanel.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueTextBand.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueTileCountCensus.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueToggleButton.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueToggleClearance.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueViewport.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/venueWindowVideo.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/versionMismatch.js` | 2 | ポップアップ(応援レーン) / 状態速報ページ |
| `src/lib/videoCapture.js` | 2 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/lib/videoWatch/videoCommentPost.js` | 2 | ポップアップ(応援レーン) / 会場モード(standalone) |
| `src/lib/videoWatch/videoIdentity.js` | 2 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/lib/viewerCelebrationMatch.js` | 2 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/lib/visitNoticeVoice.js` | 2 | コメビュ(別窓) / 状態速報ページ |
| `src/lib/voiceComment.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/watchCelebrationOverlay.js` | 2 | 記録エンジン(watchページ常駐) / ポップアップ(応援レーン) |
| `src/lib/watchLink.js` | 2 | 状態速報ページ / 会場モード(standalone) |
| `src/lib/xIntentUrl.js` | 2 | Web版 追憶のきらめき ランキング(/live/) / ポップアップ(応援レーン) |
| `src/lib/youtube/youtubeThumbnailUrl.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `src/lib/youtube/ytWording.js` | 2 | 記録エンジン(watchページ常駐) / 会場モード(standalone) |
| `app/app.js` | 1 | Web版 状態(スマホ) |
| `app/live-view-block.js` | 1 | Web版 追憶のきらめき ランキング(/live/) |
| `app/live-view-dock.js` | 1 | Web版 追憶のきらめき ランキング(/live/) |
| `app/live-view-native-voice.js` | 1 | Web版 追憶のきらめき ランキング(/live/) |
| `src/data/acquirers/laneFromStorage.js` | 1 | ポップアップ(応援レーン) |
| `src/data/sources/laneFromStoredComments.js` | 1 | ポップアップ(応援レーン) |
| `src/data/store/laneStore.js` | 1 | ポップアップ(応援レーン) |
| `src/domain/lane/aggregate.js` | 1 | ポップアップ(応援レーン) |
| `src/domain/lane/evidence.js` | 1 | ポップアップ(応援レーン) |
| `src/domain/observations/vocabulary.js` | 1 | 状態速報ページ |
| `src/domain/user/avatar.js` | 1 | ポップアップ(応援レーン) |
| `src/extension/anon-number-sw.js` | 1 | バックフィル SW |
| `src/extension/backfill-sw-entry.js` | 1 | バックフィル SW |
| `src/extension/comeview-entry.js` | 1 | コメビュ(別窓) |
| `src/extension/comeviewLivePushClient.js` | 1 | コメビュ(別窓) |
| `src/extension/comeviewLivePushHost.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/extension/composeQuickSheet.js` | 1 | ポップアップ(応援レーン) |
| `src/extension/content-entry.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/extension/ext-census-sw.js` | 1 | バックフィル SW |
| `src/extension/fanLinkClient.js` | 1 | 状態速報ページ |
| `src/extension/followTasteConsent.js` | 1 | ポップアップ(応援レーン) |
| `src/extension/hydrateNicoVideoVenueMore.js` | 1 | ポップアップ(応援レーン) |
| `src/extension/live-ranking-entry.js` | 1 | Web版 追憶のきらめき ランキング(/live/) |
| `src/extension/liveDirectComments.js` | 1 | Web版 追憶のきらめき ランキング(/live/) |
| `src/extension/liveEventsPublisher.js` | 1 | 状態速報ページ |
| `src/extension/marketingExportTabOpen.js` | 1 | ポップアップ(応援レーン) |
| `src/extension/native-voice-sw-entry.js` | 1 | 任意のローカル音声補助 SW |
| `src/extension/offscreen-entry.js` | 1 | コメント IDB 書き手 |
| `src/extension/orphanTabAutoReloadHost.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/extension/page-intercept-entry.js` | 1 | ページ傍受 |
| `src/extension/pageCaptureGaugePaint.js` | 1 | ポップアップ(応援レーン) |
| `src/extension/phoneVoicePublisher.js` | 1 | 状態速報ページ |
| `src/extension/pickup-entry.js` | 1 | PICK UP だけの別ウィンドウ |
| `src/extension/popup-entry.js` | 1 | ポップアップ(応援レーン) |
| `src/extension/popup/attachAiDiagButtonHandler.js` | 1 | ポップアップ(応援レーン) |
| `src/extension/popup/broadcasterCasterThumb.js` | 1 | ポップアップ(応援レーン) |
| `src/extension/popup/eventLiveBoardPopup.js` | 1 | ポップアップ(応援レーン) |
| `src/extension/popup/init/devMonitorExport.js` | 1 | ポップアップ(応援レーン) |
| `src/extension/popup/init/frameTheme.js` | 1 | ポップアップ(応援レーン) |
| `src/extension/popup/nicoEstimatedSpendChip.js` | 1 | ポップアップ(応援レーン) |
| `src/extension/popup/nlMainScrollGuard.js` | 1 | ポップアップ(応援レーン) |
| `src/extension/popup/renderAcquisitionDashboard.js` | 1 | ポップアップ(応援レーン) |
| `src/extension/popup/report/htmlReportDocument.js` | 1 | ポップアップ(応援レーン) |
| `src/extension/popup/supportTimelineOpen.js` | 1 | ポップアップ(応援レーン) |
| `src/extension/popup/videoBoardScrollAnchor.js` | 1 | ポップアップ(応援レーン) |
| `src/extension/popup/viewerSurgeNote.js` | 1 | ポップアップ(応援レーン) |
| `src/extension/popup/wireEmotionColorControls.js` | 1 | ポップアップ(応援レーン) |
| `src/extension/popup/wireLaneUserDetailOpen.js` | 1 | ポップアップ(応援レーン) |
| `src/extension/popup/wireMicQuickButton.js` | 1 | ポップアップ(応援レーン) |
| `src/extension/popup/wireModerationActions.js` | 1 | ポップアップ(応援レーン) |
| `src/extension/popup/wireMoodPrefsControls.js` | 1 | ポップアップ(応援レーン) |
| `src/extension/popup/wirePanelVoiceReadingButton.js` | 1 | ポップアップ(応援レーン) |
| `src/extension/popup/wirePopHelpers.js` | 1 | ポップアップ(応援レーン) |
| `src/extension/popup/wirePopKeyboardScroll.js` | 1 | ポップアップ(応援レーン) |
| `src/extension/popup/wireShareCard.js` | 1 | ポップアップ(応援レーン) |
| `src/extension/popup/wireVenueSplit.js` | 1 | ポップアップ(応援レーン) |
| `src/extension/popup/wireVoiceChorusToggle.js` | 1 | ポップアップ(応援レーン) |
| `src/extension/popup/wireVoiceGpuTip.js` | 1 | ポップアップ(応援レーン) |
| `src/extension/popup/wireVoiceNarrowSelect.js` | 1 | ポップアップ(応援レーン) |
| `src/extension/popup/wireVoiceQualitySelect.js` | 1 | ポップアップ(応援レーン) |
| `src/extension/popup/wireVoiceSkipSymbolsToggle.js` | 1 | ポップアップ(応援レーン) |
| `src/extension/popup/wireVoiceVolumeSlider.js` | 1 | ポップアップ(応援レーン) |
| `src/extension/recordingToggle.js` | 1 | ポップアップ(応援レーン) |
| `src/extension/rowPacer.js` | 1 | Web版 追憶のきらめき ランキング(/live/) |
| `src/extension/speechTranscriptPanel.js` | 1 | ポップアップ(応援レーン) |
| `src/extension/status-entry.js` | 1 | 状態速報ページ |
| `src/extension/statusDeviceCred.js` | 1 | 状態速報ページ |
| `src/extension/statusOtherServicesDump.js` | 1 | 状態速報ページ |
| `src/extension/statusPublisherHost.js` | 1 | ポップアップ(応援レーン) |
| `src/extension/statusSmartphoneCard.js` | 1 | 状態速報ページ |
| `src/extension/statusSupporterInfluence.js` | 1 | 状態速報ページ |
| `src/extension/venue-entry.js` | 1 | 会場モード(standalone) |
| `src/extension/viewerBehaviorBoardPaint.js` | 1 | ポップアップ(応援レーン) |
| `src/extension/viewerBehaviorLiveLayout.js` | 1 | ポップアップ(応援レーン) |
| `src/extension/voice-native-guide-entry.js` | 1 | ローカル音声補助の導入案内 |
| `src/extension/voiceInputRemote.js` | 1 | ポップアップ(応援レーン) |
| `src/extension/whatsNewNoticeUi.js` | 1 | ポップアップ(応援レーン) |
| `src/extension/wireVideoLanePersonDetail.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/acquisitionDashboardChart.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/aiShareDiagnosticsMarkdown.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/aiShareDiagSchema.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/aiShareFastDiagKey.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/aiShareFullText.js` | 1 | 状態速報ページ |
| `src/lib/aiShareTextChanged.js` | 1 | 状態速報ページ |
| `src/lib/applyPopupWindowBounds.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/autoBackupState.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/autoPublishDecision.js` | 1 | 状態速報ページ |
| `src/lib/autoSectionCensus.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/avatarEntryCounts.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/avatarLoadReport.js` | 1 | 状態速報ページ |
| `src/lib/avatarRetrySweepThrottle.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/backfillBottleneck.js` | 1 | 状態速報ページ |
| `src/lib/backfillFlushThreshold.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/backfillHeartbeat.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/backfillRemoveGiftSystemMessages.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/backfillRotationGate.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/backfillSlotAutoThrottle.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/backfillVisibilityRearm.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/backgroundWatchTab.js` | 1 | 状態速報ページ |
| `src/lib/bandScale.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/bandScaleBoot.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/besideOverflowGuard.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/blackScreenOwnerCells.js` | 1 | 状態速報ページ |
| `src/lib/blobDownload.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/bootTimeline.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/bootTimelineBoot.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/broadcastCrossCompare.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/broadcastDurationLabel.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/broadcasterAvatarDisplay.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/broadcasterFollowTarget.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/broadcasterHead.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/broadcasterReputationKeywords.js` | 1 | 状態速報ページ |
| `src/lib/broadcasterReputationView.js` | 1 | 状態速報ページ |
| `src/lib/broadcasterUidTracker.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/broadcasterUserId.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/broadcastReportSummary.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/broadcastScore.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/broadcastScoreHtml.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/broadcastScorePanelViewModel.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/broadcastSessionRows.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/broadcastSessionSummaryDb.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/broadcastSessionSummaryFlush.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/broadcastWaveformFingerprint.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/buildAgeCell.js` | 1 | 状態速報ページ |
| `src/lib/buildNorthStarAdRankingStatsHtml.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/buriedInstrumentCells.js` | 1 | 状態速報ページ |
| `src/lib/captionMarketingSignals.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/captureAuditionRichviewEventScoreDiagProbe.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/captureErrors.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/cardFreshnessNote.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/catchingUpVerdict.js` | 1 | 状態速報ページ |
| `src/lib/celebrationCommentIncrementalScan.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/celebrationCommentScanSeed.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/changelog.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/channelBroadcasterMeta.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/cheerPalette.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/chikuranCard.js` | 1 | 状態速報ページ |
| `src/lib/chikuranHeaderDom.js` | 1 | 状態速報ページ |
| `src/lib/chProgramAlias.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/chStorageLiveId.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/cleanNdgrChatRows.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/cloakFailsafeMarker.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/coalescedRepaintScheduler.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/comeviewInstantRender.js` | 1 | コメビュ(別窓) |
| `src/lib/comeviewTimelineDiff.js` | 1 | コメビュ(別窓) |
| `src/lib/comeviewWindowGeometry.js` | 1 | コメビュ(別窓) |
| `src/lib/commentChunkReuse.js` | 1 | コメビュ(別窓) |
| `src/lib/commentChunkTopUp.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/commentComposeShortcuts.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/commentCountProvenance.js` | 1 | 状態速報ページ |
| `src/lib/commentEchoDetector.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/commenterFollowAnalytics.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/commenterFollowingListCache.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/commenterFollowingListCap.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/commenterSurvivalCurve.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/commentFatigue.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/commentHarvest.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/commentIntentTally.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/commentKindnessDisplayModel.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/commentMirrorPublishGate.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/commentObservabilityDiag.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/commentPanelHealthProbe.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/commentPanelStatus.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/commentPipelineLog.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/commentPostDeadline.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/commentPostDom.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/commentPostStatusPresentation.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/commentPostWatchTarget.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/commentProgressMonitor.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/commentSendTroubleshootHint.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/commentSilenceZones.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/commentSubmitConfirm.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/commentSubmitSteps.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/commentTickerLatestHtml.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/commentTimelineReport.js` | 1 | 状態速報ページ |
| `src/lib/commentVelocityTimeline.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/commentVelocityWindow.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/commentWriteModeDiagKey.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/completenessScore.js` | 1 | 状態速報ページ |
| `src/lib/concurrentCalibrationFit.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/concurrentPeakAnalysis.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/concurrentResolvedFromSnapshot.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/concurrentTimelineSeries.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/contentViewerNicoadCelebration.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/crossSupporterRanking.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/currentLiveIdOrigin.js` | 1 | 状態速報ページ |
| `src/lib/customSoundDiag.js` | 1 | 状態速報ページ |
| `src/lib/customSoundPreset.js` | 1 | 状態速報ページ |
| `src/lib/dailyStop.js` | 1 | 状態速報ページ |
| `src/lib/deepExportPolicy.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/deepHarvestReason.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/devMonitorAvatarStats.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/devMonitorDebugSubset.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/devMonitorGiftRankingExtrasHtml.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/devMonitorPaintGate.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/devMonitorTrendSession.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/devMonitorViz.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/devMonitorVizHtml.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/devReloadSignal.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/diagnosisRegistry.js` | 1 | 状態速報ページ |
| `src/lib/diagnosticErrorRing.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/diagnosticRedact.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/diagnosticRingStore.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/diagnosticsTrust.js` | 1 | 状態速報ページ |
| `src/lib/diagPaintDeferGate.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/diagWarnings.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/displayEntriesMemo.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/domHarvestScrollDefer.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/domTreeCensus.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/effectDetailCells.js` | 1 | 状態速報ページ |
| `src/lib/elementValuesMemo.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/enrichmentAvatarFallback.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/errorAutoDiagnosis.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/eventLiveBoardHtml.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/eventRankingReportModel.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/eventRankingSectionHtml.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/eventSelfStatusHeaderHtml.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/excludeBroadcasterFromRankedRooms.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/executeScriptWithTimeout.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/exportDownloadFilename.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/exportStageProfiler.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/exportWaitNarration.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/externalFetchCells.js` | 1 | 状態速報ページ |
| `src/lib/externalLinksSectionHtml.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/fanLink.js` | 1 | 状態速報ページ |
| `src/lib/fastDiagFullGate.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/finalDetailCells.js` | 1 | 状態速報ページ |
| `src/lib/flickerMeter.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/flickerMeterBoot.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/formatDateTime.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/formatGiftSubAppHistory.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/forwardReactivation.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/frozenElapsedOnEnd.js` | 1 | 状態速報ページ |
| `src/lib/geminiNanoBridge.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/giftAdPicksCarry.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/giftAdPipelineCensus.js` | 1 | 状態速報ページ |
| `src/lib/giftBahamutCelebration.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/giftCommentThrowKey.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/giftHistoryMirror.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/giftHistoryNorthStarPaintKey.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/giftHistoryOfficialReconcile.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/giftHistorySourcePreference.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/giftHistoryViewModel.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/giftItemlessHold.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/giftItemsMirror.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/giftLedgerItemLabel.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/giftMomentumAnalytics.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/giftPanelShape.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/giftQuickStatsHtml.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/giftRankStripConfig.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/giftRecord.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/giftRelayStorageLiveId.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/giftSenderObservation.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/giftStorageRmw.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/giftSubAppHistoryBlocksHtml.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/giftSubAppIframeDomShape.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/giftSubAppRelayTrust.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/giftThrowLedgerTableHtml.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/globalFetchRateLimiter.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/googleSuggest.js` | 1 | 状態速報ページ |
| `src/lib/gzipBody.js` | 1 | 状態速報ページ |
| `src/lib/healthCellGroups.js` | 1 | 状態速報ページ |
| `src/lib/healthCells.js` | 1 | 状態速報ページ |
| `src/lib/heavyCachePreserve.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/heavyChunkReadReuse.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/heldRowsWithTail.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/hiddenGiftAdReload.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/hiddenLanePublishGate.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/hiddenOfficialIframeReinjectGate.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/hiddenPublishPolicy.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/hiddenTabExternalFetchGate.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/htmlReportCommenterFollowSection.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/htmlReportConceptGuide.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/htmlReportEmbed.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/identityAcquisitionCensus.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/iframeOfficialDomFromRelay.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/inferBroadcasterUserIdFromComments.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/influenceMomentAnalytics.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/influenceMomentSection.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/initShadeFailsafe.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/inlineBelowWideRowInsert.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/inlineFirstPaintGate.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/inlineHostAnchorScoring.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/inlineHostBesideSizing.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/inlineHostDockSizing.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/inlineHostLayoutReset.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/inlineHostLeave.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/inlineHostMoveProbe.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/inlineHostRecoveryGate.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/inlineHostVisibilityIntent.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/inlineModeFlags.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/inlinePanelFocusGate.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/inlinePanelPlacementResolver.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/inlinePanelPlacementStorage.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/inlinePanelShowGate.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/inlinePanelViewportWide.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/inlinePlacementNarrowHint.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/inlinePopupHostPrimaryPick.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/inlinePopupIframeVisibilityPolicy.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/instagram/igPostReport.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/instagram/igPostReportInput.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/instagrammerCompare.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/instagrammerProfile.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/interceptAvatarHydration.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/interceptBinaryTextExtract.js` | 1 | ページ傍受 |
| `src/lib/interceptCacheMerge.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/interceptViewerJoinSignals.js` | 1 | ページ傍受 |
| `src/lib/interceptVisitorProbeDebug.js` | 1 | ページ傍受 |
| `src/lib/isInsideRecommendedLiveSection.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/isInsideRecommendedUserSection.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/keyboardTypeDiagnostic.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/kickLivestreams.js` | 1 | Web版 追憶のきらめき ランキング(/live/) |
| `src/lib/kiramekiAwards.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/kiramekiAwardsSectionHtml.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/knownRowTotals.js` | 1 | コメント IDB 書き手 |
| `src/lib/kpiValueSplit.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/laneCrowdLimit.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/laneDetailCells.js` | 1 | 状態速報ページ |
| `src/lib/laneDiag.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/laneDomSelfMeasure.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/laneImportShadow.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/laneLinkTier.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/laneMirrorPerLivePublish.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/laneMirrorPublishPace.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/laneMirrorWriterYield.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/lanePublishSkipDiag.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/lanePulseProbe.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/laneRosterKeeper.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/laneSecondRenderPolicy.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/laneSupplyOriginDiag.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/laneTickProbe.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/laneTileOscillation.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/lastWatchUrlAdoption.js` | 1 | 状態速報ページ |
| `src/lib/lightSupplyOverwriteGuard.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/liveCommentTally.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/liveElapsedExtrapolate.js` | 1 | Web版 状態(スマホ) |
| `src/lib/liveEventBatch.js` | 1 | 状態速報ページ |
| `src/lib/liveEventSender.js` | 1 | 状態速報ページ |
| `src/lib/liveHealthScore.js` | 1 | 状態速報ページ |
| `src/lib/liveMotion.js` | 1 | Web版 追憶のきらめき ランキング(/live/) |
| `src/lib/liveMovers.js` | 1 | Web版 追憶のきらめき ランキング(/live/) |
| `src/lib/livePersistInterval.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/livePlatformsHtml.js` | 1 | Web版 追憶のきらめき ランキング(/live/) |
| `src/lib/liveRecentHoverCard.js` | 1 | Web版 追憶のきらめき ランキング(/live/) |
| `src/lib/livesCardSignature.js` | 1 | 状態速報ページ |
| `src/lib/liveviewPublishOutcome.js` | 1 | 状態速報ページ |
| `src/lib/liveviewPublishOutcomeKey.js` | 1 | 状態速報ページ |
| `src/lib/liveviewPublishSelfDiag.js` | 1 | 状態速報ページ |
| `src/lib/liveViewPublishSignature.js` | 1 | 状態速報ページ |
| `src/lib/liveWriteChain.js` | 1 | バックフィル SW |
| `src/lib/loadLastBroadcastSummary.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/longTaskTracker.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/mainThreadBlockerBoot.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/mainThreadBlockerCensus.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/mangaBroadcastSummary.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/marketingChartsHtml.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/marketingCheers.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/marketingExportGate.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/marketingExportTabState.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/marketingGiftThrowLedger.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/marketingOperatorReportHtml.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/marketingReportEmbed.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/marketingSupportParticipationCounts.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/mcpBridge/buildLiveMcpSnapshot.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/mcpBridge/buildMcpMismatchReasons.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/mcpBridge/buildMcpRankingSnippet.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/mcpBridge/schema.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/mcpBridge/validateLiveMcpSnapshot.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/mcpDiagDumpServices.js` | 1 | 状態速報ページ |
| `src/lib/mediaKitEmbed.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/mergeGiftHistoryThrows.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/mergeProgramStatsWatchIntoWatchMetaSnapshot.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/migrateInlinePanelBelowToDock.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/migrateInlinePanelFloatToDock.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/migrateSuggestInitialInlinePanelPlacement.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/mirrorBundle.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/mirrorBundleFlushScheduler.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/mirrorPayloadWrite.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/mirrorSanitize.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/moveNodePreservingState.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/nameplateToggleBoot.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/nameplateToggleFinder.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/ndgrBacklog.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/ndgrChatCapturedAt.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/ndgrFlushDedupKey.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/ndgrForwardCrawl.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/ndgrHiddenFlushThreshold.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/ndgrMessageDedupe.js` | 1 | ページ傍受 |
| `src/lib/ndgrUnknownSamplesBudget.js` | 1 | ページ傍受 |
| `src/lib/networkErrorProbe.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/nicoadCelebrationKey.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/nicoCommentPanelAssetLauncher.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/nicoliveDom.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/nicoliveRankingPick.js` | 1 | Web版 追憶のきらめき ランキング(/live/) |
| `src/lib/niconico/nicoFiberScanGate.js` | 1 | ページ傍受 |
| `src/lib/niconico/nicoUserWatchUrl.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/niconico/nicoVideoMarketingSource.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/niconico/nicoVideoVenueHtml.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/niconico/nicoVideoWatchCard.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/nicoReloadBuffer.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/nicoUserFollowingApi.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/nlMainScrollReveal.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/noActiveWatchDecision.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/northStarAcquisitionGauge.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/northStarCharaTrioConfig.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/northStarDetailCells.js` | 1 | 状態速報ページ |
| `src/lib/northStarFallbackHtml.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/northStarLaneGadgetChara.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/northStarLaneVisibility.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/northStarLaneWaitingUi.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/northStarMirrorPublishRace.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/noSpeechNote.js` | 1 | コメビュ(別窓) |
| `src/lib/numberConsistency.js` | 1 | 状態速報ページ |
| `src/lib/objectUrlRevokeQueue.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/observerTarget.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/officialCommentRate.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/officialEventDomBundle.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/officialEventRankChange.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/officialEventRankSoundEffect.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/officialStatsWindow.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/oggOpusMux.js` | 1 | 状態速報ページ |
| `src/lib/openingFiveMinuteCorrelation.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/opSoundDirector.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/orphanTabAutoReload.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/ouenBanner.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/ouenBannerDom.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/overlayShown.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/ownPostedUserIdSet.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/pageWatchScheduler.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/paintCompletionProbe.js` | 1 | 状態速報ページ |
| `src/lib/paintPerfLog.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/paintTopSupportRankStyleIntoElement.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/panelCoverCulprit.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/panelMetricsRequestPolicy.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/panelWakeCurtain.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/panelWakeCurtainDom.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/parseEmbeddedDataViewerInfo.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/passiveMirrorLiveIdGuard.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/pastSameBroadcasterLiveIds.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/persistableCommentRow.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/persistedTailRead.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/persistThrottle.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/phoneBlocklist.js` | 1 | Web版 追憶のきらめき ランキング(/live/) |
| `src/lib/phoneFetchErrorText.js` | 1 | Web版 状態(スマホ) |
| `src/lib/phoneSoundCues.js` | 1 | Web版 追憶のきらめき ランキング(/live/) |
| `src/lib/phoneVenueModel.js` | 1 | Web版 追憶のきらめき ランキング(/live/) |
| `src/lib/phoneVoiceEncode.js` | 1 | 状態速報ページ |
| `src/lib/phoneVoiceSender.js` | 1 | 状態速報ページ |
| `src/lib/pickBroadcasterNameForReputation.js` | 1 | 状態速報ページ |
| `src/lib/pickCommentsForExport.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/platform/chatItemsResend.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/platform/chatPendingSnapshot.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/platform/marketingPlatformChapters.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/platform/marketingVideoChapter.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/platform/postOwnerReplies.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/pollUntil.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/popupAiDiagOrchestrator.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/popupBooleanSettingController.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/popupBooleanSettingsRegistry.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/popupCelebrationGate.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/popupCloakRevealTiming.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/popupCommentStoreRead.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/popupContextBarModel.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/popupDiagAutoPublish.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/popupDiagUptimeNote.js` | 1 | 状態速報ページ |
| `src/lib/popupDomCensus.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/popupEntryPendingSelfPost.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/popupErrorLine.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/popupFrameCodec.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/popupFramePresets.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/popupMainScrollDefer.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/popupStorageRefreshCoalesce.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/popupVisibilityGate.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/popupWatchSnapshotPersist.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/popupWatchSnapshotRetry.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/popupWatchUrlResolveMultiTab.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/popupWindowEmptyHeight.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/prefersReducedMotion.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/previewHeavyHint.js` | 1 | 状態速報ページ |
| `src/lib/prewarmCoordinator.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/priorFollowEntries.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/privacyDisplay.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/probeRecommendedLiveSection.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/probeWatchPageDomStructure.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/profileCacheChainWriter.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/profileCacheWritePace.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/profileResolveState.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/provisionalLaneCommentRows.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/pruneLiveViewPublishBlob.js` | 1 | 状態速報ページ |
| `src/lib/pruneStaleEventDomLvs.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/rankedRoomsOrder.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/rankingPatrolMessages.js` | 1 | 状態速報ページ |
| `src/lib/rankingVisibleRetryDecision.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/rankOrderMeter.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/rankOrderMeterBoot.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/readAllCommentsForLive.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/recentBroadcastLiveIds.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/recentCommentsByUser.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/recordBreakdownInStep.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/recordingStallWatchdog.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/recordRate.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/refreshCoalescer.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/refreshCycleDeadline.js` | 1 | 状態速報ページ |
| `src/lib/refreshDutyGate.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/refreshStageClock.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/refreshTaskGuard.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/rememberedAvatarIndex.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/replayClassAnimation.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/replayCompose.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/reportAllCommentsCsv.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/reportCommentsCsv.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/reportCommentsTableSection.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/reportCompleteVoice.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/reportFriendlyMetaRowsHtml.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/reportHeadInfoRowsHtml.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/reportNextMemoSectionHtml.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/reportPreviewCtx.js` | 1 | 状態速報ページ |
| `src/lib/reportPreviewPublish.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/reportPseudoLvWatchUrl.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/reportSelfPostedRowsHtml.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/reportThumbedUsersSectionHtml.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/reportUserRoomTableHtml.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/resolveKiramekiReturningAndFirstTimeUserKeys.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/responseOrder.js` | 1 | Web版 状態(スマホ) |
| `src/lib/roomCardInnerHtml.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/roomHeatMirror.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/sameOriginContribRankingDomShape.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/sanitizeRoomAvatarsForBroadcaster.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/scoreAnnounce.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/scoreCountUp.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/scoreRadar.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/scrapeEventScoreRankingFromRichviewDom.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/scrapeTotalGiftCountList.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/scrollWhiteoutProbe.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/scrollWhiteoutReport.js` | 1 | 状態速報ページ |
| `src/lib/selfPostedSendNote.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/selfWrittenStorageKeys.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/sessionCommentCache.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/sessionSummaryCompareTableHtml.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/sessionSummaryMirror.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/share/shareCardDraw.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/share/shareCardModel.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/shareKeysFile.js` | 1 | 状態速報ページ |
| `src/lib/shortLivedMemo.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/shouldRearmBackfillForOfficialGap.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/shouldSkipDeepHarvest.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/shouldTriggerOfficialGapDeepHarvest.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/shownError.js` | 1 | Web版 追憶のきらめき ランキング(/live/) |
| `src/lib/sidepanelSelfDiagKey.js` | 1 | 状態速報ページ |
| `src/lib/silentFailureCells.js` | 1 | 状態速報ページ |
| `src/lib/singleFlightByKey.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/sourceProvenance.js` | 1 | 状態速報ページ |
| `src/lib/stableDisplayRows.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/stallTrace.js` | 1 | 状態速報ページ |
| `src/lib/standalonePopupClose.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/statCardsMirrorDom.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/statusActionAdvisor.js` | 1 | 状態速報ページ |
| `src/lib/statusCopyFreshness.js` | 1 | 状態速報ページ |
| `src/lib/statusCoreBatch.js` | 1 | 状態速報ページ |
| `src/lib/statusExtrasBatch.js` | 1 | 状態速報ページ |
| `src/lib/statusLiveElapsed.js` | 1 | 状態速報ページ |
| `src/lib/statusMindmapModel.js` | 1 | 状態速報ページ |
| `src/lib/statusMindmapSignature.js` | 1 | 状態速報ページ |
| `src/lib/statusReadPolicy.js` | 1 | 状態速報ページ |
| `src/lib/statusRefreshBackoff.js` | 1 | 状態速報ページ |
| `src/lib/statusRefreshInterval.js` | 1 | 状態速報ページ |
| `src/lib/statusShareUrls.js` | 1 | 状態速報ページ |
| `src/lib/statusTrend.js` | 1 | 状態速報ページ |
| `src/lib/statusTrendKey.js` | 1 | 状態速報ページ |
| `src/lib/storageKeyMemo.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/storageTriggerPolicy.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/storyDetailRelatedEntries.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/storyDiagCountsPace.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/storyDiagMonotonic.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/storyGrowthAppendPlan.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/storyGrowthCellSwap.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/storyGrowthChurn.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/storyGrowthLimits.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/storyGrowthRebuildReasons.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/storyUserLaneContaminationGuard.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/storyUserLaneRenderSignature.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/suggestInitialInlinePanelPlacement.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/summarizeDevMonitorGiftRanking.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/summarizeGiftSubAppHistoryDiag.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/supportAmount.js` | 1 | Web版 追憶のきらめき ランキング(/live/) |
| `src/lib/supporterChikuranScore.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/supporterPowerScoring.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/supporterRankingDom.js` | 1 | 状態速報ページ |
| `src/lib/supporterRowToPersonTile.js` | 1 | 状態速報ページ |
| `src/lib/supportersGiftsSection.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/supportersParity.js` | 1 | 状態速報ページ |
| `src/lib/supportGrowthInsights.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/supportTimelineGuard.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/swBackfillTrigger.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/swCrawlSlots.js` | 1 | バックフィル SW |
| `src/lib/symptomVerdicts.js` | 1 | 状態速報ページ |
| `src/lib/tabLeaderLock.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/thumbDb.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/thumbFifo.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/timelineMirrorWriteGate.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/tokenBucket.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/topSupportersMirror.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/topSupportRankAnonymousFold.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/topSupportRankLinesHtml.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/topSupportRankStripConfig.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/topSupportRankStripLines.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/topSupportRankStripStableKey.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/unknownVsAbsent.js` | 1 | 状態速報ページ |
| `src/lib/userEntryAvatarResolve.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/userLaneDiagSnapshot.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/userSupportGridAccent.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/venueAvatarReport.js` | 1 | 状態速報ページ |
| `src/lib/venueButtonSetting.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/venueModeCensus.js` | 1 | 状態速報ページ |
| `src/lib/venueOpenCache.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/venueStandaloneCompose.js` | 1 | 会場モード(standalone) |
| `src/lib/verifiedAvatarRegistry.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/videoWatch/readSavedVideoCard.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/videoWatch/videoBoardArchiveHydrate.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/videoWatch/videoCardMarketingSource.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/videoWatch/videoComeviewRoute.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/videoWatch/videoCommentArchive.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/videoWatch/videoCommentRows.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/videoWatch/videoLoadDoneCue.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/videoWatch/videoPanelCompose.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/videoWatch/videoRecordedCard.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/videoWatch/videoWatchCard.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/videoWatch/videoWatchCardStorage.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/viewerAvatarContaminationStrip.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/viewerCountProbeMerge.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/viewerRetentionEstimate.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/viewerRetentionSectionHtml.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/viewerSelfLaneAggregate.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/viewerSurge.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/viewerSurgeHtml.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/voiceBubbleRealtimeParity.js` | 1 | 状態速報ページ |
| `src/lib/voiceDetailCells.js` | 1 | 状態速報ページ |
| `src/lib/voiceInputDevices.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/voiceNativeBroker.js` | 1 | 任意のローカル音声補助 SW |
| `src/lib/voiceNativeProtocol.js` | 1 | 任意のローカル音声補助 SW |
| `src/lib/voiceReachabilityProbe.js` | 1 | 状態速報ページ |
| `src/lib/watchContext.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/watchFrameCommentPostGate.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/watchFrameRank.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/watchPageViewerProfile.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/watchPopupCelebrationGuard.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/watchPopupLoadDiagnostics.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/watchProgramEndState.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/watchSnapshotAlignment.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/watchSnapshotKey.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/watchSnapshotOfficialFields.js` | 1 | 記録エンジン(watchページ常駐) |
| `src/lib/watchSnapshotPartialMerge.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/watchTabPrioritize.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/watchUrlFreshness.js` | 1 | 状態速報ページ |
| `src/lib/whatsNewNotice.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/yieldToBrowserPaint.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/youtube/exportStoredComments.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/youtube/youtubeExportTabMatch.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/youtube/ytChatEmote.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/youtube/ytChatParse.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/youtube/ytCommentFeedStore.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/youtube/ytCommentFeedTabSignal.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/youtube/ytCommentRowVideo.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/youtube/ytCommentSendReason.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/youtube/ytLockupMeta.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/youtube/ytLvKeyBridge.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/youtube/ytPostedAt.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/youtube/ytRelatedVideos.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/youtube/ytReplyCount.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/youtube/ytSplitPersist.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/youtube/ytSupportRanking.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/youtube/ytVideoAutoFeed.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/youtube/ytVideoWatchCard.js` | 1 | ポップアップ(応援レーン) |
| `src/lib/youtube/ytVideoWatchMeta.js` | 1 | ポップアップ(応援レーン) |
| `src/server/nicoliveGuest.js` | 1 | Web版 追憶のきらめき ランキング(/live/) |
