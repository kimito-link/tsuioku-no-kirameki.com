import * as esbuild from 'esbuild';
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {
  normalizeInputs,
  fingerprintText,
  maskBuildId,
  FINGERPRINT_SCHEMA,
  judgeBuildInputsHealthy
} from '../src/lib/distFingerprint.js';
import { ytBuildTargets, writeYtMergedHtml } from './youtube-build.mjs';
import { stampSwScript } from '../src/lib/swScriptStamp.js';
import { writeLpChangelogPage } from './lp-changelog-page.mjs';

// .env を読み込む(status の共有キー NL_STATUS_INGEST_KEY / NL_STATUS_VIEW_TOKEN は .env から注入)。
//   ★これが無いと `npm run build` が空キービルドになり、status の「WEBサイトURLで共有」ボタンが
//   出ない/効かない(getUploadConfig が空を返す)。過去に踏んだ轍の再発防止。
//   Node 20.6+ の process.loadEnvFile を使用(.env が無い等の失敗は無視=CI/release は環境変数で渡す)。
try {
  if (typeof process.loadEnvFile === 'function') process.loadEnvFile();
} catch {
  /* .env が無い/読めない時は無視(CI/release は環境変数で渡す想定) */
}

/**
 * ビルド時刻（JST, MMDD-HHmmss）を返す。popup の `NL_BUILD_ID` に埋め込み、
 * 「chrome://extensions の更新を押したら本当に新しい bundle が反映されたか」を
 * popup ヘッダのバッジで肉眼確認できるようにする。
 */
function buildIdJst() {
  const now = new Date(Date.now() + 9 * 60 * 60 * 1000);
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(now.getUTCDate()).padStart(2, '0');
  const hh = String(now.getUTCHours()).padStart(2, '0');
  const mi = String(now.getUTCMinutes()).padStart(2, '0');
  const ss = String(now.getUTCSeconds()).padStart(2, '0');
  return `${mm}${dd}-${hh}${mi}${ss}`;
}

const BUILD_ID = buildIdJst();

// リリース工程ガード「版混在の実行時検知」(2026-07-06): 未パック拡張は「本体(manifest/SW/
//   content script)=リロード時のまま、拡張ページ/iframe=ディスクの新ファイルを都度読む」ため、
//   配信中に copy:ext でディスクを差し替えると新旧混在ランタイムになる(実測: 本体1077+ページ1080)。
//   package.json の version をそのままバンドルへ焼き込み、実行時に chrome.runtime.getManifest()
//   の version と突合できるようにする(src/lib/versionMismatch.js)。
const __dirname = dirname(fileURLToPath(import.meta.url));
const PKG_VERSION = JSON.parse(readFileSync(resolve(__dirname, '..', 'package.json'), 'utf8')).version;
// ストア提出ZIP(AGENTS.md: NL_STORE_BUILD=1 npm run build && python scripts/stage-submission.py)。
const IS_STORE_BUILD = process.env.NL_STORE_BUILD === '1' || process.env.NL_STORE_BUILD === 'true';

const common = {
  bundle: true,
  format: 'iife',
  platform: 'browser',
  // 識別子は残す（bundleFixesPresent 等が dist 内の関数名を grep するため）。
  // 空白・不要な構文の削減だけでパース負荷とファイルサイズを多少下げる。
  minifyWhitespace: true,
  minifySyntax: true,
  minifyIdentifiers: false,
  legalComments: 'none',
  // 全 bundle に build id を埋め込む（content からも参照可能にして、診断で
  // 「本当に新しい bundle が反映されたか」を切り分けられるようにする）。
  // NL_DEV_HOTRELOAD: 本番ビルドは false 固定。content の dev ホットリロード/記録監視
  //   コードは `if (NL_DEV_HOTRELOAD)` ガード内にあり、false 注入で esbuild が dead-code
  //   除去するため、配布版には一切含まれない（dev 専用機能の混入防止）。
  // NL_BUNDLE_VERSION: このバンドルをビルドした時点の package.json version(版混在検知用)。
  define: {
    NL_BUILD_ID: JSON.stringify(BUILD_ID),
    NL_DEV_HOTRELOAD: 'false',
    NL_BUNDLE_VERSION: JSON.stringify(PKG_VERSION),
    // ストア提出(NL_STORE_BUILD=1 / stage-submission)だけ true。既定の npm run build は false。
    //   マーケ HTML の関所を、開発用の読み込みだけ通す判定に使う(v0.1.2176)。
    NL_STORE_BUILD: IS_STORE_BUILD ? 'true' : 'false'
  }
};

