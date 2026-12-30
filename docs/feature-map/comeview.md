# 機能マップ: コメビュ(別窓)（`comeview`）

> `npm run feature-map` で再生成。手で編集しない。
> 起点 entry: `src/extension/comeview-entry.js`

## storage の出入り

- 書くキー: `KEY_COMEVIEW_WINDOW_GEOMETRY`, `KEY_MIC_LISTENING_UNTIL`, `KEY_SOUND_MUTED`, `KEY_UPDATE_READY_DISMISSED`, `KEY_VOICE_DIAG`, `KEY_VOICE_PERSON_MODES`, `KEY_VOICE_WEAK_PC`, `fn:comeviewPinStorageKey`
- 読むキー: `KEY_COMEVIEW_WINDOW_GEOMETRY`, `KEY_LAST_WATCH_URL`, `KEY_LIVE_BROADCASTER_CTX`, `KEY_MIC_LISTENING_UNTIL`, `KEY_SOUND_MUTED`, `KEY_UPDATE_READY`, `KEY_UPDATE_READY_DISMISSED`, `KEY_VOICE_NARROW_MODE`, `KEY_VOICE_PERSON_MODES`, `KEY_VOICE_QUALITY`, `KEY_VOICE_WEAK_PC`, `fn:chunkIndexKey`, `fn:comeviewPinStorageKey`, `fn:tailStorageKey`, `fn:watchSnapshotStorageKey`

## 構成ファイル（import 到達・最大40件表示）

```mermaid
graph LR
  n_comeview["コメビュ(別窓)"]
  n_comeview --> n_src_domain_user_identity_js["domain/user/identity.js"]:::shared
  n_comeview --> n_src_extension_anonNumberClient_js["extension/anonNumberClient.js"]:::shared
  n_comeview --> n_src_extension_anonNumberClientBoot_js["extension/anonNumberClientBoot.js"]:::shared
  n_comeview --> n_src_extension_chProgramReadIdStore_js["extension/chProgramReadIdStore.js"]:::shared
  n_comeview --> n_src_extension_comeviewLivePushClient_js["extension/comeviewLivePushClient.js"]
  n_comeview --> n_src_extension_influenceFaceAuditHook_js["extension/influenceFaceAuditHook.js"]:::shared
  n_comeview --> n_src_extension_influenceMarks_js["extension/influenceMarks.js"]:::shared
  n_comeview --> n_src_extension_installStyleOnce_js["extension/installStyleOnce.js"]:::shared
  n_comeview --> n_src_extension_moodPrefsStorage_js["extension/moodPrefsStorage.js"]:::shared
  n_comeview --> n_src_extension_muteButton_js["extension/muteButton.js"]:::shared
  n_comeview --> n_src_extension_soundHush_js["extension/soundHush.js"]:::shared
  n_comeview --> n_src_extension_updateBadge_js["extension/updateBadge.js"]:::shared
  n_comeview --> n_src_extension_venuePickupVoice_js["extension/venuePickupVoice.js"]:::shared
  n_comeview --> n_src_extension_venueVoicePerson_js["extension/venueVoicePerson.js"]:::shared
  n_comeview --> n_src_extension_voicePersonSelect_js["extension/voicePersonSelect.js"]:::shared
  n_comeview --> n_src_extension_voiceQualitySetting_js["extension/voiceQualitySetting.js"]:::shared
  n_comeview --> n_src_extension_voiceStreamAudio_js["extension/voiceStreamAudio.js"]:::shared
  n_comeview --> n_src_extension_voiceTestHook_js["extension/voiceTestHook.js"]:::shared
  n_comeview --> n_src_extension_voicevoxGuideMount_js["extension/voicevoxGuideMount.js"]:::shared
  n_comeview --> n_src_lib_abema_abParse_js["lib/abema/abParse.js"]:::shared
  n_comeview --> n_src_lib_anomalyVerdict_js["lib/anomalyVerdict.js"]:::shared
  n_comeview --> n_src_lib_anonNumberLedger_js["lib/anonNumberLedger.js"]:::shared
  n_comeview --> n_src_lib_anonNumberRegistry_js["lib/anonNumberRegistry.js"]:::shared
  n_comeview --> n_src_lib_anonymousIdenticon_js["lib/anonymousIdenticon.js"]:::shared
  n_comeview --> n_src_lib_appliedEntriesMemo_js["lib/appliedEntriesMemo.js"]:::shared
  n_comeview --> n_src_lib_arrivalNoticeRows_js["lib/arrivalNoticeRows.js"]:::shared
  n_comeview --> n_src_lib_atmosphereBalance_js["lib/atmosphereBalance.js"]:::shared
  n_comeview --> n_src_lib_avatarBroadcasterGuard_js["lib/avatarBroadcasterGuard.js"]:::shared
  n_comeview --> n_src_lib_avatarComposeDiagLine_js["lib/avatarComposeDiagLine.js"]:::shared
  n_comeview --> n_src_lib_avatarFaceStore_js["lib/avatarFaceStore.js"]:::shared
  n_comeview --> n_src_lib_avatarFaceWorkerClient_js["lib/avatarFaceWorkerClient.js"]:::shared
  n_comeview --> n_src_lib_avatarFallbackFromUrl_js["lib/avatarFallbackFromUrl.js"]:::shared
  n_comeview --> n_src_lib_avatarPartAnchors_js["lib/avatarPartAnchors.js"]:::shared
  n_comeview --> n_src_lib_avatarPartsComposer_js["lib/avatarPartsComposer.js"]:::shared
  n_comeview --> n_src_lib_bigRecordYield_js["lib/bigRecordYield.js"]:::shared
  n_comeview --> n_src_lib_broadcastContext_js["lib/broadcastContext.js"]:::shared
  n_comeview --> n_src_lib_broadcastNarrativeBuilder_js["lib/broadcastNarrativeBuilder.js"]:::shared
  n_comeview --> n_src_lib_broadcastUrl_js["lib/broadcastUrl.js"]:::shared
  n_comeview --> n_src_lib_chProgramReadId_js["lib/chProgramReadId.js"]:::shared
  n_comeview --> n_src_lib_chatBots_js["lib/chatBots.js"]:::shared
  classDef shared fill:#eee,stroke:#999,color:#666;
```

> ほか 175 ファイル省略（全件は storage-bus.md / metafile 参照）。
