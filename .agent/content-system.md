# 内容协作

编辑入口和同步流程见 [编辑指南](../src/content/README.md)。仓库中以 `src/content/` 为内容源。此前依赖 `D1 posts`、`links`、`posts_fts` 或 `site_settings` 的说明仅适用于旧版数据。不要用旧 CRUD 绕过文件版本保护。

- `site.json` 分别维护网站标题后缀、页头与页脚标志、首页署名、简介和限流参数。`about.md` 和 `about.en.md` 分别保存中英文简介、研究方向和爱好。头像和 Steam 地址由 `about.md` 统一提供。`home.json` 保存封面、作品、研究、个人链接和项目协作说明。`links.json` 保存友链。
- `blog/**/*.md` 按文件相对路径确定 slug。`drafts/**/*.md` 始终为草稿，默认不进 Git 和部署包。保留现有 YAML 字段和文档标识。草稿与公开稿件不能共用同一 slug。
- 本地运行 `npm run dev` 后，`scripts/dev-env.mjs` 用 Wrangler 模拟本地绑定，`src/lib/content/disk.ts` 读取文件、校验版本并保存原稿。生产使用 Cloudflare 适配器，`store.ts` 读取打包文档和 D1 变更。
- `model.ts` 负责内容边界、文件解析和序列化。`posts.ts` 负责发布过滤、标签、检索、相邻帖文和编辑。`cloud.ts` 在事务内检查版本并区分生效与待确认的改动。`sync.ts` 比较上次同步记录、工作区和后台版本。
- 开始改稿前，若已配置同步，可先运行 `npm run content:pull`。写完后运行 `npm run content:check`。使用 `npm run content:sync -- --dry-run` 查看方向，`npm run content:sync` 在授权范围内交换改动。冲突按指南合并。提交和发布由站长决定。
- 变更同步逻辑后可用 `npm run content:test` 验证原稿往返、事务、冲突和旧库迁移。测试使用临时文件与独立本地 D1，未接入生产环境。
- `src/lib/markdown.ts` 只在输出页面时渲染并清洗 Markdown。不要把渲染后的 HTML 回写成原稿。
