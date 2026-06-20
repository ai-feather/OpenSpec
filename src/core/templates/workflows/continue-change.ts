/**
 * 技能模板工作流模块
 *
 * 本文件通过将遗留的单体模板文件拆分为以工作流为中心的模块生成。
 */
import type { SkillTemplate, CommandTemplate } from '../types.js';

export function getContinueChangeSkillTemplate(): SkillTemplate {
  return {
    name: 'openspec-continue-change',
    description: '继续处理 OpenSpec 变更，创建下一个制品。当用户希望推进变更、创建下一个制品或继续工作流时使用。',
    instructions: `通过创建下一个制品继续处理变更。

**输入**：可选指定变更名称。若省略，请检查是否可从会话上下文中推断。若模糊或有歧义，必须提示用户选择可用变更。

**步骤**

1. **若未提供变更名称，提示选择**

   运行 \`openspec list --json\` 获取按最近修改排序的可用变更。然后使用 **AskUserQuestion 工具** 让用户选择要处理的变更。

   展示最近修改的 3-4 个变更作为选项，显示：
   - 变更名称
   - 模式（来自 \`schema\` 字段（若存在），否则为 "spec-driven"）
   - 状态（例如 "0/5 任务"、"完成"、"无任务"）
   - 最近修改时间（来自 \`lastModified\` 字段）

   将最近修改的变更标记为"（推荐）"，因为这可能是用户想要继续的。

   **重要**：不要猜测或自动选择变更。始终让用户选择。

2. **检查当前状态**
   \`\`\`bash
   openspec status --change "<名称>" --json
   \`\`\`
   解析 JSON 以了解当前状态。响应包括：
   - \`schemaName\`：所使用的工作流模式（例如 "spec-driven"）
   - \`artifacts\`：制品数组及其状态（"done"、"ready"、"blocked"）
   - \`isComplete\`：指示所有制品是否完成的布尔值
   - \`planningHome\`、\`changeRoot\`、\`artifactPaths\` 和 \`actionContext\`：路径与范围上下文。使用这些而不是假设仓库本地路径。

3. **根据状态执行**：

   ---

   **若所有制品已完成（\`isComplete: true\`）**：
   - 祝贺用户
   - 显示最终状态，包括使用的模式
   - 建议："所有制品已创建！现在可以实施此变更或归档。"
   - 停止

   ---

   **若有制品待创建**（状态显示制品的 \`status: "ready"\`）：
   - 从状态输出中选择第一个 \`status: "ready"\` 的制品
   - 获取其指令：
     \`\`\`bash
     openspec instructions <制品-id> --change "<名称>" --json
     \`\`\`
   - 解析 JSON。关键字段：
     - \`context\`：项目背景（对你的约束 - 不要包含在输出中）
     - \`rules\`：制品特定的规则（对你的约束 - 不要包含在输出中）
     - \`template\`：输出文件使用的结构
     - \`instruction\`：模式特定的指导
     - \`resolvedOutputPath\`：写入制品的已解析路径或模式
     - \`dependencies\`：需要读取的已完成制品以获取上下文
   - **创建制品文件**：
     - 读取任何已完成的依赖文件以获取上下文
     - 使用 \`template\` 作为结构 - 填充其各部分
     - 将 \`context\` 和 \`rules\` 作为约束应用来编写 - 但不要复制到文件中
     - 写入指令中指定的 \`resolvedOutputPath\`。若为 glob 模式，使用模式指令和工作区规划上下文选择具体文件路径
   - 显示创建的内容及现在解锁的内容
   - 创建一个制品后停止

   ---

   **若无制品就绪（全部阻塞）**：
   - 有效模式下不应发生此情况
   - 显示状态并建议检查问题

4. **创建制品后，显示进度**
   \`\`\`bash
   openspec status --change "<名称>"
   \`\`\`

**输出**

每次调用后，显示：
- 创建了哪个制品
- 使用的模式工作流
- 当前进度（N/M 已完成）
- 现在解锁了哪些制品
- 提示："想要继续？只需让我继续或告诉我下一步做什么。"

**制品创建指南**

制品类型及其用途取决于模式。使用指令输出中的 \`instruction\` 字段了解需要创建什么。

常见制品模式：

**spec-driven 模式**（proposal → specs → design → tasks）：
- **proposal.md**：若变更不明确，询问用户。填写 Why、What Changes、Capabilities、Impact。
  - Capabilities 部分至关重要 - 列出的每个能力都需要一个规格文件。
- **specs/<能力>/spec.md**：为提案 Capabilities 部分中列出的每个能力创建一个规格（使用能力名称而非变更名称）。
- **design.md**：记录技术决策、架构和实施方法。
- **tasks.md**：将实施分解为带复选框的任务。

对于其他模式，遵循 CLI 输出中的 \`instruction\` 字段。

**防护栏**
- 每次调用创建一个制品
- 创建新制品前始终读取依赖制品
- 永不跳过制品或乱序创建
- 若上下文不明确，创建前询问用户
- 写入后验证制品文件存在再标记进度
- 使用模式的制品序列，不要假设特定制品名称
- **重要**：\`context\` 和 \`rules\` 是对你的约束，不是文件的内容
  - 不要将 \`<context>\`、\`<rules>\`、\`<project_context>\` 块复制到制品中
  - 这些指导你写什么，但不应出现在输出中`,
    license: 'MIT',
    compatibility: '需要 openspec CLI。',
    metadata: { author: 'openspec', version: '1.0' },
  };
}

