# 参与贡献

欢迎提交 Issue 和 Pull Request！动手改代码前，请先花两分钟了解项目的基本约定。

## 开发环境

- **Node.js** 22.13 或更高版本、**Python** 3、**JDK** 17 或更高版本（可直接使用 Android Studio 自带的 JDK）、**Android SDK 35**
- 首次克隆后，在项目根目录安装依赖，锁文件变化后重新运行一次：

```bash
npm ci
```

代码结构、数据格式、界面规范与测试说明从[文档导航](docs/README.md)进入。

## 构建

```bash
./gradlew :app:assembleDebug
```

Windows 下为 `.\gradlew.bat :app:assembleDebug`，生成的 APK 位于 `app/build/outputs/apk/debug/app-debug.apk`。Android SDK 从 `ANDROID_SDK_ROOT`、`ANDROID_HOME` 或 `local.properties` 的 `sdk.dir` 查找，用 Android Studio 打开项目会自动生成 `local.properties`。Gradle 的 `buildWebAssets` 任务用锁定版本的 esbuild 生成打包资源，APK 只装这份产物。

要构建自己签名的 Release 版，把以下四项写进被 Git 忽略的 `local.properties`，签名文件放在仓库外，然后运行 `./gradlew :app:assembleRelease`，产物位于 `app/build/outputs/apk/release/app-release.apk`：

```properties
yeyu.signing.storeFile=<签名文件绝对路径>
yeyu.signing.storePassword=<密码>
yeyu.signing.keyAlias=<别名>
yeyu.signing.keyPassword=<密码>
```

自己构建的版本与官方发布版签名不同，Android 不允许互相覆盖安装；换装前要先卸载，而卸载会清空应用内的全部数据。

## 提交前检查

以下检查与 GitHub Actions 的 CI 一致，请确认全部通过：

```bash
npm run lint
npm run typecheck
python tools/qa/check_project.py
python tools/qa/check_assets.py
./gradlew :app:assembleDebug
```

Windows 下最后一步为 `.\gradlew.bat :app:assembleDebug`。完整的测试门禁需在 Windows 下运行，说明见[验证与测试](docs/TESTING.md)。

## 改动边界

- 保持页面地址为 `http://127.0.0.1:8000/`（见[酒馆服务](docs/TAVERN_SERVICE.md)）、包名为 `com.yeyu.app`，并保证覆盖安装后原有数据可用，详见[架构说明 §9 产品边界](docs/ARCHITECTURE.md#9-产品边界)。
- 不要把 API Key、签名密钥、真实用户的角色卡或个人本地路径提交到仓库。
- 提交信息尽量清晰简短；提交 PR 时请按模板说明改动范围和验证方式。

## 许可

向本仓库提交贡献，即表示你同意贡献内容随项目以 [GNU AGPL-3.0](LICENSE) 许可发布。
