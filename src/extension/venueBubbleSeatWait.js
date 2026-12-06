// venueBubbleSeatWait.js — 会場で「まだ席の無い人」が話したとき、席の作り直しをその場でせず、
//   次の席の作り直し(venuePaint の枠)まで吹き出しを隠して待たせ、席ができたら席の頭上に出す(2026-12-06 遅い PC)。
//
// なぜ: 席の無い人の吹き出しを出すたびに、会場の席(約1,100人・最大500席)を同期で全部作り直していた
//   (showBubbleSeated → commitDisplay)。コメントの束ごと(1秒に約4回)に走り、作り直しの間引き
//   (renderCadence.js: 速い間は 250ms・詰まり気味は 400〜800ms に1回)をすり抜けていた。
//   CPU 4倍遅く・約1,100人・毎秒45件で、会場の作り直し(commitDisplay)だけで 45秒中 約8秒。
// どうする: 吹き出しの約束(しゃべった人の席の頭上に出す・宙に浮かせない)は守ったまま、出すのを
//   次の作り直しの直後まで遅らせる(多くは 0.25 秒以内)。作り直しは間引きの決まりどおり1回にまとまる。
//   作り直しが来ないまま(しまった等)待ちが長くなったら、席の無い人の置き場(観客の決定座標)に出す=吹き出しは落とさない。
// 席の反応(ふわっと・会話の連鎖の光)は、吹き出しを席に置く瞬間に1回だけ(今までの showSpeechBubble の動きと同じ)。

/** 席を待たせる上限。これを過ぎても作り直しが来なければ、観客の置き場に出す。 */
export const VENUE_BUBBLE_SEAT_WAIT_MAX_MS = 1500;

/**
 * 発言した席をふわっと反応させ、会話の連鎖の光を付ける(v0.1.742・v0.1.743 の動きをそのまま移したもの)。
 * @param {HTMLElement} seatEl
 * @param {number} streakStage streakGlowStage の値(0 なら光を外す)
 * @param {(fn: () => void, ms: number) => unknown} [setTimer]
 */
export function reactVenueSeatToSpeech(seatEl, streakStage, setTimer = (fn, ms) => window.setTimeout(fn, ms)) {
  // 既に反応中のときだけ読み直し(reflow)でアニメを再起動する。
  if (seatEl.classList.contains('nlsb-seat-speaking')) {
    seatEl.classList.remove('nlsb-seat-speaking');
    void seatEl.offsetWidth;
  }
  seatEl.classList.add('nlsb-seat-speaking');
  setTimer(() => seatEl.classList.remove('nlsb-seat-speaking'), 650);
  if (streakStage > 0) seatEl.dataset.streak = String(streakStage);
  else delete seatEl.dataset.streak;
}

/**
 * 席待ちの吹き出しを持つ箱。add で隠して待たせ、settleAll で(席の作り直しの直後に)席の頭上へ置く。
 * @param {{
 *   now?: () => number,
 *   setTimer?: (fn: () => void, ms: number) => unknown,
 *   settle: (bubble: any) => void,
 * }} deps settle=吹き出し1つを今の席割りで置く(席が無ければ観客の置き場)。消えた吹き出しは呼ばない。
 */
export function createVenueBubbleSeatWait(deps) {
  const now = deps.now || (() => Date.now());
  const setTimer = deps.setTimer || ((fn, ms) => setTimeout(fn, ms));
  /** @type {any[]} */
  let waiting = [];
  let timerArmed = false;
  const settleAll = () => {
    if (!waiting.length) return 0;
    const list = waiting;
    waiting = [];
    let n = 0;
    for (const b of list) {
      if (!b || b.removed) continue;
      b._seatWaitSince = 0;
      deps.settle(b);
      n += 1;
    }
    return n;
  };
  const armTimer = () => {
    if (timerArmed) return;
    timerArmed = true;
    setTimer(() => {
      timerArmed = false;
      // 上限を過ぎたものだけ置く(まだ若いものは次の作り直しを待つ)
      const t = now();
      const due = waiting.filter((b) => b && !b.removed && t - (Number(b._seatWaitSince) || 0) >= VENUE_BUBBLE_SEAT_WAIT_MAX_MS);
      if (due.length) {
        waiting = waiting.filter((b) => b && !b.removed && !due.includes(b));
        for (const b of due) { b._seatWaitSince = 0; deps.settle(b); }
      }
      if (waiting.length) armTimer();
    }, VENUE_BUBBLE_SEAT_WAIT_MAX_MS);
  };
  return {
    /** @param {any} bubble 隠して待たせる吹き出し(element は呼び出し側で visibility:hidden にしておく) */
    add(bubble) {
      bubble._seatWaitSince = now();
      waiting.push(bubble);
      armTimer();
    },
    /** 席の作り直しの直後に呼ぶ。置いた数を返す。 */
    settleAll,
    /** @param {any} bubble */
    isWaiting(bubble) { return !!bubble && Number(bubble._seatWaitSince) > 0; },
    /** 配信切替・閉じる: 待ちを捨てる(吹き出し自体は呼び出し側が消す) */
    clear() { waiting = []; },
    size() { return waiting.length; },
  };
}

/**
 * 新しい吹き出しを置くのを、次の描画の枠(requestAnimationFrame)でまとめて1回にする(2026-12-06 遅い PC)。
 * なぜ: 吹き出しを置くには席の位置を測る(getBoundingClientRect)。席を書き換えた直後に測ると、その場で
 *   会場全体(約1万要素)の組み直しが走る。コメントの束ごと・席の作り直しごとに測っていたため、
 *   CPU 4倍遅くで 45秒に約3秒が組み直しの待ちだった。枠の中でまとめて測れば、組み直しは枠に1回で済む
 *   (吹き出しの層は contain で囲ってあるので、置いた後の読み直しは層の中だけ)。
 * 置くまでの1枠のあいだ、吹き出しは隠しておく(呼び出し側が visibility:hidden にする・置く関数が戻す)。
 * @param {{ place?: (bubble: any) => void, placeMany?: (bubbles: any[]) => void, raf?: (cb: () => void) => unknown }} deps placeMany があれば枠の分をまとめて渡す(全部測ってから全部書く)
 */
export function createVenueBubblePlaceBatch(deps) {
  const raf = deps.raf || ((cb) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(cb) : setTimeout(cb, 16)));
  /** @type {any[]} */
  let queue = [];
  let armed = false;
  const flush = () => {
    armed = false;
    const list = queue;
    queue = [];
    const live = list.filter((b) => b && !b.removed);
    if (typeof deps.placeMany === 'function') { if (live.length) deps.placeMany(live); return; } // 全部測ってから全部書く(venueBubblePlacer.js)
    for (const b of live) deps.place(b);
  };
  return {
    /** @param {any} bubble */
    add(bubble) {
      if (!queue.includes(bubble)) queue.push(bubble);
      if (!armed) { armed = true; raf(flush); }
    },
    flush,
    size() { return queue.length; },
  };
}
