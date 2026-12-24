// iPad のシミュレータの Safari(アプリの中の画面と同じ WebKit)で、会場と数字が並ぶかを縦横で確かめる。
//   macOS と Xcode が要る(.github/workflows/ipad-simulator.yml)。先に npm run build。配信はデモだけで、外には取りに行かない。
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = path.join(ROOT, '.artifacts/ipad-simulator');
const DRIVER = 'http://localhost:4455';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

let safariReady = false;
const server = http.createServer((req, res) => {
  if (req.url === '/safari-ready') safariReady = true;
  const { pathname } = new URL(req.url, 'http://localhost');
  const file = path.join(ROOT, pathname === '/live-view' ? 'app/live-view.html' : decodeURIComponent(pathname));
  try {
    const body = readFileSync(file);
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream' }).end(body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(0, '127.0.0.1');
await new Promise((done) => server.once('listening', done));
const origin = `http://127.0.0.1:${server.address().port}`;

// シミュレータの起動で重くなる前に立ち上げておく。
const driver = spawn('safaridriver', ['-p', '4455'], { stdio: 'inherit' });
driver.on('exit', (code) => console.log(`[ipad] safaridriver 終了 ${code}`));

const { devices } = JSON.parse(execFileSync('xcrun', ['simctl', 'list', 'devices', 'available', '--json'], { encoding: 'utf8' }));
const ipads = Object.values(devices).flat().filter((d) => d.name.startsWith('iPad'));
const ipad = ipads.find((d) => /11-inch/.test(d.name)) ?? ipads[0];
if (!ipad) throw new Error('iPad のシミュレータが無い');
console.log(`[ipad] ${ipad.name}`);
execFileSync('xcrun', ['simctl', 'bootstatus', ipad.udid, '-b'], { stdio: 'inherit' });
execFileSync('open', ['-a', 'Simulator', '--args', '-CurrentDeviceUDID', ipad.udid]);

async function wd(method, url, body) {
  // 撮影や回転で数秒止まる間に、使い回しの接続は safaridriver が切る(ECONNRESET)。毎回つなぎ直す。
  const res = await fetch(DRIVER + url, { method, headers: { connection: 'close' }, body: body && JSON.stringify(body) });
  const { value } = await res.json();
  if (!res.ok) throw new Error(`${method} ${url}: ${value.error} ${value.message}`);
  return value;
}

// 起動した直後の Safari は重く、safaridriver の待ち時間(約1分)に間に合わない。先に開いて、ページを取りに来るまで待つ。
async function openSafari() {
  safariReady = false;
  for (let i = 0; !safariReady && i < 90; i += 1) {
    if (i % 30 === 0) spawnSync('xcrun', ['simctl', 'openurl', ipad.udid, `${origin}/safari-ready`], { stdio: 'inherit' });
    await sleep(2000);
  }
  console.log(`[ipad] Safari ${safariReady ? 'がページを開いた' : 'がページを開かないまま進む'}`);
}

let failed = 0;
function check(name, ok, detail) {
  console.log(`[ipad] ${ok ? '○' : '×'} ${name} ${JSON.stringify(detail)}`);
  if (!ok) failed += 1;
}

const MEASURE = `
  const box = (s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; };
  return {
    win: { w: innerWidth, h: innerHeight },
    venue: box('#lvWebVenue'), numbers: box('body'), cards: box('#liveStatCards'),
    seats: document.querySelectorAll('#lvWebVenue .v-seat').length,
    face: document.querySelector('#lvWebVenue .v-seat img').offsetWidth,
    top: getComputedStyle(document.querySelector('#topSupportRankStrip')).display,
    sideScroll: document.documentElement.scrollWidth > innerWidth,
    ua: navigator.userAgent
  };`;

let session = '';
try {
  for (let i = 0; ; i += 1) {
    try {
      await wd('GET', '/status');
      break;
    } catch (error) {
      if (i === 120) {
        spawnSync('lsof', ['-nP', '-iTCP', '-sTCP:LISTEN'], { stdio: 'inherit' });
        throw error;
      }
      await sleep(1000);
    }
  }
  await openSafari();
  for (let i = 1; !session; i += 1) {
    try {
      ({ sessionId: session } = await wd('POST', '/session', { capabilities: { alwaysMatch: {
        browserName: 'safari', platformName: 'iOS', 'safari:useSimulator': true, 'safari:deviceUDID': ipad.udid
      } } }));
    } catch (error) {
      console.log(`[ipad] Safari につながらない(${i}回目) ${error.message}`);
      if (i === 5) throw error;
      // 時間切れになった接続は Safari に残り、次から「already paired」で断られる。Safari ごと閉じて開き直す。
      spawnSync('xcrun', ['simctl', 'terminate', ipad.udid, 'com.apple.mobilesafari'], { stdio: 'inherit' });
      await openSafari();
    }
  }
  const s = `/session/${session}`;
  const run = (script) => wd('POST', `${s}/execute/sync`, { script, args: [] });
  mkdirSync(OUT, { recursive: true });

  await wd('POST', `${s}/url`, { url: `${origin}/live-view?v=demo` });
  for (let i = 0; !(await run("return !!document.querySelector('#lvWebVenueBtn')")); i += 1) {
    if (i === 60) throw new Error('会場のボタンが出ない');
    await sleep(500);
  }
  await run("document.querySelector('#lvWebVenueBtn').click()");

  let last = '';
  for (let turn = 0; turn < 2; turn += 1) {
    // Mac が重いと、回す合図から画面が回るまで何十秒もかかる。向きが変わるのを待ってから、並びが落ち着く間をおく。
    for (let i = 0; i < 60 && (await run("return innerWidth > innerHeight ? '横' : '縦'")) === last; i += 1) await sleep(1000);
    await sleep(6000);
    const m = await run(MEASURE);
    const way = m.win.w > m.win.h ? '横' : '縦';
    if (turn === 0) console.log(`[ipad] ${m.ua}`);
    check(`${way}: 前と違う向き`, way !== last, m.win);
    last = way;
    const beside = way === '横'
      ? Math.abs(m.numbers.x - m.venue.w) < 1 && Math.abs(m.venue.h - m.win.h) < 1
      : Math.abs(m.numbers.y - m.venue.h) < 1 && Math.abs(m.venue.w - m.win.w) < 1;
    check(`${way}: 会場と数字が重ならずに並ぶ`, beside, { venue: m.venue, numbers: m.numbers });
    check(`${way}: 数字のカードが欄の中に入る`, m.cards.x >= m.numbers.x && m.cards.x + m.cards.w <= m.win.w + 1, m.cards);
    check(`${way}: 席が大きい顔で出る`, m.seats > 0 && m.face === 72, { seats: m.seats, face: m.face });
    check(`${way}: 応援者トップは数字の側に出ない・横にはみ出さない`, m.top === 'none' && !m.sideScroll, { top: m.top });
    writeFileSync(path.join(OUT, `ipad-${turn}.png`), Buffer.from(await wd('GET', `${s}/screenshot`), 'base64'));
    execFileSync('xcrun', ['simctl', 'io', ipad.udid, 'screenshot', path.join(OUT, `device-${turn}.png`)]);
    if (turn === 0) {
      execFileSync('osascript', ['-e', 'tell application "Simulator" to activate', '-e', 'delay 1', '-e', 'tell application "System Events" to key code 123 using command down']);
    }
  }
} finally {
  if (session) await wd('DELETE', `/session/${session}`).catch(() => {});
  driver.kill();
  server.close();
}
process.exitCode = failed ? 1 : 0;
