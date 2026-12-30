/**
 * chrome.storage.local キー（プレフィックスで衝突回避）
 */

export const KEY_RECORDING = 'nls_recording_enabled';
/** 記録の説明と同意の状態(lib/recordingConsent.js)。ニコ生版と他サービス版で共有する */
export const KEY_RECORDING_CONSENT = 'nls_recording_consent_v1';

/**
 * 記録ON時、初回のコメント一覧 deep harvest を遅らせる＋キャラローディングを出す。
 * false のときは従来どおり短い遅延のみ（記録が伸びやすいが一覧が動きやすい）。
 */
export const KEY_DEEP_HARVEST_QUIET_UI = 'nls_deep_harvest_quiet_ui';

/** ポップアップが「アクティブタブが watch 以外」のとき表示用（コンテンツスクリプトが更新） */
export const KEY_LAST_WATCH_URL = 'nls_last_watch_url';

/**
 * 2026-12-14: チャンネル放送(watch/ch…)→ 今の番組(lv…)の対応。値 `{ [ch]: { lv, beginAtMs, at } }`。
 * content が ch のタブで番組を決めたとき(番組が変わったとき・6 時間ごと)に書く。新しい 32 チャンネル・3 日以内だけ残す
 * (src/lib/chProgramAlias.js)。読む側は broadcastUrl.js の canonicalBroadcastId で引き直す。
 */
export const KEY_CH_PROGRAM_ALIAS = 'nls_ch_program_alias_v1';

/** 直近の chrome.storage.local 書き込み失敗（クォータ等）。成功時にコンテンツ側で削除する */
export const KEY_STORAGE_WRITE_ERROR = 'nls_storage_write_error';

/**
 * 記録停止ウォッチドッグの直近スナップショット（自己診断の可視化用・local only）。
 * 「公式コメは増えているのに記録が伸びない」を検知して段階回復したときに content が書く。
 * dev オーバーレイがこれを読んで「書き込み停止検知→自動復旧（理由/回数）」を表示する。
 * 値: `{ at, liveId?, reason, attempt, recorded, official, actions }`。
 */
export const KEY_RECORDING_WATCHDOG = 'nls_recording_watchdog_v1';
/** 2026-12-05 初めて配信ページを開いた人への「記録しています」吹き出しを一度出したか(src/extension/venueFirstHint.js) */
export const KEY_VENUE_FIRST_HINT_SEEN = 'nls_venue_first_hint_seen_v1';
/** 「シェア」のカードに配信の画面・応援者の名前を載せるか。値 `{ frame, names }`。全サービスで1つ */
export const KEY_SHARE_CARD_PREFS = 'nls_share_card_prefs_v1';
/** 配信ページに出した記録の説明(同意の前)を × で閉じたか。全サービスで1つ */
export const KEY_CONSENT_HINT_CLOSED = 'nls_consent_hint_closed_v1';

/** v0.1.693: 左下の記録監視オーバーレイを表示するか（既定 OFF=非表示・診断は status.html が正） */
export const KEY_DEV_MONITOR_OVERLAY = 'nls_dev_monitor_overlay_v1';

/** AI共有・不具合調査用のエラーリング（最大80件・本文はマスク済み・local only） */
export const KEY_DIAGNOSTICS_ERROR_RING_V1 = 'nls_diagnostics_error_ring_v1';

/**
 * v0.1.725: 描画(paint)コストの軽量リングバッファ(paintPerfLog)。
 * popup が paintWatchPopupUi の所要 ms を本番でも記録し、status/diag で「重い瞬間」を数値で読む
 * (星野メソッド「速度はデザインの一部・中で測って外で読む」/ Karpathy「推測でなく実測」)。local only。
 */
export const KEY_PAINT_PERF_RING_V1 = 'nls_paint_perf_ring_v1';

/**
 * 同接推定の較正データ（リングバッファ・最大2000件・local only・PII なし）。
 * 推定算出のたびに throttled で 1 サンプル（A/B/C/D/blend・来場・コメ毎分・経過・
 * 公式同接があれば誤差）を積む。手動視聴と自動巡回(autopatrol)の両方が同じ器へ書く。
 * 後から CSV/JSON でエクスポートし、係数（avgSessionMin / perPersonCommentsPerMin /
 * 倍率）の較正に使う。キャッシュクリアでは消さない（EXTENSION_SOFT_CACHE_STORAGE_KEYS 非対象）。
 * @see src/lib/concurrentCalibrationLog.js
 */
export const KEY_CONCURRENT_CALIBRATION_RING_V1 =
  'nls_concurrent_calibration_ring_v1';

/**
 * 自動巡回（Phase 2b）の ON/OFF トグル。true のとき SW が公開ランキングから
 * 放送中 lv を拾い、背景タブで 1 つずつ短時間開いて較正データを貯める。既定 OFF。
 * popup が書き込み、background.js が storage.onChanged で即時 ON/OFF する。
 * @see extension/background.js（Autopatrol セクション）
 */
export const KEY_AUTOPATROL_ENABLED = 'nls_autopatrol_enabled_v1';

/** 自動巡回のランタイム状態（queue / visited / 現在タブ / 訪問数 / 最終エラー）。SW が書く。 */
export const KEY_AUTOPATROL_STATE = 'nls_autopatrol_state_v1';

/** 記録ON時にコメントパネル DOM が見つからない状態の警告（サイト改修の検知用・PII なし） */
export const KEY_COMMENT_PANEL_STATUS = 'nls_comment_panel_status';

/**
 * コメント取り込みの監査ログ（経路・件数のみ、最大件数は commentIngestLog で制限）。
 * 開発監視から JSON コピー・消去可能。
 */
export const KEY_COMMENT_INGEST_LOG = 'nls_comment_ingest_log_v1';

/** 5分ごとの自動バックアップ状態（最終バックアップ時刻など） */
export const KEY_AUTO_BACKUP_STATE = 'nls_auto_backup_state';

/**
 * v0.1.228: ギフトランキング取得経路（autoOpen / hidden iframe inject /
 * cross-origin iframe relay scrape）をユーザーが明示的に有効化したかを示す
 * グローバル設定。値: true なら有効、未設定または false なら opt-out（default）。
 *
 * 経緯: v0.1.226 / v0.1.227 の実機観測で、配信者ごとに公式 iframe の Vue が
 * 全く render しないケース（rich-view-status placeholder のまま）が多いと判明。
 * 取得試行（autoOpen）の副作用で「お困りの方はこちら」rescue link が広域に
 * 表示されてユーザー体験を損なうため、初期 OFF + 明示 ON 化に切り替える。
 */
