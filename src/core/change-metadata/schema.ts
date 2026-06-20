import { z } from 'zod';

const KebabIdentifierSchema = (label: string): z.ZodString =>
  z.string().superRefine((value, ctx) => {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(value)) {
      ctx.addIssue({
        code: 'custom',
        message: `${label} 必须为 kebab-case 格式，使用小写字母、数字以及单连字符作为分隔符`,
      });
    }
  });

export const InitiativeLinkSchema = z.object({
  store: KebabIdentifierSchema('上下文存储 id'),
  id: KebabIdentifierSchema('计划 id'),
}).strict();

export type InitiativeLink = z.infer<typeof InitiativeLinkSchema>;

// 每个变更的元数据模式。schema 字段在读写元数据时会依据可用的工作区模式进行校验。
export const ChangeMetadataSchema = z.object({
  schema: z.string().min(1, { message: 'schema 为必填项' }),
  created: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, {
      message: 'created 必须为 YYYY-MM-DD 格式',
    })
    .optional(),
  goal: z.string().min(1).optional(),
  affected_areas: z.array(z.string().min(1)).optional(),
  initiative: InitiativeLinkSchema.optional(),
});

export type ChangeMetadata = z.infer<typeof ChangeMetadataSchema>;
