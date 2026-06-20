import * as fs from 'node:fs';
import * as path from 'node:path';
import * as yaml from 'yaml';
import { ChangeMetadataSchema, type ChangeMetadata } from '../core/change-metadata/index.js';
import { listSchemas } from '../core/artifact-graph/resolver.js';
import { readProjectConfig } from '../core/project-config.js';

const METADATA_FILENAME = '.openspec.yaml';

/**
 * 变更元数据校验失败时抛出的错误。
 */
export class ChangeMetadataError extends Error {
  constructor(
    message: string,
    public readonly metadataPath: string,
    public readonly cause?: Error
  ) {
    super(message);
    this.name = 'ChangeMetadataError';
  }
}

/**
 * 校验模式名称是否有效（存在于可用模式中）。
 *
 * @param schemaName - 要校验的模式名称
 * @param projectRoot - 可选的项目根目录，用于项目本地模式解析
 * @returns 校验后的模式名称
 * @throws 如果找不到模式则抛出错误
 */
export function validateSchemaName(
  schemaName: string,
  projectRoot?: string
): string {
  const availableSchemas = listSchemas(projectRoot);
  if (!availableSchemas.includes(schemaName)) {
    throw new Error(
      `未知模式 '${schemaName}'。可用模式：${availableSchemas.join(', ')}`
    );
  }
  return schemaName;
}

/**
 * 将变更元数据写入变更目录中的 .openspec.yaml。
 *
 * @param changeDir - 变更目录的路径
 * @param metadata - 要写入的元数据
 * @param projectRoot - 可选的项目根目录，用于项目本地模式解析
 * @throws 如果校验失败或写入失败则抛出 ChangeMetadataError
 */
export function writeChangeMetadata(
  changeDir: string,
  metadata: ChangeMetadata,
  projectRoot?: string
): void {
  const metaPath = path.join(changeDir, METADATA_FILENAME);

  // 校验模式是否存在
  validateSchemaName(metadata.schema, projectRoot);

  // 使用 Zod 进行校验
  const parseResult = ChangeMetadataSchema.safeParse(metadata);
  if (!parseResult.success) {
    throw new ChangeMetadataError(
      `无效的元数据：${parseResult.error.message}`,
      metaPath
    );
  }

  // 写入 YAML 文件
  const content = yaml.stringify(parseResult.data);
  try {
    fs.writeFileSync(metaPath, content, 'utf-8');
  } catch (err) {
    const ioError = err instanceof Error ? err : new Error(String(err));
    throw new ChangeMetadataError(
      `写入元数据失败：${ioError.message}`,
      metaPath,
      ioError
    );
  }
}

/**
 * 从变更目录中的 .openspec.yaml 读取变更元数据。
 *
 * @param changeDir - 变更目录的路径
 * @param projectRoot - 可选的项目根目录，用于项目本地模式解析
 * @returns 校验后的元数据，如果没有元数据文件则返回 null
 * @throws 如果文件存在但无效则抛出 ChangeMetadataError
 */
export function readChangeMetadata(
  changeDir: string,
  projectRoot?: string
): ChangeMetadata | null {
  const metaPath = path.join(changeDir, METADATA_FILENAME);

  if (!fs.existsSync(metaPath)) {
    return null;
  }

  let content: string;
  try {
    content = fs.readFileSync(metaPath, 'utf-8');
  } catch (err) {
    const ioError = err instanceof Error ? err : new Error(String(err));
    throw new ChangeMetadataError(
      `读取元数据失败：${ioError.message}`,
      metaPath,
      ioError
    );
  }

  let parsed: unknown;
  try {
    parsed = yaml.parse(content);
  } catch (err) {
    const parseError = err instanceof Error ? err : new Error(String(err));
    throw new ChangeMetadataError(
      `元数据文件中的 YAML 无效：${parseError.message}`,
      metaPath,
      parseError
    );
  }

  // 使用 Zod 进行校验
  const parseResult = ChangeMetadataSchema.safeParse(parsed);
  if (!parseResult.success) {
    throw new ChangeMetadataError(
      `无效的元数据：${parseResult.error.message}`,
      metaPath
    );
  }

  // 校验模式是否存在
  const availableSchemas = listSchemas(projectRoot);
  if (!availableSchemas.includes(parseResult.data.schema)) {
    throw new ChangeMetadataError(
      `未知模式 '${parseResult.data.schema}'。可用模式：${availableSchemas.join(', ')}`,
      metaPath
    );
  }

  return parseResult.data;
}

export interface ResolveSchemaForChangeOptions {
  metadata?: ChangeMetadata | null;
}

/**
 * 解析变更的模式，显式覆盖优先。
 *
 * 解析顺序：
 * 1. 显式模式（如果提供）
 * 2. .openspec.yaml 元数据中的模式（如果存在）
 * 3. openspec/config.yaml 中的模式（如果存在）
 * 4. 默认值 'spec-driven'
 *
 * @param changeDir - 变更目录的路径
 * @param explicitSchema - 可选的显式模式覆盖
 * @returns 解析后的模式名称
 */
export function resolveSchemaForChange(
  changeDir: string,
  explicitSchema?: string,
  projectRootOverride?: string,
  options: ResolveSchemaForChangeOptions = {}
): string {
  // 从 changeDir 派生项目根目录（changeDir 通常是 projectRoot/openspec/changes/change-name）
  const projectRoot = projectRootOverride ?? path.resolve(changeDir, '../../..');

  // 1. 显式覆盖优先
  if (explicitSchema) {
    return explicitSchema;
  }

  const metadata =
    options.metadata !== undefined ? options.metadata : readChangeMetadata(changeDir, projectRoot);
  if (metadata?.schema) {
    return metadata.schema;
  }

  // 3. 当元数据缺失时，尝试从项目配置中读取。
  try {
    const config = readProjectConfig(projectRoot);
    if (config?.schema) {
      return config.schema;
    }
  } catch {
    // 如果配置读取失败，回退到默认值
  }

  // 4. 默认值
  return 'spec-driven';
}
