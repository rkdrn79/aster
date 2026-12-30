// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { projectStructuredItemsToNativeChat } from '../../../../shared/structured-agent-session-projection'
import type { AgentJournalMessageItem } from '../../../../shared/agent-session-journal-types'
import { TooltipProvider } from '@/components/ui/tooltip'
import { i18n } from '@/i18n/i18n'
import { MessageRow } from './NativeChatMessageRow'

afterEach(async () => {
  cleanup()
  await i18n.changeLanguage('en')
})

/** A `/compact` as the journal keeps it: Aster's own when `auto` is set, the person's otherwise. */
function renderCompact(command: AgentJournalMessageItem['command']) {
  const [message] = projectStructuredItemsToNativeChat([
    {
      itemId: 'compact-message',
      sequence: 1,
      revision: 1,
      observedAt: 1,
      body: { kind: 'message', role: 'user', blocks: [{ type: 'text', text: '/compact' }], command }
    }
  ])
  return render(
    <TooltipProvider>
      <MessageRow message={message!} expandSignal={false} onScrollMessageToTop={() => {}} />
    </TooltipProvider>
  )
}

const AUTO = {
  name: 'compact',
  instructions: 'Keep the decisions.',
  auto: { contextPercent: 78, thresholdPercent: 78 }
}

it("draws Aster's summary as one quiet line with the context share, never the person's message", () => {
  renderCompact(AUTO)
  expect(
    screen.getByText('The chat got long, so Aster started a summary · 78%')
  ).toBeInTheDocument()
  expect(screen.queryByText('/compact')).toBeNull()
  expect(screen.queryByText('Keep the decisions.')).toBeNull()
})

it("speaks the reader's language", async () => {
  await i18n.changeLanguage('ko')
  renderCompact(AUTO)
  expect(screen.getByText('대화가 길어져서 요약을 시작했어요 · 78%')).toBeInTheDocument()
})

it("keeps the person's own /compact as their message", () => {
  renderCompact({ name: 'compact' })
  expect(screen.getByText('/compact')).toBeInTheDocument()
  expect(screen.queryByText(/Aster started a summary/)).toBeNull()
})
