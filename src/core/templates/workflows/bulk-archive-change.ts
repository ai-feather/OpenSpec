/**
 * 技能模板工作流模块
 *
 * 本文件通过将遗留的单体模板文件拆分为以工作流为中心的模块生成。
 */
import type { SkillTemplate, CommandTemplate } from '../types.js';

export function getBulkArchiveChangeSkillTemplate(): SkillTemplate {
  return {
    name: 'openspec-bulk-archive-change',
    description: '一次性归档多个已完成的变更。当需要归档多个并行变更时使用。',
    instructions: `在单次操作中归档多个已完成的变更。

本技能允许批量归档变更，通过检查代码库确定实际已实现的内容来智能处理规格冲突。

**输入**：无需输入（会提示选择）

**步骤**

1. **获取活跃变更**

   运行 \`openspec list --json\` 获取所有活跃变更。

   若不存在活跃变更，告知用户并停止。

2. **提示选择变更**

   使用 **AskUserQuestion 工具** 的多选功能让用户选择变更：
   - 显示每个变更及其模式
   - 包含"所有变更"选项
   - 允许任意数量的选择（1+ 可行，2+ 是典型用例）

   **重要**：不要自动选择。始终让用户选择。

3. **批量校验 - 收集所有选中变更的状态**

   对每个选中的变更，收集：

   a. **制品状态** - 运行 \`openspec status --change "<名称>" --json\`
      - 解析 \`schemaName\`、\`artifacts\`、\`planningHome\`、\`changeRoot\`、\`artifactPaths\` 和 \`actionContext\`
      - 记录哪些制品为 \`done\` 状态，哪些为其他状态

      若任何选中的变更报告 \`actionContext.mode: "workspace-planning"\`，说明当前切片不支持工作区批量归档，并在同步规格或移动变更前停止。不要回退到仓库本地路径或编辑关联仓库。

   b. **任务完成度** - 从状态 JSON 读取 \`artifactPaths.tasks.existingOutputPaths\`
      - 统计 \`- [ ]\`（未完成）与 \`- [x]\`（已完成）
      - 若不存在任务文件，记为"无任务"

   c. **Delta 规格** - 从状态 JSON 检查 \`artifactPaths.specs.existingOutputPaths\`
      - 列出存在哪些能力规格
      - 对每个，提取需求名称（匹配 \`### Requirement: <名称>\` 的行）

4. **检测规格冲突**

   构建 \`能力 -> [涉及它的变更]\` 映射：

   \`\`\`
   auth -> [change-a, change-b]  <- 冲突（2+ 个变更）
   api  -> [change-c]            <- 正常（仅 1 个变更）
   \`\`\`

   当 2+ 个选中的变更对同一能力有 delta 规格时，存在冲突。

5. **智能解决冲突**

   **对每个冲突**，调查代码库：

   a. **读取 delta 规格** 从每个冲突变更，了解每个声称要添加/修改的内容

   b. **在代码库中搜索** 实现证据：
      - 查找实现每个 delta 规格需求的代码
      - 检查相关文件、函数或测试

   c. **确定解决方案**：
      - 若仅一个变更实际已实现 -> 同步该变更的规格
      - 若两者均已实现 -> 按时间顺序应用（旧的先，新的覆盖）
      - 若两者均未实现 -> 跳过规格同步，警告用户

   d. **记录解决方案** 对每个冲突：
      - 应用哪个变更的规格
      - 应用顺序（若两者都有）
      - 理由（在代码库中发现了什么）

6. **显示汇总状态表**

   显示汇总所有变更的表格：

   \`\`\`
   | 变更                | 制品    | 任务  | 规格    | 冲突      | 状态   |
   |---------------------|---------|-------|---------|-----------|--------|
   | schema-management   | 已完成  | 5/5   | 2 delta | 无        | 就绪   |
   | project-config      | 已完成  | 3/3   | 1 delta | 无        | 就绪   |
   | add-oauth           | 已完成  | 4/4   | 1 delta | auth (!)  | 就绪*  |
   | add-verify-skill    | 剩 1 个 | 2/5   | 无      | 无        | 警告   |
   \`\`\`

   对于冲突，显示解决方案：
   \`\`\`
   * 冲突解决：
     - auth 规格：将先应用 add-oauth 再应用 add-jwt（两者均已实现，按时间顺序）
   \`\`\`

   对于未完成的变更，显示警告：
   \`\`\`
   警告：
   - add-verify-skill：1 个未完成的制品，3 个未完成的任务
   \`\`\`

7. **确认批量操作**

   使用 **AskUserQuestion 工具** 进行单次确认：

   - "归档 N 个变更？" 带基于状态的选项
   - 选项可能包括：
     - "归档所有 N 个变更"
     - "仅归档 N 个就绪的变更（跳过未完成的）"
     - "取消"

   若有未完成的变更，明确说明它们将被带警告地归档。

8. **对每个确认的变更执行归档**

   按确定顺序处理变更（遵循冲突解决方案）：

   a. **同步规格** 若存在 delta 规格：
      - 使用 openspec-sync-specs 方法（智能体驱动的智能合并）
      - 对于冲突，按解决顺序应用
      - 跟踪同步是否完成

   b. **执行归档**：
      \`\`\`bash
      mkdir -p "<planningHome.changesDir>/archive"
      mv "<changeRoot>" "<planningHome.changesDir>/archive/YYYY-MM-DD-<名称>"
      \`\`\`

   c. **跟踪结果** 对每个变更：
      - 成功：归档成功
      - 失败：归档过程中出错（记录错误）
      - 跳过：用户选择不归档（如适用）

9. **显示摘要**

   显示最终结果：

   \`\`\`
   ## 批量归档完成

   已归档 3 个变更：
   - schema-management-cli -> archive/2026-01-19-schema-management-cli/
   - project-config -> archive/2026-01-19-project-config/
   - add-oauth -> archive/2026-01-19-add-oauth/

   跳过 1 个变更：
   - add-verify-skill（用户选择不归档未完成的）

   规格同步摘要：
   - 4 个 delta 规格已同步至主规格
   - 1 个冲突已解决（auth：按时间顺序应用了两者）
   \`\`\`

   若有失败：
   \`\`\`
   失败 1 个变更：
   - some-change：归档目录已存在
   \`\`\`

**冲突解决示例**

示例 1：仅一个已实现
\`\`\`
冲突：specs/auth/spec.md 被 [add-oauth, add-jwt] 涉及

检查 add-oauth：
- Delta 添加了 "OAuth Provider Integration" 需求
- 搜索代码库... 找到 src/auth/oauth.ts 实现了 OAuth 流程

检查 add-jwt：
- Delta 添加了 "JWT Token Handling" 需求
- 搜索代码库... 未找到 JWT 实现

解决方案：仅 add-oauth 已实现。将仅同步 add-oauth 的规格。
\`\`\`

示例 2：两者均已实现
\`\`\`
冲突：specs/api/spec.md 被 [add-rest-api, add-graphql] 涉及

检查 add-rest-api（创建于 2026-01-10）：
- Delta 添加了 "REST Endpoints" 需求
- 搜索代码库... 找到 src/api/rest.ts

检查 add-graphql（创建于 2026-01-15）：
- Delta 添加了 "GraphQL Schema" 需求
- 搜索代码库... 找到 src/api/graphql.ts

解决方案：两者均已实现。将先应用 add-rest-api 的规格，
再应用 add-graphql 的规格（按时间顺序，新的优先）。
\`\`\`

**成功时的输出**

\`\`\`
## 批量归档完成

已归档 N 个变更：
- <变更-1> -> archive/YYYY-MM-DD-<变更-1>/
- <变更-2> -> archive/YYYY-MM-DD-<变更-2>/

规格同步摘要：
- N 个 delta 规格已同步至主规格
- 无冲突（或：M 个冲突已解决）
\`\`\`

**部分成功时的输出**

\`\`\`
## 批量归档完成（部分）

已归档 N 个变更：
- <变更-1> -> archive/YYYY-MM-DD-<变更-1>/

跳过 M 个变更：
- <变更-2>（用户选择不归档未完成的）

失败 K 个变更：
- <变更-3>：归档目录已存在
\`\`\`

**无变更时的输出**

\`\`\`
## 无变更可归档

未找到活跃变更。创建新变更以开始。
\`\`\`

**防护栏**
- 允许任意数量的变更（1+ 可行，2+ 是典型用例）
- 始终提示选择，永不自动选择
- 早期检测规格冲突并通过检查代码库解决
- 当两个变更均已实现时，按时间顺序应用规格
- 仅在实现缺失时跳过规格同步（警告用户）
- 确认前显示清晰的每个变更状态
- 对整个批次使用单次确认
- 跟踪并报告所有结果（成功/跳过/失败）
- 移至归档时保留 .openspec.yaml
- 归档目录目标使用当前日期：YYYY-MM-DD-<名称>
- 若归档目标已存在，该变更失败但继续处理其他变更`,
    license: 'MIT',
    compatibility: '需要 openspec CLI。',
    metadata: { author: 'openspec', version: '1.0' },
  };
}

