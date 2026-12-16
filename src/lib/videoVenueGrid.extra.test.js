import { describe, it, expect } from 'vitest';
import {
  isVideoSeatEligibleAuthor,
  isVideoSeatAuthor,
  videoSeatEligibleAuthorCount,
  pickVideoGridJumpTarget,
} from './videoVenueGrid.js';

const author = (overrides = {}) => ({
  id: 'sample_a',
  name: 'テストA',
  avatarUrl: 'https://example.test/a.png',
  comments: [{ text: 'テスト本文' }],
  ...overrides,
});

const reply = (overrides = {}) => ({
  text: 'テスト返信',
  parentId: 'sample_parent',
  replyTo: 'sample_b',
  ...overrides,
});

describe('isVideoSeatEligibleAuthor', () => {
  it('本文があれば、名前も顔も件数も無くても席にする', () => {
    expect(isVideoSeatEligibleAuthor(author({
      name: '',
      avatarUrl: '',
      commentCount: 0,
    }))).toBe(true);
    expect(isVideoSeatEligibleAuthor(author({
      comments: [{ text: '  ' }, null, {}, { text: ' テスト本文 ' }],
    }))).toBe(true);
  });

  it('匿名、行そのものが無い、id が空の人は席にしない', () => {
    expect(isVideoSeatEligibleAuthor(author({ isAnonymous: true }))).toBe(false);
    for (const row of [null, undefined, false, 0, '', {}]) {
      expect(isVideoSeatEligibleAuthor(row)).toBe(false);
    }
    for (const id of ['', '   ', null, undefined, 0, false]) {
      expect(isVideoSeatEligibleAuthor(author({ id }))).toBe(false);
    }
    // id は文字列化して見るので、数値の id は空扱いにならない。
    expect(isVideoSeatEligibleAuthor(author({ id: 123 }))).toBe(true);
  });

  it('本文が空白だけ・無い行は、commentCount が無ければ席にしない', () => {
    for (const comments of [[{ text: '   ' }], [{ text: '' }], [], undefined, null]) {
      expect(isVideoSeatEligibleAuthor(author({ comments }))).toBe(false);
    }
    for (const commentCount of [0, -1, '', '0', 'abc', null, undefined, NaN]) {
      expect(isVideoSeatEligibleAuthor(author({
        comments: [{ text: '  ' }],
        commentCount,
      }))).toBe(false);
    }
  });

  it('本文が無くても commentCount > 0 で名前か顔があれば席にする', () => {
    expect(isVideoSeatEligibleAuthor(author({
      comments: [{ text: '' }],
      commentCount: 1,
      avatarUrl: '',
    }))).toBe(true);
    expect(isVideoSeatEligibleAuthor(author({
      comments: [],
      commentCount: 2,
      name: '',
    }))).toBe(true);
    expect(isVideoSeatEligibleAuthor(author({
      comments: undefined,
      commentCount: '3',
      avatarUrl: '',
    }))).toBe(true);
  });

  it('commentCount > 0 でも名前も顔も無ければ席にしない', () => {
    expect(isVideoSeatEligibleAuthor(author({
      comments: [{ text: '  ' }],
      commentCount: 5,
      name: '   ',
      avatarUrl: '  ',
    }))).toBe(false);
    expect(isVideoSeatEligibleAuthor({
      id: 'sample_a',
      commentCount: 5,
    })).toBe(false);
  });

  it('comments が配列でなければ本文ありとはみなさず、件数と名前・顔で判定する', () => {
    expect(isVideoSeatEligibleAuthor(author({ comments: 'テスト本文' }))).toBe(false);
    expect(isVideoSeatEligibleAuthor(author({
      comments: 'テスト本文',
      commentCount: 1,
    }))).toBe(true);
    expect(isVideoSeatEligibleAuthor(author({
      comments: [null, undefined, { text: null }],
      commentCount: 1,
    }))).toBe(true);
  });
});

describe('isVideoSeatAuthor', () => {
  it('通常の投稿者は席を作り、匿名は作らない', () => {
    expect(isVideoSeatAuthor(author())).toBe(true);
    expect(isVideoSeatAuthor(author({ isAnonymous: true }))).toBe(false);
    expect(isVideoSeatAuthor(null)).toBe(false);
  });

  it('書いたものが全部返信の人は、対象者ではあっても席を作らない', () => {
    const row = author({ comments: [reply(), reply({ text: 'テスト返信2' })] });
    expect(isVideoSeatEligibleAuthor(row)).toBe(true);
    expect(isVideoSeatAuthor(row)).toBe(false);
    // 空白の通常コメントは数に入らないので、返信だけの扱いのまま。
    expect(isVideoSeatAuthor(author({
      comments: [{ text: '  ' }, reply()],
    }))).toBe(false);
  });

  it('返信でない本文が1つでも混ざれば席を作る', () => {
    expect(isVideoSeatAuthor(author({
      comments: [reply(), { text: 'テスト本文' }],
    }))).toBe(true);
    // parentId と replyTo の両方がそろわないものは返信扱いにならない。
    expect(isVideoSeatAuthor(author({ comments: [reply({ replyTo: '' })] }))).toBe(true);
    expect(isVideoSeatAuthor(author({ comments: [reply({ parentId: '  ' })] }))).toBe(true);
    expect(isVideoSeatAuthor(author({
      comments: [reply({ parentId: undefined, replyTo: undefined })],
    }))).toBe(true);
  });

  it('本文が無く commentCount と名前で対象者になった人は席を作る', () => {
    expect(isVideoSeatAuthor(author({
      comments: [{ text: '', parentId: 'sample_parent', replyTo: 'sample_b' }],
      commentCount: 1,
      avatarUrl: '',
    }))).toBe(true);
    expect(isVideoSeatAuthor(author({
      comments: undefined,
      commentCount: 1,
      name: '',
    }))).toBe(true);
  });
});

