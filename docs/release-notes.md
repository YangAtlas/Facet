# Facet v0.3.0 · 科研汇报

## 从实验数据到组会演示

- 对比图支持 2 至 6 幅子图，拖动交换、字母编号、统一裁剪、边框和总图注。
- 三线表支持粘贴 Excel 区域和简单 LaTeX 表格。为指标选择 ↑ 或 ↓ 后，自动标出最优和次优结果。
- 新增本机 BibTeX 文献库、页脚引用和参考文献页生成。
- 全局样式支持字体、字号、间距、页眉页脚。可分享主题 JSON，或为课题设置新稿默认主题。
- 自由布局支持吸附、参考线、等间距提示、对齐、分布、统一尺寸、图层、位置锁定和画布缩放。

## 检查与导出

选择全部页、正式页、当前页或多选页面。导出前可定位缺图、无效公式、溢出、重叠、小字号、缺标题和失效页内链接。

- **可编辑 PPTX**　标题、常规正文、表格和图片可编辑。公式、复杂图形与装饰保留在静态背景中。换电脑后请复核字体和换行。演讲备注默认关闭。
- **高清 PNG**　每页 2400 × 1350，多页导出 ZIP。
- **PDF 与讲义**　快捷 PDF 保留备用页，不带备注。演讲讲义附上演讲备注。

Markdown 和项目包仍保存备注和原始图片。请按接收者选择合适的格式。

## 从旧版升级

v0.1 系列用户需先手动安装带更新功能的版本。v0.2 起使用 Markdown，无法打开旧的 .facet 归档。请保留旧文件及备份，需要编辑时请使用 [v0.1.3](https://github.com/YangAtlas/Facet/releases/tag/v0.1.3)。

## 选择安装包

| 系统 | 下载 |
| --- | --- |
| Windows 10 / 11 x64 | [安装版](https://github.com/YangAtlas/Facet/releases/download/v0.3.0/Facet-0.3.0-win-x64-setup.exe) · [便携版](https://github.com/YangAtlas/Facet/releases/download/v0.3.0/Facet-0.3.0-win-x64-portable.exe) |
| Mac · Apple 芯片 | [arm64 DMG](https://github.com/YangAtlas/Facet/releases/download/v0.3.0/Facet-0.3.0-mac-arm64.dmg) |
| Mac · Intel | [x64 DMG](https://github.com/YangAtlas/Facet/releases/download/v0.3.0/Facet-0.3.0-mac-x64.dmg) |

Windows 推荐安装版。当前构建未配置发布者签名，系统可能提示未知发布者。Mac 打开 DMG 后，把 Facet 拖入「应用程序」。ZIP、YML 和 blockmap 文件供桌面更新程序使用。
