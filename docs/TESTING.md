# 验证与测试

本页维护门禁、选测、探针和测试写法。

## 该跑什么

| 时机 | 命令 |
| --- | --- |
| 开发中 | 直接运行相关测试：`node tools/tests/<测试>.js` |
| 改动完成 | Fast 门禁（见下） |
| 改动触及探针范围 | Fast 汇总里 `triggeredProbes` 列出的探针 |
| 出正式签名的安装包 | Release 门禁 |

```powershell
pwsh -NoProfile -ExecutionPolicy Bypass -File tools/qa/run_project_checks.ps1 -Gate Fast -BaselineRef <比较基线>
pwsh -NoProfile -ExecutionPolicy Bypass -File tools/qa/run_project_checks.ps1 -Gate Release -SourceCommit <完整40位commit>
pwsh -NoProfile -ExecutionPolicy Bypass -File tools/qa/check_gate_result.ps1 -Gate Fast
```

门禁只有这两档，只运行确定性测试。每次运行无论通过或失败、输出是否接了管道，都会把包含提交号、工作树状态、结论、失败分类与待补探针的报告落盘到 `.tmp/qa/gate-result-<Gate>.json`，并在结尾打印 `QUALITY_GATE_RESULT=...` 与 `QUALITY_GATE_PENDING_PROBES=...`。用 `tools/qa/check_gate_result.ps1` 或直接读取该文件核对「某个提交的某档门禁是否通过、还欠哪几项探针」，不依赖管道末尾命令的退出码。

执行步骤以 [run_project_checks.ps1](../tools/qa/run_project_checks.ps1) 为准，测试与功能域以 [test_manifest.json](../tools/tests/test_manifest.json) 为准。

## 环境准备

- Windows、PowerShell 7、Git、Python 和 Node.js（版本见 [package.json](../package.json)）。
- 首次准备或锁文件变化后运行 `npm ci`；首次准备或 Playwright 版本变化后运行 `npx playwright install --only-shell chromium`。门禁不自动安装，缺少时直接失败并提示命令。

## 门禁怎么工作

