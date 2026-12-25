import { describe, expect, it } from 'vitest';
import { createVenueSeatsDiagPace } from './venueSeatsDiagPace.js';

function setup() {
  let t = 0;
  let open = true;
  const wrote = [];
  const timers = [];
  const publish = createVenueSeatsDiagPace({
    now: () => t,
    write: (obs) => wrote.push([t, obs.participantCount]),
    later: (run, ms) => timers.push({ at: t + ms, run }),
    isOpen: () => open
  });
  return {
    wrote,
    close: () => { open = false; },
    at(ms, participantCount) {
      t = ms;
      for (const timer of timers.splice(0)) timer.at <= t ? timer.run() : timers.push(timer);
      if (participantCount != null) publish({ participantCount, seatsShown: 5 });
    }
  };
}

describe('会場の席の点検結果を保存する間隔', () => {
  it('★人が増え続けても3秒に1回・同じ人数なら10秒に1回', () => {
    const s = setup();
    for (let ms = 0; ms < 30_000; ms += 250) s.at(ms, ms);
    expect(s.wrote).toHaveLength(10);
    const same = setup();
    for (let ms = 0; ms < 30_000; ms += 250) same.at(ms, 7);
    expect(same.wrote.map(([ms]) => ms)).toEqual([0, 10_000, 20_000]);
  });
  it('人数が動いたあと描画が止まっても、最後の人数を残す', () => {
    const s = setup();
    s.at(0, 1);
    s.at(500, 2);
    s.at(900, 3);
    s.at(3000);
    expect(s.wrote).toEqual([[0, 1], [3000, 3]]);
  });
  it('★人数が同じでも、配信が替わったら10秒待たずに残す', () => {
    let t = 0;
    const wrote = [];
    const publish = createVenueSeatsDiagPace({ now: () => t, write: (obs) => wrote.push(obs.liveId), later: () => {}, isOpen: () => true });
    publish({ liveId: 'lv1', enabled: true, participantCount: 5, seatsShown: 5 });
    t = 3000;
    publish({ liveId: 'lv2', enabled: true, participantCount: 5, seatsShown: 5 });
    expect(wrote).toEqual(['lv1', 'lv2']);
  });
  it('会場を閉じたあとには書かない', () => {
    const s = setup();
    s.at(0, 1);
    s.at(500, 2);
    s.close();
    s.at(3000);
    expect(s.wrote).toEqual([[0, 1]]);
  });
});
