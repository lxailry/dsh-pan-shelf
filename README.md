# 网盘片库 · PanShelf（DSH 插件）

扫描夸克网盘里的动漫、电影和剧集，生成一份只读片库，并运行一个可搜索的本地资源目录站。

- DeepSeek Harness 插件（Host 工具 + 设置页 UI + 本地站）
- 零运行时依赖（只用 Node 内置模块）
- 实测：DSH `0.2.2-rc.1` / Windows / Node 24
- 仓库：<https://github.com/lxailry/dsh-pan-shelf>

## 它做什么

1. 从夸克网盘根目录（`fid=0`）递归遍历所有文件夹，收集视频文件（mp4 / mkv / webm / mov / avi / ts / flv 等）。
2. 把视频按「网盘一级目录 + 二级文件夹」聚成条目，统计视频数、总容量、更新时间、最高画质。
3. 自动分成 **动漫 / 电影 / 剧集 / 其他** 四类（启发式，见下）。
4. 跑一个只读本地站（默认 `http://127.0.0.1:8791/`）：搜索、分类筛选、排序、点开看文件清单、复制文件名。
5. 在 DSH 设置页增加「网盘片库」一栏：站点状态、片库统计、立即扫描、启停站点、改设置。
6. 对话里通过 `pan_shelf` 工具扫描 / 查询 / 启停站点。

## 安装

### 1. 准备夸克 Cookie

浏览器登录 <https://pan.quark.cn> 后，F12 → Network → 任意请求 → Request Headers → 复制整行 `Cookie`，保存到文本文件（例如 `D:\CineVault\quark-cookie.txt`）。

> Cookie 是敏感信息：不要提交到仓库，也不要发给别人。插件只在本机服务端读取它。

### 2. 安装插件

在 DSH 插件管理器里安装这个仓库；或者用 CLI：

```powershell
dsh plugin --profile <profile> add github:lxailry/dsh-pan-shelf
```

安装后把 `dsh-pan-shelf` 加进 profile 的 `dsh.profile.bundles`（插件管理器的 install_bundle 会自动做），然后重载 / 重启 DSH。

本机（Desktop profile）的实测做法：把插件目录链接到 `$DSH_HOME/profiles/desktop/node_modules/dsh-pan-shelf`，在 `$DSH_HOME/profiles/desktop/package.json` 的 `dsh.profile.bundles` 末尾加上 `dsh-pan-shelf`，HMR 直接加载生效。

### 3. 改 Cookie 路径并扫描

1. 打开 DSH 设置 → **网盘片库**。
2. 在「设置」里把「夸克 Cookie 文件」改成你的 Cookie 文件路径，保存。
3. 点「立即扫描」（约 20–60 秒，视网盘大小）。
4. 点「打开资源站」，或直接访问 <http://127.0.0.1:8791/>。

也可以在对话里调用 `pan_shelf` 工具：

| action | 参数 | 说明 |
|---|---|---|
| `status` | — | 站点状态、片库统计、错误 |
| `scan` | `wait`（默认 true） | 重新扫描夸克网盘；完成后写入 `catalog.json` |
| `site` | `state`: `start` / `stop` | 启动或停止本地站 |
| `query` | `query`、`category`、`limit` | 按片名 / 文件夹 / 文件名搜索（最多 50 条） |
| `config` | `cookiePath`、`sitePort`、`siteHost`、`autoStart` | 查看或修改设置 |
| `open` | — | 返回本地站 / 局域网地址 |

## 设置

保存在 `dataDir/settings.json`，可以在设置页或 `pan_shelf config` 里改：

| 字段 | 默认值 | 说明 |
|---|---|---|
| `cookiePath` | `$DSH_HOME/pan-shelf/quark-cookie.txt` | 夸克 Cookie 文本文件 |
| `dataDir` | `$DSH_HOME/pan-shelf` | `catalog.json` / `settings.json` / `status.json` 所在目录（仅 profile 配置） |
| `sitePort` | `8791` | 本地站端口（1024–65535） |
| `siteHost` | `127.0.0.1` | `0.0.0.0` = 同局域网可访问（显式开启），默认只给本机 |
| `autoStart` | `true` | 插件加载时自动启动本地站 |

## 本地站 API

独立小服务（`src/site.js` + `site/` 前端），只读：

- `GET /` — 页面
- `GET /app.js`、`GET /style.css`、`GET /favicon.svg`
- `GET /api/catalog` — 片库 JSON（只有标题、分类、路径、文件名、大小、时间）
- `GET /api/status` — 统计

不暴露 Cookie、不返回下载地址或播放地址。

DSH 设置页经同源路由调用 Host：

- `GET /api/pan-shelf/status`
- `POST /api/pan-shelf/scan`
- `POST /api/pan-shelf/site` `{"action":"start"|"stop"}`
- `GET` / `POST /api/pan-shelf/settings`
- `POST /api/pan-shelf/client-ready`

## 分类规则（启发式）

- **动漫**：片名/文件名含 动漫 / 动画 / 番 / OVA / 剧场版，或命中的作品名（我推的孩子、刀剑神域、排球少年…），或 `[VCB-Studio]` 等字幕组特征。
- **剧集**：季 / 集 / `SxxExx` / `Season` 等，或文件名大多数是集号。
- **电影**：单文件、电影 / REMUX / 蓝光 / 原盘特征，或兜底。
- **其他**：手机备份、夸克快传的哈希目录等。

分类只是方便浏览的标签，不保证百分百准确。

## 隐私与边界

- Cookie 只在 Host 端读取，不写进 `catalog.json`，也不出现在网页和工具返回里。
- 本地站默认只绑定 `127.0.0.1`；`0.0.0.0` 需要手动选择，设置页会给出提示并显示局域网地址。
- 站点只读：只有目录信息，不提供播放、下载、转存。
- 扫描只发只读的列目录请求（夸克 `file/sort`），不会删除 / 移动网盘文件。

## 数据与文件

运行数据在 `$DSH_HOME/pan-shelf/`：

- `catalog.json` — 片库（分组、文件元数据、统计）
- `settings.json` — 设置
- `status.json` — 诊断状态（pluginLoaded、站点运行、扫描进度等）

插件源码：

- `index.js` — Host 入口：工具 `pan_shelf`、`/api/pan-shelf/*` 路由、站点生命周期
- `client.js` — DSH 设置页 UI（`settings.section` 槽位）
- `src/quark.js` — 夸克网盘只读 API 客户端
- `src/scanner.js` — 递归遍历 + 分组 + 分类
- `src/store.js` — `catalog.json` / `settings.json` / `status.json`
- `src/site.js` — 本地站 HTTP 服务
- `site/` — 本地站前端（无框架，无外部 CDN）

## 开发 / 自测

```powershell
node scripts/smoke.mjs
```

冒烟会起临时站点（端口 8795 / 8796）、检查静态资源与 `/api/catalog`、验证 `pan_shelf` 工具的 query/status 分支，然后清理。

本机实测（2026-12-27）：夸克网盘 398 个文件夹 / 3271 个文件 / 1107 个视频 / 1.29 TB，4 并发扫描约 19 秒；本地站 37 个条目、分类 动漫 20 / 电影 4 / 剧集 6 / 其他 7。

## 已知限制

- 只支持夸克网盘（用 Cookie）；其他网盘没有实现。
- 只索引视频文件；图片、音频、游戏等多半不展示。
- 分类是启发式；不会抓海报 / 评分 / 简介。
- 不提供在线播放 / 下载（播放/下载请用影仓 CINEVAULT）。
- Cookie 过期不会自动刷新，重新扫码后覆盖 Cookie 文件即可。

## License

MIT