export const KEY_GIFT_RANKING_LANE_ENABLED = 'nls_gift_ranking_lane_enabled';

/**
 * 過去ログ一括バックフィル（NDGR backward 巡回）の opt-in フラグ。
 * v0.1.405: 「途中から開いても配信の最初からコメントを取り込む」機能。連続 fetch
 * （cross-origin・throttle つき）を伴うため、初期 OFF + ユーザーが明示的にボタンを
 * 押したときだけ 1 回起動する（ワンショット）。ギフトランキングレーンと同作法。
 */
export const KEY_BACKFILL_ENABLED = 'nls_backfill_enabled';

/**
 * v0.1.418: 過去ログ取り込みの「自動開始」をユーザーが OFF にしたか。
 * 既定（未設定）は自動 ON＝配信を開いて記録 ON なら勝手に過去を取り込む（ユーザー要望
 * 「ボタンなしで勝手に取り込んだ方が楽」2026-05-27）。true を入れたときだけ自動を止め、
 * 従来どおり手動ボタン押下でのみ起動する。安全網（429 backoff・タブ非表示で中断・記録 ON
 * のみ・重複排除）は自動/手動で共通。
 */
export const KEY_BACKFILL_AUTO_DISABLED = 'nls_backfill_auto_disabled';

/**
 * v0.1.410: 過去ログ取り込みの進捗（りんく演出用）。content の publishBackfillProgress が
 * `{ lid, seg, rows, done, ts }` を書き、popup/インラインパネルが onChanged で読んで
 * りんくのセリフ（「○件あつめた！」「全部で○件✨」）・カウントアップ・動きを更新する。
 * data-nls-backfill 属性は親ページ DOM なので別フレームから読めない→storage で橋渡しする。
 */
export const KEY_BACKFILL_PROGRESS = 'nls_backfill_progress_v1';

/**
 * v0.1.1045 段1: 過去ログ取得(backfill)の【走行中スループット計器】(観測のみ)。
 *   content が走行中に seg/実区画/橋渡し/yield回数/待ち累計/経過/fg を書き、status(状態速報)だけが
 *   読んで「⏱ 取得速度(走行中)」を出す。yield bridging が律速か・裏タブペース(fg=0)かを実機1枚で確定する。
 *
 * ⚠️【重要・v0.1.657 の実況殺しを維持する構造的分離】このキーは KEY_BACKFILL_PROGRESS とは別物。
 *   popup(popup-entry.js)は絶対にこのキーを読まない・import しない。KEY_BACKFILL_PROGRESS へ相乗り
 *   させると popup のリスナー(changes[KEY_BACKFILL_PROGRESS] の存在だけで発火)が done=0 でも実況を
 *   再開し、v0.1.657「完成だけドンと出す」体験が壊れる。読み手は status-entry.js のみ。
 */
export const KEY_BACKFILL_LIVE_METRIC = 'nls_backfill_live_metric_v1';

/**
 * B案: NDGR 過去ログバックフィルを、vpos ヒューリスティックではなく backward /
 * previous ポインタ枯渇で完了判定する決定論エンジンへ切り替えるフラグ。
 * 検証中につき既定 OFF（旧 crawlNdgrBackward）。明示 true のときだけ新エンジンを使う opt-in。
 *   理由: バケット橋渡し（?at 再シードで前区画の ChunkedEntry を取り直す）が未実装で、
 *   1 バケット終端で誤 reached_start する恐れがあるため。橋渡し追加・実機検証後に既定 ON へ。
 */
export const KEY_NDGR_DETERMINISTIC_BACKFILL =
  'nls_ndgr_deterministic_backfill_enabled';

/**
 * v0.1.511: 前方向 NDGR 継続取得（crawlNdgrForward）の opt-in フラグ。
 * 既定 OFF（true 厳密一致でだけ有効）。リーダータブ 1 本が放送中ずっと NDGR の nextAt を
 * long-poll で辿り、page-intercept 傍受/DOM harvest が取りこぼした新着を独立経路で補う。
 * 連続 fetch（cross-origin・throttle つき）を伴うため、実機検証が済むまでは既定 OFF にする。
 */
export const KEY_NDGR_FORWARD_ENABLED = 'nls_ndgr_forward_enabled';

/**
 * v0.1.513: チャンクモード保存の dedupe を「毎フラッシュ全件 read+merge（O(N)）」から
 * インメモリ・インクリメンタル（O(追加分)）へ切り替える opt-in フラグ。
 *
 * 経緯: 4 万件超の巨大放送で、チャンクモードでも persist のたびに全チャンクを read して
 * mergeNewComments（O(N)）していたため、フラッシュごとにメインスレッドが詰まり「記録が
 * 増えない／パネルが裏でローディングのまま」になっていた。content 側で liveId ごとに
 * dedupe 状態（キー集合 + loneDedupe index）をインメモリに 1 回だけ構築し、以後は追加分
 * だけ照合して追記専用チャンクに append する。既定 OFF（true 厳密一致でだけ有効）にして
 * 段階導入し、実機検証後に既定 ON へ昇格する。
 */
export const KEY_INCREMENTAL_DEDUP_ENABLED = 'nls_incremental_dedup_enabled';

/**
 * v0.1.514: コメント本体の保存先を chrome.storage.local（値まるごと structured clone・
 * 約120 writes/min・50MB 超で劣化・多タブで単一ストアを奪い合い）から **IndexedDB**
 * （拡張オリジン・SW が単一書き手・popup が同一オリジンで直接読む）へ移す opt-in フラグ。
 *
 * 経緯（2026-05-31 世界事例リサーチ）: 4万件超×多タブで chrome.storage.local が構造的に
 * 限界に達し、保存と表示が単一ストアを奪い合って read/write が timeout → 「記録が増えない」
 * 「パネルが裏ロード継続/—固定」。IndexedDB は 1 件＝1 レコード追記・index 範囲読み/件数取得
 * （全件 deserialize 不要）・GB 級容量・書き込みレート制限なしで、サムネ（thumbDb.js）実績の
 * 作法。既定 OFF（true 厳密一致でだけ有効）にして段階導入し、実機検証後に既定 ON へ昇格する。
 * @see src/lib/commentDb.js / extension/background.js（NLS_CDB_*）
 */
