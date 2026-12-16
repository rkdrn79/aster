import { useRef, type ReactNode } from 'react'
import { translate } from '@/i18n/i18n'
import { NativeChatCopyButton } from './NativeChatCopyButton'
import { nativeChatTableToTsv } from './native-chat-table-copy'

/**
 * A table in an agent's reply: the document table, plus a hover copy that pastes as cells in a
 * spreadsheet. Right-click offers the same as TSV or as a Markdown table. The copy button hangs in
 * the gap above the table's top-right corner, so it never covers a header cell.
 */
export function NativeChatMarkdownTable({ children }: { children?: ReactNode }): React.JSX.Element {
  const tableRef = useRef<HTMLTableElement>(null)
  return (
    <div data-native-chat-table="" className="group/table relative mt-6 mb-3 max-w-full">
      <div className="max-w-full overflow-x-auto rounded-md border border-border/60">
        <table
          ref={tableRef}
          className="min-w-full border-collapse text-sm [&_td]:border [&_td]:border-border/50 [&_td]:px-2 [&_td]:py-1.5 [&_th]:border [&_th]:border-border/50 [&_th]:bg-muted/60 [&_th]:px-2 [&_th]:py-1.5 [&_th]:text-left [&_th]:font-medium"
        >
          {children}
        </table>
      </div>
      {/* Hover-only chrome: find skips it, as it does the message's own copy row. */}
      <div
        data-native-chat-find-skip
        className="absolute -top-6 right-0 flex items-center rounded-md opacity-100 transition-opacity duration-(--duration-fast) can-hover:pointer-events-none can-hover:opacity-0 group-hover/table:pointer-events-auto group-hover/table:opacity-100 [[class~='group/table']:has(:focus-visible)_&]:pointer-events-auto [[class~='group/table']:has(:focus-visible)_&]:opacity-100"
      >
        <NativeChatCopyButton
          text={() => (tableRef.current ? nativeChatTableToTsv(tableRef.current) : '')}
          label={translate('components.native-chat.copyTableTsv', 'Copy table as TSV')}
        />
      </div>
    </div>
  )
}
