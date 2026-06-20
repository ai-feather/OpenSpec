/**
 * 技能模板工作流模块
 *
 * 本文件通过将遗留的单体模板文件拆分为以工作流为中心的模块生成。
 */
import type { SkillTemplate, CommandTemplate } from '../types.js';

export function getNewChangeSkillTemplate(): SkillTemplate {
  return {
    name: 'openspec-new-change',
    description: '使用实验性制品工作流启动新的 OpenSpec 变更。当用户希望使用结构化的逐步方法创建新功能、修复或修改时使用。',
    instructions: `使用实验性的制品驱动方法启动新变更。

**输入**：用户请求应包含变更名称（kebab-case）或他们想要构建的内容描述。

**步骤**

1. **若未提供明确输入，询问他们想要构建什么**

   使用 **AskUserQuestion 工具**（开放式，无预设选项）询问：
   > "你想要处理什么变更？描述你想构建或修复的内容。"

   从他们的描述中，派生一个 kebab-case 名称（例如，"add user authentication" → \`add-user-auth\`）。

   **重要**：不要在未了解用户想要构建什么的情况下继续。

2. **确定工作流模式**

   除非用户明确要求不同的工作流，否则使用默认模式（省略 \`--schema\`）。

   **仅在用户提及时使用不同模式：**
   - 特定模式名称 → 使用 \`--schema <名称>\`
   - "show workflows" 或 "what workflows" → 运行 \`openspec schemas --json\` 并让他们选择

   **其他情况**：省略 \`--schema\` 以使用默认。

3. **创建变更目录**
   \`\`\`bash
   openspec new change "<名称>"
   \`\`\`
   仅当用户请求特定工作流时添加 \`--schema <名称>\`。
   这会在 CLI 解析的规划主目录中创建一个脚手架变更。

4. **显示制品状态**
   \`\`\`bash
   openspec status --change "<名称>" --json
   \`\`\`
   使用返回的 \`planningHome\`、\`changeRoot\`、\`artifactPaths\` 和 \`nextSteps\` 而不是假设仓库本地路径。

5. **获取第一个制品的指令**
   第一个制品取决于模式（例如 spec-driven 为 \`proposal\`）。
   检查状态输出以找到第一个状态为 "ready" 的制品。
   \`\`\`bash
   openspec instructions <第一个-制品-id> --change "<名称>"
   \`\`\`
   这将输出创建第一个制品的模板和上下文。

6. **停止并等待用户指示**

**输出**

完成步骤后，总结：
- 变更名称和位置
- 使用的模式/工作流及其制品序列
- 当前状态（0/N 制品已完成）
- 第一个制品的模板
- 提示："准备好创建第一个制品了吗？只需描述这个变更是关于什么的，我会起草，或让我继续。"

**防护栏**
- 不要创建任何制品 - 只显示指令
- 不要超过显示第一个制品模板的步骤
- 若名称无效（非 kebab-case），请求有效名称
- 若同名变更已存在，建议继续该变更
- 使用非默认工作流时传递 --schema`,
    license: 'MIT',
    compatibility: '需要 openspec CLI。',
    metadata: { author: 'openspec', version: '1.0' },
  };
}

export function getOpsxNewCommandTemplate(): CommandTemplate {
  return {
    name: 'OPSX: New',
    description: '使用实验性制品工作流启动新变更（OPSX）',
    category: 'Workflow',
    tags: ['workflow', 'artifacts', 'experimental'],
    content: `使用实验性的制品驱动方法启动新变更。

**输入**：\`/opsx:new\` 后的参数是变更名称（kebab-case），或用户想要构建的内容描述。

**步骤**

1. **若未提供输入，询问他们想要构建什么**

   使用 **AskUserQuestion 工具**（开放式，无预设选项）询问：
   > "你想要处理什么变更？描述你想构建或修复的内容。"

   从他们的描述中，派生一个 kebab-case 名称（例如，"add user authentication" → \`add-user-auth\`）。

   **重要**：不要在未了解用户想要构建什么的情况下继续。

2. **确定工作流模式**

   除非用户明确要求不同的工作流，否则使用默认模式（省略 \`--schema\`）。

   **仅在用户提及时使用不同模式：**
   - 特定模式名称 → 使用 \`--schema <名称>\`
   - "show workflows" 或 "what workflows" → 运行 \`openspec schemas --json\` 并让他们选择

   **其他情况**：省略 \`--schema\` 以使用默认。

3. **创建变更目录**
   \`\`\`bash
   openspec new change "<名称>"
   \`\`\`
   仅当用户请求特定工作流时添加 \`--schema <名称>\`。
   这会在 CLI 解析的规划主目录中创建一个脚手架变更。

4. **显示制品状态**
   \`\`\`bash
   openspec status --change "<名称>" --json
   \`\`\`
   使用返回的 \`planningHome\`、\`changeRoot\`、\`artifactPaths\` 和 \`nextSteps\` 而不是假设仓库本地路径。

5. **获取第一个制品的指令**
   第一个制品取决于模式。检查状态输出以找到第一个状态为 "ready" 的制品。
   \`\`\`bash
   openspec instructions <第一个-制品-id> --change "<名称>"
   \`\`\`
   这将输出创建第一个制品的模板和上下文。

6. **停止并等待用户指示**

**输出**

完成步骤后，总结：
- 变更名称和位置
- 使用的模式/工作流及其制品序列
- 当前状态（0/N 制品已完成）
- 第一个制品的模板
- 提示："准备好创建第一个制品了吗？运行 \`/opsx:continue\` 或只需描述这个变更是关于什么的，我会起草。"

**防护栏**
- 不要创建任何制品 - 只显示指令
- 不要超过显示第一个制品模板的步骤
- 若名称无效（非 kebab-case），请求有效名称
- 若同名变更已存在，建议改用 \`/opsx:continue\`
- 使用非默认工作流时传递 --schema`
  };
}
