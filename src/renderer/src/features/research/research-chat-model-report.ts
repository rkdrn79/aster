import { useCallback, useState } from 'react'

/**
 * The model a hub chat reported, keyed by the chat shown, plus every model seen per chat so a
 * tab shown earlier still names its model in its tooltip.
 */
export function useResearchChatModelReport(boundEntityId: string | undefined): {
  reportModel: (label: string | null) => void
  modelLabel: string | null
  knownModels: Readonly<Record<string, string>>
} {
  const [knownModels, setKnownModels] = useState<Readonly<Record<string, string>>>({})
  const [reportedModel, setReportedModel] = useState<{
    sessionId: string
    label: string | null
  } | null>(null)
  // Why keyed by the chat: a label reported for the chat shown before must not name this one.
  const reportModel = useCallback(
    (label: string | null) => {
      if (boundEntityId) {
        setReportedModel({ sessionId: boundEntityId, label })
        // Why kept per chat: a tab shown earlier still names its model in its tooltip.
        if (label) {
          setKnownModels((known) =>
            known[boundEntityId] === label ? known : { ...known, [boundEntityId]: label }
          )
        }
      }
    },
    [boundEntityId]
  )
  const modelLabel =
    reportedModel && reportedModel.sessionId === boundEntityId ? reportedModel.label : null
  return { reportModel, modelLabel, knownModels }
}
