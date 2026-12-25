# 機能マップ: ページ傍受（`page-intercept`）

> `npm run feature-map` で再生成。手で編集しない。
> 起点 entry: `src/extension/page-intercept-entry.js`

## storage の出入り

- 書くキー: (なし)
- 読むキー: (なし)

## 構成ファイル（import 到達・最大40件表示）

```mermaid
graph LR
  n_page_intercept["ページ傍受"]
  n_page_intercept --> n_src_domain_user_identity_js["domain/user/identity.js"]:::shared
  n_page_intercept --> n_src_lib_anonNumberLedger_js["lib/anonNumberLedger.js"]:::shared
  n_page_intercept --> n_src_lib_anonNumberRegistry_js["lib/anonNumberRegistry.js"]:::shared
  n_page_intercept --> n_src_lib_anonymousIdenticon_js["lib/anonymousIdenticon.js"]:::shared
  n_page_intercept --> n_src_lib_avatarFallbackFromUrl_js["lib/avatarFallbackFromUrl.js"]:::shared
  n_page_intercept --> n_src_lib_broadcastUrl_js["lib/broadcastUrl.js"]:::shared
  n_page_intercept --> n_src_lib_comeviewRows_js["lib/comeviewRows.js"]:::shared
  n_page_intercept --> n_src_lib_commentRecord_js["lib/commentRecord.js"]:::shared
  n_page_intercept --> n_src_lib_deriveAvatarUrlFromUid_js["lib/deriveAvatarUrlFromUid.js"]:::shared
  n_page_intercept --> n_src_lib_htmlText_js["lib/htmlText.js"]:::shared
  n_page_intercept --> n_src_lib_influentialViewer_js["lib/influentialViewer.js"]:::shared
  n_page_intercept --> n_src_lib_interceptBinaryTextExtract_js["lib/interceptBinaryTextExtract.js"]
  n_page_intercept --> n_src_lib_interceptViewerJoinSignals_js["lib/interceptViewerJoinSignals.js"]
  n_page_intercept --> n_src_lib_interceptVisitorProbeDebug_js["lib/interceptVisitorProbeDebug.js"]
  n_page_intercept --> n_src_lib_jaCompoundCount_js["lib/jaCompoundCount.js"]:::shared
  n_page_intercept --> n_src_lib_lengthDelimitedStream_js["lib/lengthDelimitedStream.js"]:::shared
  n_page_intercept --> n_src_lib_letterFace_js["lib/letterFace.js"]:::shared
  n_page_intercept --> n_src_lib_ndgrChatRows_js["lib/ndgrChatRows.js"]:::shared
  n_page_intercept --> n_src_lib_ndgrDecode_js["lib/ndgrDecode.js"]:::shared
  n_page_intercept --> n_src_lib_ndgrMessageDedupe_js["lib/ndgrMessageDedupe.js"]
  n_page_intercept --> n_src_lib_ndgrUnknownSamplesBudget_js["lib/ndgrUnknownSamplesBudget.js"]
  n_page_intercept --> n_src_lib_ndgrViewBasePick_js["lib/ndgrViewBasePick.js"]:::shared
  n_page_intercept --> n_src_lib_nicoAnonymousDisplay_js["lib/nicoAnonymousDisplay.js"]:::shared
  n_page_intercept --> n_src_lib_nicoUserPage_js["lib/nicoUserPage.js"]:::shared
  n_page_intercept --> n_src_lib_niconico_nicoFiberScanGate_js["lib/niconico/nicoFiberScanGate.js"]
  n_page_intercept --> n_src_lib_niconico_nicoVideoComments_js["lib/niconico/nicoVideoComments.js"]:::shared
  n_page_intercept --> n_src_lib_niconico_nicoVideoWatchMeta_js["lib/niconico/nicoVideoWatchMeta.js"]:::shared
  n_page_intercept --> n_src_lib_niconicoInterceptLearn_js["lib/niconicoInterceptLearn.js"]
  n_page_intercept --> n_src_lib_nlsInterceptAuth_js["lib/nlsInterceptAuth.js"]:::shared
  n_page_intercept --> n_src_lib_officialStatsSource_js["lib/officialStatsSource.js"]:::shared
  n_page_intercept --> n_src_lib_parseArrivalComment_js["lib/parseArrivalComment.js"]:::shared
  n_page_intercept --> n_src_lib_parseGiftComment_js["lib/parseGiftComment.js"]:::shared
  n_page_intercept --> n_src_lib_personFaceKey_js["lib/personFaceKey.js"]:::shared
  n_page_intercept --> n_src_lib_protobufVarint_js["lib/protobufVarint.js"]:::shared
  n_page_intercept --> n_src_lib_supportGrowthTileSrc_js["lib/supportGrowthTileSrc.js"]:::shared
  n_page_intercept --> n_src_lib_timeAuthority_js["lib/timeAuthority.js"]:::shared
  n_page_intercept --> n_src_lib_userIdPreference_js["lib/userIdPreference.js"]:::shared
  n_page_intercept --> n_src_lib_videoWatch_videoFacts_js["lib/videoWatch/videoFacts.js"]:::shared
  n_page_intercept --> n_src_lib_videoWatch_videoOfficialMetrics_js["lib/videoWatch/videoOfficialMetrics.js"]:::shared
  n_page_intercept --> n_src_lib_videoWatch_videoOfficialMetricsExtras_js["lib/videoWatch/videoOfficialMetricsExtras.js"]:::shared
  classDef shared fill:#eee,stroke:#999,color:#666;
```

> ほか 1 ファイル省略（全件は storage-bus.md / metafile 参照）。
