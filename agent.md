# Facet 项目指南

Facet v0.4 的主线是本地优先、基于 Markdown 的可视化学术演示编辑器。学生决定每页讲什么、用哪些证据以及何时翻页。工具负责排版，帮助学生从整场汇报的视角检查论证。当前开发进度和各阶段验收条件见 [v0.2 重构计划](docs/v0.2-plan.md)。

## 设计约定

- 以独立的 16:9 幻灯片为基本编辑单位。新建、复制、移动、删除和拆页由用户控制。溢出时指出问题，保留原文与页数。不要把旧版按三级标题分帧和自动续页的规则带入新编辑器。
- 默认源文件为 UTF-8 Markdown，资源优先使用相对路径。文件头描述演示文稿，独立的 `---` 行分隔页面，`#` 表示章节，`##` 表示页标题，数学公式采用 LaTeX 语法。代码、公式和指令块内的分隔符属于正文。Beamer 项目由 Markdown 单向导出。
- 画布、大纲、浏览、源码共享同一份内容。保留未编辑的 Markdown 原文、未知扩展和元数据。解析不完整时允许用户查看并修改源码，避免静默丢弃数据。测试覆盖外部文件、跨视图编辑和保存后重开。
- 大纲每页一行，只列页码、章节和标题。支持直接改写、拖动排序和返回画布。不要添加摘要字段、提取面板或缩略图。
- 「复用页面」选择器仅限同一非空课题内的其他有效文稿。手动复制粘贴在同一窗口内可跨课题和未归档文稿，输入框保留原生文本操作。按选择顺序插在当前页后，保留原稿和当前稿元数据。只复制所选页引用的图片，新增资源与正文一起保存、撤销和重做。
- 文稿库第一级是课题（`topic`），课题内按汇报用途（`category`）筛选。默认按汇报日期从早到晚展示课题时间线，未填时用创建时间。没有课题归「未归档」，不要强制归档。汇总 ZIP 按课题、分类、文稿建目录，兼容之前的两层目录。
- 整场汇报按目的归入论文研读、课题讨论和学术报告。六套提纲均以可编辑封面开头，空白演示保留空页。研究提案和组会汇报同属课题讨论，前者服务立项判断，后者服务进展复盘。分类与模板独立，移动文稿时不要改写提纲。
- 优先打磨人工写作和讲述流程。首阶段不依赖 AI 或云服务。模板、图片和公式应能在本机使用。
- 自 v0.2.0-dev.3 起仅维护幻灯片。连续文档编辑器、自动分页和 `.facet` 读写已移除。不得删除或改写用户原件，旧归档需用旧版打开。桌面文件写入复用原子替换、冲突检测与备份机制。

- 浏览视图由 `Sorter.tsx`、`chapters.ts` 管理。整章移动、复制及删除页面要保留其余页的章节归属。大纲继续使用精简文字视图。
- `markdown.ts` 在页首解析可选的 `facet-slide` JSON 注释。备注不得出现在观众画面、缩略图或普通 PDF 中。只有演讲讲义和明确勾选备注的 PPTX 可携带备注。快捷 PDF 保留全部步骤、备用页和原页码。
- `Presentation.tsx` 控制放映、备用页返回、局部放大、激光笔和独立演讲者窗口。`progress.ts` 只在放映时应用逐步显示，保持组件原位。桌面仅允许指定名称的本地空白窗口，保留 IPC 主窗口校验。回归见 `tests/presentation.test.ts`、`tests/e2e/presentation.spec.ts` 和桌面验证脚本。

## v0.3 科研汇报约定

