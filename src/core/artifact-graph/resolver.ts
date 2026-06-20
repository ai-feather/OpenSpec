import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getGlobalDataDir } from '../global-config.js';
import { parseSchema, SchemaValidationError } from './schema.js';
import type { SchemaYaml } from './types.js';

/**
 * 加载模式失败时抛出的错误。
 */
export class SchemaLoadError extends Error {
  constructor(
    message: string,
    public readonly schemaPath: string,
    public readonly cause?: Error
  ) {
    super(message);
    this.name = 'SchemaLoadError';
  }
}

/**
 * 获取包内置模式目录路径。
 * 使用 import.meta.url 解析到当前模块的相对路径。
 */
export function getPackageSchemasDir(): string {
  const currentFile = fileURLToPath(import.meta.url);
  // 从 dist/core/artifact-graph/ 导航到包根目录的 schemas/
  return path.join(path.dirname(currentFile), '..', '..', '..', 'schemas');
}

/**
 * 获取用户模式覆盖目录路径。
 */
export function getUserSchemasDir(): string {
  return path.join(getGlobalDataDir(), 'schemas');
}

/**
 * 获取项目本地模式目录路径。
 * @param projectRoot - 项目根目录
 * @returns 项目模式目录的路径
 */
export function getProjectSchemasDir(projectRoot: string): string {
  return path.join(projectRoot, 'openspec', 'schemas');
}

/**
 * 将模式名称解析为其目录路径。
 *
 * 解析顺序（当提供 projectRoot 时）：
 * 1. 项目本地: <projectRoot>/openspec/schemas/<name>/schema.yaml
 * 2. 用户覆盖: ${XDG_DATA_HOME}/openspec/schemas/<name>/schema.yaml
 * 3. 包内置: <package>/schemas/<name>/schema.yaml
 *
 * 当未提供 projectRoot 时，仅检查用户覆盖和包内置
 * （向后兼容行为）。
 *
 * @param name - 模式名称（例如 "spec-driven"）
 * @param projectRoot - 可选的项目根目录，用于项目本地模式解析
 * @returns 模式目录的路径，如果未找到则返回 null
 */
export function getSchemaDir(
  name: string,
  projectRoot?: string
): string | null {
  // 1. 检查项目本地目录（如果提供了 projectRoot）
  if (projectRoot) {
    const projectDir = path.join(getProjectSchemasDir(projectRoot), name);
    const projectSchemaPath = path.join(projectDir, 'schema.yaml');
    if (fs.existsSync(projectSchemaPath)) {
      return projectDir;
    }
  }

  // 2. 检查用户覆盖目录
  const userDir = path.join(getUserSchemasDir(), name);
  const userSchemaPath = path.join(userDir, 'schema.yaml');
  if (fs.existsSync(userSchemaPath)) {
    return userDir;
  }

  // 3. 检查包内置目录
  const packageDir = path.join(getPackageSchemasDir(), name);
  const packageSchemaPath = path.join(packageDir, 'schema.yaml');
  if (fs.existsSync(packageSchemaPath)) {
    return packageDir;
  }

  return null;
}

/**
 * 将模式名称解析为 SchemaYaml 对象。
 *
 * 解析顺序（当提供 projectRoot 时）：
 * 1. 项目本地: <projectRoot>/openspec/schemas/<name>/schema.yaml
 * 2. 用户覆盖: ${XDG_DATA_HOME}/openspec/schemas/<name>/schema.yaml
 * 3. 包内置: <package>/schemas/<name>/schema.yaml
 *
 * 当未提供 projectRoot 时，仅检查用户覆盖和包内置
 * （向后兼容行为）。
 *
 * @param name - 模式名称（例如 "spec-driven"）
 * @param projectRoot - 可选的项目根目录，用于项目本地模式解析
 * @returns 解析后的模式对象
 * @throws Error 如果模式在任何位置都未找到
 */
export function resolveSchema(name: string, projectRoot?: string): SchemaYaml {
  // 规范化名称（移除 .yaml 扩展名如果提供）
  const normalizedName = name.replace(/\.ya?ml$/, '');

  const schemaDir = getSchemaDir(normalizedName, projectRoot);
  if (!schemaDir) {
    const availableSchemas = listSchemas(projectRoot);
    throw new Error(
      `未找到模式 '${normalizedName}'。可用模式: ${availableSchemas.join(', ')}`
    );
  }

  const schemaPath = path.join(schemaDir, 'schema.yaml');

  // 加载并解析模式
  let content: string;
  try {
    content = fs.readFileSync(schemaPath, 'utf-8');
  } catch (err) {
    const ioError = err instanceof Error ? err : new Error(String(err));
    throw new SchemaLoadError(
      `读取位于 '${schemaPath}' 的模式失败: ${ioError.message}`,
      schemaPath,
      ioError
    );
  }

  try {
    return parseSchema(content);
  } catch (err) {
    if (err instanceof SchemaValidationError) {
      throw new SchemaLoadError(
        `位于 '${schemaPath}' 的模式无效: ${err.message}`,
        schemaPath,
        err
      );
    }
    const parseError = err instanceof Error ? err : new Error(String(err));
    throw new SchemaLoadError(
      `解析位于 '${schemaPath}' 的模式失败: ${parseError.message}`,
      schemaPath,
      parseError
    );
  }
}

