import { Command } from 'commander';
import * as fs from 'node:fs';
import * as path from 'node:path';
import ora from 'ora';
import { stringify as stringifyYaml } from 'yaml';
import {
  getSchemaDir,
  getProjectSchemasDir,
  getUserSchemasDir,
  getPackageSchemasDir,
  listSchemas,
} from '../core/artifact-graph/resolver.js';
import { parseSchema, SchemaValidationError } from '../core/artifact-graph/schema.js';
import type { SchemaYaml, Artifact } from '../core/artifact-graph/types.js';

/**
 * Schema 来源位置类型
 */
type SchemaSource = 'project' | 'user' | 'package';

/**
 * Schema 位置检查结果
 */
interface SchemaLocation {
  source: SchemaSource;
  path: string;
  exists: boolean;
}

/**
 * 包含覆盖详情的 Schema 解析信息
 */
interface SchemaResolution {
  name: string;
  source: SchemaSource;
  path: string;
  shadows: Array<{ source: SchemaSource; path: string }>;
}

/**
 * 校验问题结构
 */
interface ValidationIssue {
  level: 'error' | 'warning';
  path: string;
  message: string;
}

/**
 * 检查 Schema 的三个可能位置并返回存在的位置。
 */
function checkAllLocations(
  name: string,
  projectRoot: string
): SchemaLocation[] {
  const locations: SchemaLocation[] = [];

  // 项目位置
  const projectDir = path.join(getProjectSchemasDir(projectRoot), name);
  const projectSchemaPath = path.join(projectDir, 'schema.yaml');
  locations.push({
    source: 'project',
    path: projectDir,
    exists: fs.existsSync(projectSchemaPath),
  });

  // 用户位置
  const userDir = path.join(getUserSchemasDir(), name);
  const userSchemaPath = path.join(userDir, 'schema.yaml');
  locations.push({
    source: 'user',
    path: userDir,
    exists: fs.existsSync(userSchemaPath),
  });

  // 包位置
  const packageDir = path.join(getPackageSchemasDir(), name);
  const packageSchemaPath = path.join(packageDir, 'schema.yaml');
  locations.push({
    source: 'package',
    path: packageDir,
    exists: fs.existsSync(packageSchemaPath),
  });

  return locations;
}

/**
 * 获取 Schema 的解析信息，包括覆盖检测。
 */
function getSchemaResolution(
  name: string,
  projectRoot: string
): SchemaResolution | null {
  const locations = checkAllLocations(name, projectRoot);
  const existingLocations = locations.filter((loc) => loc.exists);

  if (existingLocations.length === 0) {
    return null;
  }

  const active = existingLocations[0];
  const shadows = existingLocations.slice(1).map((loc) => ({
    source: loc.source,
    path: loc.path,
  }));

  return {
    name,
    source: active.source,
    path: active.path,
    shadows,
  };
}

/**
 * 获取所有 Schema 及其解析信息。
 */
function getAllSchemasWithResolution(
  projectRoot: string
): SchemaResolution[] {
  const schemaNames = listSchemas(projectRoot);
  const results: SchemaResolution[] = [];

  for (const name of schemaNames) {
    const resolution = getSchemaResolution(name, projectRoot);
    if (resolution) {
      results.push(resolution);
    }
  }

  return results;
}

/**
 * 校验 Schema 并返回问题。
 */
