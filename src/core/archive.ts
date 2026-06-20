import { promises as fs } from 'fs';
import path from 'path';
import { getTaskProgressForChange, formatTaskStatus } from '../utils/task-progress.js';
import { Validator } from './validation/validator.js';
import chalk from 'chalk';
import {
  findSpecUpdates,
  buildUpdatedSpec,
  writeUpdatedSpec,
  type SpecUpdate,
} from './specs-apply.js';

/**
 * 递归复制目录。当 fs.rename 失败时使用（例如 Windows 上的 EPERM）。
 */
async function copyDirRecursive(src: string, dest: string): Promise<void> {
  await fs.mkdir(dest, { recursive: true });
  const entries = await fs.readdir(src, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      await copyDirRecursive(srcPath, destPath);
    } else {
      await fs.copyFile(srcPath, destPath);
    }
  }
}

/**
 * 将目录从 src 移动到 dest。在 Windows 上，fs.rename() 当目录非空或
 * 其他进程（IDE、文件监视器、杀毒软件）打开该目录时经常因 EPERM 而失败。
 * 当 rename 因 EPERM 或 EXDEV 失败时，回退为复制后删除。
 */
async function moveDirectory(src: string, dest: string): Promise<void> {
  try {
    await fs.rename(src, dest);
  } catch (err: any) {
    const code = err?.code;
    if (code === 'EPERM' || code === 'EXDEV') {
      await copyDirRecursive(src, dest);
      await fs.rm(src, { recursive: true, force: true });
    } else {
      throw err;
    }
  }
}

