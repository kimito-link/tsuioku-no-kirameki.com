# 機能マップ: コメント IDB 書き手（`offscreen`）

> `npm run feature-map` で再生成。手で編集しない。
> 起点 entry: `src/extension/offscreen-entry.js`

## storage の出入り

- 書くキー: (なし)
- 読むキー: (なし)

## 構成ファイル（import 到達・最大40件表示）

```mermaid
graph LR
  n_offscreen["コメント IDB 書き手"]
  n_offscreen --> n_src_domain_user_identity_js["domain/user/identity.js"]:::shared
  n_offscreen --> n_src_lib_anonNumberLedger_js["lib/anonNumberLedger.js"]:::shared
  n_offscreen --> n_src_lib_anonNumberRegistry_js["lib/anonNumberRegistry.js"]:::shared
  n_offscreen --> n_src_lib_anonymousIdenticon_js["lib/anonymousIdenticon.js"]:::shared
  n_offscreen --> n_src_lib_avatarFallbackFromUrl_js["lib/avatarFallbackFromUrl.js"]:::shared
  n_offscreen --> n_src_lib_comeviewRows_js["lib/comeviewRows.js"]:::shared
  n_offscreen --> n_src_lib_commentDb_js["lib/commentDb.js"]:::shared
  n_offscreen --> n_src_lib_commentRecord_js["lib/commentRecord.js"]:::shared
  n_offscreen --> n_src_lib_deriveAvatarUrlFromUid_js["lib/deriveAvatarUrlFromUid.js"]:::shared
  n_offscreen --> n_src_lib_extDocBusyCensus_js["lib/extDocBusyCensus.js"]:::shared
  n_offscreen --> n_src_lib_extDocBusyCensusBoot_js["lib/extDocBusyCensusBoot.js"]:::shared
  n_offscreen --> n_src_lib_extProcessCensusKey_js["lib/extProcessCensusKey.js"]:::shared
  n_offscreen --> n_src_lib_htmlText_js["lib/htmlText.js"]:::shared
  n_offscreen --> n_src_lib_influentialViewer_js["lib/influentialViewer.js"]:::shared
  n_offscreen --> n_src_lib_intlReuse_js["lib/intlReuse.js"]:::shared
  n_offscreen --> n_src_lib_knownRowTotals_js["lib/knownRowTotals.js"]
  n_offscreen --> n_src_lib_letterFace_js["lib/letterFace.js"]:::shared
  n_offscreen --> n_src_lib_nicoAnonymousDisplay_js["lib/nicoAnonymousDisplay.js"]:::shared
  n_offscreen --> n_src_lib_nicoUserPage_js["lib/nicoUserPage.js"]:::shared
  n_offscreen --> n_src_lib_personFaceKey_js["lib/personFaceKey.js"]:::shared
  n_offscreen --> n_src_lib_storageKeys_js["lib/storageKeys.js"]:::shared
  n_offscreen --> n_src_lib_storageRefreshTriggerKey_js["lib/storageRefreshTriggerKey.js"]:::shared
  n_offscreen --> n_src_lib_supportGrowthTileSrc_js["lib/supportGrowthTileSrc.js"]:::shared
  n_offscreen --> n_src_lib_userIdPreference_js["lib/userIdPreference.js"]:::shared
  n_offscreen --> n_src_shared_avatar_clampAvatarUrl_js["shared/avatar/clampAvatarUrl.js"]:::shared
  classDef shared fill:#eee,stroke:#999,color:#666;
```
