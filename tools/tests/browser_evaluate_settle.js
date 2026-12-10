'use strict';
// An async page.evaluate whose result settles while other page work is queued still returns its value when a
// garbage collection lands right after the settling: the case that made round_preview_send_parity_browser.js
// fail with "Resulting promise was garbage collected" although the page function had finished.
const assert = require('assert');
const {loadPlaywright} = require('./source');

let browser;
(async () => {
  browser = await loadPlaywright().chromium.launch({args: ['--js-flags=--expose-gc']});
  const page = await browser.newPage();
  const results = [];
  for (let hops = 0; hops < 6; hops++) {
    results.push(await page.evaluate(async count => {
      await new Promise(resolve => setTimeout(resolve, 0));
      let queued = Promise.resolve();
      for (let index = 0; index < count; index++) queued = queued.then(() => {});
      queued.then(() => window.gc());
      return count;
    }, hops));
  }
  assert.deepStrictEqual(results, [0, 1, 2, 3, 4, 5], '结果落定后紧接的垃圾回收不得让异步求值丢失返回值');
  const failure = await page.evaluate(async () => {
    await new Promise(resolve => setTimeout(resolve, 0));
    throw new Error('page failure');
  }).catch(error => error.message);
  assert.ok(failure.startsWith('page.evaluate:') && failure.includes('page failure'), '页面函数的拒绝仍须以 page.evaluate 带原错误返回');
  assert.strictEqual(await page.evaluate(() => 7), 7, '同步求值照常返回');
  console.log(JSON.stringify({asyncEvaluateSurvivesCollection: true}));
})().catch(error => { console.error(error && error.stack || error); process.exitCode = 1; }).finally(async () => {
  if (browser) await browser.close();
});
