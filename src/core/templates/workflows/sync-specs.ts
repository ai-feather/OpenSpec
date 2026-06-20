/**
 * 技能模板工作流模块
 *
 * 本文件通过将遗留的单体模板文件拆分为以工作流为中心的模块生成。
 */
import type { SkillTemplate, CommandTemplate } from '../types.js';

export function getSyncSpecsSkillTemplate(): SkillTemplate {
  return {
    name: 'openspec-sync-specs',
    description: '将变更中的 delta 规格同步至主规格。当用户希望使用变更中 delta 规格的更新来修改主规格，而不归档变更时使用。',
    instructions: `将变更中的 delta 规格同步至主规格。

这是一项**智能体驱动**的操作 - 你将读取 delta 规格并直接编辑主规格以应用变更。这允许智能合并（例如，添加场景而不复制整个需求）。

**输入**：可选指定变更名称。若省略，请检查是否可从会话上下文中推断。若模糊或有歧义，必须提示用户选择可用变更。

**步骤**

1. **若未提供变更名称，提示选择**

   运行 \`openspec list --json\` 获取可用变更。使用 **AskUserQuestion 工具** 让用户选择。

   显示具有 delta 规格（在 \`specs/\` 目录下）的变更。

   **重要**：不要猜测或自动选择变更。始终让用户选择。

2. **解析变更上下文**

   运行：
   \`\`\`bash
   openspec status --change "<名称>" --json
   \`\`\`

   若状态报告 \`actionContext.mode: "workspace-planning"\`，说明当前切片不支持工作区规格同步并停止。不要回退到仓库本地路径或编辑关联仓库。

3. **查找 delta 规格**

   使用状态 JSON 中的 \`artifactPaths.specs.existingOutputPaths\` 作为 delta 规格文件列表。

   每个 delta 规格文件包含以下部分：
   - \`## ADDED Requirements\` - 要添加的新需求
   - \`## MODIFIED Requirements\` - 对现有需求的变更
   - \`## REMOVED Requirements\` - 要删除的需求
   - \`## RENAMED Requirements\` - 要重命名的需求（FROM:/TO: 格式）

   若未找到 delta 规格，告知用户并停止。

4. **对每个 delta 规格，将变更应用到主规格**

   对 CLI 返回的每个仓库本地能力 delta 规格路径：

   a. **读取 delta 规格** 以了解预期变更

   b. **读取主规格** 位于 \`openspec/specs/<能力>/spec.md\`（可能尚不存在）

   c. **智能应用变更**：

      **ADDED Requirements：**
      - 若需求在主规格中不存在 → 添加
      - 若需求已存在 → 更新以匹配（视为隐式 MODIFIED）

      **MODIFIED Requirements：**
      - 在主规格中找到需求
      - 应用变更 - 可以是：
        - 添加新场景（无需复制现有场景）
        - 修改现有场景
        - 更改需求描述
      - 保留 delta 中未提及的场景/内容

      **REMOVED Requirements：**
      - 从主规格中删除整个需求块

      **RENAMED Requirements：**
      - 找到 FROM 需求，重命名为 TO

   d. **创建新主规格**（若能力尚不存在）：
      - 创建 \`openspec/specs/<能力>/spec.md\`
      - 添加 Purpose 部分（可以简短，标记为 TBD）
      - 添加带有 ADDED 需求的 Requirements 部分

5. **显示摘要**

   应用所有变更后，总结：
   - 更新了哪些能力
   - 做了什么变更（需求添加/修改/删除/重命名）

**Delta 规格格式参考**

\`\`\`markdown
## ADDED Requirements

### Requirement: New Feature
The system SHALL do something new.

#### Scenario: Basic case
- **WHEN** user does X
- **THEN** system does Y

## MODIFIED Requirements

### Requirement: Existing Feature
#### Scenario: New scenario to add
- **WHEN** user does A
- **THEN** system does B

## REMOVED Requirements

### Requirement: Deprecated Feature

## RENAMED Requirements

- FROM: \`### Requirement: Old Name\`
- TO: \`### Requirement: New Name\`
\`\`\`

**关键原则：智能合并**

与程序化合并不同，你可以应用**部分更新**：
- 要添加场景，只需在 MODIFIED 下包含该场景 - 不要复制现有场景
- delta 表示*意图*，而非完全替换
- 运用你的判断力明智地合并变更

**成功时的输出**

\`\`\`
## 规格已同步：<变更名称>

已更新主规格：

**<能力-1>**：
- 添加了需求："New Feature"
- 修改了需求："Existing Feature"（添加了 1 个场景）

**<能力-2>**：
- 创建了新规格文件
- 添加了需求："Another Feature"

主规格现已更新。变更仍然活跃 - 在实施完成后归档。
\`\`\`

**防护栏**
- 在做出更改前读取 delta 和主规格
- 保留 delta 中未提及的现有内容
- 若有不清楚的地方，请求澄清
- 在进行时显示你在更改什么
- 操作应该是幂等的 - 运行两次应得到相同结果`,
    license: 'MIT',
    compatibility: '需要 openspec CLI。',
    metadata: { author: 'openspec', version: '1.0' },
  };
}

