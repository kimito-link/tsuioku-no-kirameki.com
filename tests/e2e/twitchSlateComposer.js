// twitchSlateComposer.js — Twitch の公式チャット欄の代わり(2026-12-25 に本物のページで測った動きを写した形)。
//   beforeinput と paste だけを中の値へ取り込み、execCommand の文字は画面に出るだけで値は空のまま。
//   送信用の値は少し遅れて入り、値が空なら押しても黙って何もしない。送れた文は window.__sent に積む。
//   __needRules を true にすると、ルールに同意していない人の画面になる(2026-12-26 に本物の maimaittv で測った動き):
//   欄にフォーカスしたとたんに同意の窓が出て、欄は contenteditable="false"・ボタンは disabled になる。
export const TWITCH_SLATE_COMPOSER = `<div role="textbox" data-a-target="chat-input" data-test-selector="chat-input" data-slate-editor="true" data-slate-node="value" contenteditable="true" id="in" style="min-width:200px;min-height:20px"></div>
<button data-a-target="chat-send-button" id="send">チャット</button>
<script>
{
  const box = document.getElementById('in');
  let model = '';
  let value = '';
  let selected = '';
  window.__sent = [];
  document.addEventListener('selectionchange', () => setTimeout(() => { selected = String(getSelection()); }, 100));
  // フォーカスが移った直後は、Slate が前のカーソル位置(文の末尾)を戻す(2026-12-25 実測: 全選択が外れ、末尾の1文字だけ消える)
  box.addEventListener('focus', () => {
    if (!window.__needRules || document.getElementById('rules')) return;
    box.setAttribute('contenteditable', 'false');
    document.getElementById('send').disabled = true;
    const agree = document.createElement('button');
    agree.id = 'rules';
    agree.dataset.testSelector = 'chat-rules-ok-button';
    agree.textContent = '同意する';
    agree.addEventListener('click', () => {
      window.__needRules = false;
      agree.remove();
      box.setAttribute('contenteditable', 'true');
      document.getElementById('send').disabled = false;
    });
    box.after(agree);
  });
  box.addEventListener('focus', () => setTimeout(() => {
    if (!box.firstChild) return;
    getSelection().selectAllChildren(box);
    getSelection().collapseToEnd();
  }, 60));
  const commit = (next) => {
    model = next;
    selected = '';
    box.textContent = model;
    setTimeout(() => { value = model; }, 145);
  };
  const insert = (text) => commit((selected && selected === model ? '' : model) + text);
  box.addEventListener('beforeinput', (e) => {
    if (e.isTrusted) return;
    e.preventDefault();
    if (e.inputType === 'insertText') insert(e.data);
    else if (e.inputType.startsWith('delete')) commit(selected === model ? '' : model.slice(0, -1));
  });
  box.addEventListener('paste', (e) => {
    e.preventDefault();
    insert(e.clipboardData.getData('text/plain'));
  });
  document.getElementById('send').addEventListener('click', () => {
    if (!value.trim()) return;
    window.__sent.push(value);
    value = '';
    commit('');
  });
}
</script>`;
