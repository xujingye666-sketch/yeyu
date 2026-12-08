# 安全说明

## 官方安装包验真

官方发布的 APK 都使用同一份签名证书，可以直接覆盖安装并保留本地数据：

- **包名**：`com.yeyu.app`
- **签名证书 SHA-256**：`626d882b93d4a37ac03ecce4c177cd8321a83f6856969718c808e8faabf07bc5`

请仅从 [GitHub Releases](https://github.com/xujingye666-sketch/yeyu/releases) 下载官方安装包。发布页会列出每个 APK 的 SHA-256，下载后可以核对：

- Windows：`certutil -hashfile yeyu-<版本号>.apk SHA256`
- macOS / Linux：`shasum -a 256 yeyu-<版本号>.apk`

如果装有 Android SDK，还可以用 `apksigner verify --print-certs yeyu-<版本号>.apk` 查看签名证书，与上面的指纹比对。开发者可以在对应 tag 的源码上运行 `tools/qa/verify_apk.ps1`，核对安装包的版本、签名证书及内置资源与源码是否一致。

## 漏洞反馈

如果发现安全漏洞（例如卡片脚本越权、本地数据泄露、原生接口被滥用等），请**不要**在公开 Issue 中披露细节，而是发邮件至 xujingye666@gmail.com，说明复现方式和影响范围，我们会尽快确认并修复。
