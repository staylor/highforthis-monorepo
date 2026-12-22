import * as assert from 'remix/assert';
import { describe, it } from 'remix/test';

import { isReader } from './rum-views.ts';

const reads = (userAgent: string, webdriver = false) =>
  isReader({ userAgent, webdriver } as Navigator);

const chrome =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';

describe('isReader', () => {
  it('is true of browsers people use', () => {
    for (const userAgent of [
      chrome,
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Mobile/15E148 Safari/604.1',
      'Mozilla/5.0 (X11; Linux x86_64; rv:147.0) Gecko/20100101 Firefox/147.0',
      'Mozilla/5.0 (Linux; Android 13; CUBOT KINGKONG STAR Build/TP1A.220624.014) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36',
    ]) {
      assert.equal(reads(userAgent), true, userAgent);
    }
  });

  it('is false of crawlers and of browsers a script drives', () => {
    for (const crawler of [
      'meta-webindexer/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)',
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/13.1.1 Safari/605.1.15 (Applebot/0.1; +http://www.apple.com/go/applebot)',
      `${chrome}; compatible; OAI-SearchBot/1.3; +https://openai.com/searchbot`,
      'Mozilla/5.0 (compatible; Baiduspider-render/2.0; +http://www.baidu.com/search/spider.html)',
      'Mozilla/5.0 (Linux; Android 5.0) AppleWebKit/537.36 (KHTML, like Gecko) Mobile Safari/537.36 (compatible; Bytespider; spider-feedback@bytedance.com)',
      'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Googlebot/2.1; +http://www.google.com/bot.html) Chrome/143.0.0.0 Safari/537.36',
      chrome.replace('Chrome/', 'HeadlessChrome/'),
    ]) {
      assert.equal(reads(crawler), false, crawler);
    }
    assert.equal(reads(chrome, true), false);
  });
});
