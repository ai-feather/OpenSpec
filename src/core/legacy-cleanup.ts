/**
 * 遗留清理模块，用于在迁移到基于技能的工作流期间
 * 检测并移除先前 init 版本的 OpenSpec 制品。
 */

import path from 'path';
import { promises as fs } from 'fs';
import chalk from 'chalk';
import { FileSystemUtils, removeMarkerBlock as removeMarkerBlockUtil } from '../utils/file-system.js';
import { OPENSPEC_MARKERS } from './config.js';

/**
 * 旧版 ToolRegistry 的遗留配置文件名。
 * 这些是在项目根目录使用 OpenSpec 标记创建的配置文件。
 */
export const LEGACY_CONFIG_FILES = [
  'CLAUDE.md',
  'CLINE.md',
  'CODEBUDDY.md',
  'COSTRICT.md',
  'QODER.md',
  'IFLOW.md',
  'AGENTS.md', // 根目录 AGENTS.md（非 openspec/AGENTS.md）
  'QWEN.md',
] as const;

/**
 * 旧版 SlashCommandRegistry 的遗留斜杠命令路径模式。
 * 这些将 toolId 映射到遗留命令创建位置的路径模式。
 * 某些工具使用目录结构，其他使用独立文件。
 */
export const LEGACY_SLASH_COMMAND_PATHS: Record<string, LegacySlashCommandPattern> = {
  // 基于目录: .tooldir/commands/openspec/ 或 .tooldir/commands/openspec/*.md
  'claude': { type: 'directory', path: '.claude/commands/openspec' },
  'codebuddy': { type: 'directory', path: '.codebuddy/commands/openspec' },
  'qoder': { type: 'directory', path: '.qoder/commands/openspec' },
  'lingma': { type: 'directory', path: '.lingma/commands/openspec' },
  'crush': { type: 'directory', path: '.crush/commands/openspec' },
  'gemini': { type: 'directory', path: '.gemini/commands/openspec' },
  'costrict': { type: 'directory', path: '.cospec/openspec/commands' },

  // 基于文件: commands/workflows/prompts 文件夹中的独立 openspec-*.md 文件
  'cursor': { type: 'files', pattern: '.cursor/commands/openspec-*.md' },
  'windsurf': { type: 'files', pattern: '.windsurf/workflows/openspec-*.md' },
  'kilocode': { type: 'files', pattern: '.kilocode/workflows/openspec-*.md' },
  'kiro': { type: 'files', pattern: '.kiro/prompts/openspec-*.prompt.md' },
  'github-copilot': { type: 'files', pattern: '.github/prompts/openspec-*.prompt.md' },
  'amazon-q': { type: 'files', pattern: '.amazonq/prompts/openspec-*.md' },
  'cline': { type: 'files', pattern: '.clinerules/workflows/openspec-*.md' },
  'roocode': { type: 'files', pattern: '.roo/commands/openspec-*.md' },
  'auggie': { type: 'files', pattern: '.augment/commands/openspec-*.md' },
  'factory': { type: 'files', pattern: '.factory/commands/openspec-*.md' },
  'opencode': { type: 'files', pattern: ['.opencode/command/opsx-*.md', '.opencode/command/openspec-*.md'] },
  'continue': { type: 'files', pattern: '.continue/prompts/openspec-*.prompt' },
  'antigravity': { type: 'files', pattern: '.agent/workflows/openspec-*.md' },
  'iflow': { type: 'files', pattern: '.iflow/commands/openspec-*.md' },
  'junie': { type: 'files', pattern: ['.junie/commands/opsx-*.md', '.junie/commands/openspec-*.md'] },
  'qwen': { type: 'files', pattern: '.qwen/commands/openspec-*.toml' },
  'codex': { type: 'files', pattern: '.codex/prompts/openspec-*.md' },
};

/**
 * 遗留斜杠命令的模式类型
 */
export interface LegacySlashCommandPattern {
  type: 'directory' | 'files';
  path?: string; // 用于 directory 类型
  pattern?: string | string[]; // 用于 files 类型（glob 模式或模式数组）
}

/**
 * 遗留制品检测结果
 */
