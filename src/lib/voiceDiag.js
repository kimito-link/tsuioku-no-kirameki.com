import { judgeValueFreshness } from './anomalyVerdict.js';
import { canonicalLabel, fromAliveFailure } from './voiceFailureTaxonomy.js';

/**
 * ★v0.1.1328: この診断を「新鮮」とみなす上限。これを大きく超えたら化石値として数値を伏せる。
 *   judgeValueFreshness は 10分以上で level='bad'(化石値)を返す。
 *   読み上げ診断は3秒 min-gap で書かれるので、60秒あれば通常運用では十分に新しい。
 *
 * ★v0.1.1367: healthCells.js の VOICE_LIVE_JUDGE_WINDOW_MS(90秒・旧同名)と統合しないこと。
 *   こちらは judgeValueFreshness に渡す【基準値】で、化石値と出る実効境界は10分。
 *   向こうは live 固着判定を適用するか否かの【境界そのもの】(実効90秒)。名前が同じだっただけで別物。
 */
export const VOICE_DIAG_FRESH_MS = 60_000;

/**
 * 会場モード(comeview)の読み上げ発話キュー診断。リアルタイム性(「たまに遅れて出る」)の
 * 真因切り分け用の純観測値を組み立てる純関数群。記録/発話には一切触れない。
 *
 * 背景: voiceReadQueue.js は混雑時の速度ブースト/先読み深さ/stale drop まで実装済みで設計は良好だが、
 * 「たまに遅れる」が起きた瞬間に【キューが詰まっているのか・古い分を捨てているのか・合成が遅いのか】を
 * 観測できないと憶測でパラメータを触ることになる。そこで comeview が保持する _voiceDiag を状態速報へ
 * 集約し、F12 不要で AI 共有できるようにする(popup 診断ブリッジと同思想)。
 *
 * @typedef {{
 *   enabled: boolean,            // 読み上げ ON か
 *   queueNow: number,            // 現在の待機件数
 *   queueMax: number,            // セッション中の最大待機件数(詰まりのピーク)
 *   spokenTotal: number,         // 発話完了数
 *   staleDropTotal: number,      // 鮮度切れで捨てた件数(リアルタイム維持のための間引き)
 *   playbackTimeoutTotal: number,// 再生 watchdog 発火数(ended/error が来ず安全網で打ち切った=異常)
 *   silenceTotal: number,        // 0.1.2123: コメント到着中に無音が続いた回数
 *   silenceMaxMs: number,        // 同上: 最長無音ms
 *   silenceRecoveryTotal: number,// 同上: 自動で立て直した回数
 *   silenceRecoveryLastReason: string, // 同上: 直近の立て直し理由
 *   silenceRecoveryReasons: Record<string, number>, // 同上: 理由別の回数
 *   silenceLastDropReasons: Record<string, number>, // 同上: 直前までのdrop理由内訳
 *   lastSpokenBase: number,      // 最後に発話した時刻(epoch ms・0=未発話)
 *   lastSynthMs: number,         // 直近の合成所要 ms(-1=未計測)
 *   pipelineLimit: number,       // 能力に応じた合成の同時数上限
 *   pipelineBlockedUntil: number, // 完了不明依頼を重ねない期限
 *   lastDepth: number,           // 直近の先読み深さ
 *   lastSpeedBoost: number,      // 直近の速度ブースト
 *   lastPhase: string,           // v0.1.895: drainVoiceQueue が最後に到達したフェーズ(固着位置の計器)
 *   lastPhaseAt: number,         // v0.1.895: lastPhase に到達した時刻(epoch ms・0=未到達)
 *   lastE2eMs: number,           // v0.1.1088: 直近1件の「到着→発声」体感遅延ms(-1=未計測)
 *   e2eAvgMs: number,            // v0.1.1088: 体感遅延のEMA平均ms(-1=未計測)
 *   mergeTotal: number,          // v0.1.1088: mergeRepeatedVoiceItem で吸収した累計(同文統合の実効計器)
 *   serviceTimeEmaMs: number,    // 2026-07-24計器(段階0=shadow): 1件あたり処理時間の実測EMA(-1=未計測)
 *   effectiveQueueMax: number,   // 2026-07-24計器: そこから算出した実効上限(表示のみ・未適用)
 *   rateClampTotal: number,      // 2026-07-24計器: playbackRateが上限1.35で飽和した累計回数
 *   voicedRatio: number,         // 2026-07-24計器: spokenTotal/(spokenTotal+staleDropTotal)(-1=未計測)
 *   synthWaitEmaMs: number,      // 2026-07-28計器: 合成待ち時間のEMA(-1=未計測。coldsynth判定の核心)
 *   playPrepEmaMs: number,       // 2026-07-28計器: 再生準備待ち(blob化〜'playing')のEMA(-1=未計測)
 *   playbackEmaMs: number,       // 2026-07-28計器: 実再生時間のEMA(-1=未計測)
 *   expectedPlayEmaMs: number,   // 2026-07-28計器: WAV申告再生時間のEMA(-1=未計測。仮説Aの物差し)
 *   arrivalPerMin: number,       // 2026-07-28計器: 需要(コメント到着レート・件/分・-1=未計測)
 *   voicedRecentRatio: number,   // 2026-07-28計器: 直近voiced率EMA(累計voicedRatioの世代錯誤を補う)
 *   lastSustainedBoost: number,  // v0.1.1222計器: 持続過負荷(pressure由来)で上乗せした速度(0=未適用)
 *   lastBacklogBoost: number,    // v0.1.1797計器: 順番待ちが伸びて上乗せした速度(0=未適用)
 *   lastPaceFloor: number,       // v0.1.1797計器: 追いついた後も保つ早口の床(声の長さ÷届く間隔−1)
 *   queueMaxByChars: number,     // v0.1.1800計器: 待ち件の文字数から見積もった件数の上限(0=まだ)
 *   sustainedBoostTotal: number, // v0.1.1222計器: キュー長では出せない速度を実際に足した累計件数
 *   synthFailReasons: Record<string, number>, // v0.1.1224計器: 合成失敗の理由別内訳(原因を名指しする)
 *   dropCountGateTotal: number,  // 2026-07-28計器: 件数ゲート最古dropの累計(3分別のうちの1つ)
 *   dropHeadStaleTotal: number,  // 2026-07-28計器: 先頭itemの単体stale破棄の累計
 *   dropSweepStaleTotal: number, // 2026-07-28計器: 全stale時の先頭群破棄の累計
 *   lightSpokenTotal: number,  // 2026-11-03計器: VOICEVOX が追いつかず軽い声(Windows の声)で読んだ件数
 *   lightVoiceActive: boolean, // 2026-11-03計器: 今、軽い声で読んでいるか
 *   lightVoiceBlocked?: boolean,     // 2026-11-09: PC の声が Chrome に止められている(クリック待ち)
 *   engineMissingLight: boolean,     // 2026-12-05計器: VOICEVOX が見つからないので PC の声で読んでいるか
 *   engineMissingLightTotal: number, // 2026-12-05計器: VOICEVOX が見つからず PC の声に切り替えた回数
 *   engineMissingRecoverTotal: number, // 2026-12-05計器: PC の声の間に VOICEVOX がつながって戻った回数
 *   engineMissingDropTotal: number,  // 2026-12-05計器: VOICEVOX が無く PC の声も鳴らせず捨てた件数
 *   voicevoxGuideShownTotal: number, // 2026-12-16計器: VOICEVOX への案内(voicevoxGuide.js)を出した回数
 *   voicevoxGuideLinkClickTotal: number, // 同上: 「VOICEVOX を入れる」のリンクを押した回数
 *   voicevoxGuideDismissTotal: number, // 同上: 案内を閉じた回数
 *   voicevoxGuideRecoverTotal: number, // 同上: 案内を出した後に VOICEVOX に戻って案内が消えた回数
 *   synthNullTotal: number,      // 2026-08-01計器: 合成がnullで返り読まれずに消えた累計
 *   synthNullNearTimeout: number,// 同上のうち時間切れ(8000ms上限付近)由来の件数
 *   audioBlockedTotal: number,   // v0.1.1327計器: ブラウザの自動再生ブロック(NotAllowedError)で鳴らせなかった累計
 *   lastEnableFailReason: string,// v0.1.1331計器: 読み上げONに失敗した理由(timeout/refused/http-error/no-fetch)
 *   enableFailTotal: number,     // v0.1.1331計器: 読み上げONに失敗した累計回数
 *   liveId?: string,             // v0.1.1723: 書き手の面がどの配信を開いていたか(単一グローバルキーの居残り判定用・snapshot 時に付与)
 *   upstreamEmaMs: number,       // 2026-10-22計器(P1): 受信(capturedAt)→キュー投入のEMA(-1=未計測)
 *   lastUpstreamMs: number,      // 同上の直近1件
 *   queueWaitEmaMs: number,      // 2026-10-22計器: キュー投入→取り出しのEMA(順番待ち)
 *   engineWaitEmaMs: number,     // 2026-10-22計器: 前の合成が終わるまでエンジン内で待たされた推定EMA
 *   audioQueryEmaMs: number,     // 2026-10-22計器: audio_query の所要EMA
 *   synthesisEmaMs: number,      // 2026-10-22計器: synthesis の所要EMA(エンジン待ちを除く)
 *   warmSynthEmaMs: number,      // 2026-10-22計器: 2回目以降の声の合成所要EMA(エンジン待ちを除く)
 *   coldSynthTotal: number,      // 2026-10-22計器: 初めて使う声(styleId)の合成件数
 *   coldSynthMaxMs: number,      // 同上の最大所要ms(モデル初回読み込みの疑いを数字で確かめる)
 *   lastColdSynthMs: number,     // 同上の直近1件
 *   speakerInitTotal: number,    // 2026-10-26計器: 合成の前に声を読み込んだ件数(voiceWarmup)
 *   speakerInitMaxMs: number,    // 同上の最大所要ms(初めての声の読み込みにかかった時間)
 *   voiceBorrowTotal: number,    // v0.1.1772計器: 温まっていない声の代わりに温まった声で読んだ件数
 *   e2eSampleTotal: number,      // v0.1.1774計器: 声が出るまでを測った件数(試験の回ごとの平均用)
 *   e2eSumMsTotal: number,       // 同上の合計ms
 *   e2eMaxMs: number,            // 同上の最大ms
 *   bgInitTotal: number,         // v0.1.1777計器: 合成の合間に裏で声を読み込んだ件数
 *   bgInitMaxMs: number,         // 同上の最長ms
 *   bgInitYieldTotal: number,    // もう片方のページが使用中で裏の読み込みを見送った回数(v0.1.1781)
 *   readerYieldTotal: number,    // 同じ配信をもう片方のページが読んでいるので読まなかったコメント数(v0.1.1794)
 *   venuePollReadSkipTotal: number, // v0.1.2212: テールが直接届いていたので会場の0.8秒読みを省いた回数(低スペック対策の効き目)
 *   ngMutedTotal: number,        // v0.1.1812: コメビュで NG にした人なので読まなかったコメント数(会場)
 *   busySkipTotal: number,       // v0.1.1861: 混雑(待ち2件以上)で大事でないので読まなかったコメント数(吹き出しだけ)
 *   busyImportantTotal: number,  // v0.1.1861: 混雑中でも大事なもの(ギフト・広告・配信者・初コメ)として読む列に入れた数
 *   clipHitTotal: number,        // 0.1.2114: 覚えた声(voiceClipCache)で合成せずに鳴らす準備をした件数
 *   clipBusyKeepTotal: number,   // 同上: 混雑中でも覚えた声があるので読んだ件数
 *   clipStoreTotal: number,      // 同上: 声を覚えた件数
 *   clipKeys: number,            // 同上: 今覚えている文の数(直近値)
 *   clipBytes: number,           // 同上: 今覚えている声のバイト数(直近値)
 *   chorusJoinTotal: number,     // 0.1.2114: 合唱(voiceChorus.js)に加わった件数
 *   chorusPlayTotal: number,     // 同上: 声を重ねて鳴らした回数
 *   chorusOverlayTotal: number,  // 同上: 重ねた声の数
 *   chorusLearnTotal: number,    // 同上: 空いている時に作っておいた声の数
 *   chorusNoVoiceTotal: number,  // 0.1.2117: 主役が鳴った時、仲間はいたが重ねる声が1つも無かった回数
 *   chorusCrowdTotal: number,    // 0.1.2116: 仲間の声の代わりに、同じ言葉を前に言った別の声で埋めた数
 *   busyScoreKeepTotal: number,  // 0.1.2114: 混雑中に「質問」「まだ読まれていない人」の点で読んだ件数
 *   lightProbeTotal: number,     // 0.1.2115: 軽い声の間に VOICEVOX を確かめた回数
 *   lightProbeFastTotal: number, // 同上: 3秒未満だった回数(5回続くと VOICEVOX に戻る)
 *   lightProbeLastMs: number,    // 同上: 直近の確かめの ms(失敗 -1)
 *   lightProbeBusySkipTotal: number, // 同上: ほかの合成が終わらず確かめられなかった回数
 *   voiceOverloadRetryTotal: number, // 0.1.2115: 混雑のまま2分経って VOICEVOX を一度試した回数
 *   voicevoxFeedPausedTotal: number, // v0.1.2213: 混雑中で PC の声が読める間、実コメントを VOICEVOX に頼まなかった回数
 *   refreshVoicedTotal: number,  // v0.1.1804計器: コメビュの整合リフレッシュで初めて出たので読みに回したコメント数
 *   backlogSkipTotal: number,    // v0.1.1805計器: コメビュで開く前の古いコメント(後からまとめて届いた分)を読まずに外した数
 *   bigBatchTotal: number,       // v0.1.1804計器: コメビュで一度に10件以上が読む列へ来た回数
 *   lastBigBatch: ({ at: number, size: number, noLess: number, seenBefore: number, oldestAgeMs: number, newestAgeMs: number } | null), // 同上の直近1回の中身
 *   streamTotal: number,         // 2026-10-26計器: 少しずつ受け取って読んだ件数(voiceStream)
 *   warmSynthSamples: number,    // 2026-10-26計器: warmSynthEmaMs に入れた件数(弱い PC の判定はこれが5件から)
 *   contendedSynthTotal: number, // 2026-10-26計器: 別の声の準備と重なって速さの物差しから外した件数
 *   warmSynthRtfPermille: number, // 2026-10-26計器: 合成時間÷声の長さ(×1000)のEMA。弱い PC の判定はこれで見る
 *   warmRtfSamples: number,      // 同上に入れた件数
 *   playCheckedTotal: number,    // 2026-10-26計器(voicePlaybackQuality.js): 聞こえ方を数えた再生の件数
 *   playCutShortTotal: number,   // 同上: 途中で切れた(鳴った時間が声の長さより短い・届いた分だけ読んだ)
 *   playStallTotal: number,      // 同上: 丸ごと再生が声の長さより明らかに長くかかった(つっかえ)
 *   streamUnderrunTotal: number, // 同上: 少しずつ鳴らす途中で無音が挟まった件数
 *   streamUnderrunMaxMs: number, // 同上の最長の無音
 *   playErrorAfterStartTotal: number, // 同上: 鳴り始めた後に再生エラー
 *   clipItemTotal: number,       // 同上: 音割れ(最大振幅が天井)
 *   quietItemTotal: number,      // 同上: 小さすぎ(音量設定の狙いの6割未満)
 *   streamGainDropTotal: number, // 同上: 1文の途中で倍率を下げた(声が急に小さくなった)
 *   outPeakEmaPermille: number,  // 同上: 鳴らした最大振幅のEMA(×1000)
 *   outRmsDbMin: number,         // 同上: 声ごとの大きさ(RMS dBFS)の最小(未計測 999)
 *   outRmsDbMax: number,         // 同上の最大(未計測 -999)
 *   lastOutRmsDb: number,        // 同上の直近
 *   lastPlayIssue: string,       // 同上: 直近の問題(cut/stall/gap/clip/quiet/drop/partial)
 *   venueGate: string,           // 2026-10-26計器: 会場の読み上げが鳴らない理由(panel-closed/no-input/ok)
 *   streamFirstAudioEmaMs: number, // 同上の「最初の声が届くまで」のEMA
 *   lagVerdict: string,          // 2026-07-28計器: 体感遅延の真因判定トークン(印字専用・挙動に不使用)
 *   diagBornAt: number           // 2026-07-28計器: この診断stateが生まれた時刻(epoch ms・世代識別用)
 * }} VoiceDiagState
 */

