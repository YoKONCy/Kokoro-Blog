# 山间研究室

首页由署名、工程与创作、研究选读、近期帖文四部分构成。封面将山间书房作为远景，人物留在画面右侧，署名与个人链接占左侧。窄屏把署名移至画面下方。

## 内容与配置

- `src/content/home.json` 的 `scenes` 管理两幅同机位原画。浅色使用 `public/images/study-morning.webp`，深色使用 `public/images/study.webp`。对外分享图沿用夜景，旧版 `kokoro1.webp` 保留。
- `src/content/home.json` 集中管理个人链接、项目与研究。首页和搜索共享这些数据。项目为 Astrmira 的 TriviumDB 与 infOS。标题和源码链接指向仓库，文档单独提供入口。
- `src/assets/pero.svg` 参照 [Astrmira/infOS 官网的探头形象](https://github.com/Astrmira/infOS/blob/main/packages/site/public/art/pero-peek.webp) 绘制 SVG 线稿。两侧作品图形共用主题色与描线方式。
- 研究条目标注预印本和 arXiv 编号。`ResearchFigure.astro` 的图形只解释概念，不代表实验结果。
- `src/content/site.json` 提供站点文案。`about.md` 和 `about.en.md` 保存中英文简介。页头和两种语言的关于页共用 `ProfileAvatar.astro`，头像配置位于 `about.md`，默认照片是 `src/assets/avatar.webp`。
- `src/components/blog/PostArchive.astro` 共用帖文和标签分页，列表标题使用「帖文 / Posts」，首页使用「近期帖文 / Recent Posts」。摘要不参与估算阅读时长。

## 字体与配色

- 标题由本地打包的 Newsreader 和思源宋体简体中文版排印。Allura 用于首页和关于页的英文署名，正文用系统无衬线字体，代码使用等宽字体。
- `global.css` 统一定义色彩、字号基准、留白和焦点。浅色使用暖白、松绿与铜色，深色使用暖炭黑、亚麻白与香槟金。项目与研究图版共用灰绿、灰紫、石墨三组颜色。`public/images/grain.svg` 提供低对比度的纸面颗粒。
- `cover.css` 负责封面和署名，`home.css` 负责三个章节。两个文件只在首页引入。`layout.css` 负责导航、日月开关和页脚。
- 阅读区最大宽度为 730px。长公式、数据表格和代码各自在容器内横向滚动。代码高亮取色于 `prose.css` 中的主题变量，Mermaid 图表在切换主题时按当前颜色重绘。

## 交互与动效

- 首次访问跟随系统主题，手动修改保存在 `theme`。同一浏览器的标签页同步选择，封面与大图预览读取当前主题。
- 工程区展开示例说明记忆写入和查询。研究区通过原生 `details` 切换论文摘要和概念图。
- 页内锚点与返回顶部使用浏览器原生滚动。按 `/` 进入搜索，输入框内保留原有按键行为。
- `ReadingTools.astro` 从文章标题的现有标识生成目录，跟随当前章节，也可复制文章链接。
- 移动端导航和大图预览使用原生对话框，支持 Escape 关闭。
- `transitions.css` 负责首页入场、路由切换与减少动态效果偏好。导航和阅读工具在页面切换前解除全局监听。
