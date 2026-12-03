# 🗺️ 全体マップ（ここを開けば全部たどれる）

> このプロジェクトの「地図・診断・検証」への**唯一の入口**。迷ったらまずここ。
> 各リンク先は `npm run site-health` がリンク切れを検証しているので、リンクが死んだら verify で落ちる（腐らない）。
> 最終更新 2026-06-20。

---

## 👀 まず開く（ブラウザで図として全部わかる・md を読まなくていい）

| ブラウザで開く | 何が見える |
|---|---|
| 🗺️ **[feature-sitemap.html](feature-sitemap.html)** | **機能サイトマップ**。アプリ全体→分類(取得・記録・表示・読み上げ・診断…)→各機能の「何をして・どのファイルか」をカードで。AIも人間も全体像を掴むならまずここ。 |
| 🌳 **[code-tree.html](code-tree.html)** | **全ファイル網羅**。冒頭に「🦴 データの流れ（取得→記録→集計→表示）」、その下に全ファイルのツリー＋各ファイルが「何をするか」。畳めば俯瞰・開けば毛細血管。役割コメントが無いファイルは赤。 |
| 🎨 [repo-tree-map.html](repo-tree-map.html) | ディレクトリ役割＋機能逆引きの色付きカード。 |

> AI に渡すなら同じ内容のテキスト版: [feature-sitemap.md](feature-sitemap.md) ／ [code-tree.md](code-tree.md)。

---

## 🧭 1. どこを直す？／何が壊れる？（コードの地図）

| 見たいこと | 開くファイル | これは何 |
|---|---|---|
| **🌳 全ファイル＋各役割＋データの流れ** | [code-tree.html](code-tree.html) ／ [.md](code-tree.md) | これ1枚で全部。冒頭に根幹（取得→記録→集計→表示）、下に毛細血管まで網羅。役割が無い箇所は赤 |
| **「○○を司るのはどこ？」** | [repo-tree-map.md](repo-tree-map.md) の「機能逆引き索引」 | 機能 → 担当ファイル（例: 送信→commentSubmitConfirm.js） |
| **「これどこに置く？」** | [repo-tree-map.md](repo-tree-map.md) の「ディレクトリマップ」 | 場所 → 役割（色・速度・コメント・レポート…） |
| **全体像をマインドマップで** | [repo-tree-map.md](repo-tree-map.md) 冒頭 | Mermaid（GitHub で図表示・ツリー型＋機能逆引き型） |
| **「このファイルを変えたら何が壊れる？」** | [feature-map/impact-map.md](feature-map/impact-map.md) | 影響範囲（波及機能数の降順・⚠️影響大を上に） |
| 機能ごとの依存図 | [feature-map/index.md](feature-map/index.md) | esbuild entry 単位の到達ファイル |
| storage の誰が書き/読むか・断線 | [feature-map/storage-bus.md](feature-map/storage-bus.md) | データバス図＋断線の疑い |

色付きの視覚ビュー: [repo-tree-map.html](repo-tree-map.html)

---

## 📐 2. なぜこの設計か（設計の正本）

| テーマ | 開くファイル |
|---|---|
| 人物タイル（応援アイコン列・会場の席） | [person-tile-architecture.md](person-tile-architecture.md) ／ [.html](person-tile-architecture.html) |
| `.comment-number` 救済（フェーズ・状態色・依存ゲート） | [comment-number-rescue-flow.html](comment-number-rescue-flow.html) |
| 配置ルール・実装前ゲート・設計判断 | [../AGENTS.md](../AGENTS.md) §4・§10・§12 |

---

## 🩺 3. いまの状態は？（実行時の診断）

開発版が古いままのときは [安全な更新経路と配布の照合](extension-local-update.md) を確認する。ニコ生タイムシフトの表示と未計測の境界は [専用の経路と検証](nico-timeshift-parity.md) を参照。

| 見たいこと | 開く |
|---|---|
| **拡張の今の状態を1枚で（折りたたみツリー）** | 拡張の `status.html` の「🧠 全体マインドマップ」 |
| AI に貼る用の全集約テキスト | 同 `status.html` の「AI共有まとめ」（content＋popup 両診断） |

> ※ status.html は拡張内ページ（`chrome-extension://…/status.html`）。リポジトリ内の地図とは別レイヤー（実行時の状態）。

---

## ✅ 4. 壊れていないか？（自動検証＝腐り検知）

`npm run verify:cc` が以下をまとめて回す。地図がコードとズレた瞬間に**検証が落ちる**。

| チェック | 何を守る | 単体実行 |
|---|---|---|
| `tree-map:check` | ディレクトリ地図／逆引き／マインドマップの最新性 | `npm run tree-map` |
| `site-health:check` | 公開ページの**内部リンク切れ・canonical/og:url 取り違え** | `npm run site-health` → [site-health.md](site-health.md) |
| `feature-map:check` | 影響範囲 drift＋**新規 storage 断線**（broadcaster バグ型） | `npm run feature-map` |
| `verify:bump` | manifest／package／changelog のバージョン整合 | `npm run verify:bump` |

設計の経緯（なぜこの MAP 群を作ったか）: [../council/bug-proof-map-SYNTHESIS.md](../council/bug-proof-map-SYNTHESIS.md)

---

## 📰 5. 対外的な記事（防御的公開）

公開技術記事の一覧: [../tsuioku-no-kirameki/articles/index.html](../tsuioku-no-kirameki/articles/index.html)

## CWSのプライバシー記入

権限ごとの実装根拠、保存と送信の境界、提出前の未確認事項は [プライバシー記入台帳](cws-privacy-ledger.md) を参照。提出文面・公開ポリシーを変更する場合の照合に使う。
