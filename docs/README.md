# 文档导航

先按「要做什么」找到入口，再读对应的一两页，不必通读。

## 我想改……

| 目标 | 先读 | 代码从哪进 | 测试域 |
| --- | --- | --- | --- |
| 界面、样式、动效 | [DESIGN.md](../DESIGN.md) | `css/`、`12-motion.js`、`14-modal.js` | `ui` |
| 聊天消息、会话、支线 | [数据模型 §4](DATA_MODEL.md#4-消息会话与派生显示)、[查看位置约定](FRONTEND_MODULES.md#聊天查看位置) | `80`、`81-message-transactions`、`90`、`91` | `messages` |
| 发送、流式、停止、重试 | [架构 §3.2](ARCHITECTURE.md#32-仓储与生成链路) | `82-generation-coordinator` → `81-generation-prompt` → `70` / `72` → `68` | `messages` |
| 接入或调整模型供应商 | [架构 §3.5](ARCHITECTURE.md#35-请求路由) | `06`、`08`（Claude 缓存）、`70`、`05`（设置表单） | `messages` |
| 提示词、预设、世界书 | [数据模型 §2](DATA_MODEL.md#2-主要对象与设置)、[兼容矩阵](COMPATIBILITY_MATRIX.md) | `57`、`58`、`55`、`50` | `prompt` |
| 设置项 | [数据模型 §2.3](DATA_MODEL.md#23-设置与任务路由) | `20` 的字段登记表 | `prompt` |
| 记忆与检索 | [数据模型 §5](DATA_MODEL.md#5-memory-v5) | `21`、`49`、`core/vector-retrieval.js` | `memory` |
| 角色卡导入、立绘 | [数据模型 §8](DATA_MODEL.md#8-导入与未知字段) | `30`、`31`、`45` | `import` |
| 卡片网页、酒馆助手接口、MVU | [兼容矩阵 §3.1](COMPATIBILITY_MATRIX.md#31-iframe-宿主与直绑全局)、[挂载调度](FRONTEND_MODULES.md#消息前端挂载调度) | `73`、`74-host-*`、`52-mvu-*` | `scripts` |
| STScript、快捷回复 | [兼容矩阵](COMPATIBILITY_MATRIX.md) | `48`、`66-stscript-*`、`67` | `scripts` |
| Risu 卡片 | [Risu 参考](RISU_REFERENCE.md) | `32`–`37`、`core/risu-*` | `risu` |
| 存档格式、升级、恢复 | [数据模型](DATA_MODEL.md)（高风险） | `core/repository*.js`、`64` | `storage` |
| 原生壳、权限、文件选择、后台写回复与通知 | [架构 §4–§6](ARCHITECTURE.md#4-webview-创建与恢复)（原生桥边界属高风险） | `MainActivity.java`、`ReplyService.java`、`99-bootstrap.js`、`63-reply-notice.js` | `platform` |

数字是 `app/src/main/assets/js/app/` 下的文件名前缀，全部脚本的职责见[模块索引](FRONTEND_MODULES.md)。

## 全部文档

| 文档 | 回答什么 |
| --- | --- |
| [ARCHITECTURE.md](ARCHITECTURE.md) | 各部分怎么连起来，原生与网页的边界，哪些产品边界不能破 |
| [TAVERN_SERVICE.md](TAVERN_SERVICE.md) | 页面和酒馆服务之间的约定：地址、数据读写、代为联网 |
| [FRONTEND_MODULES.md](FRONTEND_MODULES.md) | 每个脚本归谁管，挂载、搜索、滚动、等待等跨脚本约定 |
| [DATA_MODEL.md](DATA_MODEL.md) | 数据存在哪、怎么保真、怎么升级和恢复 |
| [COMPATIBILITY_MATRIX.md](COMPATIBILITY_MATRIX.md) | 与 SillyTavern、RisuAI 的已知差异 |
| [SILLYTAVERN_REFERENCE.md](SILLYTAVERN_REFERENCE.md)、[RISU_REFERENCE.md](RISU_REFERENCE.md) | 固定的上游版本与复现方法 |
| [DESIGN.md](../DESIGN.md) | 视觉、动效、音效与文案 |
| [TESTING.md](TESTING.md) | 跑什么测试、怎么写测试、按需探针 |
| [CONTRIBUTING.md](../CONTRIBUTING.md) | 开发环境、构建与提交前检查 |
| [VISUAL_ACCEPTANCE.md](VISUAL_ACCEPTANCE.md)、[CHAT_RENDER_MEASUREMENT.md](CHAT_RENDER_MEASUREMENT.md) | 视觉自查的手机参数与截图探针，长聊天性能测量口径 |
| [THIRD_PARTY.md](THIRD_PARTY.md) | 内置第三方库与素材的来源、许可证和升级方法 |
