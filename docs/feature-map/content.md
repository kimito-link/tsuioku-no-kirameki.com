# 機能マップ: 記録エンジン(watchページ常駐)（`content`）

> `npm run feature-map` で再生成。手で編集しない。
> 起点 entry: `src/extension/content-entry.js`

## storage の出入り

- 書くキー: `KEY_AI_SHARE_FAST_DIAG`, `KEY_AUTO_BACKUP_STATE`, `KEY_BACKFILL_HEARTBEAT_INDEX`, `KEY_BACKFILL_LIVE_METRIC`, `KEY_BACKFILL_PROGRESS`, `KEY_CH_PROGRAM_ALIAS`, `KEY_COMMENT_INGEST_LOG`, `KEY_COMMENT_PANEL_STATUS`, `KEY_COMMENT_TIMELINE_MIRROR`, `KEY_COMMENT_WRITE_MODE_DIAG`, `KEY_CONCURRENT_CALIBRATION_RING_V1`, `KEY_DIAGNOSTICS_ERROR_RING_V1`, `KEY_GIFT_EFFECT_DIAG`, `KEY_INLINE_PANEL_AUTOSHOW_ENABLED`, `KEY_INLINE_PANEL_PLACEMENT`, `KEY_INLINE_PANEL_VIEWPORT_WIDE_ONCE_DONE`, `KEY_LAST_WATCH_URL`, `KEY_LIVE_BROADCASTER_CTX`, `KEY_LIVE_EVENTS_TAIL`, `KEY_MIC_LISTENING_UNTIL`, `KEY_RECORDING_WATCHDOG`, `KEY_SOUND_MUTED`, `KEY_STATUS_FAST_DIAG_LITE`, `KEY_STORAGE_WRITE_ERROR`, `KEY_UPDATE_READY_DISMISSED`, `KEY_VENUE_EFFECT_SOUND_PRESENCE`, `KEY_VENUE_LIVE_OPEN`, `KEY_VENUE_MAXIMIZED`, `KEY_VENUE_PICKUP_BEHIND`, `KEY_VENUE_PICKUP_POS`, `KEY_VENUE_PICKUP_SCALE`, `KEY_VENUE_PICKUP_WIDE`, `KEY_VENUE_SEATS_DIAG`, `KEY_VENUE_USER_SCALE`, `KEY_VENUE_WINDOW_VIDEO`, `KEY_VOICE_DIAG`, `KEY_VOICE_INPUT_OK`, `fn:adObservationStorageKey`, `fn:backfillHeartbeatKey`, `fn:chunkIndexKey`, `fn:chunkMigratedKey`, `fn:commenterFollowLiveStorageKey`, `fn:eventDomStorageKey`, `fn:eventParticipationStorageKey`, `fn:eventScoreRankingStorageKey`, `fn:eventVotingRankingStorageKey`, `fn:giftSubAppHistoryStorageKey`, `fn:giftUsersStorageKey`, `fn:iframeOfficialDomStorageKey`, `fn:kokenContribStorageKey`, `fn:liveEndedStorageKey`, `fn:nicoadContribStorageKey`, `fn:officialGiftPointsAggregateStorageKey`, `fn:panelSummaryStorageKey`, `fn:summaryStorageKey`, `fn:tailStorageKey`
- 読むキー: `KEY_AUTO_BACKUP_STATE`, `KEY_BACKFILL_AUTO_DISABLED`, `KEY_BACKFILL_BG_KICK_ENABLED`, `KEY_BACKFILL_ENABLED`, `KEY_BACKFILL_HEARTBEAT_INDEX`, `KEY_BACKFILL_SW_MODE`, `KEY_CDB_OFFSCREEN_ENABLED`, `KEY_CH_PROGRAM_ALIAS`, `KEY_COMMENTER_FOLLOW_CACHE`, `KEY_COMMENT_IDB_ENABLED`, `KEY_COMMENT_INGEST_LOG`, `KEY_COMMENT_PANEL_AUTO_RESTORE`, `KEY_CONCURRENT_CALIBRATION_RING_V1`, `KEY_DEEP_HARVEST_QUIET_UI`, `KEY_DEV_MONITOR_OVERLAY`, `KEY_DIAGNOSTICS_ERROR_RING_V1`, `KEY_EFFECT_SOUND_ENABLED`, `KEY_GIFT_RANKING_LANE_ENABLED`, `KEY_INCREMENTAL_DEDUP_ENABLED`, `KEY_INLINE_FLOATING_ANCHOR`, `KEY_INLINE_PANEL_AUTOSHOW_ENABLED`, `KEY_INLINE_PANEL_PLACEMENT`, `KEY_INLINE_PANEL_PLACEMENT_USER_EXPLICIT`, `KEY_INLINE_PANEL_VIEWPORT_WIDE_ONCE_DONE`, `KEY_INLINE_PANEL_VIEWPORT_WIDE_POLICY`, `KEY_INLINE_PANEL_WIDTH_MODE`, `KEY_LANE_MIRROR`, `KEY_LIVE_BROADCASTER_CTX`, `KEY_LIVE_EVENTS_WANTED`, `KEY_MIC_LISTENING_UNTIL`, `KEY_NDGR_DETERMINISTIC_BACKFILL`, `KEY_NDGR_FORWARD_ENABLED`, `KEY_POPUP_FRAME`, `KEY_POPUP_FRAME_CUSTOM`, `KEY_PROFILE_RESOLVE_STATE`, `KEY_RECORDING`, `KEY_RECORDING_WATCHDOG`, `KEY_SELF_POSTED_RECENTS`, `KEY_SOUND_MUTED`, `KEY_THUMB_AUTO`, `KEY_THUMB_INTERVAL_MS`, `KEY_UPDATE_READY`, `KEY_UPDATE_READY_DISMISSED`, `KEY_VENUE_BUTTON_VISIBLE`, `KEY_VENUE_MAXIMIZED`, `KEY_VENUE_PICKUP_BEHIND`, `KEY_VENUE_PICKUP_POS`, `KEY_VENUE_PICKUP_SCALE`, `KEY_VENUE_PICKUP_WIDE`, `KEY_VENUE_USER_SCALE`, `KEY_VENUE_WINDOW_VIDEO`, `KEY_VOICE_INPUT_OK`, `KEY_VOICE_QUALITY`, `fn:adObservationStorageKey`, `fn:eventDomStorageKey`, `fn:eventScoreRankingStorageKey`, `fn:giftHistoryThrowsStorageKey`, `fn:giftSubAppHistoryStorageKey`, `fn:giftUsersStorageKey`, `fn:kokenContribStorageKey`, `fn:liveEndedStorageKey`, `fn:nicoadContribStorageKey`, `fn:officialGiftPointsAggregateStorageKey`, `fn:tailStorageKey`, `fn:watchSnapshotStorageKey`

