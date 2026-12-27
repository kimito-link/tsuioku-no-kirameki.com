# 機能マップ: ポップアップ(応援レーン)（`popup`）

> `npm run feature-map` で再生成。手で編集しない。
> 起点 entry: `src/extension/popup-entry.js`

## storage の出入り

- 書くキー: `KEY_AI_SHARE_POPUP_DIAG`, `KEY_BACKFILL_ENABLED`, `KEY_BACKFILL_PROGRESS`, `KEY_CHEER_RECENT_V1`, `KEY_COMMENTER_FOLLOWING_LIST_CACHE`, `KEY_COMMENTER_FOLLOWING_LIST_CONSENT`, `KEY_COMMENT_INGEST_LOG`, `KEY_COMMENT_POST_DIAG`, `KEY_CONCURRENT_CALIBRATION_RING_V1`, `KEY_GIFT_RANKING_LANE_ENABLED`, `KEY_LANE_DIAG`, `KEY_LAST_WATCH_URL`, `KEY_MIC_LISTENING_UNTIL`, `KEY_MILESTONE_EFFECT_DIAG`, `KEY_OP_SOUND_EFFECT_DIAG`, `KEY_PAINT_PERF_RING_V1`, `KEY_PANEL_WAKE_CURTAIN_DIAG`, `KEY_POPUP_FRAME`, `KEY_POPUP_FRAME_CUSTOM`, `KEY_POP_KEEP_ALL`, `KEY_POP_USER_SCALE`, `KEY_PREVIEW_RENDER_ACK`, `KEY_REPORT_PREVIEW`, `KEY_SCORE_ANNOUNCE_DIAG`, `KEY_SHARE_CARD_PREFS`, `KEY_SOUND_MUTED`, `KEY_STORAGE_WRITE_ERROR`, `KEY_UPDATE_READY_DISMISSED`, `KEY_VOICE_INPUT_DEVICE`, `KEY_VOICE_INPUT_OK`, `KEY_VOICE_READING_ENABLED`, `fn:broadcasterProfileStorageKey`, `fn:commenterFollowLiveStorageKey`, `fn:perfDiagStorageKey`
- 読むキー: `KEY_AI_SHARE_FAST_DIAG`, `KEY_ANONYMOUS_IDENTICON_ENABLED`, `KEY_AUTOPATROL_ENABLED`, `KEY_AUTOPATROL_STATE`, `KEY_BACKFILL_AUTO_DISABLED`, `KEY_BACKFILL_PROGRESS`, `KEY_CALM_PANEL_MOTION`, `KEY_CHEER_RECENT_V1`, `KEY_CH_PROGRAM_ALIAS`, `KEY_COMMENTER_FOLLOWING_LIST_CACHE`, `KEY_COMMENTER_FOLLOWING_LIST_CONSENT`, `KEY_COMMENT_INGEST_LOG`, `KEY_COMMENT_PANEL_STATUS`, `KEY_COMMENT_TIMELINE_MIRROR`, `KEY_CONCURRENT_CALIBRATION_RING_V1`, `KEY_DEEP_HARVEST_QUIET_UI`, `KEY_FOLD_ANONYMOUS_IN_RANK_STRIP`, `KEY_GIFT_EFFECT_DIAG`, `KEY_GIFT_RANKING_LANE_ENABLED`, `KEY_INLINE_FLOATING_ANCHOR`, `KEY_INLINE_PANEL_AUTOSHOW_ENABLED`, `KEY_INLINE_PANEL_PLACEMENT`, `KEY_INLINE_PANEL_PLACEMENT_USER_EXPLICIT`, `KEY_INLINE_PANEL_VIEWPORT_WIDE_ONCE_DONE`, `KEY_INLINE_PANEL_VIEWPORT_WIDE_POLICY`, `KEY_INLINE_PANEL_WIDTH_MODE`, `KEY_LAST_WATCH_URL`, `KEY_MARKETING_EXPORT_MASK_LABELS`, `KEY_MIC_LISTENING_UNTIL`, `KEY_NORTH_STAR_MIRROR`, `KEY_OP_SOUND_ENABLED`, `KEY_POPUP_FRAME`, `KEY_POPUP_FRAME_CUSTOM`, `KEY_POP_KEEP_ALL`, `KEY_POP_USER_SCALE`, `KEY_PREVIEW_RENDER_ACK`, `KEY_RECORDING`, `KEY_RECORDING_WATCHDOG`, `KEY_REPORT_PREVIEW`, `KEY_SELF_POSTED_RECENTS`, `KEY_SHARE_CARD_PREFS`, `KEY_SOUND_MUTED`, `KEY_STAT_CARDS_MIRROR`, `KEY_STORAGE_WRITE_ERROR`, `KEY_STORY_GROWTH_COLLAPSED`, `KEY_SUPPORT_CELEBRATION_STATE`, `KEY_THUMB_AUTO`, `KEY_THUMB_INTERVAL_MS`, `KEY_TOP_SUPPORTERS_MIRROR`, `KEY_UPDATE_READY`, `KEY_UPDATE_READY_DISMISSED`, `KEY_VENUE_BUTTON_VISIBLE`, `KEY_VOICE_DIAG`, `KEY_VOICE_INPUT_DEVICE`, `KEY_VOICE_INPUT_OK`, `KEY_VOICE_READING_ENABLED`, `fn:broadcasterProfileStorageKey`, `fn:chunkIndexKey`, `fn:commentDbSummaryKey`, `fn:commenterFollowLiveStorageKey`, `fn:eventDomStorageKey`, `fn:eventParticipationStorageKey`, `fn:eventScoreRankingStorageKey`, `fn:eventVotingRankingStorageKey`, `fn:giftHistoryThrowsStorageKey`, `fn:giftSubAppHistoryStorageKey`, `fn:giftUsersStorageKey`, `fn:iframeOfficialDomStorageKey`, `fn:kokenContribStorageKey`, `fn:panelSummaryStorageKey`, `fn:summaryStorageKey`, `fn:tailStorageKey`, `fn:watchSnapshotStorageKey`, `nls_mcp_live_latest_v1`

