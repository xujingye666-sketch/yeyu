"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const { readManifest, selectTests, confirmChangedTestsStable, classifyFailedTests, STABILITY_RUNS } = require("./run_all");
const manifest = readManifest();
const base = selectTests(manifest, {gate: "Fast", changed: []});
const baseIds = new Set(base.tests.map((test) => test.id));

// Selection must keep the daily/data-safety base and add a whole affected domain.
for (const [changed, domain] of [
  ["app/src/main/assets/js/app/50-worldbook.js", "prompt"],
  ["app/src/main/assets/js/core/repository-db.js", "storage"],
  ["app/src/main/assets/js/app/35-new-display-module.js", "risu"]
]) {
  const selection = selectTests(manifest, {gate: "Fast", changed: [changed]});
  const ids = new Set(selection.tests.map((test) => test.id));
  for (const id of baseIds) assert(ids.has(id), "changed selection lost a base test: " + id);
  for (const test of manifest.tests.filter((test) => test.domain === domain)) assert(ids.has(test.id), "domain selection omitted " + test.id);
  assert.deepStrictEqual(selection.fallbackChangedPaths, []);
}
const fallback = selectTests(manifest, {gate: "Fast", changed: ["app/src/main/assets/js/app/new-module.js"]});
assert.strictEqual(fallback.tests.length, manifest.tests.length, "unclassified new source must not silently skip permanent tests");
assert.deepStrictEqual(fallback.fallbackChangedPaths, ["app/src/main/assets/js/app/new-module.js"]);
const removed = selectTests(manifest, {gate: "Fast", changed: ["tools/tests/retired-test.js"]});
assert.deepStrictEqual(removed.tests.map((test) => test.id), [...baseIds]);
const requested = manifest.tests.find((test) => !baseIds.has(test.id));
const extra = selectTests(manifest, {gate: "Fast", changed: [], tests: [requested.id]});
assert.strictEqual(extra.tests.length, base.tests.length + 1);
assert.strictEqual(selectTests(manifest, {gate: "Release", changed: [], tests: [requested.id]}).tests.length, manifest.tests.length);

// A changed test file is rerun before it is trusted; a probe is named when a change reaches what it verifies.
const touched = selectTests(manifest, {gate: "Fast", changed: ["tools/tests/main_path_browser.js", "app/src/main/java/com/yeyu/app/MainActivity.java"]});
assert.deepStrictEqual(touched.changedTestFiles, ["behavior.main-path-browser"]);
assert.deepStrictEqual(touched.triggeredProbes.map((probe) => probe.id), ["android-background-reply", "android-smoke"]);
assert.deepStrictEqual(selectTests(manifest, {gate: "Fast", changed: ["app/src/main/assets/js/app/30-card-import.js"]}).triggeredProbes.map((probe) => probe.id), ["android-smoke", "real-card"]);
assert.deepStrictEqual(base.triggeredProbes, []);

// A test that fails on one of its reruns fails the gate instead of passing on its first run.
const root = path.resolve(__dirname, "../..");
fs.mkdirSync(path.join(root, ".tmp"), {recursive: true});
const flakyDir = fs.mkdtempSync(path.join(root, ".tmp", "stability-"));
try {
  const counter = path.join(flakyDir, "runs.txt");
  const flaky = path.join(flakyDir, "flaky.js");
  fs.writeFileSync(flaky, `const fs = require("fs"); const runs = Number(fs.existsSync(${JSON.stringify(counter)}) ? fs.readFileSync(${JSON.stringify(counter)}, "utf8") : 0) + 1; fs.writeFileSync(${JSON.stringify(counter)}, String(runs)); process.exitCode = runs === 1 ? 1 : 0;`);
  const test = {id: "behavior.flaky-fixture", path: path.relative(root, flaky).replace(/\\/g, "/"), timeoutMs: 30000};
  const results = [{id: test.id, passed: true, reasons: [], elapsedMs: 0}];
  const flakyFailCounter = path.join(flakyDir, "flaky-fail.txt");
  const flakyFail = path.join(flakyDir, "flaky_fail.js");
  fs.writeFileSync(flakyFail, `const fs = require("fs"); const runs = Number(fs.existsSync(${JSON.stringify(flakyFailCounter)}) ? fs.readFileSync(${JSON.stringify(flakyFailCounter)}, "utf8") : 0) + 1; fs.writeFileSync(${JSON.stringify(flakyFailCounter)}, String(runs)); process.exitCode = runs === 1 ? 0 : 0;`);
  const stableFail = path.join(flakyDir, "stable_fail.js");
  fs.writeFileSync(stableFail, "process.exitCode = 1;");
  const flakyFailTest = {id: "behavior.flaky-initial-fail", path: path.relative(root, flakyFail).replace(/\\/g, "/"), timeoutMs: 30000};
  const stableFailTest = {id: "behavior.stable-fail", path: path.relative(root, stableFail).replace(/\\/g, "/"), timeoutMs: 30000};
  const classifyResults = [
    {id: flakyFailTest.id, passed: false, reasons: ["exit 1"], elapsedMs: 0, attempts: 1, passCount: 0, failCount: 1, failureKind: null},
    {id: stableFailTest.id, passed: false, reasons: ["exit 1"], elapsedMs: 0, attempts: 1, passCount: 0, failCount: 1, failureKind: null},
  ];
  Promise.all([
    confirmChangedTestsStable(results, {tests: [test], changedTestFiles: [test.id]}, 1).then(() => {
      assert.strictEqual(fs.readFileSync(counter, "utf8"), "1", "the reruns stop at the first failure");
      assert.strictEqual(results[0].passed, false);
      assert.strictEqual(results[0].failureKind, "flaky");
      assert.match(results[0].reasons[0], new RegExp("unstable: run 2 of " + STABILITY_RUNS));
    }),
    classifyFailedTests(classifyResults, {tests: [flakyFailTest, stableFailTest]}, 1).then(() => {
      assert.strictEqual(classifyResults[0].passed, false, "flaky test must remain failed");
      assert.strictEqual(classifyResults[0].failureKind, "flaky");
      assert.strictEqual(classifyResults[0].failCount, 1);
      assert.strictEqual(classifyResults[0].attempts, STABILITY_RUNS);
      assert.strictEqual(classifyResults[1].passed, false);
      assert.strictEqual(classifyResults[1].failureKind, "stable");
      assert.strictEqual(classifyResults[1].failCount, STABILITY_RUNS);
    }),
  ]).finally(() => fs.rmSync(flakyDir, {recursive: true, force: true})).catch((error) => { console.error(error); process.exitCode = 1; });
} catch (error) {
  fs.rmSync(flakyDir, {recursive: true, force: true});
  throw error;
}