// v0.1.857: NL_RELEASE。配布(release)ビルドでは status の「生診断JSON/全文共有ボタン/AI共有欄」
//   (自分の viewerUserId・配信URL を含む開発用エクスポート)を出さない。既定(npm run build)は dev=
//   false で診断はそのまま出す。release は `NL_RELEASE=1 npm run build`。esbuild define なので
//   `if (NL_RELEASE)` で分岐すれば dead-code 除去も効く(NL_DEV_HOTRELOAD と同方式)。
const IS_RELEASE = process.env.NL_RELEASE === '1' || process.env.NL_RELEASE === 'true';
const popupDefine = {
  NL_BUILD_ID: JSON.stringify(BUILD_ID),
  NL_DEV_HOTRELOAD: 'false',
  NL_RELEASE: JSON.stringify(IS_RELEASE),
  NL_BUNDLE_VERSION: JSON.stringify(PKG_VERSION),
  NL_STORE_BUILD: IS_STORE_BUILD ? 'true' : 'false'
};

// ★v0.1.1245: status の共有キーは【ビルドに一切焼き込まない】。
//
//   旧実装は .env の NL_STATUS_INGEST_KEY / NL_STATUS_VIEW_TOKEN を esbuild の define で
//   dist へ埋め込んでいた。しかし `extension/dist/status.js` は git 追跡下にあり、
//   **公開リポジトリに push されていた**ため、/api/status の【書き込み】認証キーが
//   GitHub 上で誰でも読める状態だった(CRX を展開するまでもない)。
//   v0.1.1242 で NL_STORE_BUILD=1 のとき空にする対処を入れたが、それは提出ZIPを守るだけで、
//   **通常ビルドの成果物を push すれば新しい鍵がまた公開される**構造は残っていた。
//   鍵のローテーションでは根治しないため、**バンドルに載せない**方式へ変更した。
//
//   現在の保存先は chrome.storage.local(status 画面の「🔑 WEB共有の設定」で利用者が入力)。
//   拡張は未設定なら共有機能を出さない(従来の「キー未設定ビルド」と同じ挙動)。
//   → dist に鍵が入らないので、push しても、ZIP を配っても漏れない。
//
//   NL_STATUS_APP_ORIGIN(送信先オリジン)は秘密ではないが、同じく storage 側に持たせて
//   define を全廃した(define が1つでも残ると「ここに足せばいい」と再発しやすいため)。
const statusDefine = { ...popupDefine };

