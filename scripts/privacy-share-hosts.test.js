// プライバシーポリシーのシェアの節に、任意のホスト権限が manifest と同じだけ載っているかを見る。
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const manifest = JSON.parse(read('extension/manifest.json'));
const privacy = read('tsuioku-no-kirameki/privacy.html');
function between(startMark, endMark, source = privacy) {
  const start = source.indexOf(startMark);
  expect(start, startMark).toBeGreaterThan(-1);
  const end = source.indexOf(endMark, start + startMark.length);
  expect(end, endMark).toBeGreaterThan(start);
  return source.slice(start, end);
}
const plain = (html) => html.replace(/<[^>]*>/g, '').replace(/\s+/g, '');
const digest = (source = privacy) => between('<aside class="digest"', '</aside>', source);
const section = (n) => between('<section class="box" id="s' + n + '">', '</section>');
describe('privacy.html 4-4d の任意のホスト権限', () => {
  it('4-4d に載る任意ホストが manifest と過不足なく一致する', () => {
    const start = privacy.indexOf('<h3>4-4d.');
    const end = privacy.indexOf('<h3>4-5.', start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const content = privacy.slice(start, end);
    const item = content.match(/<li id="privacy-share-optional-hosts">([\s\S]*?)<\/ul>\s*<\/li>/);
    expect(item).not.toBeNull();
    const hosts = [...item[1].matchAll(/<li><code>(.*?)<\/code><\/li>/g)].map((x) => x[1]);
    expect([...hosts].sort()).toEqual([...(manifest.optional_host_permissions || [])].sort());
  });
});
describe('privacy.html の送信の一覧', () => {
  const table = () => between('id="privacy-data-flows"', '</table>');
  const row = (name) => {
    const found = [...table().matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)]
      .map((m) => m[1])
      .filter((r) => plain(r).startsWith(plain(name)));
    expect(found, name).toHaveLength(1);
    return plain(found[0]);
  };
  it('何を・いつ・どこへ送るかを1つの表にまとめる', () => {
    expect(privacy.match(/id="privacy-data-flows"/g)).toHaveLength(1);
    expect(section(4)).toContain('id="privacy-data-flows"');
    const heads = [...table().matchAll(/<th scope="col">([^<]*)<\/th>/g)].map((m) => m[1]);
    expect(heads).toEqual(['機能', 'いつ', 'どこへ', '何を', '保存期間（詳細）']);
    expect(row('イベントの順位')).toContain('自動');
    expect(row('イベントの順位')).toContain('IPアドレス');
    expect(row('検索の補助')).toContain('Google');
    expect(row('音声認識')).toContain('Google');
    expect(row('スマホで見る')).toContain('Ably');
    expect(row('スマホの画面の不具合の報告')).toContain('Sentry');
    expect(row('サポーターの申し込み')).toContain('解約後も残ります');
    expect(row('紹介料の計算')).toContain('紹介料を計算する台帳');
    expect(row('問い合わせ')).toContain('LINE');
    for (const n of [3, 8, 9]) expect(section(n)).toContain('href="#privacy-data-flows"');
  });
  it('要約・本文・第8章に、送らないと言い切る矛盾した文を残さない', () => {
    const text = plain(privacy);
    for (const phrase of [
      'あなたのパソコンの中だけに記録がたまる',
      'いずれも利用者の端末ローカル（同じChromeプロファイル内のサンドボックス領域）に限って保存',
      '利用者の情報を当プロジェクト側のサーバーへ送信しません',
      '共有機能を明示的に使用した場合に限り',
      'サーバーに届くのは「スマホで見る」などを自分で使ったときの内容だけ',
      '「スマホで見る」を自分でONにしたときだけ、その内容がサーバーに送られる',
      'そのような外部AI連携は実装されていません',
      '外部のサービスに渡るのは、4-3と4-4以降に書いた機能',
      '当プロジェクトからアクセスする手段はありません',
      'それぞれの項目に書いた期間で消えます',
      '個人を特定できる情報は送信されません',
      '記録は端末の中だけに保存し、これらの配信・動画の記録を当プロジェクトのサーバーへ送ることはありません',
    ]) {
      expect(text, phrase).not.toContain(phrase);
    }
    expect(plain(section(6))).toContain('4-4b');
  });
});
describe('privacy.html の要約と保存', () => {
  it('要約は自分でONにしたときと自動の送信を分け、送り先を書く', () => {
    const text = plain(digest());
    for (const word of ['使う機能を自分でONにしたとき', '自動で送るとき', '公開イベントの番号', 'IPアドレス', 'Sentry', 'Google', 'Ably', 'Stripe', 'フォロワー数', 'nvapi.nicovideo.jp']) {
      expect(text, word).toContain(word);
    }
    expect(text).not.toContain('主に');
    expect(text).not.toContain('ユーザー');
  });
  it('契約・特典・紹介・エラーの保存を書き、書き出したファイルと削除の窓口を要約に書く', () => {
    const text = plain(digest());
    expect(text).toContain('書き出したHTML/CSVなどのファイルは消えません');
    expect(text).toContain('解約後も残ります');
    expect(digest()).toContain('https://line.me/R/ti/p/@kimitolink');
    const billing = read('src/server/billingApi.js');
    const supporter = plain(between('<li><strong>サポーター（有料プラン）</strong>', '</li>'));
    expect(billing).toContain('台帳には TTL を付けない');
    expect(supporter).toContain('解約後も残ります');
    expect(supporter).toContain('カードの指紋');
    expect(supporter).toContain('台帳に送った情報はアンインストールや解約では消えません');
    const sentry = plain(between('<li><strong>スマホの画面の不具合の報告</strong>', '</li>'));
    expect(sentry).toContain('Sentryに届いた報告も、拡張のアンインストールでは消えません');
  });
  it('広告の追跡をしないことと、紹介・契約で使う記録を分けて書く', () => {
    for (const text of [plain(digest()), plain(section(7))]) {
      expect(text).toContain('紹介');
      expect(text).toContain('広告');
    }
    expect(plain(digest())).toContain('広告のための行動追跡はしません');
    expect(plain(section(7))).toContain('紹介コードをブラウザに90日間');
  });
  it('第8章は外部の送り先をすべて挙げ、問い合わせ先は当プロジェクトの公式LINEにする', () => {
    const text = plain(section(8));
    for (const word of ['各配信サービス', 'Google', 'Ably', 'CDN', 'Stripe', '紹介料を計算する台帳', 'Sentry', 'X', 'LINE', '第14章']) {
      expect(text, word).toContain(word);
    }
    expect(plain(section(13))).toContain('当プロジェクトの公式LINE「Kimito-LinkProject」');
    expect(section(13)).toContain('https://line.me/R/ti/p/@kimitolink');
  });
  it('目的の説明では Instagram を11月からの対応と分け、対象外のライブを書く', () => {
    const purpose = plain(between('本拡張は、ニコニコ生放送における応援コメント', '同じ考え方で記録します', section(1)) + '同じ考え方で記録します。');
    const sentences = purpose.split('。');
    expect(sentences.some((x) => x.includes('Instagram'))).toBe(true);
    for (const x of sentences) {
      if (x.includes('Instagram')) expect(x).not.toContain('2026年11月から');
    }
    expect(purpose).toContain('Instagramのライブ配信は対象外');
    expect(plain(section(1))).not.toContain('どの配信・動画でも同じ画面です');
    expect(plain(section(1))).not.toContain('第三者への情報集約や広告配信を目的としていません');
  });
  it('共有したときに出る説明文は、章番号なしで内容を伝える', () => {
    const og = privacy.match(/<meta property="og:description" content="([^"]*)">/);
    expect(og).not.toBeNull();
    expect(og[1]).not.toContain('4-3');
    expect(og[1]).toContain('送り先と中身');
  });
});
