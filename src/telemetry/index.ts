/**
 * 用于匿名使用分析的遥测模块。
 *
 * 隐私优先设计：
 * - 仅跟踪命令名称和版本
 * - 不跟踪参数、文件路径或内容
 * - 通过 OPENSPEC_TELEMETRY=0 或 DO_NOT_TRACK=1 选择退出
 * - 在 CI 环境中自动禁用
 * - 匿名 ID 是与用户无关的随机 UUID
 */
import { PostHog } from 'posthog-node';
import { randomUUID } from 'crypto';
import { getTelemetryConfig, updateTelemetryConfig } from './config.js';

// PostHog API 密钥 - 用于客户端分析的公钥
// 可以安全嵌入，因为它只允许发送事件，不允许读取数据
const POSTHOG_API_KEY = 'phc_Hthu8YvaIJ9QaFKyTG4TbVwkbd5ktcAFzVTKeMmoW2g';
// 使用反向代理以避免广告拦截器并保持流量在我们的域上
const POSTHOG_HOST = 'https://edge.openspec.dev';
const TELEMETRY_REQUEST_TIMEOUT_MS = 1000;

let posthogClient: PostHog | null = null;
let anonymousId: string | null = null;

async function safeTelemetryFetch(url: string, options: RequestInit): Promise<Response> {
  try {
    const response = await fetch(url, options);
    if (response.ok) {
      return response;
    }
  } catch {
    // 静默失败 - 遥测绝不应显示网络噪音
  }

  return new Response(null, { status: 204 });
}

/**
 * 检查遥测是否启用。
 *
 * 在以下情况禁用：
 * - OPENSPEC_TELEMETRY=0
 * - DO_NOT_TRACK=1
 * - CI=true（任何 CI 环境）
 */
export function isTelemetryEnabled(): boolean {
  // 检查显式退出
  if (process.env.OPENSPEC_TELEMETRY === '0') {
    return false;
  }

  // 尊重 DO_NOT_TRACK 标准
  if (process.env.DO_NOT_TRACK === '1') {
    return false;
  }

  // 在 CI 环境中自动禁用
  if (process.env.CI === 'true') {
    return false;
  }

  return true;
}

/**
 * 获取或创建匿名用户 ID。
 * 在首次调用时延迟生成 UUID 并持久化。
 */
export async function getOrCreateAnonymousId(): Promise<string> {
  // 如果有缓存值则返回
  if (anonymousId) {
    return anonymousId;
  }

  // 尝试从配置加载
  const config = await getTelemetryConfig();
  if (config.anonymousId) {
    anonymousId = config.anonymousId;
    return anonymousId;
  }

  // 生成新的 UUID 并持久化
  anonymousId = randomUUID();
  await updateTelemetryConfig({ anonymousId });
  return anonymousId;
}

/**
 * 获取 PostHog 客户端实例。
 * 在首次调用时使用针对 CLI 优化的设置创建。
 */
function getClient(): PostHog {
  if (!posthogClient) {
    posthogClient = new PostHog(POSTHOG_API_KEY, {
      host: POSTHOG_HOST,
      flushAt: 1, // 立即发送，不批处理
      flushInterval: 0, // 无基于计时器的刷新
      fetchRetryCount: 0,
      requestTimeout: TELEMETRY_REQUEST_TIMEOUT_MS,
      preloadFeatureFlags: false,
      disableRemoteConfig: true,
      disableSurveys: true,
      fetch: safeTelemetryFetch,
    });
  }
  return posthogClient;
}

/**
 * 跟踪命令执行。
 *
 * @param commandName - 命令名称（例如，'init'、'change:apply'）
 * @param version - OpenSpec 版本
 */
export async function trackCommand(commandName: string, version: string): Promise<void> {
  if (!isTelemetryEnabled()) {
    return;
  }

  try {
    const userId = await getOrCreateAnonymousId();
    const client = getClient();

    client.capture({
      distinctId: userId,
      event: 'command_executed',
      properties: {
        command: commandName,
        version: version,
        surface: 'cli',
        $ip: null, // 显式禁用 IP 跟踪
      },
    });
  } catch {
    // 静默失败 - 遥测绝不应破坏 CLI
  }
}

/**
 * 如果尚未显示过，则显示首次运行遥测通知。
 */
export async function maybeShowTelemetryNotice(): Promise<void> {
  if (!isTelemetryEnabled()) {
    return;
  }

  try {
    const config = await getTelemetryConfig();
    if (config.noticeSeen) {
      return;
    }

    // 显示通知
    console.log(
      '注意：OpenSpec 收集匿名使用统计。选择退出：OPENSPEC_TELEMETRY=0'
    );

    // 标记为已见
    await updateTelemetryConfig({ noticeSeen: true });
  } catch {
    // 静默失败 - 遥测绝不应破坏 CLI
  }
}

/**
 * 关闭 PostHog 客户端并刷新待处理事件。
 * 在 CLI 退出前调用。
 */
export async function shutdown(): Promise<void> {
  if (!posthogClient) {
    return;
  }

  try {
    await posthogClient.shutdown();
  } catch {
    // 静默失败 - 遥测绝不应破坏 CLI 退出
  } finally {
    posthogClient = null;
  }
}
