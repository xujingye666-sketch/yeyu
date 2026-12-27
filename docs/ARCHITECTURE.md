# 架构说明

本文件维护调用链和原生/WebView 边界；持久化以 [DATA_MODEL.md](DATA_MODEL.md) 为准，逐文件职责见 [FRONTEND_MODULES.md](FRONTEND_MODULES.md)。

## 1. 总览

夜欲是单 Activity 原生壳承载的 APK 内置单页应用，面向 Android 手机单窗口竖屏；视觉验收见 [VISUAL_ACCEPTANCE.md](VISUAL_ACCEPTANCE.md)。原生负责平台能力、导航与生命周期，前端负责界面、业务状态、模型请求与数据。

```text
MainActivity
  ├─ WebChromeClient → 系统文件选择器
  ├─ AndroidBridge → 受限平台能力
  ├─ ReplyService、ReplyNotifier → 后台写回复与通知
  └─ assets/index.html → 经典脚本 SPA → IndexedDB / 模型 API
```

## 2. 目录职责

| 路径 | 归属 |
| --- | --- |
| `app/src/main/assets/index.html` | 页面骨架、脚本加载顺序与入口事件 |
| `app/src/main/assets/css/`、`audio/` | 视觉与音效，规则见 [DESIGN.md](../DESIGN.md)，外来资产见[本地发行依赖](THIRD_PARTY.md) |
| `app/src/main/assets/js/core/`、`js/app/`、`js/workers/` | 无页面 DOM 的底层引擎/仓储、业务及界面模块、Worker 入口；`js/vendor/` 见[本地发行依赖](THIRD_PARTY.md) |
| `app/src/main/java/com/yeyu/app/` | `MainActivity`：WebView、系统栏、文件选择、返回与桥；`ReplyService`：后台写回复时的前台服务；`ReplyNotifier`：全部系统通知 |
| `app/src/main/AndroidManifest.xml`、`res/` | 组件、权限、窗口及应用资源 |
| `.github/` | Issue 表单、PR 模板与 CI（静态检查与 Debug 构建，命令同[贡献指南](../CONTRIBUTING.md)） |
| `tools/` | 门禁、测试与 fixture；`packaging/` 生成 APK 装载的打包资源；`probes/` 是环境取证、固定上游复现及 vendor 重打包，不进入应用运行时 |

## 3. 前端组织与协作

### 3.1 加载与启动

`index.html` 按固定顺序加载经典脚本，通过全局函数协作；跨文件同名顶层声明禁止，调整顺序须核对全局声明、DOM 引用和启动入口。全局表由 [classic_globals.js](../tools/qa/classic_globals.js) 从实际装载脚本生成；序列化进 iframe/Worker 的函数内 `window.X =` 不算主页面全局，检查配置见 [eslint.config.js](../eslint.config.js)。

APK 装载的不是源码目录本身，而是 [build_web_assets.js](../tools/packaging/build_web_assets.js) 由它生成的打包资源：`index.html` 列出的脚本按原顺序合并为 `js/yeyu-core.js`，自有脚本压缩但保留顶层名（全局函数、内联事件和序列化进 iframe/Worker 的函数照常按名解析），vendor 原样拼接并保留许可说明；`index.html` 连续列出的 `css/` 根目录自有样式表按原顺序合并为同目录的 `css/yeyu-core.css`，只去掉空白、注释并统一引号，规则不合并不改写，CSS 变量取值逐字不变（脚本会按文本读取变量、按选择器查找规则，构建核对变量取值），相对字体路径和 `url(#id)` 照常解析，`css/vendor/` 的样式表不合并；其余文件原样复制，按路径加载的脚本（Worker、wasmoon、pdf 等）保持原路径，`risu-lua.js`/`risu-regex-runtime.js` 在包内以文档相对的 `js/` 为资源根。合并会让文件级 `'use strict'` 波及其后文件、让加载期 `typeof` 探测到后续文件的声明，被序列化的局部函数声明会被压缩改名，构建遇到这三类写法直接拒绝，并核对顶层名与默认提示词不变；自有样式表含 `@import`/`@charset`（合并后不在表头会被忽略）、有语法错误或压缩会改变变量取值时同样拒绝。

