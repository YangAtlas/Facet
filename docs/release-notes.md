# Facet v0.4.0 · 课题素材库、批注与 Beamer 导出

## 选择安装包

| 系统 | 下载 |
| --- | --- |
| Windows 10 / 11 x64 | [安装版](https://github.com/YangAtlas/Facet/releases/download/v0.4.0/Facet-0.4.0-win-x64-setup.exe) · [便携版](https://github.com/YangAtlas/Facet/releases/download/v0.4.0/Facet-0.4.0-win-x64-portable.exe) |
| Mac · Apple 芯片 | [arm64 DMG](https://github.com/YangAtlas/Facet/releases/download/v0.4.0/Facet-0.4.0-mac-arm64.dmg) |
| Mac · Intel | [x64 DMG](https://github.com/YangAtlas/Facet/releases/download/v0.4.0/Facet-0.4.0-mac-x64.dmg) |

Windows 推荐安装版。Mac 用户请按芯片类型下载 DMG，将 Facet 拖入「应用程序」。发布页中的 ZIP、YML 和 blockmap 文件供桌面更新程序使用。

## 新功能

- **课题素材库**　从同课题文稿自动汇集图片、公式、表格和已引用的文献。在底栏搜索、预览并插入，修改副本不会改动原稿。
- **查找替换**　按 Ctrl / ⌘ + F，在当前页或整份文稿中查找术语、实验名称和指标。可逐项替换或一次全部替换，整批修改可一次撤销。
- **批注**　从底栏给整页留言，或右击组件添加批注。可定位、解决和重新打开意见。移动组件后批注仍跟随原组件。
- **原位替换图片**　保留图框尺寸、位置、裁剪、图注和来源。新图长宽比不同时会留白，也可切换为按新图比例显示。
- **LaTeX Beamer**　在「检查与导出」中选择 Beamer，解压后用 XeLaTeX 编译 `main.tex` 两次。常规文字、表格和常用公式可编辑，复杂内容以图像呈现。

## 修复与改进

- 恢复文稿时保护文稿库中较新的内容，避免旧草稿将其覆盖。
- 局部导出时，章节导航和自动目录仅列出选定页面，保留原页码。
- 改进带百分号、括号的图片路径处理，以及含误差项和单位的表格排名。
- 修复备注和链接中特殊字符引起的解析或导出问题。

## 升级与分享

- 桌面版可通过「版本更新」检查新版本。Windows 便携版和缺少开发者签名的 Mac 版请从本页手动安装。未签名的安装包可能触发系统提示。
- 批注和备注随 Markdown、项目包及文稿库汇总一起分享。批注不会出现在放映、PDF、讲义、PNG、PPTX 和 Beamer 中。建议师生双方都使用 v0.4.0 或更高版本编辑带批注的文稿。
- v0.1 系列需手动升级。如需编辑旧的 `.facet` 文件，请保留原件及 [v0.1.3](https://github.com/YangAtlas/Facet/releases/tag/v0.1.3)。