const targets = [
  {
    entryPoints: ['src/extension/page-intercept-entry.js'],
    outfile: 'extension/dist/page-intercept.js',
    target: 'chrome111'
  },
  {
    // PR1-b-1: backfill SW エンジン(memory/reference_backfill_sw_migration_pr1b.md)。
    //   background.js(直書きクラシックSW)が importScripts で読む IIFE バンドル。
    entryPoints: ['src/extension/backfill-sw-entry.js'],
    outfile: 'extension/dist/backfill-sw.js',
    target: 'chrome111'
  },
  // 止めてある(0.1.2136・PR #660): ローカル補助アプリ(Native Messaging)連携。background.js は読み込まず、
  //   manifest に nativeMessaging 権限も無い。研究用に束だけ作る。つなぐなら権限を戻す=ストア掲載が変わる。
  { entryPoints: ['src/extension/native-voice-sw-entry.js'], outfile: 'extension/dist/native-voice-sw.js', target: 'chrome111' },
  { entryPoints: ['src/extension/voice-native-guide-entry.js'], outfile: 'extension/dist/voice-native-guide.js', target: 'chrome111' },
  { entryPoints: ['src/extension/welcome-entry.js'], outfile: 'extension/dist/welcome.js', target: 'chrome111' },
  // 話した内容を文字にする。横の欄が押したときだけ配信タブへ executeScript で入れる(manifest には載せない)。
  { entryPoints: ['src/extension/speech-capture-entry.js'], outfile: 'extension/dist/speech-capture.js', target: 'chrome111' },
  // マイクの音声入力。横の欄のマイクを押したときだけ配信タブへ入れる(manifest には載せない)。
  { entryPoints: ['src/extension/voice-input-entry.js'], outfile: 'extension/dist/voice-input.js', target: 'chrome111' },
  {
    // v0.1.1802: 開発版が新しい版に自分で入れ替わる(キット extension-self-update)。background.js が importScripts で読む。
    entryPoints: ['src/extension/self-update-sw-entry.js'],
    outfile: 'extension/dist/self-update-sw.js',
    target: 'chrome111'
  },
  {
    // 自分の投稿の控え(nls_self_posted_recents)を書くのは裏方だけ(lib/selfPostedRecentsOwner.js)。background.js が importScripts で読む。
    entryPoints: ['src/extension/self-posted-sw-entry.js'],
    outfile: 'extension/dist/self-posted-sw.js',
    target: 'chrome111'
  },
  // 影響力の人数の控え(nls_influence_v1)を書くのは裏方だけ(lib/influenceCacheOwner.js)。background.js が importScripts で読む。
  { entryPoints: ['src/extension/influence-cache-sw-entry.js'], outfile: 'extension/dist/influence-cache-sw.js', target: 'chrome111' },
  // 会場に出す小さい代わりの顔を裏方で描く(lib/smallFace.js)。
  { entryPoints: ['src/extension/small-face-sw-entry.js'], outfile: 'extension/dist/small-face-sw.js', target: 'chrome111' },
  // 名前・顔とフォロワー数の控えを書くのも裏方だけ(lib/profileCacheOwner.js)。
  { entryPoints: ['src/extension/profile-cache-sw-entry.js'], outfile: 'extension/dist/profile-cache-sw.js', target: 'chrome111' },
  // 自動バックアップで IDB と chrome.storage の行を重ねる決まり(lib/mergeCommentDbRowsWithLocal.js・POP と同じ)。background.js が importScripts で読む。
  { entryPoints: ['src/extension/comment-merge-sw-entry.js'], outfile: 'extension/dist/comment-merge-sw.js', target: 'chrome111' },
  // 記録の同意と記録のスイッチを揃える裏方(lib/recordingConsent.js)。background.js が importScripts で読む。
  { entryPoints: ['src/extension/recording-consent-sw-entry.js'], outfile: 'extension/dist/recording-consent-sw.js', target: 'chrome111' },
  {
    entryPoints: ['src/extension/content-entry.js'],
    outfile: 'extension/dist/content.js',
    target: 'chrome100'
  },
  {
    // 配信の視聴フレームだけ content.js を載せる薄い入口。トップや広告の iframe では解析しない。
    entryPoints: ['src/extension/content-boot.js'],
    outfile: 'extension/dist/content-boot.js',
    target: 'chrome100'
  },
  {
    // ニコニコ動画の通常動画（sm/so/nm）向けの小さい入口。記録エンジン（content.js）は載せない。
    entryPoints: ['src/extension/nico-video-watch-entry.js'],
    outfile: 'extension/dist/nico-video-watch.js',
    target: 'chrome100'
  },
  {
    // Twitch/Kick/ツイキャス/ABEMA/TikTok の通常動画向けの小さい入口。記録エンジンは載せない。
    entryPoints: ['src/extension/vod-video-watch-entry.js'],
    outfile: 'extension/dist/vod-video-watch.js',
    target: 'chrome100'
  },
  {
    // 配信の視聴ページだけ yt-venue-inline.js を載せる薄い入口。
    entryPoints: ['src/extension/yt-page-boot.js'],
    outfile: 'extension/dist/yt-page-boot.js',
    target: 'chrome100'
  },
  {
    entryPoints: ['src/extension/popup-entry.js'],
    outfile: 'extension/dist/popup.js',
    target: 'chrome100',
    define: popupDefine
  },
  {
    // feat/multitab-scale-globalcap: コメント IDB の常駐書き手（Offscreen Document）。
    //   Offscreen は chrome.runtime + IndexedDB だけ使える文脈なので、src/lib の純関数
    //   （commentDb / commentRecord）をそのまま bundle して使う。offscreen は 109+ のみ。
    entryPoints: ['src/extension/offscreen-entry.js'],
    outfile: 'extension/dist/offscreen.js',
    target: 'chrome111'
  },
  {
    // v0.1.629: 固定 URL 状態表示ページ(status.html)。chrome.storage.local の既存キーを
    //   リードオンリーで読み AI 共有用テキスト+JSON を常時最新表示する独立 View。
    //   popup と独立(13.9k 行の重い初期化を取り込まない)・background SW を起こさない。
    entryPoints: ['src/extension/status-entry.js'],
    outfile: 'extension/dist/status.js',
    target: 'chrome100',
    define: statusDefine
  },
  {
    // v0.1.871: 応援ライブビュー(live-view.html)。ちくらんカードのクリックで新規タブで開く「リアルタイムで
    //   盛り上がってる感」の専用ページ。chrome.storage 購読で2秒ごとに盛り上がり🔥/応援者🏆/コメント数を
    //   再描画。データ取得を createLiveViewDataSource に隔離=将来サーバー公開版へ移植可能(描画は不変)。
    entryPoints: ['src/extension/live-view-entry.js'],
    outfile: 'extension/dist/live-view.js',
    target: 'chrome100'
  },
  {
    // 2026-07-17: マーケ分析レポートの別タブ化(marketing-export.html・PR1)。popup内で数分固まって
    //   見えた重い集計・HTML組み立てを別タブへ完全に追い出す。live-view.html と同じくpopup非依存・
    //   background SWを起こさない骨格(chrome.tabs.createで開くだけ)。
    entryPoints: ['src/extension/marketing-export-entry.js'],
    outfile: 'extension/dist/marketing-export.js',
    target: 'chrome100'
  },
  {
    // v0.1.652: 独自コメビュ「KIRAMEKI Comment View」(comeview.html)。読みやすい普段使いの
    //   独立コメビュ。status と同じく chrome.storage.local の軽量キー(cdb_summary.recent / tail)を
    //   リードオンリーで読み新着だけ append。popup と独立・SW を起こさない。?obs=1 で透過。
    entryPoints: ['src/extension/comeview-entry.js'],
    outfile: 'extension/dist/comeview.js',
    target: 'chrome100'
  },
  { entryPoints: ['src/extension/pickup-entry.js'], outfile: 'extension/dist/pickup.js', target: 'chrome111' },
  {
    entryPoints: ['src/extension/venue-entry.js'],
    outfile: 'extension/dist/venue.js',
    target: 'chrome100'
  },
  {
    // 2026-08-08: サイドパネルの自己診断だけを担う極小エントリ(描画には関与しない)。
    //   黒画面が開発環境で再現せず実機だけで起きるため、パネル自身に状態を書かせて
    //   いつもの「状態速報コピー」で原因が分かるようにする。
    entryPoints: ['src/extension/sidepanel-entry.js'],
    outfile: 'extension/dist/sidepanel.js',
    target: 'chrome100'
  },
  {
    // v0.1.1693: サイドパネルの iframe(中の popup)を「親の最初の描画のあと」に読み込ませるだけの極小エントリ。
    //   重い本体(sidepanel.js)より前に読ませる=本体が壊れても動く。拡張の CSP でインラインに書けないので別ファイル。
    entryPoints: ['src/extension/sidepanel-iframe-boot-entry.js'],
    outfile: 'extension/dist/sidepanel-iframe-boot.js',
    target: 'chrome100'
  },
  {
    // v0.1.1681: 匿名の顔(PNG)の合成を担う専用 Worker。メインスレッドの canvas.toBlob の詰まりを外へ出す。
    //   classic Worker(IIFE)で足りる。拡張ページが chrome.runtime.getURL('dist/avatar-face-worker.js') で起動する。
    entryPoints: ['src/extension/avatar-face-worker-entry.js'],
    outfile: 'extension/dist/avatar-face-worker.js',
    target: 'chrome100'
  },
  {
    // 2026-12-06 遅い PC: 会場の群衆(光の海)を OffscreenCanvas で別スレッドに描く Worker(窓口 src/lib/venueCrowdCanvasHost.js)。
    entryPoints: ['src/extension/venue-crowd-worker-entry.js'],
    outfile: 'extension/dist/venue-crowd-worker.js',
    target: 'chrome100'
  },
  {
    // ★v0.1.1354: 幕(cloak)を外す最速の保険だけを担う極小エントリ。
    //   popup.js(2.3MB)より前に読ませて、保険タイマーの起点を t≈0 にするのが目的
    //   (バンドル末尾の保険は「読み終えてから400ms」になり実測922msだった)。
    //   ★インラインで書くと拡張CSP(script-src 'self')違反でブロックされるので必ず別ファイル。
    entryPoints: ['src/extension/cloak-failsafe-entry.js'],
    outfile: 'extension/dist/cloak-failsafe.js',
    target: 'chrome100'
  },
  {
    // feat/status-web-mobile-share: スマホ閲覧用 status Web 版(app.tsuioku-no-kirameki.com)。
    //   拡張に依存しない純 Web。api/status から GET した概要 jsonBlob を、拡張の status と
    //   同じ整形(src/lib/statusFormat.js を共用)で描画する。Vercel 静的配信。
    entryPoints: ['app/app.js'],
    outfile: 'app/dist/app.js',
    target: 'es2020'
  },
  {
    // 2026-06-25 純Web版 応援ライブビュー(app.tsuioku-no-kirameki.com/live-view?v=<token>)。
    //   ★方針: 本物 popup.html を丸ごとコピー(app/live-view.html)+本物 popup-entry を chrome シムで
    //   純Webでも起動させる「コピー」(reference_liveview_popup_wholesale_copy.md)。
    //   このエントリは popup-entry を dynamic import するので、popup と同じ define
    //   (NL_BUILD_ID / NL_DEV_HOTRELOAD / NL_RELEASE)を注入しないと ReferenceError になる。
    //   format は dynamic import を扱える esm にする(iife だとトップレベル await/動的 import が不可)。
    entryPoints: ['app/live-view.js'],
    outfile: 'app/dist/live-view.js',
    target: 'es2020',
    format: 'esm',
    define: popupDefine,
    // 拡張の更新履歴(changelog.js)は束に入れない。拡張だけの版上げで live-view が変わり Vercel が再ビルドするのを防ぐ。
    plugins: [
      {
        name: 'live-view-changelog-stub',
        setup(b) {
          b.onResolve({ filter: /(^|\/)changelog\.js$/ }, (args) =>
            /\/lib\/|^\.\/changelog\.js$/.test(args.path) && !args.path.includes('archive')
              ? { path: resolve(__dirname, '../app/changelog-web-stub.js') }
              : undefined
          );
        }
      }
    ]
  },
  {
    // iPhone アプリ(mobile/)が最初に開く開始画面(app.tsuioku-no-kirameki.com/phone)。リンクを貼る・デモを見る。
    entryPoints: ['app/phone.js'],
    outfile: 'app/dist/phone.js',
    target: 'es2020',
    format: 'esm'
  },
  {
    // 2026-09-14 /live/「追憶のきらめき ランキング」(tsuioku-no-kirameki/live/index.html)。
    //   純Web(拡張非依存)。ページ内 inline JS をやめ、src/lib の共有部品(htmlText / liveRankingView /
    //   koken・nicoad の正規化 / concurrentEstimate)を import する形にした(コンポーネント化)。
    //   app/ は vercel.json の rewrite 対象外なので主ドメインからも /app/dist/live-ranking.js で読める。
    entryPoints: ['src/extension/live-ranking-entry.js'],
    outfile: 'app/dist/live-ranking.js',
    globalName: 'TsuiokuLive', // app/live-app.js が、貼られた配信の情報とコメントの受け取りを使う
    target: 'es2020'
  },
  {
    // 2026-12-22 アプリの /live(app/live.html)だけが読む会場。LP では使わないので live-ranking.js には入れない。
    entryPoints: ['app/live-app.js'],
    outfile: 'app/dist/live-app.js',
    target: 'es2020'
  },
  {
    // 2026-12-10 /live/total/ 総合ランキング(ギフト・広告・コメントを配信をまたいで足した順位)。
    entryPoints: ['src/extension/live-total-entry.js'],
    outfile: 'app/dist/live-total.js',
    target: 'es2020'
  },
  {
    // 2026-12-24 /live/gifts/ 新しく出たギフト(ニコ生)。
    entryPoints: ['src/extension/live-gifts-entry.js'],
    outfile: 'app/dist/live-gifts.js',
    target: 'es2020'
  }
];

