# AGENTS.md — プロジェクト引き継ぎノート

Cursor / Claude Code / その他エージェントが共通で参照する前提ファイル。
**過去の詳細セッション履歴は [docs/agents-session-history-archive.md](docs/agents-session-history-archive.md) に分離。** ここは現役の設計判断・運用ルールのみ残す。

### ★指示の当てはめる範囲(全 AI 共通・2026-12-04 りんく)

- **指示は、断りがない限り全プラットフォーム（YouTube・ニコニコ・Twitch・ツイキャス・Kick・TikTok など対応している全部）のライブと動画（録画）すべてに当てはめる。確認の ○× 表は全プラットフォーム分を出す。**

### ★課金の方針(全 AI 共通・作業の前に必ず守る)

- **有料は「マーケ分析レポート(マーケ HTML)」だけ**(レポート全体に関所1つ・メディアキット章も含む・全サービス共通)。
  プラン名は「サポーター」月額 980 円 / 年額 9,800 円(税込)・Stripe の外部決済・初めてマーケ HTML ができた日から 14 日お試し。
- **それ以外は全部無料**: 記録・振り返り・レーン・会場・コメビュ・**読み上げ**・**スマホ**・**YouTube と他サービス対応**。
- **やらない**: 投げ銭・スマホだけの有料化・アプリ内の購入導線・無料画面で関所を迂回すること。範囲や価格は**りんくの OK なしに変えない**。
- 正本(詳細・条件・実装の場所・変えるときに一緒に直すもの): **[docs/policies/MONETIZATION.md](docs/policies/MONETIZATION.md)**

### ★新しい版が出たら更新を案内する(全アプリ共通・2026-12-22 りんく)

- 拡張・iOS・Android とも、ストアで入手できるようになった新しい版を、古い版の人に一言つきで案内し、ボタン1つで更新できるようにする。「あとで」で閉じられ、同じ版は何度も出さない。確認に失敗してもふつうに使える。
- 提出のたびに `tsuioku-no-kirameki/update-notes.json` へ一言を足す。リリース前に、古い版で出る・最新版で出ないことを確かめる。
- 正本: **[docs/policies/UPDATE-NOTICE.md](docs/policies/UPDATE-NOTICE.md)**

### ★AI っぽい作りにしない(全 AI 共通・画面/文章/CSS/HTML/JS を書く前に守る・2026-12-06 りんく)

- 紫グラデ・すりガラスのカード・片側だけの線+角丸・絵文字の乱発・根拠の薄い数字・同じ案内の繰り返し・余計な一言をしない。迷ったら既存の追憶の画面に合わせる(今の見た目はりんくが気に入っている。大きく変えるならりんくの OK)。
- 文章はポエム調の見出し・「〜を、〜。」の読点構文・水増しをしない。
- CSS は `rgb(0 0 0 / 50%)`・`(width <= 600px)`・丸めた値(0.3s・scale(1.1))。HTML は `<dialog>`・`<fieldset>` など標準要素で、ARIA を重ねない。JS は対応済み機能の有無で分岐しない。
- `npm run check:ai-slop` が機械で見られる項目の増加を止める(既存はラチェット)。
- 正本: **[docs/policies/NO-AI-SLOP.md](docs/policies/NO-AI-SLOP.md)**

---

## 1. プロジェクト概要

- **名称**: 君斗りんくの追憶のきらめき（Chrome 拡張機能）
- **ドメイン**: https://tsuioku-no-kirameki.com/ （紹介 LP + プライバシーポリシー）
- **運営**: Kimito-Link Project
- **単一用途**:
  ニコニコ生放送 (`*.nicovideo.jp`) で流れる応援コメントを、利用者本人の
  ローカル PC (`chrome.storage.local`) の中にのみ記録し、放送終了後に
  3 つのレーン（りんく／こん太／たぬ姉）＋活発度の色分けで振り返れるよう
  可視化すること。
  ★0.1.1890〜 YouTube Live（`www.youtube.com`）も同じ画面で記録する（本体に同梱・`extension/yt-*.html`・`extension/dist/yt-*.js`）。

---

## 2. Chrome Web Store ステータス

- **拡張 ID（公開版/CWS）**: `cjbabignmmodaickpeckiojjabnlogdb`
- **拡張 ID（開発版/unpacked・恒久固定）**: `ohifblceplfkfajfecaoaclmkiahfflm`
  （v0.1.1529 で manifest に `key` を追加して固定。以前はフォルダパス由来で不安定（旧 `edpellgokebgpjboflekdmmlnjgajnfn`）＝リロード固着の一因だった。`key` の公開鍵は秘密でないので git 管理。CRX秘密鍵 `dev-extension.pem` は gitignore 済＝コミットしない。提出版には `stage-submission.py` が `key` を落とす。`scripts/check-chrome-load-path.mjs` がこの恒久IDを参照する）
- **公開中**: **0.1.2735**（2026-12-31 22:50 JST 公開・公開ストアページと配布される CRX で確認。同日 16:20 JST に API で提出・りんくの OK 後。known-good/0.1.2735 = 895edd2ee のストア用ビルド・ZIP 21,412,035 bytes。permissions 10 件と host_permissions 19 件は 0.1.2631 と同じ。`optional_host_permissions` 16 件が増えた）
- **前回公開**: 0.1.2631（2026-12-25 22:02 JST 公開・公開ストアページで確認。同日 13:26 JST ごろ API で提出。コミット a3a847c7f のストア用ビルド・ZIP 20,890,914 bytes・178ファイル・権限は `declarativeNetRequestWithHostAccess` が減り、ホスト権限は `https://www.instagram.com/*` が増えた。）
- **前回公開**: 0.1.2569（2026-12-24 公開・公開ストアページで確認。2026-12-23 19:34 JST ごろ API で提出・master 7fee386fab のストア用ビルド・ZIP 20,390,371 bytes・173ファイル・権限は 0.1.2510 と同じ）
- **前回公開**: 0.1.2510（2026-12-16 更新・権限は 0.1.2210 と同じ）
- **前回公開**: 0.1.2210（2026-11-24 公開。権限・ホストは 0.1.2167 / 0.1.2139 から新規追加なし。旧メモの「公開中 0.1.2139 / 審査中 0.1.2167」を更新）
- **前回公開**: 0.1.2167（2026-11-18 23:04 JST 提出・master 0b31ef5f0 のストア用ビルド・ZIP 18,505,333 bytes・権限は 0.1.2139 と同じ・自動公開 ON）
- **前回公開**: 0.1.2139（2026-11-17 19:06 JST 提出→通過・公開・ZIP 18,356,167 bytes・165 ファイル）
- **前回公開**: 0.1.2136（2026-11-16 提出）・0.1.2122（2026-11-13 20:52 JST 再々提出→11-14 公開。「詳細な説明」からサービス名の羅列を全部外した版）
- **前回公開**: 0.1.1901（2026-11-06 提出→通過・公開。YouTube Live 同梱＋サポーター課金。権限が増えた=`tts`・`declarativeNetRequestWithHostAccess`・YouTube の4ホスト。ZIP 17,864,064 bytes・150 ファイル）
- **却下(2回目)**: 0.1.2122（2026-11-13 17:39 JST 再提出→17:40 却下・同じ Yellow Argon=説明の「拡張が通信する先」のサービス名＋ドメインの並び。★説明文ではサービス名を一切並べない(一覧は LP に載せ、説明からは LP を指すだけ)。・ダッシュボードで ZIP 手アップロード・自動公開 ON・ZIP 18,320,000 bytes・163 ファイル。権限は 0.1.2105 と同じ。パッケージの概要は「ライブ配信の応援コメントをこのPCの中だけに記録し、配信後に3つのレーンで振り返れます。」）
- **却下**: 0.1.2105（2026-11-12 提出→同日却下「キーワード スパム(Yellow Argon)」= manifest の description と「詳細な説明」に並べたサービス名の羅列。0.1.2122 で羅列をやめ、サービス名は「拡張が通信する先」の1か所だけにした。★説明文にサービス名を並べない。元の記録: 提出・Twitch・Kick・ふわっち・SHOWROOM・ミクチャ・TikTok・ABEMA・ツイキャスを追加。ホスト権限が増えた。ZIP 18,295,916 bytes・163 ファイル。ダッシュボードで手アップロード。「パッケージの概要」= manifest の description は全サービスの文に）
  - ★**権限が増える版は API アップロードだと「プライバシー」に新しい権限の理由欄が出ない**（再読み込みしても出ず、送信時に「理由が必要」で止まる）。ダッシュボードの「パッケージ」から同じ ZIP を**手で**アップロードし直すと欄が出た。今後、権限が増える版は最初からダッシュボードで手アップロードする
  - 貼り直した欄: 単一用途(§1)・ホスト権限(§2-8z)・tts(§2-8f)・declarativeNetRequestWithHostAccess(§2-8g)・データ使用「認証に関する情報」✅・「詳細な説明」。送信はダッシュボードの「審査のため送信」（自動公開 ON）
