<div align="center">

<img src="app/src/main/res/mipmap-nodpi/ic_launcher.jpg" width="112" alt="夜欲图标">

# 夜欲 Yeyu

**在 Android 手机上直接玩 SillyTavern 与 RisuAI 角色卡，无需电脑、Termux 或服务器。**

[![最新版本](https://img.shields.io/github/v/release/xujingye666-sketch/yeyu?label=%E6%9C%80%E6%96%B0%E7%89%88%E6%9C%AC)](https://github.com/xujingye666-sketch/yeyu/releases/latest)
![Android 13+](https://img.shields.io/badge/Android-13%2B-3DDC84?logo=android&logoColor=white)
[![许可证](https://img.shields.io/github/license/xujingye666-sketch/yeyu?label=%E8%AE%B8%E5%8F%AF%E8%AF%81)](LICENSE)
[![CI](https://github.com/xujingye666-sketch/yeyu/actions/workflows/ci.yml/badge.svg)](https://github.com/xujingye666-sketch/yeyu/actions/workflows/ci.yml)

### [⬇ 下载最新版 APK](https://github.com/xujingye666-sketch/yeyu/releases/latest)

</div>

- **装上就能玩**：只需安装一个 APK，无需电脑，也不用在手机上折腾 Termux 或酒馆服务。
- **酒馆卡直接导入**：支持 SillyTavern 与 RisuAI 角色卡、预设和世界书，卡内的脚本、正则与前端页面大多也能直接运行。
- **自选模型服务**：支持 OpenAI 兼容接口（如 DeepSeek 及各类中转服务）、Claude、Gemini，也可登录 Grok 订阅使用。
- **数据存在手机里**：角色、聊天记录与设置均保存在手机本地，无需注册账号。

<p align="center">
  <a href="docs/images/chat-tavern.jpg"><img src="docs/images/chat-tavern.jpg" width="200" alt="酒馆角色卡的聊天页"></a>
  <a href="docs/images/chat-risu.jpg"><img src="docs/images/chat-risu.jpg" width="200" alt="RisuAI 角色卡的聊天页"></a>
  <a href="docs/images/wheel-journey.jpg"><img src="docs/images/wheel-journey.jpg" width="200" alt="转盘"></a>
  <a href="docs/images/wheel-biography.jpg"><img src="docs/images/wheel-biography.jpg" width="200" alt="人物志"></a>
</p>

以上为实际界面截图，依次是酒馆角色卡、RisuAI 角色卡、转盘与人物志（点击可查看大图）。图中的角色卡、转盘方案与故事均非应用内置内容，插画及相关素材的权利归原权利人所有。

## 功能

**角色卡与酒馆生态**

- 导入 PNG、JSON 和 CHARX 角色卡，支持卡内自带的世界书、开场白、正则脚本、前端页面与脚本。
- 支持 SillyTavern 预设、世界书、人格、快捷回复和 STScript，以及酒馆助手脚本、MVU 变量与提示词模板。
- 支持 RisuAI 卡片的 CBS、触发器、Lua、世界书、模块、开场引导与显示效果。
- 兼容范围与已知差异见[兼容矩阵](docs/COMPATIBILITY_MATRIX.md)。

**模型服务**

- 支持 OpenAI 兼容接口、Anthropic Claude、Google Gemini 和 Grok 订阅。
- 可为对话与辅助任务分别指定模型。

**长对话与玩法**

- 长对话记忆整理、向量检索与附件资料库，帮角色记住更早的剧情。
- 立绘表情、图片生成、语音朗读与消息翻译。
- 支线对话与转盘玩法。
- 界面配色可随角色背景自动调整。

## 安装与上手

1. 前往 [Releases](https://github.com/xujingye666-sketch/yeyu/releases/latest) 下载最新的 `yeyu-<版本号>.apk` 并安装（需 Android 13 或更高版本）。
2. 打开「设置」，填写模型服务的 API 地址、Key 和模型名称。
3. 在侧栏「角色」中导入角色卡，或直接新建角色。
4. 选择角色即可开始对话；预设、世界书和人格可在各自页面中管理。

应用启动或切回前台时会自动检查有无新的正式版（每天最多一次），也可在侧栏版本号旁的「关于」中手动检查。发现新版本后，点击「前往更新」会在浏览器中打开发布页面，下载后直接覆盖安装即可，聊天数据会保留。

各版本的变化见[更新日志](CHANGELOG.md)，官方安装包的签名证书指纹与校验方法见[安全说明](SECURITY.md)。

## 常见问题

**打开后黑屏或打不开怎么办？**

夜欲的界面由手机系统自带的 Android System WebView 显示。如果系统 WebView 版本过旧或被停用，可能会黑屏或打不开。请先在应用商店或系统更新中将「Android System WebView」更新到最新版本并重启手机；如果仍有问题，请附上手机型号、系统版本和截图[提交问题反馈](https://github.com/xujingye666-sketch/yeyu/issues/new?template=bug_report.yml)。

**需要自己准备模型吗？**

需要。夜欲本身不提供模型服务，请自备 API Key，或在设置中登录 Grok 订阅。默认服务商已预填 DeepSeek 官方地址，填入 Key 后点击「检测模型」，选好模型即可开始对话。

**卡片效果和电脑上的酒馆不一样怎么办？**

请先查看[兼容矩阵](docs/COMPATIBILITY_MATRIX.md)中的已知差异；如果不在其中，欢迎[提交 Issue](https://github.com/xujingye666-sketch/yeyu/issues)，并附上卡片来源与复现步骤。

**卸载或换装其他签名的版本会怎样？**

数据保存在应用内部存储中，卸载会清空全部数据。自行构建的版本与官方发布版签名不同，无法直接覆盖安装，切换前需要先卸载原应用。

## 自行构建与开发

<details>
<summary>构建 APK</summary>

构建需要 JDK 17 或更高版本（可直接使用 Android Studio 自带的 JDK）、Android SDK 35 和 Node.js 22.13 或更高版本。首次构建前，先在项目根目录安装依赖，再执行构建：

```powershell
npm ci
.\gradlew.bat :app:assembleDebug
```

生成的 APK 位于 `app/build/outputs/apk/debug/app-debug.apk`。如需构建自签名的 Release 版本，请参照[发布检查清单](docs/RELEASE_CHECKLIST.md#构建环境与-debug)配置签名。自签名版本与官方发布版无法直接互相覆盖安装，详见[常见问题](#常见问题)。

</details>

<details>
<summary>开发与测试</summary>

测试与门禁脚本需在 Windows 下运行，依赖 PowerShell 7、Git、Python 和 Node.js。首次运行前，先在项目根目录执行 `npm ci` 和 `npx playwright install --only-shell chromium`，再运行：

```powershell
pwsh -NoProfile -ExecutionPolicy Bypass -File tools/qa/run_project_checks.ps1 -Gate Fast
```

刚克隆仓库且尚未拉取正式 tag 时，可加上 `-BaselineRef HEAD`。验证方式与测试准入见[验证与测试](docs/TESTING.md)，版本与发布规则见[发布检查清单](docs/RELEASE_CHECKLIST.md)；代码结构、数据格式和界面规范从[文档导航](docs/README.md)进入。

</details>

参与代码贡献前请先阅读[贡献指南](CONTRIBUTING.md)。

## 许可

本项目采用 [GNU Affero General Public License v3.0](LICENSE) 许可证发布。随应用分发的第三方库、字体和素材仍遵循各自原有的许可，具体来源与许可证文件见[本地发行依赖](docs/THIRD_PARTY.md)。应用图标由 OpenAI 图像生成工具制作，源图与适配图随项目按 AGPL-3.0 分发。

## 反馈

问题与建议欢迎提交 [Issues](https://github.com/xujingye666-sketch/yeyu/issues)，或发邮件至 xujingye666@gmail.com。

如果夜欲对你有帮助，欢迎点一颗 Star ⭐
