// pageTranslateProbe.js — 拡張の部品の文字が、ページ翻訳などで書き換わっていないかを見る計器。
//   2026-12-23 りんく: TikTok の会場で「送信」が「応募」になっていたが、状態ページには何も出なかった。
//   見分け方は2つ。Chrome のページ翻訳は、書き換えた文字を <font> で包む(拡張の部品は <font> を使わない)。
//   もう1つは、いつも同じ文字のボタン(setFixedLabel)の文字が控えと違うこと。
//   赤のとき直す場所は noPageTranslate.js(印の付け忘れ)。
// @layer L1 — DOM を読むだけ。保存は渡された save に任せる

/** 会場と横の欄で別々に書く(同時に書いても消し合わない)。中身は件数・ボタンの文字・サイト名だけ。 */
export const KEY_PAGE_TRANSLATE_DIAG_VENUE = 'nls_page_translate_diag_venue_v1';
export const KEY_PAGE_TRANSLATE_DIAG_PANEL = 'nls_page_translate_diag_panel_v1';

// 会場を開くと html にも nlsb- の印が付くので、html と body は除く(除かないとページ全部を数える)
const OWN_UI = '[id^="nl"]:not(html, body), [class^="nl"]:not(html, body)';
const SAMPLE_FROM = 'button, summary, label, h1, h2, h3';
const CHECK_EVERY_MS = 20_000;
/** 翻訳はページを上から順に書き換えるので、始まってから少し待って数える */
const AFTER_TRANSLATE_MS = 3_000;
/** 数が変わらなくても書き直す間隔。開いているページの控えが古くならないようにする */
const RESAVE_MS = 2 * 60_000;
/** これより新しい控えは、いま開いているページとみなす */
const OPEN_MS = 5 * 60_000;
const KEEP_MS = 24 * 60 * 60_000;
const MAX_PAGES = 20;

/** Chrome はページ翻訳中、html に translated-ltr を付ける @param {Document} doc */
const isTranslated = (doc) => /\btranslated-(?:ltr|rtl)\b/.test(doc.documentElement.className);

/**
 * @param {Document} doc
 * @param {{ wholePage: boolean }} opts wholePage = 拡張だけの画面(全部が拡張の部品)
 * @returns {{ translated: boolean, rewritten: number, samples: string[] }}
 */
export function readPageTranslate(doc, { wholePage }) {
  const wrapped = [...doc.getElementsByTagName('font')].filter((f) => (wholePage || f.closest(OWN_UI))
    && !f.parentElement?.closest('font') && f.textContent?.trim());
  const relabeled = [...doc.querySelectorAll('[data-nls-label]')]
    .filter((el) => el.textContent !== el.getAttribute('data-nls-label') && !wrapped.some((f) => el.contains(f)));
  // 例に出すのはボタンや見出しの文字だけ(コメントや名前は残さない)
  const samples = [...wrapped.filter((f) => f.closest(SAMPLE_FROM)), ...relabeled]
    .slice(0, 3).map((el) => String(el.textContent).trim().slice(0, 12));
  return {
    translated: isTranslated(doc),
    rewritten: wrapped.length + relabeled.length,
    samples,
  };
}

/** 見張っているページ(会場を作り直しても、見張りは1つのまま) @type {WeakSet<Document>} */
const watched = new WeakSet();

/**
 * 部品をページに足したあとに呼ぶ(先に呼ぶと、最初の1回が必ず0になる)。
 * @param {{ doc: Document, wholePage: boolean, save: (rec: any) => Promise<boolean> }} deps save は書けたら true
 */
export function installPageTranslateProbe({ doc, wholePage, save }) {
  if (watched.has(doc)) return;
  watched.add(doc);
  let savedSig = '';
  let savedAt = 0;
  /** @type {any} */
  let lastBad = null;
  const check = async () => {
    const now = { at: Date.now(), site: wholePage ? '' : doc.location.hostname, ...readPageTranslate(doc, { wholePage }) };
    if (now.rewritten > 0) lastBad = now;
    const sig = `${now.translated}|${now.rewritten}`;
    if (sig === savedSig && now.at - savedAt < RESAVE_MS) return;
    if (!await save({ ...now, lastBad })) return;
    savedSig = sig;
    savedAt = now.at;
  };
  void check();
  setInterval(check, CHECK_EVERY_MS);
  let wasTranslated = isTranslated(doc);
  new MutationObserver(() => {
    if (isTranslated(doc) === wasTranslated) return;
    wasTranslated = !wasTranslated;
    setTimeout(check, AFTER_TRANSLATE_MS);
  }).observe(doc.documentElement, { attributes: true, attributeFilter: ['class'] });
}

/**
 * 控えはページごとに分ける。1つにすると、別のタブの「0か所」が書き換わりを消してしまう。
 * @param {{ get: (k: string) => Promise<any>, set: (o: any) => Promise<any> }} area
 * @param {string} key
 */
export function pageTranslateSaver(area, key) {
  const pageId = Math.random().toString(36).slice(2, 10);
  return async (/** @type {any} */ rec) => {
    try {
      const prev = Object.entries((await area.get(key))?.[key]?.pages ?? {});
      const kept = prev.filter(([id, r]) => id !== pageId && rec.at - r.at < KEEP_MS)
        .sort(([, a], [, b]) => b.at - a.at).slice(0, MAX_PAGES - 1);
      await area.set({ [key]: { pages: Object.fromEntries([[pageId, rec], ...kept]) } });
      return true;
    } catch {
      return false; // 計器が書けなくても画面は動く。次の見回りでまた書く
    }
  };
}

/**
 * 状態ページのカード。
 * @param {{ venue?: any, panel?: any }|null|undefined} diag
 * @param {number} nowMs
 * @returns {import('./healthCells.js').HealthCell}
 */
export function pageTranslateCell(diag, nowMs) {
  const recs = [['会場', diag?.venue], ['横の欄', diag?.panel]].flatMap(([name, d]) => Object.values(d?.pages ?? {})
    .filter((r) => nowMs - r.at < KEEP_MS)
    .map((r) => ({ name, r, open: nowMs - r.at < OPEN_MS })));
  const say = (/** @type {string} */ name, /** @type {any} */ r) =>
    `${name}${r.site ? `(${r.site})` : ''}で${r.rewritten}か所${r.samples?.length ? `。例「${r.samples.join('」「')}」` : ''}`;
  const list = (/** @type {string[]} */ texts) => [...new Set(texts)].slice(0, 3).join('、');
  const now = recs.filter(({ r, open }) => open && r.rewritten > 0).map(({ name, r }) => say(name, r));
  const before = recs.filter(({ r }) => r.lastBad && nowMs - r.lastBad.at < KEEP_MS).map(({ name, r }) => say(name, r.lastBad));
  /** @type {['ok'|'warn'|'bad'|'na', string]} */
  const [level, text] = !recs.length ? ['na', '—']
    : now.length ? ['bad', `${list(now)}。ブラウザのページ翻訳を切ると戻ります`]
      : before.length ? ['warn', `いまは0か所。24時間以内に${list(before)}`]
        : ['ok', recs.some(({ r, open }) => open && r.translated) ? 'ページ翻訳中でも0か所' : '0か所'];
  return { id: 'page-translate', label: '文字の書き換わり', kind: 'state', value: null, level, text };
}
