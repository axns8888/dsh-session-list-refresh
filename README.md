# dsh-session-list-refresh

独立的 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 社区插件。其他进程向当前宿主可见的会话目录写入会话后，通过 DSH 原有事件更新会话列表，不需要手动刷新页面。

**当前版本是 `0.1.0-rc.1` 预发布版。** 自动检查和隔离存储复现已验证；DSH Desktop 实际窗口验收尚未完成。兼容声明固定为已检查接口的 DSH `0.2.2-rc.5`，不宣称支持其他版本。

## 安装

在 DSH Desktop 侧栏打开 **插件 → 添加插件**，输入固定版本的发布归档地址：

```text
https://github.com/axns8888/dsh-session-list-refresh/releases/download/v0.1.0-rc.1/dsh-session-list-refresh-0.1.0-rc.1.tgz
```

安装完成后选择 **立即启用**。桌面应用拥有 profile 包管理；不要使用 `dsh plugin --profile desktop`、手改 profile 或直接调用 pnpm 绕过应用管理。

普通 Web profile 可用官方 CLI 安装同一归档：

```sh
dsh plugin --profile web add https://github.com/axns8888/dsh-session-list-refresh/releases/download/v0.1.0-rc.1/dsh-session-list-refresh-0.1.0-rc.1.tgz
```

归档随 GitHub Release 提供 SHA256 清单。不需要本机源码目录，不依赖 Multica runtime，不包含安装脚本、模型配置或凭据。npm registry 发布需要维护者配置发布身份；在 registry 发布完成前，不要使用裸 npm 包名安装。

## 更新与卸载

每个版本使用独立 tag、归档和校验文件。通过压缩包地址安装的第三方插件，DSH 不提供 registry 版本更新列表：按插件页的受支持流程卸载旧版，再安装新版本的固定归档。不要手改已安装的 JS 文件。当前进程未启用 HMR 时，遵循应用给出的重启提示；安装成功和实际激活是两种状态。

在插件页关闭插件会停止自动刷新；卸载会移除插件包及其注册。插件不写会话、模型或凭据文件，因此不需要恢复这些文件。已有对话保持原样。

## 行为

- 注入宿主已有的 `sessionController`，被动读取完整目录。
- 首次读取同步可见条目；之后在每次成功读取完成 2 秒后继续读取，只发布变化的 summary 和已确认删除的条目。
- 保留 DSH 返回的 projection 字段；不创建、不恢复 agent，不复制会话，也不伪造其他进程的运行状态。
- 读取或通知失败保留旧基线，10 秒后重试。日志不包含会话标题、路径或异常详情。
- 卸载时取消读取、清理计时器，迟到结果不再通知。

## 适用范围

这个插件解决的是 **同一宿主可见目录中的外部变更缺少列表事件**。它不会将 Multica 等其他产品的隔离会话目录自动合并进 DSH。第三方插件自有的会话分类字段，以及 DSH 冷会话标题投影缓存，仍由其各自实现负责。

当前实现需要 `sessionController.list` 与 `api-session/added`、`api-session/removed` 事件契约。升级 DSH 后应复核这些边界，再放宽 `engines.dsh`。插件源码与 DSH 安装保持分离。

## 本地开发

需要 Node.js 24 或更新版本、npm。

```sh
npm ci --ignore-scripts
npm run check
npm pack --ignore-scripts
```

`package-lock.json` 固定开发工具版本。源码位于 `src/index.ts`，测试位于 `tests`；构建输出和依赖不进入 Git。发布包包含构建模块、类型与映射、源码、bundle patch 和中英文展示元数据，不包含测试夹具或宿主配置。

Git 源安装由 `prepare` 构建，依赖 DSH 对构建脚本的明确批准。推荐用户安装已构建的 Release 归档。

## 源码维护与镜像

采用一个本地工作副本、两个远端：Gitee 用于日常管理，GitHub 同步相同提交和发行标签。GitHub 镜像保留市场目录关联与 CI；npm 负责版本分发。准确 Gitee 仓库地址和写权限尚未落实，不能把镜像方案说成已完成同步。配置、日常双端推送及 npm 发布认证见 [维护说明](docs/MAINTENANCE.zh-CN.md)。

## 发布流程

1. 修改版本和 `CHANGELOG.md`，执行 `npm ci --ignore-scripts`、`npm run check`。
2. 执行 `npm pack --ignore-scripts` 并审计内容，确认不含 `.local`、真实会话、凭据或宿主配置。
3. 提交源码，创建同版本 tag，发布 GitHub prerelease/release，上传归档和 `SHA256SUMS.txt`。
4. 如维护者已设置 npm 身份，可对同一归档执行 `npm publish <归档> --access public --tag next`。预发布版不占用 `latest`；不要将发布凭据写进仓库。
5. 在目标 DSH 版本的插件页实际安装、启用并验证列表和窗口，再将验收结果写入发行说明。RC 通过现场验收前不标记为稳定版。

CI 在 Windows 和 Ubuntu 上进行类型检查、测试、构建及打包。发布不自动修改任何用户机器。插件保留 `UNLICENSED`，未擅自将原候选代码改为开源许可证。

## 现场验收

在已经安装并激活插件的 DSH 中保持会话列表打开，通过另一受支持进程向同一会话根添加并持久化合成会话，确认列表自动出现新条目；更新或删除合成条目后确认列表相应变化。读取失败时原列表不得清空。关闭插件后自动刷新应停止。不要为测试复制真实隔离会话或中断活动对话。

插件不新增模型工具或提示词，不产生模型请求，也不改变模型上下文或缓存前缀。
