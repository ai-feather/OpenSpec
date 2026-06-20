import { existsSync, readFileSync, statSync } from 'fs';
import path from 'path';
import { parse as parseYaml } from 'yaml';
import { z } from 'zod';

/**
 * 项目配置的 Zod 模式。
 *
 * 用途:
 * 1. 文档 - 清晰定义配置文件结构
 * 2. 类型安全 - TypeScript 从模式推断 ProjectConfig 类型
 * 3. 运行时校验 - 使用 safeParse() 进行逐字段的弹性校验
 *
 * 为什么使用 Zod 而非手动校验:
 * - 帮助一目了然地理解 OpenSpec 的数据接口
 * - 类型和校验的单一来源
 * - 与其他 OpenSpec 模式保持一致
 */
export const ProjectConfigSchema = z.object({
  // 必填: 使用哪个模式（例如 "spec-driven"，或项目本地模式名）
  schema: z
    .string()
    .min(1)
    .describe('要使用的工作流模式（例如 "spec-driven"）'),

  // 可选: 项目上下文（注入到所有制品指引中）
  // 最大大小: 50KB（在解析时强制执行）
  context: z
    .string()
    .optional()
    .describe('注入到所有制品指引中的项目上下文'),

  // 可选: 按制品类型的规则（对模式内置指引的补充）
  rules: z
    .record(
      z.string(), // 制品 ID
      z.array(z.string()) // 规则列表
    )
    .optional()
    .describe('按制品 ID 为键的按制品规则'),
});

export type ProjectConfig = z.infer<typeof ProjectConfigSchema>;

const MAX_CONTEXT_SIZE = 50 * 1024; // 50KB 硬限制

/**
 * 从项目根目录读取并解析 openspec/config.yaml。
 * 使用弹性校验 - 使用 Zod safeParse 独立校验每个字段。
 * 如果文件不存在则返回 null。
 * 如果某些字段无效则返回部分配置（附带警告）。
 *
 * 性能说明（2025 年 1 月）:
 * 基准测试表明直接文件读取速度足够快，无需缓存:
 * - 典型配置（1KB）: 每次读取约 0.5ms
 * - 大型配置（50KB）: 每次读取约 1.6ms
 * - 缺失配置: 每次读取约 0.01ms
 * 配置每个命令读取 1-2 次（模式解析 + 指引加载），
 * 总开销约 1-3ms。缓存会增加复杂性（mtime 检查、
 * 失效逻辑）但收益甚微。直接读取还确保配置
 * 更改立即反映，不会出现过期缓存问题。
 *
 * @param projectRoot - 项目的根目录（`openspec/` 所在位置）
 * @returns 解析后的配置，如果文件不存在则返回 null
 */
export function readProjectConfig(projectRoot: string): ProjectConfig | null {
  // 尝试 .yaml 和 .yml，优先使用 .yaml
  let configPath = path.join(projectRoot, 'openspec', 'config.yaml');
  if (!existsSync(configPath)) {
    configPath = path.join(projectRoot, 'openspec', 'config.yml');
    if (!existsSync(configPath)) {
      return null; // 没有配置是正常的
    }
  }

  try {
    const content = readFileSync(configPath, 'utf-8');
    const raw = parseYaml(content);

    if (!raw || typeof raw !== 'object') {
      console.warn(`openspec/config.yaml 不是有效的 YAML 对象`);
      return null;
    }

    const config: Partial<ProjectConfig> = {};

    // 使用 Zod 解析 schema 字段
    const schemaField = z.string().min(1);
    const schemaResult = schemaField.safeParse(raw.schema);
    if (schemaResult.success) {
      config.schema = schemaResult.data;
    } else if (raw.schema !== undefined) {
      console.warn(`配置中的 'schema' 字段无效（必须为非空字符串）`);
    }

    // 解析 context 字段并施加大小限制
    if (raw.context !== undefined) {
      const contextField = z.string();
      const contextResult = contextField.safeParse(raw.context);

      if (contextResult.success) {
        const contextSize = Buffer.byteLength(contextResult.data, 'utf-8');
        if (contextSize > MAX_CONTEXT_SIZE) {
          console.warn(
            `上下文过大（${(contextSize / 1024).toFixed(1)}KB，限制: ${MAX_CONTEXT_SIZE / 1024}KB）`
          );
          console.warn(`忽略 context 字段`);
        } else {
          config.context = contextResult.data;
        }
      } else {
        console.warn(`配置中的 'context' 字段无效（必须为字符串）`);
      }
    }

    // 使用 Zod 解析 rules 字段
    if (raw.rules !== undefined) {
      const rulesField = z.record(z.string(), z.array(z.string()));

      // 首先检查是否为对象结构（防止 null，因为 typeof null === 'object'）
      if (typeof raw.rules === 'object' && raw.rules !== null && !Array.isArray(raw.rules)) {
        const parsedRules: Record<string, string[]> = {};
        let hasValidRules = false;

        for (const [artifactId, rules] of Object.entries(raw.rules)) {
          const rulesArrayResult = z.array(z.string()).safeParse(rules);

          if (rulesArrayResult.success) {
            // 过滤空字符串
            const validRules = rulesArrayResult.data.filter((r) => r.length > 0);
            if (validRules.length > 0) {
              parsedRules[artifactId] = validRules;
              hasValidRules = true;
            }
            if (validRules.length < rulesArrayResult.data.length) {
              console.warn(
                `'${artifactId}' 的某些规则为空字符串，已忽略`
              );
            }
          } else {
            console.warn(
              `'${artifactId}' 的规则必须为字符串数组，已忽略此制品的规则`
            );
          }
        }

        if (hasValidRules) {
          config.rules = parsedRules;
        }
      } else {
        console.warn(`配置中的 'rules' 字段无效（必须为对象）`);
      }
    }

    // 即使某些字段失败也返回部分配置
    return Object.keys(config).length > 0 ? (config as ProjectConfig) : null;
  } catch (error) {
    console.warn(`解析 openspec/config.yaml 失败:`, error);
    return null;
  }
}

