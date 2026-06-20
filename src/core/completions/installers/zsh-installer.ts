import { promises as fs } from 'fs';
import path from 'path';
import os from 'os';
import { FileSystemUtils } from '../../../utils/file-system.js';
import { InstallationResult } from '../factory.js';

/**
 * Zsh 自动补全脚本安装程序。
 * 支持 Oh My Zsh 和标准 Zsh 配置。
 */
export class ZshInstaller {
  private readonly homeDir: string;

  /**
   * .zshrc 配置管理标记
   */
  private readonly ZSHRC_MARKERS = {
    start: '# OPENSPEC:START',
    end: '# OPENSPEC:END',
  };

  constructor(homeDir: string = os.homedir()) {
    this.homeDir = homeDir;
  }

  /**
   * 检查是否安装了 Oh My Zsh
   *
   * @returns 如果通过 $ZSH 环境变量检测到 Oh My Zsh 或目录存在则返回 true
   */
  async isOhMyZshInstalled(): Promise<boolean> {
    // 首先检查 $ZSH 环境变量（标准 OMZ 设置）
    if (process.env.ZSH) {
      return true;
    }

    // 回退到检查 ~/.oh-my-zsh 目录
    const ohMyZshPath = path.join(this.homeDir, '.oh-my-zsh');

    try {
      const stat = await fs.stat(ohMyZshPath);
      return stat.isDirectory();
    } catch {
      return false;
    }
  }

