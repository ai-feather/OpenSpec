import { COMMON_FLAGS } from './shared-flags.js';
import type { CommandDefinition } from './types.js';
export const COMMAND_REGISTRY: CommandDefinition[] = [
  {
    name: 'init',
    description: '在项目中初始化 OpenSpec',
    acceptsPositional: true,
    positionalType: 'path',
    positionals: [{ name: 'path', type: 'path', optional: true }],
    flags: [
      {
        name: 'tools',
        description: '非交互式配置 AI 工具（例如 "all"、"none" 或逗号分隔的工具 ID）',
        takesValue: true,
      },
      {
        name: 'force',
        description: '自动清理遗留文件而不提示',
      },
      {
        name: 'profile',
        description: '覆盖全局配置方案（core 或 custom）',
        takesValue: true,
        values: ['core', 'custom'],
      },
    ],
  },
  {
    name: 'update',
    description: '更新 OpenSpec 指令文件',
    acceptsPositional: true,
    positionalType: 'path',
    positionals: [{ name: 'path', type: 'path', optional: true }],
    flags: [
      {
        name: 'force',
        description: '即使工具已是最新也强制更新',
      },
    ],
  },
  {
    name: 'list',
    description: '列出项目（默认为变更，或使用 --specs 列出规格）',
    flags: [
      {
        name: 'specs',
        description: '列出规格而非变更',
      },
      {
        name: 'changes',
        description: '显式列出变更（默认）',
      },
      {
        name: 'sort',
        description: '排序方式："recent"（默认）或 "name"',
        takesValue: true,
        values: ['recent', 'name'],
      },
      COMMON_FLAGS.json,
    ],
  },
  {
    name: 'view',
    description: '显示规格和变更的交互式仪表板',
    flags: [],
  },
  {
    name: 'validate',
    description: '校验变更和规格',
    acceptsPositional: true,
    positionalType: 'change-or-spec-id',
    positionals: [{ name: 'item-name', type: 'change-or-spec-id', optional: true }],
    flags: [
      {
        name: 'all',
        description: '校验所有变更和规格',
      },
      {
        name: 'changes',
        description: '校验所有变更',
      },
      {
        name: 'specs',
        description: '校验所有规格',
      },
      COMMON_FLAGS.type,
      COMMON_FLAGS.strict,
      COMMON_FLAGS.jsonValidation,
      {
        name: 'concurrency',
        description: '最大并发校验数（默认为环境变量 OPENSPEC_CONCURRENCY 或 6）',
        takesValue: true,
      },
      COMMON_FLAGS.noInteractive,
    ],
  },
  {
    name: 'show',
    description: '显示变更或规格',
    acceptsPositional: true,
    positionalType: 'change-or-spec-id',
    positionals: [{ name: 'item-name', type: 'change-or-spec-id', optional: true }],
    flags: [
      COMMON_FLAGS.json,
      COMMON_FLAGS.type,
      COMMON_FLAGS.noInteractive,
      {
        name: 'deltas-only',
        description: '仅显示增量（仅 JSON，变更特定）',
      },
      {
        name: 'requirements-only',
        description: '--deltas-only 的别名（已弃用，变更特定）',
      },
      {
        name: 'requirements',
        description: '仅显示需求，排除场景（仅 JSON，规格特定）',
      },
      {
        name: 'no-scenarios',
        description: '排除场景内容（仅 JSON，规格特定）',
      },
      {
        name: 'requirement',
        short: 'r',
        description: '按 ID 显示特定需求（仅 JSON，规格特定）',
        takesValue: true,
      },
    ],
  },
  {
    name: 'archive',
    description: '归档已完成的变更并更新主规格',
    acceptsPositional: true,
    positionalType: 'change-id',
    positionals: [{ name: 'change-name', type: 'change-id', optional: true }],
    flags: [
      {
        name: 'yes',
        short: 'y',
        description: '跳过确认提示',
      },
      {
        name: 'skip-specs',
        description: '跳过规格更新操作',
      },
      {
        name: 'no-validate',
        description: '跳过校验（不推荐）',
      },
    ],
  },
  {
    name: 'status',
    description: '显示变更的制品完成状态',
    flags: [
      {
        name: 'change',
        description: '要显示状态的变更名称',
        takesValue: true,
      },
      {
        name: 'schema',
        description: '模式覆盖',
        takesValue: true,
      },
      COMMON_FLAGS.json,
    ],
  },
  {
    name: 'instructions',
    description: '输出用于创建制品或应用任务的富化指令',
    acceptsPositional: true,
    positionals: [{ name: 'artifact', optional: true }],
    flags: [
      {
        name: 'change',
        description: '变更名称',
        takesValue: true,
      },
      {
        name: 'schema',
        description: '模式覆盖',
        takesValue: true,
      },
      COMMON_FLAGS.json,
    ],
  },
  {
    name: 'templates',
    description: '显示模式中所有制品的已解析模板路径',
    flags: [
      {
        name: 'schema',
        description: '要使用的模式',
        takesValue: true,
      },
      COMMON_FLAGS.json,
    ],
  },
  {
    name: 'schemas',
    description: '列出可用的工作流模式及描述',
    flags: [
      COMMON_FLAGS.json,
    ],
  },
  {
    name: 'new',
    description: '创建新项目',
    flags: [],
    subcommands: [
      {
        name: 'change',
        description: '创建新的变更目录',
        acceptsPositional: true,
        positionals: [{ name: 'name' }],
        flags: [
          {
            name: 'description',
            description: '要添加到 README.md 的描述',
            takesValue: true,
          },
          {
            name: 'goal',
            description: '与变更一起存储的工作区产品目标',
            takesValue: true,
          },
          {
            name: 'areas',
            description: '逗号分隔的受影响工作区链接名称',
            takesValue: true,
          },
          {
            name: 'initiative',
            description: '将仓库本地变更关联到计划',
            takesValue: true,
          },
          {
            name: 'store',
            description: '--initiative 的上下文存储 ID',
            takesValue: true,
          },
          {
            name: 'store-path',
            description: '--initiative 的现有本地上下文存储根目录',
            takesValue: true,
          },
          {
            name: 'schema',
            description: '要使用的工作流模式',
            takesValue: true,
          },
          COMMON_FLAGS.json,
        ],
      },
    ],
  },
  {
    name: 'set',
    description: '设置已签入的 OpenSpec 元数据',
    flags: [],
    subcommands: [
      {
        name: 'change',
        description: '设置仓库本地变更元数据',
        acceptsPositional: true,
        positionalType: 'change-id',
        positionals: [{ name: 'name', type: 'change-id' }],
        flags: [
          {
            name: 'initiative',
            description: '将仓库本地变更关联到计划',
            takesValue: true,
          },
          {
            name: 'store',
            description: '--initiative 的上下文存储 ID',
            takesValue: true,
          },
          {
            name: 'store-path',
            description: '--initiative 的现有本地上下文存储根目录',
            takesValue: true,
          },
          COMMON_FLAGS.json,
        ],
      },
    ],
  },
  {
    name: 'workspace',
    description: '设置和检查协调工作区',
    flags: [],
    subcommands: [
      {
        name: 'setup',
        description: '设置工作区并链接现有仓库或文件夹',
        flags: [
          {
            name: 'name',
            description: '工作区名称',
            takesValue: true,
          },
          {
            name: 'link',
            description: '仓库或文件夹链接。使用 <path> 或 <name>=<path>',
            takesValue: true,
          },
          {
            name: 'opener',
            description: '首选打开器：codex-cli、claude、github-copilot 或 editor',
            takesValue: true,
            values: ['codex-cli', 'claude', 'github-copilot', 'editor'],
          },
          {
            name: 'tools',
            description: '为智能体安装 OpenSpec 技能（all、none 或逗号分隔的工具 ID）',
            takesValue: true,
          },
          COMMON_FLAGS.json,
          COMMON_FLAGS.noInteractive,
        ],
      },
      {
        name: 'list',
        description: '列出已知的 OpenSpec 工作区',
        flags: [
          COMMON_FLAGS.json,
        ],
      },
      {
        name: 'ls',
        description: '列出已知的 OpenSpec 工作区',
        flags: [
          COMMON_FLAGS.json,
        ],
      },
      {
        name: 'link',
        description: '将现有仓库或文件夹链接到工作区',
        acceptsPositional: true,
        positionals: [
          { name: 'name-or-path', type: 'path', optional: true },
          { name: 'path', type: 'path', optional: true },
        ],
        flags: [
          {
            name: 'workspace',
            description: '来自本地工作区视图的工作区名称',
            takesValue: true,
          },
          COMMON_FLAGS.json,
          COMMON_FLAGS.noInteractive,
        ],
      },
      {
        name: 'relink',
        description: '更新现有工作区链接的本地路径',
        acceptsPositional: true,
        positionals: [
          { name: 'name' },
          { name: 'path', type: 'path' },
        ],
        flags: [
          {
            name: 'workspace',
            description: '来自本地工作区视图的工作区名称',
            takesValue: true,
          },
          COMMON_FLAGS.json,
          COMMON_FLAGS.noInteractive,
        ],
      },
      {
        name: 'doctor',
        description: '检查工作区在此机器上可以解析什么',
        flags: [
          {
            name: 'workspace',
            description: '来自本地工作区视图的工作区名称',
            takesValue: true,
          },
          COMMON_FLAGS.json,
          COMMON_FLAGS.noInteractive,
        ],
      },
      {
        name: 'update',
        description: '刷新工作区本地的 OpenSpec 指导和智能体技能',
        acceptsPositional: true,
        positionals: [{ name: 'name', optional: true }],
        flags: [
          {
            name: 'workspace',
            description: '来自本地工作区视图的工作区名称',
            takesValue: true,
          },
          {
            name: 'tools',
            description: '为工作区选择仅技能交付的智能体；全局配置方案选择工作流',
            takesValue: true,
          },
          COMMON_FLAGS.json,
          COMMON_FLAGS.noInteractive,
        ],
      },
      {
        name: 'open',
        description: '在智能体或 VS Code 编辑器中打开工作区',
        acceptsPositional: true,
        positionals: [{ name: 'name', optional: true }],
        flags: [
          {
            name: 'workspace',
            description: '来自本地工作区视图的工作区名称',
            takesValue: true,
          },
          {
            name: 'initiative',
            description: '将计划作为本地工作区视图打开',
            takesValue: true,
          },
          {
            name: 'store',
            description: '--initiative 的上下文存储 ID',
            takesValue: true,
          },
          {
            name: 'store-path',
            description: '--initiative 的现有本地上下文存储根目录',
            takesValue: true,
          },
          {
            name: 'agent',
            description: '为此会话使用智能体：codex-cli、claude 或 github-copilot',
            takesValue: true,
            values: ['codex-cli', 'claude', 'github-copilot'],
          },
          {
            name: 'editor',
            description: '在 VS Code 编辑器模式中打开工作区',
          },
          {
            name: 'prepare-only',
            description: '不支持：预览表面属于未来的上下文/查询命令',
          },
          COMMON_FLAGS.json,
          {
            name: 'change',
            description: '不支持：变更范围的打开属于未来的工作区变更规划',
            takesValue: true,
          },
          COMMON_FLAGS.noInteractive,
        ],
      },
    ],
  },
  {
    name: 'context-store',
    description: '设置和检查上下文存储',
    flags: [],
    subcommands: [
      {
        name: 'setup',
        description: '创建或注册本地上下文存储',
        acceptsPositional: true,
        positionals: [{ name: 'id', optional: true }],
        flags: [
          {
            name: 'path',
            description: '用于上下文存储的目录',
            takesValue: true,
          },
          {
            name: 'init-git',
            description: '在上下文存储中初始化 Git 仓库',
          },
          {
            name: 'no-init-git',
            description: '跳过 Git 仓库初始化',
          },
          COMMON_FLAGS.json,
        ],
      },
      {
        name: 'register',
        description: '注册现有的上下文存储目录',
        acceptsPositional: true,
        positionals: [{ name: 'path', type: 'path', optional: true }],
        flags: [
          {
            name: 'id',
            description: '上下文存储 ID',
            takesValue: true,
          },
          COMMON_FLAGS.json,
        ],
      },
      {
        name: 'unregister',
        description: '忘记本地上下文存储注册而不删除文件',
        acceptsPositional: true,
        positionals: [{ name: 'id' }],
        flags: [
          COMMON_FLAGS.json,
        ],
      },
      {
        name: 'remove',
        description: '忘记本地上下文存储注册并删除其本地文件夹',
        acceptsPositional: true,
        positionals: [{ name: 'id' }],
        flags: [
          {
            name: 'yes',
            description: '确认删除本地上下文存储文件夹',
          },
          COMMON_FLAGS.json,
        ],
      },
      {
        name: 'list',
        description: '列出已注册的上下文存储',
        flags: [
          COMMON_FLAGS.json,
        ],
      },
      {
        name: 'ls',
        description: '列出已注册的上下文存储',
        flags: [
          COMMON_FLAGS.json,
        ],
      },
      {
        name: 'doctor',
        description: '检查本地上下文存储注册和元数据',
        acceptsPositional: true,
        positionals: [{ name: 'id', optional: true }],
        flags: [
          COMMON_FLAGS.json,
        ],
      },
    ],
  },
  {
    name: 'initiative',
    description: '创建和列出协调计划',
    flags: [],
    subcommands: [
      {
        name: 'create',
        description: '在上下文存储中创建计划',
        acceptsPositional: true,
        positionals: [{ name: 'id', optional: true }],
        flags: [
          {
            name: 'store',
            description: '来自本地上下文存储注册表的上下文存储 ID',
            takesValue: true,
          },
          {
            name: 'store-path',
            description: '现有本地上下文存储根目录',
            takesValue: true,
          },
          {
            name: 'title',
            description: '计划标题',
            takesValue: true,
          },
          {
            name: 'summary',
            description: '计划摘要',
            takesValue: true,
          },
          COMMON_FLAGS.json,
        ],
      },
      {
        name: 'show',
        description: '显示计划所在位置及如何阅读',
        acceptsPositional: true,
        positionals: [{ name: 'id' }],
        flags: [
          {
            name: 'store',
            description: '来自本地上下文存储注册表的上下文存储 ID',
            takesValue: true,
          },
          {
            name: 'store-path',
            description: '现有本地上下文存储根目录',
            takesValue: true,
          },
          COMMON_FLAGS.json,
        ],
      },
      {
        name: 'list',
        description: '列出跨已注册上下文存储的计划',
        flags: [
          {
            name: 'store',
            description: '来自本地上下文存储注册表的上下文存储 ID',
            takesValue: true,
          },
          {
            name: 'store-path',
            description: '现有本地上下文存储根目录',
            takesValue: true,
          },
          COMMON_FLAGS.json,
        ],
      },
      {
        name: 'ls',
        description: '列出跨已注册上下文存储的计划',
        flags: [
          {
            name: 'store',
            description: '来自本地上下文存储注册表的上下文存储 ID',
            takesValue: true,
          },
          {
            name: 'store-path',
            description: '现有本地上下文存储根目录',
            takesValue: true,
          },
          COMMON_FLAGS.json,
        ],
      },
    ],
  },
  {
    name: 'feedback',
    description: '提交关于 OpenSpec 的反馈',
    acceptsPositional: true,
    positionals: [{ name: 'message' }],
    flags: [
      {
        name: 'body',
        description: '反馈的详细描述',
        takesValue: true,
      },
    ],
  },
  {
    name: 'change',
    description: '管理 OpenSpec 变更提案（已弃用）',
    flags: [],
    subcommands: [
      {
        name: 'show',
        description: '显示变更提案',
        acceptsPositional: true,
        positionalType: 'change-id',
        positionals: [{ name: 'change-name', type: 'change-id', optional: true }],
        flags: [
          COMMON_FLAGS.json,
          {
            name: 'deltas-only',
            description: '仅显示增量（仅 JSON）',
          },
          {
            name: 'requirements-only',
            description: '--deltas-only 的别名（已弃用）',
          },
          COMMON_FLAGS.noInteractive,
        ],
      },
      {
        name: 'list',
        description: '列出所有活动变更（已弃用）',
        flags: [
          COMMON_FLAGS.json,
          {
            name: 'long',
            description: '显示带计数的 ID 和标题',
          },
        ],
      },
      {
        name: 'validate',
        description: '校验变更提案',
        acceptsPositional: true,
        positionalType: 'change-id',
        positionals: [{ name: 'change-name', type: 'change-id', optional: true }],
        flags: [
          COMMON_FLAGS.strict,
          COMMON_FLAGS.jsonValidation,
          COMMON_FLAGS.noInteractive,
        ],
      },
    ],
  },
  {
    name: 'spec',
    description: '管理 OpenSpec 规格',
    flags: [],
    subcommands: [
      {
        name: 'show',
        description: '显示规格',
        acceptsPositional: true,
        positionalType: 'spec-id',
        positionals: [{ name: 'spec-id', type: 'spec-id', optional: true }],
        flags: [
          COMMON_FLAGS.json,
          {
            name: 'requirements',
            description: '仅显示需求，排除场景（仅 JSON）',
          },
          {
            name: 'no-scenarios',
            description: '排除场景内容（仅 JSON）',
          },
          {
            name: 'requirement',
            short: 'r',
            description: '按 ID 显示特定需求（仅 JSON）',
            takesValue: true,
          },
          COMMON_FLAGS.noInteractive,
        ],
      },
      {
        name: 'list',
        description: '列出所有规格',
        flags: [
          COMMON_FLAGS.json,
          {
            name: 'long',
            description: '显示带计数的 ID 和标题',
          },
        ],
      },
      {
        name: 'validate',
        description: '校验规格',
        acceptsPositional: true,
        positionalType: 'spec-id',
        positionals: [{ name: 'spec-id', type: 'spec-id', optional: true }],
        flags: [
          COMMON_FLAGS.strict,
          COMMON_FLAGS.jsonValidation,
          COMMON_FLAGS.noInteractive,
        ],
      },
    ],
  },
  {
    name: 'completion',
    description: '管理 OpenSpec CLI 的 shell 自动补全',
    flags: [],
    subcommands: [
      {
        name: 'generate',
        description: '生成 shell 的自动补全脚本（输出到 stdout）',
        acceptsPositional: true,
        positionalType: 'shell',
        positionals: [{ name: 'shell', type: 'shell', optional: true }],
        flags: [],
      },
      {
        name: 'install',
        description: '安装 shell 的自动补全脚本',
        acceptsPositional: true,
        positionalType: 'shell',
        positionals: [{ name: 'shell', type: 'shell', optional: true }],
        flags: [
          {
            name: 'verbose',
            description: '显示详细安装输出',
          },
        ],
      },
      {
        name: 'uninstall',
        description: '卸载 shell 的自动补全脚本',
        acceptsPositional: true,
        positionalType: 'shell',
        positionals: [{ name: 'shell', type: 'shell', optional: true }],
        flags: [
          {
            name: 'yes',
            short: 'y',
            description: '跳过确认提示',
          },
        ],
      },
    ],
  },
  {
    name: 'config',
    description: '查看和修改全局 OpenSpec 配置',
    flags: [
      {
        name: 'scope',
        description: '配置范围（目前仅支持 "global"）',
        takesValue: true,
        values: ['global'],
      },
    ],
    subcommands: [
      {
        name: 'path',
        description: '显示配置文件位置',
        flags: [],
      },
      {
        name: 'list',
        description: '显示所有当前设置',
        flags: [
          COMMON_FLAGS.json,
        ],
      },
      {
        name: 'get',
        description: '获取特定值（原始值，可脚本化）',
        acceptsPositional: true,
        positionals: [{ name: 'key' }],
        flags: [],
      },
      {
        name: 'set',
        description: '设置值（自动转换类型）',
        acceptsPositional: true,
        positionals: [{ name: 'key' }, { name: 'value' }],
        flags: [
          {
            name: 'string',
            description: '强制将值存储为字符串',
          },
          {
            name: 'allow-unknown',
            description: '允许设置未知键',
          },
        ],
      },
      {
        name: 'unset',
        description: '移除键（恢复为默认值）',
        acceptsPositional: true,
        positionals: [{ name: 'key' }],
        flags: [],
      },
      {
        name: 'reset',
        description: '将配置重置为默认值',
        flags: [
          {
            name: 'all',
            description: '重置所有配置（必需）',
          },
          {
            name: 'yes',
            short: 'y',
            description: '跳过确认提示',
          },
        ],
      },
      {
        name: 'edit',
        description: '在 $EDITOR 中打开配置',
        flags: [],
      },
      {
        name: 'profile',
        description: '配置工作流配置方案（交互式选择器或预设快捷方式）',
        acceptsPositional: true,
        positionals: [{ name: 'preset', optional: true }],
        flags: [],
      },
    ],
  },
  {
    name: 'schema',
    description: '管理工作流模式',
    flags: [],
    subcommands: [
      {
        name: 'which',
        description: '显示模式的解析来源',
        acceptsPositional: true,
        positionalType: 'schema-name',
        positionals: [{ name: 'name', type: 'schema-name', optional: true }],
        flags: [
          COMMON_FLAGS.json,
          {
            name: 'all',
            description: '列出所有模式及其解析来源',
          },
        ],
      },
      {
        name: 'validate',
        description: '校验模式结构和模板',
        acceptsPositional: true,
        positionalType: 'schema-name',
        positionals: [{ name: 'name', type: 'schema-name', optional: true }],
        flags: [
          COMMON_FLAGS.json,
          {
            name: 'verbose',
            description: '显示详细校验步骤',
          },
        ],
      },
      {
        name: 'fork',
        description: '将现有模式复制到项目以进行自定义',
        acceptsPositional: true,
        positionalType: 'schema-name',
        positionals: [
          { name: 'source', type: 'schema-name' },
          { name: 'name', optional: true },
        ],
        flags: [
          COMMON_FLAGS.json,
          {
            name: 'force',
            description: '覆盖现有目标',
          },
        ],
      },
      {
        name: 'init',
        description: '创建新的项目本地模式',
        acceptsPositional: true,
        positionals: [{ name: 'name' }],
        flags: [
          COMMON_FLAGS.json,
          {
            name: 'description',
            description: '模式描述',
            takesValue: true,
          },
          {
            name: 'artifacts',
            description: '逗号分隔的制品 ID',
            takesValue: true,
          },
          {
            name: 'default',
            description: '设置为项目默认模式',
          },
          {
            name: 'no-default',
            description: '不提示设置为默认',
          },
          {
            name: 'force',
            description: '覆盖现有模式',
          },
        ],
      },
    ],
  },
];
