// 状態ページの応援者ランキングの顔に、POP と同じ影響力の札を付ける(人数の控えが変わったら描き直す)。
import { buildSupporterRankingRows } from '../lib/supporterRankingDom.js';
import { stampStoryLaneInfluence, startInfluenceMarkWatch } from './popup/influenceLane.js';

/** @type {Map<HTMLElement, { rows: object[], lv: string, io: any }>} */
const painted = new Map();

/**
 * @param {HTMLElement} body
 * @param {object[]} rows
 * @param {string} lv
 * @param {any} io buildSupporterRankingRows の io
 */
export function paintSupporterRankingWithInfluence(body, rows, lv, io) {
  painted.set(body, { rows, lv, io });
  body.replaceChildren(buildSupporterRankingRows(rows, {
    ...io,
    supporterRowToPersonTile: (r, tileIo) => {
      const tile = io.supporterRowToPersonTile(r, tileIo);
      stampStoryLaneInfluence([tile], lv);
      return tile;
    }
  }));
  startInfluenceMarkWatch({
    renderLane: () => {
      for (const [el, v] of painted) {
        if (el.isConnected) paintSupporterRankingWithInfluence(el, v.rows, v.lv, v.io);
        else painted.delete(el);
      }
    }
  });
}
