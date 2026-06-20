import path from 'path';
import { FileSystemUtils } from './file-system.js';
import { writeChangeMetadata, validateSchemaName } from './change-metadata.js';
import { readProjectConfig } from '../core/project-config.js';
import type { ChangeMetadata } from '../core/change-metadata/index.js';

const DEFAULT_SCHEMA = 'spec-driven';

/**
 * 创建变更的选项。
 */
export interface CreateChangeOptions {
  /** 要使用的工作流模式（默认：'spec-driven'） */
  schema?: string;
  /** 当没有显式模式或项目配置时使用的默认模式 */
  defaultSchema?: string;
  /** 应包含变更目录的目录 */
  changesDir?: string;
  /** 要持久化到变更的 .openspec.yaml 中的额外元数据 */
  metadata?: Partial<Pick<ChangeMetadata, 'goal' | 'affected_areas' | 'initiative'>>;
}

/**
 * 创建变更的结果。
 */
export interface CreateChangeResult {
  /** 实际使用的模式（从选项、配置或默认值解析） */
  schema: string;
  /** 创建的变更目录的绝对路径 */
  changeDir: string;
}

/**
 * 校验变更名称的结果。
 */
export interface ValidationResult {
  valid: boolean;
  error?: string;
}

/**
 * 校验变更名称是否遵循 kebab-case 约定。
 *
 * 有效名称：
 * - 以小写字母开头
 * - 仅包含小写字母、数字和连字符
 * - 不以连字符开头或结尾
 * - 不包含连续连字符
 *
 * @param name - 要校验的变更名称
 * @returns 校验结果，`valid: true` 或 `valid: false` 附带错误消息
 *
 * @example
 * validateChangeName('add-auth') // { valid: true }
 * validateChangeName('Add-Auth') // { valid: false, error: '...' }
 */
export function validateChangeName(name: string): ValidationResult {
  // 模式：以小写字母开头，后跟小写字母/数字，
  // 可选地后跟连字符 + 小写字母/数字（可重复）
  const kebabCasePattern = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

  if (!name) {
    return { valid: false, error: '变更名称不能为空' };
  }

  if (!kebabCasePattern.test(name)) {
    // 为常见错误提供特定的错误消息
    if (/[A-Z]/.test(name)) {
      return { valid: false, error: '变更名称必须为小写（使用 kebab-case）' };
    }
    if (/\s/.test(name)) {
      return { valid: false, error: '变更名称不能包含空格（请使用连字符代替）' };
    }
    if (/_/.test(name)) {
      return { valid: false, error: '变更名称不能包含下划线（请使用连字符代替）' };
    }
    if (name.startsWith('-')) {
      return { valid: false, error: '变更名称不能以连字符开头' };
    }
    if (name.endsWith('-')) {
      return { valid: false, error: '变更名称不能以连字符结尾' };
    }
    if (/--/.test(name)) {
      return { valid: false, error: '变更名称不能包含连续连字符' };
    }
    if (/[^a-z0-9-]/.test(name)) {
      return { valid: false, error: '变更名称只能包含小写字母、数字和连字符' };
    }
    if (/^[0-9]/.test(name)) {
      return { valid: false, error: '变更名称必须以字母开头' };
    }

    return { valid: false, error: '变更名称必须遵循 kebab-case 约定（例如，add-auth、refactor-db）' };
  }

  return { valid: true };
}

/**
 * 创建带有元数据文件的新变更目录。
 *
 * @param projectRoot - 项目的根目录（`openspec/` 所在位置）
 * @param name - 变更名称（必须是有效的 kebab-case）
 * @param options - 变更的可选设置
 * @throws 如果变更名称无效则抛出错误
 * @throws 如果模式名称无效则抛出错误
 * @throws 如果变更目录已存在则抛出错误
 *
 * @returns 包含解析后模式名称的结果
 *
 * @example
 * // 创建 openspec/changes/add-auth/，使用默认模式
 * const result = await createChange('/path/to/project', 'add-auth')
 * console.log(result.schema) // 'spec-driven' 或配置中的值
 *
 * @example
 * // 创建 openspec/changes/add-auth/，使用自定义模式
 * const result = await createChange('/path/to/project', 'add-auth', { schema: 'my-workflow' })
 * console.log(result.schema) // 'my-workflow'
 */
export async function createChange(
  projectRoot: string,
  name: string,
  options: CreateChangeOptions = {}
): Promise<CreateChangeResult> {
  // 首先校验名称
  const validation = validateChangeName(name);
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  const defaultSchema = options.defaultSchema ?? DEFAULT_SCHEMA;

  // 确定模式：显式选项 → 项目配置 → 提供的默认值
  let schemaName: string;
  if (options.schema) {
    schemaName = options.schema;
  } else {
    // 尝试从项目配置中读取
    try {
      const config = readProjectConfig(projectRoot);
      schemaName = config?.schema ?? defaultSchema;
    } catch {
      // 如果配置读取失败，使用默认值
      schemaName = defaultSchema;
    }
  }

  // 校验解析后的模式
  validateSchemaName(schemaName, projectRoot);

  // 构建变更目录路径
  const changeDir = path.join(options.changesDir ?? path.join(projectRoot, 'openspec', 'changes'), name);

  // 检查变更是否已存在
  if (await FileSystemUtils.directoryExists(changeDir)) {
    throw new Error(`变更 '${name}' 已存在于 ${changeDir}`);
  }

  // 创建目录（如果需要，包括父目录）
  await FileSystemUtils.createDirectory(changeDir);

  // 写入带有模式和创建日期的元数据文件
  const today = new Date().toISOString().split('T')[0];
  writeChangeMetadata(changeDir, {
    schema: schemaName,
    created: today,
    ...options.metadata,
  }, projectRoot);

  return { schema: schemaName, changeDir };
}
