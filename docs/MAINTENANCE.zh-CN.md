# 发布与维护

Gitee 主仓库：https://gitee.com/sdtckj/dsh-session-list-refresh.git 。GitHub 镜像：https://github.com/axns8888/dsh-session-list-refresh.git 。一个本地工作副本，普通快进同步 main 与版本 tag，不强推、不覆盖历史。

## 版本与渠道

用户要求取消预发布流程。默认无 rc/beta/alpha 后缀的正式 SemVer，npm 使用 latest，GitHub Release 不标记 prerelease。旧 RC 是历史记录，不覆盖。市场普通插件更新读取 latest，不要只发布 next。正式版号不代表测试通过；自动测试、宿主集成、安装、激活和实际窗口验收分别报告。

## 发布

运行 npm run check 与隔离真实宿主测试，生成单一受测归档并审计文件白名单、SHA256、integrity。manifest 和 lock 版本一致。归档不含真实会话、凭据、profile、node_modules 或测试 fixture。

以已授权账号发布同一归档：npm publish dsh-session-list-refresh-0.1.0.tgz --access public --tag latest --registry https://registry.npmjs.org/ 。发布前核验精确版本未占用，发布后读取版本、latest 与下载包哈希。EOTP 要用户在自己终端完成认证，提供真实绝对路径的完整 PowerShell 命令，不索要验证码，不降低 2FA。

## 安装和测试

DSH Desktop 通过应用的“插件 → 添加插件”安装精确 npm 版本或已校验 Release 归档；不手改 profile，不直接 pnpm 或 CLI 绕过 Electron 管理。查看安装版本、启用和重启提示，未激活不能记效果通过。正常 Windows UIA 工具可用于窗口操作；保护策略拒绝时停止，不调试注入或读取会话认证。用专用合成会话验证外部写入后时间分组/排序，不改用户原有会话。
