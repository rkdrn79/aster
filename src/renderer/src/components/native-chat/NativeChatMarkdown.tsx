import {
  Children,
  cloneElement,
  isValidElement,
  useEffect,
  useMemo,
  useState,
  type ComponentProps,
  type ReactNode
} from 'react'
import CommentMarkdown, {
  type CommentMarkdownExtension,
  type CommentMarkdownLinkClickHandler
} from '@/components/sidebar/CommentMarkdown'
import { createDocumentCommentMarkdownComponents } from '@/components/sidebar/comment-markdown-element-renderers'
import { cn } from '@/lib/utils'
import { withoutPendingNativeChatVisualDirectiveTail } from '../../../../shared/native-chat-visual-directive'
import { isAsterPanelHref, parseAsterPanelLink } from '../../../../shared/aster-panel-link'
import { NativeChatPanelLinkChip } from './NativeChatPanelLinkChip'
import { NativeChatMarkdownRowKeyContext } from './native-chat-disclosure-store'
import { useNativeChatVisualMarkdownExtension } from './native-chat-visual-markdown-extension'
import { withNativeChatMath } from './native-chat-math-markdown'
import { prepareNativeChatMath } from './native-chat-math-source'
import { useNativeChatFileLinkExists } from './use-native-chat-file-link-existence'
import {
  NativeChatMarkdownImage,
  NativeChatMarkdownImageLinkContext
} from './NativeChatMarkdownImage'
import { NativeChatMarkdownVideo } from './NativeChatMarkdownVideo'
import { NativeChatMarkdownTable } from './NativeChatMarkdownTable'
import { isPlayableVideoPath } from '../../../../shared/media-file-extensions'
import './native-chat-markdown.css'

/** Existing words stay opaque when a reply first starts growing. */
function useWordFadeArmed(fadeWords: boolean): boolean {
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    if (!fadeWords) {
      setArmed(false)
      return
    }
    const frame = requestAnimationFrame(() => setArmed(true))
    return () => cancelAnimationFrame(frame)
  }, [fadeWords])
  return armed && fadeWords
}

type NativeChatMarkdownProps = Omit<ComponentProps<typeof CommentMarkdown>, 'fileLinkExists'> & {
  /** Underline file paths in the text that exist in the chat's workspace. */
  linkifyFilePaths?: boolean
  visualMessageId?: string
  streaming?: boolean
  /** The transcript row's identity, so reader choices inside the text outlive the row's mount. */
  rowKey?: string
  /** Typeset the TeX between `$…$`, `$$…$$`, `\(…\)` and `\[…\]`, as agents write it. */
  math?: boolean
}

type MarkdownElementProps = { node?: { tagName: string }; children?: ReactNode }

function containsImage(children: ReactNode): boolean {
  return Children.toArray(children).some(
    (child) =>
      isValidElement<MarkdownElementProps>(child) &&
      (child.props.node?.tagName === 'img' || containsImage(child.props.children))
  )
}

function createNativeChatImageExtension(
  visualExtension: CommentMarkdownExtension | undefined,
  onLinkClick: CommentMarkdownLinkClickHandler | undefined
): CommentMarkdownExtension {
  const Anchor = createDocumentCommentMarkdownComponents(onLinkClick).a
  return {
    remarkPlugins: visualExtension?.remarkPlugins ?? [],
    sanitizeAttributes: visualExtension?.sanitizeAttributes ?? {},
    allowHref: isAsterPanelHref,
    components: {
      ...visualExtension?.components,
      img: ({ src, alt }) => (
        <NativeChatMarkdownImage src={src} alt={alt} onLinkClick={onLinkClick} />
      ),
      table: ({ children }) => <NativeChatMarkdownTable>{children}</NativeChatMarkdownTable>,
      a: (props) => {
        const panelLink = parseAsterPanelLink(props.href)
        if (panelLink) {
          return (
            <NativeChatPanelLinkChip link={panelLink}>{props.children}</NativeChatPanelLinkChip>
          )
        }
        const renderAnchor = (children: ReactNode): ReactNode =>
          typeof Anchor === 'function' ? (
            <Anchor {...props}>{children}</Anchor>
          ) : (
            <a href={props.href}>{children}</a>
          )
        const renderChild = (child: ReactNode): ReactNode => {
          if (!isValidElement<MarkdownElementProps>(child) || !containsImage(child)) {
            return renderAnchor(child)
          }
          if (child.props.node?.tagName === 'img') {
            return (
              <NativeChatMarkdownImageLinkContext.Provider value={props.href}>
                <span data-native-chat-link-href={props.href}>{child}</span>
              </NativeChatMarkdownImageLinkContext.Provider>
            )
          }
          return cloneElement(child, {}, Children.map(child.props.children, renderChild))
        }
        if (containsImage(props.children)) {
          return Children.map(props.children, renderChild)
        }
        // A link to a video file keeps its link and plays the video beneath it.
        return props.href && isPlayableVideoPath(props.href) ? (
          <>
            {renderAnchor(props.children)}
            <NativeChatMarkdownVideo src={props.href} />
          </>
        ) : (
          renderAnchor(props.children)
        )
      }
    }
  }
}

export function NativeChatMarkdown({
  className,
  linkifyFilePaths = false,
  fadeWords = false,
  visualMessageId,
  streaming = false,
  rowKey,
  math = false,
  content,
  variant,
  onLinkClick,
  ...props
}: NativeChatMarkdownProps): React.JSX.Element {
  const wordFadeArmed = useWordFadeArmed(fadeWords)
  const visualExtension = useNativeChatVisualMarkdownExtension(visualMessageId)
  const extension = useMemo(() => {
    const surface =
      variant === 'document'
        ? createNativeChatImageExtension(visualExtension, onLinkClick)
        : visualExtension
    return math ? withNativeChatMath(surface) : surface
  }, [math, onLinkClick, variant, visualExtension])
  const markdown = useMemo(() => {
    const shown =
      visualExtension && streaming ? withoutPendingNativeChatVisualDirectiveTail(content) : content
    return math ? prepareNativeChatMath(shown, streaming) : shown
  }, [content, math, streaming, visualExtension])
  const fileLinkExists = useNativeChatFileLinkExists(linkifyFilePaths, streaming)
  return (
    <NativeChatMarkdownRowKeyContext.Provider value={rowKey}>
      <CommentMarkdown
        {...props}
        variant={variant}
        onLinkClick={onLinkClick}
        content={markdown}
        extension={extension}
        fileLinkExists={fileLinkExists}
        fadeWords={fadeWords}
        renderMermaid={!streaming}
        keepMermaidSourceWhilePending
        data-word-fade={wordFadeArmed ? '' : undefined}
        data-block-fade={wordFadeArmed && streaming ? '' : undefined}
        className={cn('native-chat-markdown', className)}
      />
    </NativeChatMarkdownRowKeyContext.Provider>
  )
}
