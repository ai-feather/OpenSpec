/**
 * 技能模板工作流模块
 *
 * 本文件通过将遗留的单体模板文件拆分为以工作流为中心的模块生成。
 */
import type { SkillTemplate, CommandTemplate } from '../types.js';

export function getArchiveChangeSkillTemplate(): SkillTemplate {
  return {
    name: 'openspec-archive-change',
    description: '在实验性工作流中归档已完成的变更。当用户希望在实施完成后终结并归档变更时使用。',
    instructions: `在实验性工作流中归档已完成的变更。

**输入**：可选指定变更名称。若省略，请检查是否可从会话上下文中推断。若模糊或有歧义，必须提示用户选择可用变更。

**步骤**

1. **若未提供变更名称，提示选择**

   运行 \`openspec list --json\` 获取可用变更。使用 **AskUserQuestion 工具** 让用户选择。

   仅显示活跃变更（尚未归档的）。
   若可用，显示每个变更使用的模式。

   **重要**：不要猜测或自动选择变更。始终让用户选择。

2. **检查制品完成状态**

   运行 \`openspec status --change "<名称>" --json\` 检查制品完成情况。

   解析 JSON 以了解：
   - \`schemaName\`：所使用的工作流
   - \`planningHome\`、\`changeRoot\`、\`artifactPaths\` 和 \`actionContext\`：路径与范围上下文
   - \`artifacts\`：制品列表及其状态（\`done\` 或其他）

   若状态报告 \`actionContext.mode: "workspace-planning"\`，说明当前切片不支持工作区归档并停止。不要将工作区变更移到仓库本地归档或编辑关联仓库。

   **若存在未完成的制品：**
   - 显示警告，列出未完成的制品
   - 使用 **AskUserQuestion 工具** 确认用户希望继续
   - 用户确认后继续

3. **检查任务完成状态**

   读取任务文件（通常为 \`tasks.md\`）检查未完成的任务。

   统计标记为 \`- [ ]\`（未完成）与 \`- [x]\`（已完成）的任务数量。

   **若发现未完成任务：**
   - 显示警告，展示未完成任务数量
   - 使用 **AskUserQuestion 工具** 确认用户希望继续
   - 用户确认后继续

   **若不存在任务文件：** 继续，不显示任务相关警告。

4. **评估 delta 规格同步状态**

   使用状态 JSON 中的 \`artifactPaths.specs.existingOutputPaths\` 检查 delta 规格。若不存在，继续，不显示同步提示。

   **若存在 delta 规格：**
   - 将每个 delta 规格与其对应的主规格进行比较（位于 \`openspec/specs/<capability>/spec.md\`）
   - 确定需要应用的更改（新增、修改、删除、重命名）
   - 在提示前显示汇总摘要

   **提示选项：**
   - 若需要更改："立即同步（推荐）"、"不同步直接归档"
   - 若已同步："立即归档"、"仍然同步"、"取消"

   若用户选择同步，使用 Task 工具（subagent_type: "general-purpose", prompt: "使用 Skill 工具为变更 '<名称>' 调用 openspec-sync-specs。Delta 规格分析：<包含已分析的 delta 规格摘要>"）。无论选择如何，继续归档。

5. **执行归档**

   若 \`planningHome.changesDir\` 下不存在 \`archive\` 目录则创建：
   \`\`\`bash
   mkdir -p "<planningHome.changesDir>/archive"
   \`\`\`

   使用当前日期生成目标名称：\`YYYY-MM-DD-<变更名称>\`

   **检查目标是否已存在：**
   - 若已存在：报错失败，建议重命名现有归档或使用不同日期
   - 若不存在：将 \`changeRoot\` 移至归档目录

   \`\`\`bash
   mv "<changeRoot>" "<planningHome.changesDir>/archive/YYYY-MM-DD-<名称>"
   \`\`\`

6. **显示摘要**

   显示归档完成摘要，包括：
   - 变更名称
   - 使用的模式
   - 归档位置
   - 规格是否已同步（如适用）
   - 任何警告的说明（未完成的制品/任务）

**成功时的输出**

\`\`\`
## 归档完成

**变更：** <变更名称>
**模式：** <模式名称>
**归档至：** 从 \`planningHome.changesDir\`/YYYY-MM-DD-<名称>/ 派生的归档路径
**规格：** ✓ 已同步至主规格（或"无 delta 规格"或"跳过同步"）

所有制品已完成。所有任务已完成。
\`\`\`

**防护栏**
- 若未提供变更名称，始终提示选择
- 使用制品图（openspec status --json）进行完成度检查
- 不要在警告时阻止归档 - 仅告知并确认
- 移至归档时保留 .openspec.yaml（随目录一起移动）
- 显示清晰的操作摘要
- 若请求同步，使用 openspec-sync-specs 方法（智能体驱动）
- 若存在 delta 规格，始终运行同步评估并在提示前显示汇总摘要`,
    license: 'MIT',
    compatibility: '需要 openspec CLI。',
    metadata: { author: 'openspec', version: '1.0' },
  };
}

