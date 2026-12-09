/**
 * self-update.js — 開発中（展開して読み込んだ）拡張が、作業フォルダの新しい版に自分で入れ替わる。
 *
 *   役割: service worker が数分おきに作業フォルダの manifest.json を読み、動いている版より新しければ
 *         chrome.runtime.reload() する（chrome://extensions の 🔄 と同じ）。
 *   使い方: このファイルを拡張の sw/ などへそのまま写し、README.md の「入れ方」どおり3か所で呼ぶ。
 *   なぜ要るか: AI は 🔄 を押せない（普段の Chrome にリモートデバッグでつながない決まり・画面操作も不可）。
 *         そのため更新のたびに人へ「🔄 を押して」と頼んでいた。git pull だけで入れ替わるようにする。
 *
 *   守ること:
 *   ・版が上がったときだけ読み込み直す（同じ版・古い版には戻さない）。
 *     追憶で足した差分: フォルダに revert-to.json(戻す先の版)があり、その版がフォルダの版と同じときだけ古い版へ戻る。
 *   ・拡張の画面（タブ・ポップアップ）を前面で使っている間は待つ（打ちかけの入力を消さない）。次の見回りでまた見る。
 *   ・ストアから入れた拡張（manifest に update_url）では何もしない（ストアの更新に任せる）。
 *   ・入れ替わった時刻と前後の版を chrome.storage.local の selfUpdateLast に残す（後から確かめるため）。
 *
 *   出典: 君斗りんくのAI返信サジェスト 7.8.121（kimito-link-reply-suggest PR #110 の sw/self-update.js）。
 *   キットで変えた点: 前面判定を chrome.runtime.getContexts（Chrome 116+）優先にした。tabs 権限が無いと
 *   tab.url が見えない場合があり、元の「url で見分ける」は普段の Chrome で未確認だったため。
 *   追憶で足した差分: 前面判定でサイトに埋め込んだ拡張の iframe(frameId≠0)を数えない(下の extensionPageInFront)。
 *   ★配布境界をまたぐ意図的な複製（拡張は自分のフォルダの外を import できない）。直すときはキットの正本を先に直す。
 */
export const SELF_UPDATE_ALARM = 'self-update-check';
export const SELF_UPDATE_PERIOD_MINUTES = 2;

/** '7.8.118' と '7.8.119' を比べる。a が新しければ正。 */
export function compareVersions(a, b) {
  const pa = String(a || '').split('.').map((x) => parseInt(x, 10) || 0);
  const pb = String(b || '').split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}

/** 拡張の画面を前面で使っているか（使っていれば再読み込みを待つ）。判定できないときは「使っていない」。 */
export async function extensionPageInFront() {
  try {
    const active = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    // getContexts は自分の拡張の画面だけを返し、tabs 権限が無くても tabId が分かる
    if (chrome.runtime.getContexts) {
      const ctx = await chrome.runtime.getContexts({ contextTypes: ['TAB', 'POPUP'] });
      if (ctx.some((c) => c.contextType === 'POPUP')) return true;
      const ids = new Set(active.map((t) => t.id));
      // 追憶の差分(キットへ戻す予定): サイトのページに埋め込んだ拡張の iframe(frameId≠0)は数えない。
      //   数えると、拡張の iframe を埋め込んだタブが前面にある間ずっと「使っている」になり入れ替わらない
      //   (PC 試験で実際に止まった: watch ページの popup.html?inline=1)。
      return ctx.some((c) => ids.has(c.tabId) && !(Number(c.frameId) > 0));
    }
    const origin = chrome.runtime.getURL('');
    return active.some((t) => String(t.url || t.pendingUrl || '').startsWith(origin));
  } catch (_) {
    return false;
  }
}

/** 横の欄(サイドパネル)を「使っている」とみなして待つ見回りの回数の上限(2分おき×3=約6分)。 */
export const SIDE_PANEL_WAIT_MAX = 3;
const SIDE_PANEL_WAITS_KEY = 'selfUpdateSidePanelWaits';