export const KEY_COMMENT_IDB_ENABLED = 'nls_comment_idb_enabled';

/**
 * feat/multitab-scale-globalcap（2026-05-31）: IDB モードの「単一書き手」を ephemeral な
 * Service Worker（5分で停止し得る・append のたび DB open/close）から **Offscreen Document**
 * （MV3 で唯一の常駐 DOM 文脈・DB を開きっぱなしで保持）へ移す opt-in フラグ。
 *
 * 経緯: SW writer は (1) idle/5分で停止して append 往復が詰まる、(2) 全タブの append が
 * 1本に直列化して 1 タブの巨大バックフィルが他タブを待たせる、という弱点があった。Offscreen は
 * 常駐し DB を保持できるため、append のたびの open/close を避け、途中停止による取りこぼしも防ぐ。
 * ⚠️ Offscreen は chrome.runtime（messaging）と IndexedDB だけが使える（chrome.storage 不可）。
 * そこで summary / auto-backup state の chrome.storage 書きと初回移行は SW 側に残し、Offscreen は
 * IDB 追記＋件数集計＋ popup への BroadcastChannel 通知だけを担う。
 *
 * 既定 OFF（true 厳密一致でだけ有効）。OFF のときは従来どおり SW が IDB を直接書く（v0.1.515 経路）。
 * @see src/extension/offscreen-entry.js / extension/background.js（NLS_OFFSCREEN_CDB_*）
 */
export const KEY_CDB_OFFSCREEN_ENABLED = 'nls_cdb_offscreen_enabled';

/** popup/パネルが Offscreen からの件数 push を受ける BroadcastChannel 名。 */
export const CDB_BROADCAST_CHANNEL = 'nls_cdb_summary_channel_v1';

/**
 * IDB モードの軽量サマリ（件数 + 直近 N 件）を popup 初期描画用に置くキー。
 * SW（書き手）が append のたびに更新し、popup/パネルが onChanged で読む。
 * @param {string} liveId lv123
 */
export function commentDbSummaryKey(liveId) {
  const id = String(liveId || '').trim().toLowerCase();
  return `nls_cdb_summary_${id}`;
}

/**
 * IDB モードで「既存 chrome.storage.local（main/chunk/tail）→ IDB」初回移行が済んだ印。
 * SW が live ごとに 1 回だけ移行し、これを true にする（再移行で二重投入しない）。
 * @param {string} liveId lv123
 */
export function commentDbMigratedKey(liveId) {
  const id = String(liveId || '').trim().toLowerCase();
  return `nls_cdb_migrated_${id}`;
}

/** ポップアップの着せ替えフレーム設定 */
export const KEY_POPUP_FRAME = 'nls_popup_frame';

/** カスタムフレーム色設定 */
export const KEY_POPUP_FRAME_CUSTOM = 'nls_popup_frame_custom';

/** 定期サムネイル自動取得（記録ONとは独立） */
export const KEY_THUMB_AUTO = 'nls_thumb_auto_enabled';

/** サムネ取得間隔（ミリ秒）。0 はオフ扱い */
export const KEY_THUMB_INTERVAL_MS = 'nls_thumb_interval_ms';

/** 読み上げと効果音のミュート(全サービス・全画面で共通) */
export const KEY_SOUND_MUTED = 'nls_sound_muted';
/** マイクで聞き取り中の印。この時刻(ms)まで読み上げを止める */
export const KEY_MIC_LISTENING_UNTIL = 'nls_mic_listening_until';
/** 音声入力: 声が Google に送られることを見て、本人が始めたことがあるか */
export const KEY_VOICE_INPUT_OK = 'nls_voice_input_ok';

/** ポップアップコメント欄: Enter のみでも送信するか（ニコ生互換。既定オン） */
export const KEY_COMMENT_ENTER_SEND = 'nls_comment_enter_send';

/**
 * 盛り上げパレット（8888 / wwww / 顔文字 等）で最近使った key を先頭に並べるための配列。
 * 上限 5 件想定（cheerPalette.js）。値は preset key の文字列配列。
 * @see src/lib/cheerPalette.js
 */
export const KEY_CHEER_RECENT_V1 = 'nls_cheer_recent_v1';

/** 応援アイコン列（りんくグリッド）を折りたたむか（true で非表示） */
export const KEY_STORY_GROWTH_COLLAPSED = 'nls_story_growth_collapsed';

/**
 * 匿名・ハッシュ系 userId の応援タイルに、拡張内で一意の Identicon（SVG data URL）を出す。
 * 未設定は既定 ON。明示 false のときだけ OFF（ニコ公式 blank 等の従来フォールバック）。
 */
export const KEY_ANONYMOUS_IDENTICON_ENABLED = 'nls_anonymous_identicon_enabled_v1';

/**
 * 応援ランクストリップで匿名（a:xxxxx / ハッシュ系）ユーザーを折り畳む。
 * true（既定）のとき、数値 userId のユーザーを先に出し、匿名ユーザーは件数上位でも後ろに回す。
 * false のときは従来どおり件数順で純粋に並べる。
 */
export const KEY_FOLD_ANONYMOUS_IN_RANK_STRIP = 'nls_fold_anonymous_in_rank_strip_v1';

/** v0.1.1024: 応援者ランキング(🥇🥈🥉)の鏡。①(watch popup)が描いた strip rooms を②応援プレビューが
 *   読んで同じ本物 lib で描くための鏡(lane/northStar/statCards 鏡と同じ轍)。②は refresh を走らせない
 *   (v0.1.1023)ため、refresh 経由でしか描けなかった応援者ランキングが②で空になっていたのを鏡経路で埋める。 */
export const KEY_TOP_SUPPORTERS_MIRROR = 'nls_top_supporters_mirror_v1';

/** 応援ビジュアル詳細（ユーザーレーン・グリッド・診断ブロック）を開いているか */

/** 応援タイムライン（コメント＋ギフトの時系列）を開いているか（v0.1.343・既定 false=閉じ） */
export const KEY_SUPPORT_TIMELINE_OPEN = 'nls_support_timeline_open_v1';

