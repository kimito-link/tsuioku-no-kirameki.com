// 合成デモだけをローカル応答で返す。実サーバー・外部HTTP・WebSocketにはつながない。
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('../../../', import.meta.url)));
// 本番と同じホスト条件を使うが、通信はすべて下のローカル応答へ差し替える。
export const origin = 'https://app.tsuioku-no-kirameki.com';
const types = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.css': 'text/css' };
const vercel = JSON.parse(await readFile(resolve(root, 'vercel.json'), 'utf8'));
// 最初の CSP が全ページ共通のもの(後ろに、別ウィンドウの会場に映像を出すページだけの CSP がある)
const csp = vercel.headers.flatMap(x => x.headers).find(x => x.key === 'Content-Security-Policy').value;

export async function servePhoneDemo(page) {
    let missingVoiceRequests = 0;
    const apiRequests = [];
    await page.routeWebSocket('**/*', socket => socket.close());
    await page.context().route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname.startsWith('/api/')) { apiRequests.push(url.pathname); return route.fulfill({ status: 404, body: '{}' }); }
      if (url.pathname.startsWith('/app/demo/voice/')) {
        missingVoiceRequests++;
        return route.fulfill({ status: 404, body: 'not found' });
      }
      if (url.pathname === '/app/demo/snapshot.json') return route.fulfill({ json: {
        lives: [{ liveId: 'lv900000000001', lv: 'lv900000000001', title: '合成デモ', commentCount: 12 }],
      } });
      const path = resolve(root, '.' + (/^\/(live-view|live|phone)$/.test(url.pathname) ? `/app${url.pathname}.html` : url.pathname));
      if (!path.startsWith(root + sep) && path !== root) return route.abort();
      try {
        return route.fulfill({ body: await readFile(path), contentType: types[extname(path)] || 'application/octet-stream', headers: { 'Content-Security-Policy': csp } });
      } catch { return route.fulfill({ status: 404, body: 'not found' }); }
    });
    return { voiceRequests: () => missingVoiceRequests, apiRequests };
}
