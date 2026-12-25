# 新しい版が出たら更新を案内する(全アプリ共通・2026-12-22 りんく)

対象は拡張(Chrome)と `mobile/` の iOS・Android アプリ。新しく作るアプリも同じ。

1. 新しい版を公開したら、古い版を使っている人にアプリの中で更新を案内する。
2. ストアで実際に入手できるようになってから出す。審査中の版では出さない。
3. 何が良くなったかを一言添え、ボタン1つで更新できるようにする。
4. ふだんの更新は「あとで」で閉じられる。同じ版の案内は何度も出さない。
5. 更新必須の画面は、古い版では動かない・安全でないときだけ使う(今は作っていない)。
6. 版の確認に失敗しても、ふつうに使える。
7. まだ無いアプリは、次に出す版に入れる。
8. リリース前に、古い版で出ることと最新版で出ないことを確かめる。
9. 形は全アプリで同じ(2026-12-26 りんく)。画面の右上のアイコンに赤い数字を付け、押すと「(アプリ名)のバージョンアップしてください」が開く。
   新しい版が無いときはアイコンごと出さない。拡張は対応済み、iOS・Android はまだ(アプリの作業を再開するときに合わせる)。

## 実装の場所

| | 入手できるかの判断 | 案内 | 「更新する」 |
|---|---|---|---|
| 拡張(ストア版) | Chrome の `runtime.onUpdateAvailable`(`src/extension/storeUpdateReady.js`) | `updateBadge.js`(横の欄・ポップアップ・会場・コメント一覧の右上。OBS に映す画面には出さない) | `chrome.runtime.reload()` |
| 拡張(開発版) | `self-update.js` が自分で入れ替わる | 出さない | - |
| Android | Google Play のアプリ内更新 | `app/app-update-notice.js` | アプリ内更新。使えなければ Play のページ |
| iOS | App Store に公開中の版 | 同上 | App Store のページ |

判定の正本は `src/lib/updateReady.js`、一言の正本は `tsuioku-no-kirameki/update-notes.json`。
更新したあとの「この版で変わったこと」は別の仕組み(`whatsNewNotice.js`)。

## リリースのたびにすること

- 提出する前に、`update-notes.json` の `extension`(アプリなら `app`)へ、出す版と一言を1行足して master に入れる。
  一言は、動いている版より新しく入手できる版までの中で、いちばん新しい1件が出る。
  拡張は提出する版以下の番号ならよい。`stage-submission.py` が、その版で出る一言を表示する。
- Android は、製品版が Play で公開されたあとに `android.liveVersion` をその版へ書き換える。
  更新を調べる部品が無い 1.0.0 の人への案内と、Android の一言は、この値を見て出る。
- `npx vitest run src/lib/updateReady.test.js src/extension/updateBadge.test.js src/extension/appUpdateNotice.test.js`
- 拡張は `node scripts/verify-store-update.mjs <ポリシーの置き場>`。古い版を本物の Chrome に入れ、新しい版を配って、案内・更新・更新後に出ないことを通しで見る。
