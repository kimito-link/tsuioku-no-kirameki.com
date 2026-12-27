# 機能マップ: PICK UP だけの別ウィンドウ（`pickup`）

> `npm run feature-map` で再生成。手で編集しない。
> 起点 entry: `src/extension/pickup-entry.js`

## storage の出入り

- 書くキー: (なし)
- 読むキー: (なし)

## 構成ファイル（import 到達・最大40件表示）

```mermaid
graph LR
  n_pickup["PICK UP だけの別ウィンドウ"]
  n_pickup --> n_src_domain_user_identity_js["domain/user/identity.js"]:::shared
  n_pickup --> n_src_extension_influenceFaceAuditHook_js["extension/influenceFaceAuditHook.js"]:::shared
  n_pickup --> n_src_extension_influenceMarks_js["extension/influenceMarks.js"]:::shared
  n_pickup --> n_src_extension_venueInfluenceMark_js["extension/venueInfluenceMark.js"]:::shared
  n_pickup --> n_src_extension_venueMoveDrag_js["extension/venueMoveDrag.js"]:::shared
  n_pickup --> n_src_extension_venueWindowRemember_js["extension/venueWindowRemember.js"]:::shared
  n_pickup --> n_src_lib_abema_abParse_js["lib/abema/abParse.js"]:::shared
  n_pickup --> n_src_lib_anonNumberLedger_js["lib/anonNumberLedger.js"]:::shared
  n_pickup --> n_src_lib_anonNumberRegistry_js["lib/anonNumberRegistry.js"]:::shared
  n_pickup --> n_src_lib_anonymousIdenticon_js["lib/anonymousIdenticon.js"]:::shared
  n_pickup --> n_src_lib_avatarFallbackFromUrl_js["lib/avatarFallbackFromUrl.js"]:::shared
  n_pickup --> n_src_lib_bubblePlacement_js["lib/bubblePlacement.js"]:::shared
  n_pickup --> n_src_lib_chatBots_js["lib/chatBots.js"]:::shared
  n_pickup --> n_src_lib_comeviewRows_js["lib/comeviewRows.js"]:::shared
  n_pickup --> n_src_lib_commentEmotionHeatmap_js["lib/commentEmotionHeatmap.js"]:::shared
  n_pickup --> n_src_lib_deriveAvatarUrlFromUid_js["lib/deriveAvatarUrlFromUid.js"]:::shared
  n_pickup --> n_src_lib_emotionColorOverride_js["lib/emotionColorOverride.js"]:::shared
  n_pickup --> n_src_lib_emotionLexicon_js["lib/emotionLexicon.js"]:::shared
  n_pickup --> n_src_lib_estimatedViewerSpend_js["lib/estimatedViewerSpend.js"]:::shared
  n_pickup --> n_src_lib_extDocBusyCensus_js["lib/extDocBusyCensus.js"]:::shared
  n_pickup --> n_src_lib_extDocBusyCensusBoot_js["lib/extDocBusyCensusBoot.js"]:::shared
  n_pickup --> n_src_lib_extProcessCensusKey_js["lib/extProcessCensusKey.js"]:::shared
  n_pickup --> n_src_lib_faceImg_js["lib/faceImg.js"]:::shared
  n_pickup --> n_src_lib_faceOnError_js["lib/faceOnError.js"]:::shared
  n_pickup --> n_src_lib_htmlText_js["lib/htmlText.js"]:::shared
  n_pickup --> n_src_lib_influenceBadge_js["lib/influenceBadge.js"]:::shared
  n_pickup --> n_src_lib_influenceFaceAudit_js["lib/influenceFaceAudit.js"]:::shared
  n_pickup --> n_src_lib_influenceRanking_js["lib/influenceRanking.js"]:::shared
  n_pickup --> n_src_lib_influentialViewer_js["lib/influentialViewer.js"]:::shared
  n_pickup --> n_src_lib_instagram_igParse_js["lib/instagram/igParse.js"]:::shared
  n_pickup --> n_src_lib_jaCompoundCount_js["lib/jaCompoundCount.js"]:::shared
  n_pickup --> n_src_lib_kick_kickChatParse_js["lib/kick/kickChatParse.js"]:::shared
  n_pickup --> n_src_lib_kouhaku_time_js["lib/kouhaku/time.js"]:::shared
  n_pickup --> n_src_lib_letterFace_js["lib/letterFace.js"]:::shared
  n_pickup --> n_src_lib_mixch_mxParse_js["lib/mixch/mxParse.js"]:::shared
  n_pickup --> n_src_lib_moodPrefs_js["lib/moodPrefs.js"]:::shared
  n_pickup --> n_src_lib_nicoAnonymousDisplay_js["lib/nicoAnonymousDisplay.js"]:::shared
  n_pickup --> n_src_lib_nicoUserPage_js["lib/nicoUserPage.js"]:::shared
  n_pickup --> n_src_lib_noPageTranslate_js["lib/noPageTranslate.js"]:::shared
  n_pickup --> n_src_lib_personDisplayResolver_js["lib/personDisplayResolver.js"]:::shared
  classDef shared fill:#eee,stroke:#999,color:#666;
```

> ほか 36 ファイル省略（全件は storage-bus.md / metafile 参照）。
