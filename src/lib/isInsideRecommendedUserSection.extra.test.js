import { describe, it, expect } from 'vitest';
import { isInsideRecommendedUserSection } from './isInsideRecommendedUserSection.js';

const COMBINED_CLASS_SELECTOR =
  '[class*="user-recommend"],[class*="UserRecommend"],[class*="recommend-user"],[class*="RecommendCreator"],[class*="FollowingRecommend"],[class*="follow-recommend"],[class*="FollowRecommend"],[class*="RecommendedUser"],[class*="recommended-user"],[class*="SuggestedCreator"],[class*="SideRecommend"],[class*="PickUpUser"],[class*="PickupUser"]';
const USER_LINK_SELECTOR = 'a[href*="/user/"]';

function createAnchor(hrefValue, options = {}) {
  const anchor = {
    getAttributeCalls: [],
    getAttribute(name) {
      anchor.getAttributeCalls.push(name);
      if (options.getAttributeError) throw options.getAttributeError;
      return name === 'href' ? hrefValue : null;
    },
  };
  return anchor;
}

function createElement(options = {}) {
  const {
    firstResult = null,
    firstError = null,
    secondResult = null,
    secondError = null,
  } = options;
  const element = {
    calls: [],
    closest(selector) {
      element.calls.push(selector);
      if (element.calls.length === 1) {
        if (firstError) throw firstError;
        return firstResult;
      }
      if (secondError) throw secondError;
      return secondResult;
    },
  };
  return element;
}

function elementWithHref(hrefValue, anchorOptions) {
  return createElement({ secondResult: createAnchor(hrefValue, anchorOptions) });
}

describe('isInsideRecommendedUserSection - invalid element', () => {
  it('returns false for null', () => {
    expect(isInsideRecommendedUserSection(null)).toBe(false);
  });

  it('returns false for undefined', () => {
    expect(isInsideRecommendedUserSection(undefined)).toBe(false);
  });

  it('returns false when called with no argument', () => {
    expect(isInsideRecommendedUserSection()).toBe(false);
  });

  it('returns false for an empty string', () => {
    expect(isInsideRecommendedUserSection('')).toBe(false);
  });

  it('returns false for 0 and false', () => {
    expect(isInsideRecommendedUserSection(0)).toBe(false);
    expect(isInsideRecommendedUserSection(false)).toBe(false);
  });

  it('returns false for an object without closest', () => {
    expect(isInsideRecommendedUserSection({})).toBe(false);
    expect(isInsideRecommendedUserSection({ id: 'dummy-12345' })).toBe(false);
    expect(isInsideRecommendedUserSection([])).toBe(false);
  });

  it('returns false when closest is not a function', () => {
    expect(isInsideRecommendedUserSection({ closest: null })).toBe(false);
    expect(isInsideRecommendedUserSection({ closest: undefined })).toBe(false);
    expect(isInsideRecommendedUserSection({ closest: 'closest' })).toBe(false);
    expect(isInsideRecommendedUserSection({ closest: 12345 })).toBe(false);
    expect(isInsideRecommendedUserSection({ closest: {} })).toBe(false);
    expect(isInsideRecommendedUserSection({ closest: true })).toBe(false);
  });

  it('returns false for a plain string, a number and a full-width / emoji string', () => {
    expect(isInsideRecommendedUserSection('dummy-text')).toBe(false);
    expect(isInsideRecommendedUserSection(12345)).toBe(false);
    expect(isInsideRecommendedUserSection('ダミーテキスト')).toBe(false);
    expect(isInsideRecommendedUserSection('😀😀😀')).toBe(false);
  });

  it('returns false for a huge string without closest', () => {
    expect(isInsideRecommendedUserSection('x'.repeat(100000))).toBe(false);
  });
});

describe('isInsideRecommendedUserSection - first closest (combined class selector)', () => {
  it('calls closest first with the combined class selector', () => {
    const element = createElement({ firstResult: null, secondResult: null });
    expect(isInsideRecommendedUserSection(element)).toBe(false);
    expect(element.calls).toEqual([COMBINED_CLASS_SELECTOR, USER_LINK_SELECTOR]);
  });

  it('returns true and does not call closest a second time when the first returns a truthy object', () => {
    const element = createElement({ firstResult: { id: 'dummy-section' } });
    expect(isInsideRecommendedUserSection(element)).toBe(true);
    expect(element.calls).toEqual([COMBINED_CLASS_SELECTOR]);
  });

  it('returns true when the first closest returns any truthy value', () => {
    expect(isInsideRecommendedUserSection(createElement({ firstResult: 'matched' }))).toBe(true);
    expect(isInsideRecommendedUserSection(createElement({ firstResult: 1 }))).toBe(true);
    expect(isInsideRecommendedUserSection(createElement({ firstResult: true }))).toBe(true);
    expect(isInsideRecommendedUserSection(createElement({ firstResult: [] }))).toBe(true);
  });

  it('proceeds to the second closest when the first returns a falsy value', () => {
    for (const firstResult of [null, undefined, false, 0, '']) {
      const element = createElement({ firstResult, secondResult: null });
      expect(isInsideRecommendedUserSection(element)).toBe(false);
      expect(element.calls).toEqual([COMBINED_CLASS_SELECTOR, USER_LINK_SELECTOR]);
    }
  });

  it('proceeds to the second closest when the first closest throws', () => {
    const element = createElement({
      firstError: new Error('dummy first error'),
      secondResult: createAnchor('https://example.invalid/user/12345?ref=recommend'),
    });
    expect(isInsideRecommendedUserSection(element)).toBe(true);
    expect(element.calls).toEqual([COMBINED_CLASS_SELECTOR, USER_LINK_SELECTOR]);
  });

  it('returns false when the first closest throws and the second returns null', () => {
    const element = createElement({
      firstError: new Error('dummy first error'),
      secondResult: null,
    });
    expect(isInsideRecommendedUserSection(element)).toBe(false);
    expect(element.calls).toEqual([COMBINED_CLASS_SELECTOR, USER_LINK_SELECTOR]);
  });
});

