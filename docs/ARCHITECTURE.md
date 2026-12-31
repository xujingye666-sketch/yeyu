# 架构说明

本文件维护调用链和原生/WebView 边界；持久化以 [DATA_MODEL.md](DATA_MODEL.md) 为准，逐文件职责见 [FRONTEND_MODULES.md](FRONTEND_MODULES.md)。

## 1. 总览

夜欲是单 Activity 原生壳承载的 APK 内置单页应用，面向 Android 手机单窗口竖屏；视觉验收见 [VISUAL_ACCEPTANCE.md](VISUAL_ACCEPTANCE.md)。原生负责平台能力、导航与生命周期，前端负责界面、业务状态、模型请求与数据。

```text
MainActivity
  ├─ WebChromeClient → 系统文件选择器
  ├─ AndroidBridge → 受限平台能力
  ├─ ReplyService、ReplyNotifier → 后台写回复与通知
  ├─ TavernService → 送出页面、保管数据、替页面联网
  └─ assets/index.html → 经典脚本 SPA → 酒馆服务 / 模型 API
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

APK 装载的不是源码目录本身，而是 [build_web_assets.js](../tools/packaging/build_web_assets.js) 生成的打包资源：`index.html` 列出的脚本与根目录样式表按原顺序分别合并为 `js/yeyu-core.js` 与 `css/yeyu-core.css`，自有脚本压缩但保留顶层名，其余文件原样复制。合并后各文件不再有自己的边界，构建遇到依赖文件边界的写法（文件级 `'use strict'`、加载期用 `typeof` 探测后面文件的声明、样式表里的 `@import`/`@charset`）和会被压缩改名的序列化局部函数声明直接拒绝，并核对顶层名、CSS 变量取值与默认提示词不变。

`99-bootstrap.js` 经仓储读取后初始化；启动边界见 [DATA_MODEL.md](DATA_MODEL.md#10-维护基线)。页面以 `http://127.0.0.1:8000/?version=<versionName>` 加载，版本唯一来源是 `app/build.gradle.kts`。本机页面和资源由 `TavernPages` 从安装包应答，不缓存，不影响第三方网页缓存。

### 3.2 仓储与生成链路

