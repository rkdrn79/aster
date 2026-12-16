// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import ts from 'typescript-api'
import { describe, expect, it } from 'vitest'

const PHONE_DIR = import.meta.dirname
const LOCALES_DIR = path.resolve(PHONE_DIR, '../i18n/locales')

type Catalog = Record<string, unknown>

function isCatalog(value: unknown): value is Catalog {
  return value !== null && typeof value === 'object'
}

function flatten(node: Catalog, prefix = '', out = new Map<string, unknown>()) {
  for (const [key, value] of Object.entries(node)) {
    const full = prefix ? `${prefix}.${key}` : key
    if (isCatalog(value)) {
      flatten(value, full, out)
    } else {
      out.set(full, value)
    }
  }
  return out
}

function readPhoneCatalog(locale: 'en' | 'ko'): Map<string, unknown> {
  const parsed: unknown = JSON.parse(readFileSync(path.join(LOCALES_DIR, `${locale}.json`), 'utf8'))
  const all = isCatalog(parsed) ? flatten(parsed) : new Map<string, unknown>()
  return new Map([...all].filter(([key]) => key.startsWith('web.phone')))
}

// Identical on purpose: example values typed into fields, research nouns that stay English in ko,
// and unit names.
const SAME_IN_KO = new Set([
  'web.phoneHosts.namePlaceholder',
  'web.phoneHosts.linkPlaceholder',
  'web.phoneInbox.home.label',
  'web.phoneInbox.tab',
  'web.phoneInbox.claim.claimLabel',
  'web.phoneInbox.plan.plan',
  'web.phoneInbox.paused.runLabel',
  'web.phoneInbox.watch.idLabel',
  'web.phoneInbox.held.gpus'
])

