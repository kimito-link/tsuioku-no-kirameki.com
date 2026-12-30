# 機能マップ: バックフィル SW（`backfill-sw`）

> `npm run feature-map` で再生成。手で編集しない。
> 起点 entry: `src/extension/backfill-sw-entry.js`

## storage の出入り

- 書くキー: `KEY_BACKFILL_PROGRESS`, `KEY_SW_PROGRESS`
- 読むキー: (なし)

## 構成ファイル（import 到達・最大40件表示）

```mermaid
graph LR
  n_backfill_sw["バックフィル SW"]
  n_backfill_sw --> n_src_domain_user_identity_js["domain/user/identity.js"]:::shared
  n_backfill_sw --> n_src_extension_anon_number_sw_js["extension/anon-number-sw.js"]
  n_backfill_sw --> n_src_extension_ext_census_sw_js["extension/ext-census-sw.js"]
  n_backfill_sw --> n_src_lib_anonNumberLedger_js["lib/anonNumberLedger.js"]:::shared
  n_backfill_sw --> n_src_lib_anonNumberRegistry_js["lib/anonNumberRegistry.js"]:::shared
  n_backfill_sw --> n_src_lib_anonymousIdenticon_js["lib/anonymousIdenticon.js"]:::shared
  n_backfill_sw --> n_src_lib_avatarFallbackFromUrl_js["lib/avatarFallbackFromUrl.js"]:::shared
  n_backfill_sw --> n_src_lib_backfillCapturedAt_js["lib/backfillCapturedAt.js"]:::shared
  n_backfill_sw --> n_src_lib_backfillRetryBackoff_js["lib/backfillRetryBackoff.js"]:::shared
  n_backfill_sw --> n_src_lib_backfillSlotPool_js["lib/backfillSlotPool.js"]:::shared
  n_backfill_sw --> n_src_lib_backfillTransientRetry_js["lib/backfillTransientRetry.js"]:::shared
  n_backfill_sw --> n_src_lib_broadcastUrl_js["lib/broadcastUrl.js"]:::shared
  n_backfill_sw --> n_src_lib_comeviewRows_js["lib/comeviewRows.js"]:::shared
  n_backfill_sw --> n_src_lib_commentRecord_js["lib/commentRecord.js"]:::shared
  n_backfill_sw --> n_src_lib_deriveAvatarUrlFromUid_js["lib/deriveAvatarUrlFromUid.js"]:::shared
  n_backfill_sw --> n_src_lib_embeddedDataExtract_js["lib/embeddedDataExtract.js"]:::shared
  n_backfill_sw --> n_src_lib_extDocBusyCensus_js["lib/extDocBusyCensus.js"]:::shared
  n_backfill_sw --> n_src_lib_extProcessCensusKey_js["lib/extProcessCensusKey.js"]:::shared
  n_backfill_sw --> n_src_lib_htmlText_js["lib/htmlText.js"]:::shared
  n_backfill_sw --> n_src_lib_influentialViewer_js["lib/influentialViewer.js"]:::shared
  n_backfill_sw --> n_src_lib_intlReuse_js["lib/intlReuse.js"]:::shared
  n_backfill_sw --> n_src_lib_lengthDelimitedStream_js["lib/lengthDelimitedStream.js"]:::shared
  n_backfill_sw --> n_src_lib_letterFace_js["lib/letterFace.js"]:::shared
  n_backfill_sw --> n_src_lib_liveWriteChain_js["lib/liveWriteChain.js"]
  n_backfill_sw --> n_src_lib_ndgrBackfillCrawl_js["lib/ndgrBackfillCrawl.js"]:::shared
  n_backfill_sw --> n_src_lib_ndgrChatRows_js["lib/ndgrChatRows.js"]:::shared
  n_backfill_sw --> n_src_lib_ndgrDecode_js["lib/ndgrDecode.js"]:::shared
  n_backfill_sw --> n_src_lib_nicoAnonymousDisplay_js["lib/nicoAnonymousDisplay.js"]:::shared
  n_backfill_sw --> n_src_lib_nicoUserPage_js["lib/nicoUserPage.js"]:::shared
  n_backfill_sw --> n_src_lib_parseArrivalComment_js["lib/parseArrivalComment.js"]:::shared
  n_backfill_sw --> n_src_lib_parseGiftComment_js["lib/parseGiftComment.js"]:::shared
  n_backfill_sw --> n_src_lib_persistRowLiveIdRoute_js["lib/persistRowLiveIdRoute.js"]:::shared
  n_backfill_sw --> n_src_lib_personFaceKey_js["lib/personFaceKey.js"]:::shared
  n_backfill_sw --> n_src_lib_protobufVarint_js["lib/protobufVarint.js"]:::shared
  n_backfill_sw --> n_src_lib_storageKeys_js["lib/storageKeys.js"]:::shared
  n_backfill_sw --> n_src_lib_storageRefreshTriggerKey_js["lib/storageRefreshTriggerKey.js"]:::shared
  n_backfill_sw --> n_src_lib_supportGrowthTileSrc_js["lib/supportGrowthTileSrc.js"]:::shared
  n_backfill_sw --> n_src_lib_swBackfillStaging_js["lib/swBackfillStaging.js"]:::shared
  n_backfill_sw --> n_src_lib_swBackfillStagingFold_js["lib/swBackfillStagingFold.js"]:::shared
  n_backfill_sw --> n_src_lib_swCrawlSlots_js["lib/swCrawlSlots.js"]
  classDef shared fill:#eee,stroke:#999,color:#666;
```

> ほか 4 ファイル省略（全件は storage-bus.md / metafile 参照）。
