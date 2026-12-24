// @ts-nocheck — 任意の診断 JSON を歩く動的判定(statusMindmapModel.js と同系)
/**
 * status.html「🩹 いま気になる点と対処」解決カードを組み立てる純関数(2026-06-18・COUNCIL status-allinone)。
 *
 * 狙い: 「あらゆる不具合が直せる」は幻想。代わりに【直せる範囲=次に何をすればいいか迷わない状態】を作る。
 *   既存の診断値(fastDiag/popupDiag/livesData)を【既知パターン辞書】と照合し、
 *   症状→原因(推定)→次の一手 を重大度順のカードで返す。直せない原因は「status の外(ブラックボックス)」と正直に出す。
 *
 * 設計(SYNTHESIS):
 *   - 新規データ取得ゼロ・外部送信ゼロ・依存ゼロ(statusMindmapModel と同じ入力を使う薄いルール層)。
 *   - 辞書は【実コードで裏取りした症状だけ】(推測の症状を増やさない)。新症状は実データ確認後に1行足す。
 *   - 出力はプレーンな配列。描画は status-entry が行う。
 *
 * @typedef {{
 *   id: string, severity: 'bad'|'warn'|'info', symptom: string, cause: string,
 *   action: string, fixableHere: 'yes'|'partly'|'no'
 * }} ActionCard
 */

import { detectNumberInconsistencies } from './numberConsistency.js';

const SEV_RANK = { bad: 0, warn: 1, info: 2 };

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** 他サービスのタブの名前(重複なし・最大3つ) @param {Array<{ service?: string }>} tabs */
export function otherServiceNames(tabs) {
  const names = [];
  for (const t of tabs) {
    const n = OTHER_SERVICE_LABEL[String(t?.service || '')] || '';
    if (n && !names.includes(n)) names.push(n);
    if (names.length >= 3) break;
  }
  return names.length ? names.join('・') : 'ほかのサービス';
}

const OTHER_SERVICE_LABEL = Object.freeze({
  youtube: 'YouTube', twitch: 'Twitch', kick: 'Kick', whowatch: 'ふわっち', showroom: 'SHOWROOM',
  mixch: 'ミクチャ', twitcasting: 'ツイキャス', tiktok: 'TikTok', abema: 'ABEMA', instagram: 'Instagram',
});

/**
 * 既知パターン辞書から、現在の診断に該当する解決カードを重大度順に返す。
 * @param {{ livesData?: any[], fastDiag?: any, popupDiag?: any, reportPreview?: any, trendFindings?: any[], otherServiceTabs?: Array<{ service?: string }> }} data
 * @returns {ActionCard[]}
 */
