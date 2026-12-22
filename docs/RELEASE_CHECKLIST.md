# 发布检查清单

本页维护改动分档、构建、版本身份和发布操作。门禁、选测与测试准入见[验证与测试](TESTING.md)，产品边界见[架构说明 §9](ARCHITECTURE.md#9-产品边界)；清单本身不授予候选、tag 或发布权限。

## 改动档位

| 档位 | 范围 | 验证与交付 |
| --- | --- | --- |
| A — 不进 APK | 文档、测试、门禁和构建配置 | 运行 [Fast](TESTING.md#fast-选测)；不改版本、不构建 APK、不建 tag |
| B — 常规 APK 改动 | 界面、文案、交互和未触及档 C 的局部逻辑 | 实现完成后运行 Fast；制作候选时按[版本身份](#版本身份)设定版本并运行 [Release](TESTING.md#release) |
| C — 高风险改动 | IndexedDB schema、memory 外部格式、数据迁移、受保护 Prompt、包名、签名、发布身份或原生桥边界 | 在 B 的验证基础上，候选前额外做一次独立只读审查；产品边界不因档位放宽 |

## 构建环境与 Debug

使用 Gradle Wrapper、JDK 17 或更高版本（Android Studio 自带的 JDK 即可）、Android SDK，以及 [package.json](../package.json) 要求的 Node.js；构建前在项目根目录运行一次 `npm ci`（锁文件变化后重跑），Gradle 的 `buildWebAssets` 任务用其中固定版本的 esbuild 生成打包资源，APK 只装这份产物。所需平台见 [app/build.gradle.kts](../app/build.gradle.kts) 的 `compileSdk`。门禁脚本按 `ANDROID_SDK_ROOT`/`ANDROID_HOME` 或 `local.properties` 的 `sdk.dir` 查找 SDK；用 Android Studio 打开项目会自动生成 `local.properties`。仅需 Debug 构建时运行：

```powershell
.\gradlew.bat :app:assembleDebug
```

Debug APK 输出到 `app/build/outputs/apk/debug/app-debug.apk`。

构建自行签名的 Release 时，把以下四项写入被 Git 忽略的 `local.properties`，签名文件放在仓库外，然后运行 `.\gradlew.bat :app:assembleRelease`，产物输出到 `app/build/outputs/apk/release/app-release.apk`：

```properties
yeyu.signing.storeFile=<签名文件绝对路径>
yeyu.signing.storePassword=<密码>
yeyu.signing.keyAlias=<别名>
yeyu.signing.keyPassword=<密码>
```

自行签名的包与官方发布包证书不同，Android 不允许二者互相覆盖安装；换装前需先卸载，而卸载会清空应用内的全部数据。官方发布包由下方 Release 门禁使用原证书构建并核验。

## 版本身份

- `versionName` 是正式版本号 `X.Y.Z`（不带预发布后缀），显示在应用侧栏与「关于」页，并用于和公开仓库的正式发布对比是否有更新；装着预览版的设备版本不低于公开正式版，不会出现更新提醒。正式 tag 为 annotated `vX.Y.Z`；tag 不复用、不移动。`1.0.0` 之前的正式发布使用 `vcNNN` tag（编号即当时的 `versionCode`），保持原样，排序早于所有 `vX.Y.Z`。
- 候选是制作中的 APK；交付后即为预览版，只私下安装，不建 tag、不公开发布。预览版不另起身份：`versionName` 取下一个正式版本号，同一版本号下的修订号 `rN` 跨多次预览连续递增，直到转为正式版。正式发布须单独授权，只把一个预览版转为正式版（见 [§3](#3-真机与发布收口)）。
- `versionCode` 只增不减：每个交付的不同 APK 字节（包括同一版本号下的各个修订）都使用一个新的 `versionCode`，高于全部正式 tag 和此前交付过的 APK；转正沿用该预览版的字节与 `versionCode`。覆盖安装要求包名与签名一致，且 `versionCode` 不低于已安装版本。
- Release 门禁检查 `versionName` 为 `X.Y.Z` 且新于最新正式 tag、对应的 `vX.Y.Z` 尚不存在，以及 `versionCode` 高于全部正式 tag；它不识别未打 tag 的预览版，修订之间的递增须对照上一个已交付 APK 的源码核对。产物身份由 `versionName`、`versionCode`、SourceRef commit 和 APK SHA-256 共同确定。
- 稳定基线是最新正式 annotated tag，该 tag 精确指向稳定 APK 的 SourceRef；无法从源码重新生成的交付身份（交付文件名、`versionName`、`versionCode`、APK 大小与 SHA-256）写入 tag 注释。应用数据的升级起点是稳定基线及其后全部交付过的预览版；预览版不论是否经过专门的真机验收，写下的数据都与正式版同等保证可升级。

## 1. 构建前保护

- [ ] 创建职责单一的本地候选源码 commit；该 commit 是当前 clean HEAD，也是 Release 的完整 40 位 `SourceCommit` / APK `SourceRef`。受保护 Prompt 身份/哈希核对与完整回归由 Release 门禁本身承担。
- [ ] `app/src/main/assets/` 文本使用 LF，HTML 脚本和样式加载顺序正确。
- [ ] API Key、Token、密码、签名凭据、用户数据、本机路径和私密内容未进入源码、夹具、日志或文档。
- [ ] 月牙对话气泡普通及圆形图标、文件选择器、Activity result、受限原生桥和 MediaStore 能力仍存在。

## 2. 原证书 Release

- [ ] `local.properties` 从仓库外引用原签名，签名文件和密码不进入 Git。
- [ ] 按 [Release 门禁](TESTING.md#release)完成构建与核验，构建来源满足[产品边界](ARCHITECTURE.md#9-产品边界)的原包保障。
- [ ] 包名、版本、SDK、v2 与原证书核验通过；证书 SHA-256 以[产品边界](ARCHITECTURE.md#9-产品边界)为准，由 `tools/qa/verify_apk.ps1` 机器核验。
- [ ] APK 内全部 assets 与从候选源码 `SourceRef` 重新生成的打包资源逐字节一致，没有缺失或多余文件；由 [verify_web_assets.ps1](../tools/qa/verify_web_assets.ps1) 从 `git archive` 重建比对（Debug 包也可单独运行），安装的 esbuild 须与该提交锁定版本一致。

## 3. 真机与发布收口

- [ ] Release 使用构建时 clean HEAD；独立 APK 核验使用候选源码。
- [ ] 只提交候选源码，不提交 APK、build、日志、密钥或本地配置。
- [ ] 候选身份记录：文件名、包名、`versionName`、`versionCode`、`SourceRef`、大小、SHA-256、Release 结果、签名方案和证书核验。
- [ ] 覆盖安装不得要求卸载、清数据、降级或换签名。卸载会删除 WebView 本地数据。
- [ ] 预览收口：候选交付后（需要专门真机确认的变化已确认）确认 `main` 已包含候选源码与必要测试修正；不建 tag、不同步公开仓库、不发布 Release。
- [ ] 正式发布（单独授权）：在要转正的预览版的 SourceRef 上创建 annotated `vX.Y.Z` tag，注释写入交付身份；在 [CHANGELOG.md](../CHANGELOG.md) 补上本版本条目，与 Release 说明一致；公开 Release 只上传该预览版交付的那份 APK 字节。该字节已不可得或版本号需要变更时，重新出一个修订候选，真机确认后再转正。
- [ ] 公开发布的 `vX.Y.Z` 源码与 APK 字节对应：在该 tag 的源码上运行 `pwsh -NoProfile -File tools/qa/verify_apk.ps1 -Apk <APK> -SourceRef <tag 指向的完整 commit>`，核对版本、原证书与全部 assets 与该 commit 重建的产物逐字节一致。

## 4. 发布文件命名

交付文件名包含 `versionName` 与修订号，例如 `夜欲-1.0.0-r1-<主题>.apk`；不同字节的包必须使用唯一修订号。公开 Release 附件命名为 `yeyu-<versionName>.apk`，只上传转正的那份预览版字节。稳定交付身份以 tag 注释为准，不靠文件名区分候选、预览与正式版本。