export function getOpsxBulkArchiveCommandTemplate(): CommandTemplate {
  return {
    name: 'OPSX: Bulk Archive',
    description: '一次性归档多个已完成的变更',
    category: 'Workflow',
    tags: ['workflow', 'archive', 'experimental', 'bulk'],
    content: `在单次操作中归档多个已完成的变更。

本技能允许批量归档变更，通过检查代码库确定实际已实现的内容来智能处理规格冲突。

**输入**：无需输入（会提示选择）

**步骤**

1. **获取活跃变更**

   运行 \`openspec list --json\` 获取所有活跃变更。

   若不存在活跃变更，告知用户并停止。

2. **提示选择变更**

   使用 **AskUserQuestion 工具** 的多选功能让用户选择变更：
   - 显示每个变更及其模式
   - 包含"所有变更"选项
   - 允许任意数量的选择（1+ 可行，2+ 是典型用例）

   **重要**：不要自动选择。始终让用户选择。

3. **批量校验 - 收集所有选中变更的状态**

   对每个选中的变更，收集：

   a. **制品状态** - 运行 \`openspec status --change "<名称>" --json\`
      - 解析 \`schemaName\`、\`artifacts\`、\`planningHome\`、\`changeRoot\`、\`artifactPaths\` 和 \`actionContext\`
      - 记录哪些制品为 \`done\` 状态，哪些为其他状态

      若任何选中的变更报告 \`actionContext.mode: "workspace-planning"\`，说明当前切片不支持工作区批量归档，并在同步规格或移动变更前停止。不要回退到仓库本地路径或编辑关联仓库。

   b. **任务完成度** - 从状态 JSON 读取 \`artifactPaths.tasks.existingOutputPaths\`
      - 统计 \`- [ ]\`（未完成）与 \`- [x]\`（已完成）
      - 若不存在任务文件，记为"无任务"

   c. **Delta 规格** - 从状态 JSON 检查 \`artifactPaths.specs.existingOutputPaths\`
      - 列出存在哪些能力规格
      - 对每个，提取需求名称（匹配 \`### Requirement: <名称>\` 的行）

4. **检测规格冲突**

   构建 \`能力 -> [涉及它的变更]\` 映射：

   \`\`\`
   auth -> [change-a, change-b]  <- 冲突（2+ 个变更）
   api  -> [change-c]            <- 正常（仅 1 个变更）
   \`\`\`

   当 2+ 个选中的变更对同一能力有 delta 规格时，存在冲突。

5. **智能解决冲突**

   **对每个冲突**，调查代码库：

   a. **读取 delta 规格** 从每个冲突变更，了解每个声称要添加/修改的内容

   b. **在代码库中搜索** 实现证据：
      - 查找实现每个 delta 规格需求的代码
      - 检查相关文件、函数或测试

   c. **确定解决方案**：
      - 若仅一个变更实际已实现 -> 同步该变更的规格
      - 若两者均已实现 -> 按时间顺序应用（旧的先，新的覆盖）
      - 若两者均未实现 -> 跳过规格同步，警告用户

   d. **记录解决方案** 对每个冲突：
      - 应用哪个变更的规格
      - 应用顺序（若两者都有）
      - 理由（在代码库中发现了什么）

6. **显示汇总状态表**

   显示汇总所有变更的表格：

   \`\`\`
   | 变更                | 制品    | 任务  | 规格    | 冲突      | 状态   |
   |---------------------|---------|-------|---------|-----------|--------|
   | schema-management   | 已完成  | 5/5   | 2 delta | 无        | 就绪   |
   | project-config      | 已完成  | 3/3   | 1 delta | 无        | 就绪   |
   | add-oauth           | 已完成  | 4/4   | 1 delta | auth (!)  | 就绪*  |
   | add-verify-skill    | 剩 1 个 | 2/5   | 无      | 无        | 警告   |
   \`\`\`

   对于冲突，显示解决方案：
   \`\`\`
   * 冲突解决：
     - auth 规格：将先应用 add-oauth 再应用 add-jwt（两者均已实现，按时间顺序）
   \`\`\`

   对于未完成的变更，显示警告：
   \`\`\`
   警告：
   - add-verify-skill：1 个未完成的制品，3 个未完成的任务
   \`\`\`

7. **确认批量操作**

   使用 **AskUserQuestion 工具** 进行单次确认：

   - "归档 N 个变更？" 带基于状态的选项
   - 选项可能包括：
     - "归档所有 N 个变更"
     - "仅归档 N 个就绪的变更（跳过未完成的）"
     - "取消"

   若有未完成的变更，明确说明它们将被带警告地归档。

8. **对每个确认的变更执行归档**

   按确定顺序处理变更（遵循冲突解决方案）：

   a. **同步规格** 若存在 delta 规格：
      - 使用 openspec-sync-specs 方法（智能体驱动的智能合并）
      - 对于冲突，按解决顺序应用
      - 跟踪同步是否完成

   b. **执行归档**：
      \`\`\`bash
      mkdir -p "<planningHome.changesDir>/archive"
      mv "<changeRoot>" "<planningHome.changesDir>/archive/YYYY-MM-DD-<名称>"
      \`\`\`

   c. **跟踪结果** 对每个变更：
      - 成功：归档成功
      - 失败：归档过程中出错（记录错误）
      - 跳过：用户选择不归档（如适用）

9. **显示摘要**

   显示最终结果：

   \`\`\`
   ## 批量归档完成

   已归档 3 个变更：
   - schema-management-cli -> archive/2026-01-19-schema-management-cli/
   - project-config -> archive/2026-01-19-project-config/
   - add-oauth -> archive/2026-01-19-add-oauth/

   跳过 1 个变更：
   - add-verify-skill（用户选择不归档未完成的）

   规格同步摘要：
   - 4 个 delta 规格已同步至主规格
   - 1 个冲突已解决（auth：按时间顺序应用了两者）
   \`\`\`

   若有失败：
   \`\`\`
   失败 1 个变更：
   - some-change：归档目录已存在
   \`\`\`

**冲突解决示例**

示例 1：仅一个已实现
\`\`\`
冲突：specs/auth/spec.md 被 [add-oauth, add-jwt] 涉及

检查 add-oauth：
- Delta 添加了 "OAuth Provider Integration" 需求
- 搜索代码库... 找到 src/auth/oauth.ts 实现了 OAuth 流程

检查 add-jwt：
- Delta 添加了 "JWT Token Handling" 需求
- 搜索代码库... 未找到 JWT 实现

解决方案：仅 add-oauth 已实现。将仅同步 add-oauth 的规格。
\`\`\`

示例 2：两者均已实现
\`\`\`
冲突：specs/api/spec.md 被 [add-rest-api, add-graphql] 涉及

检查 add-rest-api（创建于 2026-01-10）：
- Delta 添加了 "REST Endpoints" 需求
- 搜索代码库... 找到 src/api/rest.ts

检查 add-graphql（创建于 2026-01-15）：
- Delta 添加了 "GraphQL Schema" 需求
- 搜索代码库... 找到 src/api/graphql.ts

解决方案：两者均已实现。将先应用 add-rest-api 的规格，
再应用 add-graphql 的规格（按时间顺序，新的优先）。
\`\`\`

**成功时的输出**

\`\`\`
## 批量归档完成

已归档 N 个变更：
- <变更-1> -> archive/YYYY-MM-DD-<变更-1>/
- <变更-2> -> archive/YYYY-MM-DD-<变更-2>/

规格同步摘要：
- N 个 delta 规格已同步至主规格
- 无冲突（或：M 个冲突已解决）
\`\`\`

**部分成功时的输出**

\`\`\`
## 批量归档完成（部分）

已归档 N 个变更：
- <变更-1> -> archive/YYYY-MM-DD-<变更-1>/

跳过 M 个变更：
- <变更-2>（用户选择不归档未完成的）

失败 K 个变更：
- <变更-3>：归档目录已存在
\`\`\`

**无变更时的输出**

\`\`\`
## 无变更可归档

未找到活跃变更。创建新变更以开始。
\`\`\`

**防护栏**
- 允许任意数量的变更（1+ 可行，2+ 是典型用例）
- 始终提示选择，永不自动选择
- 早期检测规格冲突并通过检查代码库解决
- 当两个变更均已实现时，按时间顺序应用规格
- 仅在实现缺失时跳过规格同步（警告用户）
- 确认前显示清晰的每个变更状态
- 对整个批次使用单次确认
- 跟踪并报告所有结果（成功/跳过/失败）
- 移至归档时保留 .openspec.yaml
- 归档目录目标使用当前日期：YYYY-MM-DD-<名称>
- 若归档目标已存在，该变更失败但继续处理其他变更`
  };
}