export interface LegacyDetectionResult {
  /** 检测到带有 OpenSpec 标记的配置文件 */
  configFiles: string[];
  /** 要更新的配置文件（仅移除标记，永不删除） */
  configFilesToUpdate: string[];
  /** 发现的遗留斜杠命令目录 */
  slashCommandDirs: string[];
  /** 发现的遗留斜杠命令文件（用于基于文件的工具） */
  slashCommandFiles: string[];
  /** openspec/AGENTS.md 是否存在 */
  hasOpenspecAgents: boolean;
  /** openspec/project.md 是否存在（保留，仅显示迁移提示） */
  hasProjectMd: boolean;
  /** 根目录 AGENTS.md 是否包含 OpenSpec 标记 */
  hasRootAgentsWithMarkers: boolean;
  /** 是否发现了任何遗留制品 */
  hasLegacyArtifacts: boolean;
}

/**
 * 检测项目中所有遗留的 OpenSpec 制品。
 *
 * @param projectPath - 项目的根路径
 * @returns 包含所有找到的遗留制品的检测结果
 */
export async function detectLegacyArtifacts(
  projectPath: string
): Promise<LegacyDetectionResult> {
  const result: LegacyDetectionResult = {
    configFiles: [],
    configFilesToUpdate: [],
    slashCommandDirs: [],
    slashCommandFiles: [],
    hasOpenspecAgents: false,
    hasProjectMd: false,
    hasRootAgentsWithMarkers: false,
    hasLegacyArtifacts: false,
  };

  // 检测遗留配置文件
  const configResult = await detectLegacyConfigFiles(projectPath);
  result.configFiles = configResult.allFiles;
  result.configFilesToUpdate = configResult.filesToUpdate;

  // 检测遗留斜杠命令
  const slashResult = await detectLegacySlashCommands(projectPath);
  result.slashCommandDirs = slashResult.directories;
  result.slashCommandFiles = slashResult.files;

  // 检测遗留结构文件
  const structureResult = await detectLegacyStructureFiles(projectPath);
  result.hasOpenspecAgents = structureResult.hasOpenspecAgents;
  result.hasProjectMd = structureResult.hasProjectMd;
  result.hasRootAgentsWithMarkers = structureResult.hasRootAgentsWithMarkers;

  // 判断是否存在任何遗留制品
  result.hasLegacyArtifacts =
    result.configFiles.length > 0 ||
    result.slashCommandDirs.length > 0 ||
    result.slashCommandFiles.length > 0 ||
    result.hasOpenspecAgents ||
    result.hasRootAgentsWithMarkers ||
    result.hasProjectMd;

  return result;
}

/**
 * 检测带有 OpenSpec 标记的遗留配置文件。
 * 所有带标记的配置文件都是更新候选（仅移除标记）。
 * 配置文件永远不会被删除 - 它们属于用户的项目根目录。
 *
 * @param projectPath - 项目的根路径
 * @returns 包含所有找到的文件和待更新文件的对象
 */
export async function detectLegacyConfigFiles(
  projectPath: string
): Promise<{
  allFiles: string[];
  filesToUpdate: string[];
}> {
  const allFiles: string[] = [];
  const filesToUpdate: string[] = [];

  for (const fileName of LEGACY_CONFIG_FILES) {
    const filePath = FileSystemUtils.joinPath(projectPath, fileName);

    if (await FileSystemUtils.fileExists(filePath)) {
      const content = await FileSystemUtils.readFile(filePath);

      if (hasOpenSpecMarkers(content)) {
        allFiles.push(fileName);
        filesToUpdate.push(fileName); // 始终更新，永不删除配置文件
      }
    }
  }

  return { allFiles, filesToUpdate };
}

/**
 * 检测遗留斜杠命令目录和文件。
 *
 * @param projectPath - 项目的根路径
 * @returns 包含找到的目录和独立文件的对象
 */
export async function detectLegacySlashCommands(
  projectPath: string
): Promise<{
  directories: string[];
  files: string[];
}> {
  const directories: string[] = [];
  const files: string[] = [];

  for (const [toolId, pattern] of Object.entries(LEGACY_SLASH_COMMAND_PATHS)) {
    if (pattern.type === 'directory' && pattern.path) {
      const dirPath = FileSystemUtils.joinPath(projectPath, pattern.path);
      if (await FileSystemUtils.directoryExists(dirPath)) {
        directories.push(pattern.path);
      }
    } else if (pattern.type === 'files' && pattern.pattern) {
      // 对于基于文件的模式，检查独立文件
      const patterns = Array.isArray(pattern.pattern) ? pattern.pattern : [pattern.pattern];
      for (const p of patterns) {
        const foundFiles = await findLegacySlashCommandFiles(projectPath, p);
        files.push(...foundFiles);
      }
    }
  }

  return { directories, files };
}

