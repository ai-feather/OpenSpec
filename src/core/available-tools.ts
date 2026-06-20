/**
 * 可用工具检测
 *
 * 通过扫描项目的配置目录来检测项目中可用的 AI 工具。
 */

import path from 'path';
import * as fs from 'fs';
import { AI_TOOLS, type AIToolOption } from './config.js';

/**
 * 扫描项目路径中的 AI 工具配置目录，返回存在的工具。
 *
 * 对于具有 `detectionPaths` 的工具，检查那些特定路径（文件或目录）。
 * 否则检查项目根目录下的工具 `skillsDir` 目录。
 * 仅考虑具有 `skillsDir` 属性的工具。
 */
export function getAvailableTools(projectPath: string): AIToolOption[] {
  return AI_TOOLS.filter((tool) => {
    if (!tool.skillsDir) return false;

    if (tool.detectionPaths && tool.detectionPaths.length > 0) {
      // statSync 不使用 .isDirectory() — 检测路径可以是文件或目录
      return tool.detectionPaths.some((p) => {
        try {
          fs.statSync(path.join(projectPath, p));
          return true;
        } catch {
          return false;
        }
      });
    }

    const dirPath = path.join(projectPath, tool.skillsDir);
    try {
      return fs.statSync(dirPath).isDirectory();
    } catch {
      return false;
    }
  });
}
