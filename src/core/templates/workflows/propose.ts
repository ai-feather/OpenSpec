/**
 * 技能模板工作流模块
 *
 * 本文件通过将遗留的单体模板文件拆分为以工作流为中心的模块生成。
 */
import type { SkillTemplate, CommandTemplate } from '../types.js';

export function getOpsxProposeSkillTemplate(): SkillTemplate {
  return {
    name: 'openspec-propose',
    description: '提议新变更，一步生成所有制品。当用户希望描述要构建的内容并获得包含设计、规格和任务的完整提案以供实施时使用。',
    instructions: `提议新变更 - 一步创建变更并生成所有制品。

我将创建一个包含以下制品的变更：
- proposal.md（做什么和为什么）
- design.md（如何做）
- tasks.md（实施步骤）

准备好实施后，运行 /opsx:apply

---

**输入**：用户请求应包含变更名称（kebab-case）或他们想要构建的内容描述。

**步骤**

1. **若未提供明确输入，询问他们想要构建什么**

   使用 **AskUserQuestion 工具**（开放式，无预设选项）询问：
   > "你想要处理什么变更？描述你想构建或修复的内容。"

   从他们的描述中，派生一个 kebab-case 名称（例如，"add user authentication" → \`add-user-auth\`）。

   **重要**：不要在未了解用户想要构建什么的情况下继续。

2. **创建变更目录**
   \`\`\`bash
   openspec new change "<名称>"
   \`\`\`
   这会在 CLI 解析的规划主目录中创建一个带 \`.openspec.yaml\` 的脚手架变更。

3. **获取制品构建顺序**
   \`\`\`bash
   openspec status --change "<名称>" --json
   \`\`\`
   解析 JSON 以获取：
   - \`applyRequires\`：实施前需要的制品 ID 数组（例如 \`["tasks"]\`）
   - \`artifacts\`：所有制品及其状态和依赖的列表
   - \`planningHome\`、\`changeRoot\`、\`artifactPaths\` 和 \`actionContext\`：路径与范围上下文。使用这些而不是假设仓库本地路径。

4. **按顺序创建制品直至可应用**

   使用 **TodoWrite 工具** 跟踪制品进度。

   按依赖顺序循环制品（先处理无待处理依赖的制品）：

   a. **对每个 \`ready\` 的制品（依赖已满足）**：
      - 获取指令：
        \`\`\`bash
        openspec instructions <制品-id> --change "<名称>" --json
        \`\`\`
      - 指令 JSON 包括：
        - \`context\`：项目背景（对你的约束 - 不要包含在输出中）
        - \`rules\`：制品特定的规则（对你的约束 - 不要包含在输出中）
        - \`template\`：输出文件使用的结构
        - \`instruction\`：此制品类型的模式特定指导
        - \`resolvedOutputPath\`：写入制品的已解析路径或模式
        - \`dependencies\`：需要读取的已完成制品以获取上下文
      - 读取任何已完成的依赖文件以获取上下文
      - 使用 \`template\` 作为结构创建制品文件并写入 \`resolvedOutputPath\`
      - 将 \`context\` 和 \`rules\` 作为约束应用 - 但不要复制到文件中
      - 显示简要进度："已创建 <制品-id>"

   b. **继续直到所有 \`applyRequires\` 制品完成**
      - 创建每个制品后，重新运行 \`openspec status --change "<名称>" --json\`
      - 检查 \`applyRequires\` 中的每个制品 ID 是否在制品数组中具有 \`status: "done"\`
      - 当所有 \`applyRequires\` 制品完成时停止

   c. **若制品需要用户输入**（上下文不明确）：
      - 使用 **AskUserQuestion 工具** 澄清
      - 然后继续创建

5. **显示最终状态**
   \`\`\`bash
   openspec status --change "<名称>"
   \`\`\`

**输出**

完成所有制品后，总结：
- 变更名称和位置
- 创建的制品列表及简要描述
- 就绪状态："所有制品已创建！可以开始实施。"
- 提示："运行 \`/opsx:apply\` 或让我开始实施以处理任务。"

**制品创建指南**

- 遵循 \`openspec instructions\` 中每个制品类型的 \`instruction\` 字段
- 模式定义了每个制品应包含的内容 - 遵循它
- 创建新制品前读取依赖制品以获取上下文
- 使用 \`template\` 作为输出文件的结构 - 填充其各部分
- **重要**：\`context\` 和 \`rules\` 是对你的约束，不是文件的内容
  - 不要将 \`<context>\`、\`<rules>\`、\`<project_context>\` 块复制到制品中
  - 这些指导你写什么，但不应出现在输出中

**防护栏**
- 创建实施所需的所有制品（由模式的 \`apply.requires\` 定义）
- 创建新制品前始终读取依赖制品
- 若上下文严重不明确，询问用户 - 但优先做合理决策以保持势头
- 若同名变更已存在，询问用户是否要继续或创建新的
- 写入后验证每个制品文件存在再继续下一个`,
    license: 'MIT',
    compatibility: '需要 openspec CLI。',
    metadata: { author: 'openspec', version: '1.0' },
  };
}