/**
 * 查找匹配 glob 模式的遗留斜杠命令文件。
 *
 * @param projectPath - 项目的根路径
 * @param pattern - Glob 模式，如 '.cursor/commands/openspec-*.md'
 * @returns 相对于 projectPath 的匹配文件路径数组
 */
async function findLegacySlashCommandFiles(
  projectPath: string,
  pattern: string
): Promise<string[]> {
  const foundFiles: string[] = [];

  // 从 glob 中提取目录和文件模式
  // 处理正斜杠和反斜杠以兼容 Windows
  const lastForwardSlash = pattern.lastIndexOf('/');
  const lastBackSlash = pattern.lastIndexOf('\\');
  const lastSeparator = Math.max(lastForwardSlash, lastBackSlash);
  const dirPart = pattern.substring(0, lastSeparator);
  const filePart = pattern.substring(lastSeparator + 1);

  const dirPath = FileSystemUtils.joinPath(projectPath, dirPart);

  if (!(await FileSystemUtils.directoryExists(dirPath))) {
    return foundFiles;
  }

  try {
    const entries = await fs.readdir(dirPath);

    // 将 glob 模式转换为正则表达式
    // openspec-*.md -> /^openspec-.*\.md$/
    // openspec-*.prompt.md -> /^openspec-.*\.prompt\.md$/
    // openspec-*.toml -> /^openspec-.*\.toml$/
    const regexPattern = filePart
      .replace(/[.+^${}()|[\]\\]/g, '\\$&') // 转义正则特殊字符，但保留 *
      .replace(/\*/g, '.*'); // 将 * 替换为 .*
    const regex = new RegExp(`^${regexPattern}$`);

    for (const entry of entries) {
      if (regex.test(entry)) {
        // 使用正斜杠以保持相对路径的一致性（跨平台）
        const normalizedDir = dirPart.replace(/\\/g, '/');
        foundFiles.push(`${normalizedDir}/${entry}`);
      }
    }
  } catch {
    // 目录不存在或无法读取
  }

  return foundFiles;
}

/**
 * 检测遗留的 OpenSpec 结构文件（AGENTS.md 和 project.md）。
 *
 * @param projectPath - 项目的根路径
 * @returns 包含结构文件检测结果的对象
 */
export async function detectLegacyStructureFiles(
  projectPath: string
): Promise<{
  hasOpenspecAgents: boolean;
  hasProjectMd: boolean;
  hasRootAgentsWithMarkers: boolean;
}> {
  let hasOpenspecAgents = false;
  let hasProjectMd = false;
  let hasRootAgentsWithMarkers = false;

  // 检查 openspec/AGENTS.md
  const openspecAgentsPath = FileSystemUtils.joinPath(projectPath, 'openspec', 'AGENTS.md');
  hasOpenspecAgents = await FileSystemUtils.fileExists(openspecAgentsPath);

  // 检查 openspec/project.md（用于迁移提示，不会被删除）
  const projectMdPath = FileSystemUtils.joinPath(projectPath, 'openspec', 'project.md');
  hasProjectMd = await FileSystemUtils.fileExists(projectMdPath);

  // 检查根目录 AGENTS.md 是否包含 OpenSpec 标记
  const rootAgentsPath = FileSystemUtils.joinPath(projectPath, 'AGENTS.md');
  if (await FileSystemUtils.fileExists(rootAgentsPath)) {
    const content = await FileSystemUtils.readFile(rootAgentsPath);
    hasRootAgentsWithMarkers = hasOpenSpecMarkers(content);
  }

  return { hasOpenspecAgents, hasProjectMd, hasRootAgentsWithMarkers };
}

/**
 * 检查内容是否包含 OpenSpec 标记。
 *
 * @param content - 要检查的文件内容
 * @returns 如果同时存在开始和结束标记则返回 true
 */
export function hasOpenSpecMarkers(content: string): boolean {
  return (
    content.includes(OPENSPEC_MARKERS.start) && content.includes(OPENSPEC_MARKERS.end)
  );
}

/**
 * 检查文件内容是否 100% 为 OpenSpec 内容（标记外仅有空白字符）。
 *
 * @param content - 要检查的文件内容
 * @returns 如果标记外的内容仅为空白字符则返回 true
 */
