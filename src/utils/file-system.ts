import * as nodeFs from 'fs';
import path from 'path';

const fs = nodeFs.promises;
const { constants: fsConstants } = nodeFs;

function isMarkerOnOwnLine(content: string, markerIndex: number, markerLength: number): boolean {
  let leftIndex = markerIndex - 1;
  while (leftIndex >= 0 && content[leftIndex] !== '\n') {
    const char = content[leftIndex];
    if (char !== ' ' && char !== '\t' && char !== '\r') {
      return false;
    }
    leftIndex--;
  }

  let rightIndex = markerIndex + markerLength;
  while (rightIndex < content.length && content[rightIndex] !== '\n') {
    const char = content[rightIndex];
    if (char !== ' ' && char !== '\t' && char !== '\r') {
      return false;
    }
    rightIndex++;
  }

  return true;
}

function findMarkerIndex(
  content: string,
  marker: string,
  fromIndex = 0
): number {
  let currentIndex = content.indexOf(marker, fromIndex);

  while (currentIndex !== -1) {
    if (isMarkerOnOwnLine(content, currentIndex, marker.length)) {
      return currentIndex;
    }

    currentIndex = content.indexOf(marker, currentIndex + marker.length);
  }

  return -1;
}

export class FileSystemUtils {
  /**
   * 将路径转换为使用正斜杠（POSIX 风格）。
   * 对于与 fast-glob 等 glob 库的跨平台兼容性至关重要。
   */
  static toPosixPath(p: string): string {
    return p.replace(/\\/g, '/');
  }

  /**
   * 当目标存在时返回规范的绝对路径。
   * 回退到 path.resolve() 以便调用者仍能生成稳定的绝对路径。
   */
  static canonicalizeExistingPath(targetPath: string): string {
    try {
      // 优先使用原生解析器以便展开 Windows 短路径别名。
      return nodeFs.realpathSync.native(targetPath);
    } catch {
      try {
        return nodeFs.realpathSync(targetPath);
      } catch {
        return path.resolve(targetPath);
      }
    }
  }

  private static isWindowsBasePath(basePath: string): boolean {
    return /^[A-Za-z]:[\\/]/.test(basePath) || basePath.startsWith('\\');
  }

  private static normalizeSegments(segments: string[]): string[] {
    return segments
      .flatMap((segment) => segment.split(/[\\/]+/u))
      .filter((part) => part.length > 0);
  }

  static joinPath(basePath: string, ...segments: string[]): string {
    const normalizedSegments = this.normalizeSegments(segments);

    if (this.isWindowsBasePath(basePath)) {
      const normalizedBasePath = path.win32.normalize(basePath);
      return normalizedSegments.length
        ? path.win32.join(normalizedBasePath, ...normalizedSegments)
        : normalizedBasePath;
    }

    const posixBasePath = basePath.replace(/\\/g, '/');

    return normalizedSegments.length
      ? path.posix.join(posixBasePath, ...normalizedSegments)
      : path.posix.normalize(posixBasePath);
  }

  static async createDirectory(dirPath: string): Promise<void> {
    await fs.mkdir(dirPath, { recursive: true });
  }

  static async fileExists(filePath: string): Promise<boolean> {
    try {
      await fs.access(filePath);
      return true;
    } catch (error: any) {
      if (error.code !== 'ENOENT') {
        console.debug(`无法检查文件是否存在于 ${filePath}：${error.message}`);
      }
      return false;
    }
  }

  /**
   * 通过向上遍历目录树找到第一个存在的父目录。
   * @param dirPath 起始目录路径
   * @returns 第一个存在的目录路径，如果到达根目录仍未找到则返回 null
   */
  private static async findFirstExistingDirectory(dirPath: string): Promise<string | null> {
    let currentDir = dirPath;

    while (true) {
      try {
        const stats = await fs.stat(currentDir);
        if (stats.isDirectory()) {
          return currentDir;
        }
        // 路径组件存在但不是目录（边缘情况）
        console.debug(`路径组件 ${currentDir} 存在但不是目录`);
        return null;
      } catch (error: any) {
        if (error.code === 'ENOENT') {
          // 目录不存在，向上一级移动
          const parentDir = path.dirname(currentDir);
          if (parentDir === currentDir) {
            // 到达文件系统根目录仍未找到存在的目录
            return null;
          }
          currentDir = parentDir;
        } else {
          // 意外错误（权限、I/O 错误等）
          console.debug(`检查目录 ${currentDir} 时出错：${error.message}`);
          return null;
        }
      }
    }
  }

  static async canWriteFile(filePath: string): Promise<boolean> {
    try {
      const stats = await fs.stat(filePath);

      if (!stats.isFile()) {
        return true;
      }

      // 在 Windows 上，stats.mode 不能可靠地指示写入权限。
      // 使用 fs.access 和 W_OK 跨平台检查实际写入权限。
      try {
        await fs.access(filePath, fsConstants.W_OK);
        return true;
      } catch {
        return false;
      }
    } catch (error: any) {
      if (error.code === 'ENOENT') {
        // 文件不存在 - 找到第一个存在的父目录并检查其权限
        const parentDir = path.dirname(filePath);
        const existingDir = await this.findFirstExistingDirectory(parentDir);

        if (existingDir === null) {
          // 未找到存在的父目录（边缘情况）
          return false;
        }

        // 检查存在的父目录是否可写
        try {
          await fs.access(existingDir, fsConstants.W_OK);
          return true;
        } catch {
          return false;
        }
      }

      console.debug(`无法确定 ${filePath} 的写入权限：${error.message}`);
      return false;
    }
  }