两档门禁都先由 [build_web_assets.js](../tools/packaging/build_web_assets.js) 生成打包资源（见[加载与启动](ARCHITECTURE.md#31-加载与启动)），浏览器测试经 `YEYU_TEST_ASSETS` 跑 APK 实际装载的这份产物；源码目录里有、产物里缺的被请求文件会让测试直接失败。单独调试一个测试时不设该变量，跑的是源码目录。

### Fast 选测

默认比较基线是最新正式 annotated tag；只想反映某次提交之后的改动时用 `-BaselineRef <提交>`；没有正式 tag 时必须显式给出（刚克隆的仓库用 `-BaselineRef HEAD`）。

运行范围 = `gate: "fast"` 的基础集 + 改动所属功能域 + 该域 `related` 声明的跨域消费者：

- 只计 `app/`、`tools/`（不含 `tools/probes/`）、`gradle/` 与根目录构建配置，含未跟踪文件；文档和探针改动不触发选测。
- 触及 `sharedPaths`、门禁工具、通用夹具或未归类路径时运行全部测试。未归类路径列在 `fallbackChangedPaths`，反复出现同类新模块时补一次域匹配即可。
- 新增或改动的测试文件共运行三次，任一次失败即判失败，偶发失败在登记前暴露。
- 任意测试首次失败时，调度器自动补跑至三次以区分**稳定失败（`stable`，3/3 失败）**与**偶发失败（`flaky`，部分失败）**；偶发失败同样判门禁失败，绝不以重跑到绿算通过。遇到已有测试偶发失败时：先在起点提交上复跑确认是否原本就有；能修的单独提交修复，暂时修不了的写明测试名与实测失败率（如 `1/3`）。
- 改动落在探针的登记范围时，`triggeredProbes` 列出探针及原因；门禁报告与结论里的 `pendingProbes` 明确写明尚欠哪几项探针，验证结论须报告每项结果，未运行写明原因。

`-BaseOnly` 只核基础集，结果单独写入 `.tmp/qa/gate-result-Fast-BaseOnly.json`（不覆盖完整 Fast 报告，核对时需加 `-BaseOnly`）。`-TestScript` 追加已登记的测试，不缩小原选集。只看选测范围、不执行：

```powershell
node tools/tests/run_all.js --gate Fast --changed app/src/main/assets/js/app/50-worldbook.js,app/src/main/assets/css/chat.css --list
```

### Release

运行全部永久测试，并构建、核验 APK，不接受选择器；`-SourceCommit` 必须等于当前 clean HEAD。累积改动的完整回归由每次出包的 Release 承担。

## 静态检查

两档门禁与 CI 都运行 `npm run lint` 和 `npm run typecheck`。规则、受检目录与 npm 脚本统一定义在 [lint_policy.js](../tools/qa/lint_policy.js)，[lint_guard.js](../tools/qa/lint_guard.js) 核对实际配置与它一致。

**ESLint**

- 正确性与死代码规则零容忍；空 `catch` 必须写注释说明理由。
- 复杂度、嵌套、回调层数、参数个数、函数长度是结构红线。历史存量冻结在 [eslint-suppressions.json](../eslint-suppressions.json)，各条结构规则的全仓总数只降不升，存量可以在文件之间挪；修掉存量后运行 `npm run lint:prune` 收紧，随改动提交。
- 不用行内 `eslint-disable`；`/* global */` 只声明其他文件提供或本文件赋值的名字。确需例外时改 `lint_policy.js` 并写明理由。
- 经典脚本共用一个全局作用域，全仓无人引用的顶层全局会报错。符号表由 [classic_globals.js](../tools/qa/classic_globals.js) 现场生成，不提交。
- 自有脚本只放在受检目录，或策略明列的不受检目录（vendor、手动探针与其夹具）。

**类型检查**

- 受检文件只在 [tsconfig.json](../tsconfig.json) 的 `files` 里列，按 TypeScript 严格模式检查 JSDoc 类型；扩大范围就把文件加进 `files`。
- 数据形态用 `@typedef` 可辨识联合写在拥有它的脚本里，判别字段取运行时已有字段。
- 其他脚本的全局在 [tools/qa/types](../tools/qa/types/globals.d.ts) 声明；带守卫 `module.exports` 的脚本被当作 CommonJS，API 在 [core.d.ts](../tools/qa/types/core.d.ts) 经 `import()` 声明，Worker 全局同在该文件。
- 开放的卡片与用户 JSON 用 `OpenRecord`，不写 `any`、`*` 或 `@ts-` 豁免。

静态检查不区分 Node 外层与浏览器回调，跨环境误用由运行测试发现。

## 测试写法

按用户实际使用的场景启动真实应用并验证看到的结果。登记在清单时用 `domain` 归属一个功能域；`profiles` 只提供运行环境、超时和并行参数。

现成工具：

| 工具 | 用途 |
| --- | --- |
| [source.js](../tools/tests/source.js) | 唯一的浏览器启动入口，固定用 Playwright 自带的 Chromium headless shell、手机触控与移动视口；未捕获异常和未处理的 Promise 拒绝会使测试失败，用 `expectPageError` 声明预期异常 |
| [app-ready.js](../tools/tests/helpers/app-ready.js) | 等待应用数据和草稿恢复完成 |
| [app-session.js](../tools/tests/helpers/app-session.js) | 共用应用驱动：打开应用、导入真实卡、处理进入角色时的弹框（作者注记、开场白、Risu 引导）、发送消息并等回复保存完 |
| [stream-page.js](../tools/tests/helpers/stream-page.js) | 整页场景与脚本化网络响应 |

浏览器默认只到达本机回环地址或被拦截的请求，不使用任何系统账号；探针需要正常联网时在启动参数里声明 `allowExternalNetwork: true`，请求频率须像正常用户。

`page.evaluate` 的异步结果在页面里换到单独的任务再回传：所带 Chromium 的调试协议只弱引用待回传结果，落定后紧接垃圾回收会误报 “Resulting promise was garbage collected”。

## 按需探针

真实卡包、大资产、真实网络和平台环境的验证放在 `tools/probes/`，不进门禁，作为受影响流程的专项证据单独报告。界面截图探针见 [VISUAL_ACCEPTANCE.md](VISUAL_ACCEPTANCE.md)，固定上游复现见 [Risu 参考](RISU_REFERENCE.md#取证与复测入口)和 [ST 参考](SILLYTAVERN_REFERENCE.md#语义复现入口)。参数与输出字段以脚本为准，下面只写用途和边界。

**`run_android_emulator_smoke.ps1`** — 改动涉及 Worker、CSP、原生桥、文件系统或 Android 生命周期时的平台冒烟

- 先关闭同名 AVD 再无窗口冷启动；`-AvdName` 指定隔离测试 AVD（API 35、390×844 override，需 Chrome 与 DocumentsUI）。
- `-Apk <路径>` 使用已有 APK 原字节，否则构建 Debug；Debug 与原证书包不可混装。WebView CDP 转发使用 `adb forward tcp:0` 动态分配空闲本机端口（输出在 JSON 的 `probePort`），不受 9222 占用影响。
- `-NativeLifecycle` 补测真实 Activity/WebView 上的导航、文件选择与连续取消、返回、后台恢复、renderer 恢复与连续崩溃保护、重载后的 IME 与数据，原生路径改动时启用。它临时关闭 AVD 的缓存进程冻结以便 CDP 观察，结束时恢复；图片夹具走 adb reverse。
- 日志在 `.tmp/android-emulator-smoke/`，报告区分进程退出、启动超时和探针异常。

**`run_android_tavern.ps1`** — [酒馆服务](TAVERN_SERVICE.md)在手机上的样子，改动存取、联网、页面应答或打包裁剪时跑

- `-Previous <旧安装包>` 必填，须是 1.2.5 及更早的包（造数据用的是那时的存放方式）：先装旧包造数据，再覆盖安装 `-Apk`（缺省是刚编出的 Release 包），逐条核对；其间让页面崩溃一次、写到一半强杀一次，再核对。与 `tavern_service_contract.js` 跑同一份约定。
- 用独立的只读 AVD，已有模拟器在运行时不启动。`-Space` 改编一个注入「空间不足」的调试包，只测这一项。

**`android_background_reply_probe.js`** — 应用在后台时回复能否写完、通知是否如实

- `--apk <路径>`；`--only` 选场景：`stream`、`whole`（非流式）、`screen`（熄屏）各离开 `--away` 秒（默认 190），`back`、`retry`、`fail`、`quiet`（拒绝权限与关开关）、`reclaimed`（进程回收与页面崩溃）为短场景。会清空测试 AVD 里夜欲的数据，截图在 `.tmp/android-background-reply/`。
- 运行期间打开系统的缓存进程冻结，结束时恢复；测不出手机厂商自己的省电策略。

**`stream_display_backpressure_real_model.js`** — 真实卡与模型的流式压力

- `--credentials <文件>` 前两个非空行依次为地址、Key，模型名用 `--model` 给出或写在第三行；页面只拿到占位 Key，真实 Key 由探针进程附加。
- `--fake` 仅用本地 SSE，`--preload` 使用合成历史；合成与本地结果不当成真实模型效果。

**`risu_conditional_translation.js`** — 开场白条件翻译、选项切换、保存回读与恢复原文

- `--card <原卡>` 选样本；`--credentials`、`--model` 同上，页面直连模型，供应商须允许跨域。
- `--offline` 用固定响应并阻断外网，依赖外部资源的卡可能导入超时。
- 报告条件块数、标记计数与未改写区间比对，不输出卡片、回复或凭据；无条件块的样本不算条件翻译验证。

**`perf_benchmark.js`** — 加载与渲染的前后对照

- `run --assets <资源目录>` 在同一合成库（含 `--card` 给出的卡、`--heavy-cards <N>` 指定的重卡数量及 150 会话）上测冷启动、切角色、切会话、单条保存、重卡就绪，以及「发送到写完」（请求前、收尾、最长卡顿与启动后首条发送，同时报告 JS 堆内存）；`compare <前.json> <后.json>` 输出中位数倍率。
- `--seed-assets` 指定写入合成库的资源树，两棵树须用同一种馆藏；换成馆藏之前的版本自成一库，只能与它自己比较。
- 默认 4 倍 CPU 降速、每项 5 次；是桌面 Chromium 的 HTTP 场景对照，不等于 WebView 或真机耗时。

**`chat_render_measure.js`** — 长聊天渲染测量，口径见[测量说明](CHAT_RENDER_MEASUREMENT.md)；真机执行须设备已连线、主人在场并同意。

## 真实卡选测

涉及下列流程时，从可用原卡中选有相应能力的代表样本，沿实际使用入口验证；无关改动不全包重跑。没有合适原卡时可用按上游规范与源码自制的样本，结果注明是自制样本。ST 与 Risu 样本按各自已支持的能力判断，导入保真不代表私有运行时已适配。

| 改动影响 | 样本与验证终点 |
| --- | --- |
| 导入、持久化 | 覆盖所改格式、素材或未知字段的原卡；完成预览、确认和重载。预设导出另按[预设数据模型](DATA_MODEL.md#214-聊天补全预设)核对凭据移除与未知字段保留 |
| Prompt、预设、世界书、生成 | 组合相关原卡、预设与世界书，从发送入口核对实际请求、回复显示和重载；涉及模型遵循度或输出解析时用真实模型 |
| 脚本、变量、事件、卡片前端 | 实际使用该能力的原卡，验证启动、交互及角色/会话切换；涉及生成事件时覆盖一次发送 |
| 立绘与媒体 | 含相关素材的原卡，验证显示、切换和重载；视觉按[视觉自查](VISUAL_ACCEPTANCE.md)执行 |

入口是 `node tools/probes/card_package_browser_acceptance.js`：

- `--card`、`--worldbook`、`--preset` 各给一个样本，可以只给其中几个，结果只含实际跑过的部分。
- `--generation` 验证请求组装、固定本地响应的显示与重载，此时原卡、世界书与预设须齐全。
- `--generation --ejs-probe` 在真实卡描述和模拟回复上附加最小 EJS，断言 Lodash 占位符在请求与显示求值中保持身份，不修改原卡；报告须与原卡自带 EJS 区分。
- 样本必须由命令显式给出，缺少时给出用法并失败。

Risu 世界书聊天正则的预览/实发专项入口是 `risu_card_import.js --generation --lore-regex-probe`，边界见 [Risu 取证入口](RISU_REFERENCE.md#取证与复测入口)。

结果记录样本文件名与哈希、所测源码、实际完成的流程，以及模型替代、关闭辅助请求、调整预算等测试条件；原卡、Prompt、回复正文和凭据不进入仓库或日志。