/** ポップアップ利用条件（外部アイコン・書き出し等）の同意済みフラグ */
export const KEY_USAGE_TERMS_ACK = 'nls_usage_terms_ack_v1';

/**
 * 開示請求モード（v0.1.564）: popup 表示で該当疑いコメントを非表示にし、
 * 記録は継続したうえで証拠パック（CSV / manifest / readme）を書き出す。
 * 既定 OFF（raw === true のときだけ ON）。
 */
export const KEY_DISCLOSURE_REQUEST_MODE = 'nls_disclosure_request_mode_v1';

/**
 * 将来の PRO / PREMIUM 等のエンタイトルメント（決済連携は別タスク）。
 * 値は `free` | `pro` | `premium` を想定。未設定は free 扱い。
 */
export const KEY_NL_ENTITLEMENT_TIER = 'nls_entitlement_tier_v1';

/** 音声入力: 使用するマイクの deviceId（空は既定） */
export const KEY_VOICE_INPUT_DEVICE = 'nls_voice_input_device';

/** 拡張から投稿したコメント（本文＋時刻）— 応援アイコンをこん太にする照合用 */
export const KEY_SELF_POSTED_RECENTS = 'nls_self_posted_recents';

/** userId 単位の表示名・個人サムネ URL（弱い既定アイコン以外）の永続キャッシュ */
export const KEY_USER_COMMENT_PROFILE_CACHE = 'nls_user_comment_profile_v1';
/** 名前・顔の控えに最近足した人だけの小さい鍵。読む所は profileCacheRaw.js で大きい控えと1つにする。 */
export const KEY_USER_COMMENT_PROFILE_NEW = 'nls_user_comment_profile_new_v1';

/**
 * v0.1.720 PR-T2: ユーザー情報解決（nvapi）のリトライ状態・バックオフ管理。
 * 値: { [userId]: { status, retryCount, updatedAt, nextRetryAt, httpStatus? } }
 */
export const KEY_PROFILE_RESOLVE_STATE = 'nls_profile_resolve_state_v1';

/**
 * v0.1.533: コメンター（数値 userId）のフォロー/フォロワー数・プレミアム・LV を
 * userId 単位でためる横断キャッシュ（live を跨いで再利用）。レポートで「フォロワー数」を
 * 出すために使う。レート制限回避のため、巡回ごとに上位 N 名だけを数件ずつ取得し、
 * TTL 内（既定 24h）は再取得しない。値:
 *   { [userId]: { followerCount?, followeeCount?, isPremium?, level?, fetchedAt } }
 * 上限件数を超えたら fetchedAt が古いものから捨てる。キャッシュクリア対象。
 */
export const KEY_COMMENTER_FOLLOW_CACHE = 'nls_commenter_follow_v1';

/** YouTube のチャンネルごとのライブコメント投稿者索引（UC… と短い名前・回数だけ。本文は持たない） */
export const KEY_YT_CHANNEL_COMMENTERS = 'yt_channel_commenters_v1';

/** いま見ている YouTube 通常動画のカード（会場・横の欄が読む。ライブのコメント正本ではない） */
export const KEY_YT_VIDEO_WATCH_CARD = 'yt_video_watch_card_v1';

/** ニコニコの投稿者（数値ユーザー ID）ごとのコメント投稿者索引（名前・回数・日時だけ。本文は持たない） */
export const KEY_NICO_CHANNEL_COMMENTERS = 'nls_nico_channel_commenters_v1';

/** いま見ているニコニコ動画の通常動画カード（ライブのコメント正本ではない） */
export const KEY_NICO_VIDEO_WATCH_CARD = 'nls_nico_video_watch_card_v1';

/** いま見ている Twitch/Kick/ツイキャス/ABEMA/TikTok の通常動画カード（ライブのコメント正本ではない） */
export const KEY_VOD_VIDEO_WATCH_CARD = 'nls_vod_video_watch_card_v1';

/**
 * v0.1.2322: 動画のカードの置き場(YouTube・ニコニコ動画・録画/動画のサービス)の全部。
 *   会場(視聴ページの中・別窓)・会場の席・background の会場の頼みは、この並びだけを読む
 *   (0.1.2319 までは場所ごとに [YouTube, 録画] と書き分けていて、ニコ動のカードを読む所が抜けていた)。
 */
export const VIDEO_WATCH_CARD_KEYS = Object.freeze([KEY_YT_VIDEO_WATCH_CARD, KEY_NICO_VIDEO_WATCH_CARD, KEY_VOD_VIDEO_WATCH_CARD]);

/** いま見えている人の「視聴者の行動」ボード（動画・配信で共通。記録の正本ではない） */
export const KEY_VIEWER_BEHAVIOR_BOARD = 'nls_viewer_behavior_board_v1';


/**
 * v0.1.541: コメンター（数値 userId）のフォロー先 userId リスト横断キャッシュ。
 * nvapi /v1/users/{uid}/following/users（非公式・公開の一覧だけ）。
 * 値: { [userId]: { userIds, totalCount?, fetchedAt, status, truncated, pageCount } }
 * 新しい順に 300 名・ID 合計 3 万・24 時間まで(commenterFollowingListCap.js)。過ぎたら background.js がキーごと消す。
 */
export const KEY_COMMENTER_FOLLOWING_LIST_CACHE = 'nls_commenter_following_list_v1';

/**
 * コメントした人のフォロー一覧を読む同意(src/extension/followTasteConsent.js)。同意で '1'、やめるとキーを消す。
 */
export const KEY_COMMENTER_FOLLOWING_LIST_CONSENT = 'nls_commenter_following_list_consent_v1';

/**
 * v0.1.545: 配信ごとのマイルストーン演出済み dedupe キー。
 * 値: { [liveId]: string[] }（例: comment_100, event_rank_5, gift_10）
 */
export const KEY_SUPPORT_CELEBRATION_STATE = 'nls_support_celebration_v1';

/**
 * UI の「キャッシュクリア」で chrome.storage.local から削除するキー。
 * 応援コメント記録（nls_comments_*）・ギフト記録・各種設定は含めない。
 */
export const EXTENSION_SOFT_CACHE_STORAGE_KEYS = Object.freeze([
  KEY_USER_COMMENT_PROFILE_CACHE,
  KEY_USER_COMMENT_PROFILE_NEW,
  KEY_COMMENTER_FOLLOW_CACHE,
  KEY_COMMENTER_FOLLOWING_LIST_CACHE
]);

