// chatSendConfirm.js — 公式の入力欄で送信を押した「あと」の決まり(全サービスの正本)。
//   届いたかは、公式の欄からその文が消えたかで見る。以前はサービスごとに書いていて、
//   400ms だけ・書き込んだ古い欄だけを見る所が残り、届いているのに「残っています」と出て二重投稿を誘っていた。
// @layer L1 — 今見えている欄の文字を読むだけ
import { waitUntilEditorReflectsSubmit } from '../commentSubmitConfirm.js';

/** 押したあとも同じ文が公式の欄に残っているときの理由コード */
const STILL_IN_BOX = 'still-in-box';
/** ルールへの同意を求める窓が出て止まっているときの理由コード(押す前に止まったときも同じ理由を出すので、押したかは pressed で見る) */
const CHAT_RULES = 'chat-rules';
/** 同意の窓を見始める回(0・70・150・280ms のあと、700ms から)。速く送れたときに窓の有無で失敗にしない */
const RULES_CHECK_FROM_READ = 5;

/**
 * 入力欄の見える文字。ゼロ幅スペースは無視する（Slate が残すことがある）。
 * @param {Element | null | undefined} el
 * @returns {string}
 */
export function normalizeChatInputText(el) {
  if (!el) return '';
  const raw = el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement ? el.value : el.textContent;
  return String(raw ?? '').replace(/\u200B/g, '').trim();
}

/**
 * 押したあと、公式の欄から文が消えるのを待つ。欄は送信後に作り直されることがあるので毎回探し直す。
 * 欄ごと消えて戻らないときは「残っています」と言えないので、送れた扱いにして boxGone を付ける。
 * @param {{
 *   text: string,
 *   written: Element,
 *   findBox: () => Element | null,
 *   rulesOpen?: () => boolean,
 *   sleep?: (ms: number) => Promise<void>
 * }} opts written は文を書き込んだ欄、findBox は今の公式の欄の探し方(サービスごと)。
 *   rulesOpen は同意の窓が出ているか。出ていれば最後まで待たずに知らせる(横の欄は5秒で待つのをやめ、理由が届かないため)
 * @returns {Promise<{ ok: boolean, reason: string, boxGone: boolean, pressed?: boolean }>}
 */
export async function confirmChatSent({ text, written, findBox, rulesOpen, sleep }) {
  let reads = 0;
  let stoppedByRules = false;
  const currentBox = () => findBox() || (written.isConnected ? written : null);
  const cleared = await waitUntilEditorReflectsSubmit({
    expectedNormalized: text,
    readNormalized: () => {
      const box = currentBox();
      const current = box ? normalizeChatInputText(box) : text; // 欄が無いのは作り直しの途中。次の欄が出るまで待つ
      reads += 1;
      stoppedByRules = !!box && current === text && reads >= RULES_CHECK_FROM_READ && !!rulesOpen?.();
      if (stoppedByRules) return ''; // 待つのをここで終える
      return current;
    },
    ...(sleep ? { sleep } : {}),
  });
  if (stoppedByRules) return { ok: false, reason: CHAT_RULES, boxGone: false, pressed: true };
  const boxGone = !cleared && !currentBox();
  const ok = cleared || boxGone;
  return { ok, reason: ok ? '' : STILL_IN_BOX, boxGone };
}

/**
 * 送信をもう押した結果か。押したあとの失敗を別のタブでやり直すと、同じ文が2回流れる。
 * @param {{ ok?: boolean, reason?: string, pressed?: boolean } | null | undefined} res
 */
export function chatSendWasPressed(res) {
  return Boolean(res && (res.ok || res.reason === STILL_IN_BOX || res.pressed));
}

/**
 * 同じ文を送っている最中にもう一度頼まれたら、新しく押さずに先の結果を返す。
 * 横の欄は5秒で待つのをやめるが、ページ側はまだ送っていることがある。
 * @returns {<T>(key: string, send: () => Promise<T>) => Promise<T>}
 */
export function createSendOnce() {
  /** @type {Map<string, Promise<any>>} */
  const inFlight = new Map();
  return (key, send) => {
    const running = inFlight.get(key);
    if (running) return running;
    const p = send().finally(() => inFlight.delete(key));
    inFlight.set(key, p);
    return p;
  };
}
