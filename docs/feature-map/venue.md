# 機能マップ: 会場モード(standalone)（`venue`）

> `npm run feature-map` で再生成。手で編集しない。
> 起点 entry: `src/extension/venue-entry.js`

## storage の出入り

- 書くキー: `KEY_GIFT_EFFECT_DIAG`, `KEY_VENUE_EFFECT_SOUND_PRESENCE`, `KEY_VENUE_PICKUP_POS`, `KEY_VENUE_SEATS_DIAG`, `KEY_VOICE_DIAG`
- 読むキー: `KEY_EFFECT_SOUND_ENABLED`, `KEY_LANE_MIRROR`, `KEY_LIVE_BROADCASTER_CTX`, `KEY_USER_COMMENT_PROFILE_CACHE`, `KEY_VENUE_PICKUP_POS`, `KEY_VOICE_QUALITY`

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
  n_venue --> n_src_extension_nico_timeshift_surface_js["extension/nico-timeshift-surface.js"]:::shared
  n_venue --> n_src_extension_story_laneContentLod_js["extension/story/laneContentLod.js"]:::shared
  n_venue --> n_src_extension_story_renderStoryUserLaneDom_js["extension/story/renderStoryUserLaneDom.js"]:::shared
  n_venue --> n_src_extension_story_virtualFaceLaneDom_js["extension/story/virtualFaceLaneDom.js"]:::shared
  n_venue --> n_src_extension_venueBar_js["extension/venueBar.js"]:::shared
  n_venue --> n_src_extension_venueBubblePlacer_js["extension/venueBubblePlacer.js"]:::shared
  n_venue --> n_src_extension_venuePickupDrag_js["extension/venuePickupDrag.js"]:::shared
  n_venue --> n_src_extension_venuePickupVoice_js["extension/venuePickupVoice.js"]:::shared
  n_venue --> n_src_extension_venueVideoGrid_js["extension/venueVideoGrid.js"]:::shared
  n_venue --> n_src_extension_voiceQualitySetting_js["extension/voiceQualitySetting.js"]:::shared
  n_venue --> n_src_extension_voiceStreamAudio_js["extension/voiceStreamAudio.js"]:::shared
  n_venue --> n_src_extension_voiceTestHook_js["extension/voiceTestHook.js"]:::shared
  n_venue --> n_src_lib_abema_abParse_js["lib/abema/abParse.js"]:::shared
  n_venue --> n_src_lib_adObservationLog_js["lib/adObservationLog.js"]:::shared
  n_venue --> n_src_lib_anomalyVerdict_js["lib/anomalyVerdict.js"]:::shared
  n_venue --> n_src_lib_anonymousIdenticon_js["lib/anonymousIdenticon.js"]:::shared
  n_venue --> n_src_lib_arrivalEffect_js["lib/arrivalEffect.js"]:::shared
  n_venue --> n_src_lib_arrivalNoticeRows_js["lib/arrivalNoticeRows.js"]:::shared
  n_venue --> n_src_lib_atmosphereBalance_js["lib/atmosphereBalance.js"]:::shared
  n_venue --> n_src_lib_atmosphereBalanceRender_js["lib/atmosphereBalanceRender.js"]:::shared
  n_venue --> n_src_lib_avatarBroadcasterGuard_js["lib/avatarBroadcasterGuard.js"]:::shared
  n_venue --> n_src_lib_avatarComposeDiagLine_js["lib/avatarComposeDiagLine.js"]:::shared
  n_venue --> n_src_lib_avatarFaceStore_js["lib/avatarFaceStore.js"]:::shared
  n_venue --> n_src_lib_avatarFaceWorkerClient_js["lib/avatarFaceWorkerClient.js"]:::shared
  n_venue --> n_src_lib_avatarFallbackFromUrl_js["lib/avatarFallbackFromUrl.js"]:::shared
  n_venue --> n_src_lib_avatarPartAnchors_js["lib/avatarPartAnchors.js"]:::shared
  n_venue --> n_src_lib_avatarPartsComposer_js["lib/avatarPartsComposer.js"]:::shared
  n_venue --> n_src_lib_avatarUrlCompare_js["lib/avatarUrlCompare.js"]:::shared
  n_venue --> n_src_lib_backfillRemoveRecommendedLivePollution_js["lib/backfillRemoveRecommendedLivePollution.js"]:::shared
  n_venue --> n_src_lib_broadcastContext_js["lib/broadcastContext.js"]:::shared
  n_venue --> n_src_lib_broadcastNarrativeBuilder_js["lib/broadcastNarrativeBuilder.js"]:::shared
  n_venue --> n_src_lib_bubblePlacement_js["lib/bubblePlacement.js"]:::shared
  n_venue --> n_src_lib_buildWatchMetaCardAudienceViewModel_js["lib/buildWatchMetaCardAudienceViewModel.js"]:::shared
  n_venue --> n_src_lib_celebrationCharaAssets_js["lib/celebrationCharaAssets.js"]:::shared
  classDef shared fill:#eee,stroke:#999,color:#666;
```

> ほか 246 ファイル省略（全件は storage-bus.md / metafile 参照）。