/** 視聴ページインラインパネルの幅: 視聴ブロック全幅 or 動画幅のみ */
export const KEY_INLINE_PANEL_WIDTH_MODE = 'nls_inline_panel_width_mode';

/**
 * 視聴ページインラインパネルの DOM 位置。
 * `below`＝プレイヤー行の直下（flex 行の「横並び」に挟まない）。`beside`＝従来どおり親の flex 次第で横に付くことがある。
 * `floating`＝ツールバー型ポップアップのように画面右上付近に固定（プレイヤー DOM には挿入しない）。
 * `dock_bottom`＝画面下いっぱいに固定（プレイヤー DOM 非依存・未設定時の既定）。
 */
export const KEY_INLINE_PANEL_PLACEMENT = 'nls_inline_panel_placement';

/**
 * `floating` → `dock_bottom` のワンショット移行済み（再実行で上書きしない）。
 * @see migrateInlinePanelFloatToDock.js
 */
export const KEY_INLINE_PANEL_FLOAT_TO_DOCK_MIGRATED =
  'nls_inline_panel_float_to_dock_migrated';

/**
 * 0.1.63 (AS): `below` → `dock_bottom` のワンショット移行済み（再実行で上書きしない）。
 *
 * 経緯: ニコ生の SPA リライト（toi）以降、`renderInlineHostAnchoredToVideo` の
 *   親要素探索（`findFrameInsertAnchorFromVideo`）が「視聴行 + コメント欄 +
 *   バナー一式を含む大きなラッパー」にヒットしてしまい、その直後 = description /
 *   Amazon / 関連配信の直前 にパネルが挿入されてしまう問題が発生。ユーザー証言
 *   「前はちゃんと出ていたが、いつからかページ最下部に出るようになった」の
 *   原因。`below` を選択しているユーザーを `dock_bottom`（fixed bottom 0）に
 *   ワンショットで移行して、まずは player と panel が常に viewport 上で
 *   セットで見える状態に戻す。
 *
 * @see migrateInlinePanelBelowToDock.js
 */
export const KEY_INLINE_PANEL_BELOW_TO_DOCK_MIGRATED =
  'nls_inline_panel_below_to_dock_migrated';

/**
 * インストール時、または拡張更新時に配置キーが未保存なら true。
 * content が初回タブ幅で nls_inline_panel_placement を一度だけ書き込んだら false。
 * @see migrateSuggestInitialInlinePanelPlacement.js / extension/background.js
 */
export const KEY_INSTALL_PANEL_PLACEMENT_PENDING =
  'nls_install_panel_placement_pending_v1';

/**
 * ユーザーが popup の「配置」ラジオで配置を明示選択したら true。
 * 一度立つと、below→dock / suggestInitial 等の移行が以後この値を上書きしない
 * （「横付きにしたのに下に戻る」= 保存が定着せず移行/既定で巻き戻る事象の防止）。
 * popup 保存成功時に nls_inline_panel_placement と同一 set でアトミックに書く。
 * @see inlinePanelPlacementStorage.js / migrateInlinePanelBelowToDock.js /
 *   migrateSuggestInitialInlinePanelPlacement.js / extension/background.js
 */
export const KEY_INLINE_PANEL_PLACEMENT_USER_EXPLICIT =
  'nls_inline_panel_placement_user_explicit_v1';

/**
 * 視聴ページで extension のインラインパネルを自動表示するかどうか。
 * 既定 false（opt-in）。true を明示保存したときだけ自動で出る。
 *
 * 既定が opt-in な理由：ユーザーは「こん太アイコンを押す前から勝手に拡張が出る」
 * ことを UX 違和と感じた。視聴を邪魔しないために、既定ではツールバーを押したときだけ
 * パネルを前面化する。popup で「視聴ページを開いたらパネルを自動表示する」に
 * チェックを入れると従来互換（自動出現）に戻る。
 */
export const KEY_INLINE_PANEL_AUTOSHOW_ENABLED =
  'nls_inline_panel_autoshow_enabled';

/**
 * プレイヤー行の下／横付きのとき、パネル幅をタブ幅に近づける方針。
 * `off`＝従来どおり（compute の基準幅のみ）。`always`＝常に max(基準, タブ幅ベース)。
 * `once`＝可視タブで below/beside を初めて描画した1回だけ同様に広げ、その後は off 相当（未保存の既定は once）。
 * `once` 適用後は KEY_INLINE_PANEL_VIEWPORT_WIDE_ONCE_DONE。
 */
export const KEY_INLINE_PANEL_VIEWPORT_WIDE_POLICY =
  'nls_inline_panel_viewport_wide_v1';

/** `once` 方針を適用済みなら true（以降は基準幅のみ） */
export const KEY_INLINE_PANEL_VIEWPORT_WIDE_ONCE_DONE =
  'nls_inline_panel_viewport_wide_once_done_v1';

/** @type {'off'} */
export const INLINE_PANEL_VIEWPORT_WIDE_OFF = 'off';
/** @type {'always'} */
export const INLINE_PANEL_VIEWPORT_WIDE_ALWAYS = 'always';
/** @type {'once'} */
export const INLINE_PANEL_VIEWPORT_WIDE_ONCE = 'once';

/** @param {unknown} raw */
export function normalizeInlinePanelViewportWidePolicy(raw) {
  if (raw === undefined || raw === null) {
    return INLINE_PANEL_VIEWPORT_WIDE_ONCE;
  }
  const s = String(raw).trim().toLowerCase();
  if (s === '') return INLINE_PANEL_VIEWPORT_WIDE_ONCE;
  if (s === INLINE_PANEL_VIEWPORT_WIDE_ALWAYS) return INLINE_PANEL_VIEWPORT_WIDE_ALWAYS;
  if (s === INLINE_PANEL_VIEWPORT_WIDE_ONCE) return INLINE_PANEL_VIEWPORT_WIDE_ONCE;
  return INLINE_PANEL_VIEWPORT_WIDE_OFF;
}

/** @param {unknown} raw */
export function normalizeInlinePanelViewportWideOnceDone(raw) {
  return raw === true;
}

/**
 * @param {unknown} raw
 * @returns {boolean}
 */
