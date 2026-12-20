import { useImperativeHandle, type ForwardedRef } from 'react'
import type { ClipboardEventLike } from './native-chat-clipboard-payload'
import type { NativeChatComposerHandle } from './native-chat-composer-types'
import {
  useNativeChatComposerPaste,
  type UseNativeChatComposerPasteArgs
} from './use-native-chat-composer-paste'
import { useNativeChatTypedInsertion } from './use-native-chat-typed-insertion'
import type { NativeChatImeEnterGesture } from './use-native-chat-ime-enter-gesture'

type UseNativeChatComposerHandleArgs = Omit<
  Parameters<typeof useNativeChatTypedInsertion>[0],
  'isComposing'
> &
  Omit<UseNativeChatComposerPasteArgs, 'insertTypedText'> & {
    /** Whether an IME is composing, and the composer's own send for the handle's `submit`. */
    imeEnterGesture: Pick<NativeChatImeEnterGesture, 'isComposing' | 'submitRegistered'>
  }

/** Typed and pasted insertion for the composer, exposed on the handle the chat
 *  root uses to route keystrokes and pastes into it. Returns the paste handler. */
export function useNativeChatComposerHandle(
  ref: ForwardedRef<NativeChatComposerHandle>,
  args: UseNativeChatComposerHandleArgs
): (event: ClipboardEventLike) => void {
  const { textareaRef, imeEnterGesture, setDraft, setActiveSuggestion, ...pasteArgs } = args
  const { isComposing, submitRegistered: submit } = imeEnterGesture
  const { insertTypedText, appendText, acceptsText, insertPastedText, focus, contains } =
    useNativeChatTypedInsertion({
      textareaRef,
      isComposing,
      setDraft,
      setCaret: args.setCaret,
      setActiveSuggestion
    })

  const { handlePaste: handlePasteEvent, pasteFromClipboard } = useNativeChatComposerPaste({
    ...pasteArgs,
    insertTypedText: insertPastedText
  })

  useImperativeHandle(
    ref,
    () => ({
      focus,
      insertTypedText,
      acceptsText,
      appendText,
      handlePasteEvent,
      pasteFromClipboard,
      contains,
      submit
    }),
    [
      focus,
      insertTypedText,
      acceptsText,
      appendText,
      handlePasteEvent,
      pasteFromClipboard,
      contains,
      submit
    ]
  )
  return handlePasteEvent
}
