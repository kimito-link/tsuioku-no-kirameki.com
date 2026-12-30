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
 * 裏方(service worker)用。
 * @param {{ get: (keys: string[]) => Promise<Record<string, unknown>>, set: (items: Record<string, unknown>) => Promise<void> }} storage
 */
export function createRecordingConsentOwner(storage) {
  const setRecording = (/** @type {boolean} */ on) => Object.fromEntries(RECORDING_KEYS.map((k) => [k, on]));
  /** 読み出し。失敗したら1回だけ読み直す。2回とも失敗したら undefined */
  const readWithRetry = async (/** @type {string[]} */ keys) => {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const bag = await storage.get(keys);
        if (bag && typeof bag === 'object') return bag;
      } catch {
        /* もう1回だけ読む */
      }
    }
    return undefined;
  };

  // 決まり: 同意の処理は、最後のスイッチ操作のあとの実際のスイッチの状態だけで決める。
  //   最後の操作が ON(またはスイッチ操作なし=「同意して始める」)なら、両方始める。
  //   最後の操作が OFF なら、利用者が OFF にしたスイッチだけ止め、もう片方は残す(始める)。
  //     ただしスイッチで同意したあと、どれも ON でなくなっていれば、止めたままにする。
  //   読めないときは記録しない側(両方 OFF)に倒す。
  //   スイッチ操作には届いた順の番号を付ける。自分の書き込みの知らせは操作に数えない。
  /** @type {Record<string, { oldValue?: unknown, newValue?: unknown }>[]} */
  const queue = [];
  let running = false;
  /** 自分が書いたスイッチの値(知らせが届いたら1つずつ消す) */
  const ownWrites = [];
  let seq = 0;
  /** @type {{ seq: number, kind: 'on' | 'off' } | null} 最後のスイッチ操作 */
  let lastOp = null;
  /** 利用者がスイッチを ON にしたことがある(スイッチで同意した) */
  let userTurnedOn = false;
  /** 最後に ON の操作があったあと、利用者が OFF にしたスイッチ */
  const userOff = new Set();
  /** 一度でも ON になったスイッチ(知らせで見たもの) */
  const seenOn = new Set();

  const switchKeys = (/** @type {Record<string, unknown>} */ changes) => RECORDING_KEYS.filter((k) => k in changes);

  /** 届いた時点で、スイッチ操作に番号を付ける */
  const noteArrival = (/** @type {Record<string, { newValue?: unknown }>} */ changes) => {
    const keys = switchKeys(changes);
    for (const k of keys) if (changes[k].newValue === true) seenOn.add(k);
    if (!keys.length) return;
    const i = ownWrites.findIndex((w) => keys.every((k) => k in w && w[k] === changes[k].newValue));
    if (i >= 0) {
      ownWrites.splice(i, 1);
      return;
    }
    seq++;
    if (keys.some((k) => changes[k].newValue === true)) {
      lastOp = { seq, kind: 'on' };
      userTurnedOn = true;
      userOff.clear();
    } else if (keys.some((k) => changes[k].newValue === false)) {
      lastOp = { seq, kind: 'off' };
      for (const k of keys) if (changes[k].newValue === false) userOff.add(k);
    }
  };

  const write = async (/** @type {Record<string, unknown>} */ items) => {
    if (switchKeys(items).length) ownWrites.push({ ...items });
    await storage.set(items);
  };

  const same = (latest, next) => RECORDING_KEYS.every((k) => (latest[k] === true) === next[k]);

  /** @param {Record<string, { oldValue?: unknown, newValue?: unknown }>} changes */
  const handle = async (changes) => {
    const consent = changes[KEY_RECORDING_CONSENT];
    if (consent?.oldValue === 'pending' && consent.newValue === 'agreed') {
      let latest;
      let op;
      let offKeys;
      let turnedOn;
      // 読んでいる間にスイッチ操作が届いたら、最後の操作のあとの状態になるよう読み直す
      for (let i = 0; i < 5; i++) {
        const before = seq;
        latest = await readWithRetry([...RECORDING_KEYS]);
        op = lastOp;
        offKeys = new Set(userOff);
        turnedOn = userTurnedOn;
        if (seq === before) break;
      }
      if (!latest) return write(setRecording(false));
      let next;
      if (!op || op.kind === 'on') {
        // スイッチで ON にしたあと、その知らせより先に OFF へ戻していたら(知らせはまだ届いていなくても保存は済んでいる)、始めない
        if (op && !RECORDING_KEYS.some((k) => latest[k] === true)) return undefined;
        // 最後に届いた操作が ON でも、そのあと OFF にされたスイッチ(一度 ON になっていて、今は OFF)は戻さない
        next = Object.fromEntries(RECORDING_KEYS.map((k) => [k, !(latest[k] !== true && seenOn.has(k))]));
      } else if (turnedOn && !RECORDING_KEYS.some((k) => latest[k] === true)) {
        return undefined;
      } else {
        next = Object.fromEntries(RECORDING_KEYS.map((k) => [k, !offKeys.has(k)]));
      }
      if (same(latest, next)) return undefined;
      return write(next);
    }
    // 説明を見たまま、横の欄のスイッチを ON にした場合も同意と同じに扱う
    if (switchKeys(changes).some((k) => changes[k].newValue === true)) {
      const bag = await readWithRetry([KEY_RECORDING_CONSENT, ...RECORDING_KEYS]);
      // 読めなかったとき・読んでいる間に OFF へ戻していたときは同意済みにしない
      if (bag && bag[KEY_RECORDING_CONSENT] === 'pending' && RECORDING_KEYS.some((k) => bag[k] === true)) {
        return storage.set({ [KEY_RECORDING_CONSENT]: 'agreed' });
      }
    }
    return undefined;
  };

  const drain = async () => {
    if (running) return;
    running = true;
    try {
      while (queue.length) {
        const changes = queue.shift();
        // 1件の失敗で列を止めない
        try {
          await handle(changes);
        } catch {
          /* 次の知らせへ進む */
        }
      }
    } finally {
      running = false;
    }
  };

  return {
    /** 新しく入れたとき: 同意まで記録を止める */
    begin: () => write({ [KEY_RECORDING_CONSENT]: 'pending', ...setRecording(false) }),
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
      noteArrival(changes);
      queue.push(changes);
      await drain();
    }
  };
}
