# 機能マップ: 状態速報ページ（`status`）

> `npm run feature-map` で再生成。手で編集しない。
> 起点 entry: `src/extension/status-entry.js`

## storage の出入り

- 書くキー: `KEY_FAN_LINK`, `KEY_LIVEVIEW_PUBLISH_PAYLOAD`, `KEY_LIVE_EVENTS_WANTED`, `KEY_PHONE_POST`, `KEY_SHARE_KEYS_SEEDED`, `KEY_SOURCE_PROVENANCE`, `KEY_STATUS_DEVICE_CRED`, `KEY_STATUS_TREND`, `KEY_STATUS_UPLOAD_CONFIG`, `KEY_WEB_PUBLISH_OPT_IN`
- 読むキー: `KEY_BACKFILL_LIVE_METRIC`, `KEY_COMMENT_POST_DIAG`, `KEY_COMMENT_TIMELINE_MIRROR`, `KEY_CUSTOM_SOUND_REV`, `KEY_FAN_LINK`, `KEY_GIFT_EFFECT_DIAG`, `KEY_LANE_DIAG`, `KEY_LANE_MIRROR`, `KEY_LAST_WATCH_URL`, `KEY_LIVEVIEW_PUBLISH_OUTCOME`, `KEY_MILESTONE_EFFECT_DIAG`, `KEY_NORTH_STAR_MIRROR`, `KEY_OP_SOUND_EFFECT_DIAG`, `KEY_PHONE_POST`, `KEY_REPORT_PREVIEW`, `KEY_SHARE_KEYS_SEEDED`, `KEY_SOURCE_PROVENANCE`, `KEY_STATUS_DEVICE_CRED`, `KEY_STATUS_FAST_DIAG_LITE`, `KEY_STATUS_TREND`, `KEY_STATUS_UPLOAD_CONFIG`, `KEY_STAT_CARDS_MIRROR`, `KEY_VENUE_SEATS_DIAG`, `KEY_VOICE_ASSIGNMENTS`, `KEY_VOICE_DIAG`, `KEY_VOICE_NARROW_MODE`, `KEY_VOICE_PERSON_MODES`, `KEY_VOICE_QUALITY`, `KEY_VOICE_READ_NAME_ENABLED`, `KEY_VOICE_SKIP_SYMBOLS`, `KEY_VOICE_WEAK_PC`, `KEY_WEB_PUBLISH_OPT_IN`, `fn:liveEndedStorageKey`, `fn:panelSummaryStorageKey`, `nls_last_auto_tab_reload`, `nls_stall_summary_v1`

## 構成ファイル（import 到達・最大40件表示）

```mermaid
graph LR
  n_status["状態速報ページ"]
  n_status --> n_src_domain_observations_vocabulary_js["domain/observations/vocabulary.js"]
  n_status --> n_src_domain_user_identity_js["domain/user/identity.js"]:::shared
  n_status --> n_src_extension_chProgramReadIdStore_js["extension/chProgramReadIdStore.js"]:::shared
  n_status --> n_src_extension_fanLinkClient_js["extension/fanLinkClient.js"]
  n_status --> n_src_extension_influenceFaceAuditHook_js["extension/influenceFaceAuditHook.js"]:::shared
  n_status --> n_src_extension_influenceMarks_js["extension/influenceMarks.js"]:::shared
  n_status --> n_src_extension_liveEventsPublisher_js["extension/liveEventsPublisher.js"]
  n_status --> n_src_extension_moodPrefsStorage_js["extension/moodPrefsStorage.js"]:::shared
  n_status --> n_src_extension_phonePostRelay_js["extension/phonePostRelay.js"]:::shared
  n_status --> n_src_extension_phoneVoicePublisher_js["extension/phoneVoicePublisher.js"]
  n_status --> n_src_extension_popup_influenceLane_js["extension/popup/influenceLane.js"]:::shared
  n_status --> n_src_extension_popup_savedControl_js["extension/popup/savedControl.js"]:::shared
  n_status --> n_src_extension_popup_wireInfluenceAnnounce_js["extension/popup/wireInfluenceAnnounce.js"]:::shared
  n_status --> n_src_extension_statusDeviceCred_js["extension/statusDeviceCred.js"]
  n_status --> n_src_extension_statusOtherServicesDump_js["extension/statusOtherServicesDump.js"]
  n_status --> n_src_extension_statusSmartphoneCard_js["extension/statusSmartphoneCard.js"]
  n_status --> n_src_extension_statusSupporterInfluence_js["extension/statusSupporterInfluence.js"]
  n_status --> n_src_extension_voiceQualitySetting_js["extension/voiceQualitySetting.js"]:::shared
  n_status --> n_src_lib_abema_abParse_js["lib/abema/abParse.js"]:::shared
  n_status --> n_src_lib_adMessageLines_js["lib/adMessageLines.js"]:::shared
  n_status --> n_src_lib_adObservationLog_js["lib/adObservationLog.js"]:::shared
  n_status --> n_src_lib_aiShareFullText_js["lib/aiShareFullText.js"]
  n_status --> n_src_lib_aiSharePopupDiagKey_js["lib/aiSharePopupDiagKey.js"]:::shared
  n_status --> n_src_lib_aiShareTextChanged_js["lib/aiShareTextChanged.js"]
  n_status --> n_src_lib_anomalyVerdict_js["lib/anomalyVerdict.js"]:::shared
  n_status --> n_src_lib_anonNumberLedger_js["lib/anonNumberLedger.js"]:::shared
  n_status --> n_src_lib_anonNumberRegistry_js["lib/anonNumberRegistry.js"]:::shared
  n_status --> n_src_lib_anonymousIdenticon_js["lib/anonymousIdenticon.js"]:::shared
  n_status --> n_src_lib_appendOnlyRowsFold_js["lib/appendOnlyRowsFold.js"]:::shared
  n_status --> n_src_lib_arrivalNoticeRows_js["lib/arrivalNoticeRows.js"]:::shared
  n_status --> n_src_lib_autoPublishDecision_js["lib/autoPublishDecision.js"]
  n_status --> n_src_lib_avatarComposeDiagLine_js["lib/avatarComposeDiagLine.js"]:::shared
  n_status --> n_src_lib_avatarFaceStore_js["lib/avatarFaceStore.js"]:::shared
  n_status --> n_src_lib_avatarFaceWorkerClient_js["lib/avatarFaceWorkerClient.js"]:::shared
  n_status --> n_src_lib_avatarFallbackFromUrl_js["lib/avatarFallbackFromUrl.js"]:::shared
  n_status --> n_src_lib_avatarLoadReport_js["lib/avatarLoadReport.js"]
  n_status --> n_src_lib_avatarPartAnchors_js["lib/avatarPartAnchors.js"]:::shared
  n_status --> n_src_lib_avatarPartsComposer_js["lib/avatarPartsComposer.js"]:::shared
  n_status --> n_src_lib_backfillBottleneck_js["lib/backfillBottleneck.js"]
  n_status --> n_src_lib_backfillRemoveRecommendedLivePollution_js["lib/backfillRemoveRecommendedLivePollution.js"]:::shared
  classDef shared fill:#eee,stroke:#999,color:#666;
```

> ほか 260 ファイル省略（全件は storage-bus.md / metafile 参照）。
