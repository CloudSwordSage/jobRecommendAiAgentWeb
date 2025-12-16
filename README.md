# 岗位推荐 AI Agent Web（jobRecommendAiAgentWeb）

基于 Vue 3 + TypeScript + Vite 的前端项目，用于对接岗位推荐 AI Agent 后端，
提供「用户登录 / 注册 + 多会话聊天 + 岗位推荐工具调用」的一体化 Web 界面。

后端默认运行在 `http://127.0.0.1:8000`，前端通过 REST + SSE 与之交互。

---

## 功能概述

- 用户认证
  - 用户名 + 密码登录（图形验证码校验）
  - 邮箱注册（邮箱验证码 + 图形验证码）
  - 登录状态基于 `access_token` / `refresh_token` + `session_id`
- 安全通信
  - 前端使用 `JSEncrypt` 生成 2048 位 RSA 密钥对
  - 通过 `/api/auth/public_key` 与后端做公钥交换
  - 登录 / 注册等敏感字段在前端用服务器公钥加密后再传输
- 会话管理
  - 左侧会话列表，支持「新建对话」
  - 支持会话列表分页加载与滚动加载（`/api/session/list`）
  - 会话标题可通过接口自动更新（`/api/session/title`）
- 聊天与岗位推荐
  - 中间区域为聊天窗口，支持 Markdown 渲染
  - 集成 `marked` + `katex`，支持公式渲染（`\(...\)` / `\[...\]`）
  - 消息历史支持分页上拉加载（`/api/session/history`）
  - 通过 SSE 流式获取 AI 回复（`/api/session/chat`）
  - 当后端调用工具（如 `job_search_topn`）时，UI 会展示工具调用状态
- 账户管理
  - 用户信息解密后存储在 Pinia `auth` store 中
  - 支持退出登录，清空 token 和用户信息

---

## 技术栈

- 框架与语言
  - `Vue 3`（组合式 API）
  - `TypeScript`
  - `Vite`
- 状态管理与路由
  - `pinia`
  - `vue-router`
- 网络与安全
  - `axios`（REST 请求与拦截器）
  - `fetch + ReadableStream`（SSE 聊天流式输出）
  - `jsencrypt`（RSA 密钥生成与加解密）
- 文本渲染
  - `marked`（Markdown 渲染）
  - `katex`（公式渲染）
- 工具链
  - `eslint` + `@vue/eslint-config-*`
  - `prettier`
  - `vue-tsc` 做类型检查

Node 版本要求见 `package.json` 中 `engines` 字段（`^20.19.0 || >=22.12.0`）。

---

## 目录结构（核心部分）

```text
src/
  main.ts                // 入口，注册 Pinia 与 Router
  App.vue                // 根组件，仅渲染 RouterView
  router/
    index.ts             // 路由配置，登录 / 聊天页，含登录守卫
  views/
    Login.vue            // 登录 / 注册页，验证码 & 密钥交换 & 加密提交
    Chat.vue             // 聊天与会话管理页，SSE + Markdown + KaTeX
  stores/
    auth.ts              // 认证与会话状态（sessionId / token / userInfo / keys）
    counter.ts           // 示例 store（如无使用可忽略）
  utils/
    request.ts           // axios 实例，统一 baseURL、token、sessionId、错误处理
    crypto.ts            // RSA 密钥生成、加解密封装（JSEncrypt）
    uuid.ts              // sessionId 生成工具
```

---

## 本地开发

### 环境要求

- Node `>=20.19.0`（或 `>=22.12.0`）
- npm / pnpm / yarn（示例以 npm 为准）
- 岗位推荐 AI Agent 后端服务，默认地址：`http://127.0.0.1:8000`

### 安装依赖

```bash
npm install
```

### 启动开发服务器

```bash
npm run dev
```

默认使用 Vite 开发服务器（通常为 `http://localhost:5173`），
通过代理 / 直连方式访问后端 `http://127.0.0.1:8000`。

---

## 构建与质量检查

### 生产构建

```bash
npm run build
```

仅构建（不含类型检查）的命令为：

```bash
npm run build-only
```

构建完成后可使用预览服务本地验证：

```bash
npm run preview
```

### 类型检查

```bash
npm run type-check
```

使用 `vue-tsc` 对 `.ts` 和 `.vue` 进行类型检查。

### 代码规范检查与修复

```bash
npm run lint
```

自动修复并使用缓存加速。
格式化代码（基于 Prettier）：

```bash
npm run format
```

---

## 与后端的交互说明（简要）

- 认证相关
  - `GET /api/auth/image_code`：获取图形验证码
  - `GET /api/auth/verify_code`：发送邮箱验证码
  - `POST /api/auth/public_key`：公钥交换
  - `POST /api/auth/login`：登录（前端使用服务器公钥加密）
  - `POST /api/auth/register`：注册（前端使用服务器公钥加密）
  - `GET /api/auth/me`：获取当前用户信息（加密字段由前端用私钥解密）
  - `POST /api/auth/refresh`：使用 `refresh_token` 刷新 `access_token`
- 会话与聊天
  - `GET /api/session/create`：新建会话
  - `GET /api/session/list`：分页获取会话列表
  - `GET /api/session/title`：获取 / 更新会话标题
  - `POST /api/session/preload`：预加载会话上下文
  - `GET /api/session/history`：分页获取会话历史
  - `POST /api/session/chat`（SSE）：发送聊天请求并流式接收回复

> 以上接口路径来自当前前端代码，实际后端实现以后端仓库为准。

---

## 系统流程图（Mermaid）