- `results.ts`、`Inspector.tsx`、`Content.tsx` 共用表格与子图规则。按用户选定的 ↑ 或 ↓ 排名，保留原始数据。子图设置使用 `facet-grid`，需检查图像重命名、复制、重开与导出。
- `alignment.ts` 使用物理画布坐标。仅保存位置锁定和图层顺序，拖动参考线、选择框和编辑缩放不得进入输出。
- `ThemeSettings.tsx` 管理全局样式、课题默认和共享 JSON，样式以 `facetStyle` 写入文件头。导入时只接受固定选项。文献由 `bibliography.ts` 和 `Citations.tsx` 管理，仅引用记录写入单页设置。
- `ExportDialog.tsx` 选择范围，`pdf.tsx` 统一离屏渲染、检查、PDF 和讲义。`powerpoint.ts` 延迟加载 PNG 和 PPTX 导出，常规文字、表格和图片需保留为独立对象。原始 Markdown 可继续编辑。新增输出应验证文件实际结构、备用页范围、图片裁剪和备注隔离。
- 回归入口为 `tests/research.test.ts`、`tests/e2e/research.spec.ts` 和 `scripts/desktop-check.mjs`。测试和打包不得提交用户文稿或私人模板。
- 草稿缓存和文稿库可能独立写入失败。启动恢复时不可用旧缓存覆盖更新的库记录。局部导出的自动目录和章节导航只使用导出范围内的页面，手动页码链接保留原目标校验。回归见 `tests/e2e/recovery-export.spec.ts`。

## v0.4 素材复用、批注与导出约定

- `MaterialsDialog.tsx` 和 `materials.ts` 只读取当前非空课题内有效且未删除的文稿。素材派生自正文和每页引用。`inline.ts` 与画布共享行内语法。插入前复核来源，使用 `reuse.ts` 处理同名图片、资源限额和撤销。
- `Workbench.tsx` 与 `find.ts` 使用原始文本区间查找和替换。跳过元数据、代码、公式、链接目标和私有字段。改变页面、组件或图片引用时须拒绝操作，批量替换只记录一次撤销。
- `Reviews.tsx` 把批注保存到 `facet-slide` 的 `comments`，组件通过 `facet-layout` 中的 `anchor` 与批注对应。移动保留锚点，复制单个组件清除锚点，移除后保留历史意见。放映和演示输出均隔离批注，Markdown 与文稿包保留批注。
- `facet-frame` 记录替换前的原图宽高，顺序位于宽度标记后、`facet-crop` 前。验证自动布局、自由定位、裁剪、撤销、重开和导出时的比例。
- `beamer.ts` 与 PowerPoint 共用 `exportGeometry.ts`，只在离屏副本上拆分可编辑对象和背景。普通文本转义，数学命令按白名单导出，复杂内容回退为图像。用 XeLaTeX 禁用 shell escape 编译两次，检查封面、页内导航、三线表、公式、裁剪和备注隔离。
- 回归入口为 `tests/workbench.test.ts`、`tests/e2e/workbench.spec.ts` 和 `scripts/desktop-check.mjs`。浏览器测试在输出目录保存两份可编译样稿 `beamer.zip` 和 `sample.zip`。

## v0.4.1 键盘和 AI 接入

- 左栏键盘事件只绑定到 `Studio.tsx` 的缩略图按钮，调用 `Selection.tsx` 的同一套选页逻辑。保持焦点和滚动位置同步，切页不写入 Markdown 或撤销记录。勿全局拦截方向键。
- `src/cli/` 复用文稿解析、组件语法、模板、公式和桌面图片校验。`scripts/build-cli.mjs` 生成单文件 `skills/facet/scripts/facet.cjs`。更改 CLI 后用 `pnpm build:cli` 刷新开发环境，正常启动与构建会自动生成。
- `Settings.tsx` 在用户请求导出时加载 `aiKit.ts`。工具包只允许包含使用说明、界面配置和独立命令行脚本，勿包含文稿、用户配置和绝对路径。新增编辑操作需保留未知元数据、图片、布局、批注和原文件。测试见 `tests/cli.test.ts`、`tests/e2e/settings.spec.ts`、`tests/e2e/slides.spec.ts`。
- AI 使用示例见 [Facet 工具说明](skills/facet/SKILL.md)。本地命令返回 JSON。静态检查不能替代导出前的版面检查。
- 发布时由 Mac 任务在校验桌面更新文件后调用 `scripts/package-ai.mjs`，生成跨平台的 `Facet-<版本号>-AI.zip`。核对下载包中的三个文件、CLI 版本和实际离线执行结果。

## 启动与构建

在仓库根目录使用 Node.js 24 和 pnpm 11。首次运行执行 `pnpm install`。

