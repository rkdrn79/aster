import { cn } from '@/lib/utils'
import type { WorkerDot } from './native-chat-worker-chips'

const DOT_CLASS: Record<WorkerDot, string> = {
  failed: 'bg-destructive',
  waiting: 'bg-status-warning',
  working: 'bg-foreground/70 animate-pulse motion-reduce:animate-none',
  watching: 'bg-muted-foreground/50'
}

/** The state dot. Only work in flight pulses, and never for a reader who asks for less motion. */
export function NativeChatWorkerDot({ dot }: { dot: WorkerDot }): React.JSX.Element {
  return (
    <span aria-hidden="true" className={cn('size-1.5 shrink-0 rounded-full', DOT_CLASS[dot])} />
  )
}
