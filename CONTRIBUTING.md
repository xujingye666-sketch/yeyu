# 参与贡献

欢迎提交 Issue 和 Pull Request！动手改代码前，请先花两分钟了解项目的基本约定。

## 开发环境

- **Node.js** 22.13 或更高版本、**Python** 3、**JDK** 17 或更高版本（可直接使用 Android Studio 自带的 JDK）、**Android SDK 35**
- 首次克隆后，在项目根目录安装依赖：

```bash
npm ci
```

## 提交前检查

以下检查与 GitHub Actions 的 CI 一致，请确认全部通过：

```bash
npm run lint
npm run typecheck
python tools/qa/check_project.py
python tools/qa/check_assets.py
./gradlew :app:assembleDebug
```

Windows 下最后一步为 `.\gradlew.bat :app:assembleDebug`。完整的测试门禁需在 Windows 下运行，说明见[发布检查清单](docs/RELEASE_CHECKLIST.md)。

## 改动边界

- 保持应用从 `file:///android_asset/index.html` 加载、包名为 `com.yeyu.app`，并保证覆盖安装后原有数据可用，详见[架构说明 §9 产品边界](docs/ARCHITECTURE.md#9-产品边界)。
- 不要把 API Key、签名密钥、真实用户的角色卡或个人本地路径提交到仓库。
- 提交信息尽量清晰简短；提交 PR 时请按模板说明改动范围和验证方式。

## 许可

向本仓库提交贡献，即表示你同意贡献内容随项目以 [GNU AGPL-3.0](LICENSE) 许可发布。
