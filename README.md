# dsh-session-list-refresh

独立的 DeepSeek Harness 社区插件。其他进程向当前宿主可见目录写入会话后，通过宿主原有事件更新列表；本版本按持久化修订重新计算变化的冷会话摘要，避免只转发陈旧缓存。

**当前版本：`0.1.0`。** 支持接口限定为 DSH `0.2.2-rc.5`。自动测试与隔离真实宿主/客户端测试不等于 Electron 实际窗口验收；安装、激活和窗口效果分别记录。

## 使用指南与窗口验收

- [其他 PC 快速安装、升级与配置](docs/MULTI-PC-USAGE.zh-CN.md)：含可复制核验命令、自测步骤及项目分组恢复方法。
- [0.1.0 最终窗口验收](docs/FINAL-WINDOW-ACCEPTANCE.zh-CN.md)：2026-11-27 正式 npm 源安装后，外部连续追加 A/B，实际窗口自动更新时间和排序，用户已确认效果。
- [窗口变化对照 HTML](docs/FINAL-WINDOW-COMPARISON.zh-CN.html)：与 `docs/images/` 一起下载后在浏览器打开，查看三阶段裁剪证据。仓库网页可直接阅读上面的 Markdown 验收记录。

## 安装

在 DSH Desktop 侧栏打开 **插件 → 添加插件**。npm 精确版本经发布记录核验可下载后，优先输入：

```text
dsh-session-list-refresh@0.1.0
```

也可使用对应 GitHub Release 中受测预构建归档的固定地址：

```text
https://github.com/axns8888/dsh-session-list-refresh/releases/download/v0.1.0/dsh-session-list-refresh-0.1.0.tgz
```

安装后选择 **立即启用**，核对实际版本及启用状态；应用要求重启时保留活动任务并按提示处理。Electron 独占 desktop profile 包管理，不使用 CLI、手改 profile 或直接 pnpm 绕过。无需用户从源码构建。

普通 Web profile 可用官方 CLI：

```sh
dsh plugin --profile web add dsh-session-list-refresh@0.1.0
```

npm 与 GitHub Release 是独立渠道，以各自实际发布/下载结果为准。正式版本通过 npm latest 分发，便于市场普通更新检查发现。归档配套 SHA256 清单，不含模型配置、凭据或安装脚本。不擅自调整 pnpm 发布时间限制。

## 更新、停用与卸载

通过插件页更新到精确版本；若官方管理器提示“该插件已安装。如需升级，请卸载后重新安装”，先官方卸载，再添加 `dsh-session-list-refresh@0.1.0` 并启用。保存任务，通过“应用 → 退出”完全退出并重开；仅关闭到系统托盘不足以完成重启。关闭插件停止轮询，卸载移除包及注册，不修改原有会话。安装成功不代表当前进程已激活；不要手改已安装 JS。

## 行为与边界

- 保留 sessionController 返回的授权可见目录，不复制或合并其他产品隔离会话根。
- 使用公开 sessionPersistence 修订、sessionQuery.inspectSession 与 sessionProjections.snapshot，重新折叠变化的冷会话摘要；同修订复用插件内存结果。
- 实时会话保留宿主结果；需要迁移的会话不读取；不创建或恢复 Agent，不写会话日志，不调用模型。
- 每次成功读取完成 2 秒后继续轮询，仅发布变化 summary、activity 时间和确认删除；失败保留旧目录，10 秒后重试，不把异常当作删除。
- 停用时取消读取并清理计时器，迟到结果不再通知；诊断不输出标题、路径或异常细节。
- 更新后的冷投影与 activity 支持原生客户端时间分组/排序；第三方自定义分类、实时 Agent 的外部修改以及其他 DSH 版本不在保证范围。

## 本地开发与验证

需要 Node.js 24 或更新版本、npm。

```sh
npm ci --ignore-scripts
npm run check
npm pack --ignore-scripts
```

`src/catalog.ts` 实现冷投影刷新，`src/index.ts` 实现轮询/事件。`tests/real-host.mjs` 使用独立外部 writer 与真实 DSH SessionManager；设置 DSH_INSTALL_DIR 并按 [真实链路验证](docs/EXTERNAL-REFRESH-VERIFICATION.zh-CN.md) 准备隔离客户端依赖后运行 `npm run test:host`。该测试不修改实际 profile，不代替窗口验收。

## 维护与发布

Gitee 主仓库：https://gitee.com/sdtckj/dsh-session-list-refresh 。GitHub 镜像：https://github.com/axns8888/dsh-session-list-refresh 。只做普通快进同步，不覆盖远端独有提交。维护契约见 [维护说明](docs/MAINTENANCE.zh-CN.md)。

变更版本及中文更新记录后执行检查、真实宿主验证、预构建打包和白名单/哈希审计；同一归档用于 npm latest 与 GitHub Release。核验 npm 精确版本、dist-tags、下载 integrity 和 SHA256。安装、启用、窗口验收分别实测；版本发布与测试、安装、运行时激活及实际窗口验收分别记账，未测项不记通过。