`99-bootstrap.js` 经仓储读取后初始化；启动/升级边界见 [DATA_MODEL.md](DATA_MODEL.md#10-维护基线)。本地 CSS/JS 不带缓存参数，由 WebView 直接从安装包读取（`file:///android_asset/`），不进网页缓存，覆盖安装后就是新版；升级时不清网页缓存，第三方脚本和卡片页面照常命中。页面以 `index.html?version=<versionName>` 加载，页面显示的版本和更新比较都读取该参数，版本唯一来源仍为 `app/build.gradle.kts`。

### 3.2 仓储与生成链路

数据库事务、媒体、对话分条存储、回收站及业务门面分别由 `repository-db.js`、`repository-media.js`、`repository-chats.js`、`repository-bin.js`、`repository.js` 所有；正式数据只走该链路。对话按角色按需读入，持有范围与未读入保护见[数据模型 §1](DATA_MODEL.md#1-store-与组合数据)。

```text
82-generation-coordinator
  ├─ 81-generation-prompt（检索、脚本阶段、Prompt）
  ├─ 70-api / 72-stream-response（传输与读取） → 64-stream-drafts（未提交 checkpoint）
  └─ 68-generation-commit（正式提交；启动恢复时也由 64 调用）
```

`62-generation-state.js` 维护生成身份与取消；包括静默、临时、结构化、嵌套请求与命令出图在内的模型请求须登记控制器，界面空闲时输入区也提供停止键。界面按钮出图由消息内自带的「停止」取消；Grok 订阅的模型检测与命令触发的语音朗读没有就地取消入口。主对话各协议（含 Gemini 原生）均无默认连接/读取期限，显式脚本时限照常生效，长期无数据只提示、不中断，随时可停止；后台与脚本等待规则见[脚本等待与本地资源](FRONTEND_MODULES.md#脚本等待与本地资源)。

主对话请求的结果只由 82 提交：非临时请求须声明由调用方提交，否则在发出前报错；读取得到的结果对象原样交到提交，自动补写在同一对象上合并。中断种类及各自能否重发、能否自动补写、对应草稿状态、是否写进消息与文案，只在 `10-ui-core.js` 的中断表定义；中断错误都经同一入口标记（原生流转换只在错误帧里带上种类，读取器据此标记），消费方都查这张表。

结构化结果校验与一次格式修复由 `70-api.js` 唯一负责，`85-structured-requests.js` 仅封装消费者；格式仍不合格须明确报错。正文、草稿与显示边界见[数据模型](DATA_MODEL.md#7-流式草稿-checkpoint)。

### 3.3 Prompt、世界书与显示

- 世界书、记忆共用向量检索，检索不可用不阻断发送；ST Regex、STScript、Quick Reply 各自保留执行链。
- Risu 由来源判定进入独立 CBS/脚本/显示体系，不混入 ST 正则、变量、EJS、前端或 MVU；能力例外见[兼容矩阵](COMPATIBILITY_MATRIX.md#5-risu-卡片运行体系)。
- MVU bundle 与本地回放只选一个写入者，共用候选信封，不修改角色卡源文本。
- 卡片网页与常驻脚本库运行在同源 iframe，可访问宿主；公开宿主写入由 `74-host-write-contract.js` 按域分派到各 `74-host-*.js` 并重验 owner，`73-card-frontend.js` 自留的写入（如扩展设置保存）与音频写入同样先验 owner；失效 owner 不得写入；挂载产品取舍见[消息前端挂载调度](FRONTEND_MODULES.md#消息前端挂载调度)。
- `57-preset-manager.js` 唯一拥有 ST raw 与预设槽位编排；预览和实发共用 `81-generation-prompt.js`，卡片 helper 生成另行装配，只共用其构建前准备（本轮随机、发送正则与预热）和暂态锁，最终消息与协议视图共用 `70-api.js`。
- 预览真实干跑 EJS、MVU、注入过滤及卡片发送事件；宿主写入留在副本或事务，模型调用回占位并注记，原有卡片联网仍真实执行；取消不撤回已经发生的远端动作，同轮复用边界见[兼容矩阵](COMPATIBILITY_MATRIX.md#联网与同轮复用)。
- 预览不与派发卡片事件的生成及其尾部处理重叠，翻译等不触达卡片脚本的请求不影响它；共享本轮随机、可复用网络结果和检索缓存，但第三方脚本自己的随机、时间与 dryRun 分支不保证逐字相同。

显示副本与持久消息的规则归 [DATA_MODEL.md](DATA_MODEL.md)，默认提示词的边界见 [§9](#9-产品边界)。

### 3.4 专项功能

转盘由本地纯引擎计算并提交每轮结果，只有终点人物志请求模型；方案管理与对局 UI 分归 43/44。各类导入走各领域所有者，原子性、未知字段及格式边界见 [DATA_MODEL.md](DATA_MODEL.md#8-导入与未知字段)。

语音由 `84-speech.js` 单独调用 OpenAI 兼容 `/audio/speech` 或 MiniMax `t2a_v2`，不复用聊天模型路由；协议依据为 [OpenAI Speech](https://developers.openai.com/api/reference/resources/audio/subresources/speech/methods/create) 与 [MiniMax T2A HTTP](https://platform.minimax.io/docs/api-reference/speech-t2a-http)。生成正式提交后从显示 DOM 提取文字；对白模式按引号提取，保留动作、斜体或旁白样式中的对白，仍排除隐藏、未展开折叠与剧情选项；续写仅合成显示新增部分；显式脚本朗读按传入文字执行。切会话、新一轮生成、关闭自动朗读或应用进入后台会取消请求并停止播放。使用既有生命周期回调，不新增原生桥方法或权限。

### 3.5 请求路由

普通/专项路由与输出上限归[数据模型](DATA_MODEL.md#2-主要对象与设置)。调用方组装基础请求，`70-api.js` 统筹路由思考档、预填收口与协议预览，`fetchCompatibleCompletion` 与 `06-provider-protocols.js` 负责原生端点、鉴权、协议参数及响应形状转换；思考映射、预填能力与官方依据以 `06-provider-protocols.js` 常量为准。

- 用户明确关闭思考被拒绝时保留供应商错误，不能静默回退自动；内部辅助任务才可用不可关闭模型的最低档。原生结构化输出沿用所选思考档，不套用 OpenAI 兼容线路的强制关闭处理。
- helper 显式 JSON Schema 经同一生成链路翻译；Anthropic 的 `output_config.format` 与思考 effort 合并，保留 schema 原约束，不在客户端弱化供应商不支持的特性。结构化请求的拒绝和截断先于格式成功判断，不进入格式修复。
- 参数协商仅在 4xx 原文明示单个可协商参数时删该项重试；原文同时点名 `max_tokens` 与 `max_completion_tokens` 时改用后者、值不变；不凭猜测吞错误；非 2xx、200 顶层 error、流式 error 与安全拦截均须保留原始原因，已有正文不因结束原因丢失；默认不自动续写，仅在用户主动开启「截断后自动补写一次」时，于过滤、长度上限或流中断截断后每轮至多自动续写一次。
- Gemini 原生及兼容请求只有在 400 明示拒绝末尾 model 轮次时，才保留全部原消息并追加 user 续写提示重试；接受原请求的旧模型不改写末尾预填。规则作用请求副本并带着原请求的思考意图，不改用户预设或历史。
- `custom_api.apiurl` 与 `xbgenraw.apiurl` 覆盖地址时，只在协议、主机和有效端口同源时保留当前路由凭据及 headers；跨源清空继承的 Key/headers，再应用调用者自己的凭据。单次覆盖不修改供应商设置。
- 主聊天与辅助读取器对一帧内容（正文、思考、拒答、结束原因、用量、流内错误）的解释相同，终止规则、清洗与结果组装各自保留。主聊天的 Anthropic、Gemini 及 OpenAI 兼容 SSE 流须有协议结束事件或结束原因才算完成。读到 EOF 时仍无终止信号，按中断保留已收到的正文；已有结束原因后连接断开，与正常关闭同样算完成。跳过非 JSON 数据帧。已有正文或推理内容时不自动重试；helper 收到终止标记后不再消费后续事件。
- Anthropic 主对话请求由 `08-prompt-cache.js` 打一小时缓存标记。系统提示词按行比较，只在打标记和复用旧切点时把同一段拆成相邻块，保留所有空白、文字、顺序与角色。这样世界书的关键词条目出现或消失时，它之前的固定设定仍能命中。首次只标系统提示词，在末尾之外也保留最长行末尾的读点，不延长付费范围。写入为原价两倍，后续按这条对话近几轮的稳定前文决定写到哪里：每轮都变的前文、超限裁剪、隔几小时才聊一句和从不命中的线路都不会反复付写入费。续写与代拟只读已有缓存，翻译、摘要与脚本请求不带标记、不参与判断。带标记的请求被拒（点名缓存字段，或未点名任何可协商参数的 400/422）时去掉标记重发一次，成功才在本次运行内对该地址与模型停用。依据为 [Prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)（2026-12-26 核对）。OpenAI 兼容与 Gemini 的缓存由供应商自动进行。
- 上下文面板按当前对话显示上一轮供应商报告的缓存命中数。Gemini 原生接口有用量、没有命中字段时显示 0，流式分段返回的用量合并后再计数；没有用量或其他接口未报告命中数时隐藏。
- 连通性测试使用当前未保存的表单路由，经真实传输/消费者发送最短非流式请求，可取消但不写对话和设置；其显式检测期限与正常生成的无默认期限分开。

Grok 订阅由 `07-grok-subscription.js` 所有：授权及续期只访问固定 `auth.x.ai`，授权链接只接受 `https://accounts.x.ai/oauth2/device` 并交系统浏览器；凭据只发往 `api.x.ai/v1` 的聊天、模型及图片白名单端点，不接受自定义地址/鉴权头。网络失败不清账号，登录轮询也继续等到代码过期，明确失效凭据才清除并要求重登；并发刷新共用一次，401 只刷新重试一次。

以下外部依据解释不能仅从协议代码推导的取舍：

- 主对话类请求以合法会话 id 附带 `x-grok-conv-id` 争取同机缓存，辅助任务不带；依据为 [Maximizing Cache Hits](https://docs.x.ai/developers/advanced-api-usage/prompt-caching/maximizing-cache-hits)（2026-10-03 核对）。
- 历史助手只回传正文、不回传 `reasoning_content`：缓存说明要求的是加密思考，而 [Reasoning](https://docs.x.ai/developers/model-capabilities/text/reasoning) 的该能力只属于 Responses API，当前 Chat Completions 无对应字段，其多轮示例同样只追加正文。
- [OIDC discovery](https://auth.x.ai/.well-known/openid-configuration) 与[模型列表](https://docs.x.ai/developers/rest-api-reference/inference/models) 是公开依据（2026-09-25 核对）；设备码订阅接口尚非开发者文档承诺接口，模型从直连端点检测，不能把 CLI 专用目录当作可用清单。

## 4. WebView 创建与恢复

每次创建/崩溃恢复都先配置导航、注册受限桥，再挂载加载页面；业务脚本运行前桥必须可用。重复 renderer 崩溃达到保护阈值后交用户重载，不能无限自动重建，系统回收不计入崩溃。

主对话的回复在应用离开前台后继续写：`MainActivity` 在 `onStop` 发现回复仍在写时启动 `ReplyService`（`dataSync` 前台服务加唤醒锁，锁最长一小时），写完、停止、失败或回到前台立即退出。服务只保住进程，请求与保存仍由页面完成；系统拒绝启动或到时收回时，回复照常在无保护下继续。页面渲染进程崩溃或 Activity 被系统销毁时，正在写的回复按没有写完处理。

通知只在应用离开前台期间出现：写作中是静默常驻的「正在回复」，之后换成「回复写好了」或「回复没有写完」，用户停止则直接消失，回到应用全部清除。文案固定，不含角色名、对话名和正文；点开按回复所属对话的编号回到那条对话，不重建页面。是否写好由 `63-reply-notice.js` 依正式提交判定，只存下部分内容（中断、被拦截、到输出长度上限）不算写好。设置里的开关只管结果提醒，并显示系统是否真的允许；通知权限在第一次发消息时问一次，之后只在用户打开开关时再问或转到系统设置。

后台持久化完成且活动工作结束才暂停；`pauseTimers` 是进程级状态，新 WebView 挂载和 Activity 回前台必须无条件 `resumeTimers`。方向、分屏、小窗和 uiMode 由 Activity 接管，不重建 WebView；应用固定浅色，系统深色模式不改页面外观。

## 5. 数据边界

[DATA_MODEL.md](DATA_MODEL.md) 是 Store、字段、持久化三态、媒体、草稿与升级的唯一合同；读取失败进入恢复界面，不得以空内存或未读入的对话覆盖数据库，页面派生状态不得自行扩张为持久字段。

## 6. 原生桥与导航边界

WebView 远程调试常开，仅在设备开启 USB 调试并授权主机时可连。

`setAllowUniversalAccessFromFileURLs(true)` 是允许内置 file 页面直连未开放 CORS 供应商的产品取舍；同源卡片帧和带 allow-same-origin 的 Risu 帧也继承此访问能力，不新增通用原生网络接口。Risu 消息帧额外用 allow-forms 派发表单提交事件，仍禁脚本；CSP form-action 'none' 与宿主 preventDefault 阻止导航。

`AndroidBridge` 白名单由 `MainActivity.java` 的 `@JavascriptInterface` 声明维护，仅承担预设保存、系统栏、卡片全屏方向、图片下载/取消、暂停握手、长按触感和回复状态变化提示；不得扩展为通用文件系统、网络或命令接口。图片下载允许 HTTP(S) 本机/局域网/自定义端口，保留重定向、实际解码与系统证书校验，只设连接/单次读取超时，不设总期限或大小上限。

顶层仅加载内置 `index.html?version=<versionName>`，HTTP(S) 导航交系统浏览器，其余本地或自定义 scheme 阻止。安全区与 IME 可用视口由原生生命周期统一同步，全屏视图的避让由原生容器完成，聊天只补未被系统缩放处理的剩余高度，弹窗按同一可用视口限高；不提供前端键盘适配开关。

普通消息富文本保留卡片 HTML 的外观与控件属性；会加载、跳转或按 id 引用的属性由 `RichDisplay` 的 `guardReferences` 限定为安全地址和本条消息自己的元素，会盖到应用上层的浮层属性不保留，文件选择控件禁用。富文本在前端取消表单默认提交，保留按钮和脚本事件交互，不依赖不覆盖 POST 的原生导航回调；CSS 重写后的样式文本和行内值在序列化前转义 `<`，避免再次解析 HTML 时闭合标签。

回复状态的桥方法不带参数，只提示有变化，状态由原生读主页面的 `nativeReplyStatus()`：卡片脚本调用它既发不出通知，也带不进文字。

Android 返回先关闭前端当前层，无层才退出 Activity；卡片脚本的界面盖住整个屏幕时改由原生对话框询问是否停用该卡脚本并重载页面，因为页面里的提示会被脚本盖住或吞掉点击；文件选择用系统选择器，预设导出用受限桥和 MediaStore，触感跟随系统设置而不新增震动权限。

## 7. 构建边界

身份、SDK 与版本取自 `app/build.gradle.kts`，名称图标取自 `res/`；assets 只来自 `buildWebAssets` 生成的打包资源（构建需要 Node.js 与 `npm ci`），产物对同一源码和锁定的 esbuild 逐字节可复现；身份约束见 [§9](#9-产品边界)，构建步骤见 [CONTRIBUTING.md](../CONTRIBUTING.md#构建)。

## 8. 兼容能力边界

生态例外、拒绝项及上游差异见 [COMPATIBILITY_MATRIX.md](COMPATIBILITY_MATRIX.md)，固定参考身份见 [SILLYTAVERN_REFERENCE.md](SILLYTAVERN_REFERENCE.md#固定身份)。

## 9. 产品边界

- 包名固定为 `com.yeyu.app`。官方发布 APK 的签名证书 SHA-256 为 `626d882b93d4a37ac03ecce4c177cd8321a83f6856969718c808e8faabf07bc5`，覆盖安装官方版必须使用同一证书。正式 APK 必须由 Gradle 生成，不得 ZIP 替换、二进制修改或 apktool 重打包。
- 角色卡、世界书、人格、原始聊天、媒体、API 设置和未知主数据字段不得因整理、升级或候选清理删除；持久化、迁移和派生数据以 [DATA_MODEL.md](DATA_MODEL.md) 为准。
- 默认预设里的提示词受保护，改动须经维护者明确决定；翻译、生图、记忆整理、转盘等其余默认提示词可随功能调整，改了哪段、为什么要写明。两类都在 `00-defaults.js`，全部登记在 `tools/fixtures/protected_prompt_manifest.json`（`editor.key` 以 `defaultRaw.` 开头的属默认预设），改动须同步清单；哈希取求值后的文本，`${}` 引用的常量一并计入，门禁入口是 `tools/qa/protected_prompts.js`。
- 默认只加载 `file:///android_asset/index.html`；外部导航须经 scheme/host allowlist 或交给系统浏览器。`addJavascriptInterface` 只暴露必要的 `@JavascriptInterface` 白名单方法，不得扩展为通用文件、网络或命令接口，见 [§6](#6-原生桥与导航边界)。
- 普通和圆形图标使用 [月牙对话气泡源图](../artwork/app-icon.png)，保留月牙、气泡尾部、星芒与配色；保留文件选择器与 `AndroidBridge.saveFile`（仅预设导出）；不增加无必要权限。
- 前台服务与系统通知只用于主对话的回复（见 [§4](#4-webview-创建与恢复)）；不申请忽略电池优化，不做开机自启或常驻。更新检查只读取公开仓库的最新正式发布信息，下载交给系统浏览器，不用后台服务、系统通知，也不静默安装。
