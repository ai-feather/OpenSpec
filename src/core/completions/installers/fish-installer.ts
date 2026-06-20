import { promises as fs } from 'fs';
import path from 'path';
import os from 'os';
import { InstallationResult } from '../factory.js';

/**
 * Fish 自动补全脚本安装程序。
 * Fish 自动从 ~/.config/fish/completions/ 加载自动补全。
 */
export class FishInstaller {
  private readonly homeDir: string;

  constructor(homeDir: string = os.homedir()) {
    this.homeDir = homeDir;
  }

  /**
   * 获取 Fish 自动补全的安装路径
   *
   * @returns 安装路径
   */
  getInstallationPath(): string {
    return path.join(this.homeDir, '.config', 'fish', 'completions', 'openspec.fish');
  }

  /**
   * 如果存在，备份现有的自动补全文件
   *
   * @param targetPath - 要备份的文件路径
   * @returns 备份文件路径，如果不需要备份则返回 undefined
   */
  async backupExistingFile(targetPath: string): Promise<string | undefined> {
    try {
      await fs.access(targetPath);
      // 文件存在，创建备份
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const backupPath = `${targetPath}.backup-${timestamp}`;
      await fs.copyFile(targetPath, backupPath);
      return backupPath;
    } catch {
      // 文件不存在，无需备份
      return undefined;
    }
  }

  /**
   * 安装自动补全脚本
   *
   * @param completionScript - 要安装的自动补全脚本内容
   * @returns 包含状态和说明的安装结果
   */
  async install(completionScript: string): Promise<InstallationResult> {
    try {
      const targetPath = this.getInstallationPath();

      // 检查是否已安装且内容相同
      let isUpdate = false;
      try {
        const existingContent = await fs.readFile(targetPath, 'utf-8');
        if (existingContent === completionScript) {
          // 已安装且是最新
          return {
            success: true,
            installedPath: targetPath,
            message: '自动补全脚本已安装（已是最新）',
            instructions: [
              '自动补全脚本已安装且已是最新。',
              'Fish 自动加载自动补全 - 它们应该立即可用。',
            ],
          };
        }
        // 文件存在但内容不同 - 这是更新
        isUpdate = true;
      } catch (error: any) {
        // 文件不存在或无法读取，继续安装
        console.debug(`无法读取位于 ${targetPath} 的现有自动补全文件: ${error.message}`);
      }

      // 确保目录存在
      const targetDir = path.dirname(targetPath);
      await fs.mkdir(targetDir, { recursive: true });

      // 如果正在更新，备份现有文件
      const backupPath = isUpdate ? await this.backupExistingFile(targetPath) : undefined;

      // 写入自动补全脚本
      await fs.writeFile(targetPath, completionScript, 'utf-8');

      // 确定合适的消息
      let message: string;
      if (isUpdate) {
        message = backupPath
          ? '自动补全脚本更新成功（已备份上一版本）'
          : '自动补全脚本更新成功';
      } else {
        message = '自动补全脚本为 Fish 安装成功';
      }

      return {
        success: true,
        installedPath: targetPath,
        backupPath,
        message,
        instructions: [
          'Fish 自动从 ~/.config/fish/completions/ 加载自动补全',
          '自动补全立即可用 - 无需重启 shell。',
        ],
      };
    } catch (error) {
      return {
        success: false,
        message: `安装自动补全脚本失败: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  /**
   * 卸载自动补全脚本
   *
   * @param options - 可选的卸载选项
   * @param options.yes - 跳过确认提示（由命令层处理）
   * @returns 卸载结果
   */
  async uninstall(options?: { yes?: boolean }): Promise<{ success: boolean; message: string }> {
    try {
      const targetPath = this.getInstallationPath();

      // 检查是否已安装
      try {
        await fs.access(targetPath);
      } catch {
        return {
          success: false,
          message: '自动补全脚本未安装',
        };
      }

      // 移除自动补全脚本
      await fs.unlink(targetPath);

      return {
        success: true,
        message: '自动补全脚本卸载成功',
      };
    } catch (error) {
      return {
        success: false,
        message: `卸载自动补全脚本失败: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }
}
