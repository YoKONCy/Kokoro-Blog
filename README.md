<div align="center">

# Kokoro — 山间研究室

[![Astro](https://img.shields.io/badge/Astro-6.x-BC52EE?logo=astro&logoColor=white)](https://astro.build)
[![Cloudflare](https://img.shields.io/badge/Cloudflare-Workers-F38020?logo=cloudflare&logoColor=white)](https://workers.cloudflare.com)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-4.x-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![Svelte](https://img.shields.io/badge/Svelte-5-FF3E00?logo=svelte&logoColor=white)](https://svelte.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white)](https://typescriptlang.org)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

一款运行在 Cloudflare 边缘网络上的全栈博客系统。
首页展示 Astrmira 的 TriviumDB 与 infOS、研究选读和个人文章。署名、作品和帖文以仓库里的 Markdown 和 JSON 为准，本地后台直接读写同一份文件。

[在线演示](https://youkong.life) · [快速开始](#-快速开始) · [部署指南](#-部署到-cloudflare)

<br/>

[![Deploy to Cloudflare Workers](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/YoKONCy/Kokoro-Blog)

</div>

---

## ✨ 特性

- **🎨 山间研究室** — 晨景和夜景随主题切换，首页以双栏作品、论文图解与文章索引串起内容
- **⚡ 边缘渲染** — 由 Cloudflare Workers 渲染内容并分发静态资源
- **📝 管理后台** — 管理帖文、评论、站点、友链、关于页及首页内容，支持双向同步和确认发布
- **🔍 站内搜索** — 按 `/` 搜索精选研究、项目和已发布的帖文
- **💬 评论系统** — 原生评论模块，支持嵌套回复、IP 限流、审核管理
- **🌐 双语简介** — [中文](https://youkong.life/about?lang=zh) 与 [English](https://youkong.life/about?lang=en) 可分别编辑和分享
- **🚀 一键初始化** — 部署后首次访问自动引导 `/setup` 向导，零命令行建表
- **📱 响应式** — 从移动端到 4K 桌面端完美适配

## 主页内容与素材

- 从 [内容编辑与同步指南](src/content/README.md) 开始。`src/content/blog/` 存放帖文，`about.md` 和 `about.en.md` 分别维护中文和英文简介，站点与友链使用 `site.json` 和 `links.json`。
- 在 `src/content/home.json` 维护项目、预印本和作者链接。搜索与首页共用这份数据。
- `home.json` 中的 `scenes` 记录晨景和夜景的资源地址与替代文本。默认跟随系统配色，手动选择会写入浏览器的 `theme` 偏好。
- `src/assets/pero.svg` 是参照 [Astrmira/infOS 官网素材](https://github.com/Astrmira/infOS/blob/main/packages/site/public/art/pero-peek.webp) 绘制的 Pero 线稿，角色与原画归原作者所有。
- 本地后台保存直接更新文件。线上后台增量暂存于 D1，`npm run content:sync` 同步原稿。本地送出的修改须经站长在 `/admin/content` 确认，命令不会提交 Git 或直接发布。

## 🏗️ 技术栈

| 层级 | 技术 |
|------|------|
| 框架 | [Astro 6](https://astro.build) + 群岛架构 |
| 样式 | [Tailwind CSS 4](https://tailwindcss.com) + 手写 CSS 设计系统 |
| 交互岛屿 | [Svelte 5](https://svelte.dev) |
| 部署平台 | [Cloudflare Workers](https://workers.cloudflare.com) |
| 数据库 | [Cloudflare D1](https://developers.cloudflare.com/d1/) (SQLite at Edge) |
| 对象存储 | [Cloudflare R2](https://developers.cloudflare.com/r2/) |
| Markdown | Unified / Remark / Rehype + highlight.js 客户端高亮 |

## 📂 项目结构

```
├── db/                  # 数据库 Schema（供高级用户手动执行）
├── public/              # 静态资源
├── src/
│   ├── content/         # Markdown 原稿和站点数据
│   ├── components/      # UI / Blog / Layout / Admin 组件
│   ├── layouts/         # 页面布局
│   ├── lib/             # 工具函数、D1 封装、i18n、SEO
│   ├── middleware.ts     # 鉴权 + 初始化检测中间件
│   ├── pages/           # 路由页面
│   └── styles/          # 全局样式 & 设计 Token
├── astro.config.mjs
├── wrangler.jsonc           # Cloudflare 绑定配置（需自行创建，含 database_id）
├── wrangler.example.jsonc   # ↑ 的模板文件
└── package.json
```

## 🚀 快速开始

### 环境要求

- Node.js ≥ 22.12
- npm / pnpm / bun

### 本地开发

```bash
# 克隆仓库
git clone https://github.com/YoKONCy/Kokoro-Blog.git
cd Kokoro-Blog

# 安装依赖
npm install

# 启动开发服务器（含 D1 本地模拟）
npm run dev
```

访问 `http://localhost:4321`，首次启动会自动跳转到 `/setup` 初始化向导。

> **提示**：本地开发无需真实的 `database_id`，Wrangler 会自动创建本地 SQLite 模拟 D1。

## ☁️ 部署到 Cloudflare

已有站点从第 3 步开始。首次搭建自己的博客时，先完成前两步，替换示例站点的内容和资源绑定。

### 1. 创建云端资源

```bash
# 登录 Cloudflare
npx wrangler login

# 创建 D1 数据库
npx wrangler d1 create my-blog-db
# → 记下输出的 database_id

# （可选）创建 R2 存储桶，用于图片上传
npx wrangler r2 bucket create my-blog-uploads
```

### 2. 配置 wrangler.jsonc

```bash
cp wrangler.example.jsonc wrangler.jsonc
```

编辑 `wrangler.jsonc`，填入你的真实信息：

```jsonc
{
  "name": "your-project-name",    // ← 你的项目名
  "d1_databases": [{
    "binding": "DB",
    "database_name": "my-blog-db",           // ← 第 1 步创建的数据库名
    "database_id": "xxxxxxxx-xxxx-xxxx-xxxx" // ← 第 1 步输出的 ID
  }]
}
```

> **注意**：`database_id` 不是敏感信息，可以安全地提交到 Git。

### 3. 部署

确认当前 Cloudflare 账户拥有配置中的 Worker 和 D1 数据库。若同时管理多个账户，在当前终端设置 `CLOUDFLARE_ACCOUNT_ID`。构建后让 Wrangler 读取 Astro 生成的部署配置。

```bash
npm run build
npx wrangler deploy --keep-vars
```

### 4. 初始化

首次部署后，在 `/setup` 设置网站名称及独立的管理员密码。使用已初始化的数据库时跳过此步。
线上后台与本机原稿的双向同步按[内容编辑与同步指南](src/content/README.md)配置。同步、Git 提交和线上部署各自独立。

管理后台入口：`https://你的域名/admin/login`

## 🔧 配置说明

| 配置项 | 位置 | 说明 |
|--------|------|------|
| 站点名称 / Logo | `src/content/site.json` 或 `/admin/settings` | `site.title` 用作页面标题后缀，`site.logo_text` 用于页头，`footer.motto_zh` 和 `footer.motto_en` 用于双语页脚 |
| 管理员密码 | `/setup` 初始化时设定 | 密码验证数据仅保存在 D1 |
| 首页插画 | `src/content/home.json` | 浅色和深色分别配置，默认使用夜景作为分享图 |
| 研究与项目 | `src/content/home.json` | 编辑公开资料、论文、代码仓库，首页与搜索共用 |
| 首页文案 | `src/content/site.json` | 后台站点设置和源码共用 `hero.title` 和 `hero.description` |
| 阅读排版 | `src/styles/prose.css` | 正文、公式、表格、代码与图表 |
| 语言包 | `src/lib/i18n/locales/` | 新增语言文件并注册即可 |
| 数据库 Schema | `db/schema.sql` | 高级用户可手动执行 |

## 📜 License

[MIT](LICENSE) — 自由使用，随心改造。

---

<div align="center">

以 ♥ 构建，运行于 Cloudflare 边缘网络

</div>
