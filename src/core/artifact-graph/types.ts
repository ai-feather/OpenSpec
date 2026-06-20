import { z } from 'zod';

// 制品定义模式
export const ArtifactSchema = z.object({
  id: z.string().min(1, { error: '制品 ID 为必填项' }),
  generates: z.string().min(1, { error: 'generates 字段为必填项' }),
  description: z.string(),
  template: z.string().min(1, { error: 'template 字段为必填项' }),
  instruction: z.string().optional(),
  requires: z.array(z.string()).default([]),
});

// 模式感知 apply 指令的 apply 阶段配置
export const ApplyPhaseSchema = z.object({
  // apply 可用前必须存在的制品 ID
  requires: z.array(z.string()).min(1, { error: '至少需要一个必需的制品' }),
  // 带有进度复选框的文件路径（相对于变更目录），如果没有跟踪则为 null
  tracks: z.string().nullable().optional(),
  // apply 阶段的自定义指导
  instruction: z.string().optional(),
});

// 完整的模式 YAML 结构
export const SchemaYamlSchema = z.object({
  name: z.string().min(1, { error: '模式名称为必填项' }),
  version: z.number().int().positive({ error: '版本必须为正整数' }),
  description: z.string().optional(),
  artifacts: z.array(ArtifactSchema).min(1, { error: '至少需要一个制品' }),
  // 可选的 apply 阶段配置（用于模式感知的 apply 指令）
  apply: ApplyPhaseSchema.optional(),
});

// 派生的 TypeScript 类型
export type Artifact = z.infer<typeof ArtifactSchema>;
export type ApplyPhase = z.infer<typeof ApplyPhaseSchema>;
export type SchemaYaml = z.infer<typeof SchemaYamlSchema>;

// 运行时状态类型（非 Zod - 仅内部使用）

// 切片 1: 通过文件系统的简单完成跟踪
export type CompletedSet = Set<string>;

// 阻塞查询的返回类型
export interface BlockedArtifacts {
  [artifactId: string]: string[];
}
