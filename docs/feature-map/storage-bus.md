# storage データバス図（自動生成）

> `npm run feature-map` で再生成。手で編集しない。
> chrome.storage.local のキーごとに「誰が書き(producer)・誰が読むか(consumer)」を示す。

## ⚠️ 断線の疑い（書く人だけ / 読む人だけ）

> 「書く人はいるが読む人がいない」「読む人はいるが書く人がいない」キー。
> **これは「疑い」であって確定ではない**(MVP の静的解析の限界):
> - 設定キー(`KEY_INLINE_*` 等)は書き手が lib の純関数経由で `storage.set` するため
>   この解析が producer を取りこぼす → 「読む人だけ」に偽陽性で出る。
> - 別コンテキスト(background.js・offscreen 等)や動的キー(`fn:xxxStorageKey`)で
>   補完される正常ケースもある。
> それでも **今回の broadcaster バグのような「経路がそもそも無い」断線はここに出る**。
> 1件ずつ実コードで確認すること(将来は `verify:map` で機械判定する=会議 Q4)。

- 🟠 **KEY_AI_SHARE_POPUP_DIAG** — 書く人だけ（読む経路が無い疑い）: src/extension/popup-entry.js
- 🟠 **KEY_LIVE_EVENTS_TAIL** — 書く人だけ（読む経路が無い疑い）: src/extension/content-entry.js
- 🟠 **KEY_MOOD_SHOW_NEGATIVE_PEOPLE** — 書く人だけ（読む経路が無い疑い）: src/extension/popup/wireMoodPrefsControls.js
- 🟠 **KEY_PAINT_PERF_RING_V1** — 書く人だけ（読む経路が無い疑い）: src/extension/popup-entry.js
- 🟠 **KEY_PANEL_WAKE_CURTAIN_DIAG** — 書く人だけ（読む経路が無い疑い）: src/lib/panelWakeCurtainDom.js
- 🟠 **KEY_SCORE_ANNOUNCE_DIAG** — 書く人だけ（読む経路が無い疑い）: src/extension/popup-entry.js
- 🟠 **KEY_SIDEPANEL_SELF_DIAG** — 書く人だけ（読む経路が無い疑い）: src/extension/sidepanel-entry.js
- 🟠 **KEY_SW_PROGRESS** — 書く人だけ（読む経路が無い疑い）: src/extension/backfill-sw-entry.js
- 🟠 **KEY_VENUE_EFFECT_SOUND_PRESENCE** — 書く人だけ（読む経路が無い疑い）: src/extension/venueBar.js
- 🟠 **KEY_VENUE_LIVE_OPEN** — 書く人だけ（読む経路が無い疑い）: src/extension/venueBar.js
- 🟠 **fn:backfillHeartbeatKey** — 書く人だけ（読む経路が無い疑い）: src/extension/content-entry.js
- 🟠 **fn:chunkMigratedKey** — 書く人だけ（読む経路が無い疑い）: src/extension/content-entry.js
- 🟠 **fn:nicoadContribStorageKey** — 書く人だけ（読む経路が無い疑い）: src/extension/content-entry.js
- 🟠 **fn:perfDiagStorageKey** — 書く人だけ（読む経路が無い疑い）: src/extension/popup-entry.js
- 🔵 **KEY_ANONYMOUS_IDENTICON_ENABLED** — 読む人だけ（書く経路が無い疑い）: src/extension/marketing-export-entry.js, src/extension/popup-entry.js
- 🔵 **KEY_AUTOPATROL_ENABLED** — 読む人だけ（書く経路が無い疑い）: src/extension/popup-entry.js
- 🔵 **KEY_AUTOPATROL_STATE** — 読む人だけ（書く経路が無い疑い）: src/extension/popup-entry.js
- 🔵 **KEY_BACKFILL_AUTO_DISABLED** — 読む人だけ（書く経路が無い疑い）: src/extension/content-entry.js, src/extension/popup-entry.js
- 🔵 **KEY_BACKFILL_BG_KICK_ENABLED** — 読む人だけ（書く経路が無い疑い）: src/extension/content-entry.js
- 🔵 **KEY_BACKFILL_SW_MODE** — 読む人だけ（書く経路が無い疑い）: src/extension/content-entry.js
- 🔵 **KEY_CALM_PANEL_MOTION** — 読む人だけ（書く経路が無い疑い）: src/extension/popup-entry.js
- 🔵 **KEY_CDB_OFFSCREEN_ENABLED** — 読む人だけ（書く経路が無い疑い）: src/extension/content-entry.js
- 🔵 **KEY_COMMENTER_FOLLOW_CACHE** — 読む人だけ（書く経路が無い疑い）: src/extension/content-entry.js
- 🔵 **KEY_COMMENT_IDB_ENABLED** — 読む人だけ（書く経路が無い疑い）: src/extension/content-entry.js
- 🔵 **KEY_COMMENT_PANEL_AUTO_RESTORE** — 読む人だけ（書く経路が無い疑い）: src/extension/content-entry.js
- 🔵 **KEY_CUSTOM_SOUND_REV** — 読む人だけ（書く経路が無い疑い）: src/extension/status-entry.js
- 🔵 **KEY_DEEP_HARVEST_QUIET_UI** — 読む人だけ（書く経路が無い疑い）: src/extension/content-entry.js, src/extension/popup-entry.js
- 🔵 **KEY_DEV_MONITOR_OVERLAY** — 読む人だけ（書く経路が無い疑い）: src/extension/content-entry.js
- 🔵 **KEY_EFFECT_SOUND_ENABLED** — 読む人だけ（書く経路が無い疑い）: src/extension/venueBar.js
- 🔵 **KEY_FOLD_ANONYMOUS_IN_RANK_STRIP** — 読む人だけ（書く経路が無い疑い）: src/extension/popup-entry.js
- 🔵 **KEY_INCREMENTAL_DEDUP_ENABLED** — 読む人だけ（書く経路が無い疑い）: src/extension/content-entry.js
- 🔵 **KEY_INLINE_FLOATING_ANCHOR** — 読む人だけ（書く経路が無い疑い）: src/extension/content-entry.js, src/extension/popup-entry.js
- 🔵 **KEY_INLINE_PANEL_PLACEMENT_USER_EXPLICIT** — 読む人だけ（書く経路が無い疑い）: src/extension/content-entry.js, src/extension/popup-entry.js
- 🔵 **KEY_INLINE_PANEL_VIEWPORT_WIDE_POLICY** — 読む人だけ（書く経路が無い疑い）: src/extension/content-entry.js, src/extension/popup-entry.js
- 🔵 **KEY_INLINE_PANEL_WIDTH_MODE** — 読む人だけ（書く経路が無い疑い）: src/extension/content-entry.js, src/extension/popup-entry.js
- 🔵 **KEY_LANE_MIRROR** — 読む人だけ（書く経路が無い疑い）: src/extension/status-entry.js, src/lib/venueOpenLatency.js
- 🔵 **KEY_LIVEVIEW_PUBLISH_OUTCOME** — 読む人だけ（書く経路が無い疑い）: src/extension/status-entry.js
- 🔵 **KEY_MARKETING_EXPORT_MASK_LABELS** — 読む人だけ（書く経路が無い疑い）: src/extension/marketing-export-entry.js, src/extension/popup-entry.js
- 🔵 **KEY_NDGR_DETERMINISTIC_BACKFILL** — 読む人だけ（書く経路が無い疑い）: src/extension/content-entry.js
- 🔵 **KEY_NDGR_FORWARD_ENABLED** — 読む人だけ（書く経路が無い疑い）: src/extension/content-entry.js
- 🔵 **KEY_NORTH_STAR_MIRROR** — 読む人だけ（書く経路が無い疑い）: src/extension/popup-entry.js, src/extension/status-entry.js
- 🔵 **KEY_OP_SOUND_ENABLED** — 読む人だけ（書く経路が無い疑い）: src/extension/popup-entry.js
- 🔵 **KEY_PROFILE_RESOLVE_STATE** — 読む人だけ（書く経路が無い疑い）: src/extension/content-entry.js
- 🔵 **KEY_RECORDING** — 読む人だけ（書く経路が無い疑い）: src/extension/content-entry.js, src/extension/popup-entry.js
- 🔵 **KEY_SELF_POSTED_RECENTS** — 読む人だけ（書く経路が無い疑い）: src/extension/content-entry.js, src/extension/popup-entry.js
- 🔵 **KEY_STAT_CARDS_MIRROR** — 読む人だけ（書く経路が無い疑い）: src/extension/popup-entry.js, src/extension/status-entry.js
- 🔵 **KEY_STORY_GROWTH_COLLAPSED** — 読む人だけ（書く経路が無い疑い）: src/extension/popup-entry.js
- 🔵 **KEY_SUPPORT_CELEBRATION_STATE** — 読む人だけ（書く経路が無い疑い）: src/extension/popup-entry.js
- 🔵 **KEY_THUMB_AUTO** — 読む人だけ（書く経路が無い疑い）: src/extension/content-entry.js, src/extension/popup-entry.js
- 🔵 **KEY_THUMB_INTERVAL_MS** — 読む人だけ（書く経路が無い疑い）: src/extension/content-entry.js, src/extension/popup-entry.js
- 🔵 **KEY_TOP_SUPPORTERS_MIRROR** — 読む人だけ（書く経路が無い疑い）: src/extension/popup-entry.js
- 🔵 **KEY_USER_COMMENT_PROFILE_CACHE** — 読む人だけ（書く経路が無い疑い）: src/extension/comeview-entry.js, src/extension/content-entry.js, src/extension/marketing-export-entry.js, src/extension/popup-entry.js, src/extension/venueBar.js
- 🔵 **KEY_VENUE_BUTTON_VISIBLE** — 読む人だけ（書く経路が無い疑い）: src/extension/content-entry.js, src/extension/popup-entry.js
- 🔵 **KEY_VOD_VIDEO_WATCH_CARD** — 読む人だけ（書く経路が無い疑い）: src/extension/marketing-export-entry.js
- 🔵 **KEY_VOICE_ASSIGNMENTS** — 読む人だけ（書く経路が無い疑い）: src/extension/phoneVoicePublisher.js
- 🔵 **KEY_VOICE_NARROW_MODE** — 読む人だけ（書く経路が無い疑い）: src/extension/comeview-entry.js, src/extension/phoneVoicePublisher.js
- 🔵 **KEY_VOICE_NATIVE_ENABLED** — 読む人だけ（書く経路が無い疑い）: src/extension/native-voice-sw-entry.js
- 🔵 **KEY_VOICE_QUALITY** — 読む人だけ（書く経路が無い疑い）: src/extension/voiceQualitySetting.js
- 🔵 **KEY_VOICE_READ_NAME_ENABLED** — 読む人だけ（書く経路が無い疑い）: src/extension/phoneVoicePublisher.js
- 🔵 **KEY_VOICE_SKIP_SYMBOLS** — 読む人だけ（書く経路が無い疑い）: src/extension/phoneVoicePublisher.js
- 🔵 **KEY_YT_VIDEO_WATCH_CARD** — 読む人だけ（書く経路が無い疑い）: src/extension/marketing-export-entry.js
- 🔵 **fn:commentDbSummaryKey** — 読む人だけ（書く経路が無い疑い）: src/extension/popup-entry.js
- 🔵 **fn:followerSamplesStorageKey** — 読む人だけ（書く経路が無い疑い）: src/extension/marketing-export-entry.js
- 🔵 **fn:giftHistoryThrowsStorageKey** — 読む人だけ（書く経路が無い疑い）: src/extension/content-entry.js, src/extension/marketing-export-entry.js, src/extension/popup-entry.js
- 🔵 **fn:watchSnapshotStorageKey** — 読む人だけ（書く経路が無い疑い）: src/extension/comeview-entry.js, src/extension/marketing-export-entry.js, src/extension/popup/report/htmlReportDocument.js, src/extension/popup-entry.js, src/extension/venueBar.js
- 🔵 **nls_last_auto_tab_reload** — 読む人だけ（書く経路が無い疑い）: src/extension/status-entry.js
- 🔵 **nls_mcp_live_latest_v1** — 読む人だけ（書く経路が無い疑い）: src/extension/popup/init/devMonitorExport.js
- 🔵 **nls_stall_summary_v1** — 読む人だけ（書く経路が無い疑い）: src/extension/status-entry.js

