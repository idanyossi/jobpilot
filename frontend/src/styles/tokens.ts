/**
 * Reads the design tokens out of theme.css, so the style guide and the token
 * tests work from the one definition instead of a second copy.
 */

export type Token = { name: string; value: string }
export type ColorToken = { name: string; light: string; dark: string }
export type TextToken = {
  name: string
  size: string
  lineHeight?: string
  letterSpacing?: string
  fontWeight?: string
}

export type Theme = {
  colors: ColorToken[]
  fonts: Token[]
  fontWeights: Token[]
  text: TextToken[]
  containers: Token[]
  spacing: Token[]
  radius: Token[]
  shadows: Token[]
  durations: Token[]
  eases: Token[]
}

/** Every `--name: value;` declaration inside the `@theme` block, in order. */
function declarations(css: string): Token[] {
  const start = css.indexOf('@theme')
  const block = css.slice(css.indexOf('{', start) + 1, css.lastIndexOf('}'))
  const withoutComments = block.replace(/\/\*[\s\S]*?\*\//g, '')
  return [...withoutComments.matchAll(/--([a-z0-9-]+(?:-\*)?)\s*:\s*([^;]+);/g)]
    .map(([, name, value]) => ({ name, value: value.replace(/\s+/g, ' ').trim() }))
    .filter((d) => d.value !== 'initial')
}

function inNamespace(decls: Token[], prefix: string): Token[] {
  return decls
    .filter((d) => d.name.startsWith(`${prefix}-`) && !d.name.includes('--'))
    .map((d) => ({ name: d.name.slice(prefix.length + 1), value: d.value }))
}

/** Splits `light-dark(a, b)` into its two values; a plain value is both. */
export function lightDark(value: string): { light: string; dark: string } {
  const match = /^light-dark\(\s*([^,]+?)\s*,\s*([^)]+?)\s*\)$/.exec(value)
  return match ? { light: match[1], dark: match[2] } : { light: value, dark: value }
}

export function parseTheme(css: string): Theme {
  const decls = declarations(css)
  const sub = (name: string, key: string) =>
    decls.find((d) => d.name === `text-${name}--${key}`)?.value

  return {
    colors: inNamespace(decls, 'color').map(({ name, value }) => ({ name, ...lightDark(value) })),
    fonts: inNamespace(decls, 'font'),
    fontWeights: inNamespace(decls, 'font-weight'),
    text: inNamespace(decls, 'text').map(({ name, value }) => ({
      name,
      size: value,
      lineHeight: sub(name, 'line-height'),
      letterSpacing: sub(name, 'letter-spacing'),
      fontWeight: sub(name, 'font-weight'),
    })),
    containers: inNamespace(decls, 'container'),
    spacing: inNamespace(decls, 'spacing'),
    radius: inNamespace(decls, 'radius'),
    shadows: inNamespace(decls, 'shadow'),
    durations: inNamespace(decls, 'duration'),
    eases: inNamespace(decls, 'ease'),
  }
}

/** WCAG 2.2 contrast ratio between two `#rrggbb` colours. */
export function contrastRatio(a: string, b: string): number {
  const luminance = (hex: string) => {
    const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    const [r, g, b] = channels.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

/**
 * The colour pairs the design uses, with the WCAG 2.2 AA minimum each needs:
 * 4.5 for text, 3 for UI parts (docs/design/README.md, "Contrast ratios").
 */
export const CONTRAST_PAIRS: { fg: string; bg: string; min: number; use: string }[] = [
  { fg: 'ink', bg: 'paper', min: 4.5, use: 'Body text' },
  { fg: 'ink', bg: 'sheet', min: 4.5, use: 'Experience lines, fields' },
  { fg: 'ink', bg: 'desk', min: 4.5, use: 'Demo band, footer' },
  { fg: 'ink', bg: 'highlighter', min: 4.5, use: 'Cited Experience line' },
  { fg: 'graphite', bg: 'paper', min: 4.5, use: 'Secondary text' },
  { fg: 'graphite', bg: 'sheet', min: 4.5, use: 'Secondary text on a sheet' },
  { fg: 'graphite', bg: 'desk', min: 4.5, use: 'Secondary text on the desk' },
  { fg: 'pen', bg: 'paper', min: 4.5, use: 'Pen marks, link underlines' },
  { fg: 'pen', bg: 'sheet', min: 4.5, use: 'Pen marks on a sheet' },
  { fg: 'pen', bg: 'desk', min: 4.5, use: 'Link underlines on the desk' },
  { fg: 'pen', bg: 'highlighter', min: 3, use: 'Cited-line rule, focus ring' },
  { fg: 'paper', bg: 'pen', min: 4.5, use: 'Primary button label' },
  { fg: 'paper', bg: 'ink', min: 4.5, use: 'Primary button label on hover' },
  { fg: 'error', bg: 'paper', min: 4.5, use: 'Form error notes' },
  { fg: 'rule', bg: 'paper', min: 3, use: 'Borders, link underlines' },
  { fg: 'rule', bg: 'sheet', min: 3, use: 'Borders on a sheet' },
  { fg: 'rule', bg: 'desk', min: 3, use: 'Borders, link underlines on the desk' },
]