- **前回公開**: 0.1.1848（2026-11-03）
- **審査状況の確認**: v1.1 API は審査状態を返さない（`projection=DRAFT` のみ）・v2 fetchStatus は現在の認証では 403。公開ストアページの「バージョン」表示で確認する
- **公開の問い合わせ先**: 公式 LINE「Kimito-Link Project」（https://line.me/R/ti/p/@kimitolink）。生のメールアドレスは公開ページ（`privacy.html`・特商法・LP・ストア説明文）に載せない（迷惑メール防止・りんく方針 2026-11-30）。特商法の所在地・電話・メールは「請求があれば遅滞なく開示」、窓口は公式 LINE。**CWS ダッシュボードの開発者情報など、システム上メールが必須の欄だけ**はダッシュボード上の必須入力として残し、公開文には載せない。
- **提出履歴・ストア掲載文の正本**: [docs/releases/cws-store-listing.md](docs/releases/cws-store-listing.md) 冒頭（★ここの版番号は提出のたびに更新する）
- **CWS Developer Dashboard 入力の正本**: [docs/releases/cws-submission-texts.md](docs/releases/cws-submission-texts.md)
  - 提出時に毎回そこから貼り直す運用（再構築コスト削減）
- **ホスト権限（提出版）**: `https://*.nicovideo.jp/*`・`https://app.tsuioku-no-kirameki.com/*`（WEBで共有・既定OFF）・`https://suggestqueries.google.com/*`（評判チェック）・`http://127.0.0.1:50021/*`（VOICEVOX）。YouTube は `https://www.youtube.com/*`・`https://yt3.ggpht.com/*`・`https://yt4.ggpht.com/*`・`https://yt3.googleusercontent.com/*`。ほかのサービスの分は `extension/manifest.json` が正本。開発用 `localhost`/`127.0.0.1:3456` は `stage-submission.py` が除外
### ★提出は「全自動」（AI も人間もここを最初に読むこと）

**Chrome Web Store への提出は、審査送信までコマンド1本で完了する。**
ダッシュボードを人間が開く必要は無い。「提出は代行できない」は**誤り**。

```bash
node scripts/cws-publish.mjs build/tsuioku-no-kirameki-<version>.zip --publish
```

- `--publish` **なし** = 下書きアップロードのみ／**あり** = 審査へ提出まで実行
- 成功の判定は `status:["OK"]`。認証は `.cws-credentials.json`（gitignore 済み・設定済み）
- セットアップ正本: [docs/releases/cws-publish-api-setup.md](docs/releases/cws-publish-api-setup.md)

> **なぜ誤解が起きるか**（2026-08-03 に Claude が3回繰り返して user を困らせた）
> CWS の管理画面は Chrome のポリシーで拡張からの自動操作が全面ブロックされている
> （"The extensions gallery cannot be scripted"）。これは事実だが、**公式の Publish API**
> があるので API 経由なら全自動でできる。**「ブラウザ操作が不可」と「提出が不可」は別問題**。
> memory の [[claude-cannot-drive-own-extension-pages]] はブラウザ操作の話であって、
> 提出できない話ではない。混同しないこと。
>
> **Google Play は境界が違う**：AAB ビルド〜アップロード〜掲載情報入力までは自動だが、
> **最後の「審査に送信」だけは UI 必須**（API の限界として実体験で確定済み・
> `web-ios-android/_docs/google-play-submission-playbook.md` §42-51）。CWS と混同しない。

- **次回提出時のチェック**:
  1. ZIP 生成: `NL_STORE_BUILD=1 npm run build && python scripts/stage-submission.py <version>`
     - ★`NL_STORE_BUILD=1` 必須。付け忘れると公開キー（`ingestKey`=書き込み認証）が
       ZIP に平文で焼き込まれる。`stage-submission.py` の `verify_no_secrets` が止める
     - ★`build` は省かない。版が master に入った直後は、版上げの途中で入った別の PR の分だけリポの dist が古いことがある(次の版上げで揃う)。その分は changelog にも載っていないので、dist が揃った master から作る
  1b. `update-notes.json` に今回の版の一言があるか（1. の出力に「更新の案内に出る一言」として出る）
  2. `npm run verify:bump` で manifest / package / changelog 整合確認
  3. LP のライブ版が最新か確認（Vercel が push で自動反映するので、push 済みなら通常 OK）
     `curl -s https://tsuioku-no-kirameki.com/privacy.html | grep 最終更新`
     - ★審査員が見るのは**ライブ URL**。リポを直しただけでは審査員に旧文が見える
  4. `node scripts/cws-publish.mjs build/<zip> --publish` で提出（上記）
  5. ダッシュボードの本文欄を変えたいときだけ、`docs/releases/cws-submission-texts.md`
     から貼り直す（本文が前回と同じなら不要）

---

## 3. 重要な設計判断（今後も踏襲すること）

### 3.1 「ゆっくり」という言葉の扱い
本拡張のオリジナルキャラクター（りんく・こん太・たぬ姉）は **東方Project の二次創作キャラクター（霊夢・魔理沙）ではない**ため、「ゆっくり〜」「ゆっくり解説」という表現を使ってよい。一方で description / store listing では「3 匹のガイドキャラ」「オリジナルキャラクター」「やわらかい雰囲気のキャラ案内」などの言い回しも併用する。popup UI / LP 内では「ゆっくり始める」「ゆっくり解説」等を従来どおり使用してよい。

### 3.2 3 キャラの役割（ブレさせない）
| キャラ | 役割 | レーン |
|---|---|---|
| りんく | 配信者視点 | りんくレーン |
| こん太 | ファン視点 | こん太レーン |
| たぬ姉 | 匿名ガイド / しっかり者解説 | たぬ姉レーン（184 匿名コメントの振り分け先） |

