/**
 * 规格应用逻辑
 *
 * 从 ArchiveCommand 中提取，以支持独立的规格应用。
 * 将变更中的 delta 规格应用到主规格而不进行归档。
 */

import { promises as fs } from 'fs';
import path from 'path';
import chalk from 'chalk';
import {
  extractRequirementsSection,
  parseDeltaSpec,
  normalizeRequirementName,
  type RequirementBlock,
} from './parsers/requirement-blocks.js';
import { findMainSpecStructureIssues } from './parsers/spec-structure.js';
import { Validator } from './validation/validator.js';

// -----------------------------------------------------------------------------
// 类型
// -----------------------------------------------------------------------------

export interface SpecUpdate {
  source: string;
  target: string;
  exists: boolean;
}

export interface ApplyResult {
  capability: string;
  added: number;
  modified: number;
  removed: number;
  renamed: number;
}

export interface SpecsApplyOutput {
  changeName: string;
  capabilities: ApplyResult[];
  totals: {
    added: number;
    modified: number;
    removed: number;
    renamed: number;
  };
  noChanges: boolean;
}

// -----------------------------------------------------------------------------
// 公共 API
// -----------------------------------------------------------------------------

/**
 * 查找变更中所有需要应用的 delta 规格文件。
 */
export async function findSpecUpdates(changeDir: string, mainSpecsDir: string): Promise<SpecUpdate[]> {
  const updates: SpecUpdate[] = [];
  const changeSpecsDir = path.join(changeDir, 'specs');

  try {
    const entries = await fs.readdir(changeSpecsDir, { withFileTypes: true });

    for (const entry of entries) {
      if (entry.isDirectory()) {
        const specFile = path.join(changeSpecsDir, entry.name, 'spec.md');
        const targetFile = path.join(mainSpecsDir, entry.name, 'spec.md');

        try {
          await fs.access(specFile);

          // 检查目标是否存在
          let exists = false;
          try {
            await fs.access(targetFile);
            exists = true;
          } catch {
            exists = false;
          }

          updates.push({
            source: specFile,
            target: targetFile,
            exists,
          });
        } catch {
          // 源规格不存在，跳过
        }
      }
    }
  } catch {
    // 变更中没有规格目录
  }

  return updates;
}

/**
 * 通过应用 delta 操作构建更新的规格。
 * 返回重建的内容和操作计数。
 */
