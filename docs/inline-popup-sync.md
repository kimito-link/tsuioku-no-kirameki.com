# インライン iframe とツールバーポップアップの同期仕様

## 概要

`popup.html` は次のふたつの文脈で読み込まれます。

- **ツールバーポップアップ** — `chrome-extension://…/popup.html`
- **watch 埋め込み（インライン）** — `popup.html?inline=1` を iframe で表示

どちらも同じ `chrome.storage.local` を共有します。

## 初回メイン UI クローク（`data-nl-popup-primary-cloak`）

- 利用条件ゲート（`#usageTermsGate`）の**外側の兄弟**として `.nl-popup-primary` を置き、`html[data-nl-popup-primary-cloak='1']` のあいだだけメイン領域を `visibility: hidden` にします（ゲート操作は常に可能）。
- `popup-entry.js` は**最初の** `refresh()` が初回ペイント（`markPopupRefreshContentPainted`）まで進んだタイミングで一度だけ解除し、以降の `safeRefresh` では再クロークしません（定期更新で UI が一瞬消えるのを避けるため）。
- E2E は `data-nl-popup-content-painted='1'` のあと、`data-nl-popup-primary-cloak` が付かないことを確認します。

## 応援ユーザー一覧

- 顔アイコンのレーンは、ポップアップとインライン表示の両方で常時表示します。
- 旧ストレージキー `nls_support_visual_expanded` は参照せず、保存済みの値も表示に影響しません。
- 成長グリッドの表示/非表示は別設定 `nls_story_growth_collapsed` で管理します。

## その他の共有キー

記録 ON/OFF、コメントデータ、ストレージエラー、コメントパネル検出警告などは通常どおり `onChanged` で両方に反映されます（応援ビジュアルと同様の抑止はかけていません）。