describe('isInsideRecommendedUserSection - second closest (user link with ref)', () => {
  it.each([
    'recommend',
    'follow_recommend',
    'suggested_follow',
    'user_recommend',
    'watch_follow_recommend',
    'profile_pickup',
  ])('returns true for ?ref=%s', (ref) => {
    const element = elementWithHref(`https://example.invalid/user/12345?ref=${ref}`);
    expect(isInsideRecommendedUserSection(element)).toBe(true);
    expect(element.calls).toEqual([COMBINED_CLASS_SELECTOR, USER_LINK_SELECTOR]);
  });

  it.each([
    'recommend',
    'follow_recommend',
    'suggested_follow',
    'user_recommend',
    'watch_follow_recommend',
    'profile_pickup',
  ])('returns true for &ref=%s after another parameter', (ref) => {
    const element = elementWithHref(`https://example.invalid/user/12345?foo=bar&ref=${ref}`);
    expect(isInsideRecommendedUserSection(element)).toBe(true);
  });

  it('returns true for a relative href with ?ref=recommend', () => {
    expect(isInsideRecommendedUserSection(elementWithHref('/user/12345?ref=recommend'))).toBe(true);
  });

  it('is case-insensitive for the ref key and value', () => {
    expect(isInsideRecommendedUserSection(elementWithHref('https://example.invalid/user/12345?ref=RECOMMEND'))).toBe(true);
    expect(isInsideRecommendedUserSection(elementWithHref('https://example.invalid/user/12345?ref=Recommend'))).toBe(true);
    expect(isInsideRecommendedUserSection(elementWithHref('https://example.invalid/user/12345?REF=recommend'))).toBe(true);
    expect(isInsideRecommendedUserSection(elementWithHref('https://example.invalid/user/12345?Ref=Follow_Recommend'))).toBe(true);
    expect(isInsideRecommendedUserSection(elementWithHref('https://example.invalid/user/12345?ref=PROFILE_PICKUP'))).toBe(true);
  });

  it('returns true when characters follow the ref value (prefix match)', () => {
    expect(isInsideRecommendedUserSection(elementWithHref('https://example.invalid/user/12345?ref=recommended'))).toBe(true);
    expect(isInsideRecommendedUserSection(elementWithHref('https://example.invalid/user/12345?ref=recommendXYZ'))).toBe(true);
    expect(isInsideRecommendedUserSection(elementWithHref('https://example.invalid/user/12345?ref=follow_recommend_extra'))).toBe(true);
    expect(isInsideRecommendedUserSection(elementWithHref('https://example.invalid/user/12345?ref=recommend&foo=bar'))).toBe(true);
    expect(isInsideRecommendedUserSection(elementWithHref('https://example.invalid/user/12345?ref=recommend#dummy'))).toBe(true);
  });

  it('reads href via getAttribute("href")', () => {
    const anchor = createAnchor('https://example.invalid/user/12345?ref=recommend');
    const element = createElement({ secondResult: anchor });
    expect(isInsideRecommendedUserSection(element)).toBe(true);
    expect(anchor.getAttributeCalls.length).toBeGreaterThan(0);
    expect(anchor.getAttributeCalls.every((name) => name === 'href')).toBe(true);
  });

  it('returns true when the href contains full-width characters and emoji elsewhere', () => {
    expect(
      isInsideRecommendedUserSection(
        elementWithHref('https://example.invalid/user/12345?note=ダミー😀&ref=recommend'),
      ),
    ).toBe(true);
    expect(
      isInsideRecommendedUserSection(elementWithHref('https://example.invalid/user/１２３４５😀?ref=recommend')),
    ).toBe(true);
  });

  it('returns true for a huge href ending with a matching ref', () => {
    const huge = `https://example.invalid/user/12345?pad=${'a'.repeat(100000)}&ref=recommend`;
    expect(isInsideRecommendedUserSection(elementWithHref(huge))).toBe(true);
  });
});