/**
 * 列出所有可用的模式名称。
 * 合并项目本地、用户覆盖和包内置模式。
 *
 * @param projectRoot - 可选的项目根目录，用于项目本地模式解析
 */
export function listSchemas(projectRoot?: string): string[] {
  const schemas = new Set<string>();

  // 添加包内置模式
  const packageDir = getPackageSchemasDir();
  if (fs.existsSync(packageDir)) {
    for (const entry of fs.readdirSync(packageDir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        const schemaPath = path.join(packageDir, entry.name, 'schema.yaml');
        if (fs.existsSync(schemaPath)) {
          schemas.add(entry.name);
        }
      }
    }
  }

  // 添加用户覆盖模式（可能覆盖包模式）
  const userDir = getUserSchemasDir();
  if (fs.existsSync(userDir)) {
    for (const entry of fs.readdirSync(userDir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        const schemaPath = path.join(userDir, entry.name, 'schema.yaml');
        if (fs.existsSync(schemaPath)) {
          schemas.add(entry.name);
        }
      }
    }
  }

  // 添加项目本地模式（如果提供了 projectRoot）
  if (projectRoot) {
    const projectDir = getProjectSchemasDir(projectRoot);
    if (fs.existsSync(projectDir)) {
      for (const entry of fs.readdirSync(projectDir, { withFileTypes: true })) {
        if (entry.isDirectory()) {
          const schemaPath = path.join(projectDir, entry.name, 'schema.yaml');
          if (fs.existsSync(schemaPath)) {
            schemas.add(entry.name);
          }
        }
      }
    }
  }

  return Array.from(schemas).sort();
}

/**
 * 带有元数据的模式信息（名称、描述、制品）。
 */
export interface SchemaInfo {
  name: string;
  description: string;
  artifacts: string[];
  source: 'project' | 'user' | 'package';
}

/**
 * 列出所有可用模式及其描述和制品列表。
 * 对智能体技能向用户展示模式选择很有用。
 *
 * @param projectRoot - 可选的项目根目录，用于项目本地模式解析
 */
export function listSchemasWithInfo(projectRoot?: string): SchemaInfo[] {
  const schemas: SchemaInfo[] = [];
  const seenNames = new Set<string>();

  // 首先添加项目本地模式（最高优先级，如果提供了 projectRoot）
  if (projectRoot) {
    const projectDir = getProjectSchemasDir(projectRoot);
    if (fs.existsSync(projectDir)) {
      for (const entry of fs.readdirSync(projectDir, { withFileTypes: true })) {
        if (entry.isDirectory()) {
          const schemaPath = path.join(projectDir, entry.name, 'schema.yaml');
          if (fs.existsSync(schemaPath)) {
            try {
              const schema = parseSchema(fs.readFileSync(schemaPath, 'utf-8'));
              schemas.push({
                name: entry.name,
                description: schema.description || '',
                artifacts: schema.artifacts.map((a) => a.id),
                source: 'project',
              });
              seenNames.add(entry.name);
            } catch {
              // 跳过无效模式
            }
          }
        }
      }
    }
  }

  // 添加用户覆盖模式（如果未被项目覆盖）
  const userDir = getUserSchemasDir();
  if (fs.existsSync(userDir)) {
    for (const entry of fs.readdirSync(userDir, { withFileTypes: true })) {
      if (entry.isDirectory() && !seenNames.has(entry.name)) {
        const schemaPath = path.join(userDir, entry.name, 'schema.yaml');
        if (fs.existsSync(schemaPath)) {
          try {
            const schema = parseSchema(fs.readFileSync(schemaPath, 'utf-8'));
            schemas.push({
              name: entry.name,
              description: schema.description || '',
              artifacts: schema.artifacts.map((a) => a.id),
              source: 'user',
            });
            seenNames.add(entry.name);
          } catch {
            // 跳过无效模式
          }
        }
      }
    }
  }

  // 添加包内置模式（如果未被项目或用户覆盖）
  const packageDir = getPackageSchemasDir();
  if (fs.existsSync(packageDir)) {
    for (const entry of fs.readdirSync(packageDir, { withFileTypes: true })) {
      if (entry.isDirectory() && !seenNames.has(entry.name)) {
        const schemaPath = path.join(packageDir, entry.name, 'schema.yaml');
        if (fs.existsSync(schemaPath)) {
          try {
            const schema = parseSchema(fs.readFileSync(schemaPath, 'utf-8'));
            schemas.push({
              name: entry.name,
              description: schema.description || '',
              artifacts: schema.artifacts.map((a) => a.id),
              source: 'package',
            });
          } catch {
            // 跳过无效模式
          }
        }
      }
    }
  }

  return schemas.sort((a, b) => a.name.localeCompare(b.name));
}
