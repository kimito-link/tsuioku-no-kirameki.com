// ストアに貼る文(docs/releases/)と、実際の manifest・画面が食い違わないかを見る。
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const manifest = JSON.parse(read('extension/manifest.json'));
const texts = read('docs/releases/cws-submission-texts.md');
const listing = read('docs/releases/cws-store-listing.md').split('```\n')[1];
const privacy = read('tsuioku-no-kirameki/privacy.html');

/** 見出しの節の、貼る文(引用)だけを取り出す */
function pasteText(heading) {
  const start = texts.indexOf(heading);
  expect(start, heading).toBeGreaterThan(-1);
  const section = texts.slice(texts.indexOf('\n', start) + 1).split(/\n#{2,3} /)[0];
  return section.split('\n').filter((l) => l.startsWith('>')).map((l) => l.replace(/^> ?/, '')).join('\n').trim();
}

const storeHosts = manifest.host_permissions.filter((h) => !h.includes(':3456'));

describe('ストアに貼る文', () => {
  it('1欄 1,000 字に収まる', () => {
    for (const h of ['## 1. 単一用途の説明', '### 2-8z.', '### 2-8y.', ...manifest.permissions.map((p) => `. ${p} が必要な理由`)
      .map((s) => texts.split('\n').find((l) => l.startsWith('### ') && l.includes(s.slice(2))) ?? s)]) {
      const len = pasteText(h).length;
      expect(len, h).toBeGreaterThan(0);
      expect(len, h).toBeLessThanOrEqual(1000);
    }
  });

  it('ホスト権限の欄に、manifest のホストが全部ある', () => {
    const box = pasteText('### 2-8z.');
    expect(storeHosts.filter((h) => !box.includes(h))).toEqual([]);
  });

  it('外へ渡す物に、シェアと音声認識が入っている', () => {
    for (const text of [pasteText('## 1. 単一用途の説明'), listing, privacy]) {
      expect(text).toContain('X に投稿する');
      expect(text).toContain('音声認識');
      expect(text).not.toContain('押している間');
    }
  });

  it('横の欄を使うと書いてある', () => {
    expect(pasteText('### 2-7.')).toContain('chrome.sidePanel.open');
    expect(read('extension/background.js')).toContain('chrome.sidePanel.open');
  });

  it('説明文にサービス名を並べない(キーワード スパムで2回却下)', () => {
    const names = ['YouTube', 'Twitch', 'Kick', 'ふわっち', 'SHOWROOM', 'ミクチャ', 'TikTok', 'ABEMA', 'ツイキャス', 'Instagram', 'ニコニコ'];
    for (const text of [listing, manifest.description]) {
      expect(names.filter((n) => text.includes(n)).length).toBeLessThanOrEqual(1);
    }
    expect(listing.length).toBeLessThan(16000);
  });

  it('プライバシーポリシーに、読み書きする相手と限定的使用の一文がある', () => {
    const hosts = storeHosts.map((h) => new URL(h.replace('*.', '')).host);
    expect(hosts.filter((h) => !privacy.includes(h))).toEqual([]);
    expect(privacy).toContain('Limited Use requirements');
  });

  it('任意のホスト権限の欄に、manifest の optional_host_permissions が全部ある', () => {
    const box = pasteText('### 2-8y.');
    expect((manifest.optional_host_permissions || []).filter((h) => !box.includes(h))).toEqual([]);
  });

  it('音声認識の説明が「ボタンを押している間」の誤記に戻らない・ストア説明に X に投稿する がある', () => {
    expect(pasteText('## 1. 単一用途の説明')).not.toContain('ボタンを押している間');
    expect(listing).toContain('X に投稿する');
    expect(listing).toContain('投稿の文と配信ページのリンク');
  });
});
