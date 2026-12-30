import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

/** v0.1.1729 スマホ化 第1段: 送る側(status)と見る側(③WEB)の配線が外れていないこと。 */
const status = readFileSync(new URL('./status-entry.js', import.meta.url), 'utf8');
const liveView = readFileSync(new URL('../../app/live-view.js', import.meta.url), 'utf8');

describe('スマホの WEB版を早く新しくする配線', () => {
  it('自動送信の判定に「中身が前回の送信から変わったか」を渡し、送ったらその中身を覚える', () => {
    expect(status).toMatch(/changed:\s*Boolean\(sig\)\s*&&\s*sig\s*!==\s*_autoPublishLastSentSig/);
    expect(status).toMatch(/_autoPublishLastLaunchAtMs = Date\.now\(\);\s*_autoPublishLastSentSig = sig;/);
  });
  it('★v0.1.1735: 鏡を書き直しただけ(中身が同じ)なら「変わった」で送らない・届かなかった中身は忘れる', () => {
    expect(status).toMatch(/decision\.reason === 'changed' && contentSig && contentSig === _autoPublishLastContentSig\) \{\s*_autoPublishLastSentSig = sig;\s*return;/);
    expect(status).toContain("if (!(r && r.ok)) _autoPublishLastContentSig = '';");
  });
  it('★v0.1.1735: 送信担当は補助データを描き直しのたびに読む(v0.1.1736 で周期5秒に合わせて4.5秒)', () => {
    expect(status).toContain('(IS_STATUS_PUBLISHER ? PUBLISHER_EXTRAS_REFETCH_MS : EXTRAS_REFETCH_MS)');
    expect(status).toContain('const PUBLISHER_EXTRAS_REFETCH_MS = 4500;');
  });
  it('★v0.1.1736: スマホが開いている間(送信の返事 viewerActive)だけ、5秒ごとに描き直し・5秒で送る', () => {
    expect(status).toContain("const ack = readPublishAck(await res.json().catch(() => null), Date.now());");
    expect(status).toContain("_phoneViewingUntilMs = ack.viewingUntilMs;");
    expect(status).toContain("allowGzip: _publishGzipOk && !_publishGzipRefused");
    expect(status).toContain('const changedIntervalMs = isPhoneViewing() ? VIEWER_ACTIVE_PUBLISH_INTERVAL_MS : undefined;');
    expect(status).toContain('if (!first && IS_STATUS_PUBLISHER && !shouldRunPublisherTick({ tickNo: _publisherTickNo++, viewerActive: isPhoneViewing() })) return;');
  });
  it('★v0.1.1735: gzip で送り、受け口が解けなければ(400 bad body)JSON で送り直して以後は縮めない', () => {
    expect(status).toMatch(/if \(sent\.gzip && res\.status === 400 && [^\n]*'bad body'\) \{\s*_publishGzipRefused = true;/);
  });
  it('③WEB は前回の ETag を If-None-Match に載せ、304 なら塗り直さずバナーだけ進める', () => {
    expect(liveView).toMatch(/'If-None-Match': _lastEtag/);
    expect(liveView).toMatch(/res\.status === 304\) return SNAPSHOT_NOT_MODIFIED/);
    expect(liveView).toMatch(/jsonBlob === SNAPSHOT_NOT_MODIFIED\) \{\s*\/\/[^\n]*\n\s*refreshStaleBanner\(_latestSnapshot\);/);
    expect(liveView).toMatch(/const POLL_INTERVAL_MS = 5_000;/);
  });
  it('③WEB は画面が表に戻ったら即1回取る(裏にある間は周期が取らない)', () => {
    expect(liveView).toMatch(/addEventListener\('visibilitychange', \(\) => \{\s*if \(!document\.hidden\) refresh\(token\)/);
    // 裏にある間は取らない(iPhone アプリで読み上げ中だけは例外=isPausedInBackground)。
    expect(liveView).toMatch(/if \(isPausedInBackground\(\)\) return;\s*refresh\(token\)/);
    expect(liveView).toContain("return typeof document !== 'undefined' && document.hidden && !_native.keepAliveInBackground();");
  });
  it('送信の成否で失敗の連続回数を数え、判定に渡す', () => {
    expect(status).toMatch(/failStreak: _autoPublishFailStreak/);
    expect(status).toMatch(/_autoPublishFailStreak = r && r\.ok \? 0 : _autoPublishFailStreak \+ 1;/);
  });
});

describe('スマホは1配信だけ映す配線(2026-10-21)', () => {
  it('配信者カードは映している配信の lives を使う(lives[0] 固定ではない)', () => {
    expect(liveView).toMatch(/paintBroadcasterCard\(extrapolateLiveForDisplay\(pickLiveForCard\(jsonBlob\), jsonBlob\.generatedAt, Date\.now\(\)\)\)/);
    // v0.1.1738: 304(中身同じ)でも「経過」を進めて描き直す。
    expect(liveView).toContain("if (_latestSnapshot) paintBroadcasterCard(extrapolateLiveForDisplay(pickLiveForCard(_latestSnapshot), _latestSnapshot.generatedAt, Date.now()));");
    expect(liveView).not.toMatch(/paintBroadcasterCard\(Array\.isArray\(jsonBlob\.lives\) \? jsonBlob\.lives\[0\]/);
  });
  it('映す配信が変わったら lv を差し替えて起動し直す', () => {
    expect(liveView).toMatch(/isLiveSwitched\(_shownLiveId, nextLiveId\) \|\| \(!_shownLiveId && nextLiveId\)\) \{\s*switchToLive\(nextLiveId\);\s*return;/);
    expect(liveView).toMatch(/u\.searchParams\.set\('lv', lv\);\s*location\.replace\(u\.href\);/);
  });
});

describe('配線: スマホ版の利用者ごとの鍵(v0.1.1731)', () => {
  const src = readFileSync(new URL('./status-entry.js', import.meta.url), 'utf8');
  it('送信は getPublishCredentials の鍵とヘッダで送る(共有キーのヘッダを直書きしない)', () => {
    expect(src).toContain('buildPublishInit(creds.headers, jsonText');
    expect(src).toContain('buildPublishBody(creds, jsonBlob)');
    expect(src).not.toMatch(/'x-share-key': ingestKey/);
  });
  it('同意 OFF でサーバーの利用者データを消す・401 で鍵を捨てる・同意 ON で鍵をもらう', () => {
    expect(src).toMatch(/if \(!value\) \{[\s\S]{0,700}?await deleteDeviceOnServer\(/);
    expect(src).toMatch(/shouldForgetDeviceCred\(creds\.mode, res\.status\)\) void forgetDeviceCred\(\)/);
    expect(src).toMatch(/maybeRegisterDevice\(\{ optedIn: _webPublishOptIn === true/);
    expect(src).toContain('hasKeys: Boolean(getPublishCredentials(getUploadConfig()))');
  });
});

describe('配線: 📱 スマホで見る(v0.1.1732)', () => {
  const src = readFileSync(new URL('./status-entry.js', import.meta.url), 'utf8');
  it('同意スイッチは共有キーが無くても出す(null を返さない)・発行と作り直しを渡す', () => {
    const at = src.indexOf('function buildAutoPublishConsentToggle() {');
    const body = src.slice(at, src.indexOf('function buildWebUrlButton() {'));
    expect(body).toContain('return buildSmartphoneCard({');
    expect(body).not.toMatch(/return null/);
    expect(body).toContain('setOptIn: (next) => setWebPublishOptIn(next)');
    expect(body).toContain('rotate: rotateDeviceViewToken');
  });
  it('手動の共有ボタンも利用者の鍵で出る', () => {
    expect(src).toContain('if (!getPublishCredentials(getUploadConfig())) return null;');
  });
});

describe('配線: サイドパネルを閉じても送り続ける(v0.1.1733)', () => {
  const popup = readFileSync(new URL('./popup-entry.js', import.meta.url), 'utf8');
  it('watch ページに埋め込んだパネル(受動ビュー以外)でも送信担当を置く', () => {
    expect(popup).toContain("import { startStatusPublisherHost } from './statusPublisherHost.js';");
    expect(popup).toMatch(/if \(INLINE_EMBED_WATCH && !INLINE_PASSIVE && typeof window !== 'undefined'\) \{\s*try \{\s*startStatusPublisherHost\(/);
  });
  it('送信担当はタブが裏に回っても更新を止めない', () => {
    expect(status).toContain('const IS_STATUS_PUBLISHER = isStatusPublisherMode(location.search);');
    expect(status).toContain('if (!first && document.hidden && !IS_STATUS_PUBLISHER) return;');
  });
});