### 3.3 プライバシーの合言葉
- **将来のクラウド連携・ビッグデータ解析（集合知の可視化やサーバーサイドAI）に向けたデータ収集を前提とする。** 現在はローカル主体だが、順次オプトインでのデータ送信機能を実装していく。
- AI 連携やデータ送信は**利用者の明確な同意（オプトイン）**に基づく設計とする。privacy.html と CWS ダッシュボード「単一用途」「データ使用」フィールドはこれと整合させる
- 当面は `chrome.storage.local` を一次保存先としつつ、段階的にクラウド同期の仕組みを導入する

### 3.4 識別子の扱い
- 内部識別子 `nicolivelog` は `manifest.json` の description に **含めない**
- CWS ストア掲載上の名称は `君斗りんくの追憶のきらめき` で統一

### 3.5 ユーザー情報セットの原則（2026-06-10 ユーザー確立・全UI共通）
- **人が画面に出る場所では「サムネ・ID・ハンドルネーム・リンク」を分かる限りセットで出す。**
  ID だけ・名前だけ・頭文字アイコンだけの中途半端な表示は原則違反。
  - サムネが直接取れないときは userId から公式確定パターンで導出する
    （`deriveAvatarUrlFromUid`: `https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/s/<uid/10000>/<uid>.jpg`）
  - 数値 uid には `https://www.nicovideo.jp/user/<uid>` へのリンクを付ける
  - 匿名（`a:` 始まり uid）は安定番号「匿名NNN」+ identicon で**識別できる形**で出す（一律グレー化は禁止）
- **ニコ生上で公開されている応援情報（コメント/ギフト）は OSINT として堂々と載せる。応援者は主役**
  （隠す対象ではない・表彰として扱う）。境界線は非公開情報・追跡的プロファイリングのみ。
- 本家（ニコニコ公式）で見える表現を独自表現で勝手に置き換えない（独自フォールバックは本家の情報が無い時だけ）。

### 3.6 外部 API は「いつか落ちる・いつか形が変わる」前提で書く（2026-08-10 ユーザー確立）

**サードパーティのレスポンスが絶対に成功する前提で書くな。** この拡張はニコニコの
複数 API（NDGR / nicoad / koken / usericon CDN）と公式 DOM に依存しており、
**外部サービスは予告なく落ちるし仕様も変わる**。道連れで落ちない作りにすること。

- **必ず守る**
  - レスポンスは**形から検証**してから使う（`isLikelyNicoadRankingShape` が手本＝
    `meta.status` と配列キーを見る。koken は `rankers` / nicoad は `ranking` で、
    取り違えると全件 empty になる実績あり）。
  - **フィールドが消えても壊れない**。存在しない＝`undefined` を「値が false」と
    混同しない。`hasNoIcon` のような真偽フラグは「無い」と「false」を区別して扱う。
  - **fail-soft**: 正規化に失敗したら `null` を返し、呼び出し側は
    「rows>0 のときだけ既存 storage を上書き」する（空配列で既存値を clobber しない）。
  - **代替表示を必ず用意する**。人物なら identicon（ゆっくり顔）、数値なら
    「取得中」「—」。空白やエラー文字列をそのまま画面に出さない。
  - **画像 URL も外部依存**。CDN は 404 を返す（アイコン未設定・退会）。
    `<img>` には必ず load 失敗時のフォールバックを付ける。
  - 全体を `try/catch` で握りつぶすのではなく、**壊れた1件だけ捨てて残りを描く**
    （1行の異常で応援レーン全体を落とさない）。

- **実例（この原則が生まれた経緯・2026-08-10 v0.1.1307）**
  公式 nicoad API はアイコン未設定の広告主にも `thumbnailUrl` を返すが、中身は
  `usericon/defaults/blank.jpg`（のっぺらぼう）だった。正規化がこの情報を捨てたため
  下流が uid から CDN URL を導出し、**実体が無く 404 →壊れ画像が白丸として並んだ**
  （実データ10件中7件が該当）。「サムネURLが来ている＝画像がある」という
  暗黙の前提が誤りだった、という典型例。

- **禁止**
  - 外部 API の応答を**そのまま UI に流し込む**（検疫なしの `innerHTML`・
    未検証 URL の `src` 代入）。
  - 「今は必ず入っているフィールド」に依存した必須アクセス（`row.data.ranking[0].userId`）。
  - 障害時に**画面が空白のまま無言**になる作り。必ず「取得中」か理由を出す。

---

## 4. ファイル配置のルール

```
extension/             ← 拡張本体のソース。ここを編集する。
  manifest.json        ← 公式の配布版ソース。version を更新する場所。
  images/logo/         ← アイコンのマスター（16/32/48/128/256/512）

src/                   ← LP 側 + 純粋関数ライブラリ
  extension/           ← popup-entry.js / content-entry.js / background 系
  lib/                 ← 純粋関数（unit test 対象）
  images/googlechrom/  ← CWS 提出物のマスター（コミット対象）
    konta-yukkuri-icon-128.png   ショップアイコン
    promo-tile-440x280.jpg       プロモタイル(小)
    marquee-1400x560.jpg         マーキー

tsuioku-no-kirameki/   ← 本番 LP の配信ディレクトリ（GitHub Webhook で Cloudflare Pages に deploy）
  index.html           ← LP 本体
  privacy.html         ← プライバシーポリシー
  google7e3e79636d884c2.html   Search Console 所有権確認（残置）
  google7e3e79636d884c2f.html  同上（末尾 f 付きが正で、Search Console 側で選択）

build/                 ← .gitignore 対象。CWS 提出用 ZIP + 生成アセット置き場
  store-listing/
    description-ja.txt                5,377 字（そのまま貼付け用）
    privacy-justifications-ja.txt     7 種の権限理由 + データ開示テンプレ
    screenshot-1〜5-*.jpg              1280×800
    promo-video.mp4                   46s / 1920×1080 / H.264（YouTube アップ済）
    youtube-thumbnail-1280x720.jpg    YT サムネ
    _gen_*.py                         再生成用 Python スクリプト
```

**編集時の注意**:
- `build/` は gitignore されているので、中の成果物は `_gen_*.py` から **再生成可能な状態** を保つこと
- CWS 提出物のマスターは `src/images/googlechrom/` にだけ置く（`build/store-listing/` は中間生成物扱い）

**ディレクトリマップ＋機能逆引き索引（自動生成・どこに置く/どこを直すで迷わないため）**:
- `docs/repo-tree-map.md`（テキスト正本）＋ `docs/repo-tree-map.html`（色付き視覚ビュー）に載る:
  1. **マインドマップ**（md 先頭・Mermaid `graph LR`・GitHub で図として表示）: ディレクトリツリー型＋機能逆引き型。
  2. **ディレクトリマップ**（場所 → 役割）: 各ディレクトリが何の担当か（色・速度・コメント・レポート 等）。
  3. **機能逆引き索引**（機能 → 担当ファイル）: 「送信を司るのはここ」「popup スクロールはここ」式に、
     挙動から担当ファイルへ一発で辿れる。
  マインドマップも `ROLES`/`FEATURES` 辞書から自動生成なので、辞書更新で図も自動更新（手描きしない）。
- 実体は `scripts/repo-tree-map.mjs` が git 追跡ファイルから**自動生成**（`npm run tree-map`）。
  ツリーは手で書かない。役割は `ROLES` 辞書、機能逆引きは `FEATURES` 辞書が正本（どちらも人間が決める）。
