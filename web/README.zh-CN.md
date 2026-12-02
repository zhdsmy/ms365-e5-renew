# ms365-e5-renew Web Frontend

[English](README.md) | 简体中文

基于 React 19、TypeScript、Vite、Tailwind CSS 4 与 `@cloudflare/kumo` (2.19.1) 构建的管理前端，由 Go 后端通过 `web/embed.go` 嵌入 `web/dist` 并在 `/` 提供服务。

## 开发模式（内置 Mock API）

```bash
pnpm --dir web install
pnpm --dir web dev
```

`pnpm --dir web dev` 会启动 Vite 开发服务器（默认 `http://127.0.0.1:5173/`）并自动挂载内存 Mock 中间件（`web/mock/server.ts`），直接读取 `../docs/fixtures/*.json` 作为初始数据。

- 界面操作（`立即运行`、`暂停`、`恢复`）会在内存中真实更新账号状态，并在数秒后模拟完成一轮调用。
- Mock 默认校验令牌为 `dev-token`（可通过环境变量 `MOCK_TOKEN` 覆盖）。
- 界面支持四种语言（`en`、`zh-CN`、`zh-TW`、`ja`），首次访问跟随浏览器语言（未匹配时回退为 `en`），手动切换后写入 `localStorage` 键 `ms365_e5_renew_locale`。

## Mock 开关

开发模式下提供三种控制方式：

1. **页面右上角 Mock 开关弹窗**（仅 `import.meta.env.DEV` 可见，生产构建自动剔除）：
   - `强制认证（401）`：要求所有 `/api/*`（除 `/api/health`）携带 `Authorization: Bearer dev-token`，便于测试登录页与退出登录。
   - `空账号列表`：让 `GET /api/overview` 返回空 `accounts` 数组，测试首次引导页面。
   - `模拟接口报错（500）`：让数据与动作接口返回 500，测试首次加载错误态与后台刷新失败时的非阻塞提示。
   - `慢响应（+1.2s）`：为所有 `/api/*` 响应增加 1.2 秒延迟，测试加载态与骨架屏。
   - `重置数据`：将内存状态恢复到 `docs/fixtures` 初始快照。
2. **启动环境变量**：
   ```bash
   MOCK_UNAUTHORIZED=1 pnpm --dir web dev
   MOCK_EMPTY=1 pnpm --dir web dev
   MOCK_ERROR=1 pnpm --dir web dev
   MOCK_SLOW=1 pnpm --dir web dev
   ```
3. **开发控制接口**：`GET /__mock/config`、`POST /__mock/config`、`POST /__mock/reset`。

## 校验、测试与构建

```bash
# 类型检查 + 契约/单元测试
pnpm --dir web check

# 生产构建（输出至 web/dist，自动保留 web/dist/.gitkeep）
pnpm --dir web build

# 使用 playwright-core 运行端到端检查并生成多视口/明暗色截图拼图
pnpm --dir web screenshots -- --out /path/to/output

# 基于已构建的 web/dist 重新生成 README 截图至 docs/screenshots/<locale>/
# （默认生成 en 与 zh-CN；可通过 --locales en,zh-CN,zh-TW,ja 或 --locales all 指定其他语言）
pnpm --dir web readme-shots
# 或在 web/ 目录下运行：npm run readme-shots

# 改了图标设计后，重新生成 web/public 下的 favicon、apple-touch-icon 与 PWA 图标（产物入库）
node web/scripts/icons.mjs
```

Docker / 后端发布流程运行 `pnpm --dir web install --frozen-lockfile && pnpm --dir web build`。产物使用 `base: './'` 与 Hash 路由，可部署在任意路径前缀下且无任何跨源资源请求。
