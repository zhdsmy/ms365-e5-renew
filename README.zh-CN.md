# ms365-e5-renew

[![CI](https://github.com/zhdsmy/ms365-e5-renew/actions/workflows/ci.yml/badge.svg)](https://github.com/zhdsmy/ms365-e5-renew/actions/workflows/ci.yml)

[English](README.md) | 简体中文

按随机间隔调用 Microsoft Graph，保持 Microsoft 365 E5 开发者租户活跃。采用单个静态编译的 Go 二进制文件并内嵌 Web 状态页，用于替代闭源 .NET 应用 `Microsoft365_E5_Renew_X`。

HTTP API 契约见 [docs/api.md](docs/api.md)，前端开发说明见 [web/README.zh-CN.md](web/README.zh-CN.md)。

## 界面截图

以下截图均基于内置 Mock 测试数据生成（不含任何真实租户、账号或令牌），可在 `web/` 目录运行 `npm run readme-shots` 重新生成。

| 概览（浅色） | 概览（深色） |
|---|---|
| ![概览浅色模式](docs/screenshots/zh-CN/overview.png) | ![概览深色模式](docs/screenshots/zh-CN/overview-dark.png) |

| 账号详情 | 设置（推送通知） |
|---|---|
| ![账号详情](docs/screenshots/zh-CN/account.png) | ![设置弹窗](docs/screenshots/zh-CN/settings.png) |

| 添加账号向导 | 移动端概览（390 px） |
|---|---|
| ![添加账号向导](docs/screenshots/zh-CN/add-account.png) | <p align="center"><img src="docs/screenshots/zh-CN/overview-mobile.png" alt="移动端概览" width="240" /></p> |

## Web 界面

- **多语言**：界面支持 English（`en`）、简体中文（`zh-CN`）、繁體中文（`zh-TW`）和日本語（`ja`）。首次访问自动跟随浏览器语言（未匹配时默认回退到 English）；可在顶栏或登录页的外观菜单旁切换语言，手动选择会保存在浏览器中。推送通知的文案语言在全局推送设置里单独配置。
- **主题与 PWA**：支持浅色、深色及跟随系统主题，适配桌面端与移动端布局，并支持安装为 PWA（`web/public/manifest.webmanifest`）。
- **版本信息与外链**：顶栏版本徽章显示 `v<version>`（构建时写入提交号后显示为 `v<version> · <commit>` 并链接到 GitHub 对应提交），旁边提供 GitHub 仓库按钮；主界面与登录页底部均带有版权页脚。

## 快速开始

### Docker Compose（推荐）

1. 复制示例编排文件，并在同目录创建 `.env` 文件（切勿提交 `.env`）：

   ```sh
   cp compose.example.yaml compose.yaml
   printf 'ADMIN_TOKEN=%s\nENCRYPTION_KEY=%s\n' "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" > .env
   chmod 600 .env
   ```

2. 启动服务：

   ```sh
   docker compose up -d
   ```

3. 打开 Web 界面并使用 `ADMIN_TOKEN` 登录。还没有账号时，概览页会自动引导添加第一个账号，无需登录服务器修改配置。

镜像内置 `/config/config.yaml`，从环境变量读取 `ADMIN_TOKEN` 和 `ENCRYPTION_KEY`，在容器内监听 `0.0.0.0:8080` 并将数据保存在 `/data`。`compose.example.yaml` 默认启用只读根文件系统、为 `/data` 挂载命名卷且不映射宿主机端口；可将容器接入共享 Docker 网络后置于 HTTPS 反向代理之后，或取消注释仅映射 `127.0.0.1:8080:8080`。如需调整其他参数，可参考 [config.example.yaml](config.example.yaml) 编写 `config.yaml` 并挂载覆盖 `/config/config.yaml`。

如需从源码自行构建镜像，可取消注释 [compose.example.yaml](compose.example.yaml) 中的 `build:` 配置。[Dockerfile](Dockerfile) 支持构建参数 `VERSION`（默认 `dev`）与 `COMMIT`（短提交哈希，例如 `git rev-parse --short HEAD`），构建后会写入二进制并在界面版本徽章中展示。从源码构建默认使用示例端点清单，如需使用自己的清单，见[端点清单](#端点清单)。

请将 `ENCRYPTION_KEY` 与数据库一同备份（见[数据与备份](#数据与备份)）。丢失该密钥后无法解密已保存的账号凭据，服务也会拒绝启动，直到恢复原密钥或移走旧数据库后重新添加账号。

### 本地编译运行

```sh
# 先构建前端（见 web/README.zh-CN.md），再编译 Go 二进制：
CGO_ENABLED=0 go build -trimpath \
  -ldflags "-s -w -X main.version=$(git describe --tags --always | sed 's/^v//') -X main.commit=$(git rev-parse --short HEAD)" \
  -o bin/ms365-e5-renew ./cmd/ms365-e5-renew

cp config.example.yaml config.yaml   # 填写 admin_token 和 encryption_key
./bin/ms365-e5-renew run -c config.yaml
```

这样构建出来的版本使用示例端点清单，如需使用自己的清单，见[端点清单](#端点清单)。`-ldflags` 为可选项：省略时 `version` 默认为 `dev`、`commit` 为空。若尚未构建前端，访问 `/` 会返回纯文本 `frontend not built`，`/api/*` 接口仍可正常使用。

## 配置

完整配置项见 [config.example.yaml](config.example.yaml)。YAML 标量值中的 `${ENV_VAR}` 占位符会从环境变量展开（注释行会被忽略）。

| 配置项 | 默认值 | 说明 |
|---|---|---|
| `listen` | `127.0.0.1:8080` | HTTP 监听地址。监听非回环地址时必须设置 `admin_token`。 |
| `admin_token` | `""` | `/api/*` 的 Bearer 访问令牌（`GET /api/health` 除外），使用常量时间比较。 |
| `encryption_key` | 必填 | 至少 32 个字符，用于加密保存在数据库中的密码和客户端密钥。 |
| `timezone` | `$TZ`，否则 `UTC` | IANA 时区，用于 `today` / `yesterday` 按自然日翻日。会自动去掉 `TZ` 开头的 `:`，无效 `TZ` 会告警并回退到 `UTC`；YAML 中填写无效 `timezone` 会直接报错拒绝启动。 |
| `database` | `ms365-e5-renew.db`（Docker 内为 `/data/ms365-e5-renew.db`） | SQLite 数据库路径，保存账号、调度状态、暂停计时器、轮次历史、每日计数和推送设置。启动时检查可写性；容器内 `WORKDIR` 为 `/data`。已取代旧版 `state_file`，配置文件若仍含 `state_file` 会被拒绝。 |
| `interval_min` | `1000s` | 每轮结束后的最短随机等待间隔。 |
| `interval_max` | `2000s` | 每轮结束后的最长随机等待间隔（在 `[interval_min, interval_max)` 内均匀随机）。 |
| `resume_after` | `24h` | 自动暂停后发起一次自动恢复探测的基础等待时间（连续失败按 `resume_after * 2^(n-1)` 退避，上限 7 天）。 |
| `concurrency` | `8` | 单轮内并发请求 Microsoft Graph 的最大数量。 |
| `notify.bark_url` | `""` | 可选的 Bark 推送地址（`https://api.day.app/<key>`），仅作初始值，详见下文。 |

配置文件中不再填写账号；包含 `accounts` 字段的配置在启动时会被拒绝。

推送通知在 Web 界面中管理：点击顶栏**设置**（齿轮图标）可配置全局渠道、事件开关与推送语言（`en`、`zh-CN`、`zh-TW`、`ja`）；在每个账号的详情页可选择**跟随全局**（`inherit`）、**关闭**（`off`）或**自定义**（`custom`，单独配置该账号的渠道和事件开关）。仅支持 Bark 与 Telegram，不提供 Webhook 渠道。每个渠道均独立保存、独立启停、独立测试；发送测试直接使用表单当前值，不会写入配置。界面保存后设置存储在数据库中，此后会忽略 `config.yaml` 里的 `notify` 配置块。API 永远不会回传已保存的 Bark 地址或 Bot Token，仅返回脱敏提示。

Telegram 推送需要来自 `@BotFather` 的 Bot Token 以及 Chat ID（个人用户 ID、负数群组 ID 或 `@channelname`），使用前需先向 Bot 发送一条消息。若服务器无法直连 `api.telegram.org`（例如中国大陆网络环境），可在可选的 API 地址中填入自建 Bot API 反向代理，或为容器设置 `HTTPS_PROXY`；注意代理服务器会看到 Bot Token。

账号详情页提供可选的 **E5 订阅**卡片，默认关闭。开启后，后端直接复用该账号现有的登录态调用 `GET /v1.0/directory/subscriptions`，展示各订阅的状态、到期日与许可证数量；不额外保存任何凭据或会话，开关状态保存在数据库中。该接口需要 `Directory.Read.All`（下方权限已包含）或 `Organization.Read.All`。使用密码认证的普通成员账号即可读取；如果 Graph 仍返回 403，请为该账号分配「目录读取者（Directory Readers）」角色。卡片同时附带官方 Microsoft 365 开发者订阅页链接，实际续期状态以官方页面为准。

## 账号管理

账号的添加、修改和删除均在 Web 界面完成。点击账号列表上方的**添加账号**（或在尚无账号时的概览页）会进入六步引导向导（`#/add`）：区分下方三个账号、选择 `password` 或 `client_secret` 登录方式（附各自调用的端点数）、准备刷新账号（许可证、首次改密、安全默认值）、注册 Entra ID 应用、授予权限并完成管理员同意、填写表单（内置常见 AADSTS 错误排查）。登录验证失败时会直接提示对应错误码的解决办法。**修改凭据**与**删除**位于账号列表每行的 `⋯` 菜单及账号详情页顶部。

一个 E5 开发者租户涉及三个容易混淆的账号：

- **创建账号**：加入 Microsoft 365 开发者计划时使用的账号，通常是个人 Microsoft 账号（如 Outlook、Hotmail）。用它登录官方开发者订阅页。
- **管理员账号**：租户的全局管理员，形如 `admin@<tenant>.onmicrosoft.com`，用于管理租户与用户。
- **刷新账号**：本服务登录 Microsoft Graph 使用的账号，可以是租户内单独创建的普通成员，无需管理员角色。

密码与客户端密钥的保护机制：

- 保存前会先使用新凭据试登一次；登录失败不会写入数据，并展示对应 AADSTS 错误码。
- 浏览器提交前先用 ECDH P-256 + HKDF-SHA256 + AES-256-GCM 加密凭据，接收端公钥由服务端每次启动时在内存中临时生成，密文与账号名绑定。
- 数据库文件（权限 `0600`）中的凭据使用由 `encryption_key` 派生的密钥以 AES-256-GCM 加密存储，其余字段为明文。
- 接口响应与日志永远不包含明文密钥，登录名也始终脱敏展示。
- 即使在明文 HTTP 下，页面仍会使用内置纯 JavaScript 实现加密凭据，但会提示管理令牌与页面本身未受传输加密保护。生产环境请务必使用 HTTPS。

完整协议细节见 [docs/api.md](docs/api.md) 的 Accounts 章节。

## 数据与备份

所有持久化数据保存在 `database` 指定的单个 SQLite 文件中（权限 `0600`，运行时同目录会伴随 `-wal` 和 `-shm` 文件）。删除账号时会一并删除其历史记录。

历史保留量可在**设置**弹窗（齿轮图标）的**数据保留**标签页调整：每个账号保留的轮次数（10–500，默认 50，供账号页历史和端点统计使用），以及每日计数保留天数（3–365，默认 3，含今天）。调小数值并在保存时会立即清理超出范围的旧记录。

从 0.2.x 升级：Docker 内置配置已切换为 `database`；自备配置文件请将 `state_file` 替换为同目录下的 `database`。首次使用空数据库启动时，服务会在单个事务中自动导入同目录下的 `accounts.json`、`state.json` 和 `notify.json`，并将原文件重命名为 `*.imported`。若导入失败，服务不会启动，数据库与原文件均保持原样。

从 0.3.x 升级：首次启动时会清空已保存轮次的逐条请求结果（其中记录了 Graph 路径），并压缩数据库文件。轮次数和每日计数保留，端点统计重新累计。

运行中备份时，请使用内置 `backup` 子命令将数据库复制到新文件，再将该文件连同 `ENCRYPTION_KEY` 一并拷贝到宿主机之外：

```sh
docker compose exec ms365-e5-renew /ms365-e5-renew backup -c /config/config.yaml /data/backup-2026-12-01.db
docker compose cp ms365-e5-renew:/data/backup-2026-12-01.db .
```

切勿直接拷贝运行中服务的 `.db` 文件。恢复时请先停止服务，将备份文件放回 `database` 路径，并确保旁边没有残留的 `-wal` 或 `-shm` 文件。

## CLI 子命令

- `run -c config.yaml`：启动保活调度器与 HTTP 服务（收到 `SIGINT`/`SIGTERM` 时优雅退出，最多等待 30 秒让进行中的轮次完成；再次收到信号立即退出）。
- `backup -c config.yaml <file>`：将数据库复制到新文件（权限 `0600`）。支持运行中在线备份，不会覆盖已存在的文件。
- `healthcheck [--url http://127.0.0.1:8080/api/health]`：探测 `/api/health` 并返回退出码 `0` 或 `1`（供 distroless 镜像的 `HEALTHCHECK` 使用）。
- `version`：打印构建版本；构建时若设置了 `main.commit`，输出 `<version> (<commit>)`，否则输出 `<version>`。

## Azure 应用注册权限

在 Microsoft Entra ID（Azure AD）中为应用授予以下 Microsoft Graph 权限，并点击**授予管理员同意**（未同意会触发 `AADSTS65001`）。使用 `auth: password`（ROPC）模式时，还需在**身份验证**中开启**允许公共客户端流**（否则报 `AADSTS7000218`），且刷新账号不能启用 MFA（否则报 `AADSTS50076`）。

以下汇总对应发布镜像，镜像内嵌私有端点清单（见[端点清单](#端点清单)）。**添加账号**向导列出的是你所运行版本需要的权限。

<!-- BEGIN:PERMISSIONS -->
- **委托权限（`auth: password`，34 个端点，14 项权限）**：`BookingsAppointment.ReadWrite.All`, `Calendars.Read`, `Contacts.Read`, `Directory.Read.All`, `Files.Read.All`, `Files.ReadWrite.All`, `Group.Read.All`, `Mail.Read`, `MailboxSettings.Read`, `People.Read.All`, `Presence.Read.All`, `Sites.Read.All`, `Tasks.ReadWrite`, `User.Read.All`
- **应用程序权限（`auth: client_secret`，24 个端点，10 项权限）**：`BookingsAppointment.ReadWrite.All`, `Calendars.Read`, `Contacts.Read`, `Directory.Read.All`, `Files.Read.All`, `Files.ReadWrite.All`, `Mail.Read`, `MailboxSettings.Read`, `Sites.Read.All`, `User.Read.All`
<!-- END:PERMISSIONS -->


## 端点清单

每一轮从编译进二进制的端点清单中随机抽取一部分调用。端点路径不公开：轮次结果、端点统计、API 和 Web 界面都只用清单编号和所需权限标识端点（例如 `#07 · Mail.Read`），数据库也只保存这两项。

- 发布镜像内嵌私有清单，清单经过编码，二进制中不会出现明文路径。这只是混淆，不是加密。
- 没有提供私有清单的构建使用 [internal/graph/catalog.example.json](internal/graph/catalog.example.json)，这是一个只有 7 个端点的示例。此时服务启动日志会显示 `catalog=example`，**添加账号**向导也会给出提示。
- 如需使用自己的清单，按示例的格式写一个 JSON 文件，放在仓库之外。每一项包含固定的正整数 `id`、`path`、`method`（`GET` 或 `PUT`）、可选的 `beta` 和 `app_only`，以及所需的 `permission`；至少要有一项是 `app_only`。构建时传入该文件：

  ```sh
  # Docker 镜像：文件作为构建 secret 传入，不会进入任何镜像层。
  docker buildx build --secret id=catalog,src=/path/to/catalog.json \
    --build-arg CATALOG_SHA256="$(sha256sum /path/to/catalog.json | cut -d' ' -f1)" .

  # 本地二进制：internal/graph/catalog.private.bin 已被 git 忽略。
  go run ./cmd/catalogenc < /path/to/catalog.json > internal/graph/catalog.private.bin
  CGO_ENABLED=0 go build -trimpath -tags privatecatalog -o bin/ms365-e5-renew ./cmd/ms365-e5-renew
  ```

  清单文件每次改动后都要更新 `CATALOG_SHA256`：构建 secret 的变化不会让 Docker 构建缓存失效。

## 从 `Microsoft365_E5_Renew_X` 迁移

通过 Web 界面的**添加账号**逐个录入旧版 `EXAccount.csv` 中的账号，确认运行正常后删除明文 CSV 文件。

## 致谢

感谢 `Microsoft365_E5_Renew_X` 的作者 [SundayRX](https://github.com/SundayRX)，本项目正是为替代它而写；也感谢 [hongyonghan](https://github.com/hongyonghan) 制作的 Docker 版本 [Docker_Microsoft365_E5_Renew_X](https://github.com/hongyonghan/Docker_Microsoft365_E5_Renew_X)。ms365-e5-renew 是独立重写的，不包含它们的任何代码。

## 许可证

[MIT](LICENSE)
