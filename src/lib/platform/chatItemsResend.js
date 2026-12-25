/**
 * 【層】L0 判定層(I/O禁止・時計だけ使う)
 * 【この箱に入るもの】記録係(裏方)が「書けた」と返すまで、送ったコメントの束を画面の側で持っておく控え
 * 【この箱に入らないもの】chrome.* / storage / DOM(送るのは呼び出し側が渡す transport)
 * 【書けるstorageキー】なし
 *
 * chatItemsResend.js — YouTube・Twitch・Kick などの画面の読み取り役は、コメントの束を YT_CHAT_ITEMS で送った時点で
 *   手元から消していた。裏方が作り直されている最中(「Could not establish connection」「message port closed」)や
 *   書き込みに失敗して ok:false が返ったとき、その束はどこにも残らず記録から消えた(#2063 の残り)。
 *   ok:true が返るまで配信ごとに持ち、次の束の先頭に足すか、間を空けて送り直す。同じコメントは
 *   記録の鍵(配信+id)で二重にならないので、途中まで書けた束を送り直しても行は増えない。
 */

/** 送り直すまでの待ち(ms)。失敗が続くと伸ばし、最後の値で届くまで繰り返す。 */
export const CHAT_RESEND_DELAYS_MS = Object.freeze([2000, 5000, 15000, 60000]);

/** 1つの配信で持つ上限(ページのメモリを食い尽くさない)。超えたら古い方から外す。 */
export const CHAT_RESEND_MAX_ROWS = 20_000;

/**
 * 持っている行がこれより多いときは、新しい束に足さずに新しい行だけを送る(書けない間、束ごとに数万行を送り続けない)。
 *   新しい束が書けたら、持っている行をすぐ送り直す。
 */
export const CHAT_RESEND_PIGGYBACK_MAX = 1000;

/** 持つ配信の数の上限。超えたら一番前に持ち始めた配信から外す。 */
export const CHAT_RESEND_MAX_STREAMS = 16;

/** 裏方が書けたと返したか @param {unknown} res */
export function isChatSaveConfirmed(res) {
  return Boolean(res && typeof res === 'object' && /** @type {any} */ (res).ok === true);
}

/**
 * 同じ id の行は1つにまとめる(最初の位置に、新しい方の中身で)。id の無い行はそのまま残す。上限を超えたら古い方から外す。
 * @param {any[]} rows
 * @param {number} maxRows
 * @param {Set<string>} [drop] 外す id
 */
export function mergeChatResendRows(rows, maxRows, drop) {
  /** @type {any[]} */
  const out = [];
  /** @type {Map<string, number>} */
  const at = new Map();
  for (const row of rows) {
    const id = row && typeof row === 'object' && row.id != null ? String(row.id) : '';
    if (id && drop?.has(id)) continue;
    if (!id) {
      out.push(row);
      continue;
    }
    const i = at.get(id);
    if (i === undefined) {
      at.set(id, out.length);
      out.push(row);
    } else {
      out[i] = { ...out[i], ...row };
    }
  }
  return out.length > maxRows ? out.slice(out.length - maxRows) : out;
}

/**
 * @typedef {{ videoId: string, items: any[], [k: string]: any }} ChatItemsPayload
 * @typedef {(payload: ChatItemsPayload, done: (res: unknown) => void) => void} ChatItemsTransport
 *   payload を裏方へ送り、返事(届かなければ undefined)で done を1回呼ぶ。
 */

/**
 * @param {ChatItemsTransport} transport
 * @param {{ retryDelaysMs?: readonly number[], maxRows?: number, maxStreams?: number, piggybackMax?: number, onPendingChange?: (videoId: string) => void }} [opts]
 *   onPendingChange: まだ書けたと返っていない行(持っている行・返事を待っている行)が変わったとき(タブに置く控え chatPendingSession.js)
 */