export function buildStatusActions(data) {
  const livesData = Array.isArray(data?.livesData) ? data.livesData : [];
  const fast = data?.fastDiag?.content && typeof data.fastDiag.content === 'object'
    ? data.fastDiag.content : null;
  const gift = fast?.giftDiagnostics && typeof fast.giftDiagnostics === 'object'
    ? fast.giftDiagnostics : null;
  const obs = gift?.commentObservability || {};
  const popup = data?.popupDiag?.popup && typeof data.popupDiag.popup === 'object'
    ? data.popupDiag.popup : null;

  /** @type {ActionCard[]} */
  const cards = [];
  const add = (c) => cards.push(c);

  // --- content/popup で記録された実エラー(静かな失敗を status に集約) ---
  // content が consoleErrorProbe.recentErrors に【ノイズ除外済みの実エラー】を記録している。
  // status はこれを見ていなかった=深部の握り潰しが画面に出ない穴。ここで拾って最上位カードにする。
  const errProbe = fast?.consoleErrorProbe;
  const recentErrors = Array.isArray(errProbe?.recentErrors) ? errProbe.recentErrors : [];
  if (recentErrors.length) {
    const sample = recentErrors.slice(-3).map((e) => String(e?.message || e || '').slice(0, 80)).filter(Boolean);
    add({
      id: 'recorded-errors',
      severity: 'bad',
      symptom: `エラーが記録されています(直近 ${recentErrors.length} 件)`,
      cause: `拡張内部で実エラーが発生・記録されました${sample.length ? ': ' + sample.join(' / ') : ''}`,
      action: '下の「🤖 AI に貼る用テキスト」をコピーして AI に貼ると原因を特定できます。再現するなら watch タブを F5',
      fixableHere: 'partly'
    });
  }

  // --- 多タブ負荷(「1配信が安定してから複数タブが安全か」をユーザーに見せる) ---
  // ユーザー要望: 多タブで重い/固まる体験を、開く前に分かる「状態」にする。
  // 複数配信を同時記録 かつ (他タブDOM混入 or 大型配信の過去ログ取得中) = 実際に重くなる兆候。
  const recordingLives = livesData.filter((lv) => lv?.recording).length;
  const staleDom = Boolean(gift?.multiTabDiag?.staleDomBundleSuspected);
  const heavyBackfillRunning = Boolean(fast?.romiDebug?.backfill?.running) &&
    (num(fast?.romiDebug?.backfill?.rows) || 0) > 2000; // 大型配信の遡り取得中
  if (recordingLives >= 2 && (staleDom || heavyBackfillRunning)) {
    add({
      id: 'multitab-heavy',
      severity: 'warn',
      symptom: `多タブで重くなっています(${recordingLives} 配信を同時記録中)`,
      cause: heavyBackfillRunning
        ? '複数タブ同時記録に加え、大型配信の過去ログ取得(backfill)が走っていて負荷が高い'
        : '複数タブ同時記録で storage の読み書きが混雑し、status の表示や会場が重くなりやすい',
      action: '見ていない watch タブを閉じて1〜2配信に絞ると軽くなります。まず1配信が安定してから増やすのが安全です',
      fixableHere: 'yes'
    });
  }

  // --- 視聴中の配信なし(最優先で分かりやすい) ---
  //   2026-12-05: この画面の配信ごとの数字はニコ生の分だけ。ほかのサービス(TikTok など)のページを開いているときに
  //   「ニコ生 watch が開かれていない」と警告すると、記録できているのに壊れているように見えた(PC 実測)。
  const otherTabs = Array.isArray(data?.otherServiceTabs) ? data.otherServiceTabs : [];
  if (!livesData.length && otherTabs.length) {
    add({
      id: 'no-live-other-service',
      severity: 'info',
      symptom: `${otherServiceNames(otherTabs)}の配信を開いています`,
      cause: 'この画面の配信ごとの数字はニコ生の分だけです(ほかのサービスの記録には影響しません)',
      action: 'その配信の数字や記録は、配信ページの横の欄で見られます',
      fixableHere: 'no'
    });
  } else if (!livesData.length) {
    add({
      id: 'no-live',
      severity: 'warn',
      symptom: '視聴中の配信が見つかりません',
      cause: '記録する配信のページが開かれていない',
      action: '配信のページを開いてから、この画面に戻ってください',
      fixableHere: 'yes'
    });
  }

  // --- 取得率(配信ごと) ---
  //   v0.1.885: 放送中(endedAt 無し)の低%は『過去ログ追いつき中=正常な途中』なので🟡を出さない
  //   (statusFormat も同%を「⏳追いつき中(正常)」と表示=同じ事実に2表示で片方だけ🟡=自己矛盾だった)。
  //   ユーザー要望「取得率ローディングなしで全部グリーン」=取得中は警告にしない。本当に問題なのは
  //   【終了済み(endedAt あり)なのに低%=もう増えないのに取りこぼしたまま】=これだけ🟡で残す。
  for (const lv of livesData) {
    const pct = num(lv?.officialRatePct);
    if (pct == null) continue;
    if (lv?.endedAt && pct < 40) {
      add({
        id: `capture-low-${lv.liveId || ''}`,
        severity: 'warn',
        symptom: `終了した配信の取得率が低い(${pct}% / 配信 ${lv.liveId || ''})`,
        cause: '配信が終了したのに過去ログの取り込み(backfill)が途中で止まり、取りこぼしたままになっています',
        action: 'この配信タブを前面にして数分待つ → 改善しなければ watch タブを F5。記録自体(IndexedDB)は失われません',
        fixableHere: 'partly'
      });
      continue;
    }
    // v0.1.886: 放送中(endedAt 無し)の低%は通常『追いつき中=正常な途中』だが、本当に取り込みが
    //   止まった(最終取り込みから長く経っている)なら誠実に🟡で出す。判定は lastIngestAgoMs が
    //   【明示的に大きい】ときだけ=値が無い(undefined)配信は従来どおり追いつき中とみなして出さない
    //   (放送中の低%を一律に黄にしない=過去要望「取得中は全部グリーン」を壊さない)。別 id にして
    //   capture-low(終了配信)と混ざらないようにする。STALE_INGEST_MS は trend の stalled と同オーダ。
    const STALE_INGEST_MS = 180000; // 3分=NDGR/backfill が生きていれば必ず更新される間隔を大きく超える
    const ago = num(lv?.lastIngestAgoMs);
    if (!lv?.endedAt && pct < 100 && ago != null && ago >= STALE_INGEST_MS) {
      add({
        id: `capture-stalled-${lv.liveId || ''}`,
        severity: 'warn',
        symptom: `放送中なのに取り込みが止まっています(${pct}% / 最終取り込み ${Math.round(ago / 1000)}秒前 / 配信 ${lv.liveId || ''})`,
        cause: '放送中で過去ログ取得(backfill)が途中のはずなのに、しばらくコメントが取り込まれていません(SW 停止/ネットワーク断/タブ休眠の可能性)',
        action: 'この配信の watch タブを前面にして数十秒待つ → 戻らなければ watch タブを F5。記録自体(IndexedDB)は失われません',
        fixableHere: 'partly'
      });
    }
  }

  // --- userId 付き保存率(匿名主体=原理的に直せない) ---
  const uidPct = num(obs.savedCommentsUidStats?.withUidPercent);
  if (uidPct != null && uidPct < 50) {
    add({
      id: 'uid-low',
      severity: 'info',
      symptom: `コメントに userId が付く率が低い(${uidPct}%)`,
      cause: '匿名(184)主体の配信。匿名コメントは DOM にも識別子が無く、userId は NDGR にしか存在しない(仕様)',
      action: 'これは原理的な制約で異常ではありません。会場/応援レーンに匿名の人が出にくいのは仕様です',
      fixableHere: 'no'
    });
  }

  // --- 北極星レーン: state=ok だが空 ---
  //   v0.1.849: apiRows(Koken/Nicoad 無認証 API の実取得行数)も中身として数える。従来は
  //   count(DOM bundle長)/value/ndgrValue だけ見て、autoOpen 未発火配信で API 31行取れていても
  //   「貢献度ランキングが空」と誤報していた(statusFormat の v0.1.844 と同じバグの別ファイル版)。
  const lanes = gift?.['北極星レーン'];
  if (lanes && typeof lanes === 'object') {
    const emptyOk = Object.entries(lanes).filter(([, info]) => {
      if (!info || typeof info !== 'object') return false;
      const v = num(info.value), c = num(info.count), nd = num(info.ndgrValue), api = num(info.apiRows);
      return info.state === 'ok' && !(c > 0 || v > 0 || nd != null || api > 0);
    }).map(([name]) => name);
    if (emptyOk.length) {
      add({
        id: 'lane-empty',
        severity: 'warn',
        symptom: `公式値レーンが空(${emptyOk.join(' / ')})`,
        cause: '取得は ok だが中身が 0。描画/取得の詰まり、またはその配信に該当データが無い',
        action: 'popup を開き直す / watch タブを F5。それでも空ならその配信にギフト等が無いだけの可能性',
        fixableHere: 'partly'
      });
    }
  }

  // --- 北極星レーン(貢献度/広告ランキング)描画が途中で詰まる(popup診断) ---
  //   refreshAllNorthStarMirrorLanes は3秒間隔(embed_watch)で無ガード呼び出しされるため、
  //   started>completedは「複数tickが平行実行中でまだ最新が完走していない」健全な過渡状態でも
  //   恒常的に起こりうる(2026-07-16調査で判明)。lastRunAgoMsが直近(15秒未満)なら
  //   「実行中の可能性が高い」として様子見にし、それより古ければ本当に詰まっていると判定する。
  const ns = popup?.northStarRenderProbe;
  if (ns && typeof ns === 'object') {
    const started = num(ns.refreshAllStarted) || 0;
    const completed = num(ns.refreshAllCompleted) || 0;
    const lastRunAgoMs = num(ns.lastRunAgoMs);
    const likelyStillRunning = lastRunAgoMs != null && lastRunAgoMs < 15_000;
    if (started > 0 && completed === 0 && !likelyStillRunning) {
      add({
        id: 'northstar-stuck',
        severity: 'bad',
        symptom: '公式値ランキング(貢献度/広告)レーンの描画が途中で止まっている',
        cause: `描画ループが開始(${started})したのに完了(0)していない${ns.lastError ? ` / エラー: ${String(ns.lastError).slice(0, 60)}` : ''}`,
        action: '拡張を再読み込み(chrome://extensions でリロード) → watch タブを F5',
        fixableHere: 'partly'
      });
    }
  }

  // --- アバター取得が追いつかない ---
  const avatarMapSize = num(gift?.avatarNicknameMatchDiag?.avatarMapSize);
  const interceptTotal = num(gift?.avatarUidDiag?.interceptedUsersTotal);
  if (avatarMapSize != null && interceptTotal != null && interceptTotal >= 5 && avatarMapSize * 2 < interceptTotal) {
    add({
      id: 'avatar-lagging',
      severity: 'info',
      symptom: `アバター取得が追いついていない(${avatarMapSize}/${interceptTotal})`,
      cause: 'アバター画像の取得が観測ユーザー数に追いついていない(時間差)',
      action: 'しばらく待つと埋まることが多いです。急ぐなら watch タブを F5',
      fixableHere: 'partly'
    });
  }

  // --- NDGR 接続断(status の外=ブラックボックス) ---
  const ndgrConn = String(fast?.networkErrorProbe?.ndgrConnectStatus || '');
  if (ndgrConn && ndgrConn !== 'connected') {
    add({
      id: 'ndgr-disconnected',
      severity: 'bad',
      symptom: `コメント配信(NDGR)に接続できていない(${ndgrConn})`,
      cause: '通信断。回線・プロキシ・DNS など status からは特定できない要因の可能性(原因特定不可エリア)',
      action: 'watch タブを F5 → 直らなければ拡張リロード/ブラウザ再起動。これで直れば拡張の問題ではありません',
      fixableHere: 'no'
    });
  }

  // --- 多タブ DOM の名残（実害なし・誤解を生まない文言に・v0.1.834） ---
  // 実コード上、表示は現在 lv の単数 bundle のみ使用(northStarLaneReason は単数受領・lv 切替で
  // lastOfficialEventDomBundle=null 強制初期化)＝過去タブの履歴が残っても公式値レーンは混ざらない。
  // 旧文言「公式値レーンが混乱することがある」は事実誤認だったので訂正。正本=council/stale-dom-bundle-SYNTHESIS.md。
  if (gift?.multiTabDiag?.staleDomBundleSuspected) {
    add({
      id: 'stale-dom',
      severity: 'info',
      symptom: '過去に開いた配信の履歴が残っています',
      cause: '記録にも表示にも影響しません。今見ている配信のデータだけを使うので、過去タブの履歴が残っていても表示は混ざりません（古い履歴は数時間で自動的に消えます）',
      action: '気になる場合だけ、使っていないニコ生タブを閉じてください（閉じなくても問題ありません）',
      fixableHere: 'partly'
    });
  }

  // --- 数字の自己矛盾(診断が自分の出した数字どうしを照合)。v0.1.859 ---
  // 「同じ配信なのにユニーク127 vs コメントした人26」「本文188 vs 記録194」のような食い違いを、
  //   人が目で照合しなくても診断が自動で⚠に出す(self-verifying loop の核)。論理的に不可能/桁違いだけ。
  for (const f of detectNumberInconsistencies(data)) {
    add({
      id: `consistency-${f.id}`,
      severity: f.severity,
      symptom: `数字の食い違いを検知: ${f.message}`,
      cause: '同じ配信で互いに一致すべき数字がズレています。どちらかの集計が壊れている/意味が違う可能性があります(診断の自己照合)',
      action: 'この食い違いを開発者(Claude)に状態速報ごと共有してください。集計のどこがズレているかを実コードで特定して直します',
      fixableHere: 'no'
    });
  }

  // --- 時系列トレンド(スナップショットでは見えない劣化)。v0.1.862 ---
  // statusTrend.analyzeTrend が「記録が止まっている/取得率が下がり続けている」を時間変化で検知。
  //   呼び出し側(status-entry)が findings を作って渡す(純関数 advisor は storage を読まない)。
  const trendFindings = Array.isArray(data?.trendFindings) ? data.trendFindings : [];
  for (const f of trendFindings) {
    if (!f || typeof f !== 'object') continue;
    add({
      id: `trend-${f.id || 'x'}`,
      severity: f.severity === 'bad' ? 'bad' : 'warn',
      symptom: `時間変化で検知: ${String(f.message || '')}`,
      cause: '時間の経過でしか分からない劣化です(瞬間のスナップショットでは正常に見えます)',
      action: String(f.message || '').includes('F5')
        ? 'メッセージの手順(タブを前面・F5)をお試しください。記録(IndexedDB)は失われません'
        : 'タブを前面にして数分様子を見てください。続くようなら状態速報ごと開発者に共有してください',
      fixableHere: 'partly'
    });
  }

  cards.sort((a, b) => (SEV_RANK[a.severity] ?? 9) - (SEV_RANK[b.severity] ?? 9));
  return cards;
}
