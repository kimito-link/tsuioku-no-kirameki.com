import { describe, expect, it } from 'vitest';
import { decideFeatureAccess, encodeLicenseBody, verifyLicenseToken } from './supporterLicense.js';

const decides = (v) => decideFeatureAccess({
  enforced: true,
  licenseStatus: v.status,
  licenseFeatures: v.payload?.feat ?? null,
  firstSeenAtMs: 0,
  nowMs: Date.now()
}).allowed;

describe('崩れた署名の証明書は「確かめられない」にしない', () => {
  const body = encodeLicenseBody({ kid: 'k2026b', sub: 'x', plan: 'monthly', feat: [], iat: 0, exp: 0 });

  for (const sig of ['!', 'abc$', 'AAAA', 'A'.repeat(85)]) {
    it(`署名が ${JSON.stringify(sig)} なら bad_signature で、期限切れの証明書では開かない`, async () => {
      const v = await verifyLicenseToken(`${body}.${sig}`, { nowMs: Date.now() });
      expect(v.status).toBe('bad_signature');
      expect(decides(v)).toBe(false);
    });
  }

  it('Ed25519 が使えない環境は、今までどおり unverifiable', async () => {
    const tok = `${body}.${'A'.repeat(86)}`;
    expect((await verifyLicenseToken(tok, { nowMs: Date.now(), subtle: null })).status).toBe('unverifiable');
    const notSupported = {
      importKey: async () => { throw Object.assign(new Error('x'), { name: 'NotSupportedError' }); },
      verify: async () => false
    };
    expect((await verifyLicenseToken(tok, { nowMs: Date.now(), subtle: /** @type {any} */ (notSupported) })).status).toBe('unverifiable');
  });
});