function validateSchema(
  schemaDir: string,
  verbose: boolean = false
): { valid: boolean; issues: ValidationIssue[] } {
  const issues: ValidationIssue[] = [];
  const schemaPath = path.join(schemaDir, 'schema.yaml');

  // 检查 schema.yaml 是否存在
  if (verbose) {
    console.log('  检查 schema.yaml 是否存在...');
  }
  if (!fs.existsSync(schemaPath)) {
    issues.push({
      level: 'error',
      path: 'schema.yaml',
      message: '未找到 schema.yaml',
    });
    return { valid: false, issues };
  }

  // 解析 YAML
  if (verbose) {
    console.log('  解析 YAML...');
  }
  let content: string;
  try {
    content = fs.readFileSync(schemaPath, 'utf-8');
  } catch (err) {
    issues.push({
      level: 'error',
      path: 'schema.yaml',
      message: `读取文件失败：${(err as Error).message}`,
    });
    return { valid: false, issues };
  }

  // 根据 Zod Schema 进行校验
  if (verbose) {
    console.log('  校验 Schema 结构...');
  }
  let schema: SchemaYaml;
  try {
    schema = parseSchema(content);
  } catch (err) {
    if (err instanceof SchemaValidationError) {
      issues.push({
        level: 'error',
        path: 'schema.yaml',
        message: err.message,
      });
    } else {
      issues.push({
        level: 'error',
        path: 'schema.yaml',
        message: `解析错误：${(err as Error).message}`,
      });
    }
    return { valid: false, issues };
  }

  // 检查模板文件是否存在
  // 模板可以直接位于 schemaDir 中，也可以位于 templates/ 子目录中
  if (verbose) {
    console.log('  检查模板文件...');
  }
  for (const artifact of schema.artifacts) {
    // 优先尝试 templates 子目录（标准位置），然后尝试根目录
    const templatePathInTemplates = path.join(schemaDir, 'templates', artifact.template);
    const templatePathInRoot = path.join(schemaDir, artifact.template);

    if (!fs.existsSync(templatePathInTemplates) && !fs.existsSync(templatePathInRoot)) {
      issues.push({
        level: 'error',
        path: `artifacts.${artifact.id}.template`,
        message: `制品 '${artifact.id}' 的模板文件 '${artifact.template}' 未找到`,
      });
    }
  }

  // 依赖图校验已由 parseSchema 完成
  // （遇到循环或无效引用时会抛出异常）
  if (verbose) {
    console.log('  依赖图校验通过（通过 parseSchema）');
  }

  return { valid: issues.length === 0, issues };
}

/**
 * 校验 Schema 名称格式（kebab-case）。
 */
function isValidSchemaName(name: string): boolean {
  return /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(name);
}

/**
 * 递归复制目录。
 */
