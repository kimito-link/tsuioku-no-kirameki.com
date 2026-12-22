import { VOICEVOX_CREDIT, createVoicevox } from './live-view-voicevox.js';

/** voice は live-view-voicevox.js の声の番号。 */
const SPEAKERS = [
  { name: '四国めたん', voice: 0 },
  { name: 'ずんだもん', voice: 3 },
  { name: '春日部つむぎ', voice: 6 }
];
const TEXTS = [
  'こんばんは',
  '今日の配信も楽しみにしてました',
  '初見です、ゲームの音がちょうどよくて聞きやすいです、このまま最後まで見ていきます'
];
const LINES = TEXTS.flatMap((text) => SPEAKERS.map((s) => ({ ...s, text })));

const button = document.getElementById('start');
const result = document.getElementById('result');
const rows = document.getElementById('rows');
const seconds = (ms) => `${(ms / 1000).toFixed(2)}秒`;

document.getElementById('credit').textContent = VOICEVOX_CREDIT;

function addRow(line, clip) {
  const tr = rows.insertRow();
  for (const text of [line.name, line.text, seconds(clip.synthMs), seconds(clip.durationMs)]) tr.insertCell().textContent = text;
}

async function measure() {
  const plugin = window.Capacitor.Plugins.Voicevox;
  const voicevox = createVoicevox(plugin);
  result.textContent = '声を読み込んでいます';
  const { loadMs } = await plugin.load({ threads: 2 });
  await voicevox.load();

  // 本番と同じく、1つを鳴らしている間に次を作る。
  const clips = [];
  let playing = Promise.resolve();
  for (const [i, line] of LINES.entries()) {
    result.textContent = `${i + 1} / ${LINES.length}`;
    const clip = await voicevox.prepare(line.text, line.voice);
    clips.push(clip);
    addRow(line, clip);
    await playing;
    playing = voicevox.play(clip);
  }
  await playing;

  const sum = (key) => clips.reduce((total, clip) => total + clip[key], 0);
  const perSecond = (sum('synthMs') / sum('durationMs')).toFixed(2);
  const verdict = voicevox.isReady() ? '追いつきます' : '追いつきません';
  result.textContent = `${verdict}。声1秒を作るのに${perSecond}秒、最初の読み込みに${seconds(loadMs)}。`;
}

button.addEventListener('click', async () => {
  button.disabled = true;
  rows.replaceChildren();
  try {
    await measure();
  } catch (error) {
    result.textContent = `測れませんでした: ${error.message}`;
  }
  button.disabled = false;
});