| 目的 | 命令 | 说明 |
| --- | --- | --- |
| 浏览器开发 | `pnpm dev` | Vite 固定使用 `http://127.0.0.1:5173`，端口被占用时会退出 |
| 桌面联调 | `FACET_DEV_URL=http://127.0.0.1:5173 pnpm desktop` | 先启动 Vite，再在另一终端执行此命令（macOS/Linux） |
| 验证生产构建 | `pnpm build && pnpm desktop` | 构建包含类型检查。未指定开发地址时，Electron 加载 `dist/index.html` |
| 制作安装包 | `pnpm dist:mac` 或 `pnpm dist:win` | electron-builder 输出到 `release/`。只生成应用目录时执行 `pnpm run pack` |

## 代码入口

| 任务 | 入口与检查点 |
| --- | --- |
| 启动 | `src/main.tsx` 挂载 `src/slides/Studio.tsx`。浏览器与桌面端共用同一入口 |
| 文稿修改 | `src/slides/markdown.ts` 解析原文区间，`useDeck.ts` 管理撤销、重做、当前页与本机草稿。浏览器草稿键为 `facet-slides-v2` |
| 文稿标签 | `sessions.ts` 管理各文稿的视图、页码、历史和恢复记录，`DocumentTabs.tsx` 提供切换、排序和关闭。仅当前文稿可写，切换前等待落库，其他标签按 ID 恢复。外部 Markdown 令牌只在本次会话使用，关闭标签后释放 |
| 复制粘贴 | `CopyMenu.tsx` 与 `Studio.tsx` 共用 `reuse.ts` 的选取和插入逻辑。整页插在当前页后，组件插在选中行后或页尾，复制单列时清除 split。正文和新增图片一起撤销。回归见 `tests/e2e/tabs.spec.ts` |
| 视图与样式 | `src/slides/Studio.tsx` 连接画布、大纲、源码和放映。`Slide.tsx` 以 1200 × 675 为基准，`academic.css` 定义幻灯片样式，`studio.css` 定义编辑器样式 |
| 大纲与复用 | `Outline.tsx` 显示可编辑行。`ReuseDialog.tsx` 管理同课题筛选、预览与多选。`reuse.ts` 校验整批插入、章节和图片路径。`useDeck.ts` 管理图片与页面的一次写入及撤销 |
| 模板和主题 | `src/slides/templates.ts` 提供整场提纲与示例，`catalog.ts` 定义组件、指令和单页版式，`Panels.tsx` 管理选择、个人模板和主题。空白页沿用标题，有正文时在下一页应用版式 |
| 组件分区 | `ComponentShelf.tsx` 供普通插入和「右侧添加」共用。`catalog.ts` 定义分区、搜索别名和用途说明。编辑内容在前，布局在后。分区折叠偏好仅保存在本机，不写入文稿 |
| 组件编辑 | `Inspector.tsx` 将字段写回源文。`Content.tsx` 按允许的 React 元素渲染 Markdown，`symbols.ts` 提供图标和卡片定义。不要直接注入外部 HTML |
| 章节导航 | `Navigation.tsx` 按章节名首次出现的页生成页眉和目录。画布、放映和 PDF 共用页号，缩略图只读。检查章节重排、同名章节和实际 PDF 内链 |
| 图片与文稿库 | `src/slides/assets.ts` 解析图像和单篇 ZIP。`library.ts` 负责 IndexedDB 的文稿和图片、汇总打包与恢复。`ReportLibrary.tsx` 负责课题时间线、分类、检索与回收站。库内副本不保留桌面写入令牌 |
| 多选与自由定位 | `Selection.tsx` 管理页与组件选区、格式刷和组合，`arrange.ts` 计算边界与批量补丁，`Transform.tsx` 拖动预览。默认自动布局，单个组件可切换为相对正文区的绝对坐标。组合编号在同一页内生效，复制组件组合时重新编号 |
| 图片裁剪 | `CropDialog.tsx` 提供预览和比例选择，`assets.ts` 解析单张图片的 `facet-crop` 注释，`Content.tsx` 渲染。原图保留，裁剪不可用于脱敏。批量操作与裁剪测试见 `tests/arrange.test.ts` 和 `tests/e2e/arrange.spec.ts` |
| 组件布局 | `flow.ts` 处理单列、相邻并排、交换和删除。`scale.ts` 解析块尾的 `facet-scale`、`facet-layout` 注释。`Block.tsx` 负责独立宽高、Shift 等比缩放与内容适配。拖动期间预览，松手一次写回。只读视图隐藏手柄与分栏线 |
| 桌面更新 | `electron/updates.cjs` 处理正式版检查、下载和安装，`src/slides/Updates.tsx` 处理提醒及重启前的草稿检查。发布流程与验证见 [桌面发布指南](docs/desktop-updates.md) |
| 文稿库位置 | `Settings.tsx` 展示实际路径、迁移预览和进度。`library.ts` 选择现有 IndexedDB 或桌面文件夹。`electron/library.cjs` 仅接收系统对话框选择的目标，校验成功后切换，原库保留。目录不可用时不要静默回退。回归见 `tests/library-folders.test.ts`、`tests/e2e/settings.spec.ts` 和 `scripts/desktop-check.mjs` |
| 桌面存储 | `electron/slides.cjs` 读写 Markdown，`electron/slide-assets.cjs` 以文稿目录为根读写本地图片。新增 IPC 时同步修改主进程、preload 和 `src/desktop.d.ts` |
| PDF | `src/slides/pdf.tsx` 使用只读幻灯片检查每页溢出，再交给浏览器打印窗口或 Electron 的 `export:pdf` |

