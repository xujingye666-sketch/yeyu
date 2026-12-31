# 本地发行依赖

本页是应用内置第三方库与素材的唯一登记处。许可证随文件存于同一目录：JS 库在 `app/src/main/assets/js/vendor/`，样式与字体/图片包在 `app/src/main/assets/css/vendor/<包名-版本>/`，音效在 `app/src/main/assets/audio/<用途>/`。

## Android 网络

| 组件 | 用途 | 许可 |
| --- | --- | --- |
| [OkHttp](https://github.com/square/okhttp) | 供应商 HTTP(S) 请求、独立取消、HTTP/2 与连接保活 | Apache-2.0 |
| [Okio](https://github.com/square/okio) | OkHttp 的流式读写 | Apache-2.0 |
| [Kotlin 标准库](https://github.com/JetBrains/kotlin)、[JetBrains annotations](https://github.com/JetBrains/java-annotations) | 网络依赖的运行时与注解 | Apache-2.0 |

版本由 `app/build.gradle.kts` 和 Gradle 的 `:app:dependencies --configuration releaseRuntimeClasspath` 确定。APK 随附 [Apache-2.0 全文](../app/src/main/assets/js/vendor/pdf-4.7.76.LICENSE)。OkHttp 自带的公共后缀表来自 [Public Suffix List](https://publicsuffix.org/list/public_suffix_list.dat)，依 [MPL-2.0](https://mozilla.org/MPL/2.0/) 分发，声明在 APK 的 `okhttp3/internal/publicsuffix/NOTICE`。

## 注入规则

- 消息前端与常驻脚本库的模板按各自表内顺序把 JS/CSS 作为 `<script src>`/`<link>` 注入所属 iframe。这些全局只在对应 iframe 内可见，主页面 index 和 ESLint 全局清单无需添加。注入的都是本地文件；卡片自己 `import` 或引用的远程资源保持原语义。
- 这些库取自原 CDN URL 指定的相同版本 npm 官方包。少数条目（Vue、Vue Router 的 `.prod.min.js`，jQuery UI 主题的 `theme.min.css`）在原 CDN 上是 jsDelivr 对未随附压缩版文件的自动压缩别名，内容一致、字节不同；本地按 npm 包实际文件名去掉 `.min` 存放。
- Font Awesome 必须由宿主文档提供：卡片脚本按 SillyTavern 惯例把 `<link>` 放进 shadow root，而 Chromium 忽略 shadow tree 内的 `@font-face`，字体只能在 document 层注册。因此 `index.html`、常驻脚本库 frame 和消息前端 frame 都引入同一份本地文件，覆盖 6 Free / 6 Brands 及其自带的 5 / 4 别名家族；消息前端模板另保留官方口径的 Font Awesome 7 并排在 6 之后，类名规则由 7 决定。

## 登记表

| 本地文件 | 来源 | 许可证文件 |
| --- | --- | --- |
| Vue：`js/vendor/vue-3.5.41.runtime.global.prod.js` | [Vue 3.5.41 npm 包](https://registry.npmjs.org/vue/-/vue-3.5.41.tgz)，`dist/vue.runtime.global.prod.js` | `vue-3.5.41.LICENSE` |
| Vue Router：`js/vendor/vue-router-5.2.0.global.prod.js` | [Vue Router 5.2.0 npm 包](https://registry.npmjs.org/vue-router/-/vue-router-5.2.0.tgz)，`dist/vue-router.global.prod.js` | `vue-router-5.2.0.LICENSE` |
| jQuery：`js/vendor/jquery-3.7.1.min.js` | [jQuery 3.7.1 npm 包](https://registry.npmjs.org/jquery/-/jquery-3.7.1.tgz)，`dist/jquery.min.js` | `jquery-3.7.1.LICENSE` |
| Font Awesome Free：`css/vendor/fontawesome-6.7.2/css/all.min.css` 与 `css/vendor/fontawesome-6.7.2/webfonts/*.woff2` | [Font Awesome Free 6.7.2 npm 包](https://registry.npmjs.org/@fortawesome/fontawesome-free/-/fontawesome-free-6.7.2.tgz)，`css/all.min.css` 与 `webfonts/`；只取 woff2，样式表内的 ttf 分支在支持 woff2 的 WebView 上不会请求 | `fontawesome-6.7.2/LICENSE.txt` |
| Font Awesome Free 7（消息前端专用第二份图标字体）：`css/vendor/fontawesome-7.3.1/css/all.min.css` 与 `css/vendor/fontawesome-7.3.1/webfonts/*.woff2` | [Font Awesome Free 7.3.1 npm 包](https://registry.npmjs.org/@fortawesome/fontawesome-free/-/fontawesome-free-7.3.1.tgz)，`css/all.min.css` 与 `webfonts/`；`all.min.css` 只引用这 4 个 woff2，其余格式不取 | `fontawesome-7.3.1/LICENSE.txt` |
| 夜欲宋体（Yeyu Serif SC，思源宋体 SC 中粗/粗两档子集）：`css/vendor/source-han-serif-2.003R/YeyuSerifSC-SemiBold.subset.woff2` 与 `YeyuSerifSC-Bold.subset.woff2` | [adobe-fonts/source-han-serif 2.003R](https://github.com/adobe-fonts/source-han-serif/releases/tag/2.003R) 的 `OTF/SimplifiedChinese/SourceHanSerifSC-{SemiBold,Bold}.otf`，经 pyftsubset 子集化为 woff2（默认布局特性，`--no-hinting --desubroutinize`）；子集是 OFL 修改版，不能沿用保留字体名「Source」（[OFL-FAQ 2.6](https://openfontlicense.org/ofl-faq/)），因此 name 表与 CFF 内的字体名改为 Yeyu Serif SC / `YeyuSerifSC-*`，版权、商标与许可条目原样保留；字符集为 GB2312 全部字符、Big5 常用字 A440–C67E、ASCII、Latin-1 补充、通用标点、CJK 符号与标点、全角/半角形式、平假名/片假名及字体自带的箭头与几何/杂项符号（U+2190–21FF、U+25A0–27BF）的并集，未覆盖字符由系统字体回落 | `source-han-serif-2.003R/LICENSE.txt`（SIL OFL 1.1） |
| Tailwind CSS Browser：`js/vendor/tailwind-browser-4.1.12.global.js` | [@tailwindcss/browser 4.1.12 npm 包](https://registry.npmjs.org/@tailwindcss/browser/-/browser-4.1.12.tgz)，`dist/index.global.js` | `tailwind-browser-4.1.12.LICENSE` |
| jQuery 4（消息前端专用，独立于常驻脚本库的 jQuery 3.7.1）：`js/vendor/jquery-4.0.0.min.js` | [jQuery 4.0.0 npm 包](https://registry.npmjs.org/jquery/-/jquery-4.0.0.tgz)，`dist/jquery.min.js` | `jquery-4.0.0.LICENSE` |
| jQuery UI：`js/vendor/jquery-ui-1.14.2.min.js` | [jQuery UI 1.14.2 npm 包](https://registry.npmjs.org/jquery-ui/-/jquery-ui-1.14.2.tgz)，`dist/jquery-ui.min.js` | `jquery-ui-1.14.2.LICENSE` |
| jQuery UI 主题：`css/vendor/jquery-ui-1.14.2/theme.css` 与 `css/vendor/jquery-ui-1.14.2/images/*.png` | 同一 jQuery UI 1.14.2 npm 包，`themes/base/theme.css` 与 `themes/base/images/`；原 CDN 地址请求的 `theme.min.css` 是 jsDelivr 用 clean-css 现场压缩的别名，npm 包内无对应压缩文件，故存放未压缩原文并改用不含 `.min` 的文件名 | `jquery-ui-1.14.2.LICENSE` |
| jQuery UI Touch Punch：`js/vendor/jquery-ui-touch-punch-0.2.3.min.js` | [jquery-ui-touch-punch 0.2.3 npm 包](https://registry.npmjs.org/jquery-ui-touch-punch/-/jquery-ui-touch-punch-0.2.3.tgz)，`jquery.ui.touch-punch.min.js` | `jquery-ui-touch-punch-0.2.3.LICENSE`；该包不随附独立 LICENSE 文件，许可证文本取自压缩前源文件的头部注释 |
| Showdown（`CARD_FRONTEND_PREDEFINE_RESOURCES`，消息前端与常驻脚本库共用的预定义脚本注入）：`js/vendor/showdown-2.1.0.min.js` | [showdown 2.1.0 npm 包](https://registry.npmjs.org/showdown/-/showdown-2.1.0.tgz)，`dist/showdown.min.js` | `showdown-2.1.0.LICENSE` |
| PDF.js（附件资料库 PDF 提取，主线程 fake worker）：`js/vendor/pdf-4.7.76.js` 与 `js/vendor/pdf-worker-4.7.76.js` | 固定 SillyTavern 参考的 `public/lib/pdf.min.mjs`、`pdf.worker.min.mjs`，由 `tools/probes/bundle_data_bank_pdf.js` 去掉尾部 ES export 并包成经典脚本 | `pdf-4.7.76.LICENSE`（手动放置） |
| PDF.js 字符映射（未嵌入字体的中日韩 PDF）：`js/vendor/pdf-cmaps-4.7.76/*.bcmap` | [pdfjs-dist 4.7.76 npm 包](https://registry.npmjs.org/pdfjs-dist/-/pdfjs-dist-4.7.76.tgz)，`cmaps/` 原字节 | `pdf-cmaps-4.7.76/LICENSE.txt`（BSD-3-Clause） |
| Readability（附件资料库网页正文提取）：`js/vendor/readability-0.6.0.js` | 固定 SillyTavern 参考 `node_modules/@mozilla/readability` 的 `Readability.js` 与 `Readability-readerable.js`，由 `tools/probes/bundle_data_bank_pdf.js` 原样拼接 | `readability-0.6.0.LICENSE`（脚本从参考目录复制） |
| EJS（提示词模板）：`js/vendor/ejs-3.1.9.js` | 固定 ST-Prompt-Template 参考的 EJS 3.1.9，只把 CRLF 规范化为 LF；参考与资产 SHA-256 固定在 `tools/fixtures/prompt_template_oracle.json` | `ejs-LICENSE.txt` |
| faker（提示词模板 `faker` 对象）：`js/vendor/faker-9.7.0.js` | 固定 ST-Prompt-Template `libs` 目录的 `faker.mjs` 全部地区导出与 `buffer.mjs`，由 `tools/probes/bundle_prompt_faker.js` 合并为经典脚本 | `faker-9.7.0.LICENSE` 与 `faker-buffer.LICENSE`（均手动放置） |
| jsonrepair（提示词模板 `parseJSON`）：`js/vendor/jsonrepair-3.13.1.min.js` | jsonrepair 3.13.1 UMD 压缩版；版本与 SHA-256 固定在 `tools/fixtures/prompt_template_oracle.json` | `jsonrepair-3.13.1.LICENSE` |
| MVU 运行时（本地 Zod 模式）：`js/vendor/mvu-runtime-1.0.0.js`（不随页面加载，主页面首次读取 `YeyuMvuVendor` 时执行其源码字符串）；供不透明 srcdoc iframe 使用的源码字符串 `js/vendor/mvu-runtime-source-1.0.0.js`，Worker 用 `js/vendor/mvu-worker-vendor-source-1.0.0.js` | 夜欲打包的 YAML 2.8.1（主运行时）与 Zod 4.1.11、Lodash 4.17.23（Worker）；`-source` 文件是同一源码的字符串形式，须与原文件逐字节同步（`mvu-runtime-source` 由 `tools/qa/check_assets.py` 校验） | `mvu-runtime-LICENSE.txt` |
| DOMPurify（Risu 隔离 HTML 的强制依赖）：`js/vendor/dompurify-3.4.5.min.js` | DOMPurify 3.4.5 官方压缩版 | `dompurify-LICENSE.txt` |
| jsdiff（Risu 历史宏与语音续写来源映射）：`js/vendor/jsdiff-9.0.0.js` | [diff 9.0.0 npm 包](https://registry.npmjs.org/diff/-/diff-9.0.0.tgz)，`dist/diff.js`；只调整外层导出以提供可序列化的 Worker 安装函数，差异算法未改 | `jsdiff-9.0.0.LICENSE`（BSD-3-Clause） |
| Wasmoon（Risu Lua）：`js/vendor/wasmoon-1.16.0.js` 与 `js/vendor/wasmoon-1.16.0-glue.js` | [wasmoon 1.16.0 npm 包](https://registry.npmjs.org/wasmoon/-/wasmoon-1.16.0.tgz)：`dist/index.js` 原文包进具名函数，`dist/glue.wasm` 存为 Base64，供 Worker 不经 fetch 重建 | `wasmoon-LICENSE.txt`（MIT） |
| json.lua（Risu Lua 的 `json` 模块）：`js/vendor/rxi-json-0.1.2.js` | RisuAI 固定参考 `public/lua/json.lua` 原文（即 [rxi/json.lua](https://github.com/rxi/json.lua) 0.1.2），存为源码字符串，由 Worker 挂载给 `require 'json'` | `rxi-json-0.1.2.LICENSE`（MIT） |
| 界面与转盘音效：`audio/*.wav` | 由 OpenAI 音频生成工具制作的短录音，经 FFmpeg 剪辑、混合与调音；统一为单声道 48 kHz、16-bit PCM，各条响度已相互配平 | 随项目按 [AGPL-3.0](../LICENSE) 分发 |
| RPack 映射（Risu `module.risum` 解码）：`js/vendor/rpack-map.js` | RisuAI 固定参考 `src/ts/rpack/rpack_map.bin` 的 512 字节，转写为 Uint8Array；固定版本与校验见 [Risu 参考](RISU_REFERENCE.md#modulerisum-固定参考) | `rpack-AGPL-3.0.txt` 与 `rpack-SOURCE.txt` |
| RisuAI 标志（Risu 卡片引用的品牌宏资产）：`risu-logo.png`（assets 根目录） | RisuAI 固定参考 `public/logo_512.png` 原字节；固定版本与校验见 [Risu 参考](RISU_REFERENCE.md#脚本触发器与-lua-宿主) | `risu-logo-GPL-3.0.txt` 与 `risu-logo-SOURCE.txt` |
| 应用图标：`res/mipmap-nodpi/ic_launcher.jpg` 与 `ic_launcher_round.jpg` | 由 OpenAI 图像生成工具制作的月牙对话气泡图案。[源图](../artwork/app-icon.png)保留了原始 PNG 格式；两个桌面图标均在不改图案的前提下等比例缩放至 512×512（JPEG 质量 95），圆形裁切由桌面环境完成 | 随项目按 [AGPL-3.0](../LICENSE) 分发 |

## 升级打包脚本生成的库

先改脚本内写死的版本与输出文件名，再从固定参考重新生成；两个脚本都不生成表中标注「手动放置」的许可证文件。

| 库 | 先改 | 再运行 |
| --- | --- | --- |
| PDF.js、Readability | `tools/probes/bundle_data_bank_pdf.js` 的版本断言与输出文件名（`pdf-4.7.76.js`、`pdf-worker-4.7.76.js`、`readability-0.6.0.js`）；版本不符会直接报错 | `node tools/probes/bundle_data_bank_pdf.js <固定参考目录>` |
| PDF.js 字符映射 | `49-data-bank-import.js` 的 `cMapUrl` 目录名 | 用同版本 `pdfjs-dist` 包的 `cmaps/` 整目录替换 |
| faker | `tools/probes/bundle_prompt_faker.js` 的输出文件名 `faker-9.7.0.js`；脚本不校验版本，不改会把新版本写进旧文件名 | `node tools/probes/bundle_prompt_faker.js <提示词模板插件的 libs 目录>` |
