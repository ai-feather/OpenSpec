import { MarkdownParser, Section } from './markdown-parser.js';
import { Change, Delta, DeltaOperation, Requirement } from '../schemas/index.js';
import path from 'path';
import { promises as fs } from 'fs';

interface DeltaSection {
  operation: DeltaOperation;
  requirements: Requirement[];
  renames?: Array<{ from: string; to: string }>;
}

export class ChangeParser extends MarkdownParser {
  private changeDir: string;

  constructor(content: string, changeDir: string) {
    super(content);
    this.changeDir = changeDir;
  }

  async parseChangeWithDeltas(name: string): Promise<Change> {
    const sections = this.parseSections();
    const why = this.findSection(sections, 'Why')?.content || '';
    const whatChanges = this.findSection(sections, 'What Changes')?.content || '';

    if (!why) {
      throw new Error('变更必须包含 Why 章节');
    }

    if (!whatChanges) {
      throw new Error('变更必须包含 What Changes 章节');
    }

    // 从 What Changes 章节解析增量（简单格式）
    const simpleDeltas = this.parseDeltas(whatChanges);

    // 检查是否存在增量格式的规格文件
    const specsDir = path.join(this.changeDir, 'specs');
    const deltaDeltas = await this.parseDeltaSpecs(specsDir);

    // 合并两类增量，若存在增量格式则优先使用
    const deltas = deltaDeltas.length > 0 ? deltaDeltas : simpleDeltas;

    return {
      name,
      why: why.trim(),
      whatChanges: whatChanges.trim(),
      deltas,
      metadata: {
        version: '1.0.0',
        format: 'openspec-change',
      },
    };
  }

  private async parseDeltaSpecs(specsDir: string): Promise<Delta[]> {
    const deltas: Delta[] = [];

    try {
      const specDirs = await fs.readdir(specsDir, { withFileTypes: true });

      for (const dir of specDirs) {
        if (!dir.isDirectory()) continue;

        const specName = dir.name;
        const specFile = path.join(specsDir, specName, 'spec.md');

        try {
          const content = await fs.readFile(specFile, 'utf-8');
          const specDeltas = this.parseSpecDeltas(specName, content);
          deltas.push(...specDeltas);
        } catch (error) {
          // 规格文件可能不存在，这是正常情况
          continue;
        }
      }
    } catch (error) {
      // 规格目录可能不存在，这是正常情况
      return [];
    }

    return deltas;
  }

  private parseSpecDeltas(specName: string, content: string): Delta[] {
    const deltas: Delta[] = [];
    const sections = this.parseSectionsFromContent(content);

    // 解析 ADDED 需求
    const addedSection = this.findSection(sections, 'ADDED Requirements');
    if (addedSection) {
      const requirements = this.parseRequirements(addedSection);
      requirements.forEach(req => {
        deltas.push({
          spec: specName,
          operation: 'ADDED' as DeltaOperation,
          description: `添加需求：${req.text}`,
          // 同时提供单数与复数形式以兼容
          requirement: req,
          requirements: [req],
        });
      });
    }

    // 解析 MODIFIED 需求
    const modifiedSection = this.findSection(sections, 'MODIFIED Requirements');
    if (modifiedSection) {
      const requirements = this.parseRequirements(modifiedSection);
      requirements.forEach(req => {
        deltas.push({
          spec: specName,
          operation: 'MODIFIED' as DeltaOperation,
          description: `修改需求：${req.text}`,
          requirement: req,
          requirements: [req],
        });
      });
    }

    // 解析 REMOVED 需求
    const removedSection = this.findSection(sections, 'REMOVED Requirements');
    if (removedSection) {
      const requirements = this.parseRequirements(removedSection);
      requirements.forEach(req => {
        deltas.push({
          spec: specName,
          operation: 'REMOVED' as DeltaOperation,
          description: `移除需求：${req.text}`,
          requirement: req,
          requirements: [req],
        });
      });
    }

    // 解析 RENAMED 需求
    const renamedSection = this.findSection(sections, 'RENAMED Requirements');
    if (renamedSection) {
      const renames = this.parseRenames(renamedSection.content);
      renames.forEach(rename => {
        deltas.push({
          spec: specName,
          operation: 'RENAMED' as DeltaOperation,
          description: `将需求从 "${rename.from}" 重命名为 "${rename.to}"`,
          rename,
        });
      });
    }

    return deltas;
  }

  private parseRenames(content: string): Array<{ from: string; to: string }> {
    const renames: Array<{ from: string; to: string }> = [];
    const lines = ChangeParser.normalizeContent(content).split('\n');

    let currentRename: { from?: string; to?: string } = {};

    for (const line of lines) {
      const fromMatch = line.match(/^\s*-?\s*FROM:\s*`?###\s*Requirement:\s*(.+?)`?\s*$/);
      const toMatch = line.match(/^\s*-?\s*TO:\s*`?###\s*Requirement:\s*(.+?)`?\s*$/);

      if (fromMatch) {
        currentRename.from = fromMatch[1].trim();
      } else if (toMatch) {
        currentRename.to = toMatch[1].trim();

        if (currentRename.from && currentRename.to) {
          renames.push({
            from: currentRename.from,
            to: currentRename.to,
          });
          currentRename = {};
        }
      }
    }

    return renames;
  }

  private parseSectionsFromContent(content: string): Section[] {
    const normalizedContent = ChangeParser.normalizeContent(content);
    const lines = normalizedContent.split('\n');
    const codeFenceLineMask = ChangeParser.buildCodeFenceMask(lines);
    const sections: Section[] = [];
    const stack: Section[] = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (codeFenceLineMask[i]) {
        continue;
      }
      const headerMatch = line.match(/^(#{1,6})\s+(.+)$/);

      if (headerMatch) {
        const level = headerMatch[1].length;
        const title = headerMatch[2].trim();
        const contentLines = this.getContentUntilNextHeaderFromLines(lines, codeFenceLineMask, i + 1, level);

        const section = {
          level,
          title,
          content: contentLines.join('\n').trim(),
          children: [],
        };

        while (stack.length > 0 && stack[stack.length - 1].level >= level) {
          stack.pop();
        }

        if (stack.length === 0) {
          sections.push(section);
        } else {
          stack[stack.length - 1].children.push(section);
        }

        stack.push(section);
      }
    }

    return sections;
  }

  private getContentUntilNextHeaderFromLines(
    lines: string[],
    codeFenceLineMask: boolean[],
    startLine: number,
    currentLevel: number
  ): string[] {
    const contentLines: string[] = [];

    for (let i = startLine; i < lines.length; i++) {
      const line = lines[i];
      const headerMatch = codeFenceLineMask[i] ? null : line.match(/^(#{1,6})\s+/);

      if (headerMatch && headerMatch[1].length <= currentLevel) {
        break;
      }

      contentLines.push(line);
    }

    return contentLines;
  }
}
