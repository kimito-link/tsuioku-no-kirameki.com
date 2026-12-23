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
const KEEP_BAD_MS = 24 * 60 * 60 * 1000;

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

/**
 * @param {{ doc: Document, wholePage: boolean, save: (rec: any) => unknown }} deps
 */
export function installPageTranslateProbe({ doc, wholePage, save }) {
  let lastSig = '';
  const check = () => {
    const r = readPageTranslate(doc, { wholePage });
    const sig = `${r.translated}|${r.rewritten}`;
    if (sig === lastSig) return;
    lastSig = sig;
    save({ at: Date.now(), site: wholePage ? '' : doc.location.hostname, ...r });
  };
  check();
  setInterval(check, CHECK_EVERY_MS);
  let wasTranslated = isTranslated(doc);
  new MutationObserver(() => {
    if (isTranslated(doc) === wasTranslated) return;
    wasTranslated = !wasTranslated;
    setTimeout(check, AFTER_TRANSLATE_MS);
  }).observe(doc.documentElement, { attributes: true, attributeFilter: ['class'] });
}

/**
 * 控えを保存する。前に書き換わっていた記録は、正常に戻っても1日だけ残す(後から状態ページを開いても分かるように)。
 * @param {{ get: (k: string) => Promise<any>, set: (o: any) => Promise<any> }} area
 * @param {string} key
 */
export function pageTranslateSaver(area, key) {
  return async (/** @type {any} */ rec) => {
    try {
      const prev = (await area.get(key))?.[key];
      const lastBad = rec.rewritten > 0 ? rec : prev?.rewritten > 0 ? prev : prev?.lastBad;
      await area.set({ [key]: { ...rec, lastBad: lastBad ? { ...lastBad, lastBad: null } : null } });
    } catch { /* 計器が書けなくても画面は動く */ }
  };
}

/**
 * 状態ページのカード。
 * @param {{ venue?: any, panel?: any }|null|undefined} diag
 * @param {number} nowMs
 * @returns {import('./healthCells.js').HealthCell}
 */
export function pageTranslateCell(diag, nowMs) {
  const recs = [['会場', diag?.venue], ['横の欄', diag?.panel]].filter(([, r]) => Number(r?.at) > 0);
  const recent = (/** @type {any} */ r) => r?.rewritten > 0 && nowMs - r.at < KEEP_BAD_MS;
  const say = (/** @type {string} */ name, /** @type {any} */ r) =>
    `${name}${r.site ? `(${r.site})` : ''}で${r.rewritten}か所${r.samples?.length ? `。例「${r.samples.join('」「')}」` : ''}`;
  const now = recs.filter(([, r]) => recent(r)).map(([n, r]) => say(n, r));
  const before = recs.filter(([, r]) => recent(r.lastBad)).map(([n, r]) => say(n, r.lastBad));
  /** @type {['ok'|'warn'|'bad'|'na', string]} */
  const [level, text] = !recs.length ? ['na', '—']
    : now.length ? ['bad', `${now.join('、')}。ブラウザのページ翻訳を切ると戻ります`]
      : before.length ? ['warn', `いまは0か所。24時間以内に${before.join('、')}`]
        : ['ok', recs.some(([, r]) => r.translated) ? 'ページ翻訳中でも0か所' : '0か所'];
  return { id: 'page-translate', label: '文字の書き換わり', kind: 'state', value: null, level, text };
}