const HANGUL = /[가-힣]/
const placeholders = (text: string): string[] =>
  [...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort()

describe('phone shell Korean catalog', () => {
  const en = readPhoneCatalog('en')
  const ko = readPhoneCatalog('ko')

  it('has the same keys in English and Korean', () => {
    expect([...en.keys()].filter((key) => !ko.has(key))).toEqual([])
    expect([...ko.keys()].filter((key) => !en.has(key))).toEqual([])
  })

  it('has a Korean sentence for every English one, with the same placeholders', () => {
    const problems: string[] = []
    for (const [key, enValue] of en) {
      const koValue = ko.get(key)
      if (typeof enValue !== 'string' || typeof koValue !== 'string' || !enValue || !koValue) {
        problems.push(`${key}: empty or not a string`)
        continue
      }
      if (placeholders(enValue).join() !== placeholders(koValue).join()) {
        problems.push(`${key}: placeholders differ: ${enValue} | ${koValue}`)
      }
      if (!SAME_IN_KO.has(key) && (koValue === enValue || !HANGUL.test(koValue))) {
        problems.push(`${key}: Korean is still English: ${koValue}`)
      }
    }
    expect(problems).toEqual([])
  })
})

// Research nouns that stay English in ko, product and agent names, and key caps.
const ENGLISH_ON_PURPOSE = new Set([
  'Terminal',
  'Library',
  'Figures',
  'Rebuttal',
  'Writing',
  'Experiment',
  'Experiments',
  'Run',
  'Runs',
  'Chat',
  'Chats',
  'Claim',
  'Aster',
  'Claude',
  'Codex',
  'Esc',
  'Tab',
  'Enter'
])
const ATTRIBUTES = new Set(['aria-label', 'title', 'placeholder', 'alt', 'label'])
// Props of data objects that become on-screen words.
const WORD_PROPERTIES = new Set([
  'label',
  'title',
  'description',
  'message',
  'subtitle',
  'confirmLabel',
  'placeholder',
  'reason'
])
// Prompts typed to an agent and sample data are English by design.
const EXEMPT_FILES = new Set(['phone-inbox-agent-prompts.ts', 'phone-inbox-fixtures.ts'])

function looksLikeWords(text: string): boolean {
  const trimmed = text.trim()
  if (!/[A-Za-z]{2,}/.test(trimmed) || ENGLISH_ON_PURPOSE.has(trimmed)) {
    return false
  }
  if (/^[./~]/.test(trimmed) || trimmed.includes('://')) {
    return false
  }
  return /\s/.test(trimmed) || /^[A-Z][a-z]+/.test(trimmed)
}

function literalTexts(node: ts.Node | undefined): string[] {
  if (!node) {
    return []
  }
  if (ts.isStringLiteralLike(node)) {
    return [node.text]
  }
  if (ts.isTemplateExpression(node)) {
    return [node.head.text + node.templateSpans.map((span) => span.literal.text).join(' ')]
  }
  if (ts.isConditionalExpression(node)) {
    return [...literalTexts(node.whenTrue), ...literalTexts(node.whenFalse)]
  }
  if (ts.isBinaryExpression(node)) {
    return [...literalTexts(node.left), ...literalTexts(node.right)]
  }
  if (ts.isParenthesizedExpression(node)) {
    return literalTexts(node.expression)
  }
  return []
}

/** English a person would read that is not behind `translate(...)`: file:line and the text. */
export function findUntranslatedText(source: string, fileName: string): string[] {
  const isTsx = fileName.endsWith('.tsx')
  const file = ts.createSourceFile(
    fileName,
    source,
    ts.ScriptTarget.Latest,
    true,
    isTsx ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  )
  const found: string[] = []
  const report = (node: ts.Node, kind: string, text: string): void => {
    if (looksLikeWords(text)) {
      const line = file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1
      found.push(`${fileName}:${line} ${kind} ${JSON.stringify(text.trim())}`)
    }
  }
  const visit = (node: ts.Node): void => {
    if (ts.isJsxText(node)) {
      report(node, 'text', node.text)
    } else if (ts.isJsxAttribute(node) && ATTRIBUTES.has(node.name.getText(file))) {
      const initializer = node.initializer
      const texts = !initializer
        ? []
        : ts.isStringLiteral(initializer)
          ? [initializer.text]
          : ts.isJsxExpression(initializer)
            ? literalTexts(initializer.expression)
            : []
      texts.forEach((text) => report(node, node.name.getText(file), text))
    } else if (
      ts.isJsxExpression(node) &&
      (ts.isJsxElement(node.parent) || ts.isJsxFragment(node.parent))
    ) {
      literalTexts(node.expression).forEach((text) => report(node, 'child', text))
    } else if (ts.isPropertyAssignment(node) && WORD_PROPERTIES.has(node.name.getText(file))) {
      literalTexts(node.initializer).forEach((text) => report(node, node.name.getText(file), text))
    } else if (ts.isReturnStatement(node) && !isTsx) {
      literalTexts(node.expression).forEach((text) => report(node, 'return', text))
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  return found
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      return sourceFiles(full)
    }
    const isSource =
      /\.tsx?$/.test(entry.name) && !/\.test(-support)?\.tsx?$|\.test-support\./.test(entry.name)
    return isSource && !EXEMPT_FILES.has(entry.name) ? [full] : []
  })
}

describe('phone shell source', () => {
  it('flags English that is not behind translate()', () => {
    const tsx = [
      'export const A = () => (',
      '  <div aria-label="Close sheet">',
      "    <p>Nothing here yet</p>{open ? 'Hide it' : 'Show it'}",
      '    <b>{translate("web.phone.x", "Fine")}</b>',
      '    <i>Terminal</i>',
      '  </div>',
      ')'
    ].join('\n')
    const hits = findUntranslatedText(tsx, 'A.tsx')
    expect(hits.map((hit) => hit.split(' ')[1])).toEqual(['aria-label', 'text', 'child', 'child'])
    const ts1 =
      "export const f = () => { return 'Not reported' }\nexport const g = { label: 'Go on' }"
    expect(findUntranslatedText(ts1, 'a.ts')).toHaveLength(2)
  })

  it('has no English left in the phone screens', () => {
    const hits = sourceFiles(PHONE_DIR).flatMap((file) =>
      findUntranslatedText(readFileSync(file, 'utf8'), path.relative(PHONE_DIR, file))
    )
    expect(hits).toEqual([])
  })
})