import { formatVoiceSynthFailureLine } from './voiceSynthFailure.js';
import { formatVoiceStageBreakdown } from './voiceStageTiming.js';
import { formatVoicePlaybackQuality } from './voicePlaybackQuality.js';
import {
  adviseVoiceSynthFailure,
  formatVoiceSynthFailureReasonLine
} from './voiceSynthFailureReason.js';

/** @typedef {{ at: number, size: number, noLess: number, seenBefore: number, oldestAgeMs: number, newestAgeMs: number }} VoiceBigBatch */

/** 初期 voice 診断 state。 */
export function makeInitialVoiceDiag() {
  return {
    enabled: false,
    queueNow: 0,
    queueMax: 0,
    spokenTotal: 0,
    staleDropTotal: 0,
    playbackTimeoutTotal: 0,
    silenceTotal: 0,
    silenceMaxMs: 0,
    silenceRecoveryTotal: 0,
    silenceRecoveryLastReason: '',
    silenceRecoveryReasons: {},
    silenceLastDropReasons: {},
    lastSpokenBase: 0,
    lastSynthMs: -1,
    lastDepth: 0,
    pipelineLimit: 1,
    pipelineBlockedUntil: 0,
    lastSpeedBoost: 0,
    lastPhase: '',
    lastPhaseAt: 0,
    lastE2eMs: -1,
    e2eAvgMs: -1,
    mergeTotal: 0,
    serviceTimeEmaMs: -1,
    effectiveQueueMax: 8,
    rateClampTotal: 0,
    voicedRatio: -1,
    synthWaitEmaMs: -1,
    playPrepEmaMs: -1,
    playbackEmaMs: -1,
    expectedPlayEmaMs: -1,
    arrivalPerMin: -1,
    voicedRecentRatio: -1,
    lastSustainedBoost: 0,
    lastBacklogBoost: 0,
    lastPaceFloor: 0,
    queueMaxByChars: 0,
    sustainedBoostTotal: 0,
    synthFailReasons: {},
    dropCountGateTotal: 0,
    dropHeadStaleTotal: 0,
    dropSweepStaleTotal: 0,
    lightSpokenTotal: 0,
    lightVoiceActive: false,
    engineMissingLight: false,
    engineMissingLightTotal: 0,
    engineMissingRecoverTotal: 0,
    engineMissingDropTotal: 0,
    voicevoxGuideShownTotal: 0,
    voicevoxGuideLinkClickTotal: 0,
    voicevoxGuideDismissTotal: 0,
    voicevoxGuideRecoverTotal: 0,
    // v0.1.1213: 合成が null で返って消えた件(時間切れ内訳つき)。
    synthNullTotal: 0,
    synthNullNearTimeout: 0,
    // v0.1.1327: 自動再生ブロックで鳴らせなかった件。「読み上げONなのに無音」の切り分け用
    //   (合成は成功しているのに音が出ない=ブラウザ側の制約、という状態を名指しする)。
    audioBlockedTotal: 0,
    // v0.1.1331: 「押しても一瞬で戻る」の理由。画面にしか出していなかったため
    //   ユーザー報告に理由が乗らず、原因特定ができなかった反省から計器へ載せる。
    lastEnableFailReason: '',
    enableFailTotal: 0,
    // 2026-10-22計器(P1・voiceStageTiming.js): 遅れを段階ごとに分ける(-1=未計測)。
    upstreamEmaMs: -1,
    lastUpstreamMs: -1,
    queueWaitEmaMs: -1,
    engineWaitEmaMs: -1,
    audioQueryEmaMs: -1,
    synthesisEmaMs: -1,
    warmSynthEmaMs: -1,
    coldSynthTotal: 0,
    coldSynthMaxMs: 0,
    lastColdSynthMs: -1,
    speakerInitTotal: 0,
    speakerInitMaxMs: 0,
    voiceBorrowTotal: 0,
    e2eSampleTotal: 0,
    e2eSumMsTotal: 0,
    e2eMaxMs: 0,
    bgInitTotal: 0,
    bgInitMaxMs: 0,
    bgInitYieldTotal: 0,
    readerYieldTotal: 0,
    venuePollReadSkipTotal: 0,
    ngMutedTotal: 0,
    busySkipTotal: 0,
    busyImportantTotal: 0,
    clipHitTotal: 0,
    clipBusyKeepTotal: 0,
    clipStoreTotal: 0,
    clipKeys: 0,
    clipBytes: 0,
    chorusJoinTotal: 0,
    chorusPlayTotal: 0,
    chorusOverlayTotal: 0,
    chorusLearnTotal: 0,
    chorusCrowdTotal: 0,
    chorusNoVoiceTotal: 0,
    busyScoreKeepTotal: 0,
    lightProbeTotal: 0,
    lightProbeFastTotal: 0,
    lightProbeLastMs: -1,
    lightProbeBusySkipTotal: 0,
    voiceOverloadRetryTotal: 0,
    voicevoxFeedPausedTotal: 0,
    refreshVoicedTotal: 0,
    backlogSkipTotal: 0,
    bigBatchTotal: 0,
    lastBigBatch: /** @type {VoiceBigBatch | null} */ (null),
    streamTotal: 0,
    streamFirstAudioEmaMs: -1,
    warmSynthSamples: 0,
    contendedSynthTotal: 0,
    warmSynthRtfPermille: -1,
    warmRtfSamples: 0,
    playCheckedTotal: 0,
    playCutShortTotal: 0,
    playStallTotal: 0,
    streamUnderrunTotal: 0,
    streamUnderrunMaxMs: 0,
    playErrorAfterStartTotal: 0,
    clipItemTotal: 0,
    quietItemTotal: 0,
    streamGainDropTotal: 0,
    outPeakEmaPermille: -1,
    outRmsDbMin: 999,
    outRmsDbMax: -999,
    lastOutRmsDb: 0,
    lastPlayIssue: '',
    venueGate: '',
    lagVerdict: '',
    diagBornAt: 0
  };
}

