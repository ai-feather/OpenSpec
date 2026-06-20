import { execSync, execFileSync } from 'child_process';
import { createRequire } from 'module';
import os from 'os';

const require = createRequire(import.meta.url);

/**
 * 检查 gh CLI 是否已安装并在 PATH 中可用
 * 使用平台适配命令：Windows 上使用 'where'，Unix/macOS 上使用 'which'
 */
function isGhInstalled(): boolean {
  try {
    const command = process.platform === 'win32' ? 'where gh' : 'which gh';
    execSync(command, { stdio: 'pipe' });
    return true;
  } catch {
    return false;
  }
}

/**
 * 检查 gh CLI 是否已认证
 */
function isGhAuthenticated(): boolean {
  try {
    execSync('gh auth status', { stdio: 'pipe' });
    return true;
  } catch {
    return false;
  }
}

/**
 * 从 package.json 获取 OpenSpec 版本
 */
function getVersion(): string {
  try {
    const { version } = require('../../package.json');
    return version;
  } catch {
    return 'unknown';
  }
}

/**
 * 获取平台名称
 */
function getPlatform(): string {
  return os.platform();
}

/**
 * 获取 ISO 格式的当前时间戳
 */
function getTimestamp(): string {
  return new Date().toISOString();
}

/**
 * 生成反馈的元数据页脚
 */
function generateMetadata(): string {
  const version = getVersion();
  const platform = getPlatform();
  const timestamp = getTimestamp();

  return `---
通过 OpenSpec CLI 提交
- 版本：${version}
- 平台：${platform}
- 时间戳：${timestamp}`;
}

/**
 * 格式化反馈标题
 */
function formatTitle(message: string): string {
  return `反馈：${message}`;
}

/**
 * 格式化完整的反馈正文
 */
function formatBody(bodyText?: string): string {
  const parts: string[] = [];

  if (bodyText) {
    parts.push(bodyText);
    parts.push(''); // 元数据前的空行
  }

  parts.push(generateMetadata());

  return parts.join('\n');
}

/**
 * 生成预填充的 GitHub Issue URL 以供手动提交
 */
function generateManualSubmissionUrl(title: string, body: string): string {
  const repo = 'Fission-AI/OpenSpec';
  const encodedTitle = encodeURIComponent(title);
  const encodedBody = encodeURIComponent(body);
  const encodedLabels = encodeURIComponent('feedback');

  return `https://github.com/${repo}/issues/new?title=${encodedTitle}&body=${encodedBody}&labels=${encodedLabels}`;
}

/**
 * 显示格式化的反馈内容以供手动提交
 */
function displayFormattedFeedback(title: string, body: string): void {
  console.log('\n--- 格式化的反馈 ---');
  console.log(`标题：${title}`);
  console.log(`标签：feedback`);
  console.log('\n正文：');
  console.log(body);
  console.log('--- 反馈结束 ---\n');
}

/**
 * 通过 gh CLI 提交反馈
 * 使用 execFileSync 以防止 shell 注入漏洞
 */
function submitViaGhCli(title: string, body: string): void {
  try {
    const result = execFileSync(
      'gh',
      [
        'issue',
        'create',
        '--repo',
        'Fission-AI/OpenSpec',
        '--title',
        title,
        '--body',
        body,
        '--label',
        'feedback',
      ],
      { encoding: 'utf-8', stdio: 'pipe' }
    );

    const issueUrl = result.trim();
    console.log(`\n✓ 反馈提交成功！`);
    console.log(`Issue URL：${issueUrl}\n`);
  } catch (error: any) {
    // 显示 gh CLI 的错误输出
    if (error.stderr) {
      console.error(error.stderr.toString());
    } else if (error.message) {
      console.error(error.message);
    }

    // 以与 gh CLI 相同的退出码退出
    process.exit(error.status ?? 1);
  }
}

/**
 * 处理 gh CLI 不可用或未认证时的降级方案
 */
function handleFallback(title: string, body: string, reason: 'missing' | 'unauthenticated'): void {
  if (reason === 'missing') {
    console.log('⚠️  未找到 GitHub CLI。需要手动提交。');
  } else {
    console.log('⚠️  GitHub 需要认证。需要手动提交。');
  }

  displayFormattedFeedback(title, body);

  const manualUrl = generateManualSubmissionUrl(title, body);
  console.log('请手动提交你的反馈：');
  console.log(manualUrl);

  if (reason === 'unauthenticated') {
    console.log('\n要在今后自动提交，请运行：gh auth login');
  }

  // 以成功码退出（降级方案本身是成功的）
  process.exit(0);
}

/**
 * 反馈命令实现
 */
export class FeedbackCommand {
  async execute(message: string, options?: { body?: string }): Promise<void> {
    // 为所有代码路径预先格式化标题和正文
    const title = formatTitle(message);
    const body = formatBody(options?.body);

    // 检查 gh CLI 是否已安装
    if (!isGhInstalled()) {
      handleFallback(title, body, 'missing');
      return;
    }

    // 检查 gh CLI 是否已认证
    if (!isGhAuthenticated()) {
      handleFallback(title, body, 'unauthenticated');
      return;
    }

    // 通过 gh CLI 提交
    submitViaGhCli(title, body);
  }
}
