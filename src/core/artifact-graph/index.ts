// 类型
export {
  ArtifactSchema,
  SchemaYamlSchema,
  type Artifact,
  type SchemaYaml,
  type CompletedSet,
  type BlockedArtifacts,
} from './types.js';

// 模式加载和校验
export { loadSchema, parseSchema, SchemaValidationError } from './schema.js';

// 图操作
export { ArtifactGraph } from './graph.js';

// 状态检测
export { detectCompleted } from './state.js';
export { artifactOutputExists, isGlobPattern, resolveArtifactOutputs } from './outputs.js';

// 模式解析
export {
  resolveSchema,
  listSchemas,
  listSchemasWithInfo,
  getSchemaDir,
  getPackageSchemasDir,
  getUserSchemasDir,
  SchemaLoadError,
  type SchemaInfo,
} from './resolver.js';

// 指令加载
export {
  loadTemplate,
  loadChangeContext,
  generateInstructions,
  formatChangeStatus,
  TemplateLoadError,
  type ChangeContext,
  type LoadChangeContextOptions,
  type ArtifactInstructions,
  type DependencyInfo,
  type ArtifactStatus,
  type ChangeStatus,
  type ArtifactPathSummary,
} from './instruction-loader.js';
export type {
  PlanningHomeSummary,
  AffectedAreasSummary,
  ActionContext,
} from '../change-status-policy.js';
