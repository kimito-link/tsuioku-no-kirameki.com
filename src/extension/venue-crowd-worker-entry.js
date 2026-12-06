// venue-crowd-worker-entry.js — 会場の群衆(光の海)を別スレッドで描く専用 Worker(2026-12-06 遅い PC)。
//
// ★役割は1つ: 会場から受け取った OffscreenCanvas に drawCrowdOnCanvas で描く(描き方は src/lib/crowdRasterizer.js が正本)。
//   IndexedDB にも chrome.* にも触れない。窓口は src/lib/venueCrowdCanvasHost.js。
//   起動時 → {type:'ready'} か {type:'unsupported'}(会場は 'ready' を見てから canvas を渡す)。
//   {type:'init', canvas, width, height} / {type:'size', width, height} / {type:'draw', count, seed, anim} → 描いたら {type:'drawn'}。
import { drawCrowdOnCanvas } from '../lib/crowdRasterizer.js';

/** @type {any} */
let canvas = null;

self.onmessage = (/** @type {MessageEvent<any>} */ ev) => {
  const msg = ev.data;
  if (!msg) return;
  try {
    if (msg.type === 'init') {
      canvas = msg.canvas;
      canvas.width = msg.width;
      canvas.height = msg.height;
    } else if (msg.type === 'size' && canvas) {
      canvas.width = msg.width;
      canvas.height = msg.height;
    } else if (msg.type === 'draw') {
      if (canvas && canvas.width > 0) drawCrowdOnCanvas(canvas, msg.count, msg.seed, msg.anim);
      self.postMessage({ type: 'drawn' });
    }
  } catch {
    if (msg.type === 'draw') self.postMessage({ type: 'drawn' });
  }
};

self.postMessage({ type: typeof OffscreenCanvas === 'function' ? 'ready' : 'unsupported' });
