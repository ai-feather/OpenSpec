/**
 * 校验阈值常量
 */

// 最小字符长度
export const MIN_WHY_SECTION_LENGTH = 50;
export const MIN_PURPOSE_LENGTH = 50;

// 最大字符 / 条目数量限制
export const MAX_WHY_SECTION_LENGTH = 1000;
export const MAX_REQUIREMENT_TEXT_LENGTH = 500;
export const MAX_DELTAS_PER_CHANGE = 10;

// 校验消息
export const VALIDATION_MESSAGES = {
  // 必填内容
  SCENARIO_EMPTY: '场景文本不得为空',
  REQUIREMENT_EMPTY: '需求文本不得为空',
  REQUIREMENT_NO_SHALL: '需求必须包含 SHALL 或 MUST 关键字',
  REQUIREMENT_NO_SCENARIOS: '需求必须至少包含一个场景',
  SPEC_NAME_EMPTY: '规格名称不得为空',
  SPEC_PURPOSE_EMPTY: 'Purpose 章节不得为空',
  SPEC_NO_REQUIREMENTS: '规格必须至少包含一个需求',
  CHANGE_NAME_EMPTY: '变更名称不得为空',
  CHANGE_WHY_TOO_SHORT: `Why 章节至少需要 ${MIN_WHY_SECTION_LENGTH} 个字符`,
  CHANGE_WHY_TOO_LONG: `Why 章节不得超过 ${MAX_WHY_SECTION_LENGTH} 个字符`,
  CHANGE_WHAT_EMPTY: 'What Changes 章节不得为空',
  CHANGE_NO_DELTAS: '变更必须至少包含一个增量',
  CHANGE_TOO_MANY_DELTAS: `建议将包含超过 ${MAX_DELTAS_PER_CHANGE} 个增量的变更进行拆分`,
  DELTA_SPEC_EMPTY: '规格名称不得为空',
  DELTA_DESCRIPTION_EMPTY: '增量描述不得为空',

  // 警告
  PURPOSE_TOO_BRIEF: `Purpose 章节过于简短（少于 ${MIN_PURPOSE_LENGTH} 个字符）`,
  REQUIREMENT_TOO_LONG: `需求文本过长（>${MAX_REQUIREMENT_TEXT_LENGTH} 个字符）。建议拆分。`,
  DELTA_DESCRIPTION_TOO_BRIEF: '增量描述过于简短',
  DELTA_MISSING_REQUIREMENTS: '增量应包含需求',

  // 指引片段（附加到主要消息后，用于修复引导）
  GUIDE_NO_DELTAS:
    '未发现任何增量。请确保你的变更包含 specs/ 目录与能力文件夹（例如 specs/http-server/spec.md），' +
    '其中的 .md 文件使用增量标题（## ADDED/MODIFIED/REMOVED/RENAMED Requirements），' +
    '且每个需求至少包含一个 "#### Scenario:" 块。提示：可运行 "openspec change show <变更-id> --json --deltas-only" 以检查已解析的增量。',
  GUIDE_MISSING_SPEC_SECTIONS:
    '缺少必需章节。期望标题："## Purpose" 与 "## Requirements"。示例：\n## Purpose\n[简要目的]\n\n## Requirements\n### Requirement: 明确的需求陈述\nUsers SHALL ...\n\n#### Scenario: 描述性名称\n- **WHEN** ...\n- **THEN** ...',
  GUIDE_MISSING_CHANGE_SECTIONS:
    '缺少必需章节。期望标题："## Why" 与 "## What Changes"。请确保增量已记录在 specs/ 中并使用增量标题。',
  GUIDE_SCENARIO_FORMAT:
    '场景必须使用四级标题。请将项目符号列表转换为：\n#### Scenario: 简短名称\n- **WHEN** ...\n- **THEN** ...\n- **AND** ...',
} as const;