export function getOpsxArchiveCommandTemplate(): CommandTemplate {
  return {
    name: 'OPSX: Archive',
    description: '在实验性工作流中归档已完成的变更',
    category: 'Workflow',
    tags: ['workflow', 'archive', 'experimental'],
    content: `在实验性工作流中归档已完成的变更。

**输入**：可选在 \`/opsx:archive\` 后指定变更名称（例如 \`/opsx:archive add-auth\`）。若省略，请检查是否可从会话上下文中推断。若模糊或有歧义，必须提示用户选择可用变更。

**步骤**

1. **若未提供变更名称，提示选择**

   运行 \`openspec list --json\` 获取可用变更。使用 **AskUserQuestion 工具** 让用户选择。

   仅显示活跃变更（尚未归档的）。
   若可用，显示每个变更使用的模式。

   **重要**：不要猜测或自动选择变更。始终让用户选择。

2. **检查制品完成状态**

   运行 \`openspec status --change "<名称>" --json\` 检查制品完成情况。

   解析 JSON 以了解：
   - \`schemaName\`：所使用的工作流
   - \`planningHome\`、\`changeRoot\`、\`artifactPaths\` 和 \`actionContext\`：路径与范围上下文
   - \`artifacts\`：制品列表及其状态（\`done\` 或其他）

   若状态报告 \`actionContext.mode: "workspace-planning"\`，说明当前切片不支持工作区归档并停止。不要将工作区变更移到仓库本地归档或编辑关联仓库。

   **若存在未完成的制品：**
   - 显示警告，列出未完成的制品
   - 提示用户确认继续
   - 用户确认后继续

3. **检查任务完成状态**

   读取任务文件（通常为 \`tasks.md\`）检查未完成的任务。

   统计标记为 \`- [ ]\`（未完成）与 \`- [x]\`（已完成）的任务数量。

   **若发现未完成任务：**
   - 显示警告，展示未完成任务数量
   - 提示用户确认继续
   - 用户确认后继续

   **若不存在任务文件：** 继续，不显示任务相关警告。

4. **评估 delta 规格同步状态**

   使用状态 JSON 中的 \`artifactPaths.specs.existingOutputPaths\` 检查 delta 规格。若不存在，继续，不显示同步提示。

   **若存在 delta 规格：**
   - 将每个 delta 规格与其对应的主规格进行比较（位于 \`openspec/specs/<capability>/spec.md\`）
   - 确定需要应用的更改（新增、修改、删除、重命名）
   - 在提示前显示汇总摘要

   **提示选项：**
   - 若需要更改："立即同步（推荐）"、"不同步直接归档"
   - 若已同步："立即归档"、"仍然同步"、"取消"

   若用户选择同步，使用 Task 工具（subagent_type: "general-purpose", prompt: "使用 Skill 工具为变更 '<名称>' 调用 openspec-sync-specs。Delta 规格分析：<包含已分析的 delta 规格摘要>"）。无论选择如何，继续归档。

5. **执行归档**

   若 \`planningHome.changesDir\` 下不存在 \`archive\` 目录则创建：
   \`\`\`bash
   mkdir -p "<planningHome.changesDir>/archive"
   \`\`\`

   使用当前日期生成目标名称：\`YYYY-MM-DD-<变更名称>\`

   **检查目标是否已存在：**
   - 若已存在：报错失败，建议重命名现有归档或使用不同日期
   - 若不存在：将 \`changeRoot\` 移至归档目录

   \`\`\`bash
   mv "<changeRoot>" "<planningHome.changesDir>/archive/YYYY-MM-DD-<名称>"
   \`\`\`

6. **显示摘要**

   显示归档完成摘要，包括：
   - 变更名称
   - 使用的模式
   - 归档位置
   - 规格同步状态（已同步 / 跳过同步 / 无 delta 规格）
   - 任何警告的说明（未完成的制品/任务）

**成功时的输出**

\`\`\`
## 归档完成

**变更：** <变更名称>
**模式：** <模式名称>
**归档至：** 从 \`planningHome.changesDir\`/YYYY-MM-DD-<名称>/ 派生的归档路径
**规格：** ✓ 已同步至主规格

所有制品已完成。所有任务已完成。
\`\`\`

**成功时的输出（无 delta 规格）**

\`\`\`
## 归档完成

**变更：** <变更名称>
**模式：** <模式名称>
**归档至：** 从 \`planningHome.changesDir\`/YYYY-MM-DD-<名称>/ 派生的归档路径
**规格：** 无 delta 规格

所有制品已完成。所有任务已完成。
\`\`\`

**成功时的输出（带警告）**

\`\`\`
## 归档完成（带警告）

**变更：** <变更名称>
**模式：** <模式名称>
**归档至：** 从 \`planningHome.changesDir\`/YYYY-MM-DD-<名称>/ 派生的归档路径
**规格：** 跳过同步（用户选择跳过）

**警告：**
- 归档时有 2 个未完成的制品
- 归档时有 3 个未完成的任务
- 跳过了 delta 规格同步（用户选择跳过）

若此操作非预期，请检查归档。
\`\`\`

**错误时的输出（归档已存在）**

\`\`\`
## 归档失败

**变更：** <变更名称>
**目标：** 从 \`planningHome.changesDir\`/YYYY-MM-DD-<名称>/ 派生的归档路径

目标归档目录已存在。

**选项：**
1. 重命名现有归档
2. 若为重复项则删除现有归档
3. 等到不同日期再归档
\`\`\`

**防护栏**
- 若未提供变更名称，始终提示选择
- 使用制品图（openspec status --json）进行完成度检查
- 不要在警告时阻止归档 - 仅告知并确认
- 移至归档时保留 .openspec.yaml（随目录一起移动）
- 显示清晰的操作摘要
- 若请求同步，使用 Skill 工具调用 \`openspec-sync-specs\`（智能体驱动）
- 若存在 delta 规格，始终运行同步评估并在提示前显示汇总摘要`
  };
}