/**
 * 根据模式的制品校验规则中的制品 ID。
 * 在指引加载时调用（当模式已知时）。
 * 对未知的制品 ID 返回警告。
 *
 * @param rules - 配置中的 rules 对象
 * @param validArtifactIds - 模式中有效制品 ID 的集合
 * @param schemaName - 用于错误消息的模式名
 * @returns 未知制品 ID 的警告消息数组
 */
export function validateConfigRules(
  rules: Record<string, string[]>,
  validArtifactIds: Set<string>,
  schemaName: string
): string[] {
  const warnings: string[] = [];

  for (const artifactId of Object.keys(rules)) {
    if (!validArtifactIds.has(artifactId)) {
      const validIds = Array.from(validArtifactIds).sort().join(', ');
      warnings.push(
        `规则中的未知制品 ID: "${artifactId}"。` +
          `模式 "${schemaName}" 的有效 ID: ${validIds}`
      );
    }
  }

  return warnings;
}

/**
 * 当用户提供无效模式时建议有效的模式名。
 * 使用模糊匹配查找相似名称。
 *
 * @param invalidSchemaName - 配置中的无效模式名
 * @param availableSchemas - 可用模式列表及其类型（内置或项目本地）
 * @returns 包含建议和可用模式的错误消息
 */
export function suggestSchemas(
  invalidSchemaName: string,
  availableSchemas: { name: string; isBuiltIn: boolean }[]
): string {
  // 简单模糊匹配: Levenshtein 距离
  function levenshtein(a: string, b: string): number {
    const matrix: number[][] = [];
    for (let i = 0; i <= b.length; i++) {
      matrix[i] = [i];
    }
    for (let j = 0; j <= a.length; j++) {
      matrix[0][j] = j;
    }
    for (let i = 1; i <= b.length; i++) {
      for (let j = 1; j <= a.length; j++) {
        if (b.charAt(i - 1) === a.charAt(j - 1)) {
          matrix[i][j] = matrix[i - 1][j - 1];
        } else {
          matrix[i][j] = Math.min(
            matrix[i - 1][j - 1] + 1,
            matrix[i][j - 1] + 1,
            matrix[i - 1][j] + 1
          );
        }
      }
    }
    return matrix[b.length][a.length];
  }

  // 查找最接近的匹配（距离 <= 3）
  const suggestions = availableSchemas
    .map((s) => ({ ...s, distance: levenshtein(invalidSchemaName, s.name) }))
    .filter((s) => s.distance <= 3)
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 3);

  const builtIn = availableSchemas.filter((s) => s.isBuiltIn).map((s) => s.name);
  const projectLocal = availableSchemas.filter((s) => !s.isBuiltIn).map((s) => s.name);

  let message = `在 openspec/config.yaml 中未找到模式 '${invalidSchemaName}'\n\n`;

  if (suggestions.length > 0) {
    message += `您是否指的是以下之一？\n`;
    suggestions.forEach((s) => {
      const type = s.isBuiltIn ? '内置' : '项目本地';
      message += `  - ${s.name} (${type})\n`;
    });
    message += '\n';
  }

  message += `可用模式:\n`;
  if (builtIn.length > 0) {
    message += `  内置: ${builtIn.join(', ')}\n`;
  }
  if (projectLocal.length > 0) {
    message += `  项目本地: ${projectLocal.join(', ')}\n`;
  } else {
    message += `  项目本地: (未找到)\n`;
  }

  message += `\n修复: 编辑 openspec/config.yaml 并将 'schema: ${invalidSchemaName}' 改为有效的模式名`;

  return message;
}
