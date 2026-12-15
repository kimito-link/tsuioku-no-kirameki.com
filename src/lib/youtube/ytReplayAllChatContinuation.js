// ytReplayAllChatContinuation.js — 終わった配信の視聴ページの HTML から、アーカイブのチャットを「全部」読むための続き(continuation)を選ぶ純関数。
//
// ★なぜ: 配信が終わったあとの抜け埋め(content-chat-entry.js setupArchiveBackfillRunner)は、
//   liveChatRenderer の中で最初に出てくる reloadContinuationData を使っていた。それは YouTube が最初に選んでいる
//   「上位のチャットのリプレイ」(Top chat replay)の続きで、YouTube が隠したメッセージは読まれず埋まらなかった。
//   ライブの記録係はわざわざ「チャット」(すべて)に切り替えている(setupAutoAllChat)ので、抜け埋めもそろえる。
// 【この箱に入るもの】HTML の文字列から続きの文字列を選ぶこと。
// 【この箱に入らないもの】ページの取得・get_live_chat_replay の送信(呼び出し側)・リプレイの中身の読み取り(ytReplayChatJson.js)。
// 形: liveChatRenderer.header.liveChatHeaderRenderer.viewSelector.sortFilterSubMenuRenderer.subMenuItems に
//   [{ title:'上位のチャットのリプレイ', selected:true, continuation:{ reloadContinuationData:{ continuation } } }, { title:'チャットのリプレイ', … }]
//   と並ぶ(公開の chat-downloader も同じ所を読む)。名前で「全部」を選び、知らない言葉なら YouTube の並び(上位→全部)の 2 つ目。
//   どれも読めなければ今までどおり最初の reloadContinuationData を返す。

const ALL_TITLES = new Set(['チャットのリプレイ', 'Live chat replay', 'チャット', 'Live chat']);
const TOP_TITLES = new Set(['上位のチャットのリプレイ', 'Top chat replay', '上位のチャット', 'Top chat']);
const ANCHOR = '"liveChatRenderer":{';
const WINDOW = 20000;
const MAX_OBJECT = 200000;

/**
 * s[start] が '{' のとき、対応する '}' までを返す(文字列の中の括弧と \" は数えない)。閉じなければ ''。
 * @param {string} s
 * @param {number} start
 * @returns {string}
 */
function balancedObjectAt(s, start) {
  let depth = 0;
  let inStr = false;
  const end = Math.min(s.length, start + MAX_OBJECT);
  for (let i = start; i < end; i += 1) {
    const c = s.charCodeAt(i);
    if (inStr) {
      if (c === 92) i += 1; // \ の次の 1 文字は飛ばす
      else if (c === 34) inStr = false;
      continue;
    }
    if (c === 34) inStr = true;
    else if (c === 123) depth += 1;
    else if (c === 125) {
      depth -= 1;
      if (depth === 0) return s.slice(start, i + 1);
    }
  }
  return '';
}

/** @param {any} it @returns {string} */
const contOf = (it) => {
  const c = it?.continuation?.reloadContinuationData?.continuation;
  return typeof c === 'string' ? c : '';
};

/** @param {any} it @returns {string} */
const titleOf = (it) => String(it?.title ?? '').trim();

/**
 * @param {any[]} items
 * @returns {string}
 */
function pickFromItems(items) {
  for (const it of items) {
    if (ALL_TITLES.has(titleOf(it)) && contOf(it)) return contOf(it);
  }
  const second = items[1];
  if (second && !TOP_TITLES.has(titleOf(second)) && contOf(second)) return contOf(second);
  return '';
}

/**
 * 視聴ページの HTML から、チャットを全部読むための続きを返す。チャットが無ければ ''。
 * @param {string} html
 * @returns {string}
 */
export function pickYtReplayAllChatContinuation(html) {
  const s = typeof html === 'string' ? html : '';
  const at = s.indexOf(ANCHOR);
  if (at < 0) return '';
  const objText = balancedObjectAt(s, at + ANCHOR.length - 1);
  if (objText) {
    try {
      const lcr = JSON.parse(objText);
      const items = lcr?.header?.liveChatHeaderRenderer?.viewSelector?.sortFilterSubMenuRenderer?.subMenuItems;
      if (Array.isArray(items)) {
        const all = pickFromItems(items);
        if (all) return all;
      }
    } catch {
      // 読めなければ下の今までの読み方に戻る
    }
  }
  const tail = s.slice(at, at + WINDOW);
  return (tail.match(/"reloadContinuationData":\{"continuation":"([^"]+)"/) || [])[1] || '';
}
