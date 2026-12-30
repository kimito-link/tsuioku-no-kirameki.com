// プライバシーポリシーのシェアの節に、任意のホスト権限が manifest と同じだけ載っているかを見る。
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const manifest = JSON.parse(read('extension/manifest.json'));
const privacy = read('tsuioku-no-kirameki/privacy.html');

describe('privacy.html 4-4d の任意のホスト権限', () => {
  it('4-4d に載る任意ホストが manifest と過不足なく一致する', () => {
    const start = privacy.indexOf('<h3>4-4d.');
    const end = privacy.indexOf('<h3>4-5.', start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const section = privacy.slice(start, end);
    const item = section.match(/<li id="privacy-share-optional-hosts">([\s\S]*?)<\/ul>\s*<\/li>/);
    expect(item).not.toBeNull();
    const hosts = [...item[1].matchAll(/<li><code>(.*?)<\/code><\/li>/g)].map((x) => x[1]);
    expect([...hosts].sort()).toEqual([...(manifest.optional_host_permissions || [])].sort());
  });
});

describe('privacy.html の送信と削除の書き方', () => {
  it('要約と説明は、共有機能を使ったときだけ送る、とは言い切らない', () => {
    expect(privacy).not.toContain('サーバーへ送るのは、「スマホで見る」などの共有機能やサポーターの契約確認を利用者が使ったときだけです');
    expect(privacy).not.toContain('サーバーへ送るのは利用者が共有機能などを使ったときだけです');
    expect(privacy).toContain('イベントの番号だけをサーバーへ送ります');
  });

  it('アンインストールで消えるのは端末の中の記録で、サーバーに残る物は別に書く', () => {
    expect(privacy).not.toContain('拡張をアンインストールすると、保存したデータはすべて消えます');
    expect(privacy).toContain('この端末に保存したデータは消えます');
  });

  it('外部のサービスに渡る範囲を、4-3 を使ったときだけに限らない', () => {
    expect(privacy).not.toContain('外部のサービスに渡るのは、利用者が 4-3 の機能を使ったときに');
    expect(privacy).toContain('4-3 と 4-4 以降に書いた機能を動かすために必要な分だけです');
  });
});

  it('通常視聴と同じ経路だけ、とは言い切らず、公開プロフィールの読み取りを書く', () => {
    expect(privacy).not.toContain('へのアクセスは、ユーザーが通常視聴する範囲と同じ経路のみです');
    expect(privacy).toContain('nvapi.nicovideo.jp');
  });

  it('目的の説明に Instagram を含める', () => {
    const start = privacy.indexOf('本拡張は、ニコニコ生放送における応援コメント');
    const end = privacy.indexOf('どの配信・動画でも同じ画面です', start);
    expect(start).toBeGreaterThan(-1);
    expect(privacy.slice(start, end)).toContain('Instagram');
  });
