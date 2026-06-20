import { program } from 'commander';
import { existsSync, readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { MarkdownParser } from '../core/parsers/markdown-parser.js';
import { Validator } from '../core/validation/validator.js';
import type { Spec } from '../core/schemas/index.js';
import { isInteractive } from '../utils/interactive.js';
import { getSpecIds } from '../utils/item-discovery.js';

const SPECS_DIR = 'openspec/specs';

interface ShowOptions {
  json?: boolean;
  // 仅 JSON 过滤器（原始文本模式无过滤器）
  requirements?: boolean;
  scenarios?: boolean; // --no-scenarios 将此设为 false（仅 JSON）
  requirement?: string; // 仅 JSON
  noInteractive?: boolean;
}

function parseSpecFromFile(specPath: string, specId: string): Spec {
  const content = readFileSync(specPath, 'utf-8');
  const parser = new MarkdownParser(content);
  return parser.parseSpec(specId);
}

function validateRequirementIndex(spec: Spec, requirementOpt?: string): number | undefined {
  if (!requirementOpt) return undefined;
  const index = Number.parseInt(requirementOpt, 10);
  if (!Number.isInteger(index) || index < 1 || index > spec.requirements.length) {
    throw new Error(`需求 ${requirementOpt} 未找到`);
  }
  return index - 1; // 转换为从 0 开始的索引
}

function filterSpec(spec: Spec, options: ShowOptions): Spec {
  const requirementIndex = validateRequirementIndex(spec, options.requirement);
  const includeScenarios = options.scenarios !== false && !options.requirements;

  const filteredRequirements = (requirementIndex !== undefined
    ? [spec.requirements[requirementIndex]]
    : spec.requirements
  ).map(req => ({
    text: req.text,
    scenarios: includeScenarios ? req.scenarios : [],
  }));

  const metadata = spec.metadata ?? { version: '1.0.0', format: 'openspec' as const };

  return {
    name: spec.name,
    overview: spec.overview,
    requirements: filteredRequirements,
    metadata,
  };
}

/**
 * 打印规格文件的原始 Markdown 内容，不进行任何格式化。
 * 原始优先模式确保文本模式作为确定性输出的透传。
 */
function printSpecTextRaw(specPath: string): void {
  const content = readFileSync(specPath, 'utf-8');
  console.log(content);
}

export class SpecCommand {
  private SPECS_DIR = 'openspec/specs';

  async show(specId?: string, options: ShowOptions = {}): Promise<void> {
    if (!specId) {
      const canPrompt = isInteractive(options);
      const specIds = await getSpecIds();
      if (canPrompt && specIds.length > 0) {
        const { select } = await import('@inquirer/prompts');
        specId = await select({
          message: '选择要查看的规格',
          choices: specIds.map(id => ({ name: id, value: id })),
        });
      } else {
        throw new Error('缺少必需参数 <spec-id>');
      }
    }

    const specPath = join(this.SPECS_DIR, specId, 'spec.md');
    if (!existsSync(specPath)) {
      throw new Error(`规格 '${specId}' 未找到，路径：openspec/specs/${specId}/spec.md`);
    }

    if (options.json) {
      if (options.requirements && options.requirement) {
        throw new Error('选项 --requirements 和 --requirement 不能同时使用');
      }
      const parsed = parseSpecFromFile(specPath, specId);
      const filtered = filterSpec(parsed, options);
      const output = {
        id: specId,
        title: parsed.name,
        overview: parsed.overview,
        requirementCount: filtered.requirements.length,
        requirements: filtered.requirements,
        metadata: parsed.metadata ?? { version: '1.0.0', format: 'openspec' as const },
      };
      console.log(JSON.stringify(output, null, 2));
      return;
    }
    printSpecTextRaw(specPath);
  }
}

export function registerSpecCommand(rootProgram: typeof program) {
  const specCommand = rootProgram
    .command('spec')
    .description('管理和查看 OpenSpec 规格');

  // 基于名词的命令的弃用提示
  specCommand.hook('preAction', () => {
    console.error('警告："openspec spec ..." 命令已弃用。请使用动词优先的命令（例如 "openspec show"、"openspec validate --specs"）。');
  });

  specCommand
    .command('show [spec-id]')
    .description('显示特定规格')
    .option('--json', '以 JSON 格式输出')
    .option('--requirements', '仅 JSON：仅显示需求（排除场景）')
    .option('--no-scenarios', '仅 JSON：排除场景内容')
    .option('-r, --requirement <id>', '仅 JSON：按 ID 显示特定需求（从 1 开始）')
    .option('--no-interactive', '禁用交互式提示')
    .action(async (specId: string | undefined, options: ShowOptions & { noInteractive?: boolean }) => {
      try {
        const cmd = new SpecCommand();
        await cmd.show(specId, options as any);
      } catch (error) {
        console.error(`错误：${error instanceof Error ? error.message : '未知错误'}`);
        process.exitCode = 1;
      }
    });

  specCommand
    .command('list')
    .description('列出所有可用规格')
    .option('--json', '以 JSON 格式输出')
    .option('--long', '显示 ID、标题和数量')
    .action((options: { json?: boolean; long?: boolean }) => {
      try {
        if (!existsSync(SPECS_DIR)) {
          console.log('未找到项目');
          return;
        }

        const specs = readdirSync(SPECS_DIR, { withFileTypes: true })
          .filter(dirent => dirent.isDirectory())
          .map(dirent => {
            const specPath = join(SPECS_DIR, dirent.name, 'spec.md');
            if (existsSync(specPath)) {
              try {
                const spec = parseSpecFromFile(specPath, dirent.name);
                
                return {
                  id: dirent.name,
                  title: spec.name,
                  requirementCount: spec.requirements.length
                };
              } catch {
                return {
                  id: dirent.name,
                  title: dirent.name,
                  requirementCount: 0
                };
              }
            }
            return null;
          })
          .filter((spec): spec is { id: string; title: string; requirementCount: number } => spec !== null)
          .sort((a, b) => a.id.localeCompare(b.id));

        if (options.json) {
          console.log(JSON.stringify(specs, null, 2));
        } else {
          if (specs.length === 0) {
            console.log('未找到项目');
            return;
          }
          if (!options.long) {
            specs.forEach(spec => console.log(spec.id));
            return;
          }
          specs.forEach(spec => {
            console.log(`${spec.id}: ${spec.title} [requirements ${spec.requirementCount}]`);
          });
        }
      } catch (error) {
        console.error(`错误：${error instanceof Error ? error.message : '未知错误'}`);
        process.exitCode = 1;
      }
    });

  specCommand
    .command('validate [spec-id]')
    .description('校验规格结构')
    .option('--strict', '启用严格校验模式')
    .option('--json', '以 JSON 格式输出校验报告')
    .option('--no-interactive', '禁用交互式提示')
    .action(async (specId: string | undefined, options: { strict?: boolean; json?: boolean; noInteractive?: boolean }) => {
      try {
        if (!specId) {
          const canPrompt = isInteractive(options);
          const specIds = await getSpecIds();
          if (canPrompt && specIds.length > 0) {
            const { select } = await import('@inquirer/prompts');
            specId = await select({
              message: '选择要校验的规格',
              choices: specIds.map(id => ({ name: id, value: id })),
            });
          } else {
            throw new Error('缺少必需参数 <spec-id>');
          }
        }

        const specPath = join(SPECS_DIR, specId, 'spec.md');

        if (!existsSync(specPath)) {
          throw new Error(`规格 '${specId}' 未找到，路径：openspec/specs/${specId}/spec.md`);
        }

        const validator = new Validator(options.strict);
        const report = await validator.validateSpec(specPath);

        if (options.json) {
          console.log(JSON.stringify(report, null, 2));
        } else {
          if (report.valid) {
            console.log(`规格 '${specId}' 校验通过`);
          } else {
            console.error(`规格 '${specId}' 存在问题`);
            report.issues.forEach(issue => {
              const label = issue.level === 'ERROR' ? '错误' : issue.level;
              const prefix = issue.level === 'ERROR' ? '✗' : issue.level === 'WARNING' ? '⚠' : 'ℹ';
              console.error(`${prefix} [${label}] ${issue.path}: ${issue.message}`);
            });
          }
        }
        process.exitCode = report.valid ? 0 : 1;
      } catch (error) {
        console.error(`错误：${error instanceof Error ? error.message : '未知错误'}`);
        process.exitCode = 1;
      }
    });

  return specCommand;
}
