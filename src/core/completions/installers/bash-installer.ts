import { promises as fs } from 'fs';
import path from 'path';
import os from 'os';
import { FileSystemUtils } from '../../../utils/file-system.js';
import { InstallationResult } from '../factory.js';

/**
 * Bash 自动补全脚本安装程序。
 * 支持 bash-completion 包和独立安装。
 */
export class BashInstaller {
  private readonly homeDir: string;

  /**
   * .bashrc 配置管理标记
   */
  private readonly BASHRC_MARKERS = {
    start: '# OPENSPEC:START',
    end: '# OPENSPEC:END',
  };

  constructor(homeDir: string = os.homedir()) {
    this.homeDir = homeDir;
  }

  /**
   * 检查是否安装了 bash-completion
   *
   * @returns 如果 bash-completion 目录存在则返回 true
   */
  async isBashCompletionInstalled(): Promise<boolean> {
    const paths = [
      '/usr/share/bash-completion',              // Linux 系统范围
      '/usr/local/share/bash-completion',        // Homebrew Intel (主)
      '/opt/homebrew/etc/bash_completion.d',     // Homebrew Apple Silicon
      '/usr/local/etc/bash_completion.d',        // Homebrew Intel (备用路径)
      '/etc/bash_completion.d',                   // 遗留回退
    ];

    for (const p of paths) {
      try {
        const stat = await fs.stat(p);
        if (stat.isDirectory()) {
          return true;
        }
      } catch {
        // 继续检查其他路径
      }
    }

    return false;
  }