仓储各文件归谁见[模块索引](FRONTEND_MODULES.md#启动存储与原生衔接)，正式数据的持有范围与未读入保护见[数据模型 §1](DATA_MODEL.md#1-store-与组合数据)。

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

普通/专项路由与输出上限归[数据模型](DATA_MODEL.md#2-主要对象与设置)。调用方组装基础请求，`70-api.js` 统筹思考档、预填与协议预览，`fetchCompatibleCompletion` 与 `06-provider-protocols.js` 负责原生端点、鉴权、协议参数和响应形状；思考映射、预填能力与官方依据以 `06-provider-protocols.js` 的常量为准。脚本的 JSON Schema 请求见[兼容矩阵](COMPATIBILITY_MATRIX.md#32-tavernhelper-顶层公开成员)。

- 用户明确关闭思考而供应商拒绝时，报供应商的错，不静默改回自动；只有内部辅助任务可以退到不可关闭模型的最低档。
- 参数协商只处理供应商明确拒绝的项。4xx 一次点名多项采样时一起去掉重发，不改预设，也不放宽脚本指定的 JSON Schema；重发拿到回复后，应用关掉前地址、协议、模型、思考状态和全部采样值都相同的请求直接不带被拒的几项，任何一项变了就重新带上。拒绝强制调用工具（`tool_choice`）时改为 `auto` 重发，只管当次请求。其他参数仍要求只点名单个可协商项（同时点名 `max_tokens` 与 `max_completion_tokens` 时改用后者）。各类错误与安全拦截保留原始原因，已有正文不丢。默认不自动续写，只有用户打开「截断后自动补写一次」，截断后每轮才至多续写一次。
- Gemini 只在 400 明示拒绝末尾 model 轮次时，才在请求副本末尾追加 user 续写提示重试；接受原请求的旧模型不改写，用户预设和历史都不动。
- `custom_api.apiurl` 与 `xbgenraw.apiurl` 覆盖地址时，只有协议、主机和端口都同源才沿用当前路由的凭据与 headers，跨源一律清空再用调用者自己的凭据；单次覆盖不改供应商设置。
- 主聊天与辅助读取器对一帧内容的解释相同，终止规则各自保留：主聊天的 SSE 须有协议结束事件或结束原因才算写完，读到 EOF 仍没有就按中断保留已收到的正文；辅助读取器的收尾见 `70-api.js`。已有正文或思考时不自动重试。
- Anthropic 主对话请求由 `08-prompt-cache.js` 打一小时缓存标记。写入是原价两倍，所以按这条对话近几轮的稳定前文决定标在哪里，每轮都变的前文、隔几小时才聊一句和从不命中的线路都不会反复付写入费；系统提示词按行拆成相邻块，世界书条目出现或消失时前面的固定设定仍能命中。续写与代拟只读已有缓存，翻译、摘要与脚本请求不带标记。线路拒收标记时去掉重发一次，重发成功才在本次运行内对该地址与模型停用。依据为 [Prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)（2026-12-26 核对）。OpenAI 兼容与 Gemini 的缓存由供应商自动进行。
- 上下文面板显示上一轮供应商报告的缓存命中数；Gemini 原生接口有用量而没有命中字段时显示 0，没有用量时隐藏。
- 连通性测试用表单里未保存的路由发最短的非流式请求，可取消，不写对话和设置。

Grok 订阅由 `07-grok-subscription.js` 所有：授权与续期只访问 `auth.x.ai`，授权链接只接受 `https://accounts.x.ai/oauth2/device` 并交系统浏览器；凭据只发往 `api.x.ai/v1` 的聊天、模型和图片端点，不接受自定义地址或鉴权头。网络失败不清账号，凭据明确失效才清除并要求重新登录。

以下外部依据解释不能仅从协议代码推导的取舍：

- 主对话类请求以合法会话 id 附带 `x-grok-conv-id` 争取同机缓存，辅助任务不带；依据为 [Maximizing Cache Hits](https://docs.x.ai/developers/advanced-api-usage/prompt-caching/maximizing-cache-hits)（2026-10-03 核对）。
- 历史助手只回传正文、不回传 `reasoning_content`：缓存说明要求的是加密思考，而 [Reasoning](https://docs.x.ai/developers/model-capabilities/text/reasoning) 的该能力只属于 Responses API，当前 Chat Completions 无对应字段，其多轮示例同样只追加正文。
- [OIDC discovery](https://auth.x.ai/.well-known/openid-configuration) 与[模型列表](https://docs.x.ai/developers/rest-api-reference/inference/models) 是公开依据（2026-09-25 核对）；设备码订阅接口尚非开发者文档承诺接口，模型从直连端点检测，不能把 CLI 专用目录当作可用清单。

## 4. WebView 创建与恢复

每次创建或渲染进程恢复都先配置导航、注册受限桥，再挂载加载页面。进程持有 `TavernService`，换 Activity 或 WebView 不重建馆藏与网络端口。每次主文档打开取得新席位。重复 renderer 崩溃达到保护阈值后交用户重载，系统回收不计入崩溃。

主对话的回复在应用离开前台后继续写：`MainActivity` 在 `onStop` 发现回复仍在写时启动 `ReplyService`（`dataSync` 前台服务加唤醒锁，锁最长一小时），写完、停止、失败或回到前台立即退出。前台服务只保住进程，页面继续消费回复流并向馆藏提交；系统拒绝启动或到时收回时，回复照常在无保护下继续。页面渲染进程崩溃或 Activity 被系统销毁时，正在写的回复按没有写完处理。

通知只在应用离开前台期间出现：写作中是静默常驻的「正在回复」，之后换成「回复写好了」或「回复没有写完」，用户停止则直接消失，回到应用全部清除。文案固定，不含角色名、对话名和正文；点开按回复所属对话的编号回到那条对话，不重建页面。是否写好由 `63-reply-notice.js` 依正式提交判定，只存下部分内容（中断、被拦截、到输出长度上限）不算写好。设置里的开关只管结果提醒，并显示系统是否真的允许；通知权限在第一次发消息时问一次，之后只在用户打开开关时再问或转到系统设置。

后台持久化完成且活动工作结束才暂停；`pauseTimers` 是进程级状态，新 WebView 挂载和 Activity 回前台必须无条件 `resumeTimers`。方向、分屏、小窗和 uiMode 由 Activity 接管，不重建 WebView。原生主题固定（`app/src/main/res/values/styles.xml`），页面主题由应用设置决定（跟随背景、深色、浅色，见 `index.html` 的 `s-theme-mode`），系统深色模式不改页面外观。

## 5. 数据边界

[DATA_MODEL.md](DATA_MODEL.md) 是 Store、字段、持久化三态、媒体、草稿与升级的唯一合同；读取失败进入恢复界面，不得以空内存或未读入的对话覆盖数据库，页面派生状态不得自行扩张为持久字段。

[酒馆服务](TAVERN_SERVICE.md) 约定读写、转发和席位。`TavernLibrary` 在应用私有目录使用 SQLite WAL 和 FULL 同步；大记录与媒体先写入不可变文件，索引事务发布后才删除替换下来的文件。读取和发布互斥，同批读取只见一个版本。

首次启动由 `HomeTransfer` 给两个隔离的内置页分发 MessagePort。不可见的 `old-home.html` 读旧来源，`moving.html` 分批写入、核对并提交完成标记。schema 4 的对话按角色整盒写入并构建索引。插件库按库、页面偏好按条目迁移，失败的保留在原处。正式页面成功读取后才通知旧页清理已迁移的内容，清理成功后移除完成标记。

## 6. 原生桥与导航边界

WebView 远程调试常开，仅在设备开启 USB 调试并授权主机时可连。

主页面通过 `TavernRelay` 访问用户配置的 HTTP(S) 服务。四个回环端口分摊长回复，与馆藏端口分离；由 OkHttp 执行可取消请求，逐跳校验目标，跨源移除鉴权，响应逐块交付。文件访问和 file 跨域放宽均关闭，卡片框内的浏览器请求仍受跨域限制。Risu 消息帧允许表单事件，禁止脚本和表单导航。

WebView 把原生 `YeyuPlatform` 注入所有框架，且不能鉴别调用框架。六个方法均验证每个 WebView 独立的随机凭据。只有内置主文档收到持有凭据的 `AndroidBridge` 包装器；外站框架不能通过顶层 URL 或直接调用原生对象获得授权。与主页面同源的脚本仍受信任，可调用父页包装器。馆藏与联网不走原生桥。

桥的能力边界：`saveFile` 可反复向下载目录写入指定内容、占用空间；`setSystemBars` 改变系统栏明暗；`setCardFrontendFullscreenMode` 影响下一次全屏的方向；`hapticLongPress` 请求触感反馈；`onReplyStatusChanged` 触发对主页面状态的重读；`onWebViewPauseReady` 在本轮后台握手有效时可让页面暂停。授权不能阻止外站向注入对象反复发起无效调用所耗费的跨进程资源。

顶层仅加载内置页面，HTTP(S) 外链交系统浏览器，卡片的外站 iframe 可正常加载，其余本地或自定义 scheme 阻止。安全区与 IME 可用视口由原生生命周期统一同步，全屏视图的避让由原生容器完成，聊天只补未被系统缩放处理的剩余高度，弹窗按同一可用视口限高；不提供前端键盘适配开关。

普通消息富文本保留卡片 HTML 的外观与控件属性；会加载、跳转或按 id 引用的属性由 `RichDisplay` 的 `guardReferences` 限定为安全地址和本条消息自己的元素，会盖到应用上层的浮层属性不保留，文件选择控件禁用。富文本在前端取消表单默认提交，保留按钮和脚本事件交互，不依赖不覆盖 POST 的原生导航回调；CSS 重写后的样式文本和行内值在序列化前转义 `<`，避免再次解析 HTML 时闭合标签。

回复状态的桥方法不带参数，只提示有变化，状态由原生读主页面的 `nativeReplyStatus()`，所以卡片脚本调用它发不出通知。

Android 返回先关闭前端当前层（消息里卡片打开的弹出层和对话框盖在最上面，最先关），无层才退出 Activity；卡片脚本的界面盖住整个屏幕时改由原生对话框询问是否停用该卡脚本并重载页面，因为页面里的提示会被脚本盖住或吞掉点击；文件选择用系统选择器，预设导出用受限桥和 MediaStore，触感跟随系统设置而不新增震动权限。

## 7. 构建边界

身份、SDK 与版本取自 `app/build.gradle.kts`，名称图标取自 `res/`；assets 只来自 `buildWebAssets` 生成的打包资源（构建需要 Node.js 与 `npm ci`），产物对同一源码和锁定的 esbuild 逐字节可复现；身份约束见 [§9](#9-产品边界)，构建步骤见 [CONTRIBUTING.md](../CONTRIBUTING.md#构建)。

## 8. 兼容能力边界

生态例外、拒绝项及上游差异见 [COMPATIBILITY_MATRIX.md](COMPATIBILITY_MATRIX.md)，固定参考身份见 [SILLYTAVERN_REFERENCE.md](SILLYTAVERN_REFERENCE.md#固定身份)。

## 9. 产品边界

- 包名固定为 `com.yeyu.app`。官方发布 APK 的签名证书 SHA-256 为 `626d882b93d4a37ac03ecce4c177cd8321a83f6856969718c808e8faabf07bc5`，覆盖安装官方版必须使用同一证书。正式 APK 必须由 Gradle 生成，不得 ZIP 替换、二进制修改或 apktool 重打包。
- 角色卡、世界书、人格、原始聊天、媒体、API 设置和未知主数据字段不得因整理、升级或候选清理删除；持久化、迁移和派生数据以 [DATA_MODEL.md](DATA_MODEL.md) 为准。
- 默认预设里的提示词受保护，改动须经维护者明确决定；翻译、生图、记忆整理、转盘等其余默认提示词可随功能调整，改了哪段、为什么要写明。两类都在 `00-defaults.js`，全部登记在 `tools/fixtures/protected_prompt_manifest.json`（`editor.key` 以 `defaultRaw.` 开头的属默认预设），改动须同步清单；哈希取求值后的文本，`${}` 引用的常量一并计入，门禁入口是 `tools/qa/protected_prompts.js`。
- 主框架只加载本机内置页面，外部链接交给系统浏览器；原生桥只暴露白名单方法，不扩成通用文件、网络或命令接口，见 [§6](#6-原生桥与导航边界)。
- 导出只有预设（`AndroidBridge.saveFile`），不做角色卡导出、整库还原和聊天导入；导入走文件选择器，能导入什么见 [DATA_MODEL §8](DATA_MODEL.md#8-导入与未知字段)。不增加无必要权限。
- 图标源图是 [artwork/app-icon.png](../artwork/app-icon.png)；打包核验会比对启动图标的哈希，换图标时同步更新 `tools/qa/verify_apk.ps1` 里的哈希。
- 前台服务与系统通知现在只用于主对话的回复（见 [§4](#4-webview-创建与恢复)），没有申请忽略电池优化，也没有开机自启或常驻。更新检查现在只读取公开仓库的最新正式发布信息，下载交给系统浏览器，没有用后台服务或系统通知，也不会静默安装。