function copyDirRecursive(src: string, dest: string): void {
  fs.mkdirSync(dest, { recursive: true });

  const entries = fs.readdirSync(src, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);

    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

/**
 * 用于 Schema 初始化的默认制品及其描述。
 */
const DEFAULT_ARTIFACTS: Array<{
  id: string;
  description: string;
  generates: string;
  template: string;
}> = [
  {
    id: 'proposal',
    description: '变更的高层描述、动机及范围',
    generates: 'proposal.md',
    template: 'proposal.md',
  },
  {
    id: 'specs',
    description: '包含需求与场景的详细规格',
    generates: 'specs/**/*.md',
    template: 'specs/spec.md',
  },
  {
    id: 'design',
    description: '技术设计决策与实现方案',
    generates: 'design.md',
    template: 'design.md',
  },
  {
    id: 'tasks',
    description: '包含可跟踪任务的实现清单',
    generates: 'tasks.md',
    template: 'tasks.md',
  },
];

/**
 * 注册 schema 命令及其所有子命令。
 */
export function registerSchemaCommand(program: Command): void {
  const schemaCmd = program
    .command('schema')
    .description('管理工作流 Schema [实验性]');

  // 实验性警告
  schemaCmd.hook('preAction', () => {
    console.error('注意：Schema 命令为实验性功能，后续可能发生变化。');
  });

  // schema which
  schemaCmd
    .command('which [name]')
    .description('显示 Schema 的解析位置')
    .option('--json', '以 JSON 格式输出')
    .option('--all', '列出所有 Schema 及其解析来源')
    .action(async (name?: string, options?: { json?: boolean; all?: boolean }) => {
      try {
        const projectRoot = process.cwd();

        if (options?.all) {
          // 列出所有 Schema
          const schemas = getAllSchemasWithResolution(projectRoot);

          if (options?.json) {
            console.log(JSON.stringify(schemas, null, 2));
          } else {
            if (schemas.length === 0) {
              console.log('未找到任何 Schema。');
              return;
            }

            // 按来源分组
            const bySource = {
              project: schemas.filter((s) => s.source === 'project'),
              user: schemas.filter((s) => s.source === 'user'),
              package: schemas.filter((s) => s.source === 'package'),
            };

            if (bySource.project.length > 0) {
              console.log('\n项目级 Schema：');
              for (const schema of bySource.project) {
                const shadowInfo = schema.shadows.length > 0
                  ? `（覆盖了：${schema.shadows.map((s) => s.source).join('、')}）`
                  : '';
                console.log(`  ${schema.name}${shadowInfo}`);
              }
            }

            if (bySource.user.length > 0) {
              console.log('\n用户级 Schema：');
              for (const schema of bySource.user) {
                const shadowInfo = schema.shadows.length > 0
                  ? `（覆盖了：${schema.shadows.map((s) => s.source).join('、')}）`
                  : '';
                console.log(`  ${schema.name}${shadowInfo}`);
              }
            }

            if (bySource.package.length > 0) {
              console.log('\n包级 Schema：');
              for (const schema of bySource.package) {
                console.log(`  ${schema.name}`);
              }
            }
          }
          return;
        }

        if (!name) {
          console.error('错误：需要指定 Schema 名称（或使用 --all 列出所有 Schema）');
          process.exitCode = 1;
          return;
        }

        const resolution = getSchemaResolution(name, projectRoot);

        if (!resolution) {
          const available = listSchemas(projectRoot);
          if (options?.json) {
            console.log(JSON.stringify({
              error: `未找到 Schema '${name}'`,
              available,
            }, null, 2));
          } else {
            console.error(`错误：未找到 Schema '${name}'`);
            console.error(`可用的 Schema：${available.join('、')}`);
          }
          process.exitCode = 1;
          return;
        }

        if (options?.json) {
          console.log(JSON.stringify(resolution, null, 2));
        } else {
          console.log(`Schema：${resolution.name}`);
          console.log(`来源：${resolution.source}`);
          console.log(`路径：${resolution.path}`);

          if (resolution.shadows.length > 0) {
            console.log('\n被覆盖的：');
            for (const shadow of resolution.shadows) {
              console.log(`  ${shadow.source}：${shadow.path}`);
            }
          }
        }
      } catch (error) {
        console.error(`错误：${(error as Error).message}`);
        process.exitCode = 1;
      }
    });

  // schema validate
  schemaCmd
    .command('validate [name]')
    .description('校验 Schema 结构与模板')
    .option('--json', '以 JSON 格式输出')
    .option('--verbose', '显示详细的校验步骤')
    .action(async (name?: string, options?: { json?: boolean; verbose?: boolean }) => {
      try {
        const projectRoot = process.cwd();

        if (!name) {
          // 校验所有项目级 Schema
          const projectSchemasDir = getProjectSchemasDir(projectRoot);

          if (!fs.existsSync(projectSchemasDir)) {
            if (options?.json) {
              console.log(JSON.stringify({
                valid: true,
                message: '未找到项目 Schema 目录',
                schemas: [],
              }, null, 2));
            } else {
              console.log('未找到项目 Schema 目录。');
            }
            return;
          }

          const entries = fs.readdirSync(projectSchemasDir, { withFileTypes: true });
          const schemaResults: Array<{
            name: string;
            path: string;
            valid: boolean;
            issues: ValidationIssue[];
          }> = [];

          let anyInvalid = false;

          for (const entry of entries) {
            if (!entry.isDirectory()) continue;

            const schemaDir = path.join(projectSchemasDir, entry.name);
            const schemaPath = path.join(schemaDir, 'schema.yaml');

            if (!fs.existsSync(schemaPath)) continue;

            if (options?.verbose && !options?.json) {
              console.log(`\n正在校验 ${entry.name}...`);
            }

            const result = validateSchema(schemaDir, options?.verbose && !options?.json);
            schemaResults.push({
              name: entry.name,
              path: schemaDir,
              valid: result.valid,
              issues: result.issues,
            });

            if (!result.valid) {
              anyInvalid = true;
            }
          }

          if (options?.json) {
            console.log(JSON.stringify({
              valid: !anyInvalid,
              schemas: schemaResults,
            }, null, 2));
          } else {
            if (schemaResults.length === 0) {
              console.log('项目中未找到任何 Schema。');
              return;
            }

            console.log('\n校验结果：');
            for (const result of schemaResults) {
              const status = result.valid ? '✓' : '✗';
              console.log(`  ${status} ${result.name}`);
              for (const issue of result.issues) {
                console.log(`    ${issue.level}：${issue.message}`);
              }
            }

            if (anyInvalid) {
              process.exitCode = 1;
            }
          }
          return;
        }

        // 校验指定 Schema
        const schemaDir = getSchemaDir(name, projectRoot);

        if (!schemaDir) {
          const available = listSchemas(projectRoot);
          if (options?.json) {
            console.log(JSON.stringify({
              valid: false,
              error: `未找到 Schema '${name}'`,
              available,
            }, null, 2));
          } else {
            console.error(`错误：未找到 Schema '${name}'`);
            console.error(`可用的 Schema：${available.join('、')}`);
          }
          process.exitCode = 1;
          return;
        }

        if (options?.verbose && !options?.json) {
          console.log(`正在校验 ${name}...`);
        }

        const result = validateSchema(schemaDir, options?.verbose && !options?.json);

        if (options?.json) {
          console.log(JSON.stringify({
            name,
            path: schemaDir,
            valid: result.valid,
            issues: result.issues,
          }, null, 2));
        } else {
          if (result.valid) {
            console.log(`✓ Schema '${name}' 校验通过`);
          } else {
            console.log(`✗ Schema '${name}' 存在错误：`);
            for (const issue of result.issues) {
              console.log(`  ${issue.level}：${issue.message}`);
            }
            process.exitCode = 1;
          }
        }
      } catch (error) {
        if (options?.json) {
          console.log(JSON.stringify({
            valid: false,
            error: (error as Error).message,
          }, null, 2));
        } else {
          console.error(`错误：${(error as Error).message}`);
        }
        process.exitCode = 1;
      }
    });

  // schema fork
  schemaCmd
    .command('fork <source> [name]')
    .description('将现有 Schema 复制到项目中进行定制')
    .option('--json', '以 JSON 格式输出')
    .option('--force', '覆盖已存在的目标')
    .action(async (source: string, name?: string, options?: { json?: boolean; force?: boolean }) => {
      const spinner = options?.json ? null : ora();

      try {
        const projectRoot = process.cwd();
        const destinationName = name || `${source}-custom`;

        // 校验目标名称
        if (!isValidSchemaName(destinationName)) {
          if (options?.json) {
            console.log(JSON.stringify({
              forked: false,
              error: `Schema 名称 '${destinationName}' 无效。请使用 kebab-case（例如 my-workflow）`,
            }, null, 2));
          } else {
            console.error(`错误：Schema 名称 '${destinationName}' 无效`);
            console.error('Schema 名称必须为 kebab-case（例如 my-workflow）');
          }
          process.exitCode = 1;
          return;
        }

        // 查找源 Schema
        const sourceDir = getSchemaDir(source, projectRoot);
        if (!sourceDir) {
          const available = listSchemas(projectRoot);
          if (options?.json) {
            console.log(JSON.stringify({
              forked: false,
              error: `未找到 Schema '${source}'`,
              available,
            }, null, 2));
          } else {
            console.error(`错误：未找到 Schema '${source}'`);
            console.error(`可用的 Schema：${available.join('、')}`);
          }
          process.exitCode = 1;
          return;
        }

        // 确定源位置
        const sourceResolution = getSchemaResolution(source, projectRoot);
        const sourceLocation = sourceResolution?.source || 'package';

        // 检查目标位置
        const destinationDir = path.join(getProjectSchemasDir(projectRoot), destinationName);

        if (fs.existsSync(destinationDir)) {
          if (!options?.force) {
            if (options?.json) {
              console.log(JSON.stringify({
                forked: false,
                error: `Schema '${destinationName}' 已存在`,
                suggestion: '使用 --force 进行覆盖',
              }, null, 2));
            } else {
              console.error(`错误：Schema '${destinationName}' 已存在于 ${destinationDir}`);
              console.error('使用 --force 进行覆盖');
            }
            process.exitCode = 1;
            return;
          }

          // 移除已有目标
          if (spinner) spinner.start(`正在移除已有 Schema '${destinationName}'...`);
          fs.rmSync(destinationDir, { recursive: true });
        }

        // 复制 Schema
        if (spinner) spinner.start(`正在将 '${source}' 派生为 '${destinationName}'...`);
        copyDirRecursive(sourceDir, destinationDir);

        // 更新 schema.yaml 中的名称
        const destSchemaPath = path.join(destinationDir, 'schema.yaml');
        const schemaContent = fs.readFileSync(destSchemaPath, 'utf-8');
        const schema = parseSchema(schemaContent);
        schema.name = destinationName;

        fs.writeFileSync(destSchemaPath, stringifyYaml(schema));

        if (spinner) spinner.succeed(`已将 '${source}' 派生为 '${destinationName}'`);

        if (options?.json) {
          console.log(JSON.stringify({
            forked: true,
            source,
            sourcePath: sourceDir,
            sourceLocation,
            destination: destinationName,
            destinationPath: destinationDir,
          }, null, 2));
        } else {
          console.log(`\n来源：${sourceDir} (${sourceLocation})`);
          console.log(`目标：${destinationDir}`);
          console.log(`\n现在可以在此处定制 Schema：`);
          console.log(`  ${destinationDir}/schema.yaml`);
        }
      } catch (error) {
        if (spinner) spinner.fail(`派生失败`);
        if (options?.json) {
          console.log(JSON.stringify({
            forked: false,
            error: (error as Error).message,
          }, null, 2));
        } else {
          console.error(`错误：${(error as Error).message}`);
        }
        process.exitCode = 1;
      }
    });

  // schema init
  schemaCmd
    .command('init <name>')
    .description('创建新的项目本地 Schema')
    .option('--json', '以 JSON 格式输出')
    .option('--description <text>', 'Schema 描述')
    .option('--artifacts <list>', '逗号分隔的制品 ID（proposal,specs,design,tasks）')
    .option('--default', '设为项目默认 Schema')
    .option('--no-default', '不提示设为默认')
    .option('--force', '覆盖已存在的 Schema')
    .action(async (
      name: string,
      options?: {
        json?: boolean;
        description?: string;
        artifacts?: string;
        default?: boolean;
        force?: boolean;
      }
    ) => {
      const spinner = options?.json ? null : ora();

      try {
        const projectRoot = process.cwd();

        // 校验名称
        if (!isValidSchemaName(name)) {
          if (options?.json) {
            console.log(JSON.stringify({
              created: false,
              error: `Schema 名称 '${name}' 无效。请使用 kebab-case（例如 my-workflow）`,
            }, null, 2));
          } else {
            console.error(`错误：Schema 名称 '${name}' 无效`);
            console.error('Schema 名称必须为 kebab-case（例如 my-workflow）');
          }
          process.exitCode = 1;
          return;
        }

        const schemaDir = path.join(getProjectSchemasDir(projectRoot), name);

        // 检查是否已存在
        if (fs.existsSync(schemaDir)) {
          if (!options?.force) {
            if (options?.json) {
              console.log(JSON.stringify({
                created: false,
                error: `Schema '${name}' 已存在`,
                suggestion: '使用 --force 覆盖，或使用 "openspec schema fork" 进行复制',
              }, null, 2));
            } else {
              console.error(`错误：Schema '${name}' 已存在于 ${schemaDir}`);
              console.error('使用 --force 覆盖，或使用 "openspec schema fork" 进行复制');
            }
            process.exitCode = 1;
            return;
          }

          if (spinner) spinner.start(`正在移除已有 Schema '${name}'...`);
          fs.rmSync(schemaDir, { recursive: true });
        }

        // 确定制品和描述
        let description: string;
        let selectedArtifactIds: string[];

        // 检查是否通过显式参数指定（非交互模式）
        const hasExplicitOptions = options?.description !== undefined || options?.artifacts !== undefined;
        const isInteractive = !options?.json && !hasExplicitOptions && process.stdout.isTTY;

        if (isInteractive) {
          // 交互模式
          const { input, checkbox, confirm } = await import('@inquirer/prompts');

          description = await input({
            message: 'Schema 描述：',
            default: `${name} 的自定义工作流 Schema`,
          });

          const artifactChoices = DEFAULT_ARTIFACTS.map((a) => ({
            name: a.id,
            value: a.id,
            checked: true,
          }));

          selectedArtifactIds = await checkbox({
            message: '选择要包含的制品：',
            choices: artifactChoices,
          });

          if (selectedArtifactIds.length === 0) {
            console.error('错误：至少需要选择一个制品');
            process.exitCode = 1;
            return;
          }

          // 询问是否设为默认（除非已传入 --no-default）
          if (options?.default === undefined) {
            const setAsDefault = await confirm({
              message: '是否设为项目默认 Schema？',
              default: false,
            });

            if (setAsDefault) {
              options = { ...options, default: true };
            }
          }
        } else {
          // 非交互模式
          description = options?.description || `${name} 的自定义工作流 Schema`;

          if (options?.artifacts) {
            selectedArtifactIds = options.artifacts.split(',').map((a) => a.trim());

            // 校验制品 ID
            const validIds = DEFAULT_ARTIFACTS.map((a) => a.id);
            for (const id of selectedArtifactIds) {
              if (!validIds.includes(id)) {
                if (options?.json) {
                  console.log(JSON.stringify({
                    created: false,
                    error: `未知的制品 '${id}'`,
                    valid: validIds,
                  }, null, 2));
                } else {
                  console.error(`错误：未知的制品 '${id}'`);
                  console.error(`可用的制品：${validIds.join('、')}`);
                }
                process.exitCode = 1;
                return;
              }
            }
          } else {
            // 默认包含所有制品
            selectedArtifactIds = DEFAULT_ARTIFACTS.map((a) => a.id);
          }
        }

        // 创建 Schema 目录
        if (spinner) spinner.start(`正在创建 Schema '${name}'...`);
        fs.mkdirSync(schemaDir, { recursive: true });

        // 构建制品数组并设置合适的依赖关系
        const selectedArtifacts = selectedArtifactIds.map((id) => {
          const template = DEFAULT_ARTIFACTS.find((a) => a.id === id)!;
          const artifact: Artifact = {
            id: template.id,
            generates: template.generates,
            description: template.description,
            template: template.template,
            requires: [],
          };

          // 根据典型工作流设置依赖关系
          if (id === 'specs' && selectedArtifactIds.includes('proposal')) {
            artifact.requires = ['proposal'];
          } else if (id === 'design' && selectedArtifactIds.includes('specs')) {
            artifact.requires = ['specs'];
          } else if (id === 'tasks') {
            const requires: string[] = [];
            if (selectedArtifactIds.includes('design')) requires.push('design');
            else if (selectedArtifactIds.includes('specs')) requires.push('specs');
            artifact.requires = requires;
          }

          return artifact;
        });

        // 创建 schema.yaml
        const schema: SchemaYaml = {
          name,
          version: 1,
          description,
          artifacts: selectedArtifacts,
        };

        // 如果包含 tasks 则添加 apply 阶段
        if (selectedArtifactIds.includes('tasks')) {
          schema.apply = {
            requires: ['tasks'],
            tracks: 'tasks.md',
          };
        }

        fs.writeFileSync(
          path.join(schemaDir, 'schema.yaml'),
          stringifyYaml(schema)
        );

        // 在 templates/ 子目录（标准位置）中创建模板文件
        const templatesDir = path.join(schemaDir, 'templates');
        for (const artifact of selectedArtifacts) {
          const templatePath = path.join(templatesDir, artifact.template);
          const templateDir = path.dirname(templatePath);

          if (!fs.existsSync(templateDir)) {
            fs.mkdirSync(templateDir, { recursive: true });
          }

          // 创建默认模板内容
          const templateContent = createDefaultTemplate(artifact.id);
          fs.writeFileSync(templatePath, templateContent);
        }

        // 如果指定了 --default 则更新配置
        if (options?.default) {
          const configPath = path.join(projectRoot, 'openspec', 'config.yaml');

          if (fs.existsSync(configPath)) {
            const { parse: parseYaml, stringify: stringifyYaml2 } = await import('yaml');
            const configContent = fs.readFileSync(configPath, 'utf-8');
            const config = parseYaml(configContent) || {};
            config.defaultSchema = name;
            fs.writeFileSync(configPath, stringifyYaml2(config));
          } else {
            // 创建配置文件
            const configDir = path.dirname(configPath);
            if (!fs.existsSync(configDir)) {
              fs.mkdirSync(configDir, { recursive: true });
            }
            fs.writeFileSync(configPath, stringifyYaml({ defaultSchema: name }));
          }
        }

        if (spinner) spinner.succeed(`已创建 Schema '${name}'`);

        if (options?.json) {
          console.log(JSON.stringify({
            created: true,
            path: schemaDir,
            schema: name,
            artifacts: selectedArtifactIds,
            setAsDefault: options?.default || false,
          }, null, 2));
        } else {
          console.log(`\nSchema 已创建：${schemaDir}`);
          console.log(`\n制品：${selectedArtifactIds.join('、')}`);
          if (options?.default) {
            console.log(`\n已设为项目默认 Schema。`);
          }
          console.log(`\n后续步骤：`);
          console.log(`  1. 编辑 ${schemaDir}/schema.yaml 以定制制品`);
          console.log(`  2. 修改 Schema 目录中的模板`);
          console.log(`  3. 使用方式：openspec new --schema ${name}`);
        }
      } catch (error) {
        if (spinner) spinner.fail(`创建失败`);
        if (options?.json) {
          console.log(JSON.stringify({
            created: false,
            error: (error as Error).message,
          }, null, 2));
        } else {
          console.error(`错误：${(error as Error).message}`);
        }
        process.exitCode = 1;
      }
    });
}

/**
 * 为制品创建默认模板内容。
 */
function createDefaultTemplate(artifactId: string): string {
  switch (artifactId) {
    case 'proposal':
      return `## Why

<!-- 描述此变更的动机 -->

## What Changes

<!-- 描述将要发生的变化 -->

## Capabilities

### New Capabilities
<!-- 列出新增的能力 -->

### Modified Capabilities
<!-- 列出修改的能力 -->

## Impact

<!-- 描述对现有功能的影响 -->
`;

    case 'specs':
      return `## ADDED Requirements

### Requirement: Example requirement

Description of the requirement.

#### Scenario: Example scenario
- **WHEN** some condition
- **THEN** some outcome
`;

    case 'design':
      return `## Context

<!-- 背景和上下文 -->

## Goals / Non-Goals

**Goals:**
<!-- 列出目标 -->

**Non-Goals:**
<!-- 列出非目标 -->

## Decisions

### 1. Decision Name

描述和理由。

**Alternatives considered:**
- Alternative 1: Rejected because...

## Risks / Trade-offs

<!-- 列出风险和权衡 -->
`;

    case 'tasks':
      return `## Implementation Tasks

- [ ] Task 1
- [ ] Task 2
- [ ] Task 3
`;

    default:
      return `## ${artifactId}

<!-- Add content here -->
`;
  }
}