// 2026-11-05 りんく「メインに統合したい(ダウンロード数を分けたくない)」: YouTube 版を本体に同梱する。
//   束は extension/dist/yt-*.js、画面は extension/yt-*.html(ニコ生版の画面の完全コピー)。書き換えと入口は scripts/youtube-build.mjs。
writeYtMergedHtml();
// 0.1.2229: 紹介ページの全版一覧(tsuioku-no-kirameki/changelog.html)を changelog から書き直す。
//   拡張の版番号・「詳しく」はここの #v<版> へ飛ぶ。版を上げて build すれば自動でそろう。
writeLpChangelogPage();
targets.push(...ytBuildTargets({ merged: true, define: popupDefine }));

const results = await Promise.all(targets.map((t) => esbuild.build({ ...common, ...t, metafile: true })));

/*
 * ---- 指紋(2026-09-21: pre-push の buildId 無限差分ループ根治) ----
 * ★NL_BUILD_ID(時刻)は上と一切変えていない。「実際にバンドルされた入力」の git blob sha
 *   を集めた指紋を .dist-fingerprint.json(git 追跡・buildId を含まない)へ書く。
 *   pre-push/pre-commit/CI はこの指紋だけを照合し、build を再実行しない(=ループ源が消える)。
 *   設計: docs/dist-fingerprint-gate-DESIGN.md
 */
