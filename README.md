# Git4VSC

Git4VSC 是一个面向 Visual Studio Code 的本地 Git 工作流扩展。它将提交、分支、Commit Log、Push 预览和逐文件冲突处理集中到稳定的工具窗口中，同时继续使用 VS Code 原生编辑器、Diff 和 Merge Editor。

项目调用本机 Git CLI；仓库状态、提交图和主要界面由 TypeScript 与 React 实现。产品结构和交互参考了 JetBrains Git4Idea 与 IntelliJ Platform VCS Log 的公开行为，但不复制其代码、图标或专有素材。

> 当前版本：`1.0.4`。冲突处理支持保存并自动打开下一项，所有文件解决后可从 Git Merge 完成当前操作。

## 功能预览

### Commit Log、Diff 与 Git Blame

![Git4VSC Commit Log、Diff 与 Git Blame](apps/vscode-extension/media/overview.png)

### 从 Annotate with Git Blame 到 Commit

![从 Git Blame 查看代码历史并完成提交](apps/vscode-extension/media/commit-workflow.gif)

### AI Commit Message 设置

![Git4VSC AI Commit Message 设置](apps/vscode-extension/media/ai-settings.png)

## 核心功能

### Commit 与 Push

- 在左侧 Commit 工具窗口中按文件选择本次提交内容，并可直接检查 Diff、回滚或提交。
- 支持完整的仓库级 Changelists：创建、编辑、删除、设为活动清单，并在清单间移动选中文件；状态保存在当前工作区，不改写 Git index。
- 文件列表的行选择与提交勾选相互独立，支持 Ctrl/Cmd 多选和 Shift 连选；右键与拖拽操作作用于高亮行。
- 双击文件查看 Diff；右键执行 Commit File、Move to Another Changelist、Rollback、Delete、Jump to Source、Add to VCS 或 Add to Ignore。
- 提交信息区域可拖动调整高度，支持 **Commit** 和 **Commit and Push**。
- Push 前预览待推送提交和文件；文件可按目录分组、展开并打开 Diff。
- 支持修改远程目标分支，以及普通 Push 和基于 `--force-with-lease` 的 Force Push；受保护分支会禁用 Force Push。
- 非快进 Push 被拒绝时，可选择 Merge 或 Rebase 更新，成功后自动重试一次 Push。

### Commit Log 与历史操作

- 拓扑提交图、虚拟滚动和分页加载，支持普通分叉、Merge 与多父提交。
- 默认聚焦当前分支，保留上次选择、筛选条件和视图状态，避免重复打开时重新跳动。
- 持久化缓存当前 HEAD 的首页日志，打开时先恢复缓存，再在后台静默校验。启动时仅预热优先加载的仓库。
- Text or hash 支持普通文本、Hash、正则、大小写匹配和最近搜索。
- 支持 Branch、User、Date、Paths 组合筛选；Paths 使用扩展内的目录/文件选择窗口。
- Author、Date、Hash 列可独立显示或隐藏，列宽可调整；窗口变化时 Commit 列自动适配剩余空间，时间支持相对格式。
- 提交详情支持目录分组或平铺，并可隐藏详情区。
- Commit 级操作包括创建分支/Tag、Checkout、Cherry-Pick、Revert 和 Reset。
- 文件级操作包括 Diff、本地比较、打开仓库版本、选择性 Revert/Cherry-Pick、创建 Patch、Get from Revision 和按路径筛选历史。

### 分支、远程与仓库状态

- 自动发现工作区根目录及最多三层子目录中的 Git 仓库，并在 Commit 工具窗口中切换当前仓库。
- Activity Bar 角标显示当前仓库尚未提交的文件数量，悬浮时同时显示工作区内所有已管理仓库的汇总数量。
- 管理本地/远程分支、收藏分支、Tracking、Tag 和 Remote。
- 支持 Checkout、Checkout and Update、Checkout and Rebase、Merge、Rebase、Pull 和 Push。
- Worktrees 面板支持创建、打开、锁定/解锁、Prune 和删除链接工作树；删除会同时移除物理目录和 Git Worktree 元数据，但保留分支。
- 本地修改阻塞 Update/Checkout 时提供 Smart Operation：临时 Stash、完成操作并恢复修改；恢复冲突继续进入逐文件解决流程。
- 支持创建和管理 Git Stash，包括 Apply、Pop、恢复暂存状态、Drop、查看文件和从 Stash 创建分支。
- Commit 标题、分支列表与状态栏显示 ahead/behind 数量；有更新或待推送提交时使用方向和颜色提示。
- 状态栏的分支区域打开仓库与分支操作菜单，旁边的 Commit Log 图标单独切换日志。
- 长时间操作在不改变文件列表布局的位置显示进度，完成后给出简短结果通知。

### 冲突解决

- Merge、Rebase、Cherry-Pick 或 Revert 发生冲突后，显示持续存在的逐文件冲突列表。
- 每个文件以 **Current｜Result｜Incoming** 三列打开 VS Code Merge Editor，也可直接接受 Current 或 Incoming。
- 支持保存并暂存当前结果、关闭合并标签并打开下一项。最后一个文件解决后，面板保留完成入口。

### Git Blame

- 在编辑器行号区域右键选择 **Annotate with Git Blame**，再次执行即可关闭。
- 在行号右侧紧凑显示提交日期和作者，未提交的新行保持空白。
- 不同时间的提交使用不同背景色；悬浮可查看完整信息，并将该提交定位到 Commit Log。

### AI Commit Message