/**
 * 配信が変わっても引き継ぐ計器(このPC・このエンジンの性質)。これ以外は配信ごとに数え直す。
 *   声づくりの速さ(warm/cold/RTF)は isWeakVoicePc・件数上限・GPU 案内が使うので捨てない。
 */
export const VOICE_DIAG_KEEP_ACROSS_LIVES = Object.freeze([
  'enabled', 'lastEnableFailReason', 'enableFailTotal',
  'serviceTimeEmaMs', 'effectiveQueueMax', 'synthWaitEmaMs', 'playPrepEmaMs', 'playbackEmaMs', 'expectedPlayEmaMs',
  'engineWaitEmaMs', 'audioQueryEmaMs', 'synthesisEmaMs', 'warmSynthEmaMs', 'warmSynthSamples',
  'warmSynthRtfPermille', 'warmRtfSamples', 'coldSynthTotal', 'coldSynthMaxMs', 'lastColdSynthMs',
  'speakerInitTotal', 'speakerInitMaxMs', 'voiceBorrowTotal', 'bgInitTotal', 'bgInitMaxMs', 'bgInitYieldTotal',
  'streamTotal', 'streamFirstAudioEmaMs', 'contendedSynthTotal',
  'outPeakEmaPermille', 'outRmsDbMin', 'outRmsDbMax', 'lastOutRmsDb', 'venueGate'
]);

