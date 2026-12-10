'use strict';

// Test-API file shared by the live-model probes: the first three non-empty lines are endpoint, key and
// model, each optionally prefixed by its field label ("url：", "key:", "模型："). apiUrl is the provider
// base the app appends "/chat/completions" to.
const fs = require('fs');

function readTestCredentials(file) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  // Only a known field label is stripped, so colons inside a bare URL, key or model name ("qwen3:8b") stay.
  const value = (line = '') => line.replace(/^(?:url|api\s*url|endpoint|地址|key|api\s*key|密钥|model|模型名?)\s*[：:]\s*/i, '').trim();
  const credentials = {
    apiUrl: value(lines[0]).replace(/\/+$/, '').replace(/\/chat\/completions$/, ''),
    apiKey: value(lines[1]),
    model: value(lines[2]),
  };
  if (!/^https?:\/\//.test(credentials.apiUrl) || !credentials.apiKey || !credentials.model)
    throw new Error('测试 API 文件格式不完整：需要地址、Key、模型名三行');
  return credentials;
}

// Card scripts run inside the probe page and can read its provider settings, so the page only ever holds
// this placeholder in place of the real key.
const PAGE_KEY = 'probe-held-key';

// Returns the provider fields to put in the page. Given the page, its POST requests to the completion
// endpoint get the real key added here in the probe process. Omit the page when no request reaches the
// network: routing intercepts every request of the page and bypasses its HTTP cache.
async function keepKeyOutOfPage(credentials, page) {
  if (page) {
    const completionUrl = credentials.apiUrl + '/chat/completions';
    await page.route((url) => url.href === completionUrl, (intercepted) => {
      const request = intercepted.request();
      if (request.method() !== 'POST') return intercepted.continue();
      return intercepted.continue({headers: {...request.headers(), authorization: 'Bearer ' + credentials.apiKey}});
    });
  }
  return {...credentials, apiKey: PAGE_KEY};
}

// Whether the real key shows up in the page's settings, localStorage or saved data (none before the first
// save). The comparison runs in this process, so the key never enters the page.
async function pageHoldsKey(page, credentials) {
  const held = await page.evaluate(async () =>
    JSON.stringify([D.settings, {...localStorage}, ((await YeyuRepository.load()) || {}).data]));
  return held.includes(credentials.apiKey);
}

module.exports = {readTestCredentials, keepKeyOutOfPage, pageHoldsKey};
