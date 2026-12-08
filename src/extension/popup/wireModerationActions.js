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
  /** @type {HTMLDialogElement | null} */
  let dlg = null;
  const ensureDialog = () => {
    if (dlg) return dlg;
    dlg = doc.createElement('dialog');
    dlg.className = 'nl-mod-dialog';
    dlg.innerHTML = '<p class="nl-mod-dialog__q"></p><p class="nl-mod-dialog__note"></p><p class="nl-mod-dialog__result" hidden></p><div class="nl-mod-dialog__btns"></div>';
    const st = doc.createElement('style');
    st.textContent = `
      .nl-mod-dialog { max-width: min(92vw, 360px); padding: 12px 14px; border: 1px solid var(--nl-border, #ccc); border-radius: 8px; background: var(--nl-bg, #fff); color: var(--nl-text, #222); font-size: 13px; }
      .nl-mod-dialog::backdrop { background: rgb(0 0 0 / 40%); }
      .nl-mod-dialog p { margin: 0 0 8px; line-height: 1.5; }
      .nl-mod-dialog__q { font-weight: 700; }
      .nl-mod-dialog__note { font-size: 12px; opacity: 0.85; }
      .nl-mod-dialog__btns { display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end; }
      .nl-mod-dialog__btns button { padding: 4px 12px; font: inherit; cursor: pointer; }
      .nl-mod-dialog__btns .nl-mod-dialog__danger { border: 1px solid #c0392b; border-radius: 4px; background: #c0392b; color: #fff; font-weight: 700; }
    `;
    doc.head.append(st);
    doc.body.append(dlg);
    return dlg;
  };

  /**
   * @param {{ q: string, note: string, buttons: { label: string, danger?: boolean, run?: () => void | Promise<void> }[] }} view
   */
  const show = (view) => {
    const d = ensureDialog();
    /** @type {HTMLElement} */ (d.querySelector('.nl-mod-dialog__q')).textContent = view.q;
    const note = /** @type {HTMLElement} */ (d.querySelector('.nl-mod-dialog__note'));
    note.textContent = view.note;
    note.hidden = !view.note;
    /** @type {HTMLElement} */ (d.querySelector('.nl-mod-dialog__result')).hidden = true;
    const box = /** @type {HTMLElement} */ (d.querySelector('.nl-mod-dialog__btns'));
    box.replaceChildren(
      ...view.buttons.map((b) => {
        const el = doc.createElement('button');
        el.type = 'button';
        el.textContent = b.label;
        if (b.danger) el.className = 'nl-mod-dialog__danger';
        el.addEventListener('click', () => {
          if (!b.run) d.close();
          else void b.run();
        });
        return el;
      }),
    );
    if (!d.open) d.showModal();
  };

  /** @param {string} text */
  const showResult = (text) => {
    const d = ensureDialog();
    const r = /** @type {HTMLElement} */ (d.querySelector('.nl-mod-dialog__result'));
    r.textContent = text;
    r.hidden = false;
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
      buttons: [
        { label: 'やめる' },
        {
          label: action === 'ban' ? 'BAN する' : 'タイムアウトする',
          danger: true,
          run: async () => {
            const res = await send(target, action);
            if (!res?.ok) {
              show({ q: moderationConfirmText(action, who), note: failText(res), buttons: [{ label: '閉じる' }] });
              return;
            }
            show({
              q: action === 'ban' ? `${who} を BAN するコマンドを送りました。` : `${who} をタイムアウトするコマンドを送りました。`,
              note: '効いたかは配信のチャット欄に出るお知らせで確かめてください。',
              buttons: [
                { label: '閉じる' },
                ...(plan.canUndo
                  ? [{
                    label: '取り消す',
                    run: async () => {
                      const r = await send(target, undo);
                      showResult(r?.ok ? '取り消しのコマンドを送りました。' : failText(r));
                    },
                  }]
                  : []),
              ],
            });
          },
        },
      ],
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
        show({ q: res?.ok ? `${who} のコメントのメニューを開きました。` : `${who} のメニューを開けませんでした。`, note: res?.ok ? plan.note : failText(res), buttons: [{ label: '閉じる' }] });
      });
      return;
    }
    if (act === 'page' && plan.how === 'open-page') {
      show({ q: `${who} のページを開きますか？`, note: plan.note, buttons: [{ label: 'やめる' }, { label: 'ページを開く', run: () => { io.openUrl(plan.url); dlg?.close(); } }] });
      return;
    }
    if (act === 'guide' && plan.how === 'guide') {
      show({ q: `${who} を BAN するには`, note: plan.note, buttons: [{ label: '閉じる' }] });
    }
  });
}