/**
 * 2026-10-28: 配信が変わったら、配信ごとの計器(読めた数・飛ばした数・遅れ・届いた件/分 など)を数え直す。
 *   コメビュは1つの窓で配信を追いかけるため、前の配信の分が新しい配信の liveId 付きで書かれていた(§12.7 の嘘)。
 *   その場で書き換える(呼び出し側が同じオブジェクトを持ち続けるため)。
 * @param {Record<string, any>} diag
 * @param {number} nowMs
 */
export function resetVoiceDiagForNewLive(diag, nowMs) {
  if (!diag || typeof diag !== 'object') return;
  const base = /** @type {Record<string, any>} */ (makeInitialVoiceDiag());
  const keep = new Set(VOICE_DIAG_KEEP_ACROSS_LIVES);
  for (const key of Object.keys(diag)) {
    if (keep.has(key)) continue;
    if (Object.prototype.hasOwnProperty.call(base, key)) {
      const v = base[key];
      diag[key] = v && typeof v === 'object' ? { ...v } : v;
    } else if (typeof diag[key] === 'number') {
      diag[key] = 0; // 初期 state に無い数え(voiceEnqueuedTotal 等)も数え直す
    }
  }
  diag.diagBornAt = Number(nowMs) || 0;
}

/**
 * storage 書き込み用の軽量スナップショット(ago は読み手側で算出するため base を渡す)。
 * @param {Partial<VoiceDiagState>|null|undefined} diag
 * @param {number} [nowMs]
 * @param {unknown} [liveId] v0.1.1723: 書き手の面が今開いている配信。nls_voice_diag_v1 は単一グローバル
 *   キーで、閉じた/別配信の面が最後に書いた値が居残るため、読み手が isGiftEffectDiagForOpenLive で照合する。
 * @returns {VoiceDiagState & { capturedAt: number, source: string, liveId: string }}
 */
