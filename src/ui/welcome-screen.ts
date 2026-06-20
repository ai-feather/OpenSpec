/**
 * 实验性制品工作流设置的动画欢迎界面。
 * 显示并排布局，左侧为动画 ASCII 艺术，右侧为欢迎文本。
 */

import chalk from 'chalk';
import { WELCOME_ANIMATION } from './ascii-patterns.js';

// 并排布局的最小终端宽度
const MIN_WIDTH = 60;

// ASCII 艺术列的宽度（带填充）
const ART_COLUMN_WIDTH = 24;

/**
 * 欢迎文本内容（右列）
 */
function getWelcomeText(): string[] {
  return [
    chalk.white.bold('欢迎使用 OpenSpec'),
    chalk.dim('一个轻量级的规格驱动框架'),
    '',
    chalk.white('此设置将配置：'),
    chalk.dim('  • 为 AI 工具提供智能体技能'),
    chalk.dim('  • /opsx:* 斜杠命令'),
    '',
    chalk.white('设置后的快速开始：'),
    `  ${chalk.yellow('/opsx:new')}      ${chalk.dim('创建变更')}`,
    `  ${chalk.yellow('/opsx:continue')} ${chalk.dim('下一个制品')}`,
    `  ${chalk.yellow('/opsx:apply')}    ${chalk.dim('实现任务')}`,
    '',
    chalk.cyan('按回车键选择工具...'),
  ];
}

/**
 * 渲染单帧并排布局
 */
function renderFrame(artLines: string[], textLines: string[]): string {
  const maxLines = Math.max(artLines.length, textLines.length);
  const lines: string[] = [];

  for (let i = 0; i < maxLines; i++) {
    const artLine = artLines[i] || '';
    const textLine = textLines[i] || '';

    // 将艺术列填充到固定宽度
    const paddedArt = artLine.padEnd(ART_COLUMN_WIDTH);

    // 为 ASCII 艺术着色，使用青色以增加视觉吸引力
    const coloredArt = chalk.cyan(paddedArt);

    // 在写入前清除行以防止残留字符
    lines.push(`\x1b[2K${coloredArt}${textLine}`);
  }

  return lines.join('\n');
}

/**
 * 检查终端是否支持动画
 */
function canAnimate(): boolean {
  // 必须是 TTY
  if (!process.stdout.isTTY) return false;

  // 尊重 NO_COLOR
  if (process.env.NO_COLOR) return false;

  // 检查终端宽度
  const columns = process.stdout.columns || 80;
  if (columns < MIN_WIDTH) return false;

  return true;
}

/**
 * 等待回车键按下
 */
function waitForEnter(): Promise<void> {
  return new Promise((resolve) => {
    const { stdin } = process;

    // 优雅处理非 TTY
    if (!stdin.isTTY) {
      resolve();
      return;
    }

    const wasRaw = stdin.isRaw;
    stdin.setRawMode(true);
    stdin.resume();

    const onData = (data: Buffer): void => {
      const char = data.toString();

      // 回车键或 Ctrl+C
      if (char === '\r' || char === '\n' || char === '') {
        stdin.removeListener('data', onData);
        stdin.setRawMode(wasRaw);
        stdin.pause();

        // 处理 Ctrl+C
        if (char === '') {
          process.stdout.write('\n');
          process.exit(0);
        }

        resolve();
      }
    };

    stdin.on('data', onData);
  });
}

/**
 * 显示动画欢迎界面。
 * 用户按下回车键时返回。
 */
export async function showWelcomeScreen(): Promise<void> {
  const textLines = getWelcomeText();

  if (!canAnimate()) {
    // 回退：显示静态欢迎
    const frame = WELCOME_ANIMATION.frames[3]; // 峰值帧
    process.stdout.write('\n' + renderFrame(frame, textLines) + '\n\n');
    return;
  }

  let frameIndex = 0;
  let running = true;
  let isFirstRender = true;

  // 用于帧之间光标移动的内容高度
  const numContentLines = Math.max(WELCOME_ANIMATION.frames[0].length, textLines.length);
  const frameHeight = numContentLines + 1; // 内部换行符 (11) + 尾随换行符 (2) = 13

  // 包括初始换行符的总高度（用于清理）
  const totalHeight = frameHeight + 1; // 14

  // 初始渲染
  process.stdout.write('\n');

  // 动画循环
  const interval = setInterval(() => {
    if (!running) return;

    const frame = WELCOME_ANIMATION.frames[frameIndex];

    // 向上移动光标以覆盖上一帧（始终在首次渲染之后）
    if (!isFirstRender) {
      process.stdout.write(`\x1b[${frameHeight}A`);
    }
    isFirstRender = false;

    // 渲染当前帧
    process.stdout.write(renderFrame(frame, textLines) + '\n\n');

    // 前进到下一帧
    frameIndex = (frameIndex + 1) % WELCOME_ANIMATION.frames.length;
  }, WELCOME_ANIMATION.interval);

  // 等待回车
  await waitForEnter();

  // 停止动画
  running = false;
  clearInterval(interval);

  // 清除欢迎界面并继续
  process.stdout.write(`\x1b[${totalHeight}A`);
  for (let i = 0; i < totalHeight; i++) {
    process.stdout.write('\x1b[2K\n'); // 清除行
  }
  process.stdout.write(`\x1b[${totalHeight}A`); // 移回顶部
}
