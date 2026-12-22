/**
 * recordingConsent.js — 記録を始める前の説明と同意(Chrome ウェブストアの User Data Policy・2026-08-01 施行)。
 *
 * 状態(chrome.storage.local の KEY_RECORDING_CONSENT。ニコ生版と他サービス版で共有する1つのキー):
 *   'pending' … 新しく入れて、まだ同意していない。記録は止まっている
 *   'notice'  … 前から使っている人に、記録するものが増えたことをまだ知らせていない。記録は止めない
 *   'agreed'  … 同意した・知らせを読んだ
 *   なし      … 開発版など、案内の対象でない
 *
 * 画面(はじめにページ・横の欄)は 'agreed' を書くだけ。記録のスイッチを動かすのは裏方1人(createRecordingConsentOwner)。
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
 * 同意がまだか。記録のスイッチを見ない控え(動画のカード・フォロワー数・顔)を書く所が、読む前に確かめる。
 * @param {(key: string) => Promise<Record<string, unknown>>} [get]
 */
export async function isRecordingConsentPending(get = (key) => chrome.storage.local.get(key)) {
  const bag = await get(KEY_RECORDING_CONSENT);
  return bag?.[KEY_RECORDING_CONSENT] === 'pending';
}

/**
 * 裏方(service worker)用。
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
    /**
     * storage.onChanged を受けて、同意と記録のスイッチを揃える。
     * @param {Record<string, { oldValue?: unknown, newValue?: unknown }>} changes
     */
    async onChanged(changes) {
      const consent = changes[KEY_RECORDING_CONSENT];
      if (consent?.oldValue === 'pending' && consent.newValue === 'agreed') return storage.set(setRecording(true));
      // 説明を見たまま、横の欄のスイッチを ON にした場合も同意と同じに扱う
      if (RECORDING_KEYS.some((k) => changes[k]?.newValue === true)) {
        const bag = await storage.get([KEY_RECORDING_CONSENT]);
        if (bag[KEY_RECORDING_CONSENT] === 'pending') return storage.set({ [KEY_RECORDING_CONSENT]: 'agreed' });
      }
    }
  };
}