export function getOpsxProposeCommandTemplate(): CommandTemplate {
  return {
    name: 'OPSX: Propose',
    description: '提议新变更 - 一步创建并生成所有制品',
    category: 'Workflow',
    tags: ['workflow', 'artifacts', 'experimental'],
    content: `提议新变更 - 一步创建变更并生成所有制品。

我将创建一个包含以下制品的变更：
- proposal.md（做什么和为什么）
- design.md（如何做）
- tasks.md（实施步骤）

准备好实施后，运行 /opsx:apply

---

**输入**：\`/opsx:propose\` 后的参数是变更名称（kebab-case），或用户想要构建的内容描述。

**步骤**

1. **若未提供输入，询问他们想要构建什么**

   使用 **AskUserQuestion 工具**（开放式，无预设选项）询问：
   > "你想要处理什么变更？描述你想构建或修复的内容。"

   从他们的描述中，派生一个 kebab-case 名称（例如，"add user authentication" → \`add-user-auth\`）。

   **重要**：不要在未了解用户想要构建什么的情况下继续。

2. **创建变更目录**
   \`\`\`bash
   openspec new change "<名称>"
   \`\`\`
   这会在 CLI 解析的规划主目录中创建一个带 \`.openspec.yaml\` 的脚手架变更。

3. **获取制品构建顺序**
   \`\`\`bash
   openspec status --change "<名称>" --json
   \`\`\`
   解析 JSON 以获取：
   - \`applyRequires\`：实施前需要的制品 ID 数组（例如 \`["tasks"]\`）
   - \`artifacts\`：所有制品及其状态和依赖的列表
   - \`planningHome\`、\`changeRoot\`、\`artifactPaths\` 和 \`actionContext\`：路径与范围上下文。使用这些而不是假设仓库本地路径。

4. **按顺序创建制品直至可应用**

   使用 **TodoWrite 工具** 跟踪制品进度。

   按依赖顺序循环制品（先处理无待处理依赖的制品）：

   a. **对每个 \`ready\` 的制品（依赖已满足）**：
      - 获取指令：
        \`\`\`bash
        openspec instructions <制品-id> --change "<名称>" --json
        \`\`\`
      - 指令 JSON 包括：
        - \`context\`：项目背景（对你的约束 - 不要包含在输出中）
        - \`rules\`：制品特定的规则（对你的约束 - 不要包含在输出中）
        - \`template\`：输出文件使用的结构
        - \`instruction\`：此制品类型的模式特定指导
        - \`resolvedOutputPath\`：写入制品的已解析路径或模式
        - \`dependencies\`：需要读取的已完成制品以获取上下文
      - 读取任何已完成的依赖文件以获取上下文
      - 使用 \`template\` 作为结构创建制品文件并写入 \`resolvedOutputPath\`
      - 将 \`context\` 和 \`rules\` 作为约束应用 - 但不要复制到文件中
      - 显示简要进度："已创建 <制品-id>"

   b. **继续直到所有 \`applyRequires\` 制品完成**
      - 创建每个制品后，重新运行 \`openspec status --change "<名称>" --json\`
      - 检查 \`applyRequires\` 中的每个制品 ID 是否在制品数组中具有 \`status: "done"\`
      - 当所有 \`applyRequires\` 制品完成时停止

   c. **若制品需要用户输入**（上下文不明确）：
      - 使用 **AskUserQuestion 工具** 澄清
      - 然后继续创建

5. **显示最终状态**
   \`\`\`bash
   openspec status --change "<名称>"
   \`\`\`

**输出**

完成所有制品后，总结：
- 变更名称和位置
- 创建的制品列表及简要描述
- 就绪状态："所有制品已创建！可以开始实施。"
- 提示："运行 \`/opsx:apply\` 开始实施。"

**制品创建指南**

- 遵循 \`openspec instructions\` 中每个制品类型的 \`instruction\` 字段
- 模式定义了每个制品应包含的内容 - 遵循它
- 创建新制品前读取依赖制品以获取上下文
- 使用 \`template\` 作为输出文件的结构 - 填充其各部分
- **重要**：\`context\` 和 \`rules\` 是对你的约束，不是文件的内容
  - 不要将 \`<context>\`、\`<rules>\`、\`<project_context>\` 块复制到制品中
  - 这些指导你写什么，但不应出现在输出中

**防护栏**
- 创建实施所需的所有制品（由模式的 \`apply.requires\` 定义）
- 创建新制品前始终读取依赖制品
- 若上下文严重不明确，询问用户 - 但优先做合理决策以保持势头
- 若同名变更已存在，询问用户是否要继续或创建新的
- 写入后验证每个制品文件存在再继续下一个`
  };
}