export function buildVoiceDiagSnapshot(diag, nowMs, liveId) {
  const base = makeInitialVoiceDiag();
  const d = /** @type {any} */ (diag && typeof diag === 'object' ? diag : {});
  /** @param {unknown} x @param {number} fallback @returns {number} */
  const num = (x, fallback) => {
    const n = Number(x);
    return Number.isFinite(n) ? n : fallback;
  };
  const now = Number.isFinite(Number(nowMs)) ? Number(nowMs) : 0;
  return {
    enabled: !!d.enabled,
    queueNow: num(d.queueNow, base.queueNow),
    queueMax: num(d.queueMax, base.queueMax),
    spokenTotal: num(d.spokenTotal, base.spokenTotal),
    staleDropTotal: num(d.staleDropTotal, base.staleDropTotal),
    playbackTimeoutTotal: num(d.playbackTimeoutTotal, base.playbackTimeoutTotal),
    silenceTotal: num(d.silenceTotal, base.silenceTotal),
    silenceMaxMs: num(d.silenceMaxMs, base.silenceMaxMs),
    silenceRecoveryTotal: num(d.silenceRecoveryTotal, base.silenceRecoveryTotal),
    silenceRecoveryLastReason: String(d.silenceRecoveryLastReason || base.silenceRecoveryLastReason),
    silenceRecoveryReasons:
      d.silenceRecoveryReasons && typeof d.silenceRecoveryReasons === 'object' && !Array.isArray(d.silenceRecoveryReasons)
        ? { ...d.silenceRecoveryReasons }
        : base.silenceRecoveryReasons,
    silenceLastDropReasons:
      d.silenceLastDropReasons && typeof d.silenceLastDropReasons === 'object' && !Array.isArray(d.silenceLastDropReasons)
        ? { ...d.silenceLastDropReasons }
        : base.silenceLastDropReasons,
    lastSpokenBase: num(d.lastSpokenBase, base.lastSpokenBase),
    lastSynthMs: num(d.lastSynthMs, base.lastSynthMs),
    lastDepth: num(d.lastDepth, base.lastDepth),
    pipelineLimit: num(d.pipelineLimit, base.pipelineLimit),
    pipelineBlockedUntil: num(d.pipelineBlockedUntil, base.pipelineBlockedUntil),
    lastSpeedBoost: num(d.lastSpeedBoost, base.lastSpeedBoost),
    lastPhase: String(d.lastPhase || base.lastPhase),
    lastPhaseAt: num(d.lastPhaseAt, base.lastPhaseAt),
    lastE2eMs: num(d.lastE2eMs, base.lastE2eMs),
    e2eAvgMs: num(d.e2eAvgMs, base.e2eAvgMs),
    mergeTotal: num(d.mergeTotal, base.mergeTotal),
    serviceTimeEmaMs: num(d.serviceTimeEmaMs, base.serviceTimeEmaMs),
    effectiveQueueMax: num(d.effectiveQueueMax, base.effectiveQueueMax),
    rateClampTotal: num(d.rateClampTotal, base.rateClampTotal),
    voicedRatio: num(d.voicedRatio, base.voicedRatio),
    synthWaitEmaMs: num(d.synthWaitEmaMs, base.synthWaitEmaMs),
    playPrepEmaMs: num(d.playPrepEmaMs, base.playPrepEmaMs),
    playbackEmaMs: num(d.playbackEmaMs, base.playbackEmaMs),
    expectedPlayEmaMs: num(d.expectedPlayEmaMs, base.expectedPlayEmaMs),
    synthFailReasons:
      d.synthFailReasons && typeof d.synthFailReasons === 'object' && !Array.isArray(d.synthFailReasons)
        ? { ...d.synthFailReasons }
        : base.synthFailReasons,
    lastSustainedBoost: num(d.lastSustainedBoost, base.lastSustainedBoost),
    lastBacklogBoost: num(d.lastBacklogBoost, base.lastBacklogBoost),
    lastPaceFloor: num(d.lastPaceFloor, base.lastPaceFloor),
    queueMaxByChars: num(d.queueMaxByChars, base.queueMaxByChars),
    sustainedBoostTotal: num(d.sustainedBoostTotal, base.sustainedBoostTotal),
    arrivalPerMin: num(d.arrivalPerMin, base.arrivalPerMin),
    voicedRecentRatio: num(d.voicedRecentRatio, base.voicedRecentRatio),
    synthNullTotal: num(d.synthNullTotal, base.synthNullTotal),
    synthNullNearTimeout: num(d.synthNullNearTimeout, base.synthNullNearTimeout),
    audioBlockedTotal: num(d.audioBlockedTotal, base.audioBlockedTotal),
    lastEnableFailReason: String(d.lastEnableFailReason || base.lastEnableFailReason),
    enableFailTotal: num(d.enableFailTotal, base.enableFailTotal),
    dropCountGateTotal: num(d.dropCountGateTotal, base.dropCountGateTotal),
    dropHeadStaleTotal: num(d.dropHeadStaleTotal, base.dropHeadStaleTotal),
    dropSweepStaleTotal: num(d.dropSweepStaleTotal, base.dropSweepStaleTotal),
    lightSpokenTotal: num(d.lightSpokenTotal, base.lightSpokenTotal),
    lightVoiceActive: d.lightVoiceActive === true,
    engineMissingLight: d.engineMissingLight === true,
    engineMissingLightTotal: num(d.engineMissingLightTotal, base.engineMissingLightTotal),
    engineMissingRecoverTotal: num(d.engineMissingRecoverTotal, base.engineMissingRecoverTotal),
    engineMissingDropTotal: num(d.engineMissingDropTotal, base.engineMissingDropTotal),
    voicevoxGuideShownTotal: num(d.voicevoxGuideShownTotal, base.voicevoxGuideShownTotal),
    voicevoxGuideLinkClickTotal: num(d.voicevoxGuideLinkClickTotal, base.voicevoxGuideLinkClickTotal),
    voicevoxGuideDismissTotal: num(d.voicevoxGuideDismissTotal, base.voicevoxGuideDismissTotal),
    voicevoxGuideRecoverTotal: num(d.voicevoxGuideRecoverTotal, base.voicevoxGuideRecoverTotal),
    upstreamEmaMs: num(d.upstreamEmaMs, base.upstreamEmaMs),
    lastUpstreamMs: num(d.lastUpstreamMs, base.lastUpstreamMs),
    queueWaitEmaMs: num(d.queueWaitEmaMs, base.queueWaitEmaMs),
    engineWaitEmaMs: num(d.engineWaitEmaMs, base.engineWaitEmaMs),
    audioQueryEmaMs: num(d.audioQueryEmaMs, base.audioQueryEmaMs),
    synthesisEmaMs: num(d.synthesisEmaMs, base.synthesisEmaMs),
    warmSynthEmaMs: num(d.warmSynthEmaMs, base.warmSynthEmaMs),
    coldSynthTotal: num(d.coldSynthTotal, base.coldSynthTotal),
    coldSynthMaxMs: num(d.coldSynthMaxMs, base.coldSynthMaxMs),
    lastColdSynthMs: num(d.lastColdSynthMs, base.lastColdSynthMs),
    speakerInitTotal: num(d.speakerInitTotal, base.speakerInitTotal),
    speakerInitMaxMs: num(d.speakerInitMaxMs, base.speakerInitMaxMs),
    voiceBorrowTotal: num(d.voiceBorrowTotal, base.voiceBorrowTotal),
    e2eSampleTotal: num(d.e2eSampleTotal, base.e2eSampleTotal),
    e2eSumMsTotal: num(d.e2eSumMsTotal, base.e2eSumMsTotal),
    e2eMaxMs: num(d.e2eMaxMs, base.e2eMaxMs),
    bgInitTotal: num(d.bgInitTotal, base.bgInitTotal),
    bgInitMaxMs: num(d.bgInitMaxMs, base.bgInitMaxMs),
    bgInitYieldTotal: num(d.bgInitYieldTotal, base.bgInitYieldTotal),
    readerYieldTotal: num(d.readerYieldTotal, base.readerYieldTotal),
    venuePollReadSkipTotal: num(d.venuePollReadSkipTotal, base.venuePollReadSkipTotal),
    ngMutedTotal: num(d.ngMutedTotal, base.ngMutedTotal),
    busySkipTotal: num(d.busySkipTotal, base.busySkipTotal),
    busyImportantTotal: num(d.busyImportantTotal, base.busyImportantTotal),
    clipHitTotal: num(d.clipHitTotal, base.clipHitTotal),
    clipBusyKeepTotal: num(d.clipBusyKeepTotal, base.clipBusyKeepTotal),
    clipStoreTotal: num(d.clipStoreTotal, base.clipStoreTotal),
    clipKeys: num(d.clipKeys, base.clipKeys),
    clipBytes: num(d.clipBytes, base.clipBytes),
    chorusJoinTotal: num(d.chorusJoinTotal, base.chorusJoinTotal),
    chorusPlayTotal: num(d.chorusPlayTotal, base.chorusPlayTotal),
    chorusOverlayTotal: num(d.chorusOverlayTotal, base.chorusOverlayTotal),
    chorusLearnTotal: num(d.chorusLearnTotal, base.chorusLearnTotal),
    chorusCrowdTotal: num(d.chorusCrowdTotal, base.chorusCrowdTotal),
    chorusNoVoiceTotal: num(d.chorusNoVoiceTotal, base.chorusNoVoiceTotal),
    busyScoreKeepTotal: num(d.busyScoreKeepTotal, base.busyScoreKeepTotal),
    lightProbeTotal: num(d.lightProbeTotal, base.lightProbeTotal),
    lightProbeFastTotal: num(d.lightProbeFastTotal, base.lightProbeFastTotal),
    lightProbeLastMs: num(d.lightProbeLastMs, base.lightProbeLastMs),
    lightProbeBusySkipTotal: num(d.lightProbeBusySkipTotal, base.lightProbeBusySkipTotal),
    voiceOverloadRetryTotal: num(d.voiceOverloadRetryTotal, base.voiceOverloadRetryTotal),
    voicevoxFeedPausedTotal: num(d.voicevoxFeedPausedTotal, base.voicevoxFeedPausedTotal),
    refreshVoicedTotal: num(d.refreshVoicedTotal, base.refreshVoicedTotal),
    backlogSkipTotal: num(d.backlogSkipTotal, base.backlogSkipTotal),
    bigBatchTotal: num(d.bigBatchTotal, base.bigBatchTotal),
    lastBigBatch: d.lastBigBatch && typeof d.lastBigBatch === 'object' ? d.lastBigBatch : null,
    streamTotal: num(d.streamTotal, base.streamTotal),
    warmSynthSamples: num(d.warmSynthSamples, base.warmSynthSamples),
    contendedSynthTotal: num(d.contendedSynthTotal, base.contendedSynthTotal),
    warmSynthRtfPermille: num(d.warmSynthRtfPermille, base.warmSynthRtfPermille),
    warmRtfSamples: num(d.warmRtfSamples, base.warmRtfSamples),
    playCheckedTotal: num(d.playCheckedTotal, base.playCheckedTotal),
    playCutShortTotal: num(d.playCutShortTotal, base.playCutShortTotal),
    playStallTotal: num(d.playStallTotal, base.playStallTotal),
    streamUnderrunTotal: num(d.streamUnderrunTotal, base.streamUnderrunTotal),
    streamUnderrunMaxMs: num(d.streamUnderrunMaxMs, base.streamUnderrunMaxMs),
    playErrorAfterStartTotal: num(d.playErrorAfterStartTotal, base.playErrorAfterStartTotal),
    clipItemTotal: num(d.clipItemTotal, base.clipItemTotal),
    quietItemTotal: num(d.quietItemTotal, base.quietItemTotal),
    streamGainDropTotal: num(d.streamGainDropTotal, base.streamGainDropTotal),
    outPeakEmaPermille: num(d.outPeakEmaPermille, base.outPeakEmaPermille),
    outRmsDbMin: num(d.outRmsDbMin, base.outRmsDbMin),
    outRmsDbMax: num(d.outRmsDbMax, base.outRmsDbMax),
    lastOutRmsDb: num(d.lastOutRmsDb, base.lastOutRmsDb),
    lastPlayIssue: typeof d.lastPlayIssue === 'string' ? d.lastPlayIssue : '',
    venueGate: typeof d.venueGate === 'string' ? d.venueGate : '',
    streamFirstAudioEmaMs: num(d.streamFirstAudioEmaMs, base.streamFirstAudioEmaMs),
    lagVerdict: String(d.lagVerdict || base.lagVerdict),
    diagBornAt: num(d.diagBornAt, base.diagBornAt),
    capturedAt: now,
    /*
     * ★v0.1.1328: どちらの面が書いたスナップショットかを必ず残す。
     *   読み上げは【会場(VoicePlayer)】と【コメビュ(独自実装)】の2実装が同じ
     *   storage キーを奪い合っており(last-writer-wins)、化石値を見たときに
     *   「どちらが書いたか」が分からないと調査の出発点が決まらない。
     *   venueBar は従来から 'venue' を後付けしていたが、comeview は無印だった=非対称。
     *   ここで既定を持たせ、呼び出し側が上書きする形に揃える。
     */
    source: String(d.source || ''),
    liveId: String(liveId ?? d.liveId ?? '').trim().toLowerCase()
  };
}

