/**
 * 制品工作流命令的共享类型与工具
 *
 * 本模块包含多个制品工作流命令共用的类型、常量和校验辅助函数。
 */

import chalk from 'chalk';
import path from 'path';
import * as fs from 'fs';
import { getSchemaDir, listSchemas } from '../../core/artifact-graph/index.js';
import type { InitiativeLink } from '../../core/change-metadata/index.js';
import { validateChangeName } from '../../utils/change-utils.js';

// -----------------------------------------------------------------------------
// 类型
// -----------------------------------------------------------------------------

export interface TaskItem {
  id: string;
  description: string;
  done: boolean;
}

export interface ApplyInstructions {
  changeName: string;
  changeDir: string;
  schemaName: string;
  initiative?: InitiativeLink;
  contextFiles: Record<string, string[]>;
  progress: {
    total: number;
    complete: number;
    remaining: number;
  };
  tasks: TaskItem[];
  state: 'blocked' | 'all_done' | 'ready';
  missingArtifacts?: string[];
  instruction: string;
}

// -----------------------------------------------------------------------------
// 常量
// -----------------------------------------------------------------------------

export const DEFAULT_SCHEMA = 'spec-driven';

// -----------------------------------------------------------------------------
// 工具函数
// -----------------------------------------------------------------------------

/**
 * 检查是否通过 NO_COLOR 环境变量或 --no-color 标志禁用了彩色输出。
 */
export function isColorDisabled(): boolean {
  return process.env.NO_COLOR === '1' || process.env.NO_COLOR === 'true';
}

/**
 * 根据状态获取对应的颜色函数。
 */
export function getStatusColor(status: 'done' | 'ready' | 'blocked'): (text: string) => string {
  if (isColorDisabled()) {
    return (text: string) => text;
  }
  switch (status) {
    case 'done':
      return chalk.green;
    case 'ready':
      return chalk.yellow;
    case 'blocked':
      return chalk.red;
  }
}

/**
 * 获取制品的状态指示符。
 */
export function getStatusIndicator(status: 'done' | 'ready' | 'blocked'): string {
  const color = getStatusColor(status);
  switch (status) {
    case 'done':
      return color('[x]');
    case 'ready':
      return color('[ ]');
    case 'blocked':
      return color('[-]');
  }
}

/**
 * 返回 openspec/changes/ 下可用变更目录名的列表。
 * 排除 archive 目录和隐藏目录。
 */
export async function getAvailableChanges(
  projectRoot: string,
  changesDir = path.join(projectRoot, 'openspec', 'changes')
): Promise<string[]> {
  const changesPath = changesDir;
  try {
    const entries = await fs.promises.readdir(changesPath, { withFileTypes: true });
    return entries
      .filter((e) => e.isDirectory() && e.name !== 'archive' && !e.name.startsWith('.'))
      .map((e) => e.name);
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}

/**
 * 校验变更是否存在；若不存在则抛出包含可用变更列表的错误。
 * 直接检查目录是否存在，以支持仅有骨架（尚无 proposal.md）的变更。
 */
export async function validateChangeExists(
  changeName: string | undefined,
  projectRoot: string,
  changesDir = path.join(projectRoot, 'openspec', 'changes')
): Promise<string> {
  if (!changeName) {
    const available = await getAvailableChanges(projectRoot, changesDir);
    if (available.length === 0) {
      throw new Error('未找到任何变更。使用 openspec new change <name> 创建一个。');
    }
    throw new Error(
      `缺少必需的 --change 选项。可用的变更：\n  ${available.join('\n  ')}`
    );
  }

  // 校验变更名称格式，防止路径穿越
  const nameValidation = validateChangeName(changeName);
  if (!nameValidation.valid) {
    throw new Error(`变更名称 '${changeName}' 无效：${nameValidation.error}`);
  }

  // 直接检查目录是否存在
  const changePath = path.join(changesDir, changeName);
  const exists = fs.existsSync(changePath) && fs.statSync(changePath).isDirectory();

  if (!exists) {
    const available = await getAvailableChanges(projectRoot, changesDir);
    if (available.length === 0) {
      throw new Error(
        `未找到变更 '${changeName}'。尚无任何变更。使用 openspec new change <name> 创建一个。`
      );
    }
    throw new Error(
      `未找到变更 '${changeName}'。可用的变更：\n  ${available.join('\n  ')}`
    );
  }

  return changeName;
}

/**
 * 校验 Schema 是否存在；若不存在则抛出包含可用 Schema 列表的错误。
 *
 * @param schemaName - 要校验的 Schema 名称
 * @param projectRoot - 可选的项目根路径，用于解析项目本地的 Schema
 */
export function validateSchemaExists(schemaName: string, projectRoot?: string): string {
  const schemaDir = getSchemaDir(schemaName, projectRoot);
  if (!schemaDir) {
    const availableSchemas = listSchemas(projectRoot);
    throw new Error(
      `未找到 Schema '${schemaName}'。可用的 Schema：\n  ${availableSchemas.join('\n  ')}`
    );
  }
  return schemaName;
}