  /**
   * 获取自动补全脚本的合适安装路径
   *
   * @returns 包含安装路径和是否为 Oh My Zsh 的对象
   */
  async getInstallationPath(): Promise<{ path: string; isOhMyZsh: boolean }> {
    const isOhMyZsh = await this.isOhMyZshInstalled();

    if (isOhMyZsh) {
      // Oh My Zsh 自定义自动补全目录
      return {
        path: path.join(this.homeDir, '.oh-my-zsh', 'custom', 'completions', '_openspec'),
        isOhMyZsh: true,
      };
    } else {
      // 标准 Zsh 自动补全目录
      return {
        path: path.join(this.homeDir, '.zsh', 'completions', '_openspec'),
        isOhMyZsh: false,
      };
    }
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
   * 获取 .zshrc 文件路径
   *
   * @returns .zshrc 路径
   */
  private getZshrcPath(): string {
    return path.join(this.homeDir, '.zshrc');
  }

  /**
   * 生成 .zshrc 配置内容
   *
   * @param completionsDir - 包含自动补全脚本的目录
   * @returns 配置内容
   */
  private generateZshrcConfig(completionsDir: string): string {
    return [
      '# OpenSpec shell completions configuration',
      `fpath=("${completionsDir}" $fpath)`,
      'autoload -Uz compinit',
      'compinit',
    ].join('\n');
  }

  /**
   * 配置 .zshrc 以启用自动补全
   * 仅适用于标准 Zsh（不适用于 Oh My Zsh）
   *
   * @param completionsDir - 包含自动补全脚本的目录
   * @returns 如果配置成功则返回 true，否则返回 false
   */
  async configureZshrc(completionsDir: string): Promise<boolean> {
    // 检查是否禁用了自动配置
    if (process.env.OPENSPEC_NO_AUTO_CONFIG === '1') {
      return false;
    }

    try {
      const zshrcPath = this.getZshrcPath();
      const config = this.generateZshrcConfig(completionsDir);

      // 检查写入权限
      const canWrite = await FileSystemUtils.canWriteFile(zshrcPath);
      if (!canWrite) {
        return false;
      }

      // 使用基于标记的更新
      await FileSystemUtils.updateFileWithMarkers(
        zshrcPath,
        config,
        this.ZSHRC_MARKERS.start,
        this.ZSHRC_MARKERS.end
      );

      return true;
    } catch (error: any) {
      // 优雅失败 - 不要中断安装
      console.debug(`无法为自动补全配置 .zshrc: ${error.message}`);
      return false;
    }
  }

  /**
   * 检查 .zshrc 是否有 OpenSpec 配置标记
   *
   * @returns 如果 .zshrc 存在且有标记则返回 true
   */
  private async hasZshrcConfig(): Promise<boolean> {
    try {
      const zshrcPath = this.getZshrcPath();
      const content = await fs.readFile(zshrcPath, 'utf-8');
      return content.includes(this.ZSHRC_MARKERS.start) && content.includes(this.ZSHRC_MARKERS.end);
    } catch {
      return false;
    }
  }

  /**
   * 移除 .zshrc 配置
   * 在卸载期间使用
   *
   * @returns 如果移除成功则返回 true，否则返回 false
   */
  async removeZshrcConfig(): Promise<boolean> {
    try {
      const zshrcPath = this.getZshrcPath();

      // 检查文件是否存在
      try {
        await fs.access(zshrcPath);
      } catch {
        // 文件不存在，无需移除
        return true;
      }

      // 读取文件内容
      const content = await fs.readFile(zshrcPath, 'utf-8');

      // 检查标记是否存在
      if (!content.includes(this.ZSHRC_MARKERS.start) || !content.includes(this.ZSHRC_MARKERS.end)) {
        // 标记不存在，无需移除
        return true;
      }

      // 移除标记之间的内容（包括标记）
      const lines = content.split('\n');
      const startIndex = lines.findIndex((line) => line.trim() === this.ZSHRC_MARKERS.start);
      const endIndex = lines.findIndex((line) => line.trim() === this.ZSHRC_MARKERS.end);

      if (startIndex === -1 || endIndex === -1 || endIndex < startIndex) {
        // 无效的标记位置
        return false;
      }

      // 移除标记之间的行（包括标记）
      lines.splice(startIndex, endIndex - startIndex + 1);

      // 如果标记在顶部，移除开头的空行
      while (lines.length > 0 && lines[0].trim() === '') {
        lines.shift();
      }

      // 写回
      await fs.writeFile(zshrcPath, lines.join('\n'), 'utf-8');

      return true;
    } catch (error: any) {
      // 优雅失败
      console.debug(`无法移除 .zshrc 配置: ${error.message}`);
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
      const { path: targetPath, isOhMyZsh } = await this.getInstallationPath();

      // 检查是否已安装且内容相同
      let isUpdate = false;
      try {
        const existingContent = await fs.readFile(targetPath, 'utf-8');
        if (existingContent === completionScript) {
          // 已安装且是最新
          return {
            success: true,
            installedPath: targetPath,
            isOhMyZsh,
            message: '自动补全脚本已安装（已是最新）',
            instructions: [
              '自动补全脚本已安装且已是最新。',
              '如果自动补全不起作用，请尝试: exec zsh',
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

      // 仅为标准 Zsh 自动配置 .zshrc。
      // Oh My Zsh 自己加载 custom/completions 并运行 compinit。
      let zshrcConfigured = false;
      if (!isOhMyZsh) {
        zshrcConfigured = await this.configureZshrc(targetDir);
      }

      // 生成说明（仅当 .zshrc 未自动配置时）
      let instructions = zshrcConfigured ? undefined : this.generateInstructions(isOhMyZsh, targetPath);

      // 为 Oh My Zsh 安装添加 fpath 指导
      if (isOhMyZsh) {
        const fpathGuidance = this.generateOhMyZshFpathGuidance(targetDir);
        if (fpathGuidance) {
          instructions = instructions ? [...instructions, '', ...fpathGuidance] : fpathGuidance;
        }
      }

      // 根据更新状态确定合适的消息
      let message: string;
      if (isUpdate) {
        message = backupPath
          ? '自动补全脚本更新成功（已备份上一版本）'
          : '自动补全脚本更新成功';
      } else {
        message = isOhMyZsh
          ? '自动补全脚本为 Oh My Zsh 安装成功'
          : zshrcConfigured
            ? '自动补全脚本安装成功且 .zshrc 配置成功'
            : '自动补全脚本为 Zsh 安装成功';
      }

      return {
        success: true,
        installedPath: targetPath,
        backupPath,
        isOhMyZsh,
        zshrcConfigured,
        message,
        instructions,
      };
    } catch (error) {
      return {
        success: false,
        isOhMyZsh: false,
        message: `安装自动补全脚本失败: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  /**
   * 生成 Oh My Zsh fpath 验证指导
   *
   * @param completionsDir - 自定义自动补全目录路径
   * @returns 指导字符串数组，如果不需要则返回 undefined
   */
  private generateOhMyZshFpathGuidance(completionsDir: string): string[] | undefined {
    return [
      '注意: Oh My Zsh 通常自动从 custom/completions 加载自动补全。',
      `通过运行以下命令验证 ${completionsDir} 是否在您的 fpath 中:`,
      '  echo $fpath | grep "custom/completions"',
      '',
      '如果未找到，自动补全可能不起作用。重启您的 shell 以确保更改生效。',
    ];
  }

  /**
   * 生成启用自动补全的用户说明
   *
   * @param isOhMyZsh - 是否使用 Oh My Zsh
   * @param installedPath - 脚本安装的路径
   * @returns 说明字符串数组
   */
  private generateInstructions(isOhMyZsh: boolean, installedPath: string): string[] {
    if (isOhMyZsh) {
      return [
        '自动补全脚本安装到 Oh My Zsh 自动补全目录。',
        '重启您的 shell 或运行: exec zsh',
        '自动补全应该自动激活。',
      ];
    } else {
      const completionsDir = path.dirname(installedPath);
      const zshrcPath = path.join(this.homeDir, '.zshrc');

      return [
        '自动补全脚本安装到 ~/.zsh/completions/',
        '',
        '要启用自动补全，请将以下内容添加到您的 ~/.zshrc 文件:',
        '',
        `  # Add completions directory to fpath`,
        `  fpath=(${completionsDir} $fpath)`,
        '',
        '  # Initialize completion system',
        '  autoload -Uz compinit',
        '  compinit',
        '',
        '然后重启您的 shell 或运行: exec zsh',
        '',
        `在添加之前检查这些行是否已存在于 ${zshrcPath} 中。`,
      ];
    }
  }

  /**
   * 卸载自动补全脚本
   *
   * @returns 如果卸载成功则返回 true，否则返回 false
   */
  async uninstall(): Promise<{ success: boolean; message: string }> {
    try {
      const { path: targetPath, isOhMyZsh } = await this.getInstallationPath();

      // 尝试移除自动补全脚本
      let scriptRemoved = false;
      try {
        await fs.access(targetPath);
        await fs.unlink(targetPath);
        scriptRemoved = true;
      } catch {
        // 脚本未安装
      }

      // 尝试移除 .zshrc 配置（仅用于标准 Zsh）
      let zshrcWasPresent = false;
      let zshrcCleaned = false;
      if (!isOhMyZsh) {
        zshrcWasPresent = await this.hasZshrcConfig();
        if (zshrcWasPresent) {
          zshrcCleaned = await this.removeZshrcConfig();
        }
      }

      if (!scriptRemoved && !zshrcWasPresent) {
        return {
          success: false,
          message: '自动补全脚本未安装',
        };
      }

      const messages: string[] = [];
      if (scriptRemoved) {
        messages.push(`自动补全脚本已从 ${targetPath} 移除`);
      }
      if (zshrcCleaned && !isOhMyZsh) {
        messages.push('已从 ~/.zshrc 移除 OpenSpec 配置');
      }

      return {
        success: true,
        message: messages.join('. '),
      };
    } catch (error) {
      return {
        success: false,
        message: `卸载自动补全脚本失败: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  /**
   * 检查自动补全脚本当前是否已安装
   *
   * @returns 如果自动补全脚本存在则返回 true
   */
  async isInstalled(): Promise<boolean> {
    try {
      const { path: targetPath } = await this.getInstallationPath();
      await fs.access(targetPath);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * 获取当前安装的信息
   *
   * @returns 安装状态信息
   */
  async getInstallationInfo(): Promise<{
    installed: boolean;
    path?: string;
    isOhMyZsh?: boolean;
  }> {
    const installed = await this.isInstalled();

    if (!installed) {
      return { installed: false };
    }

    const { path: targetPath, isOhMyZsh } = await this.getInstallationPath();

    return {
      installed: true,
      path: targetPath,
      isOhMyZsh,
    };
  }
}