## 構成ファイル（import 到達・最大40件表示）

```mermaid
graph LR
  n_popup["ポップアップ(応援レーン)"]
  n_popup --> n_src_data_acquirers_laneFromStorage_js["data/acquirers/laneFromStorage.js"]
  n_popup --> n_src_data_sources_laneFromStoredComments_js["data/sources/laneFromStoredComments.js"]
  n_popup --> n_src_data_store_laneStore_js["data/store/laneStore.js"]
  n_popup --> n_src_domain_lane_aggregate_js["domain/lane/aggregate.js"]
  n_popup --> n_src_domain_lane_columns_kontaPolicy_js["domain/lane/columns/kontaPolicy.js"]:::shared
  n_popup --> n_src_domain_lane_columns_linkPolicy_js["domain/lane/columns/linkPolicy.js"]:::shared
  n_popup --> n_src_domain_lane_columns_tanuPolicy_js["domain/lane/columns/tanuPolicy.js"]:::shared
  n_popup --> n_src_domain_lane_evidence_js["domain/lane/evidence.js"]
  n_popup --> n_src_domain_lane_tier_js["domain/lane/tier.js"]:::shared
  n_popup --> n_src_domain_user_avatar_js["domain/user/avatar.js"]
  n_popup --> n_src_domain_user_identity_js["domain/user/identity.js"]:::shared
  n_popup --> n_src_domain_user_nickname_js["domain/user/nickname.js"]:::shared
  n_popup --> n_src_extension_anonNumberClient_js["extension/anonNumberClient.js"]:::shared
  n_popup --> n_src_extension_anonNumberClientBoot_js["extension/anonNumberClientBoot.js"]:::shared
  n_popup --> n_src_extension_chProgramReadIdStore_js["extension/chProgramReadIdStore.js"]:::shared
  n_popup --> n_src_extension_composeQuickSheet_js["extension/composeQuickSheet.js"]
  n_popup --> n_src_extension_emotionColorOverrideBind_js["extension/emotionColorOverrideBind.js"]:::shared
  n_popup --> n_src_extension_followTasteConsent_js["extension/followTasteConsent.js"]
  n_popup --> n_src_extension_hydrateNicoVideoVenueMore_js["extension/hydrateNicoVideoVenueMore.js"]
  n_popup --> n_src_extension_influenceCacheClient_js["extension/influenceCacheClient.js"]:::shared
  n_popup --> n_src_extension_influenceFaceAuditHook_js["extension/influenceFaceAuditHook.js"]:::shared
  n_popup --> n_src_extension_influenceMarks_js["extension/influenceMarks.js"]:::shared
  n_popup --> n_src_extension_installStyleOnce_js["extension/installStyleOnce.js"]:::shared
  n_popup --> n_src_extension_marketingExportTabOpen_js["extension/marketingExportTabOpen.js"]
  n_popup --> n_src_extension_moodPrefsStorage_js["extension/moodPrefsStorage.js"]:::shared
  n_popup --> n_src_extension_muteButton_js["extension/muteButton.js"]:::shared
  n_popup --> n_src_extension_nico_timeshift_surface_js["extension/nico-timeshift-surface.js"]:::shared
  n_popup --> n_src_extension_pageCaptureGaugePaint_js["extension/pageCaptureGaugePaint.js"]
  n_popup --> n_src_extension_popup_attachAiDiagButtonHandler_js["extension/popup/attachAiDiagButtonHandler.js"]
  n_popup --> n_src_extension_popup_broadcasterCasterThumb_js["extension/popup/broadcasterCasterThumb.js"]
  n_popup --> n_src_extension_popup_eventLiveBoardPopup_js["extension/popup/eventLiveBoardPopup.js"]
  n_popup --> n_src_extension_popup_influenceLane_js["extension/popup/influenceLane.js"]:::shared
  n_popup --> n_src_extension_popup_init_devMonitorExport_js["extension/popup/init/devMonitorExport.js"]
  n_popup --> n_src_extension_popup_init_frameTheme_js["extension/popup/init/frameTheme.js"]
  n_popup --> n_src_extension_popup_nicoEstimatedSpendChip_js["extension/popup/nicoEstimatedSpendChip.js"]
  n_popup --> n_src_extension_popup_nlMainScrollGuard_js["extension/popup/nlMainScrollGuard.js"]
  n_popup --> n_src_extension_popup_renderAcquisitionDashboard_js["extension/popup/renderAcquisitionDashboard.js"]
  n_popup --> n_src_extension_popup_report_htmlReportDocument_js["extension/popup/report/htmlReportDocument.js"]
  n_popup --> n_src_extension_popup_videoBoardScrollAnchor_js["extension/popup/videoBoardScrollAnchor.js"]
  n_popup --> n_src_extension_popup_viewerSurgeNote_js["extension/popup/viewerSurgeNote.js"]
  classDef shared fill:#eee,stroke:#999,color:#666;
```

> ほか 762 ファイル省略（全件は storage-bus.md / metafile 参照）。