export class ArchiveCommand {
  async execute(
    changeName?: string,
    options: { yes?: boolean; skipSpecs?: boolean; noValidate?: boolean; validate?: boolean } = {}
  ): Promise<void> {
    const targetPath = '.';
    const changesDir = path.join(targetPath, 'openspec', 'changes');
    const archiveDir = path.join(changesDir, 'archive');
    const mainSpecsDir = path.join(targetPath, 'openspec', 'specs');

    // 检查变更目录是否存在
    try {
      await fs.access(changesDir);
    } catch {
      throw new Error("未找到 OpenSpec 变更目录。请先运行 'openspec init'。");
    }

    // 如果未提供变更名称，交互式获取
    if (!changeName) {
      const selectedChange = await this.selectChange(changesDir);
      if (!selectedChange) {
        console.log('未选择变更。已中止。');
        return;
      }
      changeName = selectedChange;
    }

    const changeDir = path.join(changesDir, changeName);

    // 验证变更存在
    try {
      const stat = await fs.stat(changeDir);
      if (!stat.isDirectory()) {
        throw new Error(`未找到变更 '${changeName}'。`);
      }
    } catch {
      throw new Error(`未找到变更 '${changeName}'。`);
    }

    const skipValidation = options.validate === false || options.noValidate === true;

    // 归档前校验规格和变更
    if (!skipValidation) {
      const validator = new Validator();
      let hasValidationErrors = false;

      // 校验 proposal.md（非阻塞，除非未来需要严格模式）
      const changeFile = path.join(changeDir, 'proposal.md');
      try {
        await fs.access(changeFile);
        const changeReport = await validator.validateChange(changeFile);
        // 提案校验仅为提示信息（不阻塞归档）
        if (!changeReport.valid) {
          console.log(chalk.yellow(`\nproposal.md 中的提案警告（非阻塞）：`));
          for (const issue of changeReport.issues) {
            const symbol = issue.level === 'ERROR' ? '⚠' : (issue.level === 'WARNING' ? '⚠' : 'ℹ');
            console.log(chalk.yellow(`  ${symbol} ${issue.message}`));
          }
        }
      } catch {
        // 变更文件不存在，跳过校验
      }

      // 如果存在，校验变更目录下的 delta 格式规格文件
      const changeSpecsDir = path.join(changeDir, 'specs');
      let hasDeltaSpecs = false;
      try {
        const candidates = await fs.readdir(changeSpecsDir, { withFileTypes: true });
        for (const c of candidates) {
          if (c.isDirectory()) {
            try {
              const candidatePath = path.join(changeSpecsDir, c.name, 'spec.md');
              await fs.access(candidatePath);
              const content = await fs.readFile(candidatePath, 'utf-8');
              if (/^##\s+(ADDED|MODIFIED|REMOVED|RENAMED)\s+Requirements/m.test(content)) {
                hasDeltaSpecs = true;
                break;
              }
            } catch {}
          }
        }
      } catch {}
      if (hasDeltaSpecs) {
        const deltaReport = await validator.validateChangeDeltaSpecs(changeDir);
        if (!deltaReport.valid) {
          hasValidationErrors = true;
          console.log(chalk.red(`\n变更 delta 规格中的校验错误：`));
          for (const issue of deltaReport.issues) {
            if (issue.level === 'ERROR') {
              console.log(chalk.red(`  ✗ ${issue.message}`));
            } else if (issue.level === 'WARNING') {
              console.log(chalk.yellow(`  ⚠ ${issue.message}`));
            }
          }
        }
      }

      if (hasValidationErrors) {
        console.log(chalk.red('\n校验失败。请在归档前修复错误。'));
        console.log(chalk.yellow('要跳过校验（不推荐），请使用 --no-validate 标志。'));
        return;
      }
    } else {
      // 跳过校验时记录警告
      const timestamp = new Date().toISOString();

      if (!options.yes) {
        const { confirm } = await import('@inquirer/prompts');
        const proceed = await confirm({
          message: chalk.yellow('⚠️  警告：跳过校验可能会归档无效的规格。是否继续？(y/N)'),
          default: false
        });
        if (!proceed) {
          console.log('归档已取消。');
          return;
        }
      } else {
        console.log(chalk.yellow(`\n⚠️  警告：跳过校验可能会归档无效的规格。`));
      }

      console.log(chalk.yellow(`[${timestamp}] 变更已跳过校验：${changeName}`));
      console.log(chalk.yellow(`受影响的文件：${changeDir}`));
    }

    // 显示进度并检查未完成任务
    const progress = await getTaskProgressForChange(changesDir, changeName);
    const status = formatTaskStatus(progress);
    console.log(`任务状态：${status}`);

    const incompleteTasks = Math.max(progress.total - progress.completed, 0);
    if (incompleteTasks > 0) {
      if (!options.yes) {
        const { confirm } = await import('@inquirer/prompts');
        const proceed = await confirm({
          message: `警告：发现 ${incompleteTasks} 个未完成任务。是否继续？`,
          default: false
        });
        if (!proceed) {
          console.log('归档已取消。');
          return;
        }
      } else {
        console.log(`警告：发现 ${incompleteTasks} 个未完成任务。由于 --yes 标志而继续。`);
      }
    }

    // 处理规格更新，除非设置了 skipSpecs 标志
    if (options.skipSpecs) {
      console.log('正在跳过规格更新（已提供 --skip-specs 标志）。');
    } else {
      // 查找需要更新的规格
      const specUpdates = await findSpecUpdates(changeDir, mainSpecsDir);

      if (specUpdates.length > 0) {
        console.log('\n待更新的规格：');
        for (const update of specUpdates) {
          const status = update.exists ? '更新' : '创建';
          const capability = path.basename(path.dirname(update.target));
          console.log(`  ${capability}：${status}`);
        }

        let shouldUpdateSpecs = true;
        if (!options.yes) {
          const { confirm } = await import('@inquirer/prompts');
          shouldUpdateSpecs = await confirm({
            message: '是否继续规格更新？',
            default: true
          });
          if (!shouldUpdateSpecs) {
            console.log('正在跳过规格更新。继续归档。');
          }
        }

        if (shouldUpdateSpecs) {
          // 先准备所有更新（校验阶段，不写入）
          const prepared: Array<{ update: SpecUpdate; rebuilt: string; counts: { added: number; modified: number; removed: number; renamed: number } }> = [];
          try {
            for (const update of specUpdates) {
              const built = await buildUpdatedSpec(update, changeName!);
              prepared.push({ update, rebuilt: built.rebuilt, counts: built.counts });
            }
          } catch (err: any) {
            console.log(String(err.message || err));
            console.log('已中止。未更改任何文件。');
            return;
          }

          // 所有校验已通过；预校验重建的完整规格，然后写入文件并显示计数
          let totals = { added: 0, modified: 0, removed: 0, renamed: 0 };
          for (const p of prepared) {
            const specName = path.basename(path.dirname(p.update.target));
            if (!skipValidation) {
              const report = await new Validator().validateSpecContent(specName, p.rebuilt);
              if (!report.valid) {
                console.log(chalk.red(`\n${specName} 的重建规格中的校验错误（将不写入变更）：`));
                for (const issue of report.issues) {
                  if (issue.level === 'ERROR') console.log(chalk.red(`  ✗ ${issue.message}`));
                  else if (issue.level === 'WARNING') console.log(chalk.yellow(`  ⚠ ${issue.message}`));
                }
                console.log('已中止。未更改任何文件。');
                return;
              }
            }
            await writeUpdatedSpec(p.update, p.rebuilt, p.counts);
            totals.added += p.counts.added;
            totals.modified += p.counts.modified;
            totals.removed += p.counts.removed;
            totals.renamed += p.counts.renamed;
          }
          console.log(
            `总计：+ ${totals.added}, ~ ${totals.modified}, - ${totals.removed}, → ${totals.renamed}`
          );
          console.log('规格更新成功。');
        }
      }
    }

    // 创建带日期前缀的归档目录
    const archiveName = `${this.getArchiveDate()}-${changeName}`;
    const archivePath = path.join(archiveDir, archiveName);

    // 检查归档是否已存在
    try {
      await fs.access(archivePath);
      throw new Error(`归档 '${archiveName}' 已存在。`);
    } catch (error: any) {
      if (error.code !== 'ENOENT') {
        throw error;
      }
    }

    // 如需要则创建归档目录
    await fs.mkdir(archiveDir, { recursive: true });

    // 将变更移动到归档（在 EPERM/EXDEV 时使用复制+删除，例如 Windows）
    await moveDirectory(changeDir, archivePath);

    console.log(`变更 '${changeName}' 已归档为 '${archiveName}'。`);
  }

