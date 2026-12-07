/**
 * Design tokens for handover: CSS custom properties, and a Jetpack Compose theme
 * (Color.kt, Type.kt, Shape.kt, Theme.kt). Generated from the same resolved pack the
 * canvas renders with, so the app matches the design. DOM-free.
 */
import type { DesignSystemPack, DesignTokens, TypeRole } from './types.js'

const ROLES: TypeRole[] = ['display', 'title', 'headline', 'body', 'label', 'caption']

const kebab = (s: string) => s.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)
const pascal = (s: string) =>
  s
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase() + w.slice(1))
    .join('') || 'Custom'
const camel = (s: string) => {
  const p = pascal(s)
  return p[0]!.toLowerCase() + p.slice(1)
}

/** Font family name from a CSS stack (`'Inter', system-ui` → Inter). */
function familyName(stack: string): string {
  return stack.split(',')[0]!.trim().replace(/^['"]|['"]$/g, '')
}

/** Plain colour roles of a pack (custom roles separately). */
function colorEntries(t: DesignTokens): [string, string][] {
  return Object.entries(t.color).filter((e): e is [string, string] => typeof e[1] === 'string')
}

export function tokensToCss(pack: DesignSystemPack, opts: { prefix?: string } = {}): string {
  const t = pack.tokens
  const pre = opts.prefix ?? 'layr'
  const v = (name: string, value: string | number) => `  --${pre}-${name}: ${value};`
  const lines: string[] = [
    `/* ${pack.name} design tokens, exported from Layr. Colours are roles; pair each fill with its on- colour. */`,
    ':root {',
    v('font-family', t.fontFamily),
    ...colorEntries(t).map(([k, c]) => v(`color-${kebab(k)}`, c)),
    ...Object.entries(t.color.custom ?? {}).flatMap(([k, c]) => [v(`color-${kebab(k)}`, c.color), v(`color-on-${kebab(k)}`, c.on)]),
    ...ROLES.flatMap((r) => {
      const s = t.typography.scale[r]
      return [
        v(`type-${r}-size`, `${s.size}px`),
        v(`type-${r}-weight`, s.weight),
        v(`type-${r}-line-height`, `${s.lineHeight}px`),
        ...(s.letterSpacing ? [v(`type-${r}-letter-spacing`, `${s.letterSpacing}px`)] : []),
      ]
    }),
    ...Object.entries(t.radius).map(([k, r]) => v(`radius-${kebab(k)}`, `${r}px`)),
    ...([1, 2, 3] as const).map((l) => v(`elevation-${l}`, t.elevation[l])),
    v('button-height', `${t.button.height}px`),
    v('field-height', `${t.field.height}px`),
    v('touch-target', `${t.touchTarget}px`),
    // Scrim behind modals; the blur is optional (not every platform or device has it).
    v('scrim-color', t.scrim.color),
    v('scrim-opacity', t.scrim.opacity),
    v('scrim-blur', `${t.scrim.blur}px`),
    '}',
    '',
  ]
  return lines.join('\n')
}

const argb = (hex: string) => `Color(0xFF${hex.replace('#', '').toUpperCase()})`

/** Material 3 ColorScheme parameters Layr has values for. */
const SCHEME_KEYS = [
  'primary', 'onPrimary', 'primaryContainer', 'onPrimaryContainer',
  'secondary', 'onSecondary', 'secondaryContainer', 'onSecondaryContainer',
  'tertiary', 'onTertiary', 'surface', 'onSurface', 'onSurfaceVariant',
  'surfaceContainerLow', 'surfaceContainer', 'surfaceContainerHigh',
  'outline', 'outlineVariant', 'error', 'onError', 'errorContainer', 'onErrorContainer',
] as const

/** Layr text roles → Material 3 Typography slots. */
const M3_TYPE: Record<TypeRole, string> = {
  display: 'displaySmall',
  title: 'headlineMedium',
  headline: 'titleLarge',
  body: 'bodyLarge',
  label: 'labelLarge',
  caption: 'bodySmall',
}

export function tokensToCompose(pack: DesignSystemPack, opts: { packageName?: string; themeName?: string } = {}): Record<string, string> {
  const t = pack.tokens
  const pkg = opts.packageName ?? 'com.example.ui.theme'
  const theme = pascal(opts.themeName ?? pack.name) + 'Theme'
  const header = (imports: string[]) =>
    `// ${pack.name} design tokens, exported from Layr. Regenerate instead of editing by hand.\npackage ${pkg}\n\n${imports.map((i) => `import ${i}`).join('\n')}\n`
  const custom = Object.entries(t.color.custom ?? {})
  const builtIn: [string, string][] = [
    ['success', t.color.success],
    ['onSuccess', t.color.onSuccess],
    ['warning', t.color.warning],
    ['onWarning', t.color.onWarning],
  ]
  // Kotlin identifiers: camelCase, not starting with a digit, no clash with the built-in fields.
  const used = new Set(builtIn.map(([k]) => k))
  const ident = (raw: string) => {
    let id = camel(raw)
    if (/^[0-9]/.test(id)) id = `role${pascal(raw)}`
    while (used.has(id)) id = `${id}Role`
    used.add(id)
    return id
  }
  const extended: [string, string][] = [
    ...builtIn,
    ...custom.flatMap(([k, c]): [string, string][] => {
      const id = ident(k)
      return [[id, c.color], [`on${id[0]!.toUpperCase()}${id.slice(1)}`, c.on]]
    }),
  ]

  const color = `${header(['androidx.compose.material3.lightColorScheme', 'androidx.compose.runtime.Immutable', 'androidx.compose.runtime.staticCompositionLocalOf', 'androidx.compose.ui.graphics.Color'])}
${SCHEME_KEYS.map((k) => `val ${pascal(k)} = ${argb(t.color[k])}`).join('\n')}

val Scrim = ${argb(t.scrim.color)}

val LightColorScheme = lightColorScheme(
${SCHEME_KEYS.map((k) => `    ${k} = ${pascal(k)},`).join('\n')}
    scrim = Scrim,
)

/**
 * Scrim behind modals: \`Scrim.copy(alpha = ScrimAlpha)\` (ModalBottomSheet's \`scrimColor\`, a Dialog's dim).
 * Dimens.scrimBlur is optional: \`Modifier.blur\` / window blur needs Android 12 (API 31) and is often off on
 * low-end devices or in battery saver, so the colour alone has to read as a modal.
 */
const val ScrimAlpha = ${t.scrim.opacity}f

/** Roles Material's ColorScheme has no slot for: status colours and the project's custom roles. */
@Immutable
data class ExtendedColors(
${extended.map(([k]) => `    val ${k}: Color,`).join('\n')}
)

val LightExtendedColors = ExtendedColors(
${extended.map(([k, c]) => `    ${k} = ${argb(c)},`).join('\n')}
)

val LocalExtendedColors = staticCompositionLocalOf { LightExtendedColors }
`

  const fam = familyName(t.fontFamily)
  const type = `${header(['androidx.compose.material3.Typography', 'androidx.compose.ui.text.TextStyle', 'androidx.compose.ui.text.font.FontFamily', 'androidx.compose.ui.text.font.FontWeight', 'androidx.compose.ui.unit.sp'])}
// Design font: ${fam}. Add it (res/font or downloadable Google Fonts) and use it here.
val AppFontFamily: FontFamily = FontFamily.Default

${ROLES.map((r) => {
  const s = t.typography.scale[r]
  return `val ${pascal(r)}Style = TextStyle(
    fontFamily = AppFontFamily,
    fontWeight = FontWeight(${s.weight}),
    fontSize = ${s.size}.sp,
    lineHeight = ${s.lineHeight}.sp,${s.letterSpacing ? `\n    letterSpacing = ${s.letterSpacing}.sp,` : ''}
)`
}).join('\n\n')}

/** Layr roles in Material slots: ${ROLES.map((r) => `${r} → ${M3_TYPE[r]}`).join(', ')}. */
val AppTypography = Typography(
${ROLES.map((r) => `    ${M3_TYPE[r]} = ${pascal(r)}Style,`).join('\n')}
)
`

  const r = t.radius
  const shape = `${header(['androidx.compose.foundation.shape.RoundedCornerShape', 'androidx.compose.material3.Shapes', 'androidx.compose.ui.unit.dp'])}
object Radius {
${Object.entries(r).map(([k, v]) => `    val ${k} = ${v}.dp`).join('\n')}
}

val AppShapes = Shapes(
    extraSmall = RoundedCornerShape(Radius.field),
    small = RoundedCornerShape(Radius.chip),
    medium = RoundedCornerShape(Radius.card),
    large = RoundedCornerShape(Radius.sheet),
    extraLarge = RoundedCornerShape(${Math.max(r.sheet, 28)}.dp),
)

object Dimens {
    val buttonHeight = ${t.button.height}.dp
    val fieldHeight = ${t.field.height}.dp
    val touchTarget = ${t.touchTarget}.dp
    val scrimBlur = ${t.scrim.blur}.dp
}
`

  const themeKt = `${header(['androidx.compose.material3.MaterialTheme', 'androidx.compose.runtime.Composable', 'androidx.compose.runtime.CompositionLocalProvider', 'androidx.compose.runtime.ReadOnlyComposable'])}
@Composable
fun ${theme}(content: @Composable () -> Unit) {
    CompositionLocalProvider(LocalExtendedColors provides LightExtendedColors) {
        MaterialTheme(
            colorScheme = LightColorScheme,
            typography = AppTypography,
            shapes = AppShapes,
            content = content,
        )
    }
}

/** \`MaterialTheme.extendedColors.success\`, custom roles, … */
val MaterialTheme.extendedColors: ExtendedColors
    @Composable
    @ReadOnlyComposable
    get() = LocalExtendedColors.current
`
  return { 'Color.kt': color, 'Type.kt': type, 'Shape.kt': shape, 'Theme.kt': themeKt }
}