  /**
   * 获取自动补全脚本的合适安装路径
   *
   * @returns 安装路径
   */
  async getInstallationPath(): Promise<string> {
    // 首先尝试用户本地 bash-completion 目录
    const localCompletionDir = path.join(this.homeDir, '.local', 'share', 'bash-completion', 'completions');

    // 对于用户安装，使用本地目录
    return path.join(localCompletionDir, 'openspec');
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
   * 获取 .bashrc 文件路径
   *
   * @returns .bashrc 路径
   */
  private getBashrcPath(): string {
    return path.join(this.homeDir, '.bashrc');
  }

  /**
   * 生成 .bashrc 配置内容
   *
   * @param completionsDir - 包含自动补全脚本的目录
   * @returns 配置内容
   */
  private generateBashrcConfig(completionsDir: string): string {
    return [
      '# OpenSpec shell completions configuration',
      `if [ -d "${completionsDir}" ]; then`,
      `  for f in "${completionsDir}"/*; do`,
      '    [ -f "$f" ] && . "$f"',
      '  done',
      'fi',
    ].join('\n');
  }

  /**
   * 配置 .bashrc 以启用自动补全
   *
   * @param completionsDir - 包含自动补全脚本的目录
   * @returns 如果配置成功则返回 true，否则返回 false
   */
  async configureBashrc(completionsDir: string): Promise<boolean> {
    // 检查是否禁用了自动配置
    if (process.env.OPENSPEC_NO_AUTO_CONFIG === '1') {
      return false;
    }

    try {
      const bashrcPath = this.getBashrcPath();
      const config = this.generateBashrcConfig(completionsDir);

      // 检查写入权限
      const canWrite = await FileSystemUtils.canWriteFile(bashrcPath);
      if (!canWrite) {
        return false;
      }

      // 使用基于标记的更新
      await FileSystemUtils.updateFileWithMarkers(
        bashrcPath,
        config,
        this.BASHRC_MARKERS.start,
        this.BASHRC_MARKERS.end
      );

      return true;
    } catch (error: any) {
      // 优雅失败 - 不要中断安装
      console.debug(`无法为自动补全配置 .bashrc: ${error.message}`);
      return false;
    }
  }

  /**
   * 移除 .bashrc 配置
   * 在卸载期间使用
   *
   * @returns 如果移除成功则返回 true，否则返回 false
   */
  async removeBashrcConfig(): Promise<boolean> {
    try {
      const bashrcPath = this.getBashrcPath();

      // 检查文件是否存在
      try {
        await fs.access(bashrcPath);
      } catch {
        // 文件不存在，无需移除
        return true;
      }

      // 读取文件内容
      const content = await fs.readFile(bashrcPath, 'utf-8');

      // 检查标记是否存在
      if (!content.includes(this.BASHRC_MARKERS.start) || !content.includes(this.BASHRC_MARKERS.end)) {
        // 标记不存在，无需移除
        return true;
      }

      // 移除标记之间的内容（包括标记）
      const lines = content.split('\n');
      const startIndex = lines.findIndex((line) => line.trim() === this.BASHRC_MARKERS.start);
      const endIndex = lines.findIndex((line) => line.trim() === this.BASHRC_MARKERS.end);

      if (startIndex === -1 || endIndex === -1 || endIndex < startIndex) {
        // 无效的标记位置
        return false;
      }

      // 移除标记之间的行（包括标记）
      lines.splice(startIndex, endIndex - startIndex + 1);

      // 移除尾部空行
      while (lines.length > 0 && lines[lines.length - 1].trim() === '') {
        lines.pop();
      }

      // 写回
      await fs.writeFile(bashrcPath, lines.join('\n'), 'utf-8');

      return true;
    } catch (error: any) {
      // 优雅失败
      console.debug(`无法移除 .bashrc 配置: ${error.message}`);
      return false;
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
      const targetPath = await this.getInstallationPath();

      // 检查 bash-completion 包
      const hasBashCompletion = await this.isBashCompletionInstalled();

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
              '如果自动补全不起作用，请尝试: exec bash',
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

      // 自动配置 .bashrc
      const bashrcConfigured = await this.configureBashrc(targetDir);

      // 如果 .bashrc 未自动配置，生成说明
      const instructions = bashrcConfigured ? undefined : this.generateInstructions(targetPath);

      // 收集警告
      const warnings: string[] = [];
      if (!hasBashCompletion) {
        warnings.push(
          '⚠️  警告: 未检测到 bash-completion 包',
          '',
          '自动补全脚本需要 bash-completion 才能工作。',
          '请使用以下命令安装:',
          '  brew install bash-completion@2',
          '',
          '然后添加到您的 ~/.bash_profile:',
          '  [[ -r "/opt/homebrew/etc/profile.d/bash_completion.sh" ]] && . "/opt/homebrew/etc/profile.d/bash_completion.sh"'
        );
      }

      // 确定合适的消息
      let message: string;
      if (isUpdate) {
        message = backupPath
          ? '自动补全脚本更新成功（已备份上一版本）'
          : '自动补全脚本更新成功';
      } else {
        message = bashrcConfigured
          ? '自动补全脚本安装成功且 .bashrc 配置成功'
          : '自动补全脚本为 Bash 安装成功';
      }

      return {
        success: true,
        installedPath: targetPath,
        backupPath,
        bashrcConfigured,
        message,
        instructions,
        warnings: warnings.length > 0 ? warnings : undefined,
      };
    } catch (error) {
      return {
        success: false,
        message: `安装自动补全脚本失败: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  /**
   * 生成启用自动补全的用户说明
   *
   * @param installedPath - 脚本安装的路径
   * @returns 说明字符串数组
   */
  private generateInstructions(installedPath: string): string[] {
    const completionsDir = path.dirname(installedPath);

    return [
      '自动补全脚本安装成功。',
      '',
      '要启用自动补全，请将以下内容添加到您的 ~/.bashrc 文件:',
      '',
      `  # Source OpenSpec completions`,
      `  if [ -d "${completionsDir}" ]; then`,
      `    for f in "${completionsDir}"/*; do`,
      '      [ -f "$f" ] && . "$f"',
      '    done',
      '  fi',
      '',
      '然后重启您的 shell 或运行: exec bash',
    ];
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
      const targetPath = await this.getInstallationPath();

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

      // 移除 .bashrc 配置
      await this.removeBashrcConfig();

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