文件头识别单行 `title`、`topic`、`category`、`theme`、`author`、`institute` 和 `date`，其他字段按原文保留。分类显示名在本机设置，Markdown 保留稳定的分类键。演示样式参考 `Template/PPT/Template-Update-Beamer/`，默认主题不带校徽，浙大蓝主题按需展示该目录的 `zju.png`。新增扩展时同时检查源码往返、编辑字段、缩放、缩略图、放映和 PDF。

普通页从标题下方开始，封面居中。并排关系由右侧块的 `split` 保存，表示左列占比。调整尺寸、编辑字段、替换图片和交换位置时保留相关布局。卡片用 `symbols.ts` 中的固定色选项，兼容原稿中的十六进制颜色。

图片采用相对路径。PNG、JPEG、WebP 的限制为单张 16 MB、合计 64 MB。保留未解析的引用并提示修复。不要自动下载远程资源、访问上级目录或跟随符号链接。另存为和打包时仅携带已引用资源，不删除磁盘原件，不覆盖同名异图。测试必须覆盖多页复用、目录移动、断链重连和图片解码后的导出。

## 验证改动

- 执行 `pnpm typecheck` 和 `pnpm test`。检查解析、保存、备份和冲突时使用临时文件，避免覆盖本机数据。
- 在另一终端保持 `pnpm dev` 运行后执行 `pnpm test:e2e`。Playwright 默认使用 macOS 的 Google Chrome，其他环境用 `PLAYWRIGHT_CHROMIUM_PATH` 指定浏览器可执行文件。
- `tests/e2e/topics.spec.ts` 覆盖课题、时间线、分类、汇总目录、章节跳转、PDF 链接及组件编辑。`tests/e2e/flow.spec.ts` 覆盖对齐、并排、配色、宽高、正文分段、图片和打印预览。`tests/e2e/shelf.spec.ts` 覆盖分区、搜索、模板入口和窄屏操作。资源变更同时检查 `academic.spec.ts` 和 `library.spec.ts`。新增组件应验证 Markdown 往返、比例、放映和导出。
- `tests/reuse.test.ts` 和 `tests/e2e/reuse.spec.ts` 覆盖大纲改写、拖动排序、课题隔离、跨稿选页、图片去重与避让、即时刷新和写入失败重试。
- 更新功能检查 `tests/updates.test.ts` 和 `tests/e2e/updates.spec.ts`。保持普通退出不触发安装，禁止将令牌或签名证书打入应用。
- 桌面端执行 `pnpm build && node scripts/desktop-check.mjs`，用临时用户目录验证打开、保存、图片重开、汇总包、跨稿复制到新目录、PDF 页数、PNG、PPTX、Beamer、冲突及退出。将 `FACET_EXECUTABLE` 设为本机构建的应用可执行文件绝对路径，可复用同一套测试验证打包结果。`electron/main.cjs` 和 `preload.cjs` 需保留沙箱与上下文隔离。
- 保留用户的 `*.facet` 和 `*.facet.bak`。不要提交 `dist/`、`release/`、`output/` 或 `test-results/` 中的生成物。`build/icon.icns` 与 `build/icon.svg` 是受版本控制的打包资源。