## 構成ファイル（import 到達・最大40件表示）

```mermaid
graph LR
  n_content["記録エンジン(watchページ常駐)"]
  n_content --> n_src_domain_lane_columns_kontaPolicy_js["domain/lane/columns/kontaPolicy.js"]:::shared
  n_content --> n_src_domain_lane_columns_linkPolicy_js["domain/lane/columns/linkPolicy.js"]:::shared
  n_content --> n_src_domain_lane_columns_tanuPolicy_js["domain/lane/columns/tanuPolicy.js"]:::shared
  n_content --> n_src_domain_lane_tier_js["domain/lane/tier.js"]:::shared
  n_content --> n_src_domain_user_identity_js["domain/user/identity.js"]:::shared
  n_content --> n_src_domain_user_nickname_js["domain/user/nickname.js"]:::shared
  n_content --> n_src_extension_anonNumberClient_js["extension/anonNumberClient.js"]:::shared
  n_content --> n_src_extension_anonNumberClientBoot_js["extension/anonNumberClientBoot.js"]:::shared
  n_content --> n_src_extension_charaDockCarry_js["extension/charaDockCarry.js"]:::shared
  n_content --> n_src_extension_comeviewLivePushHost_js["extension/comeviewLivePushHost.js"]
  n_content --> n_src_extension_consentGiftRankingWrite_js["extension/consentGiftRankingWrite.js"]:::shared
  n_content --> n_src_extension_emotionColorOverrideBind_js["extension/emotionColorOverrideBind.js"]:::shared
  n_content --> n_src_extension_influenceCacheClient_js["extension/influenceCacheClient.js"]:::shared
  n_content --> n_src_extension_influenceFaceAuditHook_js["extension/influenceFaceAuditHook.js"]:::shared
  n_content --> n_src_extension_influenceMarks_js["extension/influenceMarks.js"]:::shared
  n_content --> n_src_extension_installStyleOnce_js["extension/installStyleOnce.js"]:::shared
  n_content --> n_src_extension_moodPrefsStorage_js["extension/moodPrefsStorage.js"]:::shared
  n_content --> n_src_extension_muteButton_js["extension/muteButton.js"]:::shared
  n_content --> n_src_extension_nico_timeshift_surface_js["extension/nico-timeshift-surface.js"]:::shared
  n_content --> n_src_extension_openFailNote_js["extension/openFailNote.js"]:::shared
  n_content --> n_src_extension_orphanTabAutoReloadHost_js["extension/orphanTabAutoReloadHost.js"]
  n_content --> n_src_extension_panelPresence_js["extension/panelPresence.js"]:::shared
  n_content --> n_src_extension_popScrollKeyForwarders_js["extension/popScrollKeyForwarders.js"]:::shared
  n_content --> n_src_extension_recordingConsentGate_js["extension/recordingConsentGate.js"]:::shared
  n_content --> n_src_extension_recordingConsentUi_js["extension/recordingConsentUi.js"]:::shared
  n_content --> n_src_extension_soundHush_js["extension/soundHush.js"]:::shared
  n_content --> n_src_extension_statCardsLive_js["extension/statCardsLive.js"]:::shared
  n_content --> n_src_extension_story_laneContentLod_js["extension/story/laneContentLod.js"]:::shared
  n_content --> n_src_extension_story_renderStoryUserLaneDom_js["extension/story/renderStoryUserLaneDom.js"]:::shared
  n_content --> n_src_extension_story_virtualFaceLaneDom_js["extension/story/virtualFaceLaneDom.js"]:::shared
  n_content --> n_src_extension_updateBadge_js["extension/updateBadge.js"]:::shared
  n_content --> n_src_extension_venueBar_js["extension/venueBar.js"]:::shared
  n_content --> n_src_extension_venueBubblePlacer_js["extension/venueBubblePlacer.js"]:::shared
  n_content --> n_src_extension_venueBubbleSeatWait_js["extension/venueBubbleSeatWait.js"]:::shared
  n_content --> n_src_extension_venueClientWidthCache_js["extension/venueClientWidthCache.js"]:::shared
  n_content --> n_src_extension_venueDockLayout_js["extension/venueDockLayout.js"]:::shared
  n_content --> n_src_extension_venueEmptyMessage_js["extension/venueEmptyMessage.js"]:::shared
  n_content --> n_src_extension_venueEventBoard_js["extension/venueEventBoard.js"]:::shared
  n_content --> n_src_extension_venueFirstHint_js["extension/venueFirstHint.js"]:::shared
  n_content --> n_src_extension_venueInfluenceMark_js["extension/venueInfluenceMark.js"]:::shared
  classDef shared fill:#eee,stroke:#999,color:#666;
```

> ほか 662 ファイル省略（全件は storage-bus.md / metafile 参照）。