- 可连接用户自己的 OpenAI-compatible API，加载或填写模型。
- 根据本次勾选文件的实际变更上下文生成提交信息，并支持再次点击停止生成。
- 可以配置输出语言和额外指令；未配置时点击灰色 AI 图标会直接打开 AI 设置。
- API Key 保存在 VS Code SecretStorage 中。只有主动生成时才会发送选中变更上下文，不会自动上传整个仓库。

## 当前范围

| 工作流 | 状态 | 当前范围 |
| --- | --- | --- |
| Commit / Commit and Push | 可用 | 支持按文件提交；部分提交入口计划放入 Diff 交互 |
| Push Preview | 可用 | 提交和文件预览、目录分组、目标分支编辑、受保护分支和 Force Push 确认 |
| Update / Pull / Push | 可用 | Merge/Rebase、Smart Update 和 Push Rejected 恢复重试 |
| 分支、Tag 与 Remote | 可用 | 常用创建、切换、比较、合并、Rebase、Tracking 和删除操作 |
| Worktree | 可用 | 列表、创建、打开、锁定/解锁、删除和 Prune |
| Commit Log | 可用 | 图谱、持久化首页缓存与预热、组合筛选、可选列、详情和常用操作 |
| 文件历史 | 可用 | 编辑器右键打开 File History，并使用 rename follow 跟踪重命名前后的提交 |
| Merge 冲突 | 可用 | 逐文件处理并使用 VS Code Merge Editor |
| Git Blame | 可用 | 时间着色、Hover 详情和定位对应 Commit Log |
| AI Commit Message | 可选 | 使用用户配置的 OpenAI-compatible 服务 |
| Git Stash | 可用 | 创建、Apply/Pop、Reinstate Index、Drop、查看文件、从 Stash 建分支 |
| Changelists | 可用 | 仓库级持久化、活动清单、创建/编辑/删除、文件移动和按清单提交选择 |
| 按代码块部分提交 | 暂不暴露入口 | hunk patch 基础能力保留，Commit 文件树继续保持整文件层级 |
| Interactive Rebase | 未实现 | 后续版本评估 |

## 快速开始

### 提交本地变更

1. 打开 Git 仓库，在 Activity Bar 选择 **Git4VSC**。
2. 在 Commit 工具窗口勾选需要提交的文件。
3. 输入 Commit Message，或使用 AI 生成。
4. 点击 **Commit**，或点击 **Commit and Push** 后检查 Push 预览再推送。

### 查看提交历史

- 按 `Alt+3`，或点击工具窗口/状态栏中的 Commit Log 图标，打开或关闭底部日志。
- 使用 Text or hash 搜索，并组合 Branch、User、Date、Paths 筛选。
- 选择提交后，在右侧查看文件和详情；右键提交或文件执行历史操作。

### 更新和分支操作

- 使用 Commit 工具窗口顶部的向下箭头更新当前分支，向上箭头打开 Push 预览。
- 点击状态栏分支名打开仓库与分支菜单；Commit Log 图标只负责切换日志。
- Update 可以每次选择 Merge/Rebase，也可以在设置页保存默认策略。
- 本地修改阻塞 Update/Checkout 时可选择 Smart Operation；Stash Changes 和 Stashes 位于分支操作菜单与命令面板。

### 处理冲突

冲突发生后，点击状态栏的 **Resolve Conflicts**。解决当前文件后，在合并编辑器工具栏选择 **Save Resolution and Open Next**，或按 `Ctrl+Enter`（macOS 为 `Cmd+Enter`）。所有文件解决后，在 Git Merge 面板选择 **Complete Merge** 或对应的继续操作。需要放弃时可执行 **Abort**。

## 设置

打开 **Git4VSC Settings**：

- **General**：更新策略、Smart Operation、Push Rejected、受保护分支、Force Push 确认、进度与结果通知。
- **AI**：Base URL、API Key、模型、输出语言和附加指令；支持加载模型和测试连接。

## 运行要求

- Visual Studio Code `1.102.0` 或更高版本
- Git `2.23` 或更高版本
- 扩展主机可以访问当前 Git 工作区；支持本地与 Remote Workspace

## 开发

开发环境使用 Node.js 22、pnpm 11.9.0 和 Git 2.23+。

```bash
pnpm install
pnpm check
pnpm test:extension
pnpm package:vscode
```

工作区结构：

```text
packages/
  shared-types/   共享领域类型
  git-core/       Git CLI、状态、日志与补丁操作
  git-graph/      提交图布局和几何计算
  repo-state/     仓库状态、刷新与操作队列
  ui/             共享 React UI

apps/
  vscode-extension/
```

## 文档

- [总体架构](docs/architecture.md)
- [JetBrains Git/VCS Log 源码调研](docs/research/jetbrains-git-architecture.md)
- [VS Code 平台能力](docs/research/vscode-extension-capabilities.md)
- [早期功能对照调研（历史资料，以本页当前范围为准）](docs/research/feature-parity-matrix.md)
- [AI Commit 上下文调研](docs/research/ai-commit-context.md)
- [第三方声明](THIRD_PARTY_NOTICES.md)

## Marketplace 首发准备

- [x] 中英文 Marketplace 说明、分类、关键词与稳定版元数据
- [x] Marketplace PNG 图标
- [x] 类型检查、单元测试、真实 Git 仓库集成测试和 Extension Host 测试
- [x] 添加产品截图和核心流程短 GIF
- [x] 添加 MIT License 与 manifest 许可证字段
- [x] 配置 Marketplace Publisher 与发布元数据

## 声明

Git4VSC 是独立项目，与 JetBrains s.r.o. 或 Microsoft Corporation 不存在隶属或背书关系。JetBrains、IntelliJ、Git4Idea、Visual Studio Code 等名称归各自权利人所有。