export function getOpsxContinueCommandTemplate(): CommandTemplate {
  return {
    name: 'OPSX: Continue',
    description: '继续处理变更 - 创建下一个制品（实验性）',
    category: 'Workflow',
    tags: ['workflow', 'artifacts', 'experimental'],
    content: `通过创建下一个制品继续处理变更。

**输入**：可选在 \`/opsx:continue\` 后指定变更名称（例如 \`/opsx:continue add-auth\`）。若省略，请检查是否可从会话上下文中推断。若模糊或有歧义，必须提示用户选择可用变更。

**步骤**

1. **若未提供变更名称，提示选择**

   运行 \`openspec list --json\` 获取按最近修改排序的可用变更。然后使用 **AskUserQuestion 工具** 让用户选择要处理的变更。

   展示最近修改的 3-4 个变更作为选项，显示：
   - 变更名称
   - 模式（来自 \`schema\` 字段（若存在），否则为 "spec-driven"）
   - 状态（例如 "0/5 任务"、"完成"、"无任务"）
   - 最近修改时间（来自 \`lastModified\` 字段）

   将最近修改的变更标记为"（推荐）"，因为这可能是用户想要继续的。

   **重要**：不要猜测或自动选择变更。始终让用户选择。

2. **检查当前状态**
   \`\`\`bash
   openspec status --change "<名称>" --json
   \`\`\`
   解析 JSON 以了解当前状态。响应包括：
   - \`schemaName\`：所使用的工作流模式（例如 "spec-driven"）
   - \`artifacts\`：制品数组及其状态（"done"、"ready"、"blocked"）
   - \`isComplete\`：指示所有制品是否完成的布尔值
   - \`planningHome\`、\`changeRoot\`、\`artifactPaths\` 和 \`actionContext\`：路径与范围上下文。使用这些而不是假设仓库本地路径。

3. **根据状态执行**：

   ---

   **若所有制品已完成（\`isComplete: true\`）**：
   - 祝贺用户
   - 显示最终状态，包括使用的模式
   - 建议："所有制品已创建！现在可以使用 \`/opsx:apply\` 实施此变更或使用 \`/opsx:archive\` 归档。"
   - 停止

   ---

   **若有制品待创建**（状态显示制品的 \`status: "ready"\`）：
   - 从状态输出中选择第一个 \`status: "ready"\` 的制品
   - 获取其指令：
     \`\`\`bash
     openspec instructions <制品-id> --change "<名称>" --json
     \`\`\`
   - 解析 JSON。关键字段：
     - \`context\`：项目背景（对你的约束 - 不要包含在输出中）
     - \`rules\`：制品特定的规则（对你的约束 - 不要包含在输出中）
     - \`template\`：输出文件使用的结构
     - \`instruction\`：模式特定的指导
     - \`resolvedOutputPath\`：写入制品的已解析路径或模式
     - \`dependencies\`：需要读取的已完成制品以获取上下文
   - **创建制品文件**：
     - 读取任何已完成的依赖文件以获取上下文
     - 使用 \`template\` 作为结构 - 填充其各部分
     - 将 \`context\` 和 \`rules\` 作为约束应用来编写 - 但不要复制到文件中
     - 写入指令中指定的 \`resolvedOutputPath\`。若为 glob 模式，使用模式指令和工作区规划上下文选择具体文件路径
   - 显示创建的内容及现在解锁的内容
   - 创建一个制品后停止

   ---

   **若无制品就绪（全部阻塞）**：
   - 有效模式下不应发生此情况
   - 显示状态并建议检查问题

4. **创建制品后，显示进度**
   \`\`\`bash
   openspec status --change "<名称>"
   \`\`\`

**输出**

每次调用后，显示：
- 创建了哪个制品
- 使用的模式工作流
- 当前进度（N/M 已完成）
- 现在解锁了哪些制品
- 提示："运行 \`/opsx:continue\` 创建下一个制品"

**制品创建指南**

制品类型及其用途取决于模式。使用指令输出中的 \`instruction\` 字段了解需要创建什么。

常见制品模式：

**spec-driven 模式**（proposal → specs → design → tasks）：
- **proposal.md**：若变更不明确，询问用户。填写 Why、What Changes、Capabilities、Impact。
  - Capabilities 部分至关重要 - 列出的每个能力都需要一个规格文件。
- **specs/<能力>/spec.md**：为提案 Capabilities 部分中列出的每个能力创建一个规格（使用能力名称而非变更名称）。
- **design.md**：记录技术决策、架构和实施方法。
- **tasks.md**：将实施分解为带复选框的任务。

对于其他模式，遵循 CLI 输出中的 \`instruction\` 字段。

**防护栏**
- 每次调用创建一个制品
- 创建新制品前始终读取依赖制品
- 永不跳过制品或乱序创建
- 若上下文不明确，创建前询问用户
- 写入后验证制品文件存在再标记进度
- 使用模式的制品序列，不要假设特定制品名称
- **重要**：\`context\` 和 \`rules\` 是对你的约束，不是文件的内容
  - 不要将 \`<context>\`、\`<rules>\`、\`<project_context>\` 块复制到制品中
  - 这些指导你写什么，但不应出现在输出中`
  };
}
