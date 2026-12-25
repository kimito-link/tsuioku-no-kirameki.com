import { readUint32Varint } from './protobufVarint.js';

/**
 * length-delimited（varint 長 + ペイロード）の連続を分割する。
 * 末尾が varint／ペイロードの途中で切れている場合は、確定したフレームだけ返し **残りバイトを tail として返す**。
 *
 * @param {Uint8Array} bytes
 * @returns {{ frames: Uint8Array[], tail: Uint8Array }}
 */
export function splitLengthDelimitedMessagesWithTail(bytes) {
  /** @type {Uint8Array[]} */
  const frames = [];
  let offset = 0;
  while (offset < bytes.length) {
    const vr = readUint32Varint(bytes, offset);
    if (!vr) break;
    const frameStart = offset + vr.length;
    const frameEnd = frameStart + vr.value;
    if (frameEnd > bytes.length) break;
    frames.push(bytes.subarray(frameStart, frameEnd));
    offset = frameEnd;
  }
  const tail =
    offset < bytes.length ? bytes.subarray(offset) : new Uint8Array(0);
  return { frames, tail };
}

/**
 * @param {Uint8Array[]} parts
 * @returns {Uint8Array}
 */
export function concatUint8Arrays(parts) {
  let len = 0;
  for (const p of parts) len += p.length;
  const out = new Uint8Array(len);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/**
 * fetch ReadableStream 等で分割された NDGR バイナリを連結して length-delimited フレームを取り出す。
 *
 * @param {{ maxPendingBytes?: number, onDrop?: (bytes: number, sameFrame: boolean) => void }} [options]
 *   onDrop は、大きすぎる枠を読み飛ばすたびに呼ぶ(sameFrame = 前に知らせた枠の続き)
 */
export function createLengthDelimitedStreamAccumulator(options = {}) {
  const maxPending = Math.max(
    4096,
    Math.min(Number(options.maxPendingBytes) || 2_000_000, 8_000_000)
  );
  /** @type {Uint8Array} */
  let pending = new Uint8Array(0);
  let droppedBytes = 0;
  let totalFrames = 0;
  /** 大きすぎて読まない枠の、まだ届いていない残り。この分を読み飛ばすと次の枠の頭に戻れる */
  let skipBytes = 0;

  return {
    /**
     * @param {Uint8Array} chunk
     * @param {(frame: Uint8Array) => void} onFrame
     */
    push(chunk, onFrame) {
      if (!chunk?.length) return;
      const skipped = Math.min(skipBytes, chunk.length);
      skipBytes -= skipped;
      droppedBytes += skipped;
      if (skipped) options.onDrop?.(skipped, true);
      const rest = chunk.subarray(skipped);
      if (!rest.length) return;
      const combined = pending.length === 0 ? rest : concatUint8Arrays([pending, rest]);
      const { frames, tail } = splitLengthDelimitedMessagesWithTail(combined);
      // 上限は、そろった枠を取り出した残りにだけ掛ける(先に切ると、読める枠まで捨てて区切りがずれる)。
      // 残りが上限を超える枠は、頭だけ切らずにその枠ごと読み飛ばす
      if (tail.length > maxPending) {
        const head = readUint32Varint(tail, 0);
        skipBytes = head ? head.length + head.value - tail.length : 0;
        droppedBytes += tail.length;
        options.onDrop?.(tail.length, false);
        pending = new Uint8Array(0);
      } else pending = new Uint8Array(tail);
      for (const fr of frames) {
        totalFrames += 1;
        onFrame(fr);
      }
    },

    getStats() {
      return {
        pendingBytes: pending.length,
        droppedBytes,
        totalFrames
      };
    },

    reset() {
      pending = new Uint8Array(0);
      skipBytes = 0;
      droppedBytes = 0;
      totalFrames = 0;
    }
  };
}

/**
 * バッファ全体を length-delimited（varint 長 + ペイロード）の連続として分割する。
 * 末尾が途中で切れている場合は **確定したメッセージだけ**返し残りは捨てる（後方互換）。
 *
 * @param {Uint8Array} bytes
 * @returns {Uint8Array[]}
 */
export function splitLengthDelimitedMessages(bytes) {
  return splitLengthDelimitedMessagesWithTail(bytes).frames;
}