const ROOT = resolve(__dirname, '..');
const MODE = IS_RELEASE ? 'release' : 'default';
const rawInputs = results.flatMap((r) => Object.keys(r.metafile?.inputs || {}));
// ★2026-09-22: metafile.inputs が(esbuildの仕様変更等で)静かに空/縮退すると、指紋がソースを
//   一切見ずに計算され「build し忘れても常に緑になる」壊れ方をする。ここで早期に throw する。
const inputsCheck = judgeBuildInputsHealthy({ rawInputCount: rawInputs.length, targetCount: targets.length });
if (!inputsCheck.ok) {
  throw new Error(`[build] 入力ファイル検出の異常: ${inputsCheck.reason}`);
}
const fpInputs = normalizeInputs(rawInputs);
// ★git が `add` 時に付けるのと同じ blob sha(1プロセス・stdin にパスを流す)。
const blobsOut = execFileSync('git', ['hash-object', '--stdin-paths'], {
  cwd: ROOT,
  input: fpInputs.join('\n') + '\n',
  encoding: 'utf8'
}).trim();
const blobs = blobsOut ? blobsOut.split('\n') : [];
if (blobs.length !== fpInputs.length) {
  throw new Error(`[build] hash-object の件数不一致: inputs=${fpInputs.length} blobs=${blobs.length}`);
}
const fpEntries = fpInputs.map((path, i) => ({ path, blob: blobs[i] }));
const fingerprint = createHash('sha256').update(fingerprintText({ mode: MODE, entries: fpEntries })).digest('hex');

