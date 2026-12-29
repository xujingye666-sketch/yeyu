# 酒馆服务

夜欲和酒馆一样分两半：**服务**保管数据、替页面联网、送出页面；**页面**只是访客，换地址、换设备打开都是同一份数据。安卓里服务是应用自己（`TavernService.java` 起的几个类），开发与测试时是 Node（`tools/tests/tavern_server.js`），两边实现同一份约定，本页是约定的唯一来源。

## 页面从哪来

手机上页面固定为 `http://127.0.0.1:8000/`，与酒馆默认地址相同。它由 `WebViewClient.shouldInterceptRequest` 直接从安装包应答，不监听 8000：端口被别的程序占着（比如 Termux 里开着酒馆）也不影响，地址不变，卡片存在浏览器里的东西就一直在。这个来源下的请求一律由应用应答，没有的文件是 404；全部 `Cache-Control: no-store`，覆盖安装后就是新版。

送出 `index.html` 时，服务在 `<head>` 开头写入：

```html
<script>window.__tavern={"library":"http://127.0.0.1:41234","relay":["http://127.0.0.1:41235"],"key":"…","seat":"…"}</script>
```

没有这段时（开发与测试），馆藏在页面自己的来源下，联网由浏览器直接发。`key` 每次启动重新生成，`seat` 每次打开页面重新发放。它们写在页面里而不经 `AndroidBridge` 给出，卡片里嵌的外站网页就拿不到。

## 请求规则

服务的实际端口只绑回环地址，系统随机分配。每个请求须同时满足：

- `X-Yeyu-Key` 等于密钥（常量时间比较）；
- `Origin` 是页面的来源；
- `Host` 是服务自己的地址。

不满足一律 403，不说明原因。请求头合计不超过 256 KiB，同名的不重复出现。跨端口请求的预检（`OPTIONS`）只对页面来源放行，允许本页用到的请求头，`Access-Control-Max-Age` 取最大；应答带 `Access-Control-Allow-Origin`、`Access-Control-Allow-Private-Network` 与 `Access-Control-Expose-Headers`。

错误是对应状态码加 `{"error": "<种类>", "message": "<中文说明>"}`。

## 馆藏

数据是九个分组（见[数据模型 §1](DATA_MODEL.md#1-store-与组合数据)）下按键存放的记录。键是字符串；页面侧的数组键写成它的 JSON 文本。值有两种：`json`（UTF-8 的 JSON 文本，服务不解析）和 `blob`（原始字节加 MIME）。记录大小不设上限。

**包**：一段 JSON 头加后面依次排列的字节，读写共用。

```text
4 字节大端：JSON 头的字节数
JSON 头：数组，每项里有 size 的，字节按顺序接在头后面
各项字节
```

**`POST /library/read`** 正文是 JSON 数组，每项是一个读取；应答是包，各项与请求一一对应，全部读自同一时刻：

| 读取 | 应答头里的对应项 |
| --- | --- |
| `{"store","key"}` | `{"kind":"json"\|"blob","mime","size"}`，没有这条记录是 `{"kind":"none"}` |
| `{"store","prefix"}` | `{"rows":[{"key","kind","mime","size"}…]}`，按键的字节序，字节依次排列 |
| `{"store","keys":true}` | `{"keys":["…"]}`，按键的字节序 |
| `{"store","count":true}` | `{"count":n}` |

**`POST /library/commit`** 正文是包，头里每项是一个改动：`{"op":"put","store","key","kind","mime","size"}` 或 `{"op":"delete","store","key"}`，按顺序生效，后面的覆盖前面的。整批要么全部写入并落盘后返回 `200 {}`，要么一条都没写。正文没收完、长度对不上、分组名不认识都算失败。

| 状态 | `error` | 什么时候 |
| --- | --- | --- |
| 400 | `bad` | 包不合格式 |
| 409 | `seat` | 这个页面的席位已经让给别处打开的页面（`X-Yeyu-Seat` 不是当前席位） |
| 507 | `full` | 空间不足 |
| 500 | `io` | 其他读写失败 |

读取不看席位。同一时刻只有一个席位能写，新打开的页面拿到新席位。

## 联网

浏览器不让网页随意读别站的回应，酒馆靠服务器代为联网，这里也一样。[core/tavern.js](../app/src/main/assets/js/core/tavern.js) 把页面的 `fetch` 换成经服务发出的，应用照常写 `fetch(网址)`，卡片脚本在页面上套的拦截也照常生效；卡片框里的 `fetch` 仍是浏览器自己的，和在酒馆里一样受跨域规则约束。页面占着 8000 这个地址却不监听它，用户的模型服务也可能开在这个端口上，所以页面自己地址下应用没有的，再问一次真正监听 8000 的程序；那里没人应答时，结果仍是应用给的 404。存取数据用页面加载时留下的原始 `fetch`，不受任何替换影响。

**`POST /relay`**，正文是要送出的原始字节，`X-Yeyu-Request` 是下面这段 JSON 的 base64url：

```json
{"url":"https://…","method":"POST","headers":[["content-type","application/json"]],"redirect":"follow"}
```

服务照样发出，补上页面的 `User-Agent`，收到对方的响应头就立刻应答 `200`，正文逐段原样送回，来多少送多少，不攒。对方的状态写在 `X-Yeyu-Response`（同样是 base64url 的 JSON）里：

```json
{"status":200,"statusText":"OK","url":"https://…","headers":[["content-type","text/event-stream"]]}
```

- 压缩由服务解开，`content-encoding`、`content-length`、`transfer-encoding` 与 `set-cookie` 不转给页面。
- 一个地址连不上就换下一个，每个地址（含 HTTPS 握手）最多等 20 秒；连上之后不设期限：模型想多久都等。页面取消（连接断开）时立刻断开对方；对方中途断掉时，回给页面的连接也以错误结束，不能像正常写完。
- 请求送出后不自动重发，免得同一条消息让模型写两遍。只有沿用的旧连接已被对方关掉时换新连接再送一次。
- 跟随重定向；换到别的站点时去掉登录信息和各家供应商的密钥头。
- 只接受 `http`、`https`；允许本机与局域网地址，但不连服务自己的端口。
- 连不上时回 502，`error` 为 `dns`、`connect`、`tls`、`timeout` 或 `io`。

浏览器对同一个地址最多同时开六条连接，长回复会占住它们，所以联网与馆藏用不同端口，联网端口有几个就轮着用。
