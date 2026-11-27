# Gitee 主仓库、GitHub 镜像与 npm 发布

只维护一个本地 Git 工作副本。Gitee 是日常开发主仓库，GitHub 保存相同提交与发行标签，供 DSH 公共市场目录发现和 GitHub Actions 验证。不要在两边独立修改同一分支，也不要用 `git push --mirror` 或 force 覆盖远端。

## 初始化两个远端

先在 Gitee 创建空仓库（不要初始化 README、许可证或 `.gitignore`），确认自己的准确仓库地址。公开查询 `https://gitee.com/sdtckj/dsh-session-list-refresh` 曾返回 404，不能因此假定它已经存在或当前身份拥有写权限。

本插件现有 `origin` 指向 GitHub。首次配置时保留它，再添加主仓库：

```powershell
git remote -v
git remote add gitee <Gitee空仓库的准确Git地址>
```

日常从主仓库读取：

```powershell
git fetch gitee
git pull --ff-only gitee main
```

同一批本地提交按顺序推送：

```powershell
git push gitee main
if ($LASTEXITCODE -ne 0) { throw 'Gitee 推送失败，未继续同步 GitHub；先处理认证或分支差异' }
git push origin main
if ($LASTEXITCODE -ne 0) { throw 'Gitee 已成功，GitHub 尚未同步；解决问题后仅重试 GitHub' }
```

每个发行标签显式同步，不覆盖已有 tag：

```powershell
git push gitee refs/tags/v0.1.0-rc.1
if ($LASTEXITCODE -ne 0) { throw 'Gitee 标签未同步' }
git push origin refs/tags/v0.1.0-rc.1
```

从 GitHub 新克隆的副本起初没有 Gitee 内容时，直接向空 Gitee 推送当前完整 main 历史；不要先执行一次合并无关历史的 pull。GitHub 已有同名发行 tag 时，先 `git fetch origin tag v0.1.0-rc.1`，核对 tag 对应提交后再推到 Gitee。

两个远端的推送没有跨站事务。一个成功另一个失败时如实保留部分成功，修复后只重试失败端，不强推、不回滚已经公开的历史。仓库地址不代表两套代码；两个远端应指向相同提交。

## npm 与市场

npm 发布使用锁定、已测试的归档，不依赖从 GitHub 或 Gitee 下载源码。版本号是 npm 的发布身份，同版本不能作为日常更新反复覆盖。

```powershell
npm whoami --registry=https://registry.npmjs.org
npm publish dsh-session-list-refresh-0.1.0-rc.1.tgz --access public --tag next --registry=https://registry.npmjs.org
```

当前已核实 npm 账号 `axns8888` 登录有效；首次真实发布返回 E403，原因是需要发布用 2FA 或具备相应发布权限且允许 bypass 2FA 的 granular access token。登录身份与发布认证是两个步骤。维护者应在自己的终端完成 npm 提示的双因素认证；不要把 OTP 或 token 发进聊天、提交到仓库或写进脚本。若当前非交互环境无法完成，可直接在本机终端运行上述发布命令并处理 npm 提示。

发布后读取精确版本并确认 tarball 下载，不能只凭 `npm publish` 的成功提示：

```powershell
npm view dsh-session-list-refresh@0.1.0-rc.1 version dist.tarball dist.integrity --registry=https://registry.npmjs.org --json
```

RC 使用 `next`，不为方便上架将未完成桌面验收的版本伪装成稳定版。npm 发布后可以在 DSH 内置“添加插件”中使用精确包名；公共市场搜索需要另外收录。

当前安装的 dshmarket 使用 awesome-dsh-plugin 审核目录：条目必须是 GitHub 仓库链接，npm 的 `repository` 必须指向所收录仓库才能自动关联。因此 npm 包保留 GitHub 镜像的 repository 字段；Gitee 作为开发主仓库在本说明及未来仓库主页中说明。若改为完全仅 Gitee，则仍可 npm 分发和内置添加插件，但不满足该公共市场当前收录规则。

收录还要求 GitHub 仓库创建满一天，并通过代码和描述审核；npm 发布不会自动上架。按要求先完成 npm 发布与下载验证，再提交目录 PR。不得因 GitHub 镜像存在就误报 Gitee 已同步、npm 已发布或窗口已验收。

规则来源：https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/blob/main/contributing.md