### 登录 / 注册与密钥交换总体流程

```mermaid
flowchart LR
  subgraph FE[前端]
    LoginView[Login.vue<br/>登录/注册页]
    AuthStore[Pinia auth store<br/>sessionId/keys/token/user]
  end

  subgraph BE[后端 API]
    AuthAPI[/认证服务<br/>/api/auth/*/]
  end

  Browser((浏览器)) -->|访问 /login| LoginView

  LoginView -->|onMounted<br/>initSession| AuthStore
  AuthStore -->|无本地密钥时生成<br/>RSA 密钥对| AuthStore

  LoginView -->|POST /api/auth/public_key<br/>发送前端公钥| AuthAPI
  AuthAPI -->|返回 server_public_key| LoginView
  LoginView -->|保存服务器公钥| AuthStore

  LoginView -->|使用 server_public_key<br/>加密账号/密码/验证码| AuthAPI
  AuthAPI -->|验证通过后返回<br/>access_token + refresh_token| LoginView
  LoginView -->|setTokens 写入 token| AuthStore
  LoginView -->|GET /api/auth/me<br/>解密用户信息| AuthStore
  LoginView -->|"router.push('/chat')"| ChatView[Chat.vue]
```

### 聊天与 SSE 流式响应流程

```mermaid
sequenceDiagram
  autonumber
  participant U as 用户
  participant FE as 前端 Chat.vue
  participant BE as 后端 /api/session/chat

  U->>FE: 输入消息并点击发送
  FE->>FE: push user message 到 messages 列表
  FE->>BE: POST /api/session/chat (SSE)<br/>携带 Authorization + x_session_id

  BE-->>FE: data: {"role":"tool","status":"runnings",...}
  FE->>FE: 显示「正在调用工具: 岗位匹配...」

  BE-->>FE: data: {"role":"assistant","content":"部分回答"}
  FE->>FE: 追加到当前 assistantMessage.content

  BE-->>FE: data: {"role":"tool","status":"success"}
  FE->>FE: 更新为「工具调用完成，正在生成回答...」

  BE-->>FE: data: {"role":"assistant","content":"最终回答"}
  FE->>FE: 完成一条助手消息展示

  BE-->>FE: data: [DONE]
  FE->>FE: 结束读取流，isTyping=false，滚动到底部
```

### 会话与消息历史加载流程

```mermaid
flowchart TD
  ChatView[Chat.vue] -->|onMounted| LoadSessions["loadSessions(reset=true)"]
  LoadSessions -->|GET /api/session/list?page=1| SessionAPI[/会话列表接口/]
  SessionAPI -->|返回 sessions<br/>按 create_time 排序| ChatView

  ChatView -->|点击会话项| SelectSession["selectSession(session_id)"]
  SelectSession -->|设置 currentSessionId<br/>清空 messages| ChatView
  SelectSession --> Preload[POST /api/session/preload]
  Preload --> HistoryAPI[/GET /api/session/history?page_size=20/]
  HistoryAPI -->|返回从旧到新的消息| ChatView
  ChatView -->|渲染 messages<br/>并滚动到底部| ChatView

  ChatView -->|滚动到顶部且 hasMoreMessages| LoadMoreHistory["loadMoreHistory()"]
  LoadMoreHistory -->|带 oldest_id 调用<br/>GET /api/session/history| HistoryAPI
  HistoryAPI -->|返回更早的消息| ChatView
  ChatView -->|在列表前 prepend 消息并保持滚动位置| ChatView
```

---

## 配置与定制

### 修改后端地址

- REST 请求：在 `src/utils/request.ts` 中修改 `baseURL`
- SSE 聊天：在 `src/views/Chat.vue` 中修改

```ts
const url = new URL('http://127.0.0.1:8000/api/session/chat')
```

### 登录 / 注册逻辑

- 入口文件：`src/views/Login.vue`
- 主要逻辑：
  - `authStore.initSession()`：生成 / 恢复 `session_id` 和本地 RSA 密钥对
  - `exchangeKeys()`：与后端交换公钥
  - `handleLogin()` / `handleRegister()`：对请求字段加密并提交
  - `fetchUserInfo()`：登录成功后获取并解密用户信息

### 聊天与会话逻辑

- 入口文件：`src/views/Chat.vue`
- 主要逻辑：
  - `loadSessions()` / `loadHistory()` / `loadMoreHistory()`：会话和消息分页
  - `sendMessage()`：发送消息 + 通过 SSE 流式处理回复
  - `renderMarkdown()`：Markdown + KaTeX 渲染
  - `tool_status`：展示后端工具调用状态（如岗位匹配工具）

---

## 启动顺序建议

1. 启动岗位推荐 AI Agent 后端服务（监听 `http://127.0.0.1:8000`）
2. 在本项目目录执行：

   ```bash
   npm install
   npm run dev
   ```

3. 浏览器访问前端地址（如 `http://localhost:5173`）
4. 注册新用户或使用已有账号登录，开始创建会话并进行岗位推荐聊天

---

## 常见问题

- 登录 / 注册报「加密失败」
  - 检查是否成功与后端完成公钥交换
  - 确认后端 `/api/auth/public_key` 接口正常工作
- 聊天无响应或 SSE 报错
  - 检查浏览器控制台与网络面板
  - 确认后端 `/api/session/chat` 是否支持 SSE 且无跨域问题
- 频繁 401
  - 检查 `refresh_token` 是否还有效
  - 后端 `/api/auth/refresh` 是否正常

---

## 许可证

Apache License 2.0
