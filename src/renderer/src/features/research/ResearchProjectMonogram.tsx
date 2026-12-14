import { cn } from '@/lib/utils'

/** Up to two initials, from the first two words of the name ("Denoising diffusion" is "DD"). */
export function researchProjectInitials(name: string): string {
  const words = name
    .trim()
    .split(/[\s_\-./]+/)
    .filter(Boolean)
  const letters = words.slice(0, 2).map((word) => Array.from(word)[0] ?? '')
  const initials = letters.join('') || Array.from(name.trim())[0] || '?'
  return initials.toLocaleUpperCase()
}

/**
 * A project's tile: its initials on a graphite square, tinted with the project's colour when it
 * has one. It heads the project's group in the tree, so projects read apart at a glance.
 */
export function ResearchProjectMonogram({
  name,
  color,
  className
}: {
  name: string
  color: string | null
  className?: string
}): React.JSX.Element {
  return (
    <span
      aria-hidden
      data-research-project-monogram=""
      className={cn(
        'inline-flex size-5 shrink-0 items-center justify-center rounded-md bg-foreground/8 text-[10px] leading-none font-medium text-foreground/80',
        className
      )}
      style={
        color ? { backgroundColor: `color-mix(in srgb, ${color} 26%, transparent)` } : undefined
      }
    >
      {researchProjectInitials(name)}
    </span>
  )
}