// Release must reject partial selectors at the real CLI before executing tests.
const result = spawnSync(process.execPath, ["tools/tests/run_all.js", "--gate", "Release", "--changed", "app/src/main/assets/js/app/50-worldbook.js"], {cwd: path.resolve(__dirname, "../.."), encoding: "utf8"});
assert.strictEqual(result.status, 1);
assert.match(result.stderr, /Release must run the complete/);

// check_gate_result.ps1 must reject a -BaseOnly report when verifying a full Fast gate, and reject repo mutation.
const head = spawnSync("git", ["rev-parse", "HEAD"], {cwd: root, encoding: "utf8"}).stdout.trim().toLowerCase();
const reportFixtureDir = fs.mkdtempSync(path.join(root, ".tmp", "gate-verify-"));
try {
  const baseOnlyReport = path.join(reportFixtureDir, "base-only.json");
  fs.writeFileSync(baseOnlyReport, JSON.stringify({
    gate: "Fast", baseOnly: true, checksPassed: true, validGatePass: true, exitCode: 0,
    gitStatusOk: true, repoMutatedDuringRun: false, headCommit: head, startHeadCommit: head,
    workingTreeClean: true, dirtyCount: 0, pendingProbes: [],
  }));
  const rejectBaseOnly = spawnSync("pwsh", ["-NoProfile", "-File", "tools/qa/check_gate_result.ps1", "-Gate", "Fast", "-ReportPath", baseOnlyReport], {cwd: root, encoding: "utf8"});
  assert.strictEqual(rejectBaseOnly.status, 1, "default Fast verification must reject -BaseOnly report");
  assert.match(rejectBaseOnly.stdout, /-BaseOnly/);
  const acceptBaseOnly = spawnSync("pwsh", ["-NoProfile", "-File", "tools/qa/check_gate_result.ps1", "-Gate", "Fast", "-BaseOnly", "-ReportPath", baseOnlyReport], {cwd: root, encoding: "utf8"});
  assert.strictEqual(acceptBaseOnly.status, 0, "explicit -BaseOnly verification must accept -BaseOnly report");

  const mutatedReport = path.join(reportFixtureDir, "mutated.json");
  fs.writeFileSync(mutatedReport, JSON.stringify({
    gate: "Fast", baseOnly: false, checksPassed: true, validGatePass: true, exitCode: 0,
    gitStatusOk: true, repoMutatedDuringRun: true, headCommit: head, startHeadCommit: head,
    workingTreeClean: true, dirtyCount: 0, pendingProbes: [],
  }));
  const rejectMutated = spawnSync("pwsh", ["-NoProfile", "-File", "tools/qa/check_gate_result.ps1", "-Gate", "Fast", "-ReportPath", mutatedReport], {cwd: root, encoding: "utf8"});
  assert.strictEqual(rejectMutated.status, 1, "verification must reject reports where repo state mutated mid-run");
} finally {
  fs.rmSync(reportFixtureDir, {recursive: true, force: true});
}
console.log("domain selection preserves base, affected domains, new sources, and complete Release");