export function isOnlyOpenSpecContent(content: string): boolean {
  const startIndex = content.indexOf(OPENSPEC_MARKERS.start);
  const endIndex = content.indexOf(OPENSPEC_MARKERS.end);

  if (startIndex === -1 || endIndex === -1 || endIndex <= startIndex) {
    return false;
  }

  const before = content.substring(0, startIndex);
  const after = content.substring(endIndex + OPENSPEC_MARKERS.end.length);

  return before.trim() === '' && after.trim() === '';
}

/**
 * 从文件内容中移除 OpenSpec 标记块。
 * 仅移除位于独立行上的标记（忽略行内提及）。
 * 清理移除后可能产生的双空行。
 *
 * @param content - 包含 OpenSpec 标记的文件内容
 * @returns 移除标记块后的内容
 */
export function removeMarkerBlock(content: string): string {
  return removeMarkerBlockUtil(content, OPENSPEC_MARKERS.start, OPENSPEC_MARKERS.end);
}

/**
 * 清理操作结果
 */
export interface CleanupResult {
  /** 被完整删除的文件 */
  deletedFiles: string[];
  /** 被移除标记块的文件 */
  modifiedFiles: string[];
  /** 被删除的目录 */
  deletedDirs: string[];
  /** project.md 是否存在且需要手动迁移 */
  projectMdNeedsMigration: boolean;
  /** 如果有操作失败，包含错误消息 */
  errors: string[];
}

/**
 * 从项目中清理遗留的 OpenSpec 制品。
 * 保留 openspec/project.md（显示迁移提示而非删除）。
 *
 * @param projectPath - 项目的根路径
 * @param detection - detectLegacyArtifacts 的检测结果
 * @returns 包含操作摘要的清理结果
 */
export async function cleanupLegacyArtifacts(
  projectPath: string,
  detection: LegacyDetectionResult
): Promise<CleanupResult> {
  const result: CleanupResult = {
    deletedFiles: [],
    modifiedFiles: [],
    deletedDirs: [],
    projectMdNeedsMigration: detection.hasProjectMd,
    errors: [],
  };

  // 从配置文件中移除标记块（永远不删除配置文件）
  // 如 CLAUDE.md、AGENTS.md 等配置文件属于用户的项目根目录
  for (const fileName of detection.configFilesToUpdate) {
    const filePath = FileSystemUtils.joinPath(projectPath, fileName);
    try {
      const content = await FileSystemUtils.readFile(filePath);
      const newContent = removeMarkerBlock(content);
      // 始终写入文件，即使为空 - 永远不删除用户配置文件
      await FileSystemUtils.writeFile(filePath, newContent);
      result.modifiedFiles.push(fileName);
    } catch (error: any) {
      result.errors.push(`修改 ${fileName} 失败: ${error.message}`);
    }
  }

  // 删除遗留斜杠命令目录（这些 100% 由 OpenSpec 管理）
  for (const dirPath of detection.slashCommandDirs) {
    const fullPath = FileSystemUtils.joinPath(projectPath, dirPath);
    try {
      await fs.rm(fullPath, { recursive: true, force: true });
      result.deletedDirs.push(dirPath);
    } catch (error: any) {
      result.errors.push(`删除目录 ${dirPath} 失败: ${error.message}`);
    }
  }

  // 删除遗留斜杠命令文件（这些 100% 由 OpenSpec 管理）
  for (const filePath of detection.slashCommandFiles) {
    const fullPath = FileSystemUtils.joinPath(projectPath, filePath);
    try {
      await fs.unlink(fullPath);
      result.deletedFiles.push(filePath);
    } catch (error: any) {
      result.errors.push(`删除 ${filePath} 失败: ${error.message}`);
    }
  }

  // 删除 openspec/AGENTS.md（位于 openspec/ 内，由 OpenSpec 管理）
  if (detection.hasOpenspecAgents) {
    const agentsPath = FileSystemUtils.joinPath(projectPath, 'openspec', 'AGENTS.md');
    if (await FileSystemUtils.fileExists(agentsPath)) {
      try {
        await fs.unlink(agentsPath);
        result.deletedFiles.push('openspec/AGENTS.md');
      } catch (error: any) {
        result.errors.push(`删除 openspec/AGENTS.md 失败: ${error.message}`);
      }
    }
  }

  // 处理根目录 AGENTS.md 中的 OpenSpec 标记 - 仅移除标记，永不删除
  // 注意: 根目录 AGENTS.md 通过上方 configFilesToUpdate 处理（它在 LEGACY_CONFIG_FILES 中）
  // hasRootAgentsWithMarkers 标志仅用于检测，清理通过 configFilesToUpdate 进行

  return result;
}