- **新しいディレクトリを作ったら**: マップに「⚠️ 未記入」で赤く出る → `ROLES` に1行足す(地図はマージ後に bot が作り直す)。
- **新しい主要機能を足したら**: 実際に grep で司っているファイルを確かめてから `FEATURES` に1行足す（推測で書かない）。
- **★地図の生成物は PR に入れない(2026-12-05)**: `docs/repo-tree-map.*`・`code-tree.*`・`feature-sitemap.*`・`docs/layer-map.html`・`docs/feature-map/` は
  master に入ったあと版上げ bot(`release-on-master.yml`)が作り直す。PR ごとに持ち込むと PR 同士が毎回ぶつかるため。
  pre-commit がステージから自動で外し、CI が PR の差分にあれば赤にする。手元で `npm run tree-map` して見るのは自由(コミットしない)。
  正本は `scripts/lib/bot-generated-files.mjs`。
- `npm run verify:cc` の `tree-map:check` は `FEATURES` の担当ファイルが消失/リネームしたら失敗(地図が古いだけなら注意で止めない)
  → ファイル移動で索引が腐ると検証で気づく。
- この仕組みは `docs/feature-map/`（機能ごと依存図・`npm run feature-map`）と同じ流儀の姉妹。

---

## 5. 直近の変更履歴

過去のセッション別変更詳細は [docs/agents-session-history-archive.md](docs/agents-session-history-archive.md) を参照。**個別 commit は git log で十分追えるので、ここには集約しない方針**（プロンプト税対策・2026-05-05）。

直近のローカルバンプは `feature/live-item-throw-by-user` ブランチで v0.1.165〜v0.1.168（2026-05-05）：
- v0.1.165: ロード演出 CSS auto-fade フェイルセーフ
- v0.1.166: NDGR field 6 単独「ニコ生現在 N 位」誤表示撤去 + 診断 JSON 強化
- v0.1.167: ツールバー押下で何も出ない事故修正（panel 画面外時に popup window fallback）
- v0.1.168: 貢献度ランキング scraper を実 DOM `.content-supporter-section` 構造に対応

---

## 6. 審査通過後にやること（TODO）

1. **LP (`tsuioku-no-kirameki/index.html`) に「Chrome ウェブストアで入手」ボタンを追加**。URL は承認メールが来たら CWS の公開ページから取得。ヒーロー CTA とフッターの 2 箇所
2. **privacy.html の最下部「インストールは Chrome ウェブストアから」リンクも同じ URL に差し替え**
3. **スクリーンショットの段階的差し替え検討**（現状コンセプトモック → 実動画面）
4. **YouTube 動画の説明欄に CWS の公式 URL を追加**
5. **レビュー・評価が付き始めたら、LP の「ユーザーの声」セクションを更新**

---

## 7. コミット・メッセージ規約

- プレフィックス: `feat` / `fix` / `chore` / `docs` / `refactor` / `style` / `test`
- スコープは括弧で括る: `feat(lp): ...` / `fix(privacy): ...`
- 日本語本文で OK。件名は 1 行 50〜72 字目安
- Claude Code が付ける `Co-Authored-By: Claude ...` 行はそのまま残す

---

## 8. デプロイ / CI

- **LP**: `master` ブランチへ push すると、Cloudflare Pages の連携が自動で `tsuioku-no-kirameki/` 配下を本番反映する。ビルド手順は不要
- **拡張 ZIP**: `python scripts/stage-submission.py <version>` で一括生成
  - 生成物: `build/submission-<version>/` と `build/tsuioku-no-kirameki-<version>.zip`
  - スクリプトが自動でやること: (1) dev manifest から localhost / 127.0.0.1 を落とす (2) description の「（開発識別子: nicolivelog）」サフィックスを落とす (3) ホワイトリストで必要な画像だけコピー (4) ZIP 出力前に全エントリがフォワードスラッシュか検証

---

## 9. Claude Code が頻繁に止まるとき（Windows）

1. **初回**: `npm run setup:claude` → `.claude/settings.json` に `defaultMode: bypassPermissions` を入れる。
2. **検証**: `npm run verify` ではなく **`npm run verify:cc`**（ログ: `.artifacts/verify-cc.log`）。
3. **単体テスト**: `npm run test:cc`（`vitest` + dot reporter + forks プール）。
4. **禁止**: 応答本文に XML 風 tool 呼び出しを書く・Unix パイプ（`tail`/`head`/`grep`）を PowerShell で使う。
5. **長い会話**: 新チャットまたは `/compact`。HANDOFF / MEMORY に要約を書いてから続行。

詳細: [CLAUDE.md](CLAUDE.md) の「Claude Code が止まるとき」。

---

## 10. エージェントへのお願い

- **★りんくの PC でブラウザの窓を出さない（2026-12-23）**: 確認用の窓が開くたびに入力先を奪い、りんくが文字を打てなくなった。画面の外に置いた窓でも奪う。
  試験・計測・使い捨ての script は `...browserWindow()`（`scripts/lib/browser-window.mjs`）で起動する。`headless: false` を直に書かない。外部 AI に頼むときも同じことを書いて渡す。
  - **窓が要る物(窓ありのブラウザ・Android エミュレーター・別のアプリ)は `node scripts/quiet-run.mjs <コマンド>` で動かす。** 人の画面と別のデスクトップで開くので、前面にも入力の先にも来ない。終わると開いた物も閉じる。画面の外に置く・最小化する方法は使わない。
  - 窓を出した物を探すときは `node scripts/window-watch.mjs --seconds 60`、自分の script が窓を出さないかは `node scripts/window-watch.mjs -- node <script>`(出したら赤)。
  - 普段の Chrome と computer use(マウスとキーボードの操作)は、りんくが頼んだときだけ使う。
- **★拡張を変えたら、報告の前に `npm run verify:extension` を自分で走らせる。人に「拡張を再読み込みして開き直して」と頼んで確認を代わりにさせない**
  （全拡張共通ルール・2026-10-25。正本は `../web-ios-android/CLAUDE.md`「Chrome拡張は AI が読み込んで自分で確かめる」）。
  拡張を Chromium に読み込み、service worker・全画面（sidepanel/popup/status/venue/comeview/live-view/marketing-export/offscreen）・
  watch ページへの注入（MAIN と ISOLATED の両方）を確かめる。設定は `extension-verify.json`、証拠は `.artifacts/extension-verify/`。
  新しい画面（HTML）を足したら `pages` に足す（足さないと「未検証の画面」で赤）。`verify:cc` の末尾でも「報」として走り、CI の e2e ジョブでは門として走る。
  個々の機能の深い確認は従来どおり `tests/e2e/`。
- **まず [`docs/MAP.md`](docs/MAP.md) を開く＝全部の地図・診断・検証への唯一の入口**。
  「どこを直す／何が壊れる／今の状態／壊れてないか／公開記事」を1枚から辿れる。迷ったらここ起点。
- **担当ファイル・場所に迷ったら、まず [`docs/repo-tree-map.md`](docs/repo-tree-map.md) を引く**。
  「○○を司るのはどこ?」は**機能逆引き索引**（機能 → 担当ファイル）、「これどこに置く?」は
  **ディレクトリマップ**（場所 → 役割）、全体像は冒頭の**マインドマップ**で掴める。推測で探し回らない。
  そこに無ければ grep で実コードを確かめ、確定したら `FEATURES`/`ROLES` 辞書に1行足す（§4）。
