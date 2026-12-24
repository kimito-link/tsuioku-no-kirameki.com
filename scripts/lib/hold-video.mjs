/** 短い動画は見ている間に終わり、YouTube が次の動画へ自動で移る(確かめている動画が変わる)。止めておく */
export async function holdVideo(page) {
  await page.evaluate(() => {
    const stop = () => { const v = document.querySelector('video'); if (v && !v.paused) v.pause(); };
    stop();
    setInterval(stop, 1000);
  }).catch(() => {});
}
