// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { buildIgPostReport, igPostReportHtml } from './igPostReport.js';

const c = (commentId, username, text, extra = {}) => ({ commentId, parentId: '', username, name: username, avatarUrl: '', text, ...extra });
const base = {
  title: '箱を手放す', caption: 'Do I need the boxes?', creatorUsername: 'arisa', creatorName: 'Arisa',
  postedAtMs: new Date(2026, 11, 30, 22, 0).getTime(), nowMs: new Date(2026, 11, 31, 5, 25).getTime(),
  metrics: { likes: 164, comments: 5, shares: 9, reposts: 2, views: null },
  comments: [
    c('1', 'ana', 'I have too many boxes'),
    c('2', 'ben', 'with box higher price'),
    c('3', 'cho', 'Where is this place?'),
    c('4', 'arisa', 'It is in Kyoto', { parentId: '3' }),
    c('5', 'dan', 'should I keep my boxes?')
  ],
  profileHtml: '', compareHtml: ''
};
const make = (over = {}) => buildIgPostReport({ ...base, ...over });
const dom = (over) => new DOMParser().parseFromString(igPostReportHtml(make(over)), 'text/html');
const headings = (d) => [...d.querySelectorAll('h2')].map((h) => h.textContent);

describe('インスタの投稿レポートの集計', () => {
  it('単数形と複数形を同じ話題にまとめ、件数ではなく人数で数える', () => {
    const r = make({ comments: [...base.comments, c('6', 'ana', 'boxes boxes box')] });
    const box = r.topics.find((t) => t.word === 'box');
    expect(box.people).toBe(3);
    expect(r.topics.some((t) => t.word === 'boxes')).toBe(false);
  });
  it('2人以上が書いた語だけを話題にし、多い順に最大3つ、原文は話題ごとに最大3件', () => {
    const many = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'].map((u, i) => c(`m${i}`, u, 'sushi ramen matcha onsen'));
    const r = make({ comments: [...many, c('z', 'z', 'unique')] });
    expect(r.topics).toHaveLength(3);
    expect(r.topics.every((t) => t.people === 9 && t.quotes.length === 3)).toBe(true);
    expect(new Set(r.topics.flatMap((t) => t.quotes)).size).toBe(9);
    expect(r.topics.some((t) => t.word === 'unique')).toBe(false);
  });
  it('原文が上の話題に全部出ている語は、話題として並べない', () => {
    const r = make({ comments: ['a', 'b'].map((u, i) => c(`n${i}`, u, 'sushi ramen mine')) });
    expect(r.topics.map((t) => t.word)).toEqual(['sushi']);
  });
  it('投稿者本人のコメントは話題・質問・人数に入れず、本人の返信として数える', () => {
    const r = make();
    expect(r.commenterCount).toBe(4);
    expect(r.ownerReplyCount).toBe(1);
    expect(make({ creatorUsername: 'ARISA' }).ownerReplyCount).toBe(1);
  });
  it('質問に本人の返信を対応させ、返信が見つからない質問を先に並べる', () => {
    const r = make();
    expect(r.questions.map((q) => [q.comment.commentId, q.replies.map((x) => x.commentId)])).toEqual([['5', []], ['3', ['4']]]);
  });
  it('返信の中の質問は、@ で名指しした本人の返信だけを対応させる', () => {
    const r = make({ comments: [c('1', 'ana', 'ok?'), c('2', 'ben', 'how?', { parentId: '1' }), c('3', 'arisa', '@ben like this', { parentId: '1' })] });
    expect(r.questions.map((q) => [q.comment.username, q.replies.length])).toEqual([['ana', 0], ['ben', 1]]);
  });
  it('記録に付いた「投稿した本人」の印でも、本人の返信として数える', () => {
    const r = make({ creatorUsername: '', comments: [c('1', 'ana', 'how?'), c('2', '', 'like this', { parentId: '1', isCreator: true })] });
    expect(r.ownerReplyCount).toBe(1);
    expect(r.questions[0].replies).toHaveLength(1);
    expect(r.commenterCount).toBe(1);
  });
  it('投稿者のユーザー名が分からないときは、返信の有無を断定しない', () => {
    const r = make({ creatorUsername: '' });
    expect(r.ownerReplyCount).toBeNull();
    expect(igPostReportHtml(r)).not.toContain('返信が見つからない');
  });
  it('全角の疑問符も質問に数え、URL の中の ? は数えない', () => {
    const r = make({ comments: [c('1', 'a', 'どこですか？'), c('2', 'b', 'https://example.com/?a=1')] });
    expect(r.questions.map((q) => q.comment.commentId)).toEqual(['1']);
  });
  it('場所・値段・行きたい・行ったを人数で数える。否定は行きたいに入れない', () => {
    const r = make({ comments: [
      c('1', 'a', '場所はどこですか？'), c('2', 'b', 'いくらですか？'), c('3', 'd', '絶対行きたい！'),
      c('4', 'e', '先週行ってきました'), c('5', 'f', '行きたくない'), c('6', 'd', '行きたい'), c('7', 'g', 'How much is it?'), c('8', 'h', 'I want to go!')
    ] });
    expect(Object.fromEntries(r.intents.map((i) => [i.key, i.people]))).toEqual({ place: 1, price: 2, want: 2, visited: 1 });
  });
  it('throw と throwing をまとめ、away のような添え語は話題にしない。同じ原文を別の話題でくり返さない', () => {
    const r = make({ comments: [c('1', 'a', 'throw away boxes'), c('2', 'b', 'throwing away my box'), c('3', 'd', 'throw it away'), c('4', 'e', 'nice box')] });
    expect(r.topics.map((t) => [t.word, t.people])).toEqual([['throw', 3], ['box', 3]]);
    const ids = r.topics.flatMap((t) => t.quotes.map((q) => q.commentId));
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('共有用に伏せるときは、名前・原文・話題の言葉・投稿の本文を出さず、人数と件数だけ残す', () => {
    const html = igPostReportHtml(make({ caption: '秘密の本文 #tag' }), { maskShare: true });
    for (const w of ['ana', 'arisa', 'Arisa', 'boxes', 'Kyoto', '秘密の本文', '#tag', '箱を手放す', '<img', 'instagram.com']) expect(html, w).not.toContain(w);
    expect(html).toContain('質問は2件');
  });
  it('場所に関係ない been / went / 行ったら を「行った」に数えない', () => {
    const texts = ["I've been so busy", 'I went crazy', '行ったら教えて', "I've been there", 'I went to this cafe'];
    const r = make({ comments: texts.map((t, i) => c(String(i), `u${i}`, t)) });
    expect(r.intents.find((i) => i.key === 'visited').people).toBe(2);
  });
});

describe('インスタの投稿レポートの表示', () => {
  it('本文が題から始まるときは、題をくり返さない', () => {
    const rows = [...dom({ title: 'Letting go', caption: 'Letting go today' }).querySelectorAll('th')].map((x) => x.textContent);
    expect(rows).toContain('本文');
    expect(rows).not.toContain('題');
  });
  it('7つの章を決まった順に出す', () => {
    expect(headings(dom({ compareHtml: '<p>c</p>' }))).toEqual(['この投稿で分かったこと', '投稿の成績', 'コメントで話されていたこと', '質問と、本人の返信', '投稿の中身と投稿者', 'ほかの投稿と比べる', '次にできること']);
  });
  it('取れなかった数は 0 にせず未取得、0 は 0 と出す', () => {
    const d = dom({ metrics: { likes: 0, comments: 5, shares: null, reposts: null, views: null } });
    const got = Object.fromEntries([...d.querySelectorAll('dt')].map((x) => [x.textContent, x.nextElementSibling.textContent]));
    expect(got['いいね']).toBe('0');
    expect(got['コメント']).toBe('5');
    expect(got['シェア']).toBe('未取得');
    expect(got['再生']).toBe('未取得');
  });
  it('読めた件数と公式の件数を並べて出す', () => {
    expect(dom({ metrics: { ...base.metrics, comments: 17 } }).body.textContent).toContain('17件中5件を読みました');
  });
  it('コメントが0件でも、読めていないことと区別して出す', () => {
    expect(dom({ comments: [], metrics: { ...base.metrics, comments: 0 } }).body.textContent).toContain('コメントはまだありません');
    expect(dom({ comments: [], metrics: { ...base.metrics, comments: 8 } }).body.textContent).toContain('コメントを読めていません');
  });
  it('比べる投稿が無ければ、比べる章を出さない', () => {
    expect(headings(dom())).not.toContain('ほかの投稿と比べる');
  });
  it('根拠が無ければ「次にできること」の章を出さない', () => {
    const d = dom({ comments: [c('1', 'a', 'nice')], caption: '提供: 店 #PR' });
    expect(headings(d)).not.toContain('次にできること');
  });
  it('コメント本文と名前の HTML をそのまま流し込まない', () => {
    const d = dom({ comments: [c('1', 'x"><img src=x onerror=alert(1)>', '<script>alert(1)</script>?')], title: '<b>t</b>' });
    expect(d.querySelector('script,b,[onerror]')).toBeNull();
    expect(d.body.textContent).toContain('<script>alert(1)</script>?');
  });
  it('配信向けの言葉と、総合点・推定の数を出さない', () => {
    expect(dom().body.textContent).not.toMatch(/配信|視聴|ギフト|沈黙|スコア|推定|未計測|NaN|undefined|null/);
  });
  it('アイコンが読めなくなったときの印を付け、控えにあるフォロワー数を名前の横に出す', () => {
    const d = dom({ comments: [
      { ...c('1', 'ana', 'nice'), userId: 'ig:ana', followerText: 'フォロワー 1.2万', avatarUrl: 'https://scontent-nrt6-1.cdninstagram.com/a.jpg' },
      { ...c('2', 'bob', 'good'), avatarUrl: '' },
    ] });
    const [a, b] = [...d.querySelectorAll('.ig-report-all .ig-report-person')];
    expect(a.textContent).toContain('フォロワー 1.2万');
    expect(a.querySelector('img').hasAttribute('data-face-on-error')).toBe(true);
    expect(b.querySelector('img').src).toMatch(/^data:/);
  });
  it('go や need のような、それだけでは話題が分からない動詞を話題にしない', () => {
    const words = ['they must go', 'time to go now', 'go through it', 'I need it', 'you need that', 'need more'];
    const r = buildIgPostReport({ ...base, comments: words.map((t, i) => c(String(i), `u${i}`, t)) });
    expect(r.topics.map((t) => t.word)).toEqual([]);
  });
  it('コメントの日時に年を付ける(昔の投稿で、去年の話か今年の話か分かるように)', () => {
    const d = dom({ comments: [{ ...c('1', 'ana', 'nice'), postedAtMs: new Date(2025, 2, 4, 20, 52).getTime() }] });
    expect(d.querySelector('time').textContent).toBe('2025/3/4 20:52');
  });
  it('話題が1つも無いときは、読めたコメントを最初から開いて見せる', () => {
    expect(dom({ comments: [c('1', 'ana', 'nice')] }).querySelector('.ig-report-all').hasAttribute('open')).toBe(true);
    expect(dom().querySelector('.ig-report-all').hasAttribute('open')).toBe(false);
  });
  it('プロフィールと比較は、渡された部品をその章に置く', () => {
    const d = dom({ profileHtml: '<p id="pf">p</p>', compareHtml: '<p id="cp">c</p>' });
    expect(d.querySelector('#pf').closest('section').querySelector('h2').textContent).toBe('投稿の中身と投稿者');
    expect(d.querySelector('#cp').closest('section').querySelector('h2').textContent).toBe('ほかの投稿と比べる');
  });
});