export function normalizeInlinePanelAutoshowEnabled(raw) {
  return raw === true;
}

/** @type {'below'} */
export const INLINE_PANEL_PLACEMENT_BELOW = 'below';
/** @type {'beside'} */
export const INLINE_PANEL_PLACEMENT_BESIDE = 'beside';
/** @type {'floating'} */
export const INLINE_PANEL_PLACEMENT_FLOATING = 'floating';
/** @type {'dock_bottom'} */
export const INLINE_PANEL_PLACEMENT_DOCK_BOTTOM = 'dock_bottom';

/** floating 配置時の画面角（ビューポート fixed）。未設定は top_right（従来挙動） */
export const KEY_INLINE_FLOATING_ANCHOR = 'nls_inline_floating_anchor';

/** @type {'top_right'} */
export const INLINE_FLOATING_ANCHOR_TOP_RIGHT = 'top_right';
/** @type {'bottom_left'} */
export const INLINE_FLOATING_ANCHOR_BOTTOM_LEFT = 'bottom_left';

/**
 * パネル内のループアニメ・チラ見せスクロールを止める（画面収録・スクショ向け）。
 * 未設定時は opts.inlineDefault に従う（埋め込みは既定でオン想定）。
 */
export const KEY_CALM_PANEL_MOTION = 'nls_calm_panel_motion';

/**
 * @param {unknown} raw
 * @param {{ inlineDefault?: boolean }} [opts]
 */
export function normalizeCalmPanelMotion(raw, opts = {}) {
  if (raw === true) return true;
  if (raw === false) return false;
  return opts.inlineDefault === true;
}

export const INLINE_PANEL_WIDTH_PLAYER_ROW = 'player_row';
export const INLINE_PANEL_WIDTH_VIDEO = 'video';

/** @param {unknown} raw */
export function normalizeInlinePanelWidthMode(raw) {
  const s = String(raw || '').trim();
  if (s === INLINE_PANEL_WIDTH_VIDEO) return INLINE_PANEL_WIDTH_VIDEO;
  return INLINE_PANEL_WIDTH_PLAYER_ROW;
}

/** @param {unknown} raw */
export function normalizeInlinePanelPlacement(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (s === INLINE_PANEL_PLACEMENT_BESIDE) return INLINE_PANEL_PLACEMENT_BESIDE;
  if (s === INLINE_PANEL_PLACEMENT_FLOATING) return INLINE_PANEL_PLACEMENT_FLOATING;
  if (s === INLINE_PANEL_PLACEMENT_BELOW) return INLINE_PANEL_PLACEMENT_BELOW;
  if (
    s === INLINE_PANEL_PLACEMENT_DOCK_BOTTOM ||
    s === 'dock' ||
    s === 'bottom_dock'
  ) {
    return INLINE_PANEL_PLACEMENT_DOCK_BOTTOM;
  }
  if (!s) return INLINE_PANEL_PLACEMENT_DOCK_BOTTOM;
  return INLINE_PANEL_PLACEMENT_BELOW;
}

/** @param {unknown} raw */
export function normalizeInlineFloatingAnchor(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (s === INLINE_FLOATING_ANCHOR_BOTTOM_LEFT) return INLINE_FLOATING_ANCHOR_BOTTOM_LEFT;
  return INLINE_FLOATING_ANCHOR_TOP_RIGHT;
}

/** @param {unknown} raw */
export function isRecordingEnabled(raw) {
  return raw !== false;
}

/** @param {unknown} raw */
export function isDeepHarvestQuietUiEnabled(raw) {
  return raw !== false;
}

/** @param {unknown} raw */
export function isCommentEnterSendEnabled(raw) {
  return raw !== false;
}

/** @param {unknown} raw */
export function normalizeAnonymousIdenticonEnabled(raw) {
  return raw !== false;
}

/** @param {unknown} raw */
export function normalizeFoldAnonymousInRankStrip(raw) {
  // v0.1.195: デフォルト OFF。「ランキング = 件数降順」というユーザーの直感に合わせる。
  // 既存ユーザーが明示 true で保存していれば opt-in として尊重する。
  return raw === true;
}

/** @param {unknown} raw */
export function isUsageTermsAcknowledged(raw) {
  return raw === true;
}

/** @param {unknown} raw @returns {'free' | 'pro' | 'premium'} */
export function normalizeEntitlementTier(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'pro' || s === 'premium') return s;
  return 'free';
}

/**
 * マーケ分析 HTML をダウンロードするとき、トップコメンター列の表示名を伏せ、アイコン画像を出さない。
 * 他者への共有・掲載向け（既定 false）。
 */
export const KEY_MARKETING_EXPORT_MASK_LABELS = 'nls_marketing_export_mask_labels_v1';

/** @param {unknown} raw */
export function normalizeMarketingExportMaskLabels(raw) {
  return raw === true;
}

/** 開発監視トレンド（liveId ごと・chrome.storage.local） */
export const KEY_DEV_MONITOR_TREND_PREFIX = 'nls_dm_tr:';

/**
 * 応援ライブビュー(拡張内 live-view.html)から「このURLをWEBでも公開する」を押せるように、
 * status が描画のたびに【最新の公開ペイロード+共有キー】をここへ書く。
 *   - live-view ページは status が持つ jsonBlob を持たない(別ページ)。再構築すると drift するので、
 *     status が組み立てた jsonBlob を丸ごとここへ置き、live-view はそれを読んで POST するだけ(再構築しない)。
 *   - 形: { jsonBlob, ingestKey, viewToken, appOrigin, savedAt }。
 *   - ユーザー導線は「status で応援ライブビューを開く」→直前に status が描画済み=このキーは新鮮。
 */
export const KEY_LIVEVIEW_PUBLISH_PAYLOAD = 'nls_liveview_publish_payload_v1';

/** @param {string} liveId */
export function devMonitorTrendStorageKey(liveId) {
  return `${KEY_DEV_MONITOR_TREND_PREFIX}${String(liveId || '').trim() || '_'}`;
}

/** 会場の PICK UP 吹き出しをドラッグで置いた位置(会場に対する割合 {cx, top}・無ければ自動位置)。v0.1.1899 */
export const KEY_VENUE_PICKUP_POS = 'nls_venue_pickup_pos_v1';

