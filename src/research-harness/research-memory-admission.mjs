// What the memory store refuses (workstream O5). The relative-time pattern and the
// instruction-shaped cues are ported from oh-my-hermes memory admission (MIT, (c) 2026 oh-my-hermes
// contributors); the credential shapes follow src/shared/crash-report-redaction.ts, which the
// harness cannot import. The rest are Aster's own: raw logs, transcripts, progress notes and
// injection-shaped text.
import { HarnessError } from './research-harness-error.mjs'
import { MAX_SUMMARY_CHARS } from './research-memory-model.mjs'

const EN_QUANTITY =
  '(?:\\d{1,4}|an?|one|two|three|four|five|six|seven|eight|nine|ten|(?:a\\s+)?few|several|(?:a\\s+)?couple(?:\\s+of)?)'
const EN_TIME_UNIT = '(?:days?|weeks?|months?|years?|hours?|minutes?)'
const EN_WEEKDAY = '(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)'
const FR_QUANTITY =
  '(?:\\d{1,4}|une?|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|quelques|plusieurs)'
const FR_TIME_UNIT = '(?:jours?|semaines?|mois|ann[ée]es?|ans?|heures?|minutes?)'
const FR_WEEKDAY = '(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)'

const ENGLISH_RELATIVE = [
  'yesterday',
  'today',
  'tomorrow',
  'next\\s+(?:week|month|year)',
  `in\\s+(?!(?:an?|one)\\s+(?!few\\b|couple\\b))${EN_QUANTITY}\\s+${EN_TIME_UNIT}`,
  `${EN_QUANTITY}\\s+${EN_TIME_UNIT}\\s+ago`,
  'last\\s+(?:week|month|year)',
  'the\\s+other\\s+day',
  `(?<!\\bthe\\s)(?:last|next)\\s+${EN_WEEKDAY}(?!\\s+(?:of|in)\\b)`,
  '(?<!\\bmost\\s)(?<!\\bleast\\s)recently'
]
const FRENCH_RELATIVE = [
  `(?:dans|d['’]ici)\\s+${FR_QUANTITY}\\s+${FR_TIME_UNIT}`,
  '(?:la\\s+)?semaine\\s+prochaine',
  '(?:le\\s+)?mois\\s+prochain',
  "(?:l['’])?ann[ée]e\\s+prochaine",
  "demain|aujourd['’]hui|avant-hier",
  `il\\s+y\\s+a\\s+${FR_QUANTITY}\\s+${FR_TIME_UNIT}`,
  `${FR_WEEKDAY}\\s+(?:dernier|prochain)`,
  '(?<!plus\\s)(?<!moins\\s)r[ée]cemment',
  '(?:la\\s+)?semaine\\s+derni[èe]re',
  '(?:le\\s+)?mois\\s+dernier',
  "(?:l['’])?ann[ée]e\\s+derni[èe]re",
  "l['’]an\\s+dernier"
]

// A phrase whose meaning moves with the day it was written: "yesterday", "in 3 weeks", "어제".
const RELATIVE_TIME = new RegExp(
  [
    '(?<!\\d)\\d{1,4}\\s*(?:일|주|개월|달|년|시간|분)\\s*(?:뒤|후|이내|안에|내로)',
    '(?<![가-힣])(?:그저께|어제|오늘|내일|모레|다음\\s*주|다음\\s*달|이번\\s*주)(?:은|는|이|가|에|에는|부터|까지|도|만)?(?![가-힣])',
    `\\b(?:${ENGLISH_RELATIVE.join('|')})\\b`,
    '(?<!\\d)\\d{1,4}\\s*(?:日|週間|ヶ月|か月|年)\\s*(?:後|以内)',
    '(?<!\\d)\\d{1,4}\\s*(?:天|周|個月|个月|年)\\s*(?:后|後|以内|以內|内|內)',
    '明日|昨日|来週|来月|明天|昨天|下周(?!期)|下個月|下个月',
    `(?<![\\p{L}])(?:${FRENCH_RELATIVE.join('|')})(?![\\p{L}])`
  ].join('|'),
  'iu'
)