describe('videoSeatEligibleAuthorCount', () => {
  it('配列でなければ 0、空配列も 0', () => {
    for (const rows of [null, undefined, {}, 'sample_a', 3, true]) {
      expect(videoSeatEligibleAuthorCount(rows)).toBe(0);
    }
    expect(videoSeatEligibleAuthorCount([])).toBe(0);
  });

  it('null の行や席にしない人が混ざっても落ちず、席を作る人だけ数える', () => {
    const rows = [
      null,
      undefined,
      author(),
      author({ id: 'sample_b', name: 'テストB', isAnonymous: true }),
      author({ id: '', name: 'テストC' }),
      author({
        id: 'sample_d',
        name: 'テストD',
        comments: [{ text: '  ' }],
      }),
      author({
        id: 'sample_e',
        name: 'テストE',
        comments: [],
        commentCount: 4,
        avatarUrl: '',
      }),
      // 全部返信の人は対象者でも席の数に入れない。
      author({ id: 'sample_f', name: 'テストF', comments: [reply()] }),
    ];
    expect(videoSeatEligibleAuthorCount(rows)).toBe(2);
    expect(rows).toHaveLength(8);
  });

  it('席を作る人がいなければ 0 を作り出さない', () => {
    expect(videoSeatEligibleAuthorCount([
      null,
      author({ isAnonymous: true }),
      author({ comments: [reply()] }),
      author({ comments: [{ text: '' }], commentCount: 0 }),
    ])).toBe(0);
  });
});