/**
 * 追憶の差分(キットへ戻す予定): 前面の窓で横の欄(SIDE_PANEL)を開いているか。
 *   横の欄は開きっぱなしで使う人が多いので、ずっと待つと入れ替わらない。そのため checkForNewVersion は
 *   最大 SIDE_PANEL_WAIT_MAX 回だけ待つ(打ちかけのコメントを消しにくくしつつ、更新は必ず届く)。
 */
export async function sidePanelInFront() {
  try {
    if (!chrome.runtime.getContexts) return false;
    const ctx = await chrome.runtime.getContexts({ contextTypes: ['SIDE_PANEL'] });
    if (!ctx.length) return false;
    const active = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    const wins = new Set(active.map((t) => t.windowId));
    return ctx.some((c) => c.contextType === 'SIDE_PANEL' && c.windowId != null && wins.has(c.windowId));
  } catch (_) {
    return false;
  }
}

async function readSidePanelWaits() {
  try {
    const area = chrome.storage.session || chrome.storage.local;
    const got = await area.get(SIDE_PANEL_WAITS_KEY);
    return Number(got?.[SIDE_PANEL_WAITS_KEY]) || 0;
  } catch (_) {
    return 0;
  }
}
async function writeSidePanelWaits(n) {
  try {
    const area = chrome.storage.session || chrome.storage.local;
    await area.set({ [SIDE_PANEL_WAITS_KEY]: n });
  } catch (_) {
    /* 数えられなくても入れ替わりは止めない */
  }
}

/** 配布側が置く「この版へ戻す」の印を読む。無い・読めないときは ''(戻さない)。 */
async function readRevertTo(deps) {
  try {
    const read = deps.fetchRevert || (async () => (await fetch(chrome.runtime.getURL('revert-to.json'), { cache: 'no-store' })).json());
    return String((await read())?.version || '');
  } catch (_) {
    return '';
  }
}

/**
 * 見回り1回。戻り値: { action: 'store'|'same'|'busy'|'reload'|'error', running, onDisk }。
 * deps は試験用（fetchManifest / inFront / reload）。
 */
export async function checkForNewVersion(deps = {}) {
  const running = chrome.runtime.getManifest();
  if (running.update_url) return { action: 'store', running: running.version };
  let onDisk = '';
  try {
    const read = deps.fetchManifest || (async () => {
      const res = await fetch(chrome.runtime.getURL('manifest.json'), { cache: 'no-store' });
      return res.json();
    });
    onDisk = String((await read()).version || '');
  } catch (e) {
    return { action: 'error', running: running.version, error: String(e?.message || e) };
  }
  if (!onDisk || compareVersions(onDisk, running.version) === 0) return { action: 'same', running: running.version, onDisk };
  // 古い版へ戻るのは、配布側が「この版へ戻す」と書いた印(revert-to.json)がフォルダにあるときだけ(scripts/update-ext.mjs の固定)。
  if (compareVersions(onDisk, running.version) < 0 && (await readRevertTo(deps)) !== onDisk) return { action: 'same', running: running.version, onDisk };
  if (await (deps.inFront || extensionPageInFront)()) return { action: 'busy', running: running.version, onDisk };
  if (await (deps.sidePanelInFront || sidePanelInFront)()) {
    const waits = await readSidePanelWaits();
    if (waits < SIDE_PANEL_WAIT_MAX) {
      await writeSidePanelWaits(waits + 1);
      return { action: 'busy', running: running.version, onDisk, sidePanelWaits: waits + 1 };
    }
  }
  await writeSidePanelWaits(0);
  await chrome.storage.local.set({ selfUpdateLast: { at: Date.now(), from: running.version, to: onDisk } });
  (deps.reload || (() => chrome.runtime.reload()))();
  return { action: 'reload', running: running.version, onDisk };
}

export function scheduleSelfUpdateCheck() {
  chrome.alarms.create(SELF_UPDATE_ALARM, { periodInMinutes: SELF_UPDATE_PERIOD_MINUTES });
}