/**
 * 状態速報の概要に出す1行を作る純関数。voice が一度も動いていない(未取得)なら ''。
 * 「たまに遅れる」を一目で掴めるよう、待機ピーク・間引き・最終発話からの経過を出す。
 *
 * @param {(VoiceDiagState & { capturedAt?: number, source?: string })|null|undefined} snap
 * @param {number} nowMs 現在時刻(最終発話 ago の算出用)
 * @returns {string}
 */
export function buildVoiceDiagLine(snap, nowMs) {
  if (!snap || typeof snap !== 'object') return '';
  /*
   * ★v0.1.1328 化石値ガード(2026-08-11・実際に2回誤診してから入れた)
   *
   * ■ 何が起きたか
   *   KEY_VOICE_DIAG は chrome.storage.local に永続化され、リポジトリ内に
   *   リセット経路が1つも無い。コメビュ/会場を閉じるとスナップショットはそのまま凍り、
   *   読み手(状態速報)は【8日前の数字】を今の値として表示し続けていた。
   *   実際に出ていた「実効上限2 / 判定=coldsynth / 需要28.3 vs 供給13.6」は
   *   すべて 2026-08-03 頃の値。★床は 2026-08-04 に 5 へ上げてあり、
   *   現行コードでは実効上限2も coldsynth(cap<=3が条件)も【到達不能】=化石の証明。
   *
   * ■ 同じ誤読が既に2回起きている
   *   1回目 2026-08-04: 「まだ実効上限2だ、変更が効いていない」と誤読して版を重ねた
   *     (対策として judgeValueFreshness が書かれたが【どこからも呼ばれていなかった】)
   *   2回目 2026-08-11: 司令塔が同じ数字を根拠に「読み上げが重い」とユーザーに説明した
   *
   * ■ なぜ数値を隠すのか(警告を添えるだけにしない)
   *   数字が見えれば人は読む。1回目の対策(文書化)は2回目を止められなかった。
   *   止まるのは判定を共有したときだけなので、古い値は【出さない】。
   */
  const capturedAt = Number(snap.capturedAt) || 0;
  const nowForAge = Number.isFinite(Number(nowMs)) ? Number(nowMs) : 0;
  if (capturedAt > 0 && nowForAge > 0) {
    const verdict = judgeValueFreshness(nowForAge - capturedAt, VOICE_DIAG_FRESH_MS);
    if (verdict.level === 'bad') {
      const min = Math.max(0, Math.round((nowForAge - capturedAt) / 60000));
      const src = String(snap.source || '').trim();
      const who = src ? `・${src}` : '';
      return (
        `会場読み上げ: ⚠化石値(${min}分前${who}) この数字で判断してはいけません` +
        `(会場モードかコメビュを開き直すと今の値になります)`
      );
    }
  }
  const enabled = !!snap.enabled;
  const spoken = Number(snap.spokenTotal) || 0;
  const queueNow = Number(snap.queueNow) || 0;
  const queueMax = Number(snap.queueMax) || 0;
  const drop = Number(snap.staleDropTotal) || 0;
  // 一度も ON にも発話にもなっていない=会場モード未使用=ノイズにしない。
  // ★v0.1.1213: ただし合成失敗が出ているなら黙ってはいけない。合成が全滅すると
  //   spokenTotal が 0 のままなので、この早期returnは「読み上げが最も壊れているときほど
  //   診断行が丸ごと消える」向きに効いてしまう(実配信で約34件が行方不明だった件と同根)。
  const synthNull = Number(snap.synthNullTotal) || 0;
  /*
   * ★v0.1.1331: ON失敗も早期returnの例外に加える。
   *   ユーザーが「押しても一瞬で戻る」状態は enabled=false・spoken=0・queueMax=0 に
   *   なるため、この早期returnが【まさに壊れているときだけ診断行を丸ごと消す】。
   *   上の v0.1.1213 コメントが警告していた同じ罠を、別のフィールドで踏んでいた。
   */
  const enableFail = Number(snap.enableFailTotal) || 0;
  if (!enabled && spoken === 0 && queueMax === 0 && synthNull === 0 && enableFail === 0) return '';
  const parts = [];
  parts.push(enabled ? '読み上げ:ON' : '読み上げ:OFF');
  parts.push(`待機${queueNow}(最大${queueMax})`);
  if (drop > 0) parts.push(`間引き${drop}件`); // リアルタイム維持で古い分を捨てた回数=遅延の傍証。
  // 再生 watchdog 発火=ended/error が来ず固着しかけた異常。出たら必ず見せる(本物の固着の傍証)。
  const pbTimeout = Number(snap.playbackTimeoutTotal) || 0;
  if (pbTimeout > 0) parts.push(`再生TO${pbTimeout}件`);
  const base = Number(snap.lastSpokenBase) || 0;
  const now = Number.isFinite(Number(nowMs)) ? Number(nowMs) : 0;
  if (base > 0 && now > 0) {
    parts.push(`最終発話${Math.max(0, Math.round((now - base) / 1000))}秒前`);
  }
  // v0.1.1088計器(voice-tempo-realtime-SYNTHESIS §3 Phase 1): 「到着→発声」の体感遅延。
  //   憶測でパラメータを触らないための土台(未計測=-1なら出さない・ノイズにしない)。
  const lastE2e = Number(snap.lastE2eMs);
  const avgE2e = Number(snap.e2eAvgMs);
  if (Number.isFinite(lastE2e) && lastE2e >= 0) {
    const lastSec = (lastE2e / 1000).toFixed(1);
    if (Number.isFinite(avgE2e) && avgE2e >= 0) {
      parts.push(`体感遅延${lastSec}秒(平均${(avgE2e / 1000).toFixed(1)}秒)`);
    } else {
      parts.push(`体感遅延${lastSec}秒`);
    }
  }
  const mergeTotal = Number(snap.mergeTotal) || 0;
  if (mergeTotal > 0) parts.push(`統合${mergeTotal}件`); // 同文まとめ(「ほか○件」)が効いている実測。
  const synth = Number(snap.lastSynthMs);
  if (Number.isFinite(synth) && synth >= 0) parts.push(`合成${synth}ms`);
  // 2026-07-24計器(段階0=shadow・council-fable設計venue-bubble-voice-realtime-max-DESIGN.md D章):
  //   生存者バイアスの緑防止=voicedRatioは必ず間引き件数(drop)と同一行に併記する。
  //   voicedRatio低いのにe2e緑=「間引きで買った緑」と分かるようにする。
  const voicedRatio = Number(snap.voicedRatio);
  if (Number.isFinite(voicedRatio) && voicedRatio >= 0) {
    parts.push(`voiced率${Math.round(voicedRatio * 1000) / 10}%`);
  }
  const serviceTimeEma = Number(snap.serviceTimeEmaMs);
  const effectiveMax = Number(snap.effectiveQueueMax);
  if (Number.isFinite(serviceTimeEma) && serviceTimeEma >= 0) {
    parts.push(`処理時間${Math.round(serviceTimeEma)}ms/件`);
    // v0.1.1181(段階1=apply)で実際にpushVoiceQueueのmaxへ適用済み。「(未適用)」表記は
    //   v0.1.1180(段階0=shadow)当時の名残で、実適用後もこの文言が残っていたのは表示上の
    //   不整合(実害は無いが誤解を招く)。
    if (Number.isFinite(effectiveMax)) parts.push(`実効上限${effectiveMax}`);
  }
  /*
   * ★v0.1.1331: 読み上げONに失敗した理由。ユーザー報告「押しても一瞬で戻る」に対して
   *   状態速報が理由を1文字も持っておらず、原因特定ができなかったので載せる。
   *   ★enabled が false のときほど重要なので、他の行より前に出す。
   */
  const failReason = String(snap.lastEnableFailReason || '').trim();
  const failTotal = Number(snap.enableFailTotal) || 0;
  if (failReason) {
    /*
     * ★v0.1.1335: 日本語ラベルは taxonomy(voiceFailureTaxonomy.js)が正本。
     *   ここで三項演算子を並べると、同じ cause が別の場所で別の日本語になる
     *   (実際に voiceLoadingState.js と文言が食い違っていた)。
     * ★生の値(refused 等)は消さずに併記する。次のセッションが grep で原因を追う材料であり、
     *   日本語だけにすると storage に書かれた値と突き合わせられなくなる。
     */
    const why = canonicalLabel(fromAliveFailure(failReason));
    parts.push(why ? `★ON失敗${failTotal}回: ${failReason}(${why})` : `★ON失敗${failTotal}回: ${failReason}`);
  }
  // v0.1.1327: 自動再生ブロック。合成は通っているのに音が出ない状態を名指しする
  //   (ユーザー実機「一瞬ONになって戻る」の正体。0なら何も言わない)。
  const audioBlocked = Number(snap.audioBlockedTotal) || 0;
  if (audioBlocked > 0) {
    parts.push(`再生ブロック${audioBlocked}件(ページを一度クリックすると鳴ります)`);
  }
  const rateClamp = Number(snap.rateClampTotal) || 0;
  if (rateClamp > 0) parts.push(`速度飽和${rateClamp}件`); // playbackRateが上限で追いつけていない兆候。
  // v0.1.1222: 持続過負荷ブースト。実効上限が絞られてキュー長では出せない速度を、
  //   pressure(需要/供給比)から足したぶん。0なら出さない(落ち着いている時は何も言わない)。
  //   ★「速くした結果どうなったか」を voiced率/間引き件数と並べて検算できるようにする。
  const sustainedNow = Number(snap.lastSustainedBoost) || 0;
  const sustainedTotal = Number(snap.sustainedBoostTotal) || 0;
  if (sustainedNow > 0 || sustainedTotal > 0) {
    parts.push(`速度底上げ+${sustainedNow.toFixed(2)}(適用${sustainedTotal}件)`);
  }
  // v0.1.895: 固着の切り分け。最終発話が古い(沈黙)のに待機があるとき、drainVoiceQueue が
  //   最後にどのフェーズまで進んだか(lastPhase)を出す=どこで止まったかを実データで確定する計器。
  const lastPhase = String(snap.lastPhase || '');
  const phaseAt = Number(snap.lastPhaseAt) || 0;
  if (lastPhase && queueNow > 0 && base > 0 && now > 0 && now - base >= 8000) {
    const phaseAgo = phaseAt > 0 ? Math.max(0, Math.round((now - phaseAt) / 1000)) : null;
    parts.push(phaseAgo != null ? `停止位置=${lastPhase}(${phaseAgo}秒前)` : `停止位置=${lastPhase}`);
  }
  // 2026-07-28計器(段階0=shadow・council-fable設計voice-lag-decomposition-DESIGN.md):
  //   serviceTimeの内訳(合成待/準備/実再生)。1つでも計測済みならまとめて出す(未計測項目は省略)。
  const synthWait = Number(snap.synthWaitEmaMs);
  const playPrep = Number(snap.playPrepEmaMs);
  const playback = Number(snap.playbackEmaMs);
  const breakdownParts = [];
  if (Number.isFinite(synthWait) && synthWait >= 0) breakdownParts.push(`合成待${Math.round(synthWait)}`);
  if (Number.isFinite(playPrep) && playPrep >= 0) breakdownParts.push(`準備${Math.round(playPrep)}`);
  if (Number.isFinite(playback) && playback >= 0) breakdownParts.push(`実再生${Math.round(playback)}`);
  if (breakdownParts.length > 0) parts.push(`内訳(${breakdownParts.join('/')}ms)`);
  // 2026-10-22計器(P1): 受信→キュー/順番待ち/エンジン詰まり/合成/初めての声 を分けて出す。
  const stageLine = formatVoiceStageBreakdown(snap);
  if (stageLine) parts.push(stageLine);
  // 2026-10-26計器: 聞こえ方(途切れ・つっかえ・音割れ・小さすぎ・声ごとの差)。
  const qualityLine = formatVoicePlaybackQuality(snap);
  if (qualityLine) parts.push(qualityLine);
  if (snap.venueGate && snap.venueGate !== 'ok') {
    const venueGateText = snap.venueGate === 'headless'
      ? '閉じても稼働'
      : snap.venueGate === 'headless-waiting-engine'
        ? '閉じても待機中(エンジン待ち)'
        : snap.venueGate;
    parts.push(`会場の読み上げ=${venueGateText}`);
  }
  const silenceTotal = Number(snap.silenceTotal) || 0;
  const silenceRecoveries = Number(snap.silenceRecoveryTotal) || 0;
  const silenceMaxMs = Number(snap.silenceMaxMs) || 0;
  if (silenceTotal > 0 || silenceRecoveries > 0 || silenceMaxMs > 0) {
    /** @type {Record<string, string>} */
    const reasonNames = {
      'synth-stall': '合成待ち',
      'playback-stall': '再生待ち',
      'queue-stall': '列詰まり',
      'silent-input': '入力あり無音'
    };
    const reason = String(snap.silenceRecoveryLastReason || '');
    const drops = snap.silenceLastDropReasons && typeof snap.silenceLastDropReasons === 'object'
      ? snap.silenceLastDropReasons
      : {};
    parts.push(`無音${silenceTotal}回/最長${Math.round(silenceMaxMs / 1000)}秒/立て直し${silenceRecoveries}回${reason ? `(${reasonNames[reason] || reason})` : ''}`);
    if (Object.keys(drops).length > 0) {
      parts.push(`無音直前drop(件数${Number(drops.countGate) || 0}/鮮度${(Number(drops.staleHead) || 0) + (Number(drops.staleSweep) || 0)}/混雑${Number(drops.busy) || 0}/合成${Number(drops.synthNull) || 0}/再生${Number(drops.playbackTimeout) || 0})`);
    }
  }
  // 需要(到着レート)vs供給(1/serviceTime)。どちらも計測済みのときだけ出す。
  const arrivalPerMin = Number(snap.arrivalPerMin);
  if (Number.isFinite(arrivalPerMin) && arrivalPerMin >= 0 && Number.isFinite(serviceTimeEma) && serviceTimeEma > 0) {
    const supplyPerMin = 60000 / serviceTimeEma;
    parts.push(`需要${Math.round(arrivalPerMin * 10) / 10}/分vs供給${Math.round(supplyPerMin * 10) / 10}/分`);
  }
  // 直近voiced率(累計voicedRatioの世代錯誤=リロード跨ぎの累計バイアスを補う)。
  const voicedRecentRatio = Number(snap.voicedRecentRatio);
  if (Number.isFinite(voicedRecentRatio) && voicedRecentRatio >= 0) {
    parts.push(`直近voiced率${Math.round(voicedRecentRatio * 1000) / 10}%`);
  }
  // drop原因の分別(件数ゲート/先頭stale/全staleスイープ)。1件でも計上があれば出す。
  const dropCountGate = Number(snap.dropCountGateTotal) || 0;
  const dropHeadStale = Number(snap.dropHeadStaleTotal) || 0;
  const dropSweepStale = Number(snap.dropSweepStaleTotal) || 0;
  if (dropCountGate > 0 || dropHeadStale > 0 || dropSweepStale > 0) {
    parts.push(`drop内訳(件数${dropCountGate}/鮮度${dropHeadStale}/全stale${dropSweepStale})`);
  }
  // v0.1.1213: 合成が null で返って消えた件。drop内訳の隣に置く(どちらも「読まれなかった理由」)。
  //   実配信で「需要52.2/分・読めた6件・間引き12件」=約34件がどの計器にも乗らない穴があった。
  const synthFailureLine = formatVoiceSynthFailureLine(snap);
  if (synthFailureLine) parts.push(synthFailureLine);
  // v0.1.1224: 「その他N件」の正体を名前で割る。原因ごとに打つ手が正反対なので対処文も出す
  //   (接続不能=拡張では直せない / HTTP拒否=過負荷で絞れば直る / 時間切れ=処理が重い)。
  const reasonLine = formatVoiceSynthFailureReasonLine(snap.synthFailReasons);
  if (reasonLine) {
    parts.push(reasonLine);
    const advice = adviseVoiceSynthFailure(snap.synthFailReasons);
    if (advice) parts.push(`→ ${advice}`);
  }
  // 真因判定。ok/insufficientは「間引きは偶発」「データ不足」でノイズになるため出さない。
  const lagVerdict = String(snap.lagVerdict || '');
  if (lagVerdict && lagVerdict !== 'ok' && lagVerdict !== 'insufficient') {
    parts.push(`判定=${lagVerdict}`);
  }
  // 計測開始からの経過分。snapshot間の比較でリロード跨ぎ(計器リセット)を誤診しないための世代識別。
  const diagBornAt = Number(snap.diagBornAt) || 0;
  if (diagBornAt > 0 && now > 0) {
    parts.push(`計測${Math.max(0, Math.round((now - diagBornAt) / 60000))}分`);
  }
  return `会場読み上げ: ${parts.join(' / ')}`;
}
