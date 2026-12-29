# Facet v0.4.1 · 键盘切页与离线 AI 工具包

## 下载

| 系统 | 下载 |
| --- | --- |
| Windows 10 / 11 x64 | [安装版](https://github.com/YangAtlas/Facet/releases/download/v0.4.1/Facet-0.4.1-win-x64-setup.exe) · [便携版](https://github.com/YangAtlas/Facet/releases/download/v0.4.1/Facet-0.4.1-win-x64-portable.exe) |
| Mac · Apple 芯片 | [arm64 DMG](https://github.com/YangAtlas/Facet/releases/download/v0.4.1/Facet-0.4.1-mac-arm64.dmg) |
| Mac · Intel | [x64 DMG](https://github.com/YangAtlas/Facet/releases/download/v0.4.1/Facet-0.4.1-mac-x64.dmg) |
| 跨平台 AI 工具包 | [Facet-0.4.1-AI.zip](https://github.com/YangAtlas/Facet/releases/download/v0.4.1/Facet-0.4.1-AI.zip) |

Windows 推荐安装版。Mac 用户请按芯片类型下载 DMG，将 Facet 拖入「应用程序」。Mac 的两个架构 ZIP、YML 和 blockmap 文件供桌面更新程序使用。

## 用方向键切换幻灯片

修复了点击左侧缩略图后，上下方向键无法切换页面的问题。按 ↑ 或 ↓ 切换相邻页，Shift 配合方向键可连续选页，Home 和 End 跳到首尾页。缩略图列表自动滚动，文稿页序保持不变。编辑文字和微调自由定位组件仍使用原有快捷键。

## 用 AI 直接处理 Markdown 文稿

下载上方 AI 工具包，或在 Facet 的「设置」中选择「导出 AI 工具包」。它可以独立运行，需 Node.js 20 或更高版本。支持根据六套模板新建文稿、查看大纲和组件、修改指定页面、添加批注、检查公式和图片，以及打包带图项目。

- **Codex**　解压后将整个 `facet` 文件夹放到 `~/.codex/skills/`，重启 Codex，在新对话中附上 Markdown 文稿。
- **其他 AI 或命令行**　解压后阅读 `facet/SKILL.md`。在解压目录运行 `node facet/scripts/facet.cjs --help` 查看命令。

可以这样试用。

> 用 Facet 检查这份组会文稿的公式和图片，给第 3 页加一条批注，提醒我补充实验条件。另存为修订稿。

工具包不包含个人文稿。请使用外部 Markdown 文件，修改结果另存为新文件。打包文稿时保留原图、批注与备注。排版溢出请在 Facet 的「检查与导出」中确认。

## 版本更新

桌面版可通过「版本更新」检查新版本。Windows 便携版和缺少开发者签名的 Mac 版请手动下载安装。未签名的安装包可能触发系统提示。