/** 会場の PICK UP 吹き出しの大きさ(1=いつもの大きさ・上限は窓いっぱい)。全サービスで1つ。2026-12-19 */
export const KEY_VENUE_PICKUP_SCALE = 'nls_venue_pickup_scale_v1';
/** PICK UP のふちで決めた幅(映像に合わせた幅の何倍か)。null・無しは文字の大きさなり */
export const KEY_VENUE_PICKUP_WIDE = 'nls_venue_pickup_wide_v1';

/** PICK UP を会場の後ろに回しているか(true のときだけ後ろ)。全サービスの会場で同じ。 */
export const KEY_VENUE_PICKUP_BEHIND = 'nls_venue_pickup_behind_v1';

/** ギフト/広告/順位変動の効果音を鳴らすか(既定 true=ON)。 */
export const KEY_EFFECT_SOUND_ENABLED = 'nls_effect_sound_enabled_v1';

/** @param {unknown} raw */
export function isEffectSoundEnabled(raw) {
  return raw !== false;
}

/**
 * 視聴ページに「🏟 会場モード」ボタンを出すか(既定 true=出す)。
 *
 * ★v0.1.1271(ユーザー要望・2026-08-06):
 *   「開いた瞬間つねに会場モードが有効になっているのが気になる」という指摘の実体は
 *   【ボタンが常時表示されていること】だった(会場の画面自体は閉じて始まっている)。
 *   会場を使わない人には常時見えている必要が無いので、隠せるようにする。
 *   ★既定は true(従来どおり出す)。黙って消すと「機能が無くなった」と誤解されるため。
 */
export const KEY_VENUE_BUTTON_VISIBLE = 'nls_venue_button_visible_v1';

/** ニコ生以外の画面が使う保存キーの頭(仕切りの正本は youtube/ytMergedIsolation.js。小さい入口が仕切りごと載せずに読めるよう、ここに置く) */
export const YT_MERGED_KEY_PREFIX = 'ytm:';

/** 会場の箱の大きさ。小・普通・大・特大の id。未保存は普通（今までと同じ高さ）。 */
export const KEY_VENUE_USER_SCALE = 'nls_venue_user_scale_v1';

/** 会場を高さ全部に広げる最大化フラグ。true = 最大化。未保存と false は既定の高さ。 */
export const KEY_VENUE_MAXIMIZED = 'nls_venue_maximized_v1';

/** 別ウィンドウの会場に映像を出すか。true = 出す。未保存と false は出さず、席を広げる。 */
export const KEY_VENUE_WINDOW_VIDEO = 'nls_venue_window_video_v1';

/** @param {unknown} raw */
export function isVenueButtonVisible(raw) {
  return raw !== false;
}

/**
 * 会場window(venueBar.js)が生存している間、3秒間隔以内で更新し続けるプレゼンスキー。
 *   popup側(popup-entry.js)はこれの新鮮さ(既定8秒以内)を見て、会場が開いていれば効果音を鳴らさない
 *   (会場が優先=同じギフト/広告に対して2画面で二重に鳴るのを避ける)。値は epoch ms の数値のみ(PII無し)。
 */
export const KEY_VENUE_EFFECT_SOUND_PRESENCE = 'nls_venue_effect_sound_presence_v1';

/**
 * v0.1.1071(Phase A): マイ効果音(customSoundStore.js)の割り当て世代カウンタ。
 *   IndexedDBのBlob自体はstorageに載せない(サイズ地雷)。割り当て変更のたびに+1し、
 *   他コンテキスト(venueBar/popup)は storage.onChanged でこのキーの変化だけ見て
 *   customVariantPaths を再構築する(値は単調増加の数値のみ・PII無し)。
 */
export const KEY_CUSTOM_SOUND_REV = 'nls_custom_sound_rev_v1';

/**
 * Phase D1(2026-07-05・council/operation-sound-SYNTHESIS.md §4.2): 操作音(op_*・
 *   コメント投稿の打ち出し音等)を鳴らすか。既定ON(操作音はユーザー自身のジェスチャ起点で
 *   autoplay制約もなく、確認音を兼ねるため既定ONが妥当。うるさければ1タップでOFF)。
 *   effectSoundEnabled と同じ向き(明示的にOFFへ倒した時だけ止まる)。
 */
export const KEY_OP_SOUND_ENABLED = 'nls_op_sound_enabled_v1';

/**
 * コメビュ別窓／OBS窓の大きさと位置(v0.1.1502)。
 * ★決め打ち 400x640 で開き直すたびに、OBS の配信レイアウト合わせがやり直しになるため覚える。
 * ★正規化と保存可否の判定は src/lib/comeviewWindowGeometry.js が正本(壊れた窓を作らない)。
 */
export const KEY_COMEVIEW_WINDOW_GEOMETRY = 'nls_comeview_window_geometry_v1';

/** @param {unknown} raw */
export function isOpSoundEnabled(raw) {
  return raw !== false; // 既定ON
}

/** @param {string} liveId lv123 */
export function commentsStorageKey(liveId) {
  const id = String(liveId || '').trim().toLowerCase();
  return `nls_comments_${id}`;
}

/**
 * v0.1.407: 配信ごとの「最後に取得した watch スナップショット」キャッシュキー。
 * popup/パネルを開き直した瞬間に前回値を即描画して「—／取得中…」フラッシュを消すため、
 * 取得成功時に書き、boot で読む（cached-first render）。
 * @param {string} liveId lv123
 */
export function watchSnapshotStorageKey(liveId) {
  const id = String(liveId || '').trim().toLowerCase();
  return `nls_watch_snapshot_${id}`;
}

/**
 * v0.1.725: サムネ取得カバレッジの軽量サマリ({thumbPct,total,withAvatar})。
 * popup が computeAcquisitionPercents の結果を書き、status.html が読んで「サムネ取得率○%」を出す
 * (星野ロミ yukkuriHealth 流の coverage 可視化)。snapshot を触らない最小経路。
 * @param {string} liveId lv123
 */
export function avatarCoverageStorageKey(liveId) {
  const id = String(liveId || '').trim().toLowerCase();
  return `nls_avatar_coverage_${id}`;
}

/** @param {string} liveId lv123 */
export function giftUsersStorageKey(liveId) {
  const id = String(liveId || '').trim().toLowerCase();
  return `nls_gift_users_${id}`;
}

