/**
 * 命令生成模块
 *
 * 具有特定工具适配器的通用命令生成系统。
 *
 * 用法：
 * ```typescript
 * import { generateCommands, CommandAdapterRegistry, type CommandContent } from './command-generation/index.js';
 *
 * const contents: CommandContent[] = [...];
 * const adapter = CommandAdapterRegistry.get('cursor');
 * if (adapter) {
 *   const commands = generateCommands(contents, adapter);
 *   // 将命令写入磁盘
 * }
 * ```
 */

// 类型
export type {
  CommandContent,
  ToolCommandAdapter,
  GeneratedCommand,
} from './types.js';

// 注册表
export { CommandAdapterRegistry } from './registry.js';

// 生成器函数
export { generateCommand, generateCommands } from './generator.js';

// 适配器（如需直接访问）
export { claudeAdapter, cursorAdapter, windsurfAdapter } from './adapters/index.js';