export function createChatItemsResend(transport, opts = {}) {
  const delays = Array.isArray(opts.retryDelaysMs) && opts.retryDelaysMs.length ? opts.retryDelaysMs : CHAT_RESEND_DELAYS_MS;
  const maxRows = Number(opts.maxRows) > 0 ? Math.floor(Number(opts.maxRows)) : CHAT_RESEND_MAX_ROWS;
  const maxStreams = Number(opts.maxStreams) > 0 ? Math.floor(Number(opts.maxStreams)) : CHAT_RESEND_MAX_STREAMS;
  const piggybackMax = Number(opts.piggybackMax) >= 0 && opts.piggybackMax != null ? Math.floor(Number(opts.piggybackMax)) : CHAT_RESEND_PIGGYBACK_MAX;
  /** @type {Map<string, { rows: any[], timer: any }>} 届かなかった行(配信ごと) */
  const held = new Map();
  /** @type {Map<string, number>} 続けて届かなかった回数(送り直しの間隔を伸ばす) */
  const failures = new Map();
  /** @type {Map<string, Record<string, any>>} 送り直しに使う、その配信の最後の束の添え書き(items 以外) */
  const extras = new Map();
  /** @type {Set<string>} 消されたコメント。持っている行と、いま届くのを待っている行から外す */
  const forgotten = new Set();
  /** @type {Map<string, Set<any[]>>} 送って返事を待っている行(配信ごと)。返事の前にページが閉じても控えに残す */
  const inflight = new Map();
  /** @param {string} key */
  const changed = (key) => {
    if (!key || typeof opts.onPendingChange !== 'function') return;
    try {
      opts.onPendingChange(key);
    } catch {
      /* 控えを置く側の失敗で送り直しを止めない */
    }
  };

  /** @param {string} key */
  const takeHeld = (key) => {
    const entry = held.get(key);
    if (!entry) return [];
    held.delete(key);
    if (entry.timer) clearTimeout(entry.timer);
    return entry.rows;
  };

  /** @param {string} key @param {number} [waitMs] 省くと失敗の回数で決める */
  const resendLater = (key, waitMs) => {
    const entry = held.get(key);
    if (!entry) return;
    if (entry.timer) clearTimeout(entry.timer);
    const attempt = Math.max(0, (failures.get(key) || 1) - 1); // 1回目の失敗は最初の間隔
    const wait = waitMs ?? Math.max(0, Number(delays[Math.min(attempt, delays.length - 1)]) || 0);
    entry.timer = setTimeout(() => {
      entry.timer = null;
      if (held.get(key) !== entry) return;
      // 送り直しだけの束は、見ている配信を名乗らない(前の配信の分で、いま見ている配信を上書きしない)
      dispatch({ ...(extras.get(key) || {}), claimActive: false, videoId: key, items: [] });
    }, wait);
  };

  /** @param {string} key @param {any[]} rows @param {boolean} newer rows が持っている行より新しいか */
  const keep = (key, rows, newer) => {
    const prev = takeHeld(key);
    const all = mergeChatResendRows(newer ? prev.concat(rows) : rows.concat(prev), maxRows, forgotten);
    failures.set(key, (failures.get(key) || 0) + 1);
    if (!all.length) return;
    held.set(key, { rows: all, timer: null });
    while (held.size > maxStreams) {
      const oldest = held.keys().next().value;
      if (oldest === undefined) break;
      takeHeld(oldest);
      changed(oldest);
    }
    resendLater(key);
  };

  /** @param {ChatItemsPayload} payload @param {(res: unknown) => void} [onDone] */
  const dispatch = (payload, onDone) => {
    const key = String(payload?.videoId || '');
    const fresh = Array.isArray(payload?.items) ? payload.items : [];
    const heldNow = key ? held.get(key) : undefined;
    // 持っている行が多いときは新しい行だけ(書けたら、持っている行をすぐ送り直す)
    const alone = Boolean(heldNow && fresh.length && heldNow.rows.length > piggybackMax);
    const rows = key ? mergeChatResendRows((alone ? [] : takeHeld(key)).concat(fresh), maxRows, forgotten) : fresh;
    let finished = false;
    const waiting = key && rows.length ? rows : null;
    if (waiting) {
      const set = inflight.get(key) || new Set();
      set.add(waiting);
      inflight.set(key, set);
    }
    /** @param {unknown} res */
    const done = (res) => {
      if (finished) return;
      finished = true;
      if (waiting) {
        const set = inflight.get(key);
        set?.delete(waiting);
        if (set && !set.size) inflight.delete(key);
      }
      if (key) {
        if (isChatSaveConfirmed(res)) {
          if (!held.has(key)) failures.delete(key);
          else if (alone) resendLater(key, 0);
        } else if (rows.length) {
          keep(key, rows, alone);
        }
        changed(key);
      }
      if (typeof onDone === 'function') {
        try {
          onDone(res);
        } catch {
          /* 返事を待つ側の失敗で控えを止めない */
        }
      }
    };
    if (waiting) changed(key);
    try {
      transport({ ...payload, items: rows }, done);
    } catch {
      done(undefined);
    }
  };

  return {
    /**
     * 束を送る。同じ配信でまだ届いていない行があれば先頭に足して一緒に送る。
     * @param {ChatItemsPayload} payload
     * @param {(res: unknown) => void} [onDone] 返事が来たら(届かなくても)呼ぶ
     */
    send(payload, onDone) {
      // 渡された時刻(seenAt)を行に残す。送り直して遅れて届いても、画面はこの時刻で並べる(ytPostedAt.js の ytRowCapturedAt)
      const now = Date.now();
      const items = Array.isArray(payload?.items)
        ? payload.items.map((row) => (row && typeof row === 'object' && !(Number(row.seenAt) > 0) ? { ...row, seenAt: now } : row))
        : payload?.items;
      payload = { ...payload, items };
      const key = String(payload?.videoId || '');
      if (key) {
        const rest = { ...payload };
        delete rest.items;
        extras.delete(key);
        extras.set(key, rest);
        while (extras.size > maxStreams * 2) {
          const oldest = extras.keys().next().value;
          if (oldest === undefined) break;
          extras.delete(oldest);
        }
      }
      dispatch(payload, onDone);
    },
    /** 消されたコメントは送り直さない @param {string[]} ids */
    forget(ids) {
      if (forgotten.size > 5000) forgotten.clear();
      for (const id of ids) if (id) forgotten.add(String(id));
      for (const [key, entry] of held) {
        entry.rows = entry.rows.filter((row) => !(row && row.id != null && forgotten.has(String(row.id))));
        if (!entry.rows.length) takeHeld(key);
        changed(key);
      }
      for (const key of inflight.keys()) changed(key);
    },
    /** 書けたと返っていない行(持っている行と返事を待っている行・消されたコメントは除く) @param {string} videoId */
    pending(videoId) {
      const key = String(videoId || '');
      const rows = [...(inflight.get(key) || [])].flat().concat(held.get(key)?.rows || []);
      return rows.length ? mergeChatResendRows(rows, maxRows, forgotten) : [];
    },
    /** 書けたと返っていない行がある配信 */
    pendingKeys() {
      return [...new Set([...inflight.keys(), ...held.keys()])];
    },
    /** 計器・テスト用: まだ届いていない行の数 @param {string} videoId */
    size(videoId) {
      return held.get(String(videoId))?.rows.length || 0;
    }
  };
}
