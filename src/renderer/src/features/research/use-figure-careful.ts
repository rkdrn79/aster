import { useEffect, useRef, useState } from 'react'
import {
  readCarefulCritic,
  readCarefulRecord,
  readCarefulSketches,
  type CarefulCritic,
  type CarefulRecord
} from './research-figure-careful'
import { researchPollInterval, startResearchPacedPoll } from './research-paced-poll'
import type { ProjectFileOwner } from './research-project-files'

const POLL_MS = 2500
const THUMB_PX = 240

export type CarefulSketchShown = { name: string; url: string | null }

export type CarefulState = {
  record: CarefulRecord | null
  critic: CarefulCritic | null
  sketches: CarefulSketchShown[]
}

const EMPTY: CarefulState = { record: null, critic: null, sketches: [] }

/** The open figure's careful drawing record, its art director and sketch thumbnails, kept fresh. */
export function useCarefulState(
  owner: ProjectFileOwner,
  target: { folder: string; slug: string } | null,
  enabled: boolean
): CarefulState {
  const [state, setState] = useState<CarefulState>(EMPTY)
  const signatureRef = useRef('')
  const folder = target?.folder ?? null
  const slug = target?.slug ?? null
  useEffect(() => {
    signatureRef.current = ''
    setState(EMPTY)
    if (!enabled || folder === null || slug === null) {
      return
    }
    let live = true
    const poll = async (): Promise<void> => {
      const where = { folder, slug }
      const [record, critic, sketches] = await Promise.all([
        readCarefulRecord(owner, where),
        readCarefulCritic(owner, where),
        readCarefulSketches(owner, where)
      ])
      const signature = JSON.stringify([
        record,
        critic,
        sketches.map((sketch) => `${sketch.name}:${sketch.text.length}`)
      ])
      if (!live || signature === signatureRef.current) {
        return
      }
      signatureRef.current = signature
      const { figureVersionDataUrl } = await import('./research-figure-history-render')
      const shown = await Promise.all(
        sketches.map(async (sketch) => ({
          name: sketch.name,
          url: await figureVersionDataUrl(sketch.text, THUMB_PX).catch(() => null)
        }))
      )
      if (live) {
        setState({ record, critic, sketches: shown })
      }
    }
    // One read at a time, none while hidden, and on a server no more often than its floor.
    const stop = startResearchPacedPoll(poll, researchPollInterval(owner.hostId, POLL_MS), {
      immediately: true
    })
    return () => {
      live = false
      stop()
    }
  }, [owner, folder, slug, enabled])
  return state
}
