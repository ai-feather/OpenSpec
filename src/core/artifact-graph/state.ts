import * as fs from 'node:fs';
import type { CompletedSet } from './types.js';
import type { ArtifactGraph } from './graph.js';
import { artifactOutputExists } from './outputs.js';

/**
 * 通过检查变更目录中的文件存在性来检测哪些制品已完成。
 * 返回已完成制品 ID 的集合。
 *
 * @param graph - 要检查的制品图
 * @param changeDir - 要扫描文件的变更目录
 * @returns 已生成文件存在的制品 ID 集合
 */
export function detectCompleted(graph: ArtifactGraph, changeDir: string): CompletedSet {
  const completed = new Set<string>();

  // 优雅处理缺失的变更目录
  if (!fs.existsSync(changeDir)) {
    return completed;
  }

  for (const artifact of graph.getAllArtifacts()) {
    if (isArtifactComplete(artifact.generates, changeDir)) {
      completed.add(artifact.id);
    }
  }

  return completed;
}

/**
 * 通过检查制品的生成文件是否存在来判断制品是否完成。
 * 支持简单路径和 glob 模式。
 */
function isArtifactComplete(generates: string, changeDir: string): boolean {
  return artifactOutputExists(changeDir, generates);
}
