# 博客内容编辑与同步

这里放站长维护的原稿。在项目根目录运行 `npm run dev`，本地后台保存会直接改这里的文件。Agent 可以直接编辑，刷新后台就能读到更新。第一次使用本地后台需要在 `/setup` 初始化本地账户。

| 内容 | 文件 | 后台入口 |
| --- | --- | --- |
| 帖文、正文、日期、标签、摘要、封面地址 | `blog/年份/短名.md` | `/admin/posts` |
| 草稿 | `drafts/年份/短名.md` | `/admin/posts` |
| 中文简介、研究与爱好、共用头像和 Steam 个人主页 | `about.md` | `/admin/about` |
| 英文简介、研究与爱好、英文官网和学术主页 | `about.en.md` | `/admin/about` |
| 站名、Logo 文字、首页署名和简介、页脚、评论频率限制 | `site.json` | `/admin/settings` |
| 个人链接、英文签名、封面、作品、项目协作说明和论文 | `home.json` | `/admin/home` |
| 友链、头像地址和排序 | `links.json` | `/admin/links` |
| 线上修改、确认和撤回 | `.content-sync/` 在项目根目录保存本机状态 | `/admin/content` |

## 编辑关于页

访问 `/about` 时按浏览器语言偏好选择中英文，未匹配到支持的语言时使用英文。分享中文版用 `/about?lang=zh`，英文版用 `/about?lang=en`。链接里的语言优先，未知语言参数使用英文。其他页面不受影响。

- 两份原稿分别维护标题 `title` 和 Markdown 正文。修改一种语言后，另一种语言保留原文。翻译需要在对应原稿中编辑。
- 两份文件头的 `role` 和 `description` 分别用于身份和分享摘要。中文版省略这两项时沿用首页身份和站点简介。英文版的 `institute` 和 `society` 可以覆盖默认官网与学术主页。
- `research` 是按顺序排列的研究方向列表，后台每行一项。`hobbies` 保存一句爱好描述，页面自动添加引号。任一项留空就会隐藏对应段落。
- 两种语言共用 `about.md` 里的头像和 `steam` 地址。要隐藏 Steam 链接，在后台清空地址或删除对应字段。
- 两种语言可以在后台分别预览，一次保存。双向同步按文件比较冲突。

## 网站标题和署名

`site.json` 中的 `site.title` 是网页标题后缀和 RSS 频道名称。首页标题按「首页 | 个人博客」的格式生成。`site.logo_text` 控制页头左上角文字，`hero.title` 控制首页大字署名。

页脚左侧的两行题句分别来自 `footer.motto_zh` 和 `footer.motto_en`，当前页面的语言排在上方。`footer.text` 仅控制版权文字。这些字段均可在 `/admin/settings` 修改。

## 新写或修改一篇帖文

两篇示例保存在 [examples/blog/2026](../../examples/blog/2026/)，不会参与构建、同步或公开展示。要参考它们写新帖，请复制到 `src/content/drafts/` 再编辑。

例如新建 `src/content/drafts/2026/vector-notes.md`。文件名和目录使用小写英文字母、数字和连字符。路径决定网址。下面是一份最小原稿。

```md
---
title: 向量检索笔记
description: 记录一次索引实验
pubDate: 2026-12-20
tags: [检索, 数据库]
draft: true
---

这里写 Markdown 正文。
```

