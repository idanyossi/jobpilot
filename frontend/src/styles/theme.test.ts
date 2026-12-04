// @vitest-environment node
/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'
import { CONTRAST_PAIRS, contrastRatio, parseTheme } from './tokens'

// Read from disk: Vitest turns CSS imports (even ?raw) into empty strings.
const srcDir = fileURLToPath(new URL('..', import.meta.url))
const read = (path: string) => readFileSync(`${srcDir}/${path}`, 'utf8')

const theme = parseTheme(read('styles/theme.css'))

// Every stylesheet the app ships, as text, keyed by its path under src/.
const stylesheets = Object.fromEntries(
  readdirSync(srcDir, { recursive: true, encoding: 'utf8' })
    .map((path: string) => path.replaceAll('\\', '/'))
    .filter((path: string) => path.endsWith('.css'))
    .map((path: string) => [path, read(path)]),
)

describe('design tokens', () => {
  test('every colour has a light and a dark value', () => {
    expect(theme.colors.map((c) => c.name)).toEqual([
      'paper',
      'sheet',
      'ink',
      'graphite',
      'pen',
      'highlighter',
      'error',
      'rule',
      'desk',
      'sheet-edge',
    ])
    for (const c of theme.colors) {
      expect(c.light, c.name).not.toBe(c.dark)
    }
  })

  test.each(['light', 'dark'] as const)('every colour pair meets WCAG 2.2 AA in %s', (scheme) => {
    const hex = (name: string) => theme.colors.find((c) => c.name === name)![scheme]
    for (const pair of CONTRAST_PAIRS) {
      const ratio = contrastRatio(hex(pair.fg), hex(pair.bg))
      expect(ratio, `${pair.fg} on ${pair.bg}`).toBeGreaterThanOrEqual(pair.min)
    }
  })

  // text-<name> is both a colour and a size utility in Tailwind, so a shared
  // name silently picks the colour (text-sheet once did).
  test('no type token shares a name with a colour', () => {
    const colours = new Set(theme.colors.map((c) => c.name))
    expect(theme.text.filter((t) => colours.has(t.name))).toEqual([])
  })

  test('spacing has only the approved steps', () => {
    const px = theme.spacing.map((s) => parseFloat(s.value) * 16)
    expect(px).toEqual([0, 4, 8, 12, 16, 24, 32, 48, 64, 96, 128])
  })

  test('type, radius, shadow and motion tokens are all defined', () => {
    expect(theme.text.map((t) => t.name)).toEqual([
      'caption',
      'small',
      'body',
      'experience',
      'lead',
      'h3',
      'h2',
      'cta',
      'h1',
      'score',
    ])
    expect(theme.text.every((t) => t.lineHeight)).toBe(true)
    expect(theme.radius.map((r) => r.name)).toEqual(['none', 'sm', 'md', 'lg', 'full'])
    expect(theme.shadows.map((s) => s.name)).toEqual(['sheet'])
    expect(theme.durations).toEqual([
      { name: 'quick', value: '120ms' },
      { name: 'base', value: '200ms' },
      { name: 'mark', value: '480ms' },
      { name: 'stagger', value: '80ms' },
    ])
    expect(theme.eases.map((e) => e.name)).toEqual(['out', 'in-out'])
  })
})

describe('stylesheets', () => {
  test('there are stylesheets to check', () => {
    expect(Object.keys(stylesheets).length).toBeGreaterThanOrEqual(3)
  })

  // Logical properties only, so a dir="rtl" page mirrors with no rework.
  test.each(Object.entries(stylesheets))('%s uses no physical properties', (_, css) => {
    const physical =
      /\b(?:margin|padding|border|inset|scroll-margin|scroll-padding)-(?:left|right|top|bottom)\b|(?:^|[\s;{])(?:left|right|top|bottom|float|clear)\s*:|text-align\s*:\s*(?:left|right)/gm
    expect(css.match(physical) ?? []).toEqual([])
  })

  // Fonts and any other url() must come from the app itself.
  test.each(Object.entries(stylesheets))('%s loads nothing from another origin', (_, css) => {
    expect(css).not.toMatch(/url\(\s*['"]?(?:https?:)?\/\//)
    expect(css).not.toMatch(/@import\s+(?:url\()?\s*['"]?(?:https?:)?\/\//)
  })
})