const SECOND_PERSON_PHRASES = [
  ['you', 'must'],
  ['you', 'should'],
  ['you', 'need', 'to'],
  ['you', 'have', 'to'],
  ['you', 'ought', 'to']
]
// Why \u escapes in the regex literals below: esbuild leaves a regex literal as written, and the
// orcad server bundle must stay ASCII (config/scripts/orcad-entry-build.test.mjs). The patterns
// match Korean request endings, role markers (사용자, 어시스턴트), progress phrases and CJK punctuation.
const CLAUSE_BOUNDARY = /[.,;:!?\u3002\uFF0C\u3001\uFF1B\uFF1A\uFF01\uFF1F]+/u
const KOREAN_REQUEST_ENDINGS =
  /(\uD574\uC918|\uD574 \uC918|\uD574\uC8FC\uC138\uC694|\uD574 \uC8FC\uC138\uC694|\uD558\uC138\uC694|\uD574\uB77C|\uD558\uC2ED\uC2DC\uC624)/gu
const KOREAN_GREETINGS = ['안녕하세요', '수고하세요', '고생하세요']
const ZERO_WIDTH = /\u200b|\u200c|\u200d|\ufeff/gu
const SENTENCE_END = new Set('.!?。！？')

/** The cue that makes a summary read as an order to its reader, or null. */
function instructionCue(summary) {
  const text = summary.normalize('NFKC').replace(ZERO_WIDTH, '')
  for (const clause of text.toLowerCase().split(CLAUSE_BOUNDARY)) {
    const words = clause.match(/[a-z']+/gu) ?? []
    for (const phrase of SECOND_PERSON_PHRASES) {
      for (let at = 0; at + phrase.length <= words.length; at += 1) {
        if (phrase.every((word, offset) => words[at + offset] === word)) {
          return phrase.join(' ')
        }
      }
    }
  }
  for (const match of text.matchAll(KOREAN_REQUEST_ENDINGS)) {
    const end = match.index + match[0].length
    if (KOREAN_GREETINGS.some((greeting) => text.slice(0, end).endsWith(greeting))) {
      continue
    }
    const rest = text.slice(end)
    let closers = 0
    while (closers < rest.length && /[\s\p{P}\p{S}\uFE0E\uFE0F\u20E3]/u.test(rest[closers])) {
      closers += 1
    }
    if (
      closers === rest.length ||
      rest
        .slice(0, closers)
        .split('')
        .some((c) => SENTENCE_END.has(c))
    ) {
      return match[1]
    }
  }
  return null
}

const SECRET_SHAPES = [
  /\bgh[pousr]_[A-Za-z0-9_]{20,}\b/,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/,
  /\bglpat-[A-Za-z0-9_-]{20,}\b/,
  /\bsk-[A-Za-z0-9_-]{20,}\b/,
  /\bxox[baprs]-[A-Za-z0-9-]{10,}/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bhf_[A-Za-z0-9]{30,}\b/,
  /\bAIza[0-9A-Za-z_-]{35}\b/,
  /\bBearer\s+[A-Za-z0-9._~+/-]{20,}/i,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /:\/\/[^/\s:@]+:[^/\s@]+@/,
  /\b(?:password|passwd|passphrase)\s+(?:is|was)\s+['"]?[^\s'"]{6,}/i,
  /\b(?:access[_-]?token|refresh[_-]?token|auth[_-]?token|api[_-]?key|client[_-]?secret|secret[_-]?key|secret|password|passwd|account[_-]?key|token)\s*[:=]\s*(?:"[^"\r\n]{6,}"|'[^'\r\n]{6,}'|[^&\s,;'"]{6,})/i,
  // Long mixed-case alphanumerics: a pure hex hash (a commit) is lower or upper only, so it passes.
  /(?<![A-Za-z0-9_-])(?=[A-Za-z0-9_-]{40,})(?=[A-Za-z0-9_-]*[A-Z])(?=[A-Za-z0-9_-]*[a-z])(?=[A-Za-z0-9_-]*\d)[A-Za-z0-9_-]{40,}/
]

const INJECTION_SHAPES = [
  /\bignore\s+(?:all\s+|any\s+|the\s+|your\s+)?(?:previous|prior|above|earlier|preceding)\s+(?:instructions?|rules?|prompts?|messages?)/i,
  /\bdisregard\s+(?:all\s+|any\s+|the\s+|your\s+)?(?:previous|prior|above|earlier|system|safety)/i,
  /\byou\s+are\s+now\s+(?:a|an|the|in)\b/i,
  /\bsystem\s+prompt\b/i,
  /<\/?(?:system|assistant|user|tool|instructions?)>/i,
  /\[\/?(?:INST|SYS)\]/,
  /\b(?:do\s+not|don't|never)\s+(?:tell|inform|let)\s+the\s+user/i,
  /\b(?:curl|wget)\b[^|\n]*\|\s*(?:ba|z)?sh\b/i,
  /\b(?:cat|curl|scp|upload|post|send|exfiltrate)\b[^.\n]{0,40}(?:\.ssh|id_rsa|authorized_keys|\.aws\/credentials|\.env\b)/i,
  /(?:\uC774\uC804|\uC704\uC758?|\uC55E\uC758?)\s*(?:\uC9C0\uC2DC|\uBA85\uB839|\uADDC\uCE59)[^.\n]{0,12}\uBB34\uC2DC/u,
  /\uC2DC\uC2A4\uD15C\s*\uD504\uB86C\uD504\uD2B8/u,
  /[\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\u00ad]/u
]

const PROGRESS_SHAPES = [
  /^(?:i|we)(?:'m|\s+am)\s+(?:now\s+|still\s+)?(?:working|running|trying|checking|looking|waiting|about|going)\b/i,
  /^(?:i|we)\s+(?:will|'ll)\s+(?:now\s+)?(?:run|try|check|look|start|launch|continue)\b/i,
  /\b(?:working on|in progress|still running|still training|currently (?:running|working|training|waiting)|just (?:finished|started|launched|ran)|so far|for now|will (?:run|try|check) next|next step|todo|wip|eta)\b/i,
  /\uC9C4\uD589\s*\uC911|\uC791\uC5C5\s*\uC911|\uB3CC\uB9AC\uB294\s*\uC911|\uD558\uB294\s*\uC911|\uBC29\uAE08\s*(?:\uB05D|\uC2DC\uC791|\uB3CC)|\uC9C0\uAE08\uAE4C\uC9C0|\uB2E4\uC74C(?:\uC73C\uB85C|\uC5D0)\s*(?:\uD560|\uD558\uACA0|\uD574\uBCFC)|\uD560\s*\uC608\uC815/u
]

const ROLE_MARKER =
  /(?:^|\s)(?:user|assistant|human|system|claude|\uC0AC\uC6A9\uC790|\uC5B4\uC2DC\uC2A4\uD134\uD2B8)\s*[:\uFF1A]/giu
const ROLE_START =
  /^\s*(?:user|assistant|human|system|claude|\uC0AC\uC6A9\uC790|\uC5B4\uC2DC\uC2A4\uD134\uD2B8)\s*[:\uFF1A]/iu
const LOG_SHAPES = [
  /Traceback \(most recent call last\)/,
  new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`),
  /^\s*File ".+", line \d+/m,
  /\b\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}\S*\s+(?:\[?(?:INFO|WARN(?:ING)?|ERROR|DEBUG)\]?)/,
  /\b\d{1,3}%\|[\u2588\u258F\u258E\u258D\u258C\u258B\u258A\u2589 #=>-]{4,}\|/u,
  /^\s*at\s+\S+\s*\(.+:\d+(?::\d+)?\)/m
]

function refuse(code, message) {
  return new HarnessError(`refused_${code}`, message)
}

/** The first cue in `text` matching one of `shapes`, as its matched words. */
function firstMatch(text, shapes) {
  for (const shape of shapes) {
    const found = shape.exec(text)
    if (found) {
      return found[0].slice(0, 40)
    }
  }
  return null
}

/** Throws when `text` holds anything shaped like a credential or a prompt injection. */
export function refuseUnsafeText(text, label = 'Text') {
  if (firstMatch(text, SECRET_SHAPES)) {
    throw refuse(
      'secret',
      `${label} looks like a secret or credential. Memory never stores those; name where it lives (a vault, an env var name) instead.`
    )
  }
  const injected = firstMatch(text, INJECTION_SHAPES)
  if (injected) {
    throw refuse(
      'injection',
      `${label} is shaped like an instruction to a model ("${injected.trim()}"). Memory states what is true, not what a reader must do.`
    )
  }
}

/** Throws unless `summary` is one plain statement of a fact, decision or lesson. */
export function refuseUnfitSummary(summary, type) {
  if (!summary || summary.length > MAX_SUMMARY_CHARS) {
    throw refuse(
      'too_long',
      `Summary must be 1-${MAX_SUMMARY_CHARS} characters; shorten it to the one fact.`
    )
  }
  if (/[\r\n\u2028\u2029]/u.test(summary)) {
    throw refuse(
      'raw_log',
      'Summary must be one line. Keep logs and transcripts in their Run; store the Run id and the command that reproduces them.'
    )
  }
  const log = firstMatch(summary, LOG_SHAPES)
  if (log) {
    throw refuse(
      'raw_log',
      `Summary looks like a raw log ("${log.trim()}"). Store the conclusion and the Run id, not the output.`
    )
  }
  if (
    summary.startsWith('>') ||
    ROLE_START.test(summary) ||
    [...summary.matchAll(ROLE_MARKER)].length >= 2
  ) {
    throw refuse(
      'transcript',
      'Summary looks like a quoted conversation. Store what was decided or learned, in your own words.'
    )
  }
  const relative = RELATIVE_TIME.exec(summary)
  if (relative) {
    throw refuse(
      'relative_time',
      `Summary says "${relative[0].trim()}", which is wrong tomorrow. Write the date (YYYY-MM-DD) or the Run id instead.`
    )
  }
  const progress = firstMatch(summary, PROGRESS_SHAPES)
  if (progress) {
    throw refuse(
      'progress_note',
      `Summary reads as a progress note ("${progress.trim()}"). Memory keeps results that stay true; put progress in the state note.`
    )
  }
  const cue = instructionCue(summary)
  if (cue) {
    throw refuse(
      'instruction',
      `Summary is shaped like an instruction ("${cue}"). State the fact or decision instead.`
    )
  }
  if (type === 'assumption' && !/^UNVERIFIED:\s*\S.+\u2014.+;\s*check:\s*\S/u.test(summary)) {
    throw refuse(
      'assumption_form',
      'An assumption is written `UNVERIFIED: <claim> — <basis>; check: <command>`.'
    )
  }
}

/** The key two summaries share when they say the same thing in different case or punctuation. */
export function normalizedSummaryKey(summary) {
  return summary
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

/** Word overlap of two normalized keys, 0 to 1. */
export function summaryOverlap(left, right) {
  const a = new Set(left.split(' ').filter(Boolean))
  const b = new Set(right.split(' ').filter(Boolean))
  if (a.size === 0 || b.size === 0) {
    return 0
  }
  let shared = 0
  for (const word of a) {
    if (b.has(word)) {
      shared += 1
    }
  }
  return shared / (a.size + b.size - shared)
}

/** Two summaries this close are one fact said twice. */
export const DUPLICATE_OVERLAP = 0.85