/**
 * 生成用于显示的清理摘要消息。
 *
 * @param result - cleanupLegacyArtifacts 的清理结果
 * @returns 用于控制台输出的格式化摘要字符串
 */
export function formatCleanupSummary(result: CleanupResult): string {
  const lines: string[] = [];

  if (result.deletedFiles.length > 0 || result.deletedDirs.length > 0 || result.modifiedFiles.length > 0) {
    lines.push('已清理遗留文件:');

    for (const file of result.deletedFiles) {
      lines.push(`  ✓ 已移除 ${file}`);
    }

    for (const dir of result.deletedDirs) {
      lines.push(`  ✓ 已移除 ${dir}/ (已由 /opsx:* 替代)`);
    }

    for (const file of result.modifiedFiles) {
      lines.push(`  ✓ 已从 ${file} 中移除 OpenSpec 标记`);
    }
  }

  if (result.projectMdNeedsMigration) {
    if (lines.length > 0) {
      lines.push('');
    }
    lines.push(formatProjectMdMigrationHint());
  }

  if (result.errors.length > 0) {
    if (lines.length > 0) {
      lines.push('');
    }
    lines.push('清理过程中的错误:');
    for (const error of result.errors) {
      lines.push(`  ⚠ ${error}`);
    }
  }

  return lines.join('\n');
}

/**
 * 构建待移除文件列表及说明。
 * 仅包含 OpenSpec 管理的文件（斜杠命令、openspec/AGENTS.md）。
 * 如 CLAUDE.md、AGENTS.md 等配置文件永远不会被删除。
 *
 * @param detection - detectLegacyArtifacts 的检测结果
 * @returns 包含路径和说明的对象数组
 */
function buildRemovalsList(detection: LegacyDetectionResult): Array<{ path: string; explanation: string }> {
  const removals: Array<{ path: string; explanation: string }> = [];

  // 斜杠命令目录（这些 100% 由 OpenSpec 管理）
  for (const dir of detection.slashCommandDirs) {
    // 按正斜杠和反斜杠分割以兼容 Windows
    const toolDir = dir.split(/[\/\\]/)[0];
    removals.push({ path: dir + '/', explanation: `已由 ${toolDir}/skills/ 替代` });
  }

  // 斜杠命令文件（这些 100% 由 OpenSpec 管理）
  for (const file of detection.slashCommandFiles) {
    removals.push({ path: file, explanation: '已由 skills/ 替代' });
  }

  // openspec/AGENTS.md（位于 openspec/ 内，由 OpenSpec 管理）
  if (detection.hasOpenspecAgents) {
    removals.push({ path: 'openspec/AGENTS.md', explanation: '已过时的工作流文件' });
  }

  // 注意: 配置文件（CLAUDE.md、AGENTS.md 等）永远不会出现在移除列表中
  // 它们始终进入更新列表，仅移除标记

  return removals;
}

/**
 * 构建待更新文件列表及说明。
 * 包含所有带标记的配置文件 - 移除标记，文件永不删除。
 *
 * @param detection - detectLegacyArtifacts 的检测结果
 * @returns 包含路径和说明的对象数组
 */
function buildUpdatesList(detection: LegacyDetectionResult): Array<{ path: string; explanation: string }> {
  const updates: Array<{ path: string; explanation: string }> = [];

  // 所有带标记的配置文件都会被更新（移除标记，保留文件）
  for (const file of detection.configFilesToUpdate) {
    updates.push({ path: file, explanation: '移除 OpenSpec 标记' });
  }

  return updates;
}

/**
 * 生成清理前显示的检测摘要消息。
 * 按操作类型分组文件: 移除、更新和手动迁移。
 *
 * @param detection - detectLegacyArtifacts 的检测结果
 * @returns 显示发现内容的格式化摘要字符串
 */
