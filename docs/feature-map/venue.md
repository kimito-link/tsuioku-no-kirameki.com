# 機能マップ: 会場モード(standalone)（`venue`）

> `npm run feature-map` で再生成。手で編集しない。
> 起点 entry: `src/extension/venue-entry.js`

## storage の出入り

- 書くキー: `KEY_GIFT_EFFECT_DIAG`, `KEY_MIC_LISTENING_UNTIL`, `KEY_PHONE_POST`, `KEY_SOUND_MUTED`, `KEY_UPDATE_READY_DISMISSED`, `KEY_VENUE_EFFECT_SOUND_PRESENCE`, `KEY_VENUE_LIVE_OPEN`, `KEY_VENUE_MAXIMIZED`, `KEY_VENUE_PICKUP_BEHIND`, `KEY_VENUE_PICKUP_POS`, `KEY_VENUE_PICKUP_SCALE`, `KEY_VENUE_PICKUP_WIDE`, `KEY_VENUE_SEATS_DIAG`, `KEY_VENUE_USER_SCALE`, `KEY_VENUE_WINDOW_VIDEO`, `KEY_VOICE_DIAG`, `KEY_VOICE_INPUT_OK`
- 読むキー: `KEY_CH_PROGRAM_ALIAS`, `KEY_EFFECT_SOUND_ENABLED`, `KEY_LANE_MIRROR`, `KEY_LIVE_BROADCASTER_CTX`, `KEY_MIC_LISTENING_UNTIL`, `KEY_PHONE_POST`, `KEY_SOUND_MUTED`, `KEY_UPDATE_READY`, `KEY_UPDATE_READY_DISMISSED`, `KEY_VENUE_MAXIMIZED`, `KEY_VENUE_PICKUP_BEHIND`, `KEY_VENUE_PICKUP_POS`, `KEY_VENUE_PICKUP_SCALE`, `KEY_VENUE_PICKUP_WIDE`, `KEY_VENUE_USER_SCALE`, `KEY_VENUE_WINDOW_VIDEO`, `KEY_VOICE_INPUT_OK`, `KEY_VOICE_QUALITY`, `fn:adObservationStorageKey`, `fn:eventScoreRankingStorageKey`, `fn:giftSubAppHistoryStorageKey`, `fn:officialGiftPointsAggregateStorageKey`, `fn:tailStorageKey`, `fn:watchSnapshotStorageKey`

## 構成ファイル（import 到達・最大40件表示）

```mermaid
graph LR
  n_venue["会場モード(standalone)"]
  n_venue --> n_src_domain_lane_columns_kontaPolicy_js["domain/lane/columns/kontaPolicy.js"]:::shared
  n_venue --> n_src_domain_lane_columns_linkPolicy_js["domain/lane/columns/linkPolicy.js"]:::shared
  n_venue --> n_src_domain_lane_columns_tanuPolicy_js["domain/lane/columns/tanuPolicy.js"]:::shared
  n_venue --> n_src_domain_lane_tier_js["domain/lane/tier.js"]:::shared
  n_venue --> n_src_domain_user_identity_js["domain/user/identity.js"]:::shared
  n_venue --> n_src_domain_user_nickname_js["domain/user/nickname.js"]:::shared
  n_venue --> n_src_extension_anonNumberClient_js["extension/anonNumberClient.js"]:::shared
  n_venue --> n_src_extension_anonNumberClientBoot_js["extension/anonNumberClientBoot.js"]:::shared
  n_venue --> n_src_extension_chProgramReadIdStore_js["extension/chProgramReadIdStore.js"]:::shared
  n_venue --> n_src_extension_charaDockCarry_js["extension/charaDockCarry.js"]:::shared
  n_venue --> n_src_extension_emotionColorOverrideBind_js["extension/emotionColorOverrideBind.js"]:::shared
  n_venue --> n_src_extension_influenceFaceAuditHook_js["extension/influenceFaceAuditHook.js"]:::shared
  n_venue --> n_src_extension_influenceMarks_js["extension/influenceMarks.js"]:::shared
  n_venue --> n_src_extension_installStyleOnce_js["extension/installStyleOnce.js"]:::shared
  n_venue --> n_src_extension_moodPrefsStorage_js["extension/moodPrefsStorage.js"]:::shared
  n_venue --> n_src_extension_muteButton_js["extension/muteButton.js"]:::shared
  n_venue --> n_src_extension_nico_timeshift_surface_js["extension/nico-timeshift-surface.js"]:::shared
  n_venue --> n_src_extension_openFailNote_js["extension/openFailNote.js"]:::shared
  n_venue --> n_src_extension_panelPresence_js["extension/panelPresence.js"]:::shared
  n_venue --> n_src_extension_phonePostRelay_js["extension/phonePostRelay.js"]:::shared
  n_venue --> n_src_extension_popScrollKeyForwarders_js["extension/popScrollKeyForwarders.js"]:::shared
  n_venue --> n_src_extension_recordingConsentGate_js["extension/recordingConsentGate.js"]:::shared
  n_venue --> n_src_extension_recordingConsentUi_js["extension/recordingConsentUi.js"]:::shared
  n_venue --> n_src_extension_soundHush_js["extension/soundHush.js"]:::shared
  n_venue --> n_src_extension_statCardsLive_js["extension/statCardsLive.js"]:::shared
  n_venue --> n_src_extension_story_laneContentLod_js["extension/story/laneContentLod.js"]:::shared
  n_venue --> n_src_extension_story_renderStoryUserLaneDom_js["extension/story/renderStoryUserLaneDom.js"]:::shared
  n_venue --> n_src_extension_story_virtualFaceLaneDom_js["extension/story/virtualFaceLaneDom.js"]:::shared
  n_venue --> n_src_extension_updateBadge_js["extension/updateBadge.js"]:::shared
  n_venue --> n_src_extension_venueBar_js["extension/venueBar.js"]:::shared
  n_venue --> n_src_extension_venueBubblePlacer_js["extension/venueBubblePlacer.js"]:::shared
  n_venue --> n_src_extension_venueBubbleSeatWait_js["extension/venueBubbleSeatWait.js"]:::shared
  n_venue --> n_src_extension_venueClientWidthCache_js["extension/venueClientWidthCache.js"]:::shared
  n_venue --> n_src_extension_venueDockLayout_js["extension/venueDockLayout.js"]:::shared
  n_venue --> n_src_extension_venueEmptyMessage_js["extension/venueEmptyMessage.js"]:::shared
  n_venue --> n_src_extension_venueEventBoard_js["extension/venueEventBoard.js"]:::shared
  n_venue --> n_src_extension_venueFirstHint_js["extension/venueFirstHint.js"]:::shared
  n_venue --> n_src_extension_venueInfluenceMark_js["extension/venueInfluenceMark.js"]:::shared
  n_venue --> n_src_extension_venueKeyScroll_js["extension/venueKeyScroll.js"]:::shared
  n_venue --> n_src_extension_venueLoadingSign_js["extension/venueLoadingSign.js"]:::shared
  classDef shared fill:#eee,stroke:#999,color:#666;
```

> ほか 463 ファイル省略（全件は storage-bus.md / metafile 参照）。