export async function buildUpdatedSpec(
  update: SpecUpdate,
  changeName: string
): Promise<{ rebuilt: string; counts: { added: number; modified: number; removed: number; renamed: number } }> {
  // 读取变更规格内容（预期为 delta 格式）
  const changeContent = await fs.readFile(update.source, 'utf-8');

  // 从变更规格文件中解析 delta
  const plan = parseDeltaSpec(changeContent);
  const specName = path.basename(path.dirname(update.target));

  // 预校验各部分内的重复项
  const addedNames = new Set<string>();
  for (const add of plan.added) {
    const name = normalizeRequirementName(add.name);
    if (addedNames.has(name)) {
      throw new Error(
        `${specName} 校验失败 - ADDED 中标题 "### Requirement: ${add.name}" 存在重复需求`
      );
    }
    addedNames.add(name);
  }
  const modifiedNames = new Set<string>();
  for (const mod of plan.modified) {
    const name = normalizeRequirementName(mod.name);
    if (modifiedNames.has(name)) {
      throw new Error(
        `${specName} 校验失败 - MODIFIED 中标题 "### Requirement: ${mod.name}" 存在重复需求`
      );
    }
    modifiedNames.add(name);
  }
  const removedNamesSet = new Set<string>();
  for (const rem of plan.removed) {
    const name = normalizeRequirementName(rem);
    if (removedNamesSet.has(name)) {
      throw new Error(
        `${specName} 校验失败 - REMOVED 中标题 "### Requirement: ${rem}" 存在重复需求`
      );
    }
    removedNamesSet.add(name);
  }
  const renamedFromSet = new Set<string>();
  const renamedToSet = new Set<string>();
  for (const { from, to } of plan.renamed) {
    const fromNorm = normalizeRequirementName(from);
    const toNorm = normalizeRequirementName(to);
    if (renamedFromSet.has(fromNorm)) {
      throw new Error(
        `${specName} 校验失败 - RENAMED 中标题 "### Requirement: ${from}" 的 FROM 重复`
      );
    }
    if (renamedToSet.has(toNorm)) {
      throw new Error(
        `${specName} 校验失败 - RENAMED 中标题 "### Requirement: ${to}" 的 TO 重复`
      );
    }
    renamedFromSet.add(fromNorm);
    renamedToSet.add(toNorm);
  }

  // 预校验跨部分冲突
  const conflicts: Array<{ name: string; a: string; b: string }> = [];
  for (const n of modifiedNames) {
    if (removedNamesSet.has(n)) conflicts.push({ name: n, a: 'MODIFIED', b: 'REMOVED' });
    if (addedNames.has(n)) conflicts.push({ name: n, a: 'MODIFIED', b: 'ADDED' });
  }
  for (const n of addedNames) {
    if (removedNamesSet.has(n)) conflicts.push({ name: n, a: 'ADDED', b: 'REMOVED' });
  }
  // 重命名交互：MODIFIED 必须引用新的标题，而非 FROM
  for (const { from, to } of plan.renamed) {
    const fromNorm = normalizeRequirementName(from);
    const toNorm = normalizeRequirementName(to);
    if (modifiedNames.has(fromNorm)) {
      throw new Error(
        `${specName} 校验失败 - 当存在重命名时，MODIFIED 必须引用新标题 "### Requirement: ${to}"`
      );
    }
    // 检测 ADDED 与 RENAMED TO 冲突
    if (addedNames.has(toNorm)) {
      throw new Error(
        `${specName} 校验失败 - RENAMED TO 标题与 ADDED 冲突，针对 "### Requirement: ${to}"`
      );
    }
  }
  if (conflicts.length > 0) {
    const c = conflicts[0];
    throw new Error(
      `${specName} 校验失败 - 需求存在于多个部分（${c.a} 和 ${c.b}），针对标题 "### Requirement: ${c.name}"`
    );
  }
  const hasAnyDelta = plan.added.length + plan.modified.length + plan.removed.length + plan.renamed.length > 0;
  if (!hasAnyDelta) {
    throw new Error(
      `Delta 解析未找到 ${path.basename(path.dirname(update.source))} 的操作。` +
        `请在变更规格中提供 ADDED/MODIFIED/REMOVED/RENAMED 部分。`
    );
  }

  // 加载或创建基础目标内容
  let targetContent: string;
  let isNewSpec = false;
  try {
    targetContent = await fs.readFile(update.target, 'utf-8');
  } catch {
    // 目标规格不存在；新规格不允许 MODIFIED 和 RENAMED
    // REMOVED 将被忽略并显示警告，因为没有内容可移除
    if (plan.modified.length > 0 || plan.renamed.length > 0) {
      throw new Error(
        `${specName}：目标规格不存在；新规格仅允许 ADDED 需求。MODIFIED 和 RENAMED 操作需要已存在的规格。`
      );
    }
    // 对新规格中 REMOVED 需求被忽略发出警告
    if (plan.removed.length > 0) {
      console.log(
        chalk.yellow(
          `⚠️  警告：${specName} - ${plan.removed.length} 个 REMOVED 需求已忽略，因为是新规格（没有可移除的内容）。`
        )
      );
    }
    isNewSpec = true;
    targetContent = buildSpecSkeleton(specName, changeName);
  }

  const structureIssues = findMainSpecStructureIssues(targetContent);
  if (structureIssues.length > 0) {
    const details = structureIssues
      .map(issue => `第 ${issue.line} 行：${issue.message}`)
      .join('\n');
    throw new Error(
      `${specName}：目标规格结构无效，修复后才能更新：\n${details}`
    );
  }

  // 提取需求部分并构建名称->块映射
  const parts = extractRequirementsSection(targetContent);
  const nameToBlock = new Map<string, RequirementBlock>();
  for (const block of parts.bodyBlocks) {
    nameToBlock.set(normalizeRequirementName(block.name), block);
  }

  // 按顺序应用操作：RENAMED → REMOVED → MODIFIED → ADDED
  // RENAMED
  for (const r of plan.renamed) {
    const from = normalizeRequirementName(r.from);
    const to = normalizeRequirementName(r.to);
    if (!nameToBlock.has(from)) {
      throw new Error(`${specName} RENAMED 失败，标题 "### Requirement: ${r.from}" - 未找到源`);
    }
    if (nameToBlock.has(to)) {
      throw new Error(`${specName} RENAMED 失败，标题 "### Requirement: ${r.to}" - 目标已存在`);
    }
    const block = nameToBlock.get(from)!;
    const newHeader = `### Requirement: ${to}`;
    const rawLines = block.raw.split('\n');
    rawLines[0] = newHeader;
    const renamedBlock: RequirementBlock = {
      headerLine: newHeader,
      name: to,
      raw: rawLines.join('\n'),
    };
    nameToBlock.delete(from);
    nameToBlock.set(to, renamedBlock);
  }

  // REMOVED
  for (const name of plan.removed) {
    const key = normalizeRequirementName(name);
    if (!nameToBlock.has(key)) {
      // 对于新规格，REMOVED 需求已在上文警告并忽略
      // 对于已有规格，缺失的需求是错误
      if (!isNewSpec) {
        throw new Error(`${specName} REMOVED 失败，标题 "### Requirement: ${name}" - 未找到`);
      }
      // 跳过新规格的移除（上文已警告）
      continue;
    }
    nameToBlock.delete(key);
  }

  // MODIFIED
  for (const mod of plan.modified) {
    const key = normalizeRequirementName(mod.name);
    if (!nameToBlock.has(key)) {
      throw new Error(`${specName} MODIFIED 失败，标题 "### Requirement: ${mod.name}" - 未找到`);
    }
    // 用提供的原始内容替换块（确保标题行匹配键）
    const modHeaderMatch = mod.raw.split('\n')[0].match(/^###\s*Requirement:\s*(.+)\s*$/i);
    if (!modHeaderMatch || normalizeRequirementName(modHeaderMatch[1]) !== key) {
      throw new Error(
        `${specName} MODIFIED 失败，标题 "### Requirement: ${mod.name}" - 内容中标题不匹配`
      );
    }
    nameToBlock.set(key, mod);
  }

  // ADDED
  for (const add of plan.added) {
    const key = normalizeRequirementName(add.name);
    if (nameToBlock.has(key)) {
      throw new Error(`${specName} ADDED 失败，标题 "### Requirement: ${add.name}" - 已存在`);
    }
    nameToBlock.set(key, add);
  }

  // 结果映射中的重复项由键的唯一性隐式防止。

  // 重组需求部分，尽可能保留原始顺序
  const keptOrder: RequirementBlock[] = [];
  const seen = new Set<string>();
  for (const block of parts.bodyBlocks) {
    const key = normalizeRequirementName(block.name);
    const replacement = nameToBlock.get(key);
    if (replacement) {
      keptOrder.push(replacement);
      seen.add(key);
    }
  }
  // 追加原始顺序中不存在的新增项
  for (const [key, block] of nameToBlock.entries()) {
    if (!seen.has(key)) {
      keptOrder.push(block);
    }
  }

  const reqBody = [parts.preamble && parts.preamble.trim() ? parts.preamble.trimEnd() : '']
    .filter(Boolean)
    .concat(keptOrder.map((b) => b.raw))
    .join('\n\n')
    .trimEnd();

  const rebuilt = [parts.before.trimEnd(), parts.headerLine, reqBody, parts.after]
    .filter((s, idx) => !(idx === 0 && s === ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n');

  return {
    rebuilt,
    counts: {
      added: plan.added.length,
      modified: plan.modified.length,
      removed: plan.removed.length,
      renamed: plan.renamed.length,
    },
  };
}

/**
 * 将更新的规格写入磁盘。
 */
export async function writeUpdatedSpec(
  update: SpecUpdate,
  rebuilt: string,
  counts: { added: number; modified: number; removed: number; renamed: number }
): Promise<void> {
  // 如需要则创建目标目录
  const targetDir = path.dirname(update.target);
  await fs.mkdir(targetDir, { recursive: true });
  await fs.writeFile(update.target, rebuilt);

  const specName = path.basename(path.dirname(update.target));
  console.log(`正在将变更应用到 openspec/specs/${specName}/spec.md：`);
  if (counts.added) console.log(`  + ${counts.added} 个新增`);
  if (counts.modified) console.log(`  ~ ${counts.modified} 个修改`);
  if (counts.removed) console.log(`  - ${counts.removed} 个移除`);
  if (counts.renamed) console.log(`  → ${counts.renamed} 个重命名`);
}

/**
 * 为新能力构建骨架规格。
 */
export function buildSpecSkeleton(specFolderName: string, changeName: string): string {
  const titleBase = specFolderName;
  return `# ${titleBase} Specification\n\n## Purpose\nTBD - created by archiving change ${changeName}. Update Purpose after archive.\n\n## Requirements\n`;
}

/**
 * 将变更中的所有 delta 规格应用到主规格。
 *
 * @param projectRoot - 项目根目录
 * @param changeName - 要应用的变更名称
 * @param options - 操作选项
 * @returns 包含计数的操作结果
 */
export async function applySpecs(
  projectRoot: string,
  changeName: string,
  options: {
    dryRun?: boolean;
    skipValidation?: boolean;
    silent?: boolean;
  } = {}
): Promise<SpecsApplyOutput> {
  const changeDir = path.join(projectRoot, 'openspec', 'changes', changeName);
  const mainSpecsDir = path.join(projectRoot, 'openspec', 'specs');

  // 验证变更存在
  try {
    const stat = await fs.stat(changeDir);
    if (!stat.isDirectory()) {
      throw new Error(`未找到变更 '${changeName}'。`);
    }
  } catch {
    throw new Error(`未找到变更 '${changeName}'。`);
  }

  // 查找需要更新的规格
  const specUpdates = await findSpecUpdates(changeDir, mainSpecsDir);

  if (specUpdates.length === 0) {
    return {
      changeName,
      capabilities: [],
      totals: { added: 0, modified: 0, removed: 0, renamed: 0 },
      noChanges: true,
    };
  }

  // 先准备所有更新（校验阶段，不写入）
  const prepared: Array<{
    update: SpecUpdate;
    rebuilt: string;
    counts: { added: number; modified: number; removed: number; renamed: number };
  }> = [];

  for (const update of specUpdates) {
    const built = await buildUpdatedSpec(update, changeName);
    prepared.push({ update, rebuilt: built.rebuilt, counts: built.counts });
  }

  // 除非跳过校验，否则校验重建的规格
  if (!options.skipValidation) {
    const validator = new Validator();
    for (const p of prepared) {
      const specName = path.basename(path.dirname(p.update.target));
      const report = await validator.validateSpecContent(specName, p.rebuilt);
      if (!report.valid) {
        const errors = report.issues
          .filter((i) => i.level === 'ERROR')
          .map((i) => `  ✗ ${i.message}`)
          .join('\n');
        throw new Error(`${specName} 的重建规格中的校验错误：\n${errors}`);
      }
    }
  }

  // 构建结果
  const capabilities: ApplyResult[] = [];
  const totals = { added: 0, modified: 0, removed: 0, renamed: 0 };

  for (const p of prepared) {
    const capability = path.basename(path.dirname(p.update.target));

    if (!options.dryRun) {
      // 写入更新的规格
      const targetDir = path.dirname(p.update.target);
      await fs.mkdir(targetDir, { recursive: true });
      await fs.writeFile(p.update.target, p.rebuilt);

      if (!options.silent) {
        console.log(`正在将变更应用到 openspec/specs/${capability}/spec.md：`);
        if (p.counts.added) console.log(`  + ${p.counts.added} 个新增`);
        if (p.counts.modified) console.log(`  ~ ${p.counts.modified} 个修改`);
        if (p.counts.removed) console.log(`  - ${p.counts.removed} 个移除`);
        if (p.counts.renamed) console.log(`  → ${p.counts.renamed} 个重命名`);
      }
    } else if (!options.silent) {
      console.log(`将会把变更应用到 openspec/specs/${capability}/spec.md：`);
      if (p.counts.added) console.log(`  + ${p.counts.added} 个新增`);
      if (p.counts.modified) console.log(`  ~ ${p.counts.modified} 个修改`);
      if (p.counts.removed) console.log(`  - ${p.counts.removed} 个移除`);
      if (p.counts.renamed) console.log(`  → ${p.counts.renamed} 个重命名`);
    }

    capabilities.push({
      capability,
      ...p.counts,
    });

    totals.added += p.counts.added;
    totals.modified += p.counts.modified;
    totals.removed += p.counts.removed;
    totals.renamed += p.counts.renamed;
  }

  return {
    changeName,
    capabilities,
    totals,
    noChanges: false,
  };
}