## 全 storage キー

| キー | 書く人(producer) | 読む人(consumer) |
|---|---|---|
| `KEY_AI_SHARE_FAST_DIAG` | extension/content-entry.js | extension/popup-entry.js |
| `KEY_AI_SHARE_POPUP_DIAG` | extension/popup-entry.js | — |
| `KEY_ANONYMOUS_IDENTICON_ENABLED` | — | extension/marketing-export-entry.js<br>extension/popup-entry.js |
| `KEY_AUTOPATROL_ENABLED` | — | extension/popup-entry.js |
| `KEY_AUTOPATROL_STATE` | — | extension/popup-entry.js |
| `KEY_AUTO_BACKUP_STATE` | extension/content-entry.js | extension/content-entry.js |
| `KEY_BACKFILL_AUTO_DISABLED` | — | extension/content-entry.js<br>extension/popup-entry.js |
| `KEY_BACKFILL_BG_KICK_ENABLED` | — | extension/content-entry.js |
| `KEY_BACKFILL_ENABLED` | extension/popup-entry.js | extension/content-entry.js |
| `KEY_BACKFILL_HEARTBEAT_INDEX` | extension/content-entry.js | extension/content-entry.js |
| `KEY_BACKFILL_LIVE_METRIC` | extension/content-entry.js | extension/status-entry.js |
| `KEY_BACKFILL_PROGRESS` | extension/backfill-sw-entry.js<br>extension/content-entry.js<br>extension/popup-entry.js | extension/popup-entry.js |
| `KEY_BACKFILL_SW_MODE` | — | extension/content-entry.js |
| `KEY_CALM_PANEL_MOTION` | — | extension/popup-entry.js |
| `KEY_CDB_OFFSCREEN_ENABLED` | — | extension/content-entry.js |
| `KEY_CHEER_RECENT_V1` | extension/popup-entry.js | extension/popup-entry.js |
| `KEY_CH_PROGRAM_ALIAS` | extension/content-entry.js | extension/content-entry.js<br>extension/popup-entry.js<br>extension/venue-entry.js |
| `KEY_COMEVIEW_WINDOW_GEOMETRY` | extension/comeview-entry.js | extension/comeview-entry.js |
| `KEY_COMMENTER_FOLLOWING_LIST_CACHE` | extension/popup/report/htmlReportDocument.js | extension/content-entry.js<br>extension/popup/report/htmlReportDocument.js |
| `KEY_COMMENTER_FOLLOW_CACHE` | — | extension/content-entry.js |
| `KEY_COMMENT_IDB_ENABLED` | — | extension/content-entry.js |
| `KEY_COMMENT_INGEST_LOG` | extension/content-entry.js<br>extension/popup-entry.js | extension/content-entry.js<br>extension/popup-entry.js |
| `KEY_COMMENT_PANEL_AUTO_RESTORE` | — | extension/content-entry.js |
| `KEY_COMMENT_PANEL_STATUS` | extension/content-entry.js | extension/popup-entry.js |
| `KEY_COMMENT_POST_DIAG` | extension/popup-entry.js | extension/status-entry.js |
| `KEY_COMMENT_TIMELINE_MIRROR` | extension/content-entry.js | extension/popup-entry.js<br>extension/status-entry.js |
| `KEY_COMMENT_WRITE_MODE_DIAG` | extension/content-entry.js | extension/sidepanel-entry.js |
| `KEY_CONCURRENT_CALIBRATION_RING_V1` | extension/content-entry.js<br>extension/popup/init/devMonitorExport.js | extension/content-entry.js<br>extension/popup/init/devMonitorExport.js<br>extension/popup-entry.js |
| `KEY_CUSTOM_SOUND_REV` | — | extension/status-entry.js |
| `KEY_DEEP_HARVEST_QUIET_UI` | — | extension/content-entry.js<br>extension/popup-entry.js |
| `KEY_DEV_MONITOR_OVERLAY` | — | extension/content-entry.js |
| `KEY_DIAGNOSTICS_ERROR_RING_V1` | lib/diagnosticRingStore.js | lib/diagnosticRingStore.js |
| `KEY_EFFECT_SOUND_ENABLED` | — | extension/venueBar.js |
| `KEY_FAN_LINK` | extension/fanLinkClient.js | extension/fanLinkClient.js |
| `KEY_FOLD_ANONYMOUS_IN_RANK_STRIP` | — | extension/popup-entry.js |
| `KEY_GIFT_EFFECT_DIAG` | extension/venueBar.js | extension/popup-entry.js<br>extension/status-entry.js |
| `KEY_GIFT_RANKING_LANE_ENABLED` | extension/popup-entry.js | extension/content-entry.js<br>extension/popup-entry.js |
| `KEY_INCREMENTAL_DEDUP_ENABLED` | — | extension/content-entry.js |
| `KEY_INLINE_FLOATING_ANCHOR` | — | extension/content-entry.js<br>extension/popup-entry.js |
| `KEY_INLINE_PANEL_AUTOSHOW_ENABLED` | extension/content-entry.js | extension/content-entry.js<br>extension/popup-entry.js |
| `KEY_INLINE_PANEL_PLACEMENT` | extension/content-entry.js | extension/content-entry.js<br>extension/popup-entry.js |
| `KEY_INLINE_PANEL_PLACEMENT_USER_EXPLICIT` | — | extension/content-entry.js<br>extension/popup-entry.js |
| `KEY_INLINE_PANEL_VIEWPORT_WIDE_ONCE_DONE` | extension/content-entry.js | extension/content-entry.js<br>extension/popup-entry.js |
| `KEY_INLINE_PANEL_VIEWPORT_WIDE_POLICY` | — | extension/content-entry.js<br>extension/popup-entry.js |
| `KEY_INLINE_PANEL_WIDTH_MODE` | — | extension/content-entry.js<br>extension/popup-entry.js |
| `KEY_LANE_DIAG` | extension/popup-entry.js | extension/status-entry.js |
| `KEY_LANE_MIRROR` | — | extension/status-entry.js<br>lib/venueOpenLatency.js |
| `KEY_LAST_WATCH_URL` | extension/content-entry.js<br>extension/popup-entry.js | extension/comeview-entry.js<br>extension/popup-entry.js<br>extension/status-entry.js |
| `KEY_LIVEVIEW_PUBLISH_OUTCOME` | — | extension/status-entry.js |
| `KEY_LIVEVIEW_PUBLISH_PAYLOAD` | extension/status-entry.js | extension/live-view-entry.js |
| `KEY_LIVE_BROADCASTER_CTX` | extension/content-entry.js | extension/comeview-entry.js<br>extension/venueBar.js |
| `KEY_LIVE_EVENTS_TAIL` | extension/content-entry.js | — |
| `KEY_LIVE_EVENTS_WANTED` | extension/liveEventsPublisher.js | extension/content-entry.js |
| `KEY_MARKETING_EXPORT_MASK_LABELS` | — | extension/marketing-export-entry.js<br>extension/popup-entry.js |
| `KEY_MIC_LISTENING_UNTIL` | extension/soundHush.js | extension/soundHush.js |
| `KEY_MILESTONE_EFFECT_DIAG` | extension/popup-entry.js | extension/status-entry.js |
| `KEY_MOOD_LIGHT_NEGATIVE` | extension/popup/wireMoodPrefsControls.js | extension/marketing-export-entry.js |
| `KEY_MOOD_SHOW_NEGATIVE_PEOPLE` | extension/popup/wireMoodPrefsControls.js | — |
| `KEY_NDGR_DETERMINISTIC_BACKFILL` | — | extension/content-entry.js |
| `KEY_NDGR_FORWARD_ENABLED` | — | extension/content-entry.js |
| `KEY_NICO_CHANNEL_COMMENTERS` | extension/nico-video-watch-entry.js | extension/nico-video-watch-entry.js |
| `KEY_NICO_VIDEO_WATCH_CARD` | extension/nico-video-watch-entry.js | extension/marketing-export-entry.js |
| `KEY_NORTH_STAR_MIRROR` | — | extension/popup-entry.js<br>extension/status-entry.js |
| `KEY_OP_SOUND_EFFECT_DIAG` | extension/popup-entry.js | extension/status-entry.js |
| `KEY_OP_SOUND_ENABLED` | — | extension/popup-entry.js |
| `KEY_PAINT_PERF_RING_V1` | extension/popup-entry.js | — |
| `KEY_PANEL_WAKE_CURTAIN_DIAG` | lib/panelWakeCurtainDom.js | — |
| `KEY_PHONE_POST` | extension/phonePostRelay.js | extension/phonePostRelay.js |
| `KEY_POPUP_FRAME` | extension/popup/init/frameTheme.js | extension/content-entry.js<br>extension/popup/init/frameTheme.js |
| `KEY_POPUP_FRAME_CUSTOM` | extension/popup/init/frameTheme.js | extension/content-entry.js<br>extension/popup/init/frameTheme.js |
| `KEY_POP_KEEP_ALL` | extension/popup/wireVenueSplit.js | extension/popup/wireVenueSplit.js |
| `KEY_POP_USER_SCALE` | extension/popup/wirePopHelpers.js | extension/popup/wirePopHelpers.js |
| `KEY_PREVIEW_RENDER_ACK` | extension/popup-entry.js | extension/popup-entry.js |
| `KEY_PROFILE_RESOLVE_STATE` | — | extension/content-entry.js |
| `KEY_RECORDING` | — | extension/content-entry.js<br>extension/popup-entry.js |
| `KEY_RECORDING_WATCHDOG` | extension/content-entry.js | extension/content-entry.js<br>extension/popup-entry.js |
| `KEY_REPORT_PREVIEW` | lib/reportPreviewPublish.js | extension/popup-entry.js<br>extension/status-entry.js |
| `KEY_SCORE_ANNOUNCE_DIAG` | extension/popup-entry.js | — |
| `KEY_SELF_POSTED_RECENTS` | — | extension/content-entry.js<br>extension/popup-entry.js |
| `KEY_SHARE_KEYS_SEEDED` | extension/status-entry.js | extension/status-entry.js |
| `KEY_SIDEPANEL_SELF_DIAG` | extension/sidepanel-entry.js | — |
| `KEY_SOUND_MUTED` | extension/soundHush.js | extension/soundHush.js |
| `KEY_SOURCE_PROVENANCE` | extension/status-entry.js | extension/status-entry.js |
| `KEY_STATUS_DEVICE_CRED` | extension/statusDeviceCred.js | extension/statusDeviceCred.js |
| `KEY_STATUS_FAST_DIAG_LITE` | extension/content-entry.js | extension/status-entry.js |
| `KEY_STATUS_TREND` | extension/status-entry.js | extension/status-entry.js |
| `KEY_STATUS_UPLOAD_CONFIG` | extension/status-entry.js | extension/status-entry.js |
| `KEY_STAT_CARDS_MIRROR` | — | extension/popup-entry.js<br>extension/status-entry.js |
| `KEY_STORAGE_WRITE_ERROR` | extension/content-entry.js<br>extension/popup-entry.js | extension/popup-entry.js |
| `KEY_STORY_GROWTH_COLLAPSED` | — | extension/popup-entry.js |
| `KEY_SUPPORT_CELEBRATION_STATE` | — | extension/popup-entry.js |
| `KEY_SW_PROGRESS` | extension/backfill-sw-entry.js | — |
| `KEY_THUMB_AUTO` | — | extension/content-entry.js<br>extension/popup-entry.js |
| `KEY_THUMB_INTERVAL_MS` | — | extension/content-entry.js<br>extension/popup-entry.js |
| `KEY_TOP_SUPPORTERS_MIRROR` | — | extension/popup-entry.js |
| `KEY_USER_COMMENT_PROFILE_CACHE` | — | extension/comeview-entry.js<br>extension/content-entry.js<br>extension/marketing-export-entry.js<br>extension/popup-entry.js<br>extension/venueBar.js |
| `KEY_VENUE_BUTTON_VISIBLE` | — | extension/content-entry.js<br>extension/popup-entry.js |
| `KEY_VENUE_EFFECT_SOUND_PRESENCE` | extension/venueBar.js | — |
| `KEY_VENUE_LIVE_OPEN` | extension/venueBar.js | — |
| `KEY_VENUE_MAXIMIZED` | extension/venueMaximize.js | extension/venueMaximize.js |
| `KEY_VENUE_PICKUP_POS` | extension/venuePickupDrag.js | extension/venuePickupDrag.js |
| `KEY_VENUE_PICKUP_SCALE` | extension/venuePickupDrag.js | extension/venuePickupDrag.js |
| `KEY_VENUE_SEATS_DIAG` | extension/venueBar.js | extension/status-entry.js |
| `KEY_VENUE_USER_SCALE` | extension/venueUserScale.js | extension/venueUserScale.js |
| `KEY_VENUE_WINDOW_VIDEO` | extension/venueWindowVideo.js | extension/venueWindowVideo.js |
| `KEY_VOD_VIDEO_WATCH_CARD` | — | extension/marketing-export-entry.js |
| `KEY_VOICE_ASSIGNMENTS` | — | extension/phoneVoicePublisher.js |
| `KEY_VOICE_DIAG` | extension/comeview-entry.js<br>extension/venueBar.js | extension/popup-entry.js<br>extension/status-entry.js |
| `KEY_VOICE_INPUT_DEVICE` | extension/popup-entry.js | extension/popup-entry.js |
| `KEY_VOICE_INPUT_OK` | extension/voiceInputButton.js | extension/voiceInputButton.js |
| `KEY_VOICE_NARROW_MODE` | — | extension/comeview-entry.js<br>extension/phoneVoicePublisher.js |
| `KEY_VOICE_NATIVE_ENABLED` | — | extension/native-voice-sw-entry.js |
| `KEY_VOICE_PERSON_MODES` | extension/comeview-entry.js | extension/comeview-entry.js<br>extension/phoneVoicePublisher.js |
| `KEY_VOICE_QUALITY` | — | extension/voiceQualitySetting.js |
| `KEY_VOICE_READING_ENABLED` | extension/popup/wirePanelVoiceReadingButton.js | extension/popup/wirePanelVoiceReadingButton.js |
| `KEY_VOICE_READ_NAME_ENABLED` | — | extension/phoneVoicePublisher.js |
| `KEY_VOICE_SKIP_SYMBOLS` | — | extension/phoneVoicePublisher.js |
| `KEY_VOICE_WEAK_PC` | extension/comeview-entry.js | extension/comeview-entry.js<br>extension/phoneVoicePublisher.js |
| `KEY_WEB_PUBLISH_OPT_IN` | extension/status-entry.js | extension/status-entry.js |
| `KEY_YT_VIDEO_WATCH_CARD` | — | extension/marketing-export-entry.js |
| `fn:adObservationStorageKey` | extension/content-entry.js | extension/content-entry.js<br>extension/marketing-export-entry.js<br>extension/venueBar.js |
| `fn:backfillHeartbeatKey` | extension/content-entry.js | — |
| `fn:broadcasterProfileStorageKey` | extension/popup-entry.js | extension/marketing-export-entry.js<br>extension/popup-entry.js |
| `fn:chunkIndexKey` | extension/content-entry.js | extension/popup-entry.js |
| `fn:chunkMigratedKey` | extension/content-entry.js | — |
| `fn:comeviewPinStorageKey` | extension/comeview-entry.js | extension/comeview-entry.js |
| `fn:commentDbSummaryKey` | — | extension/popup-entry.js |
| `fn:commenterFollowLiveStorageKey` | extension/content-entry.js<br>extension/popup/report/htmlReportDocument.js | extension/popup/report/htmlReportDocument.js |
| `fn:eventDomStorageKey` | extension/content-entry.js | extension/content-entry.js<br>extension/marketing-export-entry.js<br>extension/popup-entry.js |
| `fn:eventParticipationStorageKey` | extension/content-entry.js | extension/popup/eventLiveBoardPopup.js |
| `fn:eventScoreRankingStorageKey` | extension/content-entry.js | extension/marketing-export-entry.js<br>extension/popup/eventLiveBoardPopup.js<br>extension/popup-entry.js |
| `fn:eventVotingRankingStorageKey` | extension/content-entry.js | extension/popup-entry.js |
| `fn:followerSamplesStorageKey` | — | extension/marketing-export-entry.js |
| `fn:giftHistoryThrowsStorageKey` | — | extension/content-entry.js<br>extension/marketing-export-entry.js<br>extension/popup-entry.js |
| `fn:giftSubAppHistoryStorageKey` | extension/content-entry.js | extension/content-entry.js<br>extension/marketing-export-entry.js<br>extension/popup-entry.js<br>extension/venueBar.js |
| `fn:giftUsersStorageKey` | extension/content-entry.js | extension/content-entry.js<br>extension/marketing-export-entry.js<br>extension/popup-entry.js |
| `fn:iframeOfficialDomStorageKey` | extension/content-entry.js | extension/popup-entry.js |
| `fn:kokenContribStorageKey` | extension/content-entry.js | extension/content-entry.js<br>extension/popup-entry.js |
| `fn:liveEndedStorageKey` | extension/content-entry.js | extension/content-entry.js<br>extension/status-entry.js |
| `fn:nicoadContribStorageKey` | extension/content-entry.js | — |
| `fn:officialGiftPointsAggregateStorageKey` | extension/content-entry.js | extension/venueBar.js |
| `fn:panelSummaryStorageKey` | extension/content-entry.js | extension/popup-entry.js<br>extension/status-entry.js |
| `fn:perfDiagStorageKey` | extension/popup-entry.js | — |
| `fn:speechStorageKey` | extension/speech-capture-entry.js | extension/marketing-export-entry.js<br>extension/speech-capture-entry.js |
| `fn:summaryStorageKey` | extension/content-entry.js | extension/popup-entry.js |
| `fn:tailStorageKey` | extension/content-entry.js | extension/comeview-entry.js<br>extension/content-entry.js<br>extension/popup-entry.js<br>extension/venueBar.js |
| `fn:watchSnapshotStorageKey` | — | extension/comeview-entry.js<br>extension/marketing-export-entry.js<br>extension/popup/report/htmlReportDocument.js<br>extension/popup-entry.js<br>extension/venueBar.js |
| `nls_last_auto_tab_reload` | — | extension/status-entry.js |
| `nls_mcp_live_latest_v1` | — | extension/popup/init/devMonitorExport.js |
| `nls_stall_summary_v1` | — | extension/status-entry.js |
