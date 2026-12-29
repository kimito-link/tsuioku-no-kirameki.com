import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  contribRankingMirrorChanged,
  contribRankingMirrorProgramLv,
  nextContribRankingMirror,
  programLvsAreDifferentBroadcasts
} from './contribRankingMirror.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');

const person = (name) => ({ rank: 1, name, contribution: 5105, isAnonymous: false });

describe('programLvsAreDifferentBroadcasts', () => {
  it('両方 lv で違うときだけ別の番組', () => {
    expect(programLvsAreDifferentBroadcasts('lv1', 'lv2')).toBe(true);
    expect(programLvsAreDifferentBroadcasts('LV1', 'lv1')).toBe(false);
    expect(programLvsAreDifferentBroadcasts('lv1', '')).toBe(false);
    expect(programLvsAreDifferentBroadcasts('lv1', 'ch9')).toBe(false);
    expect(programLvsAreDifferentBroadcasts('', 'lv2')).toBe(false);
  });
});

describe('nextContribRankingMirror', () => {
  const prev = {
    rows: [person('今週の人')],
    capturedAt: 10,
    liveId: 'ch2646436',
    lastOk: true,
    lastStatus: 200,
    programLv: 'lv1000'
  };

  it('★項目が欠けた返事（rows が null）でも、同じ番組の人を空で消さない', () => {
    const next = nextContribRankingMirror(prev, {
      liveId: 'ch2646436',
      requestedProgramLv: 'lv1000',
      currentProgramLv: 'lv1000',
      rows: null,
      lastOk: true,
      lastStatus: 200,
      capturedAt: 20
    });
    expect(next.rows).toEqual([person('今週の人')]);
    expect(next.programLv).toBe('lv1000');
    expect(next.lastOk).toBe(true);
    expect(next.liveId).toBe('ch2646436');
  });

  const unlabeled = (liveId) => ({ rows: [person('古い人')], capturedAt: 5, liveId, lastOk: true, lastStatus: 200 });
  const emptyReply = (liveId, lastOk) => ({
    liveId, requestedProgramLv: 'lv2000', currentProgramLv: 'lv2000', rows: null, lastOk, lastStatus: lastOk ? 200 : 503, capturedAt: 30
  });

  it('番組が書いていない古い保存は、lv… のタブと、取得に失敗したときは消さない', () => {
    expect(nextContribRankingMirror(unlabeled('lv2000'), emptyReply('lv2000', true)).rows).toEqual([person('古い人')]);
    expect(nextContribRankingMirror(unlabeled('ch2646436'), emptyReply('ch2646436', false)).rows).toEqual([person('古い人')]);
  });

  it('★チャンネルの番組が書いていない古い保存は、成功した返事に誰もいなければ空にする', () => {
    const next = nextContribRankingMirror(unlabeled('ch2646436'), emptyReply('ch2646436', true));
    expect(next.rows).toEqual([]);
    expect(next.programLv).toBe('lv2000');
  });

  it('★同じ順位が取れ直したら取った時刻は進み、欠けた返事では進まない', () => {
    const again = nextContribRankingMirror(prev, {
      liveId: 'ch2646436', requestedProgramLv: 'lv1000', currentProgramLv: 'lv1000', rows: prev.rows, lastOk: true, lastStatus: 200, capturedAt: 20
    });
    expect(again.capturedAt).toBe(20);
    expect(contribRankingMirrorChanged(prev, again)).toBe(true);
    const missing = nextContribRankingMirror(prev, {
      liveId: 'ch2646436', requestedProgramLv: 'lv1000', currentProgramLv: 'lv1000', rows: null, lastOk: true, lastStatus: 200, capturedAt: 20
    });
    expect(missing.capturedAt).toBe(10);
  });

  it('★別の番組の保存は、今の番組の空の返事で残さない', () => {
    const next = nextContribRankingMirror(prev, {
      liveId: 'ch2646436',
      requestedProgramLv: 'lv2000',
      currentProgramLv: 'lv2000',
      rows: null,
      lastOk: true,
      lastStatus: 200,
      capturedAt: 40
    });
    expect(next.rows).toEqual([]);
    expect(next.programLv).toBe('lv2000');
    expect(next.liveId).toBe('ch2646436');
  });

  it('★届くのが遅れた別番組の順位では、今の番組の人を上書きしない', () => {
    const next = nextContribRankingMirror(prev, {
      liveId: 'ch2646436',
      requestedProgramLv: 'lv999',
      currentProgramLv: 'lv1000',
      rows: [person('先週の人')],
      lastOk: true,
      lastStatus: 200,
      capturedAt: 50
    });
    expect(next.rows).toEqual([person('今週の人')]);
    expect(next.programLv).toBe('lv1000');
  });

  it('今の番組の順位が来たら、その人に置き換えて番組を書く', () => {
    const next = nextContribRankingMirror(prev, {
      liveId: 'ch2646436',
      requestedProgramLv: 'lv2000',
      currentProgramLv: 'lv2000',
      rows: [person('新しい人')],
      lastOk: true,
      lastStatus: 200,
      capturedAt: 60
    });
    expect(next.rows).toEqual([person('新しい人')]);
    expect(next.programLv).toBe('lv2000');
  });

  it('番組が変わったと分かった時点で、返事を待たずに先週の人を外す', () => {
    const next = nextContribRankingMirror(prev, {
      liveId: 'ch2646436',
      requestedProgramLv: 'lv2000',
      currentProgramLv: 'lv2000',
      capturedAt: 70
    });
    expect(next.rows).toEqual([]);
    expect(next.programLv).toBe('lv2000');
  });

  it('同じ中身なら書き直さない（人の一覧がちらつかない）', () => {
    const aligned = nextContribRankingMirror(prev, {
      liveId: 'ch2646436',
      requestedProgramLv: 'lv1000',
      currentProgramLv: 'lv1000',
      capturedAt: 80
    });
    expect(contribRankingMirrorChanged(prev, aligned)).toBe(false);
    expect(contribRankingMirrorProgramLv(prev)).toBe('lv1000');
  });
});

