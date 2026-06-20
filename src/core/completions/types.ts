import { SupportedShell } from '../../utils/shell-detection.js';

/**
 * 命令行标志/选项的定义
 */
export interface FlagDefinition {
  /**
   * 不带破折号的标志名称（例如 "json"、"strict"、"no-interactive"）
   */
  name: string;

  /**
   * 不带破折号的短标志名称（例如 "-y" 的 "y"）
   */
  short?: string;

  /**
   * 标志作用的可读描述
   */
  description: string;

  /**
   * 标志是否接受参数值
   */
  takesValue?: boolean;

  /**
   * 标志的可能值（用于补全建议）
   */
  values?: string[];
}

export type PositionalType =
  | 'change-id'
  | 'spec-id'
  | 'change-or-spec-id'
  | 'path'
  | 'shell'
  | 'schema-name';

/**
 * 位置参数的定义。
 */
export interface PositionalDefinition {
  /**
   * 在生成的 shell 元数据中使用的位置参数名称。
   */
  name: string;

  /**
   * 用于动态补全的位置参数类型。
   */
  type?: PositionalType;

  /**
   * 此位置参数在 CLI 语法中是否可选。
   */
  optional?: boolean;
}

/**
 * CLI 命令的定义
 */
export interface CommandDefinition {
  /**
   * 命令名称（例如 "init"、"validate"、"show"）
   */
  name: string;

  /**
   * 命令的可读描述
   */
  description: string;

  /**
   * 此命令支持的标志/选项
   */
  flags: FlagDefinition[];

  /**
   * 子命令（例如 "change show"、"spec validate"）
   */
  subcommands?: CommandDefinition[];

  /**
   * 此命令是否接受位置参数（例如项目名称、路径）
   */
  acceptsPositional?: boolean;

  /**
   * 用于动态补全的位置参数类型
   * - 'change-id': 使用活动变更 ID 补全
   * - 'spec-id': 使用规格 ID 补全
   * - 'change-or-spec-id': 使用变更和规格两者补全
   * - 'path': 使用文件路径补全
   * - 'shell': 使用受支持的 shell 名称补全
   * - 'schema-name': 使用可用模式名称补全
   * - undefined: 无特定补全
   */
  positionalType?: PositionalType;

  /**
   * 当命令接受多个位置参数时的有序位置参数。
   */
  positionals?: PositionalDefinition[];
}

/**
 * Shell 特定的自动补全脚本生成器接口
 */
export interface CompletionGenerator {
  /**
   * 此生成器针对的 shell 类型
   */
  readonly shell: SupportedShell;

  /**
   * 生成自动补全脚本内容
   *
   * @param commands - 要为其生成补全的命令定义
   * @returns Shell 特定的自动补全脚本字符串
   */
  generate(commands: CommandDefinition[]): string;
}
