export type InteractiveOptions = {
  /**
   * 内部调用者传递的显式"禁用提示"标志。
   */
  noInteractive?: boolean;
  /**
   * Commander 风格的否定选项：`--no-interactive` 将其设置为 false。
   */
  interactive?: boolean;
};

/**
 * 解析是否请求了非交互模式。
 * 同时处理显式的 `noInteractive: true` 和 Commander.js 风格的 `interactive: false`。
 * 使用此辅助函数而不是手动检查 options.noInteractive 以避免错误。
 */
export function resolveNoInteractive(value?: boolean | InteractiveOptions): boolean {
  if (typeof value === 'boolean') return value;
  return value?.noInteractive === true || value?.interactive === false;
}

export function isInteractive(value?: boolean | InteractiveOptions): boolean {
  if (resolveNoInteractive(value)) return false;
  if (process.env.OPEN_SPEC_INTERACTIVE === '0') return false;
  // 尊重标准 CI 环境变量（由 GitHub Actions、GitLab CI、Travis 等设置）
  if ('CI' in process.env) return false;
  return !!process.stdin.isTTY;
}