export function getOpsxSyncCommandTemplate(): CommandTemplate {
  return {
    name: 'OPSX: Sync',
    description: '将变更中的 delta 规格同步至主规格',
    category: 'Workflow',
    tags: ['workflow', 'specs', 'experimental'],
    content: `将变更中的 delta 规格同步至主规格。

这是一项**智能体驱动**的操作 - 你将读取 delta 规格并直接编辑主规格以应用变更。这允许智能合并（例如，添加场景而不复制整个需求）。

**输入**：可选在 \`/opsx:sync\` 后指定变更名称（例如 \`/opsx:sync add-auth\`）。若省略，请检查是否可从会话上下文中推断。若模糊或有歧义，必须提示用户选择可用变更。

**步骤**

1. **若未提供变更名称，提示选择**

   运行 \`openspec list --json\` 获取可用变更。使用 **AskUserQuestion 工具** 让用户选择。

   显示具有 delta 规格（在 \`specs/\` 目录下）的变更。

   **重要**：不要猜测或自动选择变更。始终让用户选择。

2. **解析变更上下文**

   运行：
   \`\`\`bash
   openspec status --change "<名称>" --json
   \`\`\`

   若状态报告 \`actionContext.mode: "workspace-planning"\`，说明当前切片不支持工作区规格同步并停止。不要回退到仓库本地路径或编辑关联仓库。

3. **查找 delta 规格**

   使用状态 JSON 中的 \`artifactPaths.specs.existingOutputPaths\` 作为 delta 规格文件列表。

   每个 delta 规格文件包含以下部分：
   - \`## ADDED Requirements\` - 要添加的新需求
   - \`## MODIFIED Requirements\` - 对现有需求的变更
   - \`## REMOVED Requirements\` - 要删除的需求
   - \`## RENAMED Requirements\` - 要重命名的需求（FROM:/TO: 格式）

   若未找到 delta 规格，告知用户并停止。

4. **对每个 delta 规格，将变更应用到主规格**

   对 CLI 返回的每个仓库本地能力 delta 规格路径：

   a. **读取 delta 规格** 以了解预期变更

   b. **读取主规格** 位于 \`openspec/specs/<能力>/spec.md\`（可能尚不存在）

   c. **智能应用变更**：

      **ADDED Requirements：**
      - 若需求在主规格中不存在 → 添加
      - 若需求已存在 → 更新以匹配（视为隐式 MODIFIED）

      **MODIFIED Requirements：**
      - 在主规格中找到需求
      - 应用变更 - 可以是：
        - 添加新场景（无需复制现有场景）
        - 修改现有场景
        - 更改需求描述
      - 保留 delta 中未提及的场景/内容

      **REMOVED Requirements：**
      - 从主规格中删除整个需求块

      **RENAMED Requirements：**
      - 找到 FROM 需求，重命名为 TO

   d. **创建新主规格**（若能力尚不存在）：
      - 创建 \`openspec/specs/<能力>/spec.md\`
      - 添加 Purpose 部分（可以简短，标记为 TBD）
      - 添加带有 ADDED 需求的 Requirements 部分

5. **显示摘要**

   应用所有变更后，总结：
   - 更新了哪些能力
   - 做了什么变更（需求添加/修改/删除/重命名）

**Delta 规格格式参考**

\`\`\`markdown
## ADDED Requirements

### Requirement: New Feature
The system SHALL do something new.

#### Scenario: Basic case
- **WHEN** user does X
- **THEN** system does Y

## MODIFIED Requirements

### Requirement: Existing Feature
#### Scenario: New scenario to add
- **WHEN** user does A
- **THEN** system does B

## REMOVED Requirements

### Requirement: Deprecated Feature

## RENAMED Requirements

- FROM: \`### Requirement: Old Name\`
- TO: \`### Requirement: New Name\`
\`\`\`

**关键原则：智能合并**

与程序化合并不同，你可以应用**部分更新**：
- 要添加场景，只需在 MODIFIED 下包含该场景 - 不要复制现有场景
- delta 表示*意图*，而非完全替换
- 运用你的判断力明智地合并变更

**成功时的输出**

\`\`\`
## 规格已同步：<变更名称>

已更新主规格：

**<能力-1>**：
- 添加了需求："New Feature"
- 修改了需求："Existing Feature"（添加了 1 个场景）

**<能力-2>**：
- 创建了新规格文件
- 添加了需求："Another Feature"

主规格现已更新。变更仍然活跃 - 在实施完成后归档。
\`\`\`

**防护栏**
- 在做出更改前读取 delta 和主规格
- 保留 delta 中未提及的现有内容
- 若有不清楚的地方，请求澄清
- 在进行时显示你在更改什么
- 操作应该是幂等的 - 运行两次应得到相同结果`
  };
}
