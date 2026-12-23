# 開発版の安全な更新経路 (0.1.2262で止まる報告の調査)

## 確認した事実と未確認の境界

- 調査の起点は origin/master `bac18251f` (0.1.2284)。元の作業フォルダのmasterは `427a5990b` (0.1.2267) で53コミット遅れていた。
- ChromeのSecure Preferencesでは開発版ID `ohifblceplfkfajfecaoaclmkiahfflm` の読み込み先は同期外の別フォルダ。Git作業フォルダを直接読んでいない。
- 対象PCのタスクスケジューラでは対象リポの自動取得・配布タスクは見つからなかった。
- `src/extension/self-update.js` は読み込み先manifestの版を2分間隔で確認するだけ。Git取得・ビルド・別フォルダへの配布は行わない。masterへのマージだけでは利用中の開発版に届かない。
- 既存copy-extは視聴中でも差し替える。また旧フォルダの退避と新版の配置は2回のrenameであり、全体がatomicではない。2回目の失敗後に旧版を復元する処理が無かった。
- 報告された0.1.2262の実行状態、読み込み先のディスク内容、alarmの状態は未取得。禁止対象の配布先は読み書きしていない。従って個別PCの停止段階は断定しない。

## 状態遷移と復元

`Chrome等の完全終了確認 → 配布lock取得 → manifest/版/公開鍵/配布ファイル検証 → stagingコピー → 全ファイルSHA-256照合 → 終了を再確認 → 旧版退避 → 新版配置 → 再照合 → 旧版削除`

使用中・判定不能・古い版・同版異内容・同期先・リンク・パス重複・排他競合は配布しない。途中失敗では旧版に復元する。復元も失敗したときは旧版の退避先を表示し、勝手に削除しない。プロセス中断でlockが残った場合は自動でlockを破棄しない。管理者が更新プロセスの不在と退避内容を確認して復旧する。

**2026-12-06 変更: 既定は Chrome を開いたまま入れ替える。** りんく「毎回 Chrome を閉じるのは面倒」(10/26 に「視聴中でも入れ替えてよい」と決定済み)。入れ替えは staging に全部作って照合してからフォルダごと rename するので、半端なファイルを読ませることはない。動いている拡張は自己更新(2分おき)が新しい版を見つけて `chrome.runtime.reload()` し、本体も新版に揃う(10/28 本番で実証)。その間の最大2分は「新しく開いた拡張の画面だけ新版」になりうるが、画面側が版ずれ(versionMismatch)に気づくと `NL_SELF_UPDATE_CHECK_NOW` で本体にすぐ見回りを頼むため、実際の窓はほぼ画面を開いた瞬間まで縮む。Windows で Chrome がファイルを読んでいる瞬間の rename 失敗(EPERM/EBUSY/EACCES)は 250ms おきに最大20回やり直し、だめなら旧版に戻して止まる(次回やり直し)。

旧来の「ブラウザを完全終了してから配る」は `--require-closed`(または `NL_EXT_REQUIRE_CLOSED=1`)で選べる。配布先の版は実行中の版の証明ではない。

ローカル音源 `sound/custom/` は旧フォルダから引き継ぎ、内容も照合する。新しい音源の手動追加はブラウザ終了中に別途行う。copy:ext後に別工程で配布先を書き換えていた自動音源インストールは切り離した。新しい外部通信・拡張権限は追加しない。自己更新キットも変更しない。

## 手動配布と任意の自動更新

`npm run copy:ext` は既存の配布先設定を使い、Chrome を開いたままでも入れ替える(`--require-closed` のときだけ使用中は終了コード2で保留する)。鮮度検証に失敗すれば配布しない。古い版を強制する環境変数は廃止した。

最新版の取得から配布まで一度実行:

```powershell
npm run update:ext -- --dest C:/tmp/kirameki-local
```

2分おきに再試行 (任意起動。終了はCtrl+C):

```powershell
npm run update:ext -- --dest C:/tmp/kirameki-local --watch
```

既存のorigin/masterだけをfetchし、取得コミットを隔離worktreeでビルドする。元のブランチ・未コミット変更は変更しない。Gitフックから起動されても別worktreeへGIT_DIR等を持ち込まないよう、子プロセスのGitローカル環境を分離する(SSH等の認証設定は維持)。既存node_modulesをlockfile一致時だけ共有し、依存の自動ダウンロードはしない。既存.envは子ビルドの環境へだけ継承し、ファイル自体は隔離worktreeにも配布先にもコピーしない。ビルド中にmasterが進んでも、組み上がった版を配り、進んだ分は次回に取る。Chrome使用中なら配布を保留する。自動起動タスクの登録は行わない。