- `drafts/` 里的文件始终视为草稿，默认不进 Git 和部署包。双向同步会在本机和后台之间交换这些草稿。需要只保存在个人电脑的笔记，请放在内容目录之外。
- 要发布这篇稿件，把它移到 `blog/2026/vector-notes.md`，将 `draft` 改为 `false`，或者在后台切换状态再保存。网址为 `/blog/2026/vector-notes`。保留已有 `id`。改名会改变网址，已有评论和阅读数以原路径为键。
- `pubDate` 支持日期或 ISO 时间。`updatedDate`、`heroImage` 可选。标题、正文及文件头中的其他元数据会一起保留。避免把私密内容放在文件头。
- 修改前后可运行 `npm run content:check` 校验本地文档，运行 `npm run content:test` 验证内容读写和同步逻辑。`npm run build` 会先执行内容校验。
- 页头和关于页共用 `about.md` 里的 `avatar` 和 `showAvatar`。留空使用 `src/assets/avatar.webp`，也可以填 `/images/me.webp` 或 HTTPS 网址。关闭显示后页头恢复人物线稿。
- `home.json` 中的 `projects`、`studies`、`story.steps` 按数组顺序展示。`key` 选择 `trivium` 或 `infos` 图形，`figure` 选择 `disk`、`steps` 或 `layers`。可以用后台表单改字段，用 JSON 原稿增删或重新排序。图片文件本身随源码或原有图床管理，同步只传地址。
- 所有内容文件使用 UTF-8。不要把账号密码、令牌或私人备注写入内容文件。评论、会话、访问统计和管理密码留在 D1。

## 一次性配置线上同步

本地读写不需要同步密钥。部署本版 Worker 后，在 Cloudflare 的机密变量中设置 `BLOG_CONTENT_TOKEN`，使用独立的随机密钥，至少 32 个 ASCII 字符。在项目根目录新建已忽略的 `.env.local`，填写同一个密钥和自己站点的 HTTPS 地址。不要把真实值放入仓库或聊天。

```dotenv
BLOG_CONTENT_URL=https://你的站点域名
BLOG_CONTENT_TOKEN=在本机填写与Worker一致的随机密钥
```

只对受信任的自有站点运行同步。同步密钥可读取草稿、上传待确认修改，不能登录后台或批准发布。不要将它设为 `PUBLIC_` 变量。需要停用时在 Worker 移除密钥。

## 日常交给 Agent

```bash
# 只列差异，不发送修改
npm run content:sync -- --dry-run

# 同时取回后台改动并提交本地差异到待确认区
npm run content:sync

# 只取回改动
npm run content:pull
```

建议开始编辑前先拉取，修改后运行一次双向同步。同步不会执行 Git 提交、推送或 Cloudflare 部署。线上后台直接保存的内容即时生效。命令送出的文件只进入待确认区，站长登录 `/admin/content` 核对整批原稿及删除项后，可以应用或撤回。应用后，草稿仍只对管理员可见。

Cloudflare 的部署包只读。后台增量以文件为单位保存在 D1 的 `content_documents`，重新部署同一份源码时会保留后台编辑。发布包含这些改动的新源码后，相同内容自动合并。直接部署仓库中的新版原稿本身也会更新网站。

## 冲突与迁移

- 同步使用每个文件上一次成功同步的指纹。首次连接按部署时的文件比较，缺少的历史文件会先取回。两个不同文件的变更可以同时交换。
- 对同一文件的并发修改会中止整次同步。两份原稿分别保存在 `.content-sync/conflicts/` 当次目录的 `local/` 和 `remote/`，文件缺失表示该端删除。人工合并到 `src/content/` 后运行 `npm run content:sync -- --resolved=about.md`。有多个冲突时重复传入 `--resolved=相对路径`。远端又有改动时会重新提示。
- 如果新部署和后台都改过同一文件，优先提供新部署的源码。站长可在「内容同步」保留源码或把冲突副本转为待确认内容。处理冲突时会先归档旧副本。
- 文件写入前的副本位于 `.content-sync/backups/`。请保护此目录和本地草稿，按需要清理备份。
- 旧站升级时先运行 `npm run content:legacy`。此命令将旧版帖文、草稿、友链和允许导出的站点与关于页字段另存至 `.content-sync/legacy/`，不会覆盖当前原稿。对照合并后再同步。默认兼容源码里没有的旧版帖文，友链文件为空时可沿用旧表。全部迁入源码并部署后，可把 Worker 变量 `BLOG_SOURCE_ONLY` 设为 `1`，避免已迁移的旧记录在文件删除后重新出现。
