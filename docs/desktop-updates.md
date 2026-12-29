# 桌面版更新与发布

## 更新过程

Facet 用 GitHub Releases 分发桌面版。检查时读取 YangAtlas/Facet 的最新正式版，比较当前版本与形如 v0.2.0 的标签。自动检查只在已打包的应用中运行，启动 10 秒后检查一次，随后每 6 小时一次。检查失败不打断写作，底栏「版本更新」可手动重试。

用户点「更新并重启」后，主进程通过 [electron-updater](https://www.electron.build/docs/features/auto-update/) 获取当前平台清单。清单必须对应刚才提示的版本，更新包需要通过校验。下载期间可以推迟安装。本机库写入失败时暂停重启，普通退出时不安装。草稿保存不会覆盖外部 Markdown 文件。

| 平台 | 安装路径 |
| --- | --- |
| Windows x64 NSIS 安装版 | 用 latest.yml 选择 setup.exe，完成校验后安装并重启 |
| macOS 开发者签名版 | latest-mac.yml 包含两个架构的 ZIP，交由系统验证签名并替换 |
| 未签名或临时签名的 Mac 版、Windows 便携版 | 提醒后前往本仓库的 Releases 手动安装 |
| 浏览器版 | 不启动桌面更新服务 |

[Electron 要求 macOS 应用签名](https://www.electronjs.org/docs/latest/api/auto-updater#macos)。未签名版本升级至签名版本，首次需要手动安装。已有 v0.1 系列没有更新入口，也需要手动升级。

## 发布操作

1. 修改 package.json 版本和 docs/release-notes.md。运行 pnpm test、pnpm test:e2e、pnpm build 和 node scripts/desktop-check.mjs。
2. 手动运行 GitHub Actions 的 Build and release 可以仅构建并保留安装包。普通分支推送不会发布版本。
3. 发布时推送与包版本一致的标签，例如 `v0.2.0`。也可以将 main 的同一提交推送至 `release/v0.2.0` 分支。分支方式会在构建和校验全部成功后创建标签，已有标签不会被改写。两种方式任选其一。带预发布后缀的版本会标为预发布，不向正式版用户推送。
4. Windows 和 macOS 两个任务分别生成安装包。Mac 的两个架构合并构建，避免相互覆盖清单。`scripts/check-release.mjs` 验证文件名、版本、字节数、SHA-512 和分块映射。Mac 任务随后调用 `scripts/package-ai.mjs`，生成跨平台的 `Facet-<版本号>-AI.zip`，在临时目录检查命令行版本、新建和检查文稿。该 ZIP 独立发布，不写入桌面更新清单。两个任务通过后，工作流发布安装包、AI 工具包和更新所需文件。
5. 使用上一版安装程序和临时草稿验收提醒、推迟安装、更新重启、图片恢复及版本号。保留旧包供手动回退，避免用不同文件替换同一标签的发布内容。

## 签名配置

在 GitHub Actions 的仓库 Secrets 中配置，证书用 Base64 编码的 PKCS#12 文件。不要把证书、密码和令牌提交到仓库或放入客户端。

- macOS 使用 MAC_CSC_LINK、MAC_CSC_KEY_PASSWORD。公证使用 APPLE_ID、APPLE_APP_SPECIFIC_PASSWORD、APPLE_TEAM_ID。保持同一签名团队和应用标识 studio.facet.desktop。
- Windows 使用 WIN_CSC_LINK、WIN_CSC_KEY_PASSWORD。正式发布建议配置稳定的发布者签名。
- 没有证书时可构建未签名测试包。更新清单的文件校验不能代替操作系统的发布者签名验证。