同版番号の再配布はしない。同版のままソースが進んだ場合は、次のversion bump後に反映する必要がある。`not-newer`は最新版コミットや実行中の版との一致を保証しない。

## ノートPCの自動更新(Chrome がリポの extension/ を直接読む PC)

ノートPCの Chrome は配布先フォルダではなくリポの `extension/` を読む。この PC では一度だけ次を実行する。

```powershell
node scripts/auto-pull-ext.mjs --install
```

Windows のタスク `kirameki-auto-pull` が10分おきに `scripts/auto-pull-ext.mjs` を動かし、版上げ bot が dist まで作り終えたコミットまで master を早送りする。ビルドと node_modules は使わない。拡張の読み直しは自己更新がやる。

- 電源が切れていた・スリープしていた間の回は、次に使うときに動く。ネットが無いときは次の回でやり直す。
- 手元のビルドで書き換わった生成物(dist・指紋・地図)がぶつかるときは git stash に残してから取り込む。ほかの手元の変更とぶつかる・master 以外のブランチ・手元だけのコミットがあるときは、何も触らず理由を記録する。
- 記録は `.artifacts/auto-pull-ext.log`。止めるのは `node scripts/auto-pull-ext.mjs --uninstall`。
- `ext:follow` の版の固定はこの PC には効かない。古い版に留めるときは先に止める。

## 良い版へ戻す(追従先の固定)

配布先がどの版を追うかは、配布先の隣の `<配布先>.follow.json` 1か所で決まる(正本 `scripts/lib/follow-target.mjs`)。ファイルが無ければ master。

```powershell
# 今の追従先を見る
npm run ext:follow -- --dest <配布先>
# 印の付いた版に固定する(理由は必須)。次の update:ext(見張りなら次の見回り)でその版へ入れ替わる
npm run ext:follow -- --dest <配布先> --pin known-good/0.1.2401 --reason "0.1.2405 で札が全員に付いた"
# master の最新へ戻る
npm run ext:follow -- --dest <配布先> --resume
```

- 固定できるのは `known-good/<版>` のタグだけ。固定中は最新へ進まない(`action: "pinned"`)。
- 古い版を置けるのはこの固定を通したときだけ。`copy:ext` で古いフォルダを直接配るのは今までどおり拒否する。
- 固定して配ったフォルダには `revert-to.json`(戻す先の版)が入る。動いている新しい版は、この印の版とフォルダの版が同じときだけ古い版へ読み直す(`src/extension/self-update.js`)。
- 保存の形(IndexedDB の版)を上げたら `REVERT_FLOOR` にその版を書く。それより前へは固定できない(古いコードは新しい形の記録を開けないため)。`scripts/lib/follow-target.test.js` が実コードと突き合わせる。
- 実ブラウザでの確かめ: `xvfb-run -a npm run check:ext-revert`(印なしでは戻らない・印ありで戻る・保存した値が残る・再開で最新へ進む)。
- 依存の lockfile が今と違う版へは、今までどおり配らない(元リポで依存を整えてから)。

## 検証

C:/tmpでは共有キットへのjunction経由でverify:extensionを実行すると、キットのCLI入口が実パスとargvの不一致で実行されず終了0になる問題も確認した。npmスクリプトに `--preserve-symlinks-main` を付け、実検証と証拠出力が行われるようにする。

関連テストはローカルGit originとC:/tmpの一時フォルダを使い、新版配布、使用中の保留、途中起動、rename失敗・切替後照合失敗・復元失敗、残存lock、中断復旧、パス重複・junction、音源保持、隔離ビルド、master進行、依存不一致、設定継承を確認する。普段のChromeと利用中配布先は変更しない。

## 配布の照合

`npm run verify:deploy -- <実際の配布先>` はファイルの配布照合。ブラウザの読み込み成功は別の確認であり、これだけで「実機に反映済み」と報告しない。配布先を省略した自己照合を成功と扱わない。

ビルドやGitへのpushだけでは利用中フォルダへの配布は行わない。配布は明示的に起動した更新コマンドで、安全なタイミングに実行する。Web Storeへの提出は別の工程である。
