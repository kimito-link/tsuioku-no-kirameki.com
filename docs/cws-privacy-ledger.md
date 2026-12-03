# Chrome Web Store プライバシー記入台帳

確認日: 2026-12-03（JST）。対象: `kimito-link/tsuioku-no-kirameki.com`、起点master `98cfcfae8c314d1105fb7d33fd896a8acd2d6899`（0.1.2356）、台帳追加版 **0.1.2361**。

この文書は、CWSの「単一用途」「権限の理由」「データ使用」を記入するときの**実装根拠の台帳**である。ダッシュボードへの入力・保存・提出はしていない。実装、公開中のプライバシーポリシー、既存の提出文面を変更するものではない。「要確認」は未検証であり、「収集しない」「送信しない」と置き換えない。

## 1. 記入時の参照先と境界

- [Google公式: プライバシー欄の記入](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy) を2026-12-03に参照。用途・manifest権限の理由・データ使用・プライバシーポリシーとの一致を確認するための入口。現行の実アカウントのチェック状態は**要確認**。
- 貼付け文面の既存正本は [cws-submission-texts.md](releases/cws-submission-texts.md)。公開文面は [privacy.html](../tsuioku-no-kirameki/privacy.html)。この台帳の事実と異なる説明があれば、その差を提出前に確認する。このPRでは文面を直さない。
- 対象は本体の [extension/manifest.json:15](../extension/manifest.json#L15)。YouTube等の処理は同梱元 `extension-youtube/src/` にもある。別の試作manifestやWebサイトのサーバー処理を、本体拡張の権限と混同しない。同梱ビルドの入口は [scripts/youtube-build.mjs:149](../scripts/youtube-build.mjs#L149)。
- **host_permissionsは送信先の全一覧ではない。** ページ文脈のfetch、WebSocket、画像参照、ブラウザの音声APIも区別する。以下は静的コード確認であり、全通信の実機キャプチャではない。API提供者・Chrome・サーバー基盤の実際のログ保管や設定は、コードだけでは確定しない。
- 単一用途の記入根拠: 対応ページのコメント・応援情報・公式の数字を記録し、会場・レーン・振り返り・マーケ分析に使う。生コメントの主保存先はIndexedDBにもあるため、**「chrome.storage.localだけに保存」と限定しない**（§4）。

## 2. permissions別の理由

対象の配列は [extension/manifest.json:15](../extension/manifest.json#L15)（11件）。以下は用途説明の材料であり、追加権限を要求する提案ではない。

|権限|必要な用途・処理|コード根拠|
|---|---|---|
|`storage`|記録ON/OFF、番組別の集計・診断・設定・共有/認証情報を拡張ローカル領域へ保存。コメント本文は別途IndexedDBにも保存する。|[extension/background.js:441](../extension/background.js#L441)、[src/lib/storageKeys.js:5](../src/lib/storageKeys.js#L5)、[src/lib/supporterAccess.js:133](../src/lib/supporterAccess.js#L133)|
|`unlimitedStorage`|長時間・複数配信のローカル記録を蓄積する容量上の権限。専用のAPI呼出しがある権限ではない。実際の使用量・端末空き容量は要確認で、「無制限に必ず保存できる」とは書かない。|IndexedDB作成 [src/lib/commentDb.js:46](../src/lib/commentDb.js#L46)、追記 [src/lib/commentDb.js:105](../src/lib/commentDb.js#L105)、[extension-youtube/src/ytIdbStore.js:225](../extension-youtube/src/ytIdbStore.js#L225)|
|`scripting`|対象の視聴タブへ同梱content scriptを注入し、記録/表示の接続を復旧する。|[extension/background.js:818](../extension/background.js#L818)、[extension/background.js:843](../extension/background.js#L843)、[src/extension/popup-entry.js:17089](../src/extension/popup-entry.js#L17089)|
|`downloads`|利用者が出力するマーケHTMLや診断ファイル、ローカルバックアップ等を保存する。設定依存の診断ダンプもあるため「すべてボタン操作時だけ」とは書かない。|[src/extension/marketing-export-entry.js:397](../src/extension/marketing-export-entry.js#L397)、診断ダンプ [extension/background.js:1658](../extension/background.js#L1658)・[extension/background.js:1764](../extension/background.js#L1764)|
|`alarms`|バックアップ、コメント取得の継続、開発版のローカル更新確認等をservice workerから動かす。|[extension/background.js:669](../extension/background.js#L669)、[extension/background.js:1618](../extension/background.js#L1618)、[src/extension/self-update.js:82](../src/extension/self-update.js#L82)|
|`tabs`|対象の視聴タブを選び、タブとのメッセージや切替・リロードを行う。現在タブのURL等も扱うため「URLを一切読まない」とは書かない。|[extension/background.js:777](../extension/background.js#L777)、[extension/background.js:901](../extension/background.js#L901)、[extension-youtube/src/background-entry.js:896](../extension-youtube/src/background-entry.js#L896)|
|`webNavigation`|ページ遷移時の注入と、対象フレームの取得。|[extension/background.js:828](../extension/background.js#L828)、[src/extension/popup-entry.js:17025](../src/extension/popup-entry.js#L17025)、[src/extension/phonePostRelay.js:152](../src/extension/phonePostRelay.js#L152)|
|`sidePanel`|視聴ページの横に拡張のパネルを開き、記録を表示する。|[extension/background.js:2207](../extension/background.js#L2207)、[extension-youtube/src/background-entry.js:927](../extension-youtube/src/background-entry.js#L927)|
|`offscreen`|ページを閉じても処理できるローカルDB書込役や音声再生用のドキュメントを用意する。|DB用途の`WORKERS` [extension/background.js:166](../extension/background.js#L166)、音声側 [extension-youtube/src/background-entry.js:731](../extension-youtube/src/background-entry.js#L731)|
|`tts`|読み上げ用のChrome音声一覧取得・発声・停止。VOICEVOXのHTTP経路とは別。選択された声のブラウザ/OS側のネットワーク処理はこの呼出しだけでは断定しない。|[extension-youtube/src/background-entry.js:787](../extension-youtube/src/background-entry.js#L787)、[extension-youtube/src/background-entry.js:826](../extension-youtube/src/background-entry.js#L826)、[extension-youtube/src/background-entry.js:833](../extension-youtube/src/background-entry.js#L833)|
|`declarativeNetRequestWithHostAccess`|拡張から開くYouTube埋込フレームに限定してRefererを設定し、プレーヤーの表示を可能にする。広告追跡用の規則という説明はしない。|[extension-youtube/src/background-entry.js:981](../extension-youtube/src/background-entry.js#L981)（条件: `/embed/`、`sub_frame`、initiatorは自拡張ID）|

`activeTab`、`history`、`cookies`、`nativeMessaging`はこのmanifestのpermissionsにない。ただし、これだけで「Cookieやマイクを使わない」とは言えない。ページ文脈のCookie参照や音声入力は§5に記す。

## 3. host_permissions別の理由

対象は [extension/manifest.json:28](../extension/manifest.json#L28)（20件）。提出用変換は [scripts/stage-submission.py:53](../scripts/stage-submission.py#L53)。そのコードでは開発サーバー2件を除き、VOICEVOXのポートは残す（提出用は18件）。**今回はステージング/ZIP生成/アップロードを実行していない**ため、実際の提出ZIPとの一致は提出時に要確認。

|manifestのホスト|何のために使うか|コード根拠・注意|
|---|---|---|
|`https://*.nicovideo.jp/*`|ニコ生/ニコニコの対象ページの取得・注入、コメント取得、ギフト/広告等の公式情報取得。|[extension/background.js:25](../extension/background.js#L25)、ギフトAPI [extension/background.js:1945](../extension/background.js#L1945)、NDGR取得 [src/extension/content-entry.js:17055](../src/extension/content-entry.js#L17055)。取得先によって認証扱いが異なる。|
|`https://app.tsuioku-no-kirameki.com/*`|スマホ共有・端末鍵登録/削除、スマホ投稿/音声、サポーター認証。|[src/extension/status-entry.js:3653](../src/extension/status-entry.js#L3653)・[src/extension/status-entry.js:3789](../src/extension/status-entry.js#L3789)、[src/extension/statusDeviceCred.js:87](../src/extension/statusDeviceCred.js#L87)、[src/lib/supporterAccess.js:36](../src/lib/supporterAccess.js#L36)。§5で条件を分ける。|
|`https://suggestqueries.google.com/*`|配信者名等の検索語のサジェスト取得。|[extension/background.js:3215](../extension/background.js#L3215)・[extension/background.js:3226](../extension/background.js#L3226)。検索語をURLの`q`としてGoogleへ送る。|
|`https://www.youtube.com/*`|ページ/チャットの記録、録画チャットの取得、拡張内プレーヤー。|[extension-youtube/src/content-chat-entry.js:612](../extension-youtube/src/content-chat-entry.js#L612)・[extension-youtube/src/content-chat-entry.js:1787](../extension-youtube/src/content-chat-entry.js#L1787)、埋込規則 [extension-youtube/src/background-entry.js:992](../extension-youtube/src/background-entry.js#L992)。|
|`https://yt3.ggpht.com/*`|YouTubeコメント者等のサムネ取得、既定アイコンかの画像判定。|[extension-youtube/src/ytDefaultIcon.js:215](../extension-youtube/src/ytDefaultIcon.js#L215)・[extension-youtube/src/ytDefaultIcon.js:269](../extension-youtube/src/ytDefaultIcon.js#L269)（動的に届いた画像URLを扱う共通処理）。|
|`https://yt4.ggpht.com/*`|同上。別の公式画像ホストも扱う。|[extension-youtube/src/ytDefaultIcon.js:215](../extension-youtube/src/ytDefaultIcon.js#L215)・[extension-youtube/src/ytDefaultIcon.js:269](../extension-youtube/src/ytDefaultIcon.js#L269)。各ホストへの実際の発生件数は未測定。|
|`https://yt3.googleusercontent.com/*`|同上。公式画像URLの別系統。|[extension-youtube/src/ytDefaultIcon.js:215](../extension-youtube/src/ytDefaultIcon.js#L215)・[extension-youtube/src/ytDefaultIcon.js:269](../extension-youtube/src/ytDefaultIcon.js#L269)。|
|`https://www.twitch.tv/*`|Twitchページへ同梱スクリプトを差し込み、ライブ/録画のコメント・公式値を記録。|[extension/manifest.json:127](../extension/manifest.json#L127)、[extension-youtube/src/tw-content-entry.js:151](../extension-youtube/src/tw-content-entry.js#L151)・[extension-youtube/src/tw-content-entry.js:424](../extension-youtube/src/tw-content-entry.js#L424)。GQL/IRC等は別オリジンであり、このパターンだけを全通信先とは書かない。|
|`https://kick.com/*`|配信情報・コメント履歴/リアルタイムの取得。|[extension-youtube/src/kick-content-entry.js:196](../extension-youtube/src/kick-content-entry.js#L196)・[extension-youtube/src/kick-content-entry.js:667](../extension-youtube/src/kick-content-entry.js#L667)・[extension-youtube/src/kick-content-entry.js:699](../extension-youtube/src/kick-content-entry.js#L699)。|
|`https://whowatch.tv/*`|ふわっち視聴ページの配信ID・情報読取と記録の起動。|[extension-youtube/src/ww-content-entry.js:173](../extension-youtube/src/ww-content-entry.js#L173)、視聴URL判定 [src/lib/whowatch/wwParse.js:306](../src/lib/whowatch/wwParse.js#L306)。|
|`https://api.whowatch.tv/*`|配信・コメントのJSONを取得するAPI。|[src/lib/whowatch/wwParse.js:12](../src/lib/whowatch/wwParse.js#L12)、[extension-youtube/src/ww-content-entry.js:132](../extension-youtube/src/ww-content-entry.js#L132)。|
|`https://www.showroom-live.com/*`|配信/コメント・ギフト情報取得と公式リアルタイム接続。|[extension-youtube/src/sr-content-entry.js:133](../extension-youtube/src/sr-content-entry.js#L133)・[extension-youtube/src/sr-content-entry.js:174](../extension-youtube/src/sr-content-entry.js#L174)・[extension-youtube/src/sr-content-entry.js:362](../extension-youtube/src/sr-content-entry.js#L362)。|
|`https://mixch.tv/*`|ミクチャの配信・コメント・ログイン状態等の公式情報取得。|[extension-youtube/src/mx-content-entry.js:176](../extension-youtube/src/mx-content-entry.js#L176)・[extension-youtube/src/mx-content-entry.js:645](../extension-youtube/src/mx-content-entry.js#L645)。|
|`https://www.tiktok.com/*`|TikTok対象ページで配信・動画情報、コメント等を取得/記録。|[src/lib/tiktok/ttParse.js:18](../src/lib/tiktok/ttParse.js#L18)、[extension-youtube/src/tt-content-entry.js:179](../extension-youtube/src/tt-content-entry.js#L179)。|
|`https://abema.tv/*`|ABEMAページの公式通信を読み、番組・コメントを記録。|[src/lib/abema/abParse.js:12](../src/lib/abema/abParse.js#L12)、[extension-youtube/src/ab-main-entry.js:135](../extension-youtube/src/ab-main-entry.js#L135)・[extension-youtube/src/ab-main-entry.js:204](../extension-youtube/src/ab-main-entry.js#L204)。観測したAuthorizationを同サービスへの要求に使う。|
|`https://twitcasting.tv/*`|配信・録画コメント/ギフト、サポーター情報の取得。|[extension-youtube/src/tc-content-entry.js:137](../extension-youtube/src/tc-content-entry.js#L137)・[extension-youtube/src/tc-content-entry.js:153](../extension-youtube/src/tc-content-entry.js#L153)・[extension-youtube/src/tc-content-entry.js:258](../extension-youtube/src/tc-content-entry.js#L258)・[extension-youtube/src/tc-content-entry.js:349](../extension-youtube/src/tc-content-entry.js#L349)。|
|`https://d2uqarpmf42qy0.cloudfront.net/*`|ミクチャのギフト定義/画像等の公式リソース。|[src/lib/mixch/mxParse.js:160](../src/lib/mixch/mxParse.js#L160)、取得側 [extension-youtube/src/mx-content-entry.js:176](../extension-youtube/src/mx-content-entry.js#L176)。|
|`http://127.0.0.1:50021/*`|利用者PC上のVOICEVOXへ読み上げ用テキスト/合成要求を渡す。インターネット上の音声サーバーとは分ける。|[src/lib/voicevoxClient.js:12](../src/lib/voicevoxClient.js#L12)・[src/lib/voicevoxClient.js:451](../src/lib/voicevoxClient.js#L451)。実際の合成経路は同ファイルの`synthesis`/`streaming_synthesis`。|
|`http://127.0.0.1:3456/*`|開発/自動試験用ページへの注入。|[extension/background.js:26](../extension/background.js#L26)、[extension/manifest.json:68](../extension/manifest.json#L68)。提出用変換で除外。|
|`http://localhost:3456/*`|同上。localhost表記の開発/自動試験用。|[extension/background.js:27](../extension/background.js#L27)、[extension/manifest.json:69](../extension/manifest.json#L69)。提出用変換で除外。|

権限の理由を「全ホストへ自由に送信するため」とまとめない。対応ページへの注入、公式APIの読取、画像取得、任意の共有、認証、端末内音声合成を区別する。

## 4. 保存するデータ

|データ|保存先・目的|確認根拠|
|---|---|---|
|ニコ生コメントの本文、番組ID、番号、ユーザーID、取得時刻。存在する場合は表示名・アイコンURL・vpos等|拡張オリジンのIndexedDB `nls_comment_db_v1/comments`。番組別の振り返り・重複排除。|DB [src/lib/commentDb.js:46](../src/lib/commentDb.js#L46)、保存レコード [src/lib/commentDb.js:69](../src/lib/commentDb.js#L69)。|
|YouTubeおよび他サービスのコメントレコード|共通のIndexedDB `yt_kirameki_db/comments`。サービス/配信別に蓄積。レコードは入力を展開してから配信ID・主キー等を付けるため、本文/投稿者/ギフト等の項目は入力にも依存する。既知の項目だけのホワイトリストだとは書かない。正規化は [src/lib/youtube/ytStreamStorePolicy.js:251](../src/lib/youtube/ytStreamStorePolicy.js#L251)。|[extension-youtube/src/ytIdbStore.js:8](../extension-youtube/src/ytIdbStore.js#L8)・[extension-youtube/src/ytIdbStore.js:160](../extension-youtube/src/ytIdbStore.js#L160)・[extension-youtube/src/ytIdbStore.js:225](../extension-youtube/src/ytIdbStore.js#L225)、実際の書込呼出し [extension-youtube/src/background-entry.js:1962](../extension-youtube/src/background-entry.js#L1962)。|
|番組別件数・集計、ギフト/広告・公式値、鏡、診断/取得進捗、表示設定、音声設定|主に`chrome.storage.local`。旧コメント領域からの移行もある。|集計保存 [extension/background.js:441](../extension/background.js#L441)、移行 [extension/background.js:388](../extension/background.js#L388)、キーの一覧 [src/lib/storageKeys.js:1](../src/lib/storageKeys.js#L1)。|
|サポーターコード、端末ランダムID、署名済みライセンス、お試し開始時刻|`chrome.storage.local`。レポート利用可否の確認。|[src/lib/supporterAccess.js:52](../src/lib/supporterAccess.js#L52)・[src/lib/supporterAccess.js:133](../src/lib/supporterAccess.js#L133)・[src/lib/supporterAccess.js:219](../src/lib/supporterAccess.js#L219)。|
|スマホ共有の端末鍵・閲覧トークン、共有キー設定、投稿用鍵、同意状態|`chrome.storage.local`。認証、共有の開始/停止。認証情報を保存するため「認証情報は一切扱わない」は不可。|[src/extension/statusDeviceCred.js:91](../src/extension/statusDeviceCred.js#L91)、[src/extension/status-entry.js:3732](../src/extension/status-entry.js#L3732)、[src/extension/phonePostRelay.js:71](../src/extension/phonePostRelay.js#L71)、[src/extension/status-entry.js:349](../src/extension/status-entry.js#L349)。|
|利用者が登録する効果音ファイルと割当|IndexedDB `tk-custom-sounds` の`blobs`/`assignments`。|[src/lib/customSoundStore.js:35](../src/lib/customSoundStore.js#L35)・[src/lib/customSoundStore.js:56](../src/lib/customSoundStore.js#L56)・[src/lib/customSoundStore.js:81](../src/lib/customSoundStore.js#L81)。|
|マイク選択のdeviceId|`chrome.storage.local`。入力デバイス選択。音声そのものの録音保存とは別。|[src/extension/popup-entry.js:14078](../src/extension/popup-entry.js#L14078)・[src/extension/popup-entry.js:14107](../src/extension/popup-entry.js#L14107)。|
|HTML/診断/バックアップ等の出力ファイル|ダウンロード先のローカルディスク。出力内容によってコメントやIDを含み得る。利用者がファイルを共有した後の送信先は拡張の自動送信と区別する。|[src/extension/marketing-export-entry.js:397](../src/extension/marketing-export-entry.js#L397)、[src/extension/popup/init/devMonitorExport.js:56](../src/extension/popup/init/devMonitorExport.js#L56)。|

コメント全体の一定日数後の自動消去は、この確認範囲では確定していない。削除処理自体は [extension-youtube/src/ytIdbStore.js:385](../extension-youtube/src/ytIdbStore.js#L385) 等にある。**「24時間で消える」は下記サーバーの最新スナップショットの話であり、PC内の記録全体の保持期間ではない。** アンインストールで、ダウンロード済みファイルや共有済みコピーまで消えるとは書かない。

## 5. 外部へ送るもの・開始条件

|経路|送るもの/先・条件|根拠と確認限界|
|---|---|---|
|公式サービスの情報取得|配信/動画ID、取得位置等のAPI要求、購読/接続メッセージを各公式API/ソケットへ送る。レスポンスのコメント・公式値を端末へ取り込む。|§3の各ソース。`credentials:'include'`の公式要求もある（例 [extension-youtube/src/tc-content-entry.js:137](../extension-youtube/src/tc-content-entry.js#L137)）。ログインCookie等をブラウザが添える通信まで「何も送らない」としない。|
|Googleサジェスト|検索語をGoogleの`q`へ送る。`credentials:'omit'`。|[extension/background.js:3210](../extension/background.js#L3210)・[extension/background.js:3228](../extension/background.js#L3228)。語句が配信者名等ならそれも外部送信に含める。|
|画像取得|表示/判定に必要なアイコン/ギフト画像URLへのHTTP要求。|YouTube例 [extension-youtube/src/ytDefaultIcon.js:215](../extension-youtube/src/ytDefaultIcon.js#L215)、SHOWROOMの画像URL例 [src/lib/showroom/srParse.js:80](../src/lib/showroom/srParse.js#L80)。URLや接続元IP等の提供者側処理は要確認。|
|スマホ共有（通常のdevice経路）|表示用スナップショット、コメント本文・視聴者ID/表示名/アイコンURL等の鏡をプロジェクトの`/api/status`へ送る。既定の同意値はfalse、送信判定は`optedIn === true`。端末鍵も同意後に発行する。|[src/extension/status-entry.js:316](../src/extension/status-entry.js#L316)・[src/extension/status-entry.js:2399](../src/extension/status-entry.js#L2399)、[src/lib/statusPublisherPlan.js:38](../src/lib/statusPublisherPlan.js#L38)、[src/lib/devicePublishCredentials.js:87](../src/lib/devicePublishCredentials.js#L87)、POST [src/extension/status-entry.js:3787](../src/extension/status-entry.js#L3787)。通常経路では`statusReport/fastDiag/overview/supportersParity`を除去し、`lives`は1件へ絞る: [src/lib/deviceAuth.js:151](../src/lib/deviceAuth.js#L151)・[src/lib/deviceAuth.js:162](../src/lib/deviceAuth.js#L162)。他の鏡の全フィールドをホワイトリスト化する関数ではない。|
|共有キーを使う診断/手動公開|共有キー経路は診断欄も含む全jsonBlobを送る。専用の公開ボタンにも送信経路がある。通常device経路と同じ除去処理だとは説明しない。|[src/lib/devicePublishCredentials.js:112](../src/lib/devicePublishCredentials.js#L112)、手動公開 [src/extension/live-view-entry.js:142](../src/extension/live-view-entry.js#L142)・[src/extension/live-view-entry.js:166](../src/extension/live-view-entry.js#L166)。ローカル鍵ファイルから`autoPublishConsent`を反映する処理もある [src/extension/status-entry.js:3691](../src/extension/status-entry.js#L3691)。配布物への鍵/自動同意設定の混入がないことは提出時に要確認。|
|スマホ共有の保存・削除|API実装は最新スナップショットをRedisへTTL付き保存。端末鍵レコードの寿命とは別。OFF時は端末削除APIを呼ぶ経路がある。|24時間 [src/lib/deviceAuth.js:22](../src/lib/deviceAuth.js#L22)・[api/status.js:118](../api/status.js#L118)、端末鍵30日 [src/lib/deviceAuth.js:24](../src/lib/deviceAuth.js#L24)、削除要求 [src/extension/statusDeviceCred.js:131](../src/extension/statusDeviceCred.js#L131)。実サービスのTTL適用・削除完了・基盤ログ/バックアップは要確認。|
|スマホ投稿|スマホの投稿文・番組ID・投稿IDをサーバーが一時受け取り、PCへ渡して対象配信へ投稿。共有に加え投稿機能の有効化が必要。|有効化/鍵保存 [src/extension/phonePostRelay.js:67](../src/extension/phonePostRelay.js#L67)、対象への投稿 [src/extension/phonePostRelay.js:179](../src/extension/phonePostRelay.js#L179)、サーバー投入 [api/post.js:191](../api/post.js#L191)。**60秒は投稿可能な待ち時間** [src/lib/phonePost.js:37](../src/lib/phonePost.js#L37)。Redis待ち行列のTTLはその2倍 [api/post.js:194](../api/post.js#L194)、状態は10分 [src/lib/phonePost.js:47](../src/lib/phonePost.js#L47)。本文が必ず60秒以内に物理削除されるとは書かない。|
|スマホ読み上げ|スマホから音声要求があると、PCでコメントを合成したOgg音声を`/api/status?action=voice`へ送る。マイク録音ではない。|[src/extension/status-entry.js:3806](../src/extension/status-entry.js#L3806)、[src/extension/phoneVoicePublisher.js:42](../src/extension/phoneVoicePublisher.js#L42)・[src/extension/phoneVoicePublisher.js:48](../src/extension/phoneVoicePublisher.js#L48)。サーバー受入形は番号と音声 [src/lib/phoneVoice.js:45](../src/lib/phoneVoice.js#L45)、保持定数は最新20件・120秒 [src/lib/phoneVoice.js:15](../src/lib/phoneVoice.js#L15)。|
|スマホのリアルタイム反映|閲覧要求・送信先がある間にコメント/ギフト/広告等の差分を`/api/status?action=events`へ送り、サーバーは設定があればAblyへ中継する。|[src/extension/liveEventsPublisher.js:34](../src/extension/liveEventsPublisher.js#L34)・[src/extension/liveEventsPublisher.js:47](../src/extension/liveEventsPublisher.js#L47)、[src/server/liveEventsApi.js:56](../src/server/liveEventsApi.js#L56)・[src/server/liveEventsApi.js:67](../src/server/liveEventsApi.js#L67)。Ablyの実際の有効化/保管設定は要確認。|
|サポーター認証|サポーターコードと端末ランダムIDを`/api/billing?action=license`のヘッダーへ送る。bodyは`{}`で、ここにコメント本文は入らない。|[src/lib/supporterAccess.js:92](../src/lib/supporterAccess.js#L92)。決済は別のWeb/Stripe側の処理であり、拡張コードからカード情報の保存有無を保証しない。|
|VOICEVOX|読み上げテキスト、話者/合成パラメータを利用者PCのループバックへ送る。|[src/lib/voicevoxClient.js:12](../src/lib/voicevoxClient.js#L12)・[src/lib/voicevoxClient.js:451](../src/lib/voicevoxClient.js#L451)。外部クラウドへの本文送信とは分ける。エンジン自体の設定/ログは要確認。|
|音声入力・マイク確認|選択マイクの音量を解析し、ブラウザの`SpeechRecognition/webkitSpeechRecognition`で文字化する。マイク一覧の更新時に許可確認用ストリームを開いて停止する。|[src/extension/content-entry.js:956](../src/extension/content-entry.js#L956)・[src/extension/content-entry.js:1038](../src/extension/content-entry.js#L1038)・[src/extension/content-entry.js:1055](../src/extension/content-entry.js#L1055)、[src/extension/popup-entry.js:14083](../src/extension/popup-entry.js#L14083)。**ブラウザ実装側の音声送信・保持は要確認**。このコードだけで完全オフライン/外部AI不使用と断定しない。|
|Chrome音声/Built-in AI診断|`chrome.tts`と、診断ボタンからの`LanguageModel.create()/prompt()`を使用する。独自の外部AI APIへのfetchと同一視しない。|[extension-youtube/src/background-entry.js:833](../extension-youtube/src/background-entry.js#L833)、[src/extension/popup/attachAiDiagButtonHandler.js:17](../src/extension/popup/attachAiDiagButtonHandler.js#L17)、[src/lib/geminiNanoBridge.js:80](../src/lib/geminiNanoBridge.js#L80)。Chromeの音声プロバイダー・モデル準備時の通信/保持は要確認。|
|関連Web画面の例外報告（拡張とは別）|`app/live-view.js`は起動時にSentryエラーレポーターを設置。例外名・メッセージ・stack・release・時刻・ページURLを送る。URL専用欄はquery/hashを落とす。|[app/live-view.js:35](../app/live-view.js#L35)、[src/lib/liveviewErrorReport.js:45](../src/lib/liveviewErrorReport.js#L45)・[src/lib/liveviewErrorReport.js:59](../src/lib/liveviewErrorReport.js#L59)・[src/lib/liveviewErrorReport.js:128](../src/lib/liveviewErrorReport.js#L128)。**message/stackは切り詰めのみ**で、全PIIが必ず除去されるとはコードから保証できない。保管設定・同意表示・公開文面との整合は要確認。拡張内live-viewとは別の入口 [src/extension/live-view-entry.js:10](../src/extension/live-view-entry.js#L10)。|

## 6. 「保存しない・送らない」と書ける範囲

否定の主張は確認した処理に限定する。

- 通常device共有の本文から`statusReport/fastDiag/overview/supportersParity`を除去するのはコードで確認済み。共有キー経路に同じ主張は適用しない（§5）。
- サポーターの**ライセンス照会body**は`{}`で、ヘッダーはコードと端末ID。コメント全文をこの照会へ渡す処理ではない。Web決済・サーバー・Stripeの保存項目は別途要確認。
- コメントの気持ち色は [src/lib/commentEmotionHeatmap.js:153](../src/lib/commentEmotionHeatmap.js#L153) の端末内の語句/絵文字処理。**この分類処理**から外部AIへの送信はない。音声入力や任意共有まで含めた「コメント/音声はどこにも出ない」ではない。
- マイクレベル確認はストリームを解析し、停止時にトラックを閉じる [src/extension/content-entry.js:931](../src/extension/content-entry.js#L931)。確認した処理に録音ファイルの永続保存はない。ただし音声認識のブラウザ側の処理は要確認。
- 開発版の更新確認は拡張自身のmanifestを`chrome.runtime.getURL()`で読む [src/extension/self-update.js:63](../src/extension/self-update.js#L63)。この処理を「GitHubへ閲覧情報を送って最新版を取得する」とは説明しない。
- Cookieを全く読まないとは書けない。Kickの`session_token`有無 [extension-youtube/src/kick-content-entry.js:839](../extension-youtube/src/kick-content-entry.js#L839)、Twitchの`login`有無 [extension-youtube/src/tw-content-entry.js:841](../extension-youtube/src/tw-content-entry.js#L841) を`document.cookie`で確認する処理があり、ABEMAは認証ヘッダーも観測する。これらの確認箇所はページ内/メモリ内の判定である。全認証情報の保存先を網羅できたとは主張しない。
- 健康情報、カード番号、全閲覧履歴などについて、専用保存/送信処理がこの確認で見つからないことと、例外メッセージ・取得ページの任意文字列に絶対混入しないことは別。未確認を「収集なし」としてチェックしない。

## 7. データ使用欄へ転記するための確認表

現行CWS画面の項目名・定義・チェック状態は提出時に要確認。以下はチェックボックスの確定結果ではなく、根拠のあるデータ種別の対応表。

|候補となる種別|記入の根拠・要確認事項|
|---|---|
|個人を識別できる情報 / ウェブサイトのコンテンツ|視聴者ID・表示名・アイコンURL・コメント本文・番組URL等を記録し、同意したスマホ共有では送る。公開ページ上の情報だから一律「収集なし」にはしない。§4・§5。|
|認証情報|サポーターコード/端末ID/ライセンス、共有書込鍵/閲覧トークン/投稿鍵、ページ認証を扱う。通常のパスワード収集と同じ説明にはせず、実際の種類を書く。|
|ユーザーのアクティビティ / 閲覧に関する情報|対象番組、取得時刻、配信/動画の記録、投稿文、タブURLの利用、診断情報がある。CWSの定義との照合が必要。一般の閲覧履歴を収集しているという推測も、活動情報を一切扱わないという断定もしない。|
|個人的な通信 / 音声|配信コメント・スマホ投稿・音声入力の取り扱いをCWSの定義へ照合する。音声認識プロバイダーの送信有無が未確認のため、マイク情報を無条件に「収集なし」としない。|
|位置・財務/支払い・健康等|この監査だけでは一律のチェック状態を確定しない。Web決済/基盤のIPログや自由入力に含まれ得る情報まで考慮した確認が必要。|

リモートコード欄も、同梱コード、公式データ、画像、音声、ブラウザAPIを区別して確認する。Built-in AIやSpeechRecognitionの使用を隠すために「AIなし」と記入しない。コードを実行する外部配信の有無は提出ZIP/CSP/読み込み口を最終照合し、本台帳だけでCWSの宣言を確定しない。

## 8. 問い合わせと未確認事項

問い合わせ先は公式LINE「Kimito-Link Project」: <https://line.me/R/ti/p/@kimitolink>。根拠: [tsuioku-no-kirameki/privacy.html:806](../tsuioku-no-kirameki/privacy.html#L806)。公開台帳に生のメールアドレス・電話・所在地・秘密鍵は転記しない。ダッシュボードで必須の連絡先入力は別途確認する。

提出前に残る確認事項:

1. 実ダッシュボードのデータ分類/現在のチェック状態と、公開ポリシー・提出文面を照合する。特にIndexedDB、診断用共有キー経路、音声入力、関連Web画面の例外報告の境界。
2. SpeechRecognition、選択するChrome音声、Built-in AI準備時のブラウザ側の通信・同意・保管を確認する。
3. Sentryのmessage/stackの機微情報混入対策、Ably/Redis/ホスティングのログ・バックアップ・TTLの実設定を確認する。静的コードで実設定を保証しない。
4. 投稿文の60秒という有効期限と、120秒のキューTTL/10分の状態保持を混同しない。公開文面との整合を確認する。
5. 実際のストア用成果物で開発用2ホストの除外、ループバック音声ホストの維持、鍵/自動同意設定の非混入、同梱コードの範囲を確認する。今回の作業ではストア提出を行わない。

保守: 権限・データの保存形式・送信経路を変更したPRで本台帳の該当行も確認する。参照行は上記確認元のスナップショットに基づき、コード移動時は同名関数をたどって更新する。行番号があることだけを実装確認済みの証拠にしない。
