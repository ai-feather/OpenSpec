/**
 * 命令生成类型
 *
 * 与工具无关的命令生成接口。
 * 这些类型将"生成什么"与"如何格式化"分离开来。
 */

/**
 * 与工具无关的命令数据。
 * 表示命令的内容，不包含任何特定工具的格式信息。
 */
export interface CommandContent {
  /** 命令标识符（例如：'explore', 'apply', 'new'） */
  id: string;
  /** 可读名称（例如：'OpenSpec Explore'） */
  name: string;
  /** 命令用途的简要描述 */
  description: string;
  /** 分组分类（例如：'Workflow'） */
  category: string;
  /** 标签字符串数组 */
  tags: string[];
  /** 命令指令内容（正文文本） */
  body: string;
}

/**
 * 每个工具对应的格式化策略。
 * 每个 AI 工具实现此接口以处理其特定的文件路径
 * 和前置元数据格式要求。
 */
export interface ToolCommandAdapter {
  /** 工具标识符，与 AIToolOption.value 匹配（例如：'claude', 'cursor'） */
  toolId: string;
  /**
   * 返回命令对应的文件路径。
   * @param commandId - 命令标识符（例如：'explore'）
   * @returns 相对于项目根目录的路径（例如：'.claude/commands/opsx/explore.md'）。
   *          对于全局作用域的提示工具（例如：Codex），可能是绝对路径。
   */
  getFilePath(commandId: string): string;
  /**
   * 格式化包含前置元数据在内的完整文件内容。
   * @param content - 与工具无关的命令内容
   * @returns 可直接写入的完整文件内容
   */
  formatFile(content: CommandContent): string;
}

/**
 * 生成命令文件的结果。
 */
export interface GeneratedCommand {
  /** 相对于项目根目录的文件路径，或全局作用域工具的绝对路径 */
  path: string;
  /** 完整的文件内容（前置元数据 + 正文） */
  fileContent: string;
}
