/** @vitest-environment happy-dom */
import { beforeEach, describe, expect, it } from 'vitest';
import { setFixedLabel } from './noPageTranslate.js';
import { pageTranslateCell, pageTranslateSaver, readPageTranslate } from './pageTranslateProbe.js';

const NOW = Date.UTC(2026, 11, 23);
/** Chrome のページ翻訳が書き換えたあとの形 */
const translated = (text) => `<font style="vertical-align: inherit;"><font style="vertical-align: inherit;">${text}</font></font>`;

beforeEach(() => {
  document.documentElement.className = '';
  document.body.innerHTML = '';
});

describe('文字の書き換わりを数える', () => {
  it('会場の「送信」が「応募」になったら1か所。ページ本文の翻訳は数えない', () => {
    document.documentElement.className = 'nlsb-venue-open translated-ltr';
    document.body.innerHTML = `<p>${translated('こんにちは')}</p><div id="nlsb-root"><button>送信</button></div>`;
    const btn = document.querySelector('button');
    setFixedLabel(btn, '送信');
    expect(readPageTranslate(document, { wholePage: false })).toEqual({ translated: true, rewritten: 0, samples: [] });
    btn.innerHTML = translated('応募');
    expect(readPageTranslate(document, { wholePage: false })).toEqual({ translated: true, rewritten: 1, samples: ['応募'] });
  });

  it('<font> を使わずに文字だけ変えられても、控えと違えば数える', () => {
    document.body.innerHTML = '<div id="nlsb-root"><button></button></div>';
    const btn = document.querySelector('button');
    setFixedLabel(btn, '送信');
    btn.textContent = 'Submit';
    expect(readPageTranslate(document, { wholePage: false })).toMatchObject({ rewritten: 1, samples: ['Submit'] });
  });

  it('コメントや名前の文字は例に残さない', () => {
    document.body.innerHTML = `<div class="nl-lane"><span>${translated('だれかの名前')}</span></div>`;
    expect(readPageTranslate(document, { wholePage: true })).toMatchObject({ rewritten: 1, samples: [] });
  });
});

describe('状態ページのカード', () => {
  const area = () => {
    const bag = {};
    return { bag, get: async (k) => ({ [k]: bag[k] }), set: async (o) => { Object.assign(bag, structuredClone(o)); } };
  };

  it('まだ見ていなければ未測定、0なら緑', () => {
    expect(pageTranslateCell(null, NOW).level).toBe('na');
    expect(pageTranslateCell({ venue: { at: NOW, translated: true, rewritten: 0 } }, NOW)).toMatchObject({ level: 'ok', text: 'ページ翻訳中でも0か所' });
  });

  it('書き換わったら赤で、場所と文字を出す。直ったあとも1日は黄色で残す', async () => {
    const a = area();
    const save = pageTranslateSaver(a, 'k');
    await save({ at: NOW, site: 'www.tiktok.com', translated: true, rewritten: 2, samples: ['応募', '動き'] });
    const bad = pageTranslateCell({ venue: a.bag.k }, NOW);
    expect(bad.level).toBe('bad');
    expect(bad.text).toContain('会場(www.tiktok.com)で2か所。例「応募」「動き」');
    for (let i = 1; i <= 2; i += 1) await save({ at: NOW + i, site: 'www.twitch.tv', translated: false, rewritten: 0, samples: [] });
    expect(pageTranslateCell({ venue: a.bag.k }, NOW + 3)).toMatchObject({ level: 'warn' });
    expect(pageTranslateCell({ venue: a.bag.k }, NOW + 25 * 3600_000).level).toBe('ok');
  });
});