- **公開ページ(LP/記事/docs)のリンクや URL を触ったら `npm run site-health` を走らせる**。
  内部リンク切れ・canonical/og:url 取り違えを静的検出する（`verify:cc` の `site-health:check` でも自動で落ちる）。
  記事をコピペで増やすときは canonical/og:url を自ファイル名へ直すのを忘れない。正本=[`docs/site-health.md`](docs/site-health.md)。
- **共有 lib を変えたら `npm run impact-check` で波及先を自動確認する**(星野ロミ式「規律を自動ゲートに」)。
  diff から「影響大(複数機能に波及)の変更ファイル」を検出し、波及先の機能を列挙する。**警告のみでブロックしない**
  (摩擦ゼロ)が、列挙された各 feature の動作確認を必ず行う。CI で明示ゲートにしたいときは `--strict`(exit 1)。
  元データ: [`docs/feature-map/impact-map.md`](docs/feature-map/impact-map.md)(逆引き)。再生成 `npm run feature-map`。
  - **コミット時は自動**: `.husky/pre-commit` が `impact-check` を毎コミット実行(staged 対象・**ブロックしない**)。
    影響大の変更をステージしてコミットすると、波及先の警告が出る(止まらない=確認すべき機能が必ず目に入るだけ)。
  - **`--strict` をゲートにしたいとき**だけ CI/pre-push で `npm run impact-check -- --strict --base origin/master` を足す
    (このリポの既定は非ブロッキング=開発の摩擦を増やさない)。
- **この AGENTS.md を最初に読むこと**。とくに §3.1「ゆっくり OK」と §3.2「3 キャラの役割」はコピー＆新規生成するコンテンツに波及しやすい
- **CWS 申請関連のファイル**（`src/images/googlechrom/`, `build/store-listing/` の `description-ja.txt` / `privacy-justifications-ja.txt`）は、仕様・文言を変える際に必ず「審査通過後の差分提出」を意識する
- **プライバシー周り**の文言を変更したら、`privacy.html` と `description-ja.txt` と `privacy-justifications-ja.txt` の 3 点を同期させる（片方だけ変わると審査で齟齬として指摘される）
- **拡張 bump は build + commit + push + 本体 pull + chrome://extensions リロード + watch タブ F5 まで 1 セット**（途中で止めると Chrome に届かない）

---

## 11. AI ツール役割分担（Claude Code 司令塔アーキテクチャ・2026-05-29 確立）

### 11.1 大原則

**ユーザーは Claude Code とだけ会話する**。Claude Code が司令塔として他の AI コーディングツール（Codex CLI / cursor-agent CLI / OpenCode）を呼び出し、結果を読み戻して統合する。

これにより：
- ユーザーは複数ツール画面を切り替えなくていい（**コピペの手間ゼロ**）
- 各ツールの強みを活かしつつ、Claude Max のクレジット消費を分散できる
- 全ツールが共通の AGENTS.md を読むので、文脈の食い違いが構造的に起きない

### 11.2 役割マトリクス

| 段階 | 担当ツール | 起動方法 | 理由 |
|---|---|---|---|
| 会議・真因究明・設計判断 | **Claude Code 本体** | メイン会話 | サブエージェント並列・MCP・MEMORY統合 |
| 並列探索・OSS 世界調査 | Claude Code サブエージェント | `Agent` ツール | 1Mコンテキスト・並列リサーチ |
| 並列実装（5〜30 ユニット） | Claude Code `/batch` スキル | スラッシュコマンド | 公式機能 v2.1.63+（worktree 隔離） |
| **marketing/HTML レポート/放送系の実装** | **Codex CLI** | `.claude/agents/codex-impl.md` | 過去実績（[memory/codex_collaboration_rules.md](memory/codex_collaboration_rules.md)） |
| **複数ファイル横断リファクタ** | **cursor-agent CLI** | `.claude/agents/cursor-impl.md` | Tab補完・横断編集が速い・クレジット温存 |
| **ローカル雑用（無料・要 ollama）** | **OpenCode** | `.claude/agents/opencode-local.md` | MEMORY で実証済み（DeepSeek V4 Flash） |
| コードレビュー | Claude Code `/code-review` + Codex/Cursor BugBot 経由 | 司令塔から両方走らせて結果統合 | 多視点レビューで品質UP |
| PR運用（commit/push/PR作成） | Claude Code 本体 | `gh` CLI（Bash） | 既に確立した運用 |
| 実機検証（ブラウザ操作） | **Claude Code（Claude-in-Chrome MCP）** | MCP 経由 | **代替不可**（他ツールには無い機能） |
| **リアルタイム状態把握（診断コピー不要）** | Claude Code 本体 | `npm run status:live`（Bash） | v0.1.1016 自動publish済みの状態速報を GET で取得。status.html がタブで開いていれば既定120秒間隔で新鮮化。`--json`/`--watch N` あり |
| MEMORY/reference 更新 | **Claude Code 本体専用** | `Edit` | **他ツールに渡さない**（食い違い防止） |

### 11.3 ツール起動の技術詳細