export function formatDetectionSummary(detection: LegacyDetectionResult): string {
  const lines: string[] = [];

  const removals = buildRemovalsList(detection);
  const updates = buildUpdatesList(detection);

  // 如果无需显示内容，返回空
  if (removals.length === 0 && updates.length === 0 && !detection.hasProjectMd) {
    return '';
  }

  // 标题 - 友好的升级消息
  lines.push(chalk.bold('升级到新版 OpenSpec'));
  lines.push('');
  lines.push('OpenSpec 现在使用智能体技能，这是编程智能体的新兴标准。');
  lines.push('这简化了您的设置，同时保持一切正常工作');
  lines.push('');

  // 第 1 部分: 待移除文件（无需保留用户内容）
  if (removals.length > 0) {
    lines.push(chalk.bold('待移除文件'));
    lines.push(chalk.dim('无需保留用户内容:'));
    for (const { path } of removals) {
      lines.push(`  • ${path}`);
    }
  }

  // 第 2 部分: 待更新文件（移除标记，保留内容）
  if (updates.length > 0) {
    if (removals.length > 0) lines.push('');
    lines.push(chalk.bold('待更新文件'));
    lines.push(chalk.dim('将移除 OpenSpec 标记，您的内容将被保留:'));
    for (const { path } of updates) {
      lines.push(`  • ${path}`);
    }
  }

  // 第 3 部分: 手动迁移（project.md）
  if (detection.hasProjectMd) {
    if (removals.length > 0 || updates.length > 0) lines.push('');
    lines.push(formatProjectMdMigrationHint());
  }

  return lines.join('\n');
}

/**
 * 从检测到的遗留制品中提取工具 ID。
 * 使用 LEGACY_SLASH_COMMAND_PATHS 将路径映射回工具 ID。
 *
 * @param detection - detectLegacyArtifacts 的检测结果
 * @returns 拥有遗留制品的工具 ID 数组
 */
export function getToolsFromLegacyArtifacts(detection: LegacyDetectionResult): string[] {
  const tools = new Set<string>();

  // 将目录匹配到工具 ID
  for (const dir of detection.slashCommandDirs) {
    for (const [toolId, pattern] of Object.entries(LEGACY_SLASH_COMMAND_PATHS)) {
      if (pattern.type === 'directory' && pattern.path === dir) {
        tools.add(toolId);
        break;
      }
    }
  }

  // 使用 glob 模式将文件匹配到工具 ID
  for (const file of detection.slashCommandFiles) {
    // 规范化文件路径使用正斜杠以保持一致匹配（兼容 Windows）
    const normalizedFile = file.replace(/\\/g, '/');
    for (const [toolId, pattern] of Object.entries(LEGACY_SLASH_COMMAND_PATHS)) {
      if (pattern.type === 'files' && pattern.pattern) {
        // 将 glob 模式转换为正则表达式进行匹配
        // 例如 '.cursor/commands/openspec-*.md' -> /^\.cursor\/commands\/openspec-.*\.md$/
        const patterns = Array.isArray(pattern.pattern) ? pattern.pattern : [pattern.pattern];
        let matched = false;
        for (const p of patterns) {
          const regexPattern = p
            .replace(/[.+^${}()|[\]\\]/g, '\\$&') // 转义正则特殊字符，但保留 *
            .replace(/\*/g, '.*'); // 将 * 替换为 .*
          const regex = new RegExp(`^${regexPattern}$`);
          if (regex.test(normalizedFile)) {
            tools.add(toolId);
            matched = true;
            break;
          }
        }
        if (matched) break;
      }
    }
  }

  return Array.from(tools);
}

/**
 * 生成 project.md 的迁移提示消息。
 * 当 project.md 存在且需要手动迁移到 config.yaml 时显示。
 *
 * @returns 用于控制台输出的格式化迁移提示字符串
 */
export function formatProjectMdMigrationHint(): string {
  const lines: string[] = [];
  lines.push(chalk.yellow.bold('需要您的关注'));
  lines.push('  • openspec/project.md');
  lines.push(chalk.dim('    我们不会删除此文件。它可能包含有用的项目上下文。'));
  lines.push('');
  lines.push(chalk.dim('    新的 openspec/config.yaml 有一个 "context:" 部分用于规划'));
  lines.push(chalk.dim('    上下文。这包含在每个 OpenSpec 请求中，比旧的'));
  lines.push(chalk.dim('    project.md 方式更可靠。'));
  lines.push('');
  lines.push(chalk.dim('    请检查 project.md，将有用内容移至 config.yaml 的 context'));
  lines.push(chalk.dim('    部分，准备好后删除该文件。'));
  return lines.join('\n');
}