describe('pickVideoGridJumpTarget', () => {
  const units = [
    { key: 'key_a', uid: 'sample_a', name: 'テストA' },
    { key: 'key_b', uid: 'sample_b', name: 'テストB' },
    { key: 'key_c', uid: 'sample_c', name: 'テストC' },
  ];

  it('顔の uid・ids が同じ席の位置を返し、key でも当たる', () => {
    expect(pickVideoGridJumpTarget({ uid: 'sample_b' }, units)).toBe(1);
    expect(pickVideoGridJumpTarget({ uid: 'key_c' }, units)).toBe(2);
    expect(pickVideoGridJumpTarget({ ids: ['sample_none', 'sample_a'] }, units)).toBe(0);
    expect(pickVideoGridJumpTarget({ uid: 'sample_none', ids: ['key_b'] }, units)).toBe(1);
  });

  it('id の大文字小文字・先頭の @・サービスの印の違いは同じ id とみる', () => {
    expect(pickVideoGridJumpTarget({ uid: 'SAMPLE_A' }, units)).toBe(0);
    expect(pickVideoGridJumpTarget({ uid: ' @Sample_B ' }, units)).toBe(1);
    expect(pickVideoGridJumpTarget({ uid: 'u:sample_c' }, units)).toBe(2);
    expect(pickVideoGridJumpTarget({ uid: 'U:SAMPLE_A' }, units)).toBe(0);
    expect(pickVideoGridJumpTarget({ uid: 'tw:sample_b' }, units)).toBe(1);
    expect(pickVideoGridJumpTarget({ uid: 'tw:@sample_c' }, units)).toBe(2);
    // 席側に印や @ が付いていても同じ。
    expect(pickVideoGridJumpTarget({ uid: 'sample_a' }, [
      { key: 'key_x', uid: 'tw:Sample_A', name: 'テストX' },
    ])).toBe(0);
    expect(pickVideoGridJumpTarget({ uid: 'key_b' }, [
      { key: '@KEY_B', uid: 'sample_x', name: 'テストX' },
    ])).toBe(0);
  });

  it('2〜3文字でない印は剥がさない', () => {
    expect(pickVideoGridJumpTarget({ uid: 'a:sample_a' }, units)).toBe(-1);
    expect(pickVideoGridJumpTarget({ uid: 'abcd:sample_a' }, units)).toBe(-1);
  });

  it('顔に id があれば、名前が同じでも id が違う席へは飛ばない', () => {
    expect(pickVideoGridJumpTarget(
      { uid: 'sample_none', names: ['テストA'] },
      units,
    )).toBe(-1);
    expect(pickVideoGridJumpTarget(
      { ids: ['sample_none'], names: ['テストB'] },
      units,
    )).toBe(-1);
    // id が席の名前と一致しても、uid / key が違えば飛ばない。
    expect(pickVideoGridJumpTarget({ uid: 'テストA' }, units)).toBe(-1);
  });

  it('同じ id の席が複数あれば最初の席、ids の順より席の順が先', () => {
    const duplicated = [
      { key: 'key_a', uid: 'sample_a', name: 'テストA' },
      { key: 'key_b', uid: 'sample_b', name: 'テストB' },
      { key: 'key_a2', uid: 'sample_a', name: 'テストC' },
    ];
    expect(pickVideoGridJumpTarget({ uid: 'sample_a' }, duplicated)).toBe(0);
    expect(pickVideoGridJumpTarget({ ids: ['sample_b', 'sample_a'] }, duplicated)).toBe(0);
  });

  it('顔に id が無いときだけ、同じ名前の席が1つなら名前で飛ぶ', () => {
    expect(pickVideoGridJumpTarget({ names: ['テストB'] }, units)).toBe(1);
    expect(pickVideoGridJumpTarget({ names: ['テストX', 'テストC'] }, units)).toBe(2);
    expect(pickVideoGridJumpTarget({ uid: '', ids: [], names: ['テストA'] }, units)).toBe(0);
    // 空の id（@ や印だけ）も「id が無い」として名前で補う。
    expect(pickVideoGridJumpTarget(
      { uid: '  ', ids: ['@', 'u:', 'tw:', null], names: ['テストB'] },
      units,
    )).toBe(1);
    // ids が配列でなければ無視して名前で補う。
    expect(pickVideoGridJumpTarget(
      { ids: 'sample_a', names: ['テストC'] },
      units,
    )).toBe(2);
  });

  it('名前の大文字小文字・先頭の @・前後の空白は無視する', () => {
    const latin = [
      { key: 'key_a', uid: 'sample_a', name: 'SampleName' },
      { key: 'key_b', uid: 'sample_b', name: 'テストB' },
    ];
    expect(pickVideoGridJumpTarget({ names: [' @samplename '] }, latin)).toBe(0);
    expect(pickVideoGridJumpTarget({ names: ['テストB', '@テストB'] }, latin)).toBe(1);
  });

  it('同じ名前の席が2つあれば飛ばない', () => {
    const sameName = [
      { key: 'key_a', uid: 'sample_a', name: 'テストA' },
      { key: 'key_b', uid: 'sample_b', name: 'テストA' },
      { key: 'key_c', uid: 'sample_c', name: 'テストC' },
    ];
    expect(pickVideoGridJumpTarget({ names: ['テストA'] }, sameName)).toBe(-1);
    // 顔の名前が2つの席にそれぞれ当たる場合も、どちらか決められないので飛ばない。
    expect(pickVideoGridJumpTarget({ names: ['テストA', 'テストC'] }, units)).toBe(-1);
  });

  it('名前が無い・当たらない・配列でないときは飛ばない', () => {
    expect(pickVideoGridJumpTarget({ names: ['テストX'] }, units)).toBe(-1);
    expect(pickVideoGridJumpTarget({ names: [] }, units)).toBe(-1);
    expect(pickVideoGridJumpTarget({ names: ['', '  ', '@', null] }, units)).toBe(-1);
    expect(pickVideoGridJumpTarget({ names: 'テストA' }, units)).toBe(-1);
    expect(pickVideoGridJumpTarget({}, units)).toBe(-1);
    expect(pickVideoGridJumpTarget(null, units)).toBe(-1);
    expect(pickVideoGridJumpTarget(undefined, units)).toBe(-1);
    // 名前にサービスの印は付かないので、印付きの名前では当たらない。
    expect(pickVideoGridJumpTarget({ names: ['tw:テストA'] }, units)).toBe(-1);
  });

  it('units が配列でない・空なら飛び先を作らない', () => {
    for (const badUnits of [null, undefined, {}, 'sample_a', 3]) {
      expect(pickVideoGridJumpTarget({ uid: 'sample_a' }, badUnits)).toBe(-1);
      expect(pickVideoGridJumpTarget({ names: ['テストA'] }, badUnits)).toBe(-1);
    }
    expect(pickVideoGridJumpTarget({ uid: 'sample_a' }, [])).toBe(-1);
    expect(pickVideoGridJumpTarget({ names: ['テストA'] }, [])).toBe(-1);
  });

  it('uid・key・名前が空の席には当たらず、次の席を探す', () => {
    const withEmpty = [
      { key: '', uid: '', name: '' },
      { key: 'key_b', uid: 'sample_b', name: 'テストB' },
    ];
    expect(pickVideoGridJumpTarget({ uid: 'sample_b' }, withEmpty)).toBe(1);
    expect(pickVideoGridJumpTarget({ names: ['テストB'] }, withEmpty)).toBe(1);
  });
});
