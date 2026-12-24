// ytChatEchoDedupe.js — 自分の送ったコメントが「2回」記録・読み上げされるのを防ぐ(0.1.1905・2026-11-06 りんく実機)。
//
// YouTube のチャット欄は、自分が送ったコメントをまず仮の行(仮の id)で出し、送信が通ると本物の id の行に
//   差し替える(同じ要素の id を書き換える or 行ごと作り直す)。記録係は id で重複を見ているので、仮の行と
//   本物の行を別のコメントとして2回送っていた → 記録2件・読み上げ2回(画面のチャット欄には1件しか無い)。
//
// 見分け方: 同じ人・同じ文・短い間(既定30秒)に、id だけ違う行が来て、しかも前の行が
//   (a) 同じ要素(id が書き換わった) か (b) もう画面から外れている(差し替えられた) とき、同じコメントとみなす。
//   流れの速いチャットでは、差し替えでなくても古い行が上から順に外れる。そのときは前の行より上にあった行も
//   もう無いので、差し替えとはみなさない(みなすと、同じ人が続けて書いた短い文の2回目が記録から落ちる)。
//   前の行がまだ画面にあるときは1秒ほど待って見直し、それでも残っていれば本当に2回書いた(連投)として両方記録する。
//
// 純粋部品(DOM に触らない)。要素は呼び出し側が渡し、isConnected と previousElementSibling だけ見る。

export const YT_ECHO_WINDOW_MS = 30000;
const MAX_KEYS = 400;
const ROWS_ABOVE = 5;

/** すぐ上にある行(近い順・最大 ROWS_ABOVE)。 @param {any} el @returns {any[]} */
function rowsAbove(el) {
  const out = [];
  for (let up = el?.previousElementSibling; up && out.length < ROWS_ABOVE; up = up.previousElementSibling) out.push(up);
  return out;
}

/**
 * 前の行が差し替えで外れたか。上にあった行も全部無ければ、古い行として流れて消えただけ。
 * @param {{ el: any, above: any[] }} prev
 */
function wasReplaced(prev) {
  if (!prev.el) return true;
  if (prev.el.isConnected !== false) return false;
  return !prev.above.length || prev.above.some((up) => up.isConnected !== false);
}

/** @param {{ channelId?: string, name?: string, text?: string, kind?: string }} p */
export function ytEchoKey(p) {
  const who = String(p?.channelId || p?.name || '').trim();
  const text = String(p?.text || '').replace(/\s+/g, ' ').trim();
  if (!who || !text) return '';
  return `${String(p?.kind || '')}|${who}|${text}`;
}

/**
 * @param {{ windowMs?: number }} [o]
 */
export function createYtEchoDedupe(o = {}) {
  const windowMs = Number(o.windowMs) > 0 ? Number(o.windowMs) : YT_ECHO_WINDOW_MS;
  /** @type {Map<string, { id: string, el: any, above: any[], at: number }>} */
  const last = new Map();
  return {
    /**
     * 新しい id のコメントが来たときに呼ぶ。
     *   'echo' = 同じコメントの差し替え(仮の行→本物の行)。送らない。
     *   'wait' = 同じ人・同じ文の前の行がまだ画面にある。差し替えの途中かもしれないので、少し後(1秒ほど)に
     *            もう一度呼ぶ(waited=true)。そのときもまだあれば本当の連投として 'new'。
     *   'new'  = 別のコメント。送る。
     * @param {{ id: string, channelId?: string, name?: string, text?: string, kind?: string }} parsed
     * @param {any} el その行の要素(isConnected と、上に並ぶ行を見る)
     * @param {{ now?: number, waited?: boolean }} [o]
     * @returns {'echo'|'wait'|'new'}
     */
    classify(parsed, el, o = {}) {
      const now = Number.isFinite(o.now) ? Number(o.now) : Date.now();
      const key = ytEchoKey(parsed);
      if (!key) return 'new';
      const prev = last.get(key);
      /** @type {'echo'|'wait'|'new'} */
      let verdict = 'new';
      if (prev && prev.id !== String(parsed.id) && now - prev.at <= windowMs) {
        if (prev.el === el || wasReplaced(prev)) verdict = 'echo';
        else if (prev.el.isConnected !== false && !o.waited) return 'wait'; // 覚え直さない(前の行のまま、後でもう一度見る)
      }
      last.delete(key);
      last.set(key, { id: String(parsed.id), el, above: rowsAbove(el), at: now });
      if (last.size > MAX_KEYS) {
        const first = last.keys().next().value;
        if (first !== undefined) last.delete(first);
      }
      return verdict;
    },
    /**
     * 同じ人・同じ文で最後に覚えた行の id(classify の前に呼ぶ=差し替えなら仮の行の id)。
     * @param {{ channelId?: string, name?: string, text?: string, kind?: string }} parsed
     * @returns {string}
     */
    lastIdFor(parsed) {
      const key = ytEchoKey(parsed);
      return key ? String(last.get(key)?.id || '') : '';
    },
  };
}

/**
 * 差し替え(仮の行→本物の行)で、記録に残したのは仮の行の id。チャット欄から「消された」と知らせが来たとき、
 *   仮の行の id なら差し替えなので消したことにせず、本物の行の id なら記録に残した仮の行の id に読み替える(ytChatRemoval.js)。
 * @param {number} [max]
 */
export function createYtEchoAlias(max = MAX_KEYS) {
  /** @type {Map<string, string>} 本物の行の id → 仮の行の id */
  const realToTemp = new Map();
  /** @type {Set<string>} */
  const temps = new Set();
  return {
    /** @param {string} realId @param {string} tempId */
    note(realId, tempId) {
      const r = String(realId || '');
      const t = String(tempId || '');
      if (!r || !t || r === t) return;
      realToTemp.set(r, t);
      temps.add(t);
      if (realToTemp.size > max) {
        const first = realToTemp.keys().next().value;
        if (first !== undefined) {
          temps.delete(String(realToTemp.get(first) || ''));
          realToTemp.delete(first);
        }
      }
    },
    /** @param {string[]} ids @returns {string[]} 印を付ける記録の id */
    resolve(ids) {
      /** @type {Set<string>} */
      const out = new Set();
      for (const raw of Array.isArray(ids) ? ids : []) {
        const id = String(raw || '');
        if (!id || temps.has(id)) continue;
        out.add(realToTemp.get(id) || id);
      }
      return [...out];
    },
  };
}
