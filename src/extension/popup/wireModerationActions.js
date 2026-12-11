/**
 * 横の欄「ネガティブ寄りの人」の BAN・タイムアウトのボタン(正本の判断は src/lib/moderationActions.js)。
 * 押し間違い防止: タイムアウト・BAN は必ず確かめの窓を通す。送ったあとは同じ窓から取り消せる(できるサービスだけ)。
 * @module wireModerationActions
 */
import { moderationConfirmText, moderationPlanOf } from '../../lib/moderationActions.js';
import { moderationTargetOf } from '../../lib/moderationTarget.js';

/** @type {Record<string, string>} */
const REASON_TEXT = {
  'no-tab': '配信のタブが見つかりません。配信のページを開いてからもう一度押してください。',
  'not-signed-in': '配信のページでログインしていません。',
  'not-moderator': 'このアカウントは配信者でもモデレーターでもないので送りませんでした。',
  'mod-unknown': 'モデレーターか確かめられなかったので送りませんでした。配信のページの公式の画面から操作してください。',
  'no-message': 'その人のコメントがチャット欄に見当たりません。チャット欄を開いてからもう一度押してください。',
  'no-menu': 'その人のコメントのメニューを開けませんでした。チャット欄のコメントにマウスを乗せ、右の「︙」から操作してください。',
  unsupported: 'このサービスでは使えません。',
};

/**
 * @param {Document} doc
 * @param {{ sendToWatchTab: (msg: Record<string, unknown>) => Promise<{ ok?: boolean, reason?: string, error?: string } | null | undefined>, openUrl: (url: string) => void }} io
 */
export function wireModerationActions(doc, io) {
  // 窓は popup.html の <dialog id="nlModDialog">(「やめる」「閉じる」は form method="dialog" で閉じる)。
  const dlg = /** @type {HTMLDialogElement | null} */ (doc.getElementById('nlModDialog'));
  if (!dlg) return;
  const q = /** @type {HTMLElement} */ (dlg.querySelector('.nl-mod-dialog__q'));
  const note = /** @type {HTMLElement} */ (dlg.querySelector('.nl-mod-dialog__note'));
  const result = /** @type {HTMLElement} */ (dlg.querySelector('.nl-mod-dialog__result'));
  const cancelBtn = /** @type {HTMLButtonElement} */ (dlg.querySelector('[value="cancel"]'));
  const closeBtn = /** @type {HTMLButtonElement} */ (dlg.querySelector('[value="close"]'));
  const runBtn = /** @type {HTMLButtonElement} */ (dlg.querySelector('[data-mod-run]'));
  const undoBtn = /** @type {HTMLButtonElement} */ (dlg.querySelector('[data-mod-undo]'));
  /** @type {(() => void | Promise<void>) | null} */
  let onRun = null;
  /** @type {(() => void | Promise<void>) | null} */
  let onUndo = null;
  // 送っている間はもう一度押しても送らない(返事を待つ間に押し直すと、BAN のコマンドが何回も打たれる)
  let busy = false;
  /**
   * @param {HTMLButtonElement} btn
   * @param {() => (() => void | Promise<void>) | null} pick
   */
  const once = (btn, pick) => async () => {
    const fn = pick();
    if (busy || !fn) return;
    busy = true;
    btn.disabled = true;
    try {
      await fn();
    } finally {
      busy = false;
      btn.disabled = false;
    }
  };
  runBtn.addEventListener('click', once(runBtn, () => onRun));
  undoBtn.addEventListener('click', once(undoBtn, () => onUndo));

  /**
   * run がある窓は「やめる」+実行、無い窓は「閉じる」(+取り消せるときは「取り消す」)。
   * @param {{ q: string, note: string, run?: { label: string, go: () => void | Promise<void> }, undo?: () => void | Promise<void> }} view
   */
  const show = (view) => {
    q.textContent = view.q;
    note.textContent = view.note;
    note.hidden = !view.note;
    result.hidden = true;
    onRun = view.run?.go || null;
    onUndo = view.undo || null;
    runBtn.textContent = view.run?.label || '';
    runBtn.hidden = !view.run;
    cancelBtn.hidden = !view.run;
    closeBtn.hidden = !!view.run;
    undoBtn.hidden = !view.undo;
    if (!dlg.open) dlg.showModal();
  };

  /** @param {string} text */
  const showResult = (text) => {
    result.textContent = text;
    result.hidden = false;
  };

  /** @param {{ ok?: boolean, reason?: string, error?: string } | null | undefined} res */
  const failText = (res) => REASON_TEXT[String(res?.reason || '')] || String(res?.error || '') || '送れませんでした。';

  /**
   * @param {import('../../lib/moderationActions.js').ModerationTarget} target
   * @param {'timeout' | 'ban' | 'untimeout' | 'unban' | 'menu'} action
   */
  const send = async (target, action) => {
    try {
      return await io.sendToWatchTab({ type: 'NLS_MODERATE', action, target });
    } catch (e) {
      return { ok: false, error: String(/** @type {any} */ (e)?.message || e) };
    }
  };

  /**
   * @param {import('../../lib/moderationActions.js').ModerationTarget} target
   * @param {string} who
   * @param {'timeout' | 'ban'} action
   * @param {ReturnType<typeof moderationPlanOf>} plan
   */
  const confirmAndRun = (target, who, action, plan) => {
    const undo = action === 'timeout' ? 'untimeout' : 'unban';
    show({
      q: moderationConfirmText(action, who),
      note: `${plan.platformName} のチャットに公式のコマンドを送ります。${plan.note}`,
      run: {
        label: action === 'ban' ? 'BAN する' : 'タイムアウトする',
        go: async () => {
          const res = await send(target, action);
          if (!res?.ok) {
            show({ q: moderationConfirmText(action, who), note: failText(res) });
            return;
          }
          show({
            q: action === 'ban' ? `${who} を BAN するコマンドを送りました。` : `${who} をタイムアウトするコマンドを送りました。`,
            note: '効いたかは配信のチャット欄に出るお知らせで確かめてください。',
            undo: plan.canUndo
              ? async () => {
                const r = await send(target, undo);
                showResult(r?.ok ? '取り消しのコマンドを送りました。' : failText(r));
              }
              : undefined,
          });
        },
      },
    });
  };

  doc.addEventListener('click', (ev) => {
    const btn = /** @type {HTMLElement | null} */ (/** @type {HTMLElement} */ (ev.target)?.closest?.('[data-nl-mod]'));
    if (!btn) return;
    ev.preventDefault();
    const who = String(btn.dataset.name || '');
    const target = moderationTargetOf(btn.dataset.uid, who);
    const plan = moderationPlanOf(target);
    const act = String(btn.dataset.nlMod || '');
    if (!target || plan.how === 'none') return;
    if ((act === 'timeout' || act === 'ban') && plan.how === 'chat-command') {
      confirmAndRun(target, who, act, plan);
      return;
    }
    if (act === 'menu' && plan.how === 'chat-menu') {
      void send(target, 'menu').then((res) => {
        show({ q: res?.ok ? `${who} のコメントのメニューを開きました。` : `${who} のメニューを開けませんでした。`, note: res?.ok ? plan.note : failText(res) });
      });
      return;
    }
    if (act === 'page' && plan.how === 'open-page') {
      show({ q: `${who} のページを開きますか？`, note: plan.note, run: { label: 'ページを開く', go: () => { io.openUrl(plan.url); dlg.close(); } } });
      return;
    }
    if (act === 'guide' && plan.how === 'guide') {
      show({ q: `${who} を BAN するには`, note: plan.note });
    }
  });
}