#### Codex CLI（インストール済み: `codex-cli 0.128.0`）
```bash
# 例: Codex に marketing 系の実装を依頼
codex exec "memory/codex_collaboration_rules.md に従って ..."
```
Codex は起動時に AGENTS.md を自動読込する（[公式仕様](https://developers.openai.com/codex/guides/agents-md)）。

#### cursor-agent CLI（実体: `C:\Users\info\AppData\Local\cursor-agent\cursor-agent.cmd`）
```bash
# Bash から呼ぶ場合は cmd 経由
"/c/Users/info/AppData/Local/cursor-agent/cursor-agent.cmd" -p "..." --output-format json
```
cursor-agent は AGENTS.md と CLAUDE.md の両方を自動読込（[公式仕様](https://cursor.com/docs/cli/using)）。

#### OpenCode（インストール済み: `opencode 1.15.10`）
```bash
# MEMORY 実証済み: NVIDIA DeepSeek V4 Flash が安定
opencode --model nvidia/deepseek-ai/deepseek-v4-flash ...
```

### 11.4 ⛔ やってはいけないこと

- **MEMORY.md を他ツールに編集させる** → Claude Code 専用領域。食い違いリスク
- **Grok Build / Antigravity を確実な情報なしに組み込む** → 2026-05時点で CLI/MCP対応の一次ソース裏取り未完了。実機検証してから
- **サブエージェントが別のサブエージェントを呼ぶ**（[公式禁止](https://code.claude.com/docs/en/sub-agents)）→ メイン会話から並列に呼ぶ
- **同じ作業を複数ツールで重複実装** → 役割を上のマトリクスで固定する

### 11.5 ハンドオフのコピペレス手順

1. Claude Code が会議結論を `memory/reference_*.md` に書く + ブランチ作成 + push
2. Claude Code が `.claude/agents/<tool>-impl.md` 呼び出し → サブエージェントが Bash で外部 CLI 起動
3. 外部 CLI は AGENTS.md + 該当 reference を自動読込
4. 外部 CLI が実装 → ブランチに push
5. Claude Code が `git diff` で読み戻して `/code-review` + Claude-in-Chrome 実機検証
6. Claude Code が MEMORY/reference 更新 + PR merge

各ステップで「ファイル経由」のみで情報伝達 → コピペ発生ゼロ。

### 11.6 並列・自動評価（Arena Mode 相当）の実装

Claude Code の `/batch` で 5〜30 並列の worktree 実装は既に可能。さらに「複数案を並列実装→自動評価→最良を選ぶ」(Grok Build の Arena Mode に相当する) を実現するには:

```
Claude Code main → 複数の `.claude/agents/judge-*.md` を並列起動
                  → 各 judge が観点(correctness/perf/security)で採点
                  → 多数決で最良案採択
```

これは今日の作業で既に実践している「ネガティブコントロール + 複数仮説評価」の自動化版。

## 12. 実装前ゲート（plan 先行・暴走再発防止・2026-06-14 確立）

> 背景: 「走りながら考える」で暴走しクラッシュした実例があった。星野ロミ式 / Karpathy 4原則 /
> 会議P0(Codex)が同じ方向を指す。出典 memory/reference_ai_general_rules_learnings.md。

### 12.1 着手前ゲート（複数ファイル・状態・storage・messaging・backfill・権限変更は必須）

- 複数ファイル/状態管理/storage/messaging/backfill/権限変更は**必ず Plan 先行**(EnterPlanMode)。
- 探索中は **Read/Grep/git diff のみ**。Plan が承認されるまで編集・build・version bump を禁止。
- Plan には **目的・非目的・変更ファイル・状態遷移・失敗時 rollback・検証手順**を書く。
- Plan に無いファイル変更が必要になったら**停止して Plan を更新**(勝手に広げない)。
- 例外=「**1ファイル・10行未満・挙動不変**」の文言/typo 修正だけ。

### 12.2 実装中の規律（Karpathy 4原則）

1. **コードの前に考える**: 前提を明示し曖昧なら止まる。**推測実装を避ける**(実機/コードで真因を確認してから直す)。
2. **シンプルに**: 依頼以上を足さない(過剰設計・過剰抽象化をしない)。
3. **外科的に変更**: 無関係な「ついで修正」をしない。既存部品を検索して再利用(重複実装しない)。
4. **検証可能に**: 1単位ごとに対象 test を実行。test/typecheck/build が壊れたら**追加実装を停止**して直す。

### 12.3 星野メソッド(UX判断の軸)

- **摩擦ゼロ**: 待機・無音・「見つかりません」で止めるのは悪。楽観的に始めダメなら静かにフォールバック+次の一手。
- **行動誘発**: 「次にどうすればいいか」を提示。**速度至上主義**(待たせない・開いた瞬間に出す)。

### 12.4 コミット/検証/復帰

- dist 生成・version bump・commit・push・Chrome reload は**明示依頼後**に行う。
- version は changelog 先頭と整合させる(追跡できないバージョンを**でっち上げない**)。
- **クラッシュ後は git diff と承認済み Plan を読み直してから再開**(推測で作業を続けない)。

### 12.5 バージョン bump の粒度と「ユーザー反映」(2026-06-15 明文化)

**粒度=1つの意味ある変更=patch 1つ上げる**(`0.1.749→750→751…`)。バグ根治・機能追加・UX 改善など
「ユーザーに説明できる単位」ごとに分ける。複数の無関係な修正を1バンプに混ぜない(履歴と changelog が
追えなくなる)。逆に、1ファイル・挙動不変の typo 修正だけならバンプ不要。

**★PR では版を上げない(2026-12 から)。** 版と changelog は、マージ後に版上げ bot(`release-on-master.yml`)が上げる。
PR には `.pending-changelog/<名前>.md` を1つ足す(書き方はそこの README.md)。PR で版を変えると
`scripts/check-pr-version-policy.mjs` が赤にする。下の4点セットは bot がそろえる物の一覧。

**bump 4点セット + ユーザー向け説明(必ず同期・`npm run verify:bump` が機械チェック):**
- `extension/manifest.json` の `version`
- `package.json` の `version`
- `src/lib/changelog.js` 先頭エントリ(`version` 一致・`summary` は **35字以内**・`items` は配布物の
  ユーザー向け説明。配信者・視聴者にとって何が良くなったかを短い日本語で書く。開発用語や
  「有料」「LINE」「紹介コード」、恐れを煽る表現、GPU案内は入れない。無いと verify:bump が失敗する)
- 紹介LP `tsuioku-no-kirameki/index.html` の版数4箇所と、`#lp-whats-new`（この版で変わったこと）
- 更新したあと、拡張のポップアップ／横の欄に「この版で変わったこと」が一度だけ出る（正本は changelog）

**★v0.1.1802 から開発版は自分で入れ替わる(キット `templates/extension-self-update`)。** service worker が2分おきに
読み込み元フォルダの manifest.json の version を見て、新しければ `chrome.runtime.reload()` する(拡張の画面を前面で
使っている間は待つ・ストア版は何もしない)。update 扱いなので `reloadExistingWatchTabs` で watch タブも読み込み直る。
→ copy:ext した後に**ユーザーへ更新ボタンを頼まない**(version を上げ忘れると入れ替わらない)。下の3手順は旧来の記録。
写しは `src/extension/self-update.js`(キット無改変・直すときはキットを先に)。

**⚠️ push しただけではユーザーの Chrome に届かない(最重要・§10 の「1セット」)。**
司令塔(Claude Code)が build+commit+push した後、**ユーザー側で次の3手順を踏んで初めて反映**される:
1. ローカルリポを **git pull**(最新 `extension/dist/` を取得)
2. `chrome://extensions` で拡張を **リロード/更新**
3. **開いているニコ生 watch タブを F5(再読込)** ← これを忘れると古い content script が
   `Extension context invalidated` で会場が固まる(v0.1.753 で「再読込してね」案内を出すようにした)

→ **トーンの両立**: 普段は「拡張更新+watch タブ F5 で反映されます(タイミングは任意)」程度に
**1行だけ**添える(箇条書きで毎回突きつけない=ユーザーは手順攻めを嫌う・memory
`feedback_no_manual_verification.md`/`feedback_extension_bump_flow.md`)。ただし **ユーザーが
「反映されない/固まる/古いまま」と困っている時、または明示的に手順を聞いた時**は、上の3手順を
明確に提示してよい(2026-06-15 にユーザーが手順を質問したのが実例)。コードの bump はこまめに
やっても、3手順を踏むまで体感は変わらない点だけは外さない。

**⚠️ リリース工程の禁止事項(2026-07-06 実事故から明文化):**
- ★**2026-12-06 更新: `copy:ext` / `update:ext` は Chrome を開いたまま入れ替えてよい(既定)**。フォルダごと原子的に差し替え、自己更新(2分おき)と画面側の版ずれ検知(`NL_SELF_UPDATE_CHECK_NOW`)で本体も揃う。閉じてから配りたい時だけ `--require-closed`。以下は当時の記録: **配信視聴中の `copy:ext` 禁止**。未パック拡張は「本体=リロード時のまま・ページ/iframe=ディスクを
  都度読む」ため、ディスクだけ差し替えると**新旧混在ランタイム**になり、コメント送信不可等が黙って
  発生する(実測: 本体1077+ページ1080)。パッチは溜めてから copy:ext は1回、直後にユーザーの
  拡張リロードとセットで行う(v0.1.1082 で混在検知バナー+copy:ext 警告を実装済み。バナーが出たら
  即リロード)。
- **`git add` は新規ファイルを明示列挙**。`git status | grep -v '^??'` のようなフィルタで add すると
  新規ファイル(??)を取りこぼし、コミット済みツリーだけではビルド不能になる(safeStorageLocal.js
  コミット漏れ→Vercel 全デプロイ失敗の実事故)。ローカル verify は作業ツリー基準なので検出できない。
  v0.1.1081 の `check:tracked-imports`(verify:cc 内)が機械検出するが、頼り切らず add 時点で防ぐ。

### 12.6 フェーズ・フロー図正本（AIも人間も同じ正本でミスを減らす・2026-06-18 ユーザー確立）

> 背景: ユーザー提案「フェーズと状態色で進捗を示す技術ページがあれば、AI も人間もそれを見れば
> ミスがなくなる」。実証=`.comment-number` タスクで「フェーズ1(仮説)→フェーズ3(実機確証)」の
> ゲートを図にしたことで、前提が間違っていた第2を盲目的に作らずに済んだ。

**規律**: 段階導入(複数コミット)・前提に不確実性がある・真因究明を伴う **substantial なタスク**は、
設計の SYNTHESIS(`council/*.md`)に加えて **フェーズ・フロー図正本(`docs/*-flow.html`)** を1枚用意/更新する。
trivial な1ファイル挙動不変の修正には不要。

**書式(スクショ提案の言語をそのまま採用)**:
- **フェーズ番号**(0→1→2…)で時系列/依存順に並べる。各コミット段階に対応させる。
- **状態色**で一目区別: ✅緑=完了・安全(挙動不変で着地) / 🟥赤=ブロッカー・前提否定(崩れると以降が無駄) /
  ❄️青=凍結(やらない判断・再開条件つき) / ⚙️黄=仮説・伸びしろ(要確証 or 次候補) / 🙋紫=人間の手が要る。
- **依存ゲート**を矢印+一言で明示する(例「この前提が崩れると以降が無駄」「突破して初めて〜が活きる」)。
  = この「ゲートの明示」が肝。盲目的な後続実装を止める。
- 先頭に SYNTHESIS と関連 doc へのリンク・最終更新日。テキスト正本(SYNTHESIS/md)が真実、html は視覚ビュー。

**現存する正本(手本)**:
- `docs/person-tile-architecture.html` ＋ `.md` — データフロー型(誰が正本か・取り違え厳禁の語)。
- `docs/comment-number-rescue-flow.html` — フェーズ・状態色型(第1完了/第2凍結/実機確証ゲート)。

**更新タイミング**: コミットで状態が変わったら(完了/凍結/前提否定)図の色とゲートを同期する。
MEMORY/SYNTHESIS を更新する時に html も併せて直す(`§T` の「MEMORY/reference 更新は司令塔専用」と同じ扱い)。

### 12.7 ユーザー向け診断文言は因果を実コードで裏取りしてから書く（2026-06-20 self-verifying loop の取り込み）

> 背景: stale-DOM 事件(v0.1.834)。`statusActionAdvisor.js` の advice card が cause「公式値レーンが
> 混乱することがある」と書いていたが、実コード上その因果は無かった(各 watch タブは現在 lv の単数 bundle
> のみ使用)。**診断が嘘をついてユーザー(と AI)を誤った原因究明へ誘導**した。X の self-verifying loop
> 「出力をソースに突き合わせる」の縮小実例で捕捉。設計正本=`council/self-verifying-loop-SYNTHESIS.md`。

**規律**: ユーザーに見せる診断の **cause(原因)/action(対処)を書く・変えるときは、その因果が実コードの
経路に本当にあるか grep/Read で裏取りしてから書く**。「〜が混乱/混入/汚染する」のような実害を断定する
文言は特に危険(誤れば原因究明を丸ごと誤誘導する)。確証できない因果は「影響しません」「〜の可能性」と
正直に書く(星野ロミ式・失敗体験=嘘の診断の除去)。

**機械ゲート(検証可能な薄い部分だけ)**: `src/lib/diagWordingGuard.js` が、severity が `info`(実害なし
位置づけ)のカードに実害語(混乱/混入/汚染/破壊…)が混ざっていないか機械照合する(`statusActionAdvisor.test.js`
から回帰防止)。**嘘の自動判定はしない**(散文の因果が正しいかは意味照合で機械決定できない=全自動の嘘検出は
作らない・過剰実装)。あくまで「info なのに不安語=人間が実コードで裏取りせよ」の喚起まで。

### 12.8 記録件数の「表示の正本」は1本(2026-06-20・数字バラバラ根治の第1)

> 背景: ユーザー根底批判「記録の数字がソース/画面ごとにバラバラで正確さが崩れた」。実コード棚卸しで
> 「記録件数」が6カウンタに分裂と判明(council/recorded-count-zero-bug.md / count-simplify-SYNTHESIS.md)。

**規律**: 画面に出す「記録件数」の正本は **`recordedCountForDisplay(lid)`(= panel summary の `recordedCount`・
per-live 単調化済み)の1本だけ**。取り出しは `src/lib/displayRecordedCount.js#selectDisplayRecordedCount`
を通す。**表示に混ぜてはいけない診断専用カウンタ**= `savedCommentsUidStats`(最後の flush batch だけ)・
`commentIngestBySource`(取込源別の累積・重複込み)・`displayEntriesBase.length`(UI生成数・0潰しの一因)。
診断カウンタは AI 診断 JSON 用であって表示用ではない(役割を混同しない)。第2以降で countToShow の max・
配信者除外の引き算・各ゲートを段階的に剥がす(一斉撤去はしない・回帰テストで「増えて減る/0潰れ」を固定してから)。

### 12.9 委譲・検証サブエージェントの運用ルール(2026-07-13)

> 背景: Codex等への実装委譲で「指示を無視される/無関係な箇所を直される」「version bump・生成物driftを
> 素通しされ司令塔が事後に手直しする」手戻りが繰り返した。設計=`bug-investigation-handoff-DESIGN.md`
> (会議→Fable・2026-07-13)。委譲テンプレは `council/_TEMPLATE-impl-prompt.md`。

- **codex-impl / cursor-impl / reality-checker は同期実行のみ・バックグラウンド禁止**
  (`run_in_background: false`)。時間的重なりの根絶が第一防衛線、`.husky/pre-commit` の
  `agent-git.lock` チェックが第二防衛線(detached HEAD 不完全コミット事故対策・2026-07-07実事故)。
- **実機待ちの運用**: 拡張の実機確認(ユーザーの pull→リロード→F5)は自動化不可。待機せず、
  HANDOFF に「⏳実機待ち: <確認項目>」を1行記録して司令塔は別領域の次の調査・設計・プロンプト
  起草に着手してよい。禁止は2つだけ: (1) 同一ファイル群を触る次の実装委譲(版混在防止・§12.5)
  (2) 配信視聴中の `copy:ext`(既存ルール・§12.5)。実機NG報告が来たら進行中の作業より優先で割り込む。
- **委譲は必ず `council/codex-prompt-*.md` ファイル経由**(`council/_TEMPLATE-impl-prompt.md` 参照)。
  口頭要約だけでの委譲は禁止(ファイルパス・行番号・既存フラグ名を名指しした方が忠実に実行される)。

### 12.10 wayfinder→to-spec方式(既存コードの真因調査が要る修正の標準手順・2026-07-30採用)

> 背景: Matt Pocock氏の`/wayfinder`→`/to-spec`(2026-07-29公開)。既存機能のバグ(ちらつき・
> 不整合等)は雑に投げると真因を外した修正になりやすい。まず司令塔が実コードを読んで地図
> (`<お題>-MAP.md`)を書き、その地図をFableに渡して仕様(`<お題>-SPEC.md`)を設計させ、
> 実装ハンドオフを経て実装する2.5段構え。会場応援者ランキングのチラつき修正
> (`venue-ranking-churn-*.md`・v0.1.1190)で初採用、reality-checkerの推移性全数検証・
> 後方互換恒等性のランダム試行検証まで含めて有効性を確認済み。

- **council-fable(会議→Fable)との使い分け**: ゼロから理想像を発散させたい設計は
  council-fable。**既存コードのどこかに構造的な真因があるバグ修正・機能追加**は
  wayfinder→to-spec。迷ったら「このバグは実コードの構造に根っこがあるか」で判断する。
- **正本・使い方**: `github/WAYFINDER-TO-SPEC-HOWTO.md`(横断正本)。グローバルスキル
  `/wayfinder-to-spec 〈お題〉`で起動する。このリポ固有のコピーは作らない。
- **地図の質は司令塔の実コード裏取りに比例する**: サブエージェント(Explore等)に地図を
  書かせてよいが、ファイルパス・行番号・既存関数の挙動は司令塔が実際にコードを読んで
  裏取りしてから採用する。裏取りを省くと幻覚が地図→仕様→実装まで伝播する。
  実例: Fableが「count減少経路の実在は未確認」とした論点を、司令塔が`pruneRoster`
  (venueLiveRoster.js)の実装を読んで確認し仕様に追記した。
- **設計時レビューと実装後検証はセット**: 仕様書の3視点批判(実装者/テスター/利用者)だけで
  満足せず、実装後は必ずreality-checkerに検証を委任する。どちらか一方では品質を担保できない。

### 12.11 作業用コピーは C ドライブ直下の tmp フォルダに clone せず `_worktrees` の worktree にする(2026-12-02・会社PC容量事故)

> 背景: 2026-12-02〜03 の1日で C ドライブ直下の tmp フォルダにこのリポの clone が約40件(1件0.35〜2GB)作られ、
> C ドライブの空きが 29GB→7GB に減った。正本は `../web-ios-android/CLAUDE.md`(作業用コピーの置き場の決まり)。

- **禁止**: C ドライブ直下の tmp フォルダなどへの `git clone`(1件ごとに .git 全体と `npm install` が増える)。
- **置き場**: `github\_worktrees\tsuioku-no-kirameki.com\<作業名>`(本体チェックアウトの隣)。
- **作り方**(.git を共有するので clone より軽い):
  ```bash
  git worktree add ../_worktrees/tsuioku-no-kirameki.com/<作業名> -b <ブランチ名> origin/master
  ```
- **node_modules は使い回す**(worktree ごとに `npm install` しない)。本体の `node_modules` へのジャンクション/シンボリックリンクを張る:
  - Windows(管理者権限不要): `cmd /c mklink /J <worktree>\node_modules <本体>\node_modules`
  - Unix: `ln -s <本体>/node_modules <worktree>/node_modules`
  - 依存(package.json / lockfile)を変える作業だけは、本体側で `npm install` してから worktree に反映する。
- **後片付け**: 終わったら `git worktree remove <path>`(ジャンクションは先に外す。`node_modules` の中身を消さないよう `rmdir` を使う)。push 済みで3時間さわっていないコピーは、空き30GB未満で自動掃除される(web-ios-android #289/#290)。書きかけ・未 push は残る。
- `docs/extension-local-update.md` に出てくる tmp 内の `kirameki-local` は**配布先**(拡張の読み込み元)であって作業用コピーではない。ここは対象外。

---

## 13. 横断キット(web-ios-android)との接続(2026-09-14 導入・v0.1.1508)

> 正本は `../web-ios-android/CLAUDE.md`(全プロジェクトが従う設計の心臓部)。**本文をここへコピーしない。**
> ここに書くのは「このリポではどのコマンド・どのファイルで接続しているか」だけ。

| 何 | このリポでの入口 | 正本 |
|---|---|---|
| **出荷前の汎用診断**(lockfile不一致・秘密の追跡・巨大ファイル・似た実装の増殖・検査の配線漏れ・指示書の腐り 等) | `npm run diagnostics`(隣の `../web-ios-android/templates/diagnostics/run.mjs .` を**コピーせず直接呼ぶ**)。案内板は [`diagnostics.json`](diagnostics.json)。ラチェット値は `.shared-parts-baseline.json` / `.timing-instrumented-baseline.json` | `web-ios-android/templates/diagnostics/README.md` |
| 診断の verify:cc への組み込み | `npm run verify:cc` の**末尾で「報」として走る**(赤でも出荷を止めない。別リポの検査が変わるだけでこのリポが止まらないため)。結果は `.artifacts/verify-cc.log` の `REPORT diagnostics` 行。★キットが隣に無い環境は skip と出る(合格ではない) | `scripts/run-verify-cc.mjs` |
| **全文脈スナップショット・確定アクション台帳** | `npm run context`(`.instrument-context.md` を生成。gitignore 済み)/ `npm run context:check` / `npm run context:record -- ...` | `web-ios-android/_docs/instruments/CONTEXT-EVOLUTION.md`・`_docs/DESIGN-approved-action-ledger-2026-09-08.md` |
| **並列セッション協調(Main-Write Pause)** | `.agent/coord.md`(gitignore 済み・無ければ `web-ios-android/templates/.agent/coord.md.example` から作る)。**commit / push の前に必ず読む**。`write_lock.state` と `updated` の両方を見る | `web-ios-android/CLAUDE.md`「並列セッション協調プロトコル」節 |
| **症状名→原因の索引** | `src/lib/symptomVerdicts.js` の症状ID(`thumb-white` / `avatar-all-failed` / `lane-never-rendered` / `lane-painted-zero` / `lane-heavy-race` / `panel-black` / `status-slow`)は `../ai-hub/index.json` の `triggers` に登録済み。**新しい症状IDを足したら ai-hub にも足す**(`check-symptom-index` が赤くする) | `ai-hub/CLAUDE.md`「harvest の掟」 |
| CLAUDE.md の入口の保全 | `scripts/check-agent-bootstrap.mjs`(verify:cc の門)。CLAUDE.md 1行目 `@AGENTS.md` と AGENTS.md の実在を機械で守る。★2026-09-14 まで「この検査が赤くする」と書いてあるだけで実体が無かった | `CLAUDE.md` 冒頭コメント |
| 実装着手前の10項目(既存検索→`ai-hub find`→CANONICAL CHECK→…) | `node ../ai-hub/bin/hub.mjs find --tag <t>` / `--sig "<実文言>"` を**実装の直前に**叩く | `web-ios-android/CLAUDE.md`「実装着手前の非交渉ルール」節 |

**既知の赤(2026-09-14 時点・意図的に残す)**: `check-large-tracked-files` が 5MB 超の追跡ファイル 4 件
(`app/` と `extension/` の `kimito-rinku-app-icon-2048.png` 7.8MB(同一)・`src/sound/` と
`tsuioku-no-kirameki/sound/` の `yozora-small-yell.mp3` 5.2MB(同一))を指す。2048px アイコンは
ロスレス再圧縮でも 6.3MB(閾値超)、mp3 は LP の BGM で音質を落とす判断は人が決める。
削除・圧縮はユーザー判断待ち。キット側に「意図的な大ファイルの宣言」が無いことは
web-ios-android セッションへ伝達済み。