describe('isInsideRecommendedUserSection - non-matching href', () => {
  it('returns false for ref=other and other unknown values', () => {
    expect(isInsideRecommendedUserSection(elementWithHref('https://example.invalid/user/12345?ref=other'))).toBe(false);
    expect(isInsideRecommendedUserSection(elementWithHref('https://example.invalid/user/12345?ref='))).toBe(false);
    expect(isInsideRecommendedUserSection(elementWithHref('https://example.invalid/user/12345?ref=recommen'))).toBe(false);
    expect(isInsideRecommendedUserSection(elementWithHref('https://example.invalid/user/12345?ref=xrecommend'))).toBe(false);
    expect(isInsideRecommendedUserSection(elementWithHref('https://example.invalid/user/12345?foo=bar&ref=other'))).toBe(false);
  });

  it('returns false when there is no ref parameter', () => {
    expect(isInsideRecommendedUserSection(elementWithHref('https://example.invalid/user/12345'))).toBe(false);
    expect(isInsideRecommendedUserSection(elementWithHref('https://example.invalid/user/12345?foo=bar'))).toBe(false);
    expect(isInsideRecommendedUserSection(elementWithHref(''))).toBe(false);
  });

  it('returns false for #ref=recommend (fragment, not a query parameter)', () => {
    expect(isInsideRecommendedUserSection(elementWithHref('https://example.invalid/user/12345#ref=recommend'))).toBe(false);
  });

  it('returns false when ref is not preceded by ? or &', () => {
    expect(isInsideRecommendedUserSection(elementWithHref('https://example.invalid/user/12345/ref=recommend'))).toBe(false);
    expect(isInsideRecommendedUserSection(elementWithHref('https://example.invalid/user/12345?foo=ref=recommend'))).toBe(false);
    expect(isInsideRecommendedUserSection(elementWithHref('https://example.invalid/user/12345?refx=recommend'))).toBe(false);
    expect(isInsideRecommendedUserSection(elementWithHref('https://example.invalid/user/12345?pref=recommend'))).toBe(false);
    expect(isInsideRecommendedUserSection(elementWithHref('https://example.invalid/user/12345？ref=recommend'))).toBe(false);
  });

  it('returns false for a full-width ref value', () => {
    expect(isInsideRecommendedUserSection(elementWithHref('https://example.invalid/user/12345?ref=ｒｅｃｏｍｍｅｎｄ'))).toBe(false);
    expect(isInsideRecommendedUserSection(elementWithHref('https://example.invalid/user/12345?ref=おすすめ'))).toBe(false);
    expect(isInsideRecommendedUserSection(elementWithHref('https://example.invalid/user/12345?ref=😀'))).toBe(false);
  });

  it('returns false for a huge href without a matching ref', () => {
    const huge = `https://example.invalid/user/12345?pad=${'a'.repeat(100000)}`;
    expect(isInsideRecommendedUserSection(elementWithHref(huge))).toBe(false);
  });

  it('returns false when getAttribute returns an empty string or null', () => {
    expect(isInsideRecommendedUserSection(elementWithHref(''))).toBe(false);
    expect(isInsideRecommendedUserSection(elementWithHref(null))).toBe(false);
    expect(isInsideRecommendedUserSection(elementWithHref(undefined))).toBe(false);
  });

  it('returns false when getAttribute returns a non-string value without a matching ref', () => {
    expect(isInsideRecommendedUserSection(elementWithHref(12345))).toBe(false);
    expect(isInsideRecommendedUserSection(elementWithHref(true))).toBe(false);
  });

  it('returns false when the second closest returns null or undefined', () => {
    expect(isInsideRecommendedUserSection(createElement({ secondResult: null }))).toBe(false);
    expect(isInsideRecommendedUserSection(createElement({ secondResult: undefined }))).toBe(false);
    expect(isInsideRecommendedUserSection(createElement({ secondResult: false }))).toBe(false);
  });

  it('returns false when the second closest throws', () => {
    const element = createElement({ secondError: new Error('dummy second error') });
    expect(isInsideRecommendedUserSection(element)).toBe(false);
    expect(element.calls).toEqual([COMBINED_CLASS_SELECTOR, USER_LINK_SELECTOR]);
  });

  it('returns false when both closest calls throw', () => {
    const element = createElement({
      firstError: new Error('dummy first error'),
      secondError: new Error('dummy second error'),
    });
    expect(isInsideRecommendedUserSection(element)).toBe(false);
  });

  it('returns false when the anchor has no getAttribute function', () => {
    expect(isInsideRecommendedUserSection(createElement({ secondResult: {} }))).toBe(false);
    expect(isInsideRecommendedUserSection(createElement({ secondResult: { getAttribute: 'href' } }))).toBe(false);
  });

  it('returns false when getAttribute throws', () => {
    const element = elementWithHref('https://example.invalid/user/12345?ref=recommend', {
      getAttributeError: new Error('dummy getAttribute error'),
    });
    expect(isInsideRecommendedUserSection(element)).toBe(false);
  });
});