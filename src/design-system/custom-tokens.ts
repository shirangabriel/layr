import * as z from 'zod'
import { GOOGLE_FONTS } from './font-list.js'

/** `tokens.json` for the `custom` design system. DOM-free: the server validates with it. */
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'must be #RRGGBB')

/** Every colour role of `DesignTokens['color']` that a file may set. */
export const COLOR_KEYS = [
  'primary', 'onPrimary', 'secondary', 'onSecondary', 'tertiary', 'onTertiary',
  'primaryContainer', 'onPrimaryContainer', 'secondaryContainer', 'onSecondaryContainer',
  'surface', 'onSurface', 'onSurfaceVariant', 'surfaceContainerLow', 'surfaceContainer',
  'surfaceContainerHigh', 'outline', 'outlineVariant', 'fieldBackground', 'placeholder',
  'imagePlaceholder', 'imagePlaceholderBorder', 'imageCaption',
  'error', 'onError', 'errorContainer', 'onErrorContainer',
  'success', 'onSuccess', 'warning', 'onWarning',
] as const
export type ColorKey = (typeof COLOR_KEYS)[number]

const color = z
  .object({
    ...(Object.fromEntries(COLOR_KEYS.map((k) => [k, hex.optional()])) as Record<ColorKey, z.ZodOptional<typeof hex>>),
    custom: z.record(z.string(), z.object({ color: hex, on: hex.optional() }).strict()).optional(),
  })
  .strict()

const typeStyle = z
  .object({
    size: z.number().positive().optional(),
    weight: z.number().int().min(100).max(900).optional(),
    lineHeight: z.number().positive().optional(),
    letterSpacing: z.number().optional(),
  })
  .strict()

const px = z.number().min(0)

export const CustomTokensSchema = z
  .object({
    extends: z.enum(['material', 'apple']).optional(),
    name: z.string().min(1).max(48).optional(),
    font: z
      .string()
      .refine((v) => GOOGLE_FONTS.some((f) => f.id === v), {
        message: `must be one of: ${GOOGLE_FONTS.map((f) => f.id).join(', ')}`,
      })
      .optional(),
    color: color.optional(),
    type: z
      .object({
        display: typeStyle.optional(),
        title: typeStyle.optional(),
        headline: typeStyle.optional(),
        body: typeStyle.optional(),
        label: typeStyle.optional(),
        caption: typeStyle.optional(),
      })
      .strict()
      .optional(),
    radius: z
      .object({
        button: px.optional(),
        field: px.optional(),
        image: px.optional(),
        card: px.optional(),
        chip: px.optional(),
        sheet: px.optional(),
      })
      .strict()
      .optional(),
    /** Scrim behind modals: colour, opacity 0–1, backdrop blur in px (0 = none). */
    scrim: z
      .object({ color: hex.optional(), opacity: z.number().min(0).max(1).optional(), blur: z.number().min(0).max(64).optional() })
      .strict()
      .optional(),
    /** CSS box-shadow per level (level 0 is always `none`). */
    elevation: z.object({ 1: z.string().optional(), 2: z.string().optional(), 3: z.string().optional() }).strict().optional(),
    components: z
      .object({
        buttonHeight: px.optional(),
        fieldHeight: px.optional(),
        field: z.enum(['filled', 'outlined']).optional(),
        card: z.enum(['elevated', 'filled', 'outlined']).optional(),
      })
      .strict()
      .optional(),
  })
  .strict()

export type CustomTokens = z.infer<typeof CustomTokensSchema>

/** Parse a tokens file; throws listing every failing path (`color.primary: must be #RRGGBB`). */
export function parseCustomTokens(input: unknown): CustomTokens {
  const r = CustomTokensSchema.safeParse(input)
  if (r.success) return r.data
  throw new Error(
    r.error.issues
      .map((i) => `${i.path.length ? i.path.join('.') : 'tokens'}: ${i.message}`)
      .join('; '),
  )
}