const fpOutputs = {};
for (const t of targets) {
  const text = readFileSync(resolve(ROOT, t.outfile), 'utf8');
  fpOutputs[t.outfile] = createHash('sha256').update(maskBuildId(text)).digest('hex');
}
const sidecarPath = resolve(ROOT, '.dist-fingerprint.json');
const sidecarNext =
  JSON.stringify(
    { schema: FINGERPRINT_SCHEMA, mode: MODE, fingerprint, inputs: fpInputs, outputs: fpOutputs },
    null,
    2
  ) + '\n';
// ★「変わらなければ書かない」(生成物の掟)。buildId は入れていないので同じ入力なら同じ文字列になる。
if (!existsSync(sidecarPath) || readFileSync(sidecarPath, 'utf8') !== sidecarNext) {
  writeFileSync(sidecarPath, sidecarNext);
}

// ★0.1.2329(#269): サイト(LP・app/dist・api)に実際に入るソースの一覧を scripts/vercel-site-inputs.json へ書く。
//   Vercel のビルド判定(scripts/vercel-site-filter.mjs)が、拡張だけの変更でサイトをビルドしないために読む。
//   app/dist の束の入力 + api/*.js が import する src の閉包(esbuild の metafile。書き出しはしない)。
{
  const siteInputs = new Set();
  results.forEach((r, i) => {
    if (!String(targets[i].outfile || '').startsWith('app/')) return;
    for (const p of Object.keys(r.metafile?.inputs || {})) siteInputs.add(p);
  });
  const apiEntries = readdirSync(resolve(ROOT, 'api'))
    .filter((f) => f.endsWith('.js') && !f.endsWith('.test.js'))
    .map((f) => `api/${f}`);
  const apiMeta = await esbuild.build({
    entryPoints: apiEntries,
    absWorkingDir: ROOT,
    bundle: true,
    platform: 'node',
    format: 'esm',
    packages: 'external',
    write: false,
    outdir: 'out-unused',
    logLevel: 'silent',
    metafile: true
  });
  for (const p of Object.keys(apiMeta.metafile.inputs)) siteInputs.add(p);
  const list = [...siteInputs]
    .map((p) => p.replace(/\\/g, '/').replace(/^\.\//, ''))
    .filter((p) => p && !p.includes('node_modules/'))
    .sort();
  const sitePath = resolve(ROOT, 'scripts/vercel-site-inputs.json');
  const siteNext =
    JSON.stringify(
      { note: 'generated by scripts/build.mjs — Vercel のビルド判定が読む。手で直さない', inputs: [...new Set(list)] },
      null,
      2
    ) + '\n';
  if (!existsSync(sitePath) || readFileSync(sitePath, 'utf8') !== siteNext) writeFileSync(sitePath, siteNext);
}

// ★v0.1.1971: service worker 本体に指紋を刻む。本体が同じバイトのままだと Chrome が importScripts の古い中身
//   (dist/yt-background.js など)を使い回し、裏方の修正が届かなかった(PC 実測)。src/lib/swScriptStamp.js
{
  const swPath = resolve(ROOT, 'extension/background.js');
  const swText = readFileSync(swPath, 'utf8');
  const swNext = stampSwScript(swText, fingerprint.slice(0, 12));
  if (swNext !== swText) writeFileSync(swPath, swNext);
}

console.log(
  `nicolivelog: build done (NL_BUILD_ID=${BUILD_ID} fingerprint=${fingerprint.slice(0, 12)} inputs=${fpInputs.length})`
);
