/**
 * recordingConsent.js — 記録を始める前の説明と同意(Chrome ウェブストアの User Data Policy・2026-08-01 施行)。
 *
 * 状態(chrome.storage.local の KEY_RECORDING_CONSENT。ニコ生版と他サービス版で共有する1つのキー):
 *   'pending' … 新しく入れて、まだ同意していない。記録は止まっている
 *   'notice'  … 前から使っている人に、記録するものが増えたことをまだ知らせていない。記録は止めない
 *   'agreed'  … 同意した・知らせを読んだ
 *   なし      … 開発版など、案内の対象でない
 *
 * 同意が起きた場所(「同意して始める」ボタン、または同意待ちのときのスイッチ ON)が、同意済みとスイッチの状態を同じ1回の書き込みで書く。
 */
import { KEY_RECORDING, KEY_RECORDING_CONSENT } from './storageKeys.js';
import { ytMergedStorageKey } from './youtube/ytMergedIsolation.js';

/** 記録のスイッチ。ニコ生版と、同梱した他サービス版の2つある。 */
export const RECORDING_KEYS = Object.freeze([KEY_RECORDING, ytMergedStorageKey(KEY_RECORDING)]);

/** 画面に出す文。はじめにページと横の欄で同じものを使う。 */
export const RECORDING_CONSENT_TEXT = Object.freeze({
  pending: {
    title: '記録を始める前に',
    body: [
      '開いた配信や動画のコメント・ギフトと、コメントした人の公開の名前・ID・アイコン・フォロワー数を、このPCの中だけに記録します。応援してくれた人を順位や会場で見せるためです。',
      'このPCの外へ送るのは、スマホで見る・音声の文字起こしなどを自分で使ったときと、公式イベントの順位を調べるとき(イベントの番号だけ)です。',
      '記録は横の欄のスイッチでいつでも止められます。'
    ],
    button: '同意して始める'
  },
  notice: {
    title: '記録するものが増えました',
    body: ['コメントした人の公開のフォロワー数も、このPCの中に記録するようになりました。顔の横に出すためで、外へは送りません。'],
    button: 'わかりました'
  }
});

/**
 * 「同意して始める」(と「わかりました」)を押したときに書く中身。
 *   同意待ち(pending)なら、同意済みと両方のスイッチ ON を同じ1回の書き込みにする。
 *   それ以外(notice など)は同意済みだけを書き、スイッチは変えない。
 *   読めなかったときは何も書かない(null)。
 * @param {(keys: string[]) => Promise<Record<string, unknown>>} get
 */
export async function recordingConsentAgreeItems(get) {
  let bag;
  try {
    bag = await get([KEY_RECORDING_CONSENT]);
  } catch {
    return null;
  }
  if (!bag || typeof bag !== 'object') return null;
  if (bag[KEY_RECORDING_CONSENT] === 'pending') {
    return { [KEY_RECORDING_CONSENT]: 'agreed', ...Object.fromEntries(RECORDING_KEYS.map((k) => [k, true])) };
  }
  return { [KEY_RECORDING_CONSENT]: 'agreed' };
}

/**
 * 横の欄の記録スイッチを動かしたときに書く中身。
 *   同意待ちのときに ON にしたら、それも同意。同意済みと、動かした側だけの ON を同じ1回の書き込みにする。
 *   触っていない側は OFF のまま(「同意して始める」ボタンのときだけ両方 ON)。
 *   読めなかったときは、スイッチだけを書く(同意済みにはしない)。
 * @param {(keys: string[]) => Promise<Record<string, unknown>>} get
 * @param {string} key 動かしたスイッチの保存キー
 * @param {boolean} next
 */
export async function recordingSwitchItems(get, key, next) {
  const items = { [key]: next };
  if (next !== true) return items;
  try {
    const bag = await get([KEY_RECORDING_CONSENT]);
    if (bag && typeof bag === 'object' && bag[KEY_RECORDING_CONSENT] === 'pending') {
      return { [KEY_RECORDING_CONSENT]: 'agreed', [key]: true };
    }
  } catch {
    /* 読めなければスイッチだけ */
  }
  return items;
}

/**
 * 裏方(service worker)用。
 *   同意済みとスイッチの状態は、同意が起きた場所(ボタン・スイッチ)が同じ1回の書き込みで書く。
 *   裏方は同意の知らせでスイッチを書き直さない(再起動や読み出しの遅れで、止めた記録を再開させないため)。
 * @param {{ get: (keys: string[]) => Promise<Record<string, unknown>>, set: (items: Record<string, unknown>) => Promise<void> }} storage
 */
export function createRecordingConsentOwner(storage) {
  const setRecording = (/** @type {boolean} */ on) => Object.fromEntries(RECORDING_KEYS.map((k) => [k, on]));
  return {
    /** 新しく入れたとき: 同意まで記録を止める */
    begin: () => storage.set({ [KEY_RECORDING_CONSENT]: 'pending', ...setRecording(false) }),
    /** 更新したとき: まだ何も知らせていない人に一度だけ知らせる */
    async noticeOnUpdate() {
      const bag = await storage.get([KEY_RECORDING_CONSENT]);
      if (bag[KEY_RECORDING_CONSENT] === undefined) await storage.set({ [KEY_RECORDING_CONSENT]: 'notice' });
    },
    /** storage.onChanged。スイッチは書き換えない。 */
    async onChanged() {}
  };
}