/**
 * v0.1.1090: NDGR statistics 由来の「番組累計ギフトpt」(ndgrDecode.js#decodeStatistics の
 *   giftPoints・content-entry.js の officialGiftPointsNdgr)を、他ウィンドウ(venueBar.js の
 *   会場/standalone)が chrome.storage.onChanged で購読できるよう軽量に書き出すキー。
 *   個別ギフトイベントが一切来ない配信でも集計だけは取れることがある(既知のニコ生仕様ムラ)ため、
 *   giftDeltaFallback.js の帳簿(computeGiftDelta)がこの値を入力にする。
 * @param {string} liveId lv123
 */
export function officialGiftPointsAggregateStorageKey(liveId) {
  const id = String(liveId || '').trim().toLowerCase();
  return `nls_official_gift_points_${id}`;
}

/**
 * v0.1.456 レジューム: 配信ごとの「過去ログ巡回で前回到達した最古コメント vpos」を保存する
 * キー。「もう一度ためす」押下や自動リトライ時にこれを読んで crawlNdgrBackward の
 * resumeFromVpos に渡し、前回の続きから掘り始める（同じ区画の取り直し＝dedupe 弾きで
 * 増えない問題の解消）。reached_start（配信開始まで到達）で完了したらクリアする。
 * @param {string} liveId lv123
 */
export function backfillResumeStorageKey(liveId) {
  const id = String(liveId || '').trim().toLowerCase();
  return `nls_backfill_resume_${id}`;
}

/**
 * niconico の watch ページ DOM から掬った
 *   - 配信者参加イベントバナー
 *   - イベント累計／番組累計バルーン
 *   - 視聴者貢献度ランキング
 *   - リアルタイム5値（来場・コメ・予約・広告・ギフト）
 * を 1 オブジェクトでまとめて保存するキー。ライブ中は popup 表示の正本、
 * 終了後は HTML レポート / マーケ分析の文脈ブロックとして読まれる。
 *
 * @param {string} liveId lv123
 */
export function eventDomStorageKey(liveId) {
  const id = String(liveId || '').trim().toLowerCase();
  return `nls_event_dom_${id}`;
}

/**
 * v0.1.198: niconico ギフト sub-app 由来の「個別ギフト履歴 + 種類別集計」を保存。
 * iframe 内の Vue サブアプリ DOM をスキャンした結果（gift-history-list / total-dold-count-list）
 * を popup へ受け渡すための専用キー。
 *
 *   {
 *     liveId, capturedAt,
 *     history: GiftHistoryItem[],   // 60+ 件の個別ギフト
 *     totalCounts: TotalGiftCountItem[]  // 33 種類の集計
 *   }
 *
 * @param {string} liveId lv123
 */
export function giftSubAppHistoryStorageKey(liveId) {
  const id = String(liveId || '').trim().toLowerCase();
  return `nls_gift_subapp_history_${id}`;
}

/**
 * v0.1.531: 配信者プロフィール（nvapi ユーザー情報＋プロフィールページ解析）の統合結果を保存。
 * レポートのヘッダーカードに「プレミアム会員・フォロー/フォロワー・LV・配信開始日・
 * 累計配信日数・欲しいものリスト」等を反映するための専用キー。取得できた項目だけ入る。
 *
 *   {
 *     userId, nickname, avatarUrl, pageUrl, level, isPremium,
 *     followeeCount, followerCount, broadcastStartDate,
 *     cumulativeBroadcastDays, wishlistUrl, broadcastRequestEnabled, capturedAt
 *   }
 *
 * @param {string} liveId lv123
 */
export function broadcasterProfileStorageKey(liveId) {
  const id = String(liveId || '').trim().toLowerCase();
  return `nls_broadcaster_profile_${id}`;
}

/**
 * v0.1.534: 配信ごとの「数値IDコメンター × フォロー/フォロワー」スナップショット。
 * 背後巡回で取得できた分を随時更新し、マーケ分析の全量表・JSON 埋め込みの正本にする。
 *
 *   {
 *     liveId, capturedAt,
 *     totalNumericCommenters, withFollowData,
 *     rows: [{ userId, commentCount, nickname, followerCount?, followeeCount?, level?, isPremium?, followFetchedAt? }]
 *   }
 *
 * @param {string} liveId lv123
 */
export function commenterFollowLiveStorageKey(liveId) {
  const id = String(liveId || '').trim().toLowerCase();
  return `nls_commenter_follow_live_${id}`;
}

/**
 * 状態画面の「WEB共有の設定」(書き込みキー・閲覧トークン・送信先)。値: { ingestKey, viewToken, appOrigin }。
 * 状態画面(status-entry.js)とサイドパネルの送信担当(statusPublisherHost.js)が同じキーを読む=正本はここ1つ。
 */
export const KEY_STATUS_UPLOAD_CONFIG = 'nls_status_upload_config_v1';
/** 自動送信(WEBへ2分ごと)の明示同意。true のときだけ自動送信する(既定OFF)。 */
export const KEY_WEB_PUBLISH_OPT_IN = 'nls_web_publish_opt_in';
/**
 * ★v0.1.1731: スマホ版の利用者ごとの鍵(api/device.js が発行)。値: { deviceId, writeKey, viewToken, appOrigin }。
 *   共有キー(KEY_STATUS_UPLOAD_CONFIG)が無いときだけ使う。同意を外すとサーバーのデータごと消して、ここも消す。
 */
export const KEY_STATUS_DEVICE_CRED = 'nls_status_device_cred_v1';
/**
 * ★v0.1.1734: 「✍️ スマホからコメントする」(api/post.js が発行した投稿用の鍵)。値: { postKey, enabledAt }。
 *   あるときだけ送信担当がスマホのコメントを受け取りに行く(phonePostRelay.js)。OFF・同意を外す・URL を作り直すと消す。
 */
export const KEY_PHONE_POST = 'nls_phone_post_v1';

/**
 * ★v0.1.1823: 「👥 ファンにも公開」(配信者中継)。api/status.js?action=fan が出したファン用リンク。値: { fanToken, enabledAt }。
 *   あれば状態画面にファン用の URL を出す(押すたびにサーバーで寿命が延びる)。OFF・同意を外すと消す。
 */
export const KEY_FAN_LINK = 'nls_fan_link_v1';