  private async selectChange(changesDir: string): Promise<string | null> {
    const { select } = await import('@inquirer/prompts');
    // 获取变更中的所有目录（排除 archive）
    const entries = await fs.readdir(changesDir, { withFileTypes: true });
    const changeDirs = entries
      .filter(entry => entry.isDirectory() && entry.name !== 'archive')
      .map(entry => entry.name)
      .sort();

    if (changeDirs.length === 0) {
      console.log('未找到活动变更。');
      return null;
    }

    // 构建包含进度的选项以避免重复列表
    let choices: Array<{ name: string; value: string }> = changeDirs.map(name => ({ name, value: name }));
    try {
      const progressList: Array<{ id: string; status: string }> = [];
      for (const id of changeDirs) {
        const progress = await getTaskProgressForChange(changesDir, id);
        const status = formatTaskStatus(progress);
        progressList.push({ id, status });
      }
      const nameWidth = Math.max(...progressList.map(p => p.id.length));
      choices = progressList.map(p => ({
        name: `${p.id.padEnd(nameWidth)}     ${p.status}`,
        value: p.id
      }));
    } catch {
      // 如果任何步骤失败，回退为简单名称
      choices = changeDirs.map(name => ({ name, value: name }));
    }

    try {
      const answer = await select({
        message: '选择要归档的变更',
        choices
      });
      return answer;
    } catch (error) {
      // 用户取消（Ctrl+C）
      return null;
    }
  }

  private getArchiveDate(): string {
    // 返回 YYYY-MM-DD 格式的日期
    return new Date().toISOString().split('T')[0];
  }
}