describe('貢献度ランキングとギフト履歴の配線', () => {
  const content = read('src/extension/content-entry.js');
  const popup = read('src/extension/popup-entry.js');

  it('★ギフトと広告の保存は nextContribRankingMirror の判断だけを使う', () => {
    for (const name of ['maybeFetchKokenContribRankingMirrorOnce', 'maybeFetchNicoadContribRankingMirrorOnce']) {
      const start = content.indexOf(`function ${name}(`);
      expect(start, name).toBeGreaterThan(-1);
      const body = content.slice(start, content.indexOf('\nfunction ', start + 10));
      expect(body).toContain('nextContribRankingMirror(');
      expect(body).toContain('liveId: lid,');
    }
    expect(content).toContain('if (curLid !== lid) return;\n        void recordAdObservation(lid, rowsSafe);');
  });

  it('★ギフト履歴は、届いた時点の番組が違う返事を書かない', () => {
    const contentAt = content.indexOf('function maybeFetchKokenGiftHistoryMirrorOnce(');
    const contentBody = content.slice(contentAt, content.indexOf('\nfunction ', contentAt + 10));
    expect(contentBody).toContain('if (curLid !== lid) return;');
    expect(contentBody).toContain('programLvsAreDifferentBroadcasts(target.apiLv, resolveApiProgramLvForLiveId(curLid))');
    const popupAt = popup.indexOf('async function syncKokenGiftHistoryForPopup(');
    const popupBody = popup.slice(popupAt, popup.indexOf('\nasync function ', popupAt + 10));
    expect(popupBody).toContain('programLvsAreDifferentBroadcasts(target.apiLv, currentTarget.apiLv)');
    expect(popupBody).toContain('{ now: Date.now(), liveId: target.apiLv }');
  });

  it('★開いたままの画面は、番組が替わったら直前のギフトと広告の人を残さない', () => {
    const at = popup.indexOf('officialGiftRows = pickKokenStorageRows');
    expect(at).toBeGreaterThan(0);
    const body = popup.slice(at, popup.indexOf('const _prevGiftPicks = STORY_SOURCE_STATE.giftThrowerPicks;', at));
    expect(body).toContain('programLvsAreDifferentBroadcasts(STORY_SOURCE_STATE.giftRankingProgramLv, rankingPrograms.gift)');
    expect(body).toContain('programLvsAreDifferentBroadcasts(STORY_SOURCE_STATE.adRankingProgramLv, rankingPrograms.ad)');
  });

  it('★保存が返ってこなくても後ろの順位を止めず、待つのをやめた件は書かない', () => {
    const content = read('src/extension/content-entry.js');
    expect(content).toContain('const enqueueContribRankingMirror = createKeyedStorageQueue(');
    expect(content.split('enqueueContribRankingMirror(key, async (expired) =>')).toHaveLength(3);
    expect(content.split('if (expired() || !mirror || !contribRankingMirrorChanged(stored, mirror)) return;')).toHaveLength(3);
  });

  it('★追い越された描画は、いま出ている人を消さない(打ち切りの後で入れ替える)', () => {
    const popup = read('src/extension/popup-entry.js');
    const paint = popup.slice(popup.indexOf('async function paintStoryUserLaneCoalesced('));
    const cut = paint.indexOf('if (seq !== _storyLanePaintSeq) return;');
    const clear = paint.indexOf('STORY_SOURCE_STATE.giftThrowerPicks = []');
    expect(cut).toBeGreaterThan(0);
    expect(clear).toBeGreaterThan(cut);
  });
});