  static async directoryExists(dirPath: string): Promise<boolean> {
    try {
      const stats = await fs.stat(dirPath);
      return stats.isDirectory();
    } catch (error: any) {
      if (error.code !== 'ENOENT') {
        console.debug(`无法检查目录是否存在于 ${dirPath}：${error.message}`);
      }
      return false;
    }
  }

  static async writeFile(filePath: string, content: string): Promise<void> {
    const dir = path.dirname(filePath);
    await this.createDirectory(dir);
    await fs.writeFile(filePath, content, 'utf-8');
  }

  static async readFile(filePath: string): Promise<string> {
    return await fs.readFile(filePath, 'utf-8');
  }

  static async updateFileWithMarkers(
    filePath: string,
    content: string,
    startMarker: string,
    endMarker: string
  ): Promise<void> {
    let existingContent = '';

    if (await this.fileExists(filePath)) {
      existingContent = await this.readFile(filePath);

      const startIndex = findMarkerIndex(existingContent, startMarker);
      const endIndex = startIndex !== -1
        ? findMarkerIndex(existingContent, endMarker, startIndex + startMarker.length)
        : findMarkerIndex(existingContent, endMarker);

      if (startIndex !== -1 && endIndex !== -1) {
        if (endIndex < startIndex) {
          throw new Error(
            `${filePath} 中的标记状态无效。结束标记出现在开始标记之前。`
          );
        }

        const before = existingContent.substring(0, startIndex);
        const after = existingContent.substring(endIndex + endMarker.length);
        existingContent = before + startMarker + '\n' + content + '\n' + endMarker + after;
      } else if (startIndex === -1 && endIndex === -1) {
        existingContent = startMarker + '\n' + content + '\n' + endMarker + '\n\n' + existingContent;
      } else {
        throw new Error(`${filePath} 中的标记状态无效。找到开始：${startIndex !== -1}，找到结束：${endIndex !== -1}`);
      }
    } else {
      existingContent = startMarker + '\n' + content + '\n' + endMarker;
    }

    await this.writeFile(filePath, existingContent);
  }

  static async ensureWritePermissions(dirPath: string): Promise<boolean> {
    try {
      // 如果目录不存在，检查父目录权限
      if (!await this.directoryExists(dirPath)) {
        const parentDir = path.dirname(dirPath);
        if (!await this.directoryExists(parentDir)) {
          await this.createDirectory(parentDir);
        }
        return await this.ensureWritePermissions(parentDir);
      }

      const testFile = path.join(dirPath, '.openspec-test-' + Date.now() + '-' + Math.random().toString(36).slice(2));
      await fs.writeFile(testFile, '');

      // 在 Windows 上，文件可能被杀毒软件或索引服务临时锁定。
      // 如果 unlink 失败，使用小延迟重试。
      const maxRetries = 3;
      for (let attempt = 0; attempt < maxRetries; attempt++) {
        try {
          await fs.unlink(testFile);
          break;
        } catch (unlinkError: any) {
          if (attempt === maxRetries - 1) {
            // 最后一次尝试失败，但我们已成功写入文件，所以权限没问题
            // 仅记录并继续 - 临时文件最终会被清理
            console.debug(`无法清理测试文件 ${testFile}：${unlinkError.message}`);
          } else {
            // 短暂等待后重试（Windows 文件锁释放）
            await new Promise((resolve) => setTimeout(resolve, 50));
          }
        }
      }
      return true;
    } catch (error: any) {
      console.debug(`对 ${dirPath} 的写入权限不足：${error.message}`);
      return false;
    }
  }
}

/**
 * 从文件内容中移除标记块。
 * 仅移除位于自己行上的标记（忽略内联提及）。
 * 清理因移除可能产生的双空行。
 *
 * @param content - 带有标记的文件内容
 * @param startMarker - 开始标记字符串
 * @param endMarker - 结束标记字符串
 * @returns 移除标记块后的内容，如果未找到标记或标记无效则返回原始内容
 */
export function removeMarkerBlock(
  content: string,
  startMarker: string,
  endMarker: string
): string {
  const startIndex = findMarkerIndex(content, startMarker);
  const endIndex = startIndex !== -1
    ? findMarkerIndex(content, endMarker, startIndex + startMarker.length)
    : findMarkerIndex(content, endMarker);

  if (startIndex === -1 || endIndex === -1 || endIndex <= startIndex) {
    return content;
  }

  // 找到包含开始标记的行的开头
  let lineStart = startIndex;
  while (lineStart > 0 && content[lineStart - 1] !== '\n') {
    lineStart--;
  }

  // 找到包含结束标记的行的结尾
  let lineEnd = endIndex + endMarker.length;
  while (lineEnd < content.length && content[lineEnd] !== '\n') {
    lineEnd++;
  }
  // 如果存在，包含尾随换行符
  if (lineEnd < content.length && content[lineEnd] === '\n') {
    lineEnd++;
  }

  const before = content.substring(0, lineStart);
  const after = content.substring(lineEnd);

  // 清理双空行（处理 Unix \n 和 Windows \r\n）
  let result = before + after;
  result = result.replace(/(\r?\n){3,}/g, '\n\n');

  // 修剪尾随空格但保留前导空格和原始换行风格
  if (result.trimEnd() === '') {
    return '';
  }
  const newline = content.includes('\r\n') ? '\r\n' : '\n';
  return result.trimEnd() + newline;
}
